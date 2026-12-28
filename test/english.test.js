"use strict";
/*
 * english.test.js - the English version of the site (public/en/, made by scripts/publish-build.mjs with
 * shared/english.js). The ayat, the headwords and the surah pages' words stay in Arabic; everything else is English.
 *
 * Build: every text of the app that is translated is still in public/index.html, and a meaning without a
 * current translation keeps the Arabic text and never fails a publish. Pages: each Arabic page and
 * its English counterpart name each other (hreflang and the button in the header), and English pages link only to
 * English ones. Browser: no Arabic text or label is left outside the Quran text on any route, the language button opens
 * the same page in the other language, and progress is shared. ASCII only. The browser part skips cleanly when Chromium
 * is unavailable.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const english = require("../shared/english.js");
const { appReady } = require("../scripts/ci/settle.cjs");

const PUBLIC = path.resolve(__dirname, "..", "public");
const SITE = "https://ghareebalquran.com";
const LEGAL = ["about", "privacy", "terms", "rights"];
const read = (p) => fs.readFileSync(path.join(PUBLIC, p), "utf8");
const build = () => import("../scripts/publish-build.mjs");
const words = fs.readdirSync(path.join(PUBLIC, "word"));
const surahs = fs.readdirSync(path.join(PUBLIC, "surah"));
const PAGES = ["/", ...words.map((f) => "/word/" + f), ...surahs.map((f) => "/surah/" + f), ...LEGAL.map((d) => "/" + d + "/")];
const fileOf = (p) => p.slice(1) + (p.endsWith("/") ? "index.html" : "");

test("every translated text of the app is still in the Arabic page", () => {
  const html = read("index.html");
  const missing = english.APP.map(([arabic], i) => (html.includes(arabic) ? null : i)).filter((i) => i !== null);
  assert.deepStrictEqual(missing, [], "positions in APP (shared/english.js)");
});

// Publish runs this file too, so a meaning the owner has just changed is listed here and never fails.
test("the published translations are in English; words without a current one are listed", async (t) => {
  const { buildRecords, englishRecords } = await build();
  const records = englishRecords(buildRecords(JSON.parse(read("words.json"))));
  const waiting = records.filter((r) => r.meaningAr).map((r) => r.slug);
  if (waiting.length) t.diagnostic("without a current translation: " + waiting.join(", "));
  assert.ok(records.every((r) => r.meaningAr || !/[\u0600-\u06ff]/.test(r.meaning)));
  assert.strictEqual(Object.keys(JSON.parse(read("en/meanings.json")).meanings).length, records.length - waiting.length);
});

test("a changed Arabic meaning shows in Arabic, marked as Arabic, until it is translated again", async () => {
  const { buildRecords, englishRecords, renderWordPage, EN } = await build();
  const [first] = buildRecords(JSON.parse(read("words.json")));
  const [r] = englishRecords([{ ...first, meaning: first.meaning + " \u0627" }]);
  assert.strictEqual(r.meaningAr, true);
  assert.ok(renderWordPage(r, EN).includes('<div class="mn" lang="ar">'));
});

test("each page and its counterpart name each other, and English pages stay in English", () => {
  for (const p of PAGES) {
    const ar = read(fileOf(p)), en = read("en" + (p === "/" ? "/index.html" : "/" + fileOf(p)));
    for (const [html, lang] of [[ar, "ar"], [en, "en"]]) {
      assert.ok(html.includes('<html lang="' + lang + '"'), lang + p);
      assert.ok(html.includes('hreflang="ar" href="' + SITE + p + '"') && html.includes('hreflang="en" href="' + SITE + "/en" + p + '"'), "hreflang " + lang + p);
      assert.ok(html.includes('<link rel="canonical" href="' + SITE + (lang === "en" ? "/en" : "") + p + '">'), "canonical " + lang + p);
    }
    if (p !== "/") {
      assert.ok(ar.includes('href="/en' + p + '" lang="en"') && en.includes('href="' + p + '" lang="ar"'), "button " + p);
      const out = [...en.matchAll(/<a [^>]*href="(\/[^"]*)"[^>]*>/g)].filter((m) => !m[1].startsWith("/en/") && !m[0].includes('lang="ar"'));
      assert.deepStrictEqual(out.map((m) => m[1]), [], "links out of " + p);
    }
  }
});

// The visible texts and the names for screen readers that have Arabic letters, outside the Quran text and what is
// marked as Arabic. Returns where they are, never the text.
function arabicLeft() {
  const ARABIC = /[\u0621-\u064a]/, QURAN = '[lang="ar"],.q,.qh,.qcf-t,.qcf-g,script,style,noscript', found = [];
  const where = (e) => e.tagName + "." + (e.getAttribute("class") || "") + " in " + (e.parentElement ? e.parentElement.getAttribute("class") : "");
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement;
    if (ARABIC.test(walk.currentNode.data) && !e.closest(QURAN)) found.push("text " + where(e));
  }
  for (const e of document.querySelectorAll("[aria-label],[title],[placeholder],[alt]"))
    for (const a of ["aria-label", "title", "placeholder", "alt"])
      if (ARABIC.test(e.getAttribute(a) || "") && !e.closest(QURAN)) found.push(a + " " + where(e));
  // the title of a word page has the headword itself
  if (ARABIC.test(document.title) && !location.href.includes("/word/")) found.push("title");
  return [...new Set(found)];
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".ttf": "font/ttf" };
function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(PUBLIC, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(PUBLIC)) { res.writeHead(403); res.end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

test("browser: no Arabic is left outside the Quran text, and the language button keeps the page and the progress", async (t) => {
  let browser;
  try { browser = await require("playwright").chromium.launch(); } catch { t.skip("Chromium is unavailable"); return; }
  const server = await serve(), base = "http://127.0.0.1:" + server.address().port;
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const open = async (p) => { await page.goto("about:blank"); await page.goto(base + p); if (/^\/(en\/)?(\?|#|$)/.test(p)) await appReady(page); };
    const left = {};
    const check = async (name) => { const found = await page.evaluate(arabicLeft); if (found.length) left[name] = found; };
    for (const p of ["/en/#/", "/en/#/surahs", "/en/#/surah/79", "/en/#/word/87-0", "/en/#/challenge", "/en/?days=open#/challenge", "/en/#/day/1", "/en/#/quiz", "/en/#/about", "/en/#/privacy",
      "/en/word/al-ala-5.html", "/en/word/al-ikhlas-2.html", "/en/surah/an-naziat.html", "/en/rights/"]) { await open(p); await check(p); }
    await open("/en/#/"); await page.click("#gear"); await check("settings");
    assert.deepStrictEqual(left, {});

    await open("/en/#/word/87-0");
    await page.evaluate(() => localStorage.setItem("gq-prog", '{"done":[1]}'));
    await Promise.all([page.waitForURL(base + "/#/word/87-0"), page.click("header .lng")]);
    await appReady(page);
    assert.strictEqual(await page.evaluate(() => document.documentElement.lang + localStorage.getItem("gq-prog")), 'ar{"done":[1]}');
    await Promise.all([page.waitForURL(base + "/en/#/word/87-0"), page.click("header .lng")]);
    assert.deepStrictEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});
