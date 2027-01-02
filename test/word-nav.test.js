"use strict";
/*
 * word-nav.test.js - Phase A STEP 4 acceptance.
 *
 * Loads the real public/index.html in Chromium and, for EVERY word page in the
 * data (a superset of the required "all words of two surahs"), verifies:
 *   - the surah+verse chip links back to that word's surah and matches the row text
 *   - the word page: the headword, the highlighted verse with its play button, and
 *     the meaning card (>= 20px) with its source
 *   - prev/next: always word links that show the word itself and its surah and ayah; at a
 *     surah boundary -> the neighbouring surah's last/first word; at the very first/last
 *     word -> disabled (aria-disabled, dimmed, still rendered), never hidden
 *   - RTL chevrons: previous points right, next points left
 *   - the related words card: every other word of the surah, then the surah itself
 *   - the actions in order: draw -> save -> share
 *   - layout: the nav is a row of two buttons under the word at every width
 *     (previous on the right, next on the left); touch targets >= 44px
 * It reports the surah count + data order to a UTF-8 JSON file (Arabic names are
 * never printed to the console).
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { surahNumber } = require("../data/quran/index.js");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const REPORT = path.join(os.tmpdir(), "step4-walk-report.json");

const AR = {
  prevWord: "\u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u0633\u0627\u0628\u0642\u0629",           // الكلمة السابقة
  prevSurah: "\u0627\u0644\u0633\u0648\u0631\u0629 \u0627\u0644\u0633\u0627\u0628\u0642\u0629",      // السورة السابقة
  nextWord: "\u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629",        // الكلمة التالية
  nextSurah: "\u0627\u0644\u0633\u0648\u0631\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629",       // السورة التالية
};
const CHEV_RIGHT = "M9 5l7 7-7 7"; // previous (RTL: start side points right)
const ARROW_BACK = "M5 12h14M13 6l6 6-6 6"; // back to the surah (points right)
const CHEV_LEFT = "M15 5l-7 7 7 7"; // next (RTL: end side points left)
const GRID = '"p n"';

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

test("STEP 4: word-page navigation, back chip, word and meaning, related words, button order", { timeout: 300000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return; }

  const words = fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8");
  const entries = JSON.parse(words);
  const dataCounts = entries.map((e) => e.words.length).sort((a, b) => a - b);
  // a surah also lists the words of other surahs that occur in it, once each
  const guests = new Map();
  entries.forEach((e) => e.ayahs.forEach((a) => new Set((a.also || []).map((x) => x.no)).forEach((no) => { if (no !== surahNumber(e.surah)) guests.set(no, (guests.get(no) || 0) + 1); })));
  const recited = new Set(fs.readdirSync(path.join(PUBLIC, "audio", "minshawi")).map((f) => f.slice(0, 6)));
  const dataTotal = entries.reduce((a, e) => a + e.words.length, 0);
  const server = staticServer(PUBLIC);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;

  try {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "light" });
    await page.addInitScript({ content: "window.__WORDS__=" + words + ";window.__CH__=[];" });
    await page.goto(base + "/index.html", { waitUntil: "load" });
    await page.waitForSelector("#app .hm", { timeout: 20000 });

    const nav = async (hash, fn, arg) => {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForFunction(fn, arg, { timeout: 20000 });
    };
    // runs in the page: id is passed through waitForFunction's arg channel
    function wordReady(id) {
      const b = document.querySelector('[data-a="card"]');
      return location.hash === "#/word/" + id && b && b.dataset.id === id;
    }

    // ---- surah list: count + data order (app's own ordering) ----
    await nav("#/surahs", () => {
      const r = document.querySelector("#app .list .row");
      return location.hash === "#/surahs" && r && r.getAttribute("data-r").indexOf("#/surah/") === 0;
    });
    const surahs = await page.$$eval("#app .list .row", (rows) => rows.map((r) => {
      return { num: +r.getAttribute("data-r").split("/").pop(), name: r.querySelector(".rt b").textContent.trim() };
    }));
    assert.equal(surahs.length, entries.length, "surah count matches words.json entries");
    assert.ok(surahs.every((s, i) => i === 0 || s.num > surahs[i - 1].num), "surahs are in ascending data order");

    // ---- every surah page: ordered word ids + row texts ----
    const bySurah = {}, rowsOf = {};
    for (const s of surahs) {
      // word ids are "<surahNum>-0..." so the first row href uniquely identifies
      // this surah's page (avoids matching a stale list from the previous route)
      await nav("#/surah/" + s.num, (n) => {
        const r = document.querySelector("#app .list .row");
        return location.hash === "#/surah/" + n && r && document.querySelector('#app .list .row[data-r="#/word/' + n + '-0"]');
      }, s.num);
      rowsOf[s.num] = await page.$$eval("#app .list .row", (rows) => rows.map((r) => r.getAttribute("data-r")));
      // its own words; the others open at their place in this surah (test/word-places.test.js)
      bySurah[s.num] = await page.$$eval("#app .list .row", (rows) => rows.filter((r) => r.getAttribute("data-r").split("/").length === 3).map((r) => ({
        id: r.getAttribute("data-r").split("/").pop(),
        word: r.querySelector(".w .qcf-t").textContent.trim(),
        meaning: byId(r.getAttribute("data-r").split("/").pop()).mean.trim(),
        pill: byId(r.getAttribute("data-r").split("/").pop()).s.name + " \u00b7 " + r.querySelector(".m").textContent.trim(),
      })));
    }
    for (const s of surahs) assert.equal(rowsOf[s.num].length, bySurah[s.num].length + (guests.get(s.num) || 0), "surah " + s.num + " also lists the words of other surahs");
    const allCounts = surahs.map((s) => bySurah[s.num].length).sort((a, b) => a - b);
    assert.deepEqual(allCounts, dataCounts, "every surah page lists its data words");
    assert.equal(surahs.reduce((a, s) => a + bySurah[s.num].length, 0), dataTotal, "all data words reachable");

    // ---- walk every word page ----
    let walked = 0;
    let mobileGrid = null;
    const boundary = { first: null, last: null };
    for (let si = 0; si < surahs.length; si++) {
      const s = surahs[si];
      const list = bySurah[s.num];
      const prevSurah = surahs[si - 1] || null;
      const nextSurah = surahs[si + 1] || null;
      for (let i = 0; i < list.length; i++) {
        const cur = list[i];
        await nav("#/word/" + cur.id, wordReady, cur.id);
        const d = await page.evaluate(() => {
          const q = (sel) => document.querySelector(sel);
          const qa = (sel) => Array.from(document.querySelectorAll(sel));
          const step = (e, sel) => { const x = e.querySelector(sel); return x ? x.textContent.trim() : null; };
          const pv = q("#app .cw .pnb.pv"), nx = q("#app .cw .pnb.nx");
          const pill = q("#app .wp .bk"), ay = q("#app .wpy .ay"), mn = q("#app .wpb .mn"), src = q("#app .wpb .msr");
          const chev = (el) => { const e = el && el.querySelector(":scope > svg path"); return e ? e.getAttribute("d") : ""; };
          const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
          return {
            pill: { href: pill && pill.getAttribute("data-r"), text: pill ? pill.textContent.trim() : null, chev: chev(pill) },
            wd: q("#app h1.wd .qcf-t").textContent.trim(),
            mark: !!ay.querySelector("mark"),
            play: q("#app .wpy .ply") && q("#app .wpy .ply").getAttribute("data-play"),
            verses: WordView.ayatOf(byId(q('[data-a="card"]').dataset.id).ay),
            mn: mn.textContent.trim(),
            mnSize: parseFloat(getComputedStyle(mn).fontSize),
            src: src ? src.textContent.trim() : null,
            related: qa("#app .rel .row").map((a) => a.getAttribute("data-r")),
            all: q("#app .rel a.btn").getAttribute("data-r"),
            pv: pv ? { tag: pv.tagName, href: pv.getAttribute("data-r"), text: step(pv, ".pl"), main: step(pv, ".pw .qcf-t") || step(pv, ".pw"), sub: step(pv, ".ps"), ad: pv.getAttribute("aria-disabled"), op: getComputedStyle(pv.querySelector(".pt")).opacity, chev: chev(pv), r: rect(pv), vis: pv.offsetWidth > 0 && pv.offsetHeight > 0 } : null,
            nx: nx ? { tag: nx.tagName, href: nx.getAttribute("data-r"), text: step(nx, ".pl"), main: step(nx, ".pw .qcf-t") || step(nx, ".pw"), sub: step(nx, ".ps"), ad: nx.getAttribute("aria-disabled"), op: getComputedStyle(nx.querySelector(".pt")).opacity, chev: chev(nx), r: rect(nx), vis: nx.offsetWidth > 0 && nx.offsetHeight > 0 } : null,
            acts: qa("#app .acts.v3 > *:not(.pr), #app .acts.v3 > .pr > *").map((a) => ({ tag: a.tagName, href: a.getAttribute("data-r"), da: a.getAttribute("data-a"), did: a.getAttribute("data-id") })),
            wordR: rect(q("#app .wp")),
            grid: getComputedStyle(q("#app .cw.wnv")).gridTemplateAreas.replace(/\s+/g, " ").trim(),
          };
        });

        // pill -> its own surah
        assert.equal(d.pill.href, "#/surah/" + s.num, "pill links to surah (word " + cur.id + ")");
        assert.equal(d.pill.text, cur.pill, "pill text matches surah + ayah label");
        assert.ok(d.pill.chev.indexOf(ARROW_BACK) >= 0, "the back arrow points right");

        // the word, its verse and its meaning
        assert.equal(d.wd, cur.word, "the headword");
        assert.ok(d.mark, "the verse highlights the word");
        const files = d.verses.map((a) => String(s.num).padStart(3, "0") + String(a).padStart(3, "0"));
        if (files.every((f) => recited.has(f))) assert.ok(new RegExp("^" + files[0].slice(0, 3) + "\\d{3}(,\\d{6})*$").test(d.play) && d.play.split(",").every((f) => recited.has(f)), "the play button plays this surah's verse");
        else assert.equal(d.play, null, "no play button without a recitation (word " + cur.id + ")");
        assert.equal(d.mn, cur.meaning, "the meaning");
        assert.ok(d.mnSize >= 20, "meaning enlarged (" + d.mnSize + "px)");
        assert.ok(d.src, "the source line");

        // the other words of the surah, then the surah
        const rows = rowsOf[s.num], at = rows.indexOf("#/word/" + cur.id), from = Math.max(0, Math.min(at - 4, rows.length - 9));
        assert.deepEqual(d.related, rows.slice(from, from + 9).filter((r) => r !== rows[at]), "related: the eight words of the surah nearest to it");
        assert.equal(d.all, "#/surah/" + s.num, "and the surah itself");

        // previous
        if (i > 0) {
          assert.equal(d.pv.tag, "A");
          assert.equal(d.pv.href, "#/word/" + list[i - 1].id, "prev word in same surah");
          assert.deepEqual([d.pv.text, d.pv.main, d.pv.sub], [AR.prevWord, list[i - 1].word, list[i - 1].pill], "the previous word itself and its place");
          assert.equal(d.pv.ad, null);
          assert.ok(d.pv.chev.indexOf(CHEV_RIGHT) >= 0, "prev chevron points right");
        } else if (prevSurah) {
          assert.equal(d.pv.tag, "A");
          const pl = bySurah[prevSurah.num];
          assert.equal(d.pv.href, "#/word/" + pl[pl.length - 1].id, "boundary: prev = last word of the neighbouring surah");
          assert.deepEqual([d.pv.text, d.pv.main, d.pv.sub], [AR.prevWord, pl[pl.length - 1].word, pl[pl.length - 1].pill], "the word and its surah");
          assert.ok(d.pv.chev.indexOf(CHEV_RIGHT) >= 0);
        } else {
          assert.equal(d.pv.tag, "SPAN", "no previous word -> disabled, never hidden");
          assert.equal(d.pv.ad, "true");
          assert.equal(d.pv.op, "0.62");
          assert.equal(d.pv.text, AR.prevWord);
          assert.ok(d.pv.vis && d.pv.r.h >= 44 && d.pv.r.w > 0, "disabled control still visible, >=44px");
        }

        // next
        if (i < list.length - 1) {
          assert.equal(d.nx.tag, "A");
          assert.equal(d.nx.href, "#/word/" + list[i + 1].id, "next word in same surah");
          assert.deepEqual([d.nx.text, d.nx.main, d.nx.sub], [AR.nextWord, list[i + 1].word, list[i + 1].pill], "the next word itself and its place");
          assert.equal(d.nx.ad, null);
          assert.ok(d.nx.chev.indexOf(CHEV_LEFT) >= 0, "next chevron points left");
        } else if (nextSurah) {
          assert.equal(d.nx.tag, "A");
          assert.equal(d.nx.href, "#/word/" + bySurah[nextSurah.num][0].id, "boundary: next = first word of the neighbouring surah");
          assert.deepEqual([d.nx.text, d.nx.main, d.nx.sub], [AR.nextWord, bySurah[nextSurah.num][0].word, bySurah[nextSurah.num][0].pill], "the word and its surah");
          assert.ok(d.nx.chev.indexOf(CHEV_LEFT) >= 0);
        } else {
          assert.equal(d.nx.tag, "SPAN", "no next word -> disabled, never hidden");
          assert.equal(d.nx.ad, "true");
          assert.equal(d.nx.op, "0.62");
          assert.equal(d.nx.text, AR.nextWord);
          assert.ok(d.nx.vis && d.nx.r.h >= 44 && d.nx.r.w > 0, "disabled control still visible, >=44px");
        }

        // the actions: draw -> save -> share (save and share share one row)
        assert.deepEqual(d.acts.map((a) => a.tag), ["BUTTON", "BUTTON", "BUTTON"]);
        assert.deepEqual(d.acts.map((a) => a.da), ["rnd", "card", "share"], "draw a word, save as image, share");
        assert.equal(d.acts[1].did, cur.id);

        // enabled nav targets are >=44px too
        if (d.pv.tag === "A") assert.ok(d.pv.r.h >= 44, "prev touch target >=44px");
        if (d.nx.tag === "A") assert.ok(d.nx.r.h >= 44, "next touch target >=44px");

        // mobile layout: nav row sits below the word
        assert.ok(d.grid === GRID, "mobile grid is one row of two pills (got " + d.grid + ")");
        mobileGrid = mobileGrid || d.grid;
        assert.ok(d.pv.r.y >= d.wordR.y + d.wordR.h - 2, "prev sits below the word on mobile");
        assert.ok(d.nx.r.y >= d.wordR.y + d.wordR.h - 2, "next sits below the word on mobile");
        assert.ok(Math.abs(d.pv.r.y - d.nx.r.y) < 8, "prev/next share one row on mobile");

        if (si === 0 && i === 0) boundary.first = { id: cur.id, prev: d.pv.text, prevDisabled: d.pv.tag === "SPAN", next: d.nx.text };
        if (si === surahs.length - 1 && i === list.length - 1) boundary.last = { id: cur.id, prev: d.pv.text, next: d.nx.text, nextDisabled: d.nx.tag === "SPAN" };
        walked++;
      }
    }
    assert.equal(walked, dataTotal, "walked every word page");
    assert.equal(boundary.first.prevDisabled, true, "very first word has a disabled previous");
    assert.equal(boundary.last.nextDisabled, true, "very last word has a disabled next");

    // ---- tablet and desktop layout: the pill row under the word ----
    let desktopGrid = null;
    for (const width of [1000, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await nav("#/word/" + boundary.first.id, wordReady, boundary.first.id);
      const desk = await page.evaluate(() => {
        const q = (s) => document.querySelector(s);
        const R = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), right: Math.round(r.right), bottom: Math.round(r.bottom), h: Math.round(r.height) }; };
        return {
          grid: getComputedStyle(q("#app .cw.wnv")).gridTemplateAreas.replace(/\s+/g, " ").trim(),
          pv: R(q("#app .cw .pnb.pv")), nx: R(q("#app .cw .pnb.nx")), word: R(q("#app .wp")),
        };
      });
      const at = " at " + width;
      assert.equal(desk.grid, GRID, "one row of two pills" + at);
      assert.ok(desk.pv.y >= desk.word.bottom - 2 && desk.nx.y >= desk.word.bottom - 2, "the pills sit below the word" + at);
      assert.ok(Math.abs(desk.pv.y - desk.nx.y) < 2, "the pills share one row" + at);
      assert.ok(desk.pv.x >= desk.nx.right, "previous control is on the right side, next on the left" + at);
      assert.ok(desk.pv.h >= 44 && desk.nx.h >= 44, "nav targets >=44px" + at);
      desktopGrid = desk.grid;
    }

    // ---- report ----
    fs.writeFileSync(REPORT, JSON.stringify({
      surahCount: surahs.length,
      dataOrder: surahs.map((s, i) => ({ i: i + 1, num: s.num, name: s.name, words: bySurah[s.num].length })),
      totalWords: dataTotal,
      walkedWordPages: walked,
      boundaries: boundary,
      layout: { mobile: mobileGrid, desktop: desktopGrid },
    }, null, 1), "utf8");
    console.log("STEP 4: walked " + walked + " word pages across " + surahs.length + " surahs; report -> step4-walk-report.json");
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
