// Verifies the 1.3.8 search-dropdown fix over CDP.
// Spotify must be running with --remote-debugging-port=9229 (relaunch WITHOUT it afterwards).
// usage: node tools/probe-search-dropdown.mjs [out.png]
import { writeFileSync } from "node:fs";

const out = process.argv[2] ?? "probe-search-dropdown.png";
const targets = await (await fetch("http://127.0.0.1:9229/json")).json();
const page = targets.find((t) => t.type === "page" && t.url.includes("xpui"));
if (!page) throw new Error("no xpui page on :9229");
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const myId = ++id;
    const onMsg = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id === myId) { ws.removeEventListener("message", onMsg); resolve(msg.result); }
    };
    ws.addEventListener("message", onMsg);
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
const evaluate = async (expr) =>
  (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

// Open the dropdown: focus the top-bar search input and type a query.
// Real input events (a synthetic value change does not mount the dropdown).
const [ix, iy] = await evaluate(`(() => {
  const r = document.querySelector('.Root__globalNav input').getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
})()`);
for (const type of ["mousePressed", "mouseReleased"])
  await send("Input.dispatchMouseEvent", { type, x: ix, y: iy, button: "left", clickCount: 1 });
await evaluate(`document.querySelector('.Root__globalNav input').select()`);
await send("Input.insertText", { text: "aot music" });
await new Promise((r) => setTimeout(r, 2000));

const report = await evaluate(`(() => {
  const dd = document.querySelector('.qGPO5O89umT0jc_uov5X');
  const nav = document.querySelector('.Root__globalNav');
  if (!dd) return { error: 'dropdown not found' };
  const r = dd.querySelector('.ATzSlFakPhgCcp6m2wgQ')?.getBoundingClientRect() ?? dd.getBoundingClientRect();
  const pts = [0.25, 0.5, 0.75].flatMap((fy) => [0.2, 0.5, 0.8].map((fx) => [r.left + r.width * fx, r.top + r.height * fy]));
  const hits = pts.map(([x, y]) => dd.contains(document.elementFromPoint(x, y)));
  const cs = (el, p) => getComputedStyle(el)[p];
  return {
    open: dd.classList.contains('new3zQ9Vq76sqxfGhBhj'),
    rect: [r.left, r.top, r.width, r.height].map(Math.round),
    pointsOnTop: hits.filter(Boolean).length + '/' + hits.length,
    navZ: cs(nav, 'zIndex'), navIsolation: cs(nav, 'isolation'),
    navBackdrop: cs(nav, 'backdropFilter'),
    navBeforeBackdrop: getComputedStyle(nav, '::before').backdropFilter,
    panelBackdrop: cs(dd.querySelector('.ATzSlFakPhgCcp6m2wgQ') ?? dd, 'backdropFilter'),
    encoreNew: document.querySelectorAll('[class*="e-101111-"]').length,
  };
})()`);
console.log(JSON.stringify(report, null, 2));

const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(out, Buffer.from(shot.data, "base64"));
console.log("screenshot ->", out);

// close the dropdown again
await evaluate(`document.activeElement?.blur()`);
ws.close();
