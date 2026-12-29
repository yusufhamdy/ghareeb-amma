"use strict";
/*
 * settings-panel.test.js - the settings panel's controls move in place.
 *
 *   - choosing an appearance keeps the same elements (the panel is not rebuilt), so the pill slides to the option;
 *   - the pill can be dragged: the theme changes on the release only, to the option under the pointer;
 *   - the drawn slider stays under the pointer and matches the native range, right-to-left and left-to-right;
 *   - closing the panel hides it, and restoring the defaults moves every control back.
 *
 * ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { transitionsDone } = require("../scripts/ci/settle.cjs");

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

const centre = (page, selector) => page.$eval(selector, (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
const mode = (page) => page.evaluate(() => [set.mode, document.querySelector("#sh .segi .on").dataset.m, document.documentElement.classList.contains("dk")].join());

test("settings panel: in-place changes, the draggable pill and the slider", { timeout: 120000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return; }
  const server = staticServer(PUBLIC);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    for (const home of ["/", "/en/"]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.addInitScript(() => localStorage.setItem("gq-set", JSON.stringify({ mode: "dark", pal: "lav", gl: 50, gv: 3, sv: 2 })));
      await page.goto(base + home, { waitUntil: "load" });
      await page.waitForSelector("#app .hm");
      await page.click("#gear");
      await page.waitForSelector("#gs");
      await transitionsDone(page, "#sh .p");
      await page.evaluate(() => { window.__pill = document.querySelector("#sh .si"); });

      await page.click('#sh [data-m="light"]');
      assert.equal(await mode(page), "light,light,false", home + " a tap changes the appearance");
      assert.ok(await page.evaluate(() => window.__pill.isConnected), home + " the panel is not rebuilt");
      await transitionsDone(page, "#sh .si");
      const day = await centre(page, '#sh [data-m="light"]'), night = await centre(page, '#sh [data-m="dark"]');
      assert.ok(Math.abs((await centre(page, "#sh .si")).x - day.x) < 1.5, home + " the pill is under the chosen option");

      await page.mouse.move(day.x, day.y);
      await page.mouse.down();
      await page.mouse.move(night.x, night.y, { steps: 8 });
      assert.equal(await mode(page), "light,light,false", home + " nothing changes during the drag");
      await page.mouse.up();
      assert.equal(await mode(page), "dark,dark,true", home + " the release picks the option under the pointer");

      const thumb = await centre(page, "#sh .gm i"), way = night.x < day.x ? 1 : -1;
      await page.mouse.move(thumb.x, thumb.y);
      await page.mouse.down();
      await page.mouse.move(thumb.x + way * 90, thumb.y, { steps: 6 });
      await transitionsDone(page, "#sh .gm");
      const dragged = await centre(page, "#sh .gm i");
      assert.ok(Math.abs(dragged.x - (thumb.x + way * 90)) < 3, home + " the thumb stays under the pointer (" + dragged.x + ")");
      assert.ok(+(await page.inputValue("#gs")) < 50, home + " towards the start is less glass");
      await page.mouse.up();

      await page.click('#sh [data-a="reset"]');
      assert.equal(await page.inputValue("#gs"), "100", home + " the defaults move the slider back");
      assert.equal(await page.getAttribute('#sh [data-p="def"]', "aria-checked"), "true");
      await page.keyboard.press("Escape");
      await page.waitForSelector("#sh", { state: "hidden" });
      await page.close();
    }
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
