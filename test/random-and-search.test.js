/*
 * random-and-search.test.js - a random word does not repeat before every word has come up, the quiz brings back the words
 * that were answered wrong, a search with one typing slip still finds its word, and the challenge only promises an
 * explanation where there is one.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const QText = require("../public/qtext.js");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };

test("near() accepts one missing, added, wrong or swapped letter and nothing more", () => {
  for (const typed of ["abcd", "abxde", "acde", "abdce", "abcdef", "bcde"]) assert.ok(QText.near(typed, "abcde"), typed);
  for (const typed of ["abc", "axxde", "abcdefg", "edcba", "badce"]) assert.ok(!QText.near(typed, "abcde"), typed);
});

test("random words, the quiz, the search and the challenge's links", { timeout: 120000 }, async (t) => {
  let browser;
  try { browser = await require("playwright").chromium.launch(); } catch (e) { return t.skip("chromium unavailable: " + e.message); }
  const server = http.createServer((req, res) => {
    const name = req.url.split("?")[0], file = path.join(PUBLIC, name === "/" ? "index.html" : name);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript(() => localStorage.setItem("gq-ld", "1"));
    await page.goto("http://localhost:" + server.address().port + "/?days=open#/surahs");
    await page.waitForSelector("#app .row");

    const drawn = await page.evaluate(() => {
      localStorage.removeItem("gq-drawn"); DRAWN.ids = null;
      const round = () => new Set(W.map(() => draw().id)).size;
      return { all: W.length, first: round(), again: round() };
    });
    assert.deepEqual(drawn, { all: drawn.all, first: drawn.all, again: drawn.all }, "every word comes up once in each round");

    const quiz = await page.evaluate(() => {
      const wrong = W.slice(5, 11).map((w) => w.id);
      wrong.forEach((id) => MISS.mark(id, false));
      const words = qWords(), missedIn = (list) => list.filter((w) => wrong.includes(w.id)).length;
      const back = Math.max(missedIn(words), ...Array.from({ length: 300 }, () => missedIn(qWords())));
      wrong.forEach((id) => MISS.mark(id, true));
      return { n: words.length, unique: new Set(words).size, back, left: MISS.get().length };
    });
    assert.deepEqual(quiz, { n: 10, unique: 10, back: 4, left: 0 }, "4 of the missed words come back, and a right answer clears them");

    const search = await page.evaluate(() => {
      const long = W.filter((w) => w.sk.length > 5 && !w.sk.includes(" "));
      const lost = long.filter((w) => { const typed = w.sk.slice(0, 2) + w.sk.slice(3); return !rank(typed).includes(w) && !(rank(typed).length ? true : nearest(typed).includes(w)); });
      return { tried: long.length, lost: lost.length, nonsense: nearest("\u0638\u0638\u0638\u0638\u0638\u0638").length, exact: results(W[0].sk).includes("srn") };
    });
    assert.ok(search.tried > 50, "enough long words to try");
    assert.deepEqual([search.lost, search.nonsense, search.exact], [0, 0, false], "a slip finds the word, nonsense finds nothing, an exact search shows no note");

    const links = await page.evaluate(() => CH.flatMap((c) => dayWords(c).map((w) => {
      const at = document.createElement("div"), was = DG;
      at.innerHTML = dayView(c.d); DG = was;
      const label = at.querySelectorAll(".dwl")[dayWords(c).indexOf(w)].textContent;
      const html = document.createElement("div");
      html.innerHTML = wordPage(w);
      return [label, !!html.querySelector(".sc,.vri,.vbig")];
    })));
    const promise = links.find((l) => l[1])[0];
    assert.ok(links.every((l) => (l[0] === promise) === l[1]), "the explanation is promised exactly where the word page has a drawing or a video");
  } finally { await browser.close(); server.close(); }
});
