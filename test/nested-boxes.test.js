/*
 * nested-boxes.test.js - a lit row inside a glass card (handbook 3.1b, rule 1): the same gap to the card on every side,
 * a corner parallel to the card's (inner radius = card radius - gap), equal space at the start and the end of its
 * content, and no border or shadow of its own. Checked in the search panel, the surah list and a surah's words, in the
 * app and on a static page.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { transitionsDone } = require("../scripts/ci/settle.cjs");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const name = decodeURIComponent(req.url.split("?")[0]);
      const file = path.join(PUBLIC, name.endsWith("/") ? name + "index.html" : name);
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    }).listen(0, "127.0.0.1", () => resolve(server));
  });
}

const surahPage = "/surah/" + fs.readdirSync(path.join(PUBLIC, "surah")).find((f) => f.endsWith(".html"));
const LISTS = [
  { name: "search", url: "/#/", rows: ".srl .row", card: ".sres", widths: [390, 1280] },
  { name: "surah list", url: "/#/surahs", rows: ".list.sl .row", card: ".list", widths: [360, 390] },
  { name: "surah words", url: "/#/surah/79", rows: ".snav > .list .row", card: ".list", widths: [360, 390] },
  { name: "static surah page", url: surahPage, rows: ".snav > .list .row", card: ".list", widths: [390] },
];

test("a lit row has even gaps and a corner parallel to its card", { timeout: 120000 }, async (t) => {
  let browser;
  try { browser = await require("playwright").chromium.launch(); } catch (e) { return t.skip("chromium unavailable: " + e.message); }
  const server = await serve(), base = "http://127.0.0.1:" + server.address().port;
  try {
    for (const list of LISTS) for (const width of list.widths) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.addInitScript(() => localStorage.setItem("gq-ld", "1"));
      await page.goto(base + list.url);
      if (list.name === "search") {
        await page.waitForSelector("#app .hm #q");
        await page.fill("#q", await page.evaluate(() => W[0].word));
      }
      const row = page.locator(list.rows).first();
      await row.waitFor();
      await row.hover({ position: { x: 60, y: 20 } });
      await transitionsDone(page, list.rows);
      const m = await row.evaluate((e, card) => {
        const c = e.closest(card), a = e.getBoundingClientRect(), b = c.getBoundingClientRect(), s = getComputedStyle(e);
        return {
          gaps: [a.left - b.left, b.right - a.right, a.top - b.top], radius: parseFloat(s.borderRadius), cardRadius: parseFloat(getComputedStyle(c).borderRadius),
          start: parseFloat(s.paddingInlineStart), end: parseFloat(s.paddingInlineEnd), border: parseFloat(s.borderTopWidth), shadow: s.boxShadow, lit: !/, 0\)$/.test(s.backgroundColor),
        };
      }, list.card);
      const tag = list.name + " at " + width + ": ", gap = m.gaps[0];
      assert.ok(m.lit, tag + "the row is lit under the pointer");
      assert.ok(gap >= 8 && gap <= 12, tag + "the gap is 8 to 12 px, got " + gap);
      assert.ok(m.gaps.every((g) => Math.abs(g - gap) < 0.6), tag + "the gap is even, got " + m.gaps.join(" / "));
      assert.ok(Math.abs(m.cardRadius - gap - m.radius) < 0.6, tag + "inner radius " + m.radius + " = card radius " + m.cardRadius + " - gap " + gap);
      assert.ok(m.start === m.end && Math.abs(m.start - 2 * gap) < 1, tag + "the content is twice the gap from both edges, got " + m.start + " / " + m.end);
      assert.ok(m.border === 0 && m.shadow === "none", tag + "no border or shadow of its own");
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
});
