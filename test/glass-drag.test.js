"use strict";
/*
 * glass-drag.test.js - the glass-strength slider while it is dragged (the iPhone lag fix).
 *
 * While a pointer drags the slider, the glass variables (--bl --sat --g1 --g2 --gk) follow on the page, written at most
 * once a frame. The costly parts wait for the release: the refraction maps are redrawn (the "gq-glass" event, glass.js)
 * and the setting is saved once. Closing the sheet during a drag does the same. Keyboard steps apply fully at each step.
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

// the state that matters: the page's variables, a page glass surface's backdrop, the slider value, the saved record, how
// often the variables were written per frame at most, and how often the refraction was asked to redraw
const VARS = ["--bl", "--sat", "--g1", "--g2", "--gk"];
const STATE = (vars) => {
  const r = document.documentElement.style;
  const pageGlass = [...document.querySelectorAll("#app .g")].find((e) => getComputedStyle(e).backdropFilter.includes("blur("));
  return {
    root: vars.map((k) => r.getPropertyValue(k)).join("|"),
    pageBlur: pageGlass ? getComputedStyle(pageGlass).backdropFilter : null,
    value: +document.getElementById("gs").value,
    saved: JSON.parse(localStorage.getItem("gq-set") || "{}"),
    redraws: window.__redraws, perFrame: window.__perFrame,
  };
};
const COUNT = () => {
  window.__redraws = 0; window.__perFrame = 0;
  addEventListener("gq-glass", () => { window.__redraws++; });
  let frame = 0, writes = 0;
  const set = CSSStyleDeclaration.prototype.setProperty;
  CSSStyleDeclaration.prototype.setProperty = function (k, v, p) {
    if (k === "--bl" && this === document.documentElement.style) {
      const now = document.timeline.currentTime; // the same during one frame
      writes = now === frame ? writes + 1 : 1;
      frame = now;
      window.__perFrame = Math.max(window.__perFrame, writes);
    }
    return set.call(this, k, v, p);
  };
};

test("glass slider drag: the glass follows, the refraction and the saved setting wait for the release", { timeout: 180000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let br;
  try { br = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return; }
  const server = staticServer(PUBLIC);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { try { localStorage.setItem("gq-ld", "1"); localStorage.setItem("gq-set", JSON.stringify({ mode: "dark", pal: "neo", gl: 50, gv: 3, sv: 2, cm: true, snd: false })); } catch (e) {} });
    await ctx.addInitScript(COUNT);
    const p = await ctx.newPage();
    await p.goto(base + "/#/word/114-0", { waitUntil: "load" });
    await p.waitForSelector("#app .card.rel");
    const state = () => p.evaluate(STATE, VARS);
    // GQ_THEME's mapping, from the page itself
    const want = (v) => p.evaluate((v) => { const g = GQT.glass(v, true), a = (x) => "rgba(255,255,255," + x + ")"; return [g.bl, g.sat, a(g.g1), a(g.g2), g.gk].join("|"); }, v);
    await p.click('[data-a="set"]');
    await p.waitForSelector("#gs", { state: "visible" });
    await p.waitForTimeout(400);
    let s = await state();
    assert.strictEqual(s.root, await want(50), "before the drag the page has 50");
    const redraws = s.redraws;
    await p.evaluate(() => { window.__perFrame = 0; });

    // a pointer drag from the thumb to one end of the track
    const box = await p.$eval("#gs", (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; });
    await p.mouse.move(box.x + box.w / 2, box.y);
    await p.mouse.down();
    await p.mouse.move(box.x + box.w * 0.3, box.y, { steps: 5 });
    await p.mouse.move(box.x + 2, box.y, { steps: 5 });
    await p.waitForTimeout(100);
    s = await state();
    assert.ok(s.value === 0 || s.value === 100, "the drag reached the end (" + s.value + ")");
    const end = await want(s.value), blur = "blur(" + end.split("|")[0] + ")";
    assert.strictEqual(s.root, end, "during the drag the page's glass follows");
    assert.ok(s.pageBlur && s.pageBlur.includes(blur), "a page glass surface shows the dragged blur (" + s.pageBlur + ")");
    assert.strictEqual(s.perFrame, 1, "the variables are written at most once a frame (" + s.perFrame + ")");
    assert.strictEqual(s.redraws, redraws, "the refraction is not redrawn during the drag");
    assert.strictEqual(s.saved.gl, 50, "nothing is saved during the drag");

    await p.mouse.up();
    await p.waitForTimeout(150);
    s = await state();
    assert.strictEqual(s.root, end, "after the release the page has the dragged values");
    assert.ok(s.redraws > redraws, "the refraction is redrawn on the release");
    assert.deepStrictEqual([s.saved.gl, s.saved.gv], [s.value, 3], "saved on the release");

    // keyboard: each step applies fully
    await p.focus("#gs");
    await p.keyboard.press(s.value === 0 ? "ArrowUp" : "ArrowDown");
    await p.waitForTimeout(100);
    const k = await state();
    assert.notStrictEqual(k.value, s.value, "the key moved the slider");
    assert.strictEqual(k.root, await want(k.value), "a keyboard step applies to the page");
    assert.strictEqual(k.saved.gl, k.value, "a keyboard step is saved");
    assert.ok(k.redraws > s.redraws, "a keyboard step redraws the refraction");

    // the sheet closes during a drag: the last value is applied and saved
    await p.mouse.move(box.x + box.w / 2, box.y);
    await p.mouse.down();
    await p.mouse.move(box.x + box.w * 0.7, box.y, { steps: 4 });
    await p.waitForTimeout(80);
    const mid = await state();
    assert.strictEqual(mid.saved.gl, k.value, "still the old value while dragging");
    await p.evaluate(() => closeSh());
    await p.waitForTimeout(100);
    const c = await p.evaluate(() => ({ saved: JSON.parse(localStorage.getItem("gq-set")), redraws: window.__redraws }));
    await p.mouse.up();
    assert.strictEqual((await state()).root, await want(mid.value), "closing the sheet mid-drag applies the value to the page");
    assert.strictEqual(c.saved.gl, mid.value, "and saves it");
    assert.ok(c.redraws > mid.redraws, "and redraws the refraction");
    await ctx.close();
  } finally {
    await br.close();
    await new Promise((r) => server.close(r));
  }
});
