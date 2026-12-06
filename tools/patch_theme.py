"""usage: python patch_theme.py MAP_JSON SRC_DIR OUT_DIR [SPICETIFY_CSS_MAP] -- rewrites old Spotify class hashes to new ones.

With SPICETIFY_CSS_MAP (normally %LOCALAPPDATA%\\spicetify\\css-map.json), any raw hash that
Spicetify's css-map renames is also rewritten to its readable name: Spicetify renames those
classes inside Spotify, so a raw-hash selector would match nothing (2.46.3 renamed 30)."""
import json, re, sys, shutil, pathlib

m = {k: v["new"] for k, v in json.load(open(sys.argv[1])).items() if v["new"] and v["new"] != k}
src, out = pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
out.mkdir(parents=True, exist_ok=True)
pat = re.compile(r"(?<![\w-])(" + "|".join(map(re.escape, sorted(m, key=len, reverse=True))) + r")(?![\w-])")
cssmap = json.load(open(sys.argv[4], encoding="utf8")) if len(sys.argv) > 4 else {}
renpat = re.compile(r"(?<![\w-])(" + "|".join(map(re.escape, sorted(cssmap, key=len, reverse=True))) + r")(?![\w-])") if cssmap else None
# Encore (Spotify's component library) prefixes every class with its build number.
# Spotify moved it e-10860- -> e-101040- (1.3.8) -> e-101111- (1.3.10/1.3.12); all 36 suffixes survive.
ENCORE_OLD, ENCORE_NEW = "e-10860-", "e-101111-"
# 1.3.8: glass on the nav itself makes it a backdrop root + stacking context, which trapped
# the search dropdown under the main view; move it to a ::before layer (see compat-1.3.8.css).
NAV_GLASS_OLD = '{ selector: ".Root__globalNav", blur: 5 }'
NAV_GLASS_NEW = '{ selector: ".Root__globalNav", blur: 5, before: true }'
for name in ("user.css", "theme.js", "color.ini"):
    text = (src / name).read_text("utf8")
    n = len(pat.findall(text))
    text = pat.sub(lambda x: m[x.group(1)], text)
    if name == "user.css":
        for c in ("compat-1.3.5.css", "compat-1.3.8.css"):
            compat = pathlib.Path(__file__).with_name(c)
            if compat.exists():
                text += compat.read_text("utf8")
    r = 0
    if renpat and name != "color.ini":
        r = len(renpat.findall(text))
        text = renpat.sub(lambda x: cssmap[x.group(1)], text)
    e = text.count(ENCORE_OLD)
    text = text.replace(ENCORE_OLD, ENCORE_NEW)
    if name == "theme.js":
        assert text.count(NAV_GLASS_OLD) == 1, "nav glass target not found exactly once"
        text = text.replace(NAV_GLASS_OLD, NAV_GLASS_NEW)
    print(f"{name}: {e} Encore {ENCORE_OLD} -> {ENCORE_NEW}")
    (out / name).write_text(text, "utf8", newline="")
    print(f"{name}: {n} replacements, {r} renamed to Spicetify css-map names")
shutil.copy(src / "LICENSE.txt", out / "LICENSE.txt")
