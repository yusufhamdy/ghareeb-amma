"use strict";
/*
 * refresh.test.js - what a reload shows while the files are still on their way.
 *
 *   - before the data arrives the page already has its header and its tabs, with the right tab active;
 *   - the text fonts arrive after the data: the first render waits for them, so nothing moves afterwards;
 *   - the page comes back at the scroll position it had, in the saved colours.
 *
 * ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");

const PUBLIC = path.resolve(__dirname, "..", "public");

function staticServer(root) {
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf", ".png": "image/png", ".webp": "image/webp" };
  return http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || "/").split("?")[0]);
    if (p === "/firebase-config.js") { res.writeHead(200, { "content-type": types[".js"] }); res.end("window.FIREBASE_CONFIG={};"); return; }
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(root, p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("nf"); return; }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
}

test("refresh: the frame first, then a page that does not move", { timeout: 90000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return; }
  const server = staticServer(PUBLIC);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await context.addInitScript(() => {
      localStorage.setItem("gq-ld", "1");
      localStorage.setItem("gq-set", JSON.stringify({ mode: "light", pal: "sun", gl: 50, gv: 3, sv: 2, cm: true }));
    });
    const page = await context.newPage();
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForSelector("#app .hm");
    await page.evaluate(() => scrollTo(0, 400));
    await page.waitForFunction(() => scrollY === 400);

    let sendData, sendFonts;
    const data = new Promise((r) => { sendData = r; }), fonts = new Promise((r) => { sendFonts = r; });
    await page.route("**/words.json", async (route) => { await data; await route.continue(); });
    await page.route("**/ibm-plex-sans-arabic-*", async (route) => { await fonts; await route.continue(); });
    await page.reload({ waitUntil: "commit" });
    await page.waitForSelector("#nv .t.on");
    const frame = await page.evaluate(() => ({ header: !!document.querySelector("#app header .lgx"), home: document.querySelectorAll("#app .hm").length, tab: [...document.querySelectorAll("#nv .t")].findIndex((x) => x.classList.contains("on")), dark: document.documentElement.classList.contains("dk") }));
    assert.deepEqual(frame, { header: true, home: 0, tab: 0, dark: false }, "header, tabs and colours before the data");

    sendData();
    sendFonts();
    await page.waitForSelector("#app .hm");
    const place = () => page.evaluate(() => ({ y: scrollY, title: document.querySelector("#app h1").offsetHeight, height: document.documentElement.scrollHeight }));
    const first = await place();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(first.y, 400, "back at the same place");
    assert.deepEqual(await place(), first, "nothing moves once the page is there");
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
