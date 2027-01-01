"use strict";
/*
 * nav-glass.test.js - the bottom bar (phone, tablet) is one piece of liquid glass with a lens in it (public/nav-glass.js),
 * in Chromium and in WebKit:
 *   - at rest: a patch inside the bar, the icons as they were drawn;
 *   - held and dragged: the lens reaches over the bar, the icon under it is larger and bent, and nothing cuts the glass;
 *   - the bar, its tabs and the page never move;
 *   - after the release: the quiet patch on the chosen tab, and the icons exactly as before;
 *   - calm motion and reduced motion: no lens. The desktop bar has none either.
 * ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { transitionsDone } = require("../scripts/ci/settle.cjs");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(PUBLIC, p);
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

// in the page: what the bar looks like now
const LOOK = () => {
  const nv = document.getElementById("nv"), box = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
  const patch = nv.querySelector(".npatch"), n = (k) => +patch.getAttribute(k), icons = [...nv.querySelectorAll(".t svg")].map((s) => [...s.querySelectorAll("path")].map((e) => e.getAttribute("d")).join());
  return { fixed: [nv, ...nv.querySelectorAll(".t,.t svg")].flatMap(box), patch: { mid: n("x") + n("width") / 2 - 16, w: n("width"), h: n("height"), top: n("y") }, icons,
    widths: [...nv.querySelectorAll(".t svg path:first-child")].map((e) => e.getBoundingClientRect().width), bar: nv.offsetHeight, barWidth: nv.offsetWidth, lift: +getComputedStyle(nv.querySelector(".glv")).getPropertyValue("--p"),
    outline: nv.querySelector(".nglow").getBBox().height, room: nv.querySelector(".gls").offsetHeight, hash: location.hash };
};
// what the colours do from now on: the side the light is gathered on, and how far red and blue were apart
const WATCH = () => {
  const seen = window.seen = { side: 0, apart: 0 }, svg = document.getElementById("nv"), first = (g) => g.querySelector("path").getAttribute("d").match(/-?[\d.]+/g).map(Number);
  const look = () => {
    if (window.seen !== seen) return;
    const hues = [...svg.querySelectorAll(".nhues")];
    seen.side = 0.5 - document.getElementById("nvs").getAttribute("cx");
    for (const h of hues) { const r = first(h.children[0]), b = first(h.children[2]); seen.apart = Math.max(seen.apart, ...r.map((v, i) => Math.abs(v - b[i]))); }
    requestAnimationFrame(look);
  };
  look();
};
const TOUCH = ([type, k]) => {
  Element.prototype.setPointerCapture = () => {};
  const nv = document.getElementById("nv"), ts = nv.querySelectorAll(".t"), b = ts[Math.floor(k)].getBoundingClientRect(), c = ts[Math.min(3, Math.ceil(k))].getBoundingClientRect();
  const x = (b.left + b.width / 2) * (1 - k % 1) + (c.left + c.width / 2) * (k % 1);
  (type === "pointerdown" ? ts[Math.floor(k)] : nv).dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "touch", isPrimary: true, button: type === "pointermove" ? -1 : 0, clientX: x, clientY: b.top + b.height / 2, bubbles: true, cancelable: true }));
};
const lifted = (page, full) => page.waitForFunction((f) => { const p = +getComputedStyle(document.querySelector("#nv .glv")).getPropertyValue("--p"); return f ? p > 0.98 : p === 0; }, full);

test("the bottom bar's lens", { timeout: 240000 }, async (t) => {
  let pw;
  try { pw = require("playwright"); } catch (e) { t.skip("playwright not installed"); return; }
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const open = async (browser, width, set, reducedMotion) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: reducedMotion || "no-preference", hasTouch: width < 1024 });
    await context.addInitScript((s) => { localStorage.setItem("gq-ld", "1"); localStorage.setItem("gq-set", s); }, JSON.stringify(Object.assign({ mode: "dark", pal: "neo", sv: 2, gl: 100, gv: 3, snd: false }, set)));
    const page = await context.newPage();
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForSelector("#nv .t.on");
    await page.evaluate(() => document.fonts.ready);
    await transitionsDone(page, "#nv");
    return page;
  };
  let ran = 0;
  try {
    for (const engine of ["chromium", "webkit"]) {
      let browser;
      try { browser = await pw[engine].launch(); } catch (e) { continue; }
      ran++;
      try {
        for (const width of engine === "chromium" ? [360, 390, 834] : [390]) {
          const name = engine + " " + width, page = await open(browser, width);
          await page.waitForSelector("#nv[data-lq=ready]");
          const rest = await page.evaluate(LOOK), parted = () => page.evaluate(() => document.querySelectorAll("#nv .nhues,#nv .split").length);
          assert.strictEqual(await parted(), 0, name + ": at rest the icons are whole");
          assert.ok(rest.patch.h < rest.bar && rest.patch.top > 16, name + ": at rest the patch is inside the bar");
          await page.evaluate(TOUCH, ["pointerdown", 0]);
          await lifted(page, true);
          const held = await page.evaluate(LOOK);
          assert.ok(Math.abs(held.patch.h - rest.bar - 12) < 0.6, name + ": the lens reaches 6 px over and under the bar (" + held.patch.h + ")");
          assert.ok(held.outline > rest.bar + 11 && held.outline <= held.room, name + ": the glass has room for the whole lens");
          const zoom = held.widths[0] / rest.widths[0];
          assert.ok(zoom > 1.1 && zoom < 1.25, name + ": the icon under the lens is about 15% larger (" + zoom.toFixed(3) + ")");
          assert.strictEqual(held.icons[2], rest.icons[2], name + ": an icon away from the lens is untouched");
          for (const k of [0.1, 0.2, 0.3, 0.4, 0.5]) await page.evaluate(TOUCH, ["pointermove", k]);
          const half = (rest.fixed[4] + rest.fixed[6] / 2 + rest.fixed[12] + rest.fixed[14] / 2) / 2 - rest.fixed[0];
          await page.waitForFunction((x) => { const e = document.querySelector("#nv .npatch"); return Math.abs(+e.getAttribute("x") + e.getAttribute("width") / 2 - 16 - x) < 1.5; }, half);
          const between = await page.evaluate(LOOK);
          assert.ok(between.icons[0] !== rest.icons[0] && between.icons[1] !== rest.icons[1], name + ": between two tabs both icons bend");
          const sides = [];
          for (const way of [[0.8, 1.2, 1.6, 2], [1.6, 1.2, 0.8, 0.4], [0.8, 1.2, 1.6, 2]]) {
            await page.evaluate(WATCH);
            for (const k of way) { await page.evaluate(TOUCH, ["pointermove", k]); await page.evaluate(() => new Promise((r) => requestAnimationFrame(r))); }
            sides.push(await page.evaluate(() => window.seen));
          }
          assert.ok(sides[0].side * sides[1].side < 0 && sides[1].side * sides[2].side < 0, name + ": the colours change sides with the direction");
          assert.ok(sides.every((s) => s.apart > 0.05 && s.apart < 4), name + ": red and blue bend by a little less and more (" + sides.map((s) => s.apart.toFixed(2)) + ")");
          await page.evaluate(TOUCH, ["pointerup", 2]);
          await page.waitForFunction(() => location.hash === "#/challenge");
          await lifted(page, false);
          await transitionsDone(page, "#nv");
          const end = await page.evaluate(LOOK);
          for (const s of [held, between, end]) assert.ok(s.fixed.every((v, i) => Math.abs(v - rest.fixed[i]) < 0.5), name + ": the bar and its tabs never move");
          assert.deepStrictEqual(end.icons, rest.icons, name + ": the icons are as they were drawn");
          assert.strictEqual(await parted(), 0, name + ": the colours are gone");
          assert.ok(end.patch.h === rest.patch.h && Math.abs(end.patch.mid - (end.fixed[4 + 2 * 8] + end.fixed[6 + 2 * 8] / 2 - end.fixed[0])) < 1.5, name + ": the quiet patch is on the chosen tab");
          await page.context().close();
        }
        {
          const page = await open(browser, 390);
          await page.waitForSelector("#nv[data-lq=ready]");
          await page.evaluate(TOUCH, ["pointerdown", 0]);
          await lifted(page, true);
          await page.setViewportSize({ width: 430, height: 844 });
          await page.evaluate(TOUCH, ["pointerup", 0]);
          await lifted(page, false);
          assert.strictEqual(await page.evaluate(() => document.querySelectorAll("#nv .nhues,#nv .split").length), 0, engine + ": turning the phone during a press leaves no colours behind");
          await page.context().close();
        }
        for (const [name, set, motion] of [["calm motion", { cm: true }], ["reduced motion", {}, "reduce"]]) {
          const page = await open(browser, 390, set, motion), rest = await page.evaluate(LOOK);
          await page.evaluate(TOUCH, ["pointerdown", 0]);
          await page.evaluate(TOUCH, ["pointermove", 0.5]);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          const now = await page.evaluate(LOOK);
          assert.ok(now.lift === 0 && now.patch.h === rest.patch.h, engine + ", " + name + ": no lens");
          assert.deepStrictEqual(now.icons, rest.icons, engine + ", " + name + ": nothing bends");
          assert.ok(await page.evaluate(() => !document.querySelector("#nv .nhues")), engine + ", " + name + ": no colours");
          await page.context().close();
        }
        const page = await open(browser, 1280);
        assert.ok(await page.evaluate(() => !document.getElementById("nv").dataset.lq && !document.querySelector("#nv .gls")), engine + ": the desktop bar is as it was");
      } finally { await browser.close(); }
    }
    if (!ran) t.skip("no browser");
  } finally { await new Promise((r) => server.close(r)); }
});
