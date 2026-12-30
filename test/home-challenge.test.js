"use strict";
/*
 * home-challenge.test.js - the challenge card of the home page is a way in, not a picture:
 *   - its ring has one mark per day in the state of that day, and a name that says how many are done;
 *   - it names the next day and shows that day's words;
 *   - the title and any place of the card, the ring too, open the challenge page; the button goes to the next day.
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

test("home: the challenge card shows the progress and opens the challenge", { timeout: 120000 }, async (t) => {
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
      const open = async () => { await page.goto(base + home + "#/", { waitUntil: "load" }); await page.waitForSelector("#app .rng svg"); };
      const arrive = (hash) => page.waitForFunction((h) => location.hash === h, hash);
      // some days open and some locked, whatever the date of the test
      await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z"));
      await open();
      const ring = await page.$eval(".rng svg", (svg) => ({ marks: [...svg.querySelectorAll("path")].map((x) => x.className.baseVal).join(" "), name: svg.getAttribute("aria-label") }));
      assert.match(ring.marks, /^k1 k2( k3)+( k4)+$/, tag + "one done, one next, some open and some locked");
      assert.equal(ring.marks.split(" ").length, 30, tag + "every day is there");
      assert.match(ring.name, /1.*30/, tag + "the ring says how many are done");
      assert.match(await page.textContent(".rng b"), /2/, tag + "the next day is named");
      const words = JSON.parse(fs.readFileSync(path.join(PUBLIC, "challenge.json"), "utf8")).days.find((d) => d.d === 2).w.length;
      assert.equal(await page.$$eval(".hmc .nw span", (all) => all.filter((x) => x.textContent.trim()).length), words, tag + "with all its words");
      const tiles = await page.$$eval(".hmc .nw span", (all) => all.map((x) => ({ w: x.offsetWidth, h: x.offsetHeight, over: x.firstChild.offsetWidth - x.offsetWidth, size: getComputedStyle(x.firstChild).fontSize })));
      assert.ok(tiles.every((x) => Math.abs(x.w - tiles[0].w) <= 1 && x.h === tiles[0].h && x.size === tiles[0].size && x.over < 0), tag + "in equal tiles, one text size, nothing cut");

      await page.click(".rng svg", { force: true });
      await arrive("#/challenge");
      await open();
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
