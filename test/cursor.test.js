"use strict";
/*
 * cursor.test.js - the site's mouse pointer (public/cursor.js): with a mouse, an arrow image, a following halo and an inverted arrow over links; text
 * fields keep the text cursor, reduced motion hides the halo, and a touch screen gets none of it. ASCII only. Skips
 * cleanly when Chromium is unavailable.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { appReady } = require("../scripts/ci/settle.cjs");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };

test("the pointer and its halo: mouse, text field, reduced motion, touch", async (t) => {
  let browser;
  try { browser = await require("playwright").chromium.launch(); } catch { t.skip("Chromium is unavailable"); return; }
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, "http://x").pathname, file = path.join(PUBLIC, p === "/" ? "index.html" : decodeURIComponent(p));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const open = async (options) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", ...options })).newPage();
    await page.goto("http://127.0.0.1:" + server.address().port + "/");
    await appReady(page);
    return page;
  };
  const cursor = (page, selector) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).cursor, selector);
  try {
    const page = await open({});
    assert.match(await cursor(page, "body"), /^url\("data:image\/svg.*auto$/);
    assert.match(await cursor(page, "#nv a"), /^url\("data:image\/svg.*pointer$/);
    assert.ok(!(await cursor(page, "#q")).includes("url("), "a text field keeps the text cursor");
    const before = await cursor(page, "#nv a");
    await page.mouse.move(300, 300);
    await page.mouse.move(640, 400, { steps: 3 });
    await page.waitForSelector(".halo.on", { state: "attached" });
    assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector(".halo")).pointerEvents), "none", "the halo never takes a click");
    await page.hover("#nv a");
    await page.waitForSelector(".inverted .inv", { state: "attached" });
    assert.strictEqual(await cursor(page, "#nv a"), "none", "over a link the inverted arrow takes the place of the image");
    assert.strictEqual(await page.evaluate(() => [...document.querySelectorAll("*")].filter((e) => getComputedStyle(e).mixBlendMode !== "normal").length), 0, "no blend mode on the page: it makes the glass surfaces gather streaks in Chromium");
    await page.mouse.move(5, 400);
    await page.waitForSelector("body:not(.inverted)");
    assert.strictEqual(await cursor(page, "#nv a"), before, "and the image comes back");
    await page.evaluate(() => document.documentElement.style.setProperty("--ac", "#123456"));
    await page.waitForFunction((b) => getComputedStyle(document.querySelector("#nv a")).cursor !== b, before);

    // nowhere does the system's own pointer come back, not over the key of the challenge or a button that is off
    for (const hash of ["#/challenge", "#/day/1", "#/quiz", "#/surahs", "#/word/79-0"]) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForFunction((h) => location.hash === h && !document.querySelector("#app .hm"), hash);
      if (hash === "#/quiz") await page.click("#app .opt");
      const native = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.getClientRects().length && !/^(none|url)/.test(getComputedStyle(e).cursor)).map((e) => e.tagName + "." + e.getAttribute("class")));
      assert.deepEqual(native, [], hash + " keeps the site's pointer everywhere");
    }

    const still = await open({ reducedMotion: "reduce" });
    await still.mouse.move(300, 300);
    await still.mouse.move(640, 400, { steps: 3 });
    assert.strictEqual(await still.locator(".halo.on").count(), 0, "no halo with reduced motion");
    await still.hover("#nv a");
    assert.match(await cursor(still, "#nv a"), /^url/, "and the normal pointer stays");

    const touch = await open({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    assert.strictEqual(await touch.locator(".halo").count(), 0, "nothing on a touch screen");
  } finally { await browser.close(); server.close(); }
});
