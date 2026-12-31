"use strict";
/*
 * lens.test.js - the chosen tab's glass moves as a lens (public/lens.js), on the phone bar, the desktop bar and the
 * settings:
 *   - a tap lifts it out of its bar; it holds a hidden copy of the items and cuts the items out under it;
 *   - at the end the pill is on the chosen item and nothing of the lens is left;
 *   - calm motion and reduced motion: no lens at all.
 * The frames come from a clock moved by the test, so a busy machine does not change the result. ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf" };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(PUBLIC, p);
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

// in the page: requestAnimationFrame runs only when the test asks, 10 ms a frame
const CLOCK = () => {
  let queue = [], id = 0, now = performance.now();
  window.requestAnimationFrame = (f) => { queue.push([++id, f]); return id; };
  window.cancelAnimationFrame = (i) => { queue = queue.filter((x) => x[0] !== i); };
  window.frames10 = (n) => { for (; n > 0; n--) { now += 10; const run = queue; queue = []; run.forEach((x) => x[1](now)); } };
};
// how the bar stands: the lens against the bar, the items cut out, and the pill against the chosen item
const STATE = ([bar, pill, item]) => {
  const b = document.querySelector(bar), l = b.querySelector(".lens"), glass = b.querySelector(".lens-glass"), r = (e) => e.getBoundingClientRect(), B = r(b), items = [...b.querySelectorAll(":scope>" + item)];
  const on = items.find((e) => e.classList.contains("on")), P = r(b.querySelector(pill)), O = r(on), middle = (b) => (b.left + b.right) / 2;
  return {
    lens: !!l, out: l && [B.top - r(glass).top, r(glass).bottom - B.bottom], hidden: l && l.getAttribute("aria-hidden") === "true" && l.inert, copies: l && l.querySelectorAll(".lens-row>*").length,
    astray: l && middle(r(l.querySelectorAll(".lens-row>*")[items.indexOf(on)])) - middle(O),
    links: l && l.querySelectorAll("a[href],[data-m],[id]").length, cut: items.filter((e) => e.style.clipPath).length, classes: b.classList.contains("lensing"), off: Math.abs((P.left + P.right - O.left - O.right) / 2), items: items.length
  };
};

test("the lens of the tabs and the settings", { timeout: 120000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return; }
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const NAV = ["#nv", ".ind", ".t"], SEG = ["#sh .segi", ".si", "button"];
  const open = async (width, home, set, reducedMotion) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: reducedMotion || "no-preference" });
    await context.addInitScript((s) => { localStorage.setItem("gq-ld", "1"); localStorage.setItem("gq-set", s); }, JSON.stringify(Object.assign({ mode: "dark", pal: "neo", sv: 2, gl: 100, gv: 3, snd: false }, set)));
    const page = await context.newPage();
    await page.goto(base + home, { waitUntil: "load" });
    await page.waitForSelector("#nv .t.on");
    await page.evaluate(() => document.fonts.ready);
    return page;
  };
  const tap = (page, seg) => page.evaluate((s) => document.querySelector(s ? '#sh [data-m="auto"]' : "#nv>.t:last-of-type").click(), seg);
  const settled = (page, seg) => page.waitForFunction((s) => s ? document.querySelector('#sh [data-m="auto"].on') : location.hash === "#/quiz" && document.querySelector("#nv>.t:last-of-type.on"), seg);
  try {
    for (const [name, width, home, seg] of [["phone", 390, "/", false], ["desktop", 1280, "/", false], ["phone, English", 390, "/en/", false], ["desktop, English", 1280, "/en/", false], ["settings", 390, "/", true]]) {
      const page = await open(width, home), parts = seg ? SEG : NAV;
      if (seg) { await page.click("#gear"); await page.waitForSelector("#sh .segi"); await page.waitForTimeout(600); }
      await page.evaluate(CLOCK);
      await tap(page, seg);
      await settled(page, seg);
      await page.evaluate(() => window.frames10(22));
      const up = await page.evaluate(STATE, parts);
      assert.ok(up.lens && up.classes, name + ": a tap lifts the lens");
      assert.ok(up.out.every((v) => v > 1 && v < 12), name + ": it rises out of the bar (" + up.out + ")");
      assert.ok(up.hidden && up.links === 0, name + ": its copy of the items is out of reach for keys and screen readers");
      assert.strictEqual(up.copies, up.items, name + ": every item has its copy");
      assert.ok(Math.abs(up.astray) < 12, name + ": the chosen item's copy is where the item is (" + up.astray + ")");
      assert.ok(up.cut > 0, name + ": the items under it are cut out");
      await page.evaluate(() => window.frames10(90));
      const rest = await page.evaluate(STATE, parts);
      assert.deepStrictEqual([rest.lens, rest.classes, rest.cut], [false, false, 0], name + ": nothing of the lens is left");
      assert.ok(rest.off < 1.5, name + ": the pill is on the chosen item (" + rest.off + ")");
      await page.context().close();
    }
    for (const [name, set, motion] of [["calm motion", { cm: true }], ["reduced motion", {}, "reduce"]]) {
      const page = await open(390, "/", set, motion);
      await page.evaluate(CLOCK);
      await tap(page, false);
      await settled(page, false);
      await page.evaluate(() => window.frames10(5));
      const still = await page.evaluate(STATE, NAV);
      assert.deepStrictEqual([still.lens, still.cut], [false, 0], name + ": no lens");
      assert.ok(still.off < 1.5, name + ": the pill is there at once");
      await page.context().close();
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
