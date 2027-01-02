"use strict";
/*
 * pill.test.js - the pill behind the chosen tab or option (pillMove) moves like the one in Instagram's bar on iOS 26,
 * on the phone bar, the desktop bar and the settings:
 *   - its way through the move follows the places measured on a recording of that bar;
 *   - it is one pill: nothing else is drawn, it keeps its height, and nothing around it shifts;
 *   - the item under the mouse has no pill of its own, so one pill is seen at a time;
 *   - a press gives the item its chosen colour; the bar and its tabs stay still from the press to after the release (on a
 *     phone only what lies under the lens bends, see nav-glass.test.js);
 *   - calm motion and reduced motion: it is in its place at once.
 * The animation is read at set times, so a busy machine does not change the result. ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { transitionsDone } = require("../scripts/ci/settle.cjs");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf" };
// ms after the release, and how much of the way the pill has done (30 frames a second, five tabs, last to first)
const MEASURED = [[50, 0.33], [85, 0.54], [115, 0.745], [152, 0.9], [185, 0.976], [285, 1.03]];

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(PUBLIC, p);
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

// in the page: choose the farthest item and read the pill at each of the times
const MOVE = async ([seg, times]) => {
  const bar = document.querySelector(seg ? "#sh .segi" : "#nv"), pill = bar.querySelector(seg ? ".si" : ".ind"), items = [...bar.querySelectorAll(seg ? "button" : ".t")];
  const mid = (e) => { const b = e.getBoundingClientRect(); return (b.left + b.right) / 2; };
  const start = mid(pill), kids = bar.children.length, height = pill.getBoundingClientRect().height, target = items.reduce((a, b) => (Math.abs(mid(b) - start) > Math.abs(mid(a) - start) ? b : a));
  let shift = 0;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.sources.forEach((s) => { if (s.node && s.node !== pill && bar.contains(s.node)) shift += e.value; }))).observe({ type: "layout-shift" });
  target.click();
  for (let i = 0; i < 100 && !pill.getAnimations().some((a) => a.id === "pill"); i++) await new Promise((r) => setTimeout(r, 10));
  const moves = pill.getAnimations().filter((a) => a.id === "pill");
  moves.forEach((a) => a.pause());
  const at = times.map((t) => { moves.forEach((a) => { a.currentTime = t; }); const b = pill.getBoundingClientRect(); return { way: (mid(pill) - start) / (mid(target) - start), height: b.height }; });
  const kidsNow = bar.children.length;
  moves.forEach((a) => a.finish());
  await new Promise((r) => setTimeout(r, 100));
  return { moves: moves.length, at, height, kids: kidsNow - kids, off: Math.abs(mid(pill) - mid(target)), shift };
};

test("the pill of the tabs and the settings", { timeout: 120000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return; }
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const open = async (width, home, set, reducedMotion) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: reducedMotion || "no-preference" });
    await context.addInitScript((s) => { localStorage.setItem("gq-ld", "1"); localStorage.setItem("gq-set", s); }, JSON.stringify(Object.assign({ mode: "dark", pal: "neo", sv: 2, gl: 100, gv: 3, snd: false }, set)));
    const page = await context.newPage();
    await page.goto(base + home, { waitUntil: "load" });
    await page.waitForSelector("#nv .t.on");
    await page.evaluate(() => document.fonts.ready);
    return page;
  };
  try {
    for (const [name, width, home, seg] of [["phone", 390, "/", false], ["desktop", 1280, "/", false], ["phone, English", 390, "/en/", false], ["desktop, English", 1280, "/en/", false], ["settings", 390, "/", true]]) {
      const page = await open(width, home);
      if (seg) { await page.click("#gear"); await page.waitForSelector("#sh .segi"); await transitionsDone(page, "#sh .p"); }
      const r = await page.evaluate(MOVE, [seg, MEASURED.map((m) => m[0])]);
      assert.ok(r.moves > 0, name + ": the pill moves");
      MEASURED.forEach(([ms, way], i) => assert.ok(Math.abs(r.at[i].way - way) < 0.06, name + ": " + way + " of the way after " + ms + " ms (" + r.at[i].way.toFixed(3) + ")"));
      assert.ok(r.at.every((s) => Math.abs(s.height - r.height) < 0.5), name + ": it keeps its height");
      assert.strictEqual(r.kids, 0, name + ": nothing else is drawn");
      assert.strictEqual(r.shift, 0, name + ": the page does not shift");
      assert.ok(r.off < 1.5, name + ": it ends on the chosen item (" + r.off + ")");
      await page.context().close();
    }
    for (const width of [360, 390, 834, 1280]) {
      const page = await open(width, "/"), box = await page.locator("#nv .t").nth(3).boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await transitionsDone(page, "#nv");
      assert.deepStrictEqual(await page.evaluate(() => { const s = getComputedStyle(document.querySelectorAll("#nv .t")[3]); return [s.backgroundColor, s.backgroundImage, s.boxShadow]; }), ["rgba(0, 0, 0, 0)", "none", "none"], width + ": the tab under the mouse has no second pill");
      await page.evaluate(() => {
        const places = () => [document.getElementById("nv"), ...document.querySelectorAll("#nv .t,#nv .t svg" + (innerWidth > 1023 ? ",#nv .t span" : ""))].flatMap((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
        const first = places();
        window.barMoved = 0;
        (function look() { places().forEach((v, i) => { window.barMoved = Math.max(window.barMoved, Math.abs(v - first[i])); }); requestAnimationFrame(look); })();
      });
      await page.mouse.down();
      await transitionsDone(page, "#nv");
      const down = await page.evaluate(() => { const c = (e) => getComputedStyle(e).color, t = document.querySelectorAll("#nv .t"); return { lit: innerWidth < 1024 ? document.getElementById("nv").hasAttribute("data-held") : c(t[3]) === c(t[0]), hash: location.hash }; });
      assert.ok(down.lit, width + ": the pressed tab is shown as chosen before the release (phone and tablet: by the lens, nav-glass.test.js)");
      assert.notStrictEqual(down.hash, "#/quiz", width + ": nothing opens before the release");
      await page.mouse.up();
      await page.waitForFunction(() => location.hash === "#/quiz");
      await transitionsDone(page, "#nv");
      assert.ok(await page.evaluate(() => window.barMoved) < 0.5, width + ": the bar and its tabs stay still");
      await page.context().close();
    }
    for (const [name, set, motion] of [["calm motion", { cm: true }], ["reduced motion", {}, "reduce"]]) {
      const page = await open(390, "/", set, motion), r = await page.evaluate(MOVE, [false, []]);
      assert.strictEqual(r.moves, 0, name + ": no motion");
      assert.ok(r.off < 1.5, name + ": the pill is in its place");
      await page.context().close();
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
