"use strict";
/*
 * deck-touch.test.js - the home page on a phone: a card that moves never makes the page wider (iPhone Safari then slides
 * the whole page sideways), a finger turns the card, the word's line does not depend on the heights a browser reads from
 * the font, and choosing a reciter closes the list. ASCII only. Skips cleanly when Chromium is unavailable.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { appReady } = require("../scripts/ci/settle.cjs");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const TOP = '.cd[aria-hidden="false"]';

async function setup(t) {
  let browser;
  try { browser = await require("playwright").chromium.launch(); } catch { t.skip("Chromium is unavailable"); return null; }
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, "http://x").pathname, file = path.join(PUBLIC, p === "/" ? "index.html" : decodeURIComponent(p));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(async () => { await browser.close(); server.close(); });
  return async (block) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, serviceWorkers: "block" });
    if (block) await context.route(block, (r) => r.abort());
    const page = await context.newPage();
    await page.goto("http://127.0.0.1:" + server.address().port + "/");
    await appReady(page);
    await page.waitForFunction(() => [...document.querySelectorAll(".cd")].every((c) => c.__word));
    return page;
  };
}

async function drag(page, dx, dy) {
  const touch = await page.context().newCDPSession(page), at = await page.locator(TOP).boundingBox(), x = at.x + at.width / 2, y = at.y + 90;
  const send = (type, points) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  await send("touchStart", [{ x, y }]);
  let widest = 0;
  for (let i = 1; i <= 10; i++) {
    await send("touchMove", [{ x: x + dx * i / 10, y: y + dy * i / 10 }]);
    widest = Math.max(widest, await page.evaluate(() => document.scrollingElement.scrollWidth));
  }
  await send("touchEnd", []);
  return widest;
}
const topWord = (page) => page.evaluate((s) => document.querySelector(s).__word.slug, TOP);

test("a finger turns the card both ways and the page never gets wider", async (t) => {
  const open = await setup(t);
  if (!open) return;
  const page = await open();
  for (const dx of [-90, 90, -60]) {
    const before = await topWord(page);
    assert.equal(await drag(page, dx, 15), 390, "no sideways overflow under the finger");
    await page.waitForFunction(([s, w]) => document.querySelector(s).__word.slug !== w, [TOP, before]);
  }
  const before = await topWord(page), widest = await page.evaluate(async (s) => {
    const first = document.querySelector(s);
    let w = 0;
    Deck.advance();
    while (first.getAttribute("aria-hidden") === "false") { w = Math.max(w, document.scrollingElement.scrollWidth); await new Promise(requestAnimationFrame); }
    return w;
  }, TOP);
  assert.equal(widest, 390, "no sideways overflow when a card leaves by itself");
  assert.notEqual(await topWord(page), before);
});

test("a small or a vertical move leaves the card in its place", async (t) => {
  const open = await setup(t);
  if (!open) return;
  const page = await open();
  await page.evaluate(() => Deck.pause(true));
  const before = await topWord(page);
  await drag(page, 14, 0);
  await drag(page, 10, -120);
  assert.equal(await topWord(page), before);
});

test("the headword's line has the same height and baseline with and without its fonts", async (t) => {
  const open = await setup(t);
  if (!open) return;
  const line = (page) => page.evaluate(() => {
    const box = document.createElement("div");
    box.className = "wd q";
    box.style.cssText = "width:350px;--fs:60px";
    box.innerHTML = HW(W.find((w) => w.slug === "al-ala-5"));
    document.body.append(box);
    const word = box.querySelector(".qh"), mark = document.createElement("i");
    mark.style.display = "inline-block";
    word.querySelector(".ql").append(mark);
    const size = parseFloat(getComputedStyle(word).fontSize), top = word.getBoundingClientRect().top;
    return [(mark.getBoundingClientRect().bottom - top) / size, word.getBoundingClientRect().height / size].map((v) => v.toFixed(2));
  });
  const own = await line(await open());
  assert.deepEqual(own, ["1.34", "1.50"]);
  assert.deepEqual(await line(await open(/\/fonts\//)), own);
});

test("choosing a reciter closes the list; the arrow keys only move the choice", async (t) => {
  const open = await setup(t);
  if (!open) return;
  const page = await open(), list = page.locator("dialog.pick"), chip = page.locator(TOP + " [data-reciter]").first();
  await page.evaluate(() => Deck.pause(true));
  await chip.tap();
  await list.locator('[data-pick="husary"]').tap();
  await list.waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => localStorage.getItem("gq-rec")), "husary");
  await chip.tap();
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(700);
  assert.equal(await list.count(), 1, "still open after an arrow key");
  await page.keyboard.press("Enter");
  await list.waitFor({ state: "detached" });
  assert.notEqual(await page.evaluate(() => localStorage.getItem("gq-rec")), "husary");
});

test("a card held far away stays near the pile, and the one under it is whole", async (t) => {
  const open = await setup(t);
  if (!open) return;
  const page = await open(), at = await page.locator(TOP).boundingBox(), y = at.y + 90;
  await page.mouse.move(at.x + 20, y);
  await page.mouse.down();
  await page.mouse.move(at.x + 200, y, { steps: 4 });
  await page.mouse.move(at.x + 1500, y, { steps: 4 });
  const held = await page.evaluate(() => {
    const [top, next] = document.querySelectorAll(".cd"), r = next.getBoundingClientRect(), way = new DOMMatrix(top.style.transform).e / top.offsetWidth;
    next.inert = false;
    const shows = (x, y) => next.contains(document.elementFromPoint(x, y));
    return { way, corners: [shows(r.left + 40, r.top + 20), shows(r.left + 40, r.bottom - 20), shows(r.left + 8, r.top + r.height / 2)] };
  });
  await page.mouse.up();
  assert.ok(held.way > 0.6 && held.way < 0.85, "it resists after half its width: " + held.way);
  assert.deepEqual(held.corners, [true, true, true]);
});

test("a card goes round without a stop, and nothing slow happens on the way", async (t) => {
  const open = await setup(t);
  if (!open) return;
  const page = await open();
  // time is driven by hand, 10 ms a frame
  const seen = await page.evaluate(() => {
    let now = performance.now(), frames = [];
    Deck.pause(true);
    window.requestAnimationFrame = (f) => frames.push(f);
    const top = document.querySelector('.cd[aria-hidden="false"]'), word = top.innerHTML, out = [], cuts = new Set();
    let changed = 0;
    Deck.advance();
    while (frames.length && out.length < 300) {
      const run = frames;
      frames = [];
      now += 10;
      run.forEach((f) => f(now));
      out.push(Math.abs(new DOMMatrix(top.style.transform).e) / top.offsetWidth);
      if (top.innerHTML !== word) changed++;
      document.querySelectorAll(".cdw,.cd").forEach((x) => cuts.add(getComputedStyle(x).clipPath));
    }
    return { out, changed, cuts: [...cuts].filter((x) => x.startsWith("path")).length, glass: [...document.querySelectorAll(".cd")].map((x) => getComputedStyle(x).backdropFilter) };
  });
  const far = Math.max(...seen.out);
  assert.ok(far > 1, "clear of the pile before it passes behind it");
  assert.ok(seen.out.filter((x) => x > 0.97 * far).length < 13, "it does not stop at the far end");
  assert.equal(seen.cuts, 1, "an outline that changes is drawn again on every frame");
  assert.equal(seen.changed, 0, "the new word waits until the card has landed");
  assert.deepEqual(seen.glass, ["none", "none", "none"], "the glass under the pile stays still");
});
