/*
 * slow-network.test.js - the service worker on a bad connection (handbook 3.2): a page and its data that take too long
 * are served from the cache, a drawing seen once and the Mushaf page fonts are there offline, and a new version of the
 * worker keeps the fonts.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".ttf": "font/ttf" };

// a server that can hold every answer back; it says how often each file was asked for
function serve() {
  const state = { delay: 0, asked: {}, version: "" };
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(req.url.split("?")[0]);
    const file = path.join(PUBLIC, name.endsWith("/") ? name + "index.html" : name);
    state.asked[name] = (state.asked[name] || 0) + 1;
    setTimeout(() => {
      if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
      let body = fs.readFileSync(file);
      if (name === "/sw.js" && state.version) body = body.toString().replace(/ghareeb-pwa-v\d+/, state.version);
      res.end(body);
    }, state.delay);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, state, base: "http://localhost:" + server.address().port })));
}

// waitForFunction does not wait for a promise, and everything about caches is one
async function until(page, check, arg) {
  for (const end = Date.now() + 20000; Date.now() < end; await page.waitForTimeout(100)) if (await page.evaluate(check, arg)) return;
  throw new Error("timed out waiting for the caches");
}

test("a slow network gets the kept copy; drawings and fonts work offline and survive a new version", { timeout: 120000 }, async (t) => {
  let browser;
  try { browser = await require("playwright").chromium.launch(); } catch (e) { return t.skip("chromium unavailable: " + e.message); }
  const { server, state, base } = await serve();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => localStorage.setItem("gq-ld", "1"));
    const page = await context.newPage();
    const active = () => page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true })); });
    await page.goto(base + "/");
    await active();
    await page.goto(base + "/#/");
    await page.reload();
    await page.waitForSelector("#app .hm");

    // one drawing (its picture and a range of its video) and one page font
    const font = "/fonts/qcf-v2/" + fs.readdirSync(path.join(PUBLIC, "fonts/qcf-v2")).find((f) => /^QCF.*\.ttf$/.test(f));
    const get = (url, range) => page.evaluate(async ([u, r]) => { const x = await fetch(u, r ? { headers: { Range: r } } : {}); return { status: x.status, size: (await x.arrayBuffer()).byteLength }; }, [url, range]);
    await get("/clips/al-ala-5.webp");
    assert.deepEqual(await get("/clips/al-ala-5.mp4", "bytes=0-99"), { status: 206, size: 100 });
    await get(font);
    await until(page, async (f) => !!(await (await caches.open("ghareeb-fonts-v1")).match(f)), font);

    // the page answers in much less time than the network needs
    state.delay = 9000;
    const started = Date.now();
    await page.reload({ waitUntil: "commit" });
    await page.waitForSelector("#app .hm", { timeout: 8500 });
    assert.ok(Date.now() - started < 8500, "the kept page opened in " + (Date.now() - started) + " ms");
    state.delay = 0;

    // a new version of the worker: the old cache goes, the fonts and drawings stay
    state.version = "ghareeb-pwa-v9999";
    await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); const old = await caches.open("ghareeb-pwa-v1"); await old.put("/fonts/qcf-v2/moved.woff2", new Response("font")); await reg.update(); });
    await until(page, async () => { const names = await caches.keys(); return names.includes("ghareeb-pwa-v9999") && names.filter((n) => n.startsWith("ghareeb-pwa-")).length === 1; });
    assert.ok(await page.evaluate(async () => !!(await (await caches.open("ghareeb-fonts-v1")).match("/fonts/qcf-v2/moved.woff2"))), "a font kept by an older version moves over");

    await context.setOffline(true);
    server.closeAllConnections();
    assert.equal((await get(font)).status, 200, "the page font is there offline");
    assert.equal((await get("/clips/al-ala-5.webp")).status, 200, "the drawing's picture is there offline");
    assert.deepEqual(await get("/clips/al-ala-5.mp4", "bytes=100-199"), { status: 206, size: 100 }, "and its video");
  } finally { await browser.close(); server.closeAllConnections(); server.close(); }
});
