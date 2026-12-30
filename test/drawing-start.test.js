/*
 * drawing-start.test.js - a word's drawing opens on its first moment: the picture of its end never shows before the video
 * plays, only in its place (reduced motion, a video that can't load). Every drawing has its three files.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp" };

test("every drawing has its video, its first moment and its end", () => {
  const files = fs.readdirSync(path.join(PUBLIC, "clips"));
  const slugs = files.filter((f) => f.endsWith(".mp4")).map((f) => f.slice(0, -4));
  assert.ok(slugs.length > 0);
  for (const s of slugs) for (const f of [s + ".webp", s + "-start.webp"]) assert.ok(files.includes(f), f);
});

test("the first moment shows until the video plays", { timeout: 120000 }, async (t) => {
  let browser;
  try { browser = await require("playwright").chromium.launch(); } catch (e) { return t.skip("chromium unavailable: " + e.message); }
  const server = http.createServer((req, res) => {
    const name = req.url.split("?")[0], file = path.join(PUBLIC, name === "/" ? "index.html" : name);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = "http://localhost:" + server.address().port + "/word/at-takwir-1.html";
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    let release, asked;
    const held = new Promise((r) => { release = r; }), request = new Promise((r) => { asked = r; });
    await page.route(/\/clips\/.*\.mp4/, async (route) => { asked(); await held; await route.abort(); });
    const pictures = [];
    page.on("request", (r) => { if (/\/clips\/.*\.webp/.test(r.url())) pictures.push(path.basename(new URL(r.url()).pathname)); });
    await page.goto(url);
    await Promise.race([request, new Promise((r, no) => setTimeout(() => no(new Error("the video was never asked for")), 20000).unref())]);
    assert.deepEqual(pictures, ["at-takwir-1-start.webp"], "only the first moment while the video loads");
    release();
    await page.waitForFunction(() => /at-takwir-1\.webp/.test(document.querySelector(".sc img").currentSrc));

    const calm = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", serviceWorkers: "block" });
    await calm.goto(url);
    await calm.waitForFunction(() => /at-takwir-1\.webp/.test(document.querySelector(".sc.still img").currentSrc));
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
