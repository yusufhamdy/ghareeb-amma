"use strict";
/*
 * home-challenge.test.js - the challenge card of the home page is a way in, not a picture:
 *   - an open day opens that day, a locked day says when it opens and stays on the page;
 *   - the title and any empty place of the card open the challenge page; the button keeps going to the next day;
 *   - every day is reachable by keyboard and has a name.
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

test("home: the challenge card opens days and the challenge page", { timeout: 120000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return; }
  const server = staticServer(PUBLIC);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    for (const home of ["/", "/en/"]) for (const width of [360, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: "block" });
      await context.addInitScript(() => {
        localStorage.setItem("gq-ld", "1");
        localStorage.setItem("gq-prog", JSON.stringify({ done: [1] }));
        localStorage.setItem("gq-set", JSON.stringify({ mode: "dark", pal: "neo", gl: 50, gv: 3, sv: 2, cm: true }));
      });
      const page = await context.newPage(), tag = home + " " + width + ": ";
      const open = async () => { await page.goto(base + home + "#/", { waitUntil: "load" }); await page.waitForSelector("#app .ros .rd"); };
      const arrive = (hash) => page.waitForFunction((h) => location.hash === h, hash);
      // some days open and some locked, whatever the date of the test
      await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z"));
      await open();
      const days = await page.$$eval(".ros .rd", (all) => all.map((x) => ({ tag: x.tagName, name: x.getAttribute("aria-label"), w: x.offsetWidth, h: x.offsetHeight })));
      const links = days.filter((d) => d.tag === "A").length;
      assert.equal(days.length, 30, tag + "every day is there");
      assert.ok(links > 1 && links < 30, tag + "open and locked days (" + links + ")");
      assert.ok(days.every((d) => /\d/.test(d.name) && d.w >= 24 && d.h >= 34), tag + "each has a name and room for a finger");

      await page.click(".ros .rd:nth-child(2)");
      await arrive("#/day/2");
      await open();
      await page.focus(".ros .rd:nth-child(1)");
      await page.keyboard.press("Enter");
      await arrive("#/day/1");

      await open();
      await page.click(".ros .rd:nth-child(30)");
      await page.waitForSelector(".toast");
      assert.equal(await page.evaluate(() => location.hash), "#/", tag + "a locked day stays here");

      if (home === "/en/") assert.match(await page.textContent(".hcl"), /^[A-Za-z ]+$/, tag + "the title is translated");
      await page.click(".hcl");
      await arrive("#/challenge");
      await open();
      // an empty place near the top edge; the click waits until the card is in view and still
      const middle = await page.$eval(".hmc .box", (x) => x.offsetWidth / 2);
      await page.click(".hmc .box", { position: { x: middle, y: 6 } });
      await arrive("#/challenge");
      await open();
      await page.click(".hmc .btn");
      await arrive("#/day/2");
      await context.close();
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
