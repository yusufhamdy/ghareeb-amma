"use strict";
/*
 * phase-g.test.js - Phase G acceptance:
 *   G1 the challenge lines (the home box's heading line, the challenge progress
 *     line) and the surah rows' count keep the UI font with normal letter and
 *     word spacing, fit their box, and overlap no other line of text.
 *
 * Loads the real public/ files in Chromium and measures computed styles plus the
 * real rendered text width (Range.getBoundingClientRect). ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");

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

const LINES = [
  { name: "home challenge line", sel: "#app .hmc .hch small", hash: "" },
  { name: "surah row count", sel: "#app .list.sl .row .m", hash: "#/surahs" },
  { name: "challenge progress line", sel: "#app .g.card .m", hash: "#/challenge" },
];

test("G1: the challenge and count lines keep the UI font and normal spacing, and overlap nothing", { timeout: 300000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return; }

  const words = fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8");
  const chObj = Object.assign(JSON.parse(fs.readFileSync(path.join(PUBLIC, "challenge.json"), "utf8")), { releasedUpTo: 30 });
  const server = staticServer(PUBLIC);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;

  const measure = async (mode, width, hash, sel) => {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript({
      content: "window.__WORDS__=" + words + ";window.__CH__=" + JSON.stringify(chObj) +
        ";try{localStorage.setItem('gq-set',JSON.stringify({mode:'" + mode + "',pal:'def',gl:3,cm:true}))}catch(e){}",
    });
    await page.goto(base + "/index.html", { waitUntil: "load" });
    if (hash) await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForSelector(sel, { timeout: 20000 });
    await page.evaluate(() => document.fonts.ready.then(() => null));
    const out = await page.evaluate((sel) => {
      const el = document.querySelector(sel), cs = getComputedStyle(el), er = el.getBoundingClientRect();
      // real 2D overlap with every other visible text line inside #app
      const overlaps = [...document.querySelectorAll("#app *")].filter((n) => {
        if (el.contains(n) || n.contains(el) || n.children.length || n.closest("svg,.vh,.deck") || !n.textContent.trim()) return false;
        const r = n.getBoundingClientRect();
        return r.width && r.height && !(r.right <= er.left || r.left >= er.right || r.bottom <= er.top || r.top >= er.bottom);
      }).map((n) => n.tagName + "." + n.className);
      return { font: cs.fontFamily, letter: cs.letterSpacing, word: cs.wordSpacing, len: el.textContent.trim().length, cut: el.scrollWidth - el.clientWidth, overlaps };
    }, sel);
    await page.close();
    return out;
  };

  try {
    for (const { name, sel, hash } of LINES) for (const mode of ["light", "dark"]) for (const width of [400, 1440]) {
      const m = await measure(mode, width, hash, sel), tag = name + " (" + mode + "@" + width + ")";
      assert.ok(m.len > 2, tag + ": has its text");
      assert.ok(/^"?IBM Plex Sans Arabic"?,/.test(m.font), tag + ": the UI font (" + m.font + ")");
      assert.equal(m.letter, "normal", tag + ": letter-spacing");
      assert.equal(m.word, "0px", tag + ": word-spacing");
      assert.ok(m.cut <= 1, tag + ": fits its box");
      assert.deepEqual(m.overlaps, [], tag + ": overlaps no other line");
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
