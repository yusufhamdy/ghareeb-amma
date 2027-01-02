/*
 * copy-words.test.js - what a visitor copies is the word itself: a headword, a headword with a masked waw and a word of
 * the ayah each reach the clipboard as their official text, never empty and never as page-font codes.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { layoutStable } = require("../scripts/ci/settle.cjs");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };
const MASKED = Object.keys(JSON.parse(fs.readFileSync(path.join(PUBLIC, "headwords.json"), "utf8")).masked)[0];

test("a double click and Ctrl+C copy the word", { timeout: 120000 }, async (t) => {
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
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    await page.addInitScript(() => window.addEventListener("copy", (e) => { window.copied = e.clipboardData.getData("text/plain"); }));
    for (const slug of ["at-tariq-3", MASKED]) {
      await page.goto("http://localhost:" + server.address().port + "/word/" + slug + ".html");
      await page.waitForSelector(".wd .qh.on");
      await layoutStable(page, ".wd");
      for (const where of [".wd .qh .w[data-t]", ".qcf:not(.qh) mark .w[data-t]"]) {
        const word = page.locator(where).first(), box = await word.boundingBox();
        await page.evaluate(() => { window.copied = null; });
        await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        await page.keyboard.press("Control+c");
        const copied = await page.evaluate(() => window.copied);
        assert.ok(copied && copied === (await word.getAttribute("data-t")), slug + " " + where + ": the official word is copied");
      }
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
