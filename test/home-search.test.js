"use strict";
/*
 * home-search.test.js - the home search state must not leak across routes.
 *
 * Hints and results open in a panel under the search box (`searching` on <body> says it is open); the deck, the
 * challenge and the tagline stay where they are. This test drives the real app in Chromium and proves that the page
 * never moves, and that every way back home closes the panel and empties the box:
 *
 *   - clearing the box, pressing Escape;
 *   - the bottom home tab, the site logo link, the browser Back button;
 *   - after searching with results, with no results, after opening a word,
 *     and over several search -> home rounds in a row;
 *   - entering home via "#/" and via a full reload;
 *   - the same element on the word page (its action row shares the cause),
 *     the header and the bottom nav must not get stuck either;
 *   - day and night, on desktop and on a
 *     mobile (touch) viewport.
 *
 * ASCII only (no Arabic literals) so this file adds no Arabic runs to the
 * arabic-guard baseline: the search text comes from the loaded data and from
 * code points. Skips cleanly when Chromium is unavailable.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { layoutStable } = require("../scripts/ci/settle.cjs");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const WORDS_JSON = fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8");
const CH_JSON = fs.readFileSync(path.join(PUBLIC, "challenge.json"), "utf8");
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const GLASS = { mode: "light", pal: "def", gl: 3, style: "glass", gv: 2, snd: false, cm: false };

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

// The visibility contract: an element counts as shown only when it is really
// painted (not just present in the DOM) - this is what the bug broke.
const SHOWN_FN = function (sel) {
  const e = document.querySelector(sel);
  if (!e) return false;
  const c = getComputedStyle(e);
  const r = e.getBoundingClientRect();
  return c.visibility === "visible" && +c.opacity > 0.5 && r.height > 1;
};

const PROBE = "(() => {" +
  "const q=(s)=>{const e=document.querySelector(s);if(!e)return null;const c=getComputedStyle(e),r=e.getBoundingClientRect();return {vis:c.visibility,op:+c.opacity,h:Math.round(r.height)};};" +
  "return {hash:location.hash,searching:document.body.classList.contains('searching'),box:(document.getElementById('q')||{}).value||''," +
  "deck:q('#app .hmd'),challenge:q('#app .hmc'),strip:q('#app .strip'),h1:q('#app h1'),logo:q('#app header .lgx'),nav:q('#nv')};" +
  "})()";

function staticServer(root) {
  const types = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2",
  };
  return http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || "/").split("?")[0]);
    if (p === "/") p = "/index.html";
    const file = path.join(root, p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end("not found"); return;
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
}

async function launchBrowser(t) {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return null; }
  try { return await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return null; }
}

async function serve(root) {
  const server = staticServer(root);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, base: "http://127.0.0.1:" + server.address().port, close: () => new Promise((r) => server.close(r)) };
}

// The nav's drag code ignores clicks for 450 ms after a drag ends (public/index.html, "endT"), and a page that has had no
// drag counts from 0: any nav click in the page's first 450 ms is dropped and the hash never changes. On a fast run this
// test could reach its first nav click that early, then time out in onHome. A person's first tap never comes that soon.
const pastNavGuard = (page) => page.waitForFunction(() => performance.now() >= 500, null, { timeout: 20000 });

async function boot(browser, base, opts) {
  const context = opts.mobile
    ? await browser.newContext({ viewport: opts.viewport, hasTouch: true, isMobile: true, userAgent: IPHONE_UA })
    : await browser.newContext({ viewport: opts.viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.emulateMedia({ colorScheme: opts.colorScheme || "light" });
  await page.addInitScript({
    content: "window.__WORDS__=" + WORDS_JSON + ";window.__CH__=" + CH_JSON + ";" +
      "try{if(!localStorage.getItem('gq-set'))localStorage.setItem('gq-set',JSON.stringify(" + JSON.stringify(opts.set) + "))}catch(e){}",
  });
  await page.goto(base + "/index.html", { waitUntil: "load" });
  await page.waitForSelector("#app .hm", { timeout: 20000 });
  await pastNavGuard(page);
  return { context, page, errors };
}

const probe = (page) => page.evaluate(PROBE);
const shown = (v) => !!v && v.vis === "visible" && v.op > 0.5 && v.h > 1;

async function waitShown(page, sel, label) {
  try {
    await page.waitForFunction(SHOWN_FN, sel, { timeout: 10000 });
  } catch (e) {
    throw new Error("expected " + sel + " to be visible (" + label + ")");
  }
}
// The panel is open under the box, as wide as it, and nothing behind it has gone.
async function assertPanel(page, label) {
  for (const sel of ["#app .hmd", "#app .hmc", "#app .strip"]) await waitShown(page, sel, label);
  const at = await page.evaluate(() => {
    const p = document.getElementById("res").getBoundingClientRect(), b = document.querySelector("#app .sb").getBoundingClientRect();
    return { below: p.top - b.bottom, left: p.left - b.left, right: p.right - b.right, past: p.bottom - innerHeight };
  });
  assert.ok(at.below > 0 && at.below < 16 && Math.abs(at.left) < 1 && Math.abs(at.right) < 1, label + ": under the box " + JSON.stringify(at));
  assert.ok(at.past <= 0, label + ": the panel ends inside the window");
}

const onHome = (page) => page.waitForFunction(() => location.hash === "" || location.hash === "#/", null, { timeout: 10000 });

// The home page must be back to its resting state: deck, challenge, tagline, title,
// header logo and bottom nav all painted, search state cleared, box empty.
async function assertHome(page, label) {
  await onHome(page);
  await waitShown(page, "#app .hmd", label);
  await waitShown(page, "#app .hmc", label);
  await waitShown(page, "#app .strip", label);
  await waitShown(page, "#app h1", label);
  await waitShown(page, "#app header .lgx", label);
  await waitShown(page, "#nv", label);
  const s = await probe(page);
  assert.equal(s.searching, false, label + ": the searching state is cleared after returning home");
  assert.equal(await page.$eval("#res", (e) => e.childElementCount), 0, label + ": the panel is closed");
  assert.equal(s.box, "", label + ": the search box is empty on home");
  assert.ok(shown(s.deck), label + ": the deck is visible again");
  assert.ok(shown(s.challenge), label + ": the challenge is visible again");
  assert.ok(shown(s.strip), label + ": the tagline is visible again");
}

// Type a real word (from the loaded data) so the search returns results.
async function typeWord(page) {
  await page.evaluate(() => {
    const q = document.getElementById("q");
    q.value = W[0].word;
    q.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForSelector("#res .row", { timeout: 10000 });
  await page.waitForFunction(() => document.body.classList.contains("searching"), null, { timeout: 10000 });
}
// A query that cannot match anything (pure ASCII) -> the "no results" card.
async function typeNone(page) {
  await page.evaluate(() => {
    const q = document.getElementById("q");
    q.value = "qqqqzzzz";
    q.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForSelector("#res .sht a", { timeout: 10000 });
}

async function openWordFromResults(page, tap) {
  await page.waitForSelector("#res .row", { timeout: 10000 });
  if (tap) await page.tap("#res .row"); else await page.click("#res .row");
  await page.waitForFunction(() => location.hash.indexOf("#/word/") === 0, null, { timeout: 10000 });
  await page.waitForSelector('#app [data-a="card"]', { state: "attached", timeout: 10000 });
}

// ---------------------------------------------------------------------------
// Desktop, glass/light: every documented return path.
// ---------------------------------------------------------------------------
test("home search: the deck, the challenge and the tagline come back on every return path (desktop, glass)", { timeout: 180000 }, async (t) => {
  const browser = await launchBrowser(t);
  if (!browser) return;
  const srv = await serve(PUBLIC);
  try {
    const { context, page, errors } = await boot(browser, srv.base, { viewport: DESKTOP, set: GLASS, colorScheme: "light" });

    // 0) resting home is intact
    await assertHome(page, "initial home");

    // the panel opens over the page
    await typeWord(page);
    await assertPanel(page, "search with results");
    const busy = await probe(page);
    assert.equal(busy.searching, true, "searching is on while the box has a query");

    // 1) clearing the search box
    await page.evaluate(() => {
      const q = document.getElementById("q");
      q.value = "";
      q.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await assertHome(page, "clearing the search box");

    // 2) pressing Escape
    await typeWord(page);
    await page.focus("#q");
    await page.keyboard.press("Escape");
    await assertHome(page, "pressing Escape");

    // 3) a result -> word page -> bottom home tab
    await typeWord(page);
    await openWordFromResults(page, false);
    await page.click('#nv a[href="#/"]');
    await assertHome(page, "the bottom home tab");

    // 4) the word page opened from a search must not be left with a hidden
    //    action row (same cause), and the site logo link returns home
    await typeWord(page);
    await openWordFromResults(page, false);
    await waitShown(page, "#app .acts", "word page opened from search");
    await waitShown(page, "#nv", "word page opened from search");
    await page.click("#app header .lgx");
    await assertHome(page, "the site logo link");

    // 5) searching -> bottom nav to the surah list -> browser Back
    await typeWord(page);
    await page.click('#nv a[href="#/surahs"]');
    await page.waitForFunction(() => location.hash === "#/surahs", null, { timeout: 10000 });
    await page.goBack();
    await assertHome(page, "the browser Back button");

    // 6) a result -> word page -> browser Back
    await typeWord(page);
    await openWordFromResults(page, false);
    await page.goBack();
    await assertHome(page, "Back from a word page");

    // 7) a search with no results, then away and back
    await typeNone(page);
    await assertPanel(page, "search with no results");
    await page.click('#nv a[href="#/surahs"]');
    await page.waitForFunction(() => location.hash === "#/surahs", null, { timeout: 10000 });
    await page.click('#nv a[href="#/"]');
    await assertHome(page, "after a search with no results");

    // 8) three search -> home rounds in a row
    for (let i = 1; i <= 3; i++) {
      await typeWord(page);
      await openWordFromResults(page, false);
      await page.click('#nv a[href="#/"]');
      await assertHome(page, "round " + i);
    }

    // 9) entering home directly and after a full reload
    await page.goto(srv.base + "/index.html#/", { waitUntil: "load" });
    await page.waitForSelector("#app .hm", { timeout: 20000 });
    await assertHome(page, "home entered via #/");
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#app .hm", { timeout: 20000 });
    await assertHome(page, "home after a refresh");

    assert.deepEqual(errors, [], "no page errors during the flow");
    await context.close();
  } finally { await browser.close(); await srv.close(); }
});

// ---------------------------------------------------------------------------
// Day, night and mobile touch.
// ---------------------------------------------------------------------------
test("home search: restored by day and night and on mobile", { timeout: 180000 }, async (t) => {
  const browser = await launchBrowser(t);
  if (!browser) return;
  const srv = await serve(PUBLIC);
  try {
    const combos = [
      { label: "day", set: GLASS, colorScheme: "light", mobile: false, viewport: DESKTOP },
      { label: "night", set: Object.assign({}, GLASS, { mode: "dark" }), colorScheme: "dark", mobile: false, viewport: DESKTOP },
    ];
    for (const c of combos) {
      const { context, page, errors } = await boot(browser, srv.base, c);
      await assertHome(page, c.label + " initial");
      await typeWord(page);
      await assertPanel(page, c.label);
      await openWordFromResults(page, false);
      await page.click('#nv a[href="#/"]');
      await assertHome(page, c.label + " after search");
      await typeWord(page);
      await openWordFromResults(page, false);
      await waitShown(page, "#app .acts", c.label + " word page");
      await page.click('#nv a[href="#/"]');
      await assertHome(page, c.label + " word page -> home");
      assert.deepEqual(errors, [], c.label + ": no page errors");
      await context.close();
    }

    // mobile (touch): the same two routes with taps
    const { context, page, errors } = await boot(browser, srv.base, { mobile: true, viewport: PHONE, set: GLASS, colorScheme: "light" });
    assert.equal(await page.evaluate(() => matchMedia("(hover: none) and (pointer: coarse)").matches), true, "the mobile harness is a touch device");
    await assertHome(page, "mobile initial");
    await typeWord(page);
    await assertPanel(page, "mobile search");
    await openWordFromResults(page, true);
    await page.tap('#nv a[href="#/"]');
    await assertHome(page, "mobile bottom home tab");
    await typeWord(page);
    await openWordFromResults(page, true);
    await waitShown(page, "#app .acts", "mobile word page");
    await page.tap('#nv a[href="#/"]');
    await assertHome(page, "mobile word page -> home");

    await typeWord(page);
    await page.tap('#nv a[href="#/surahs"]');
    await page.waitForFunction(() => location.hash === "#/surahs", null, { timeout: 10000 });
    await page.goBack();
    await assertHome(page, "mobile Back button");

    assert.deepEqual(errors, [], "mobile: no page errors");
    await context.close();
  } finally { await browser.close(); await srv.close(); }
});

// ---------------------------------------------------------------------------
// What the search says, finds and does with the keyboard.
// ---------------------------------------------------------------------------
test("home search: hints before typing, surah names, the keyboard, and closing", { timeout: 120000 }, async (t) => {
  const browser = await launchBrowser(t);
  if (!browser) return;
  const srv = await serve(PUBLIC);
  try {
    const { context, page, errors } = await boot(browser, srv.base, { viewport: DESKTOP, set: GLASS });
    const open = () => page.evaluate(() => document.body.classList.contains("searching"));
    const spot = () => page.$eval("#app .hmd", (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y + scrollY, r.width, r.height]; });
    await layoutStable(page, "#app .hmd"); // the page has finished coming in
    const rest = await spot(), still = (now) => now.every((v, i) => Math.abs(v - rest[i]) < 2);
    await page.click("#q");
    await page.waitForSelector("#res [data-sg]");
    assert.ok(still(await spot()), "the page does not move: " + rest + " / " + (await spot()));
    await page.click("#res [data-sg]");
    await page.waitForSelector("#res a.row");
    assert.ok(still(await spot()), "nor with results");
    await page.click(".sbx");
    await page.waitForSelector("#res [data-sg]");
    assert.equal(await page.inputValue("#q"), "");

    // every surah by its name: as it is, without the article, and after the word "surah"
    const lost = await page.evaluate((surah) => S.filter((s) => {
      const bare = s.name.replace(/^\u0627\u0644/, "");
      return ![s.name, bare, surah + " " + s.name].every((q) => surahsFor(q).includes(s));
    }).map((s) => s.num), "\u0633\u0648\u0631\u0629");
    assert.deepEqual(lost, []);
    // every word with and without its diacritics
    assert.deepEqual(await page.evaluate(() => W.filter((w) => !rank(w.word).includes(w) || !rank(QText.searchNorm(w.word)).includes(w)).map((w) => w.id)), []);

    await page.fill("#q", await page.evaluate(() => S[0].name));
    await page.waitForSelector("#res a.srs");
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains("srs")), true, "down goes to the first result");
    await page.keyboard.press("ArrowUp");
    assert.equal(await page.evaluate(() => document.activeElement.id), "q");
    await page.mouse.click(5, 500);
    assert.equal(await open(), false, "a click outside closes it");
    await page.click("#q");
    await page.waitForSelector("#res a.srs");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => location.hash.indexOf("#/surah/") === 0);
    assert.deepEqual(errors, []);
    await context.close();
  } finally { await browser.close(); await srv.close(); }
});
