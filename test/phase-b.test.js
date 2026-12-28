"use strict";
/*
 * phase-b.test.js - Phase B visual-foundation acceptance.
 *
 * Loads the real public/index.html in Chromium and checks real behaviour with
 * computed styles / DOM, not just presence of CSS.
 *
 * Only ASCII is used here (no Arabic literals), so this file adds no Arabic
 * runs to the arabic-guard baseline. Each test skips cleanly when Chromium is
 * unavailable.
 */
const test = require("node:test");
const { transitionsDone } = require("../scripts/ci/settle.cjs");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const WORD_ID = "78-0"; // first word in data order (surah 78, first word)

function staticServer(root) {
  const types = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2",
  };
  return http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || "/").split("?")[0]);
    if (p === "/") p = "/index.html";
    const file = path.join(root, p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end("not found"); return;
    }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
}

async function setup(t, opts = {}) {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return null; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return null; }

  const words = fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8");
  const chRaw = fs.readFileSync(path.join(PUBLIC, "challenge.json"), "utf8");
  const server = staticServer(PUBLIC);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const set = Object.assign({ mode: "light", pal: "def", gl: 3, style: "glass", gv: 2 }, opts.set || {});

  const api = {
    base,
    async page(width, height) {
      const page = await browser.newPage({ viewport: { width: width || 390, height: height || 844 } });
      await page.emulateMedia({ colorScheme: opts.colorScheme || "light", reducedMotion: opts.reducedMotion || "no-preference" });
      await page.addInitScript({
        content:
          "window.__WORDS__=" + words + ";window.__CH__=" + chRaw + ";" +
          "try{localStorage.setItem('gq-set',JSON.stringify(" + JSON.stringify(set) + "))}catch(e){}",
      });
      await page.goto(base + "/index.html", { waitUntil: "load" });
      await page.waitForSelector("#app .hm", { timeout: 20000 });
      return page;
    },
    async close() { await browser.close(); await new Promise((r) => server.close(r)); },
  };
  return api;
}

// ---------------------------------------------------------------------------
// B1: verse highlight (item 15)
// ---------------------------------------------------------------------------
test("B1: mark is a bounded inline-block box, no underline, no overlap", { timeout: 120000 }, async (t) => {
  const env = await setup(t);
  if (!env) return;
  try {
    const page = await env.page();
    await page.evaluate((h) => { location.hash = h; }, "#/word/" + WORD_ID);
    // the highlight takes its final box (--hl-h) once the glyphs' ink is measured
    await page.waitForFunction(() => { const mk = document.querySelector("#app .ay .qcf.on .qcf-g mark"); return mk && getComputedStyle(mk).getPropertyValue("--hl-h"); }, null, { timeout: 20000 });

    const m = await page.evaluate(() => {
      const mk = document.querySelector("#app .ay .qcf-g mark");
      const ay = mk.closest(".ay");
      const cm = getComputedStyle(mk), ca = getComputedStyle(ay);
      return {
        display: cm.display,
        borderBottom: cm.borderBottomWidth,
        deco: cm.textDecorationLine,
        radius: parseFloat(cm.borderTopLeftRadius),
        bg: getComputedStyle(mk, "::before").backgroundColor, // the highlight is drawn by ::before
        color: cm.color,
        mH: parseFloat(getComputedStyle(mk, "::before").height),
        lineH: parseFloat(ca.lineHeight),
      };
    });

    assert.equal(m.display, "inline-block", "highlight is an inline-block box");
    assert.equal(m.borderBottom, "0px", "no border-bottom underline");
    assert.equal(m.deco, "none", "no text-decoration underline");
    assert.ok(m.radius >= 10, "rounded box (>=10px)");
    assert.notEqual(m.bg, "rgba(0, 0, 0, 0)", "translucent accent background present");
    assert.ok(m.mH < m.lineH, "highlight height (" + m.mH.toFixed(1) + ") stays under verse line-height (" + m.lineH.toFixed(1) + ")");
  } finally { await env.close(); }
});

// ---------------------------------------------------------------------------
// B2: search results / surah word rows as cards (item 16)
// ---------------------------------------------------------------------------
function firstWord() {
  const entries = JSON.parse(fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8"));
  return entries[0].words[0];
}

test("B2: results are one centered card column and the whole row is the hover target", { timeout: 120000 }, async (t) => {
  const env = await setup(t);
  if (!env) return;
  try {
    const page = await env.page(1440, 900);
    await page.fill("#q", firstWord());
    await page.waitForSelector("#res .list.rs .row", { timeout: 20000 });

    const info = await page.evaluate(() => {
      const box = document.querySelector("#res .list.rs");
      const row = box.querySelector(".row");
      const cb = getComputedStyle(box), cr = getComputedStyle(row);
      const rb = row.getBoundingClientRect(), bb = box.getBoundingClientRect();
      return {
        cols: cb.gridTemplateColumns.trim().split(/\s+/).length,
        maxW: parseFloat(cb.maxWidth),
        boxW: bb.width,
        centered: Math.abs((bb.left + bb.width / 2) - (window.innerWidth / 2)) < 2,
        border: cr.borderTopWidth,
        radius: parseFloat(cr.borderTopLeftRadius),
        bg: cr.backgroundImage,
        // the row is both the hover target and the painted card: one element
        rowIsCard: cr.borderTopWidth === "1px" && parseFloat(cr.borderTopLeftRadius) >= 22 && rb.height >= 76,
      };
    });
    assert.equal(info.cols, 1, "search results use one column at 1440px");
    assert.ok(info.maxW <= 720, "results column is capped at 720px");
    assert.ok(info.centered, "results column is centered");
    assert.equal(info.border, "1px", "each result is its own bordered card");
    assert.ok(info.radius >= 22, "result card has the card radius");
    assert.ok(info.bg.includes("gradient"), "result card paints a card surface, not a shared list");
    assert.ok(info.rowIsCard, "the hover target is the whole card (bounding box == card)");

    // hovering applies to the whole card row
    const before = await page.$eval("#res .list.rs .row", (e) => getComputedStyle(e).transform);
    await page.hover("#res .list.rs .row");
    await transitionsDone(page, "#res .list.rs .row");
    const after = await page.$eval("#res .list.rs .row", (e) => getComputedStyle(e).transform);
    assert.notEqual(before, after, "hovering the row transforms the whole card");
  } finally { await env.close(); }
});

// ---------------------------------------------------------------------------
// B3: a saved "shade" style (removed) shows glass; even day tiles (items 17, 18)
// ---------------------------------------------------------------------------
test("B3: a saved shade style shows glass: surah rows are rectangles, day tiles are even touch targets", { timeout: 120000 }, async (t) => {
  const env = await setup(t, { set: { style: "shade" } });
  if (!env) return;
  try {
    const page = await env.page(390, 844);
    await page.evaluate(() => { location.hash = "#/surahs"; });
    await page.waitForSelector("#app .list.sl .row", { timeout: 20000 });
    const card = await page.evaluate(() => {
      const r = document.querySelector("#app .list.sl .row").getBoundingClientRect();
      const list = getComputedStyle(document.querySelector("#app .list.sl"));
      return {
        w: r.width, h: r.height,
        shade: document.body.classList.contains("shade") || document.documentElement.classList.contains("shade"),
        blur: list.backdropFilter, bg: list.backgroundImage,
      };
    });
    assert.ok(!card.shade, "the shade style is never applied");
    assert.ok(card.blur.includes("blur") && card.bg.includes("gradient"), "the surah list is a glass surface");
    assert.ok(card.w > card.h, "surah row width (" + card.w.toFixed(0) + ") > height (" + card.h.toFixed(0) + ")");

    await page.evaluate(() => { location.hash = "#/challenge"; });
    await page.waitForSelector("#app .cg .dy", { timeout: 20000 });
    const tiles = await page.$$eval("#app .cg .dy", (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, w: r.width, h: r.height }; }));
    assert.ok(tiles.every((r) => r.w >= 44 && Math.abs(r.w - r.h) < 0.5 && Math.abs(r.w - tiles[0].w) < 0.5), "day tiles are equal squares of at least 44px (got " + tiles[0].w + "x" + tiles[0].h + ")");
    const steps = tiles.slice(1, 6).map((r, i) => Math.abs(r.x - tiles[i].x));
    assert.ok(Math.max(...steps) - Math.min(...steps) < 1, "day tiles are evenly spaced (" + steps.map((s) => s.toFixed(1)) + ")");
  } finally { await env.close(); }
});

// ---------------------------------------------------------------------------
// B4: per-theme hover / press / focus + centered social tile (items 12, 13)
// ---------------------------------------------------------------------------
test("B4: hovering a glass link shows a soft shadow without moving, social tile is centered, reduced-motion keeps transform none", { timeout: 120000 }, async (t) => {
  const env = await setup(t);
  if (!env) return;
  try {
    const page = await env.page(900, 900);
    const cardSel = "#app .wp a.g.bk";
    await page.evaluate((h) => { location.hash = h; }, "#/word/" + WORD_ID);
    await page.waitForSelector(cardSel, { timeout: 20000 });
    await page.waitForTimeout(700);

    const t0 = await page.$eval(cardSel, (e) => getComputedStyle(e).transform);
    await page.hover(cardSel);
    await transitionsDone(page, cardSel);
    const t1 = await page.$eval(cardSel, (e) => ({ tr: getComputedStyle(e).transform, sh: getComputedStyle(e).boxShadow }));
    assert.equal(t1.tr, t0, "hovering a glass link does not move it (shadow only)");
    assert.ok(t1.sh !== "none", "hovering a glass link applies a soft shadow/glow");

    // social icon: the ::before disc shares the icon box centre
    await page.evaluate(() => { location.hash = "#/"; });
    await page.waitForSelector("#app .so", { timeout: 20000 });
    const so = await page.evaluate(() => {
      const el = document.querySelector("#app .so");
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el, "::before");
      const px = (v) => parseFloat(v) || 0;
      const l = px(cs.left), rt = px(cs.right), tp = px(cs.top), bt = px(cs.bottom);
      // pseudo centre = element centre shifted by the asymmetric insets
      const dx = (rt - l) / 2, dy = (bt - tp) / 2;
      return { dx, dy, w: px(cs.width), h: px(cs.height), ew: r.width, eh: r.height };
    });
    assert.ok(Math.abs(so.dx) < 1 && Math.abs(so.dy) < 1, "social ::before is centred on the icon box");
  } finally { await env.close(); }

  const rmv = await setup(t, { reducedMotion: "reduce" });
  if (!rmv) return;
  try {
    const page = await rmv.page(900, 900);
    const cardSel = "#app .wp a.g.bk";
    await page.evaluate((h) => { location.hash = h; }, "#/word/" + WORD_ID);
    await page.waitForSelector(cardSel, { timeout: 20000 });
    await page.hover(cardSel);
    await transitionsDone(page, cardSel);
    const tr = await page.$eval(cardSel, (e) => getComputedStyle(e).transform);
    assert.equal(tr, "none", "prefers-reduced-motion disables hover transform (colour only)");
  } finally { await rmv.close(); }
});

// ---------------------------------------------------------------------------
// B5: floating settings gear (item 4)
// ---------------------------------------------------------------------------
test("B5: the settings gear is fixed and stays in view while scrolling", { timeout: 120000 }, async (t) => {
  const env = await setup(t);
  if (!env) return;
  try {
    const page = await env.page(390, 700);
    await page.waitForSelector('#gear', { timeout: 20000 });
    const g = '#gear';
    const a = await page.$eval(g, (e) => {
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      return { top: r.top, w: r.width, h: r.height, pos: cs.position, z: cs.zIndex, hasGearPath: e.querySelectorAll("svg path").length > 0 };
    });
    assert.equal(a.pos, "fixed", "gear is position:fixed");
    assert.ok(a.w >= 44 && Math.abs(a.w - a.h) < 0.5, "gear is a round touch target of at least 44px");
    assert.ok(a.hasGearPath, "gear button renders the gear glyph");

    await page.evaluate(() => scrollTo(0, 800));
    const b = await page.$eval(g, (e) => {
      const r = e.getBoundingClientRect();
      return { top: r.top, inView: r.top >= 0 && r.bottom <= window.innerHeight };
    });
    assert.equal(Math.round(b.top), Math.round(a.top), "gear top is unchanged after scrolling 800px");
    assert.ok(b.inView, "gear remains inside the viewport while scrolling");
  } finally { await env.close(); }
});

// ---------------------------------------------------------------------------
// B6: button icons + forward arrows (item 14)
// ---------------------------------------------------------------------------
test("B6: action buttons carry icons and forward arrows sit last", { timeout: 120000 }, async (t) => {
  const env = await setup(t);
  if (!env) return;
  try {
    const page = await env.page(900, 900);
    const btn = (sel) => page.$eval(sel, (e) => ({
      svg: !!e.querySelector("svg"),
      first: e.firstElementChild ? e.firstElementChild.tagName.toLowerCase() : null,
      last: e.lastElementChild ? e.lastElementChild.tagName.toLowerCase() : null,
      d: e.lastElementChild && e.lastElementChild.tagName.toLowerCase() === "svg"
        ? (e.lastElementChild.querySelector("path") || {}).getAttribute("d") : null,
    }));

    await page.waitForSelector('#app [data-a="next"]', { timeout: 20000 });
    const next = await btn('#app [data-a="next"]');
    assert.equal(next.first, "svg", "another-word button: the icon is at the start of the button");
    const know = await btn("#app .cd .cda a.btn");
    assert.ok(know.svg && know.last === "svg", "know-the-meaning link: the forward arrow is at the end");

    await page.evaluate(() => { location.hash = "#/word/" + "78-0"; });
    await page.waitForSelector('#app [data-a="card"]', { timeout: 20000 });
    assert.ok((await btn('#app [data-a="card"]')).svg, "save-as-image button has the download icon");
    assert.ok((await btn('#app [data-a="rnd"]')).svg, "word-page draw button has the shuffle icon");
    assert.equal((await btn('#app .wp a.bk[data-r^="#/surah/"]')).first, "svg", "the back chip starts with its arrow");

    await page.evaluate(() => { location.hash = "#/day/1"; });
    await page.waitForSelector("#app .cw.dnav .nx", { timeout: 20000 });
    const fwd = await page.$eval("#app .cw.dnav .nx", (e) => (e.querySelector(":scope>svg path") || {}).getAttribute("d"));
    assert.ok((fwd || "").includes("M15 5l-7 7 7 7"), "the next pill's chevron points left");
  } finally { await env.close(); }
});

// ---------------------------------------------------------------------------
// B7: quiz answer glyphs (decorative, aria-hidden)
// ---------------------------------------------------------------------------
test("B7: ok/bad options show a decorative aria-hidden check/cross glyph", { timeout: 120000 }, async (t) => {
  const env = await setup(t);
  if (!env) return;
  try {
    const page = await env.page(900, 900);
    let sawBad = false, sawOk = false;
    // Keep answering (next question, or a new quiz after the result screen),
    // rotating the picked option, until a wrong pick shows its cross glyph.
    // Bounded: each pick is wrong with probability 3/4, so 30 tries never all hit.
    await page.evaluate(() => { location.hash = "#/quiz"; });
    for (let pick = 0; pick < 30 && !sawBad; pick++) {
      await page.waitForSelector('#app .opts .opt:not([disabled]), #app [data-a="qre"]', { timeout: 20000 });
      if (await page.$('#app [data-a="qre"]')) {
        await page.click('#app [data-a="qre"]');
        await page.waitForSelector("#app .opts .opt:not([disabled])", { timeout: 20000 });
      }
      const count = await page.$$eval("#app .opts .opt", (els) => els.length);
      await page.click('#app .opt[data-o="' + (pick % count) + '"]');
      await page.waitForSelector("#app .opt.ok", { timeout: 20000 });
      const r = await page.evaluate(() => {
        const ok = document.querySelector("#app .opt.ok");
        const bad = document.querySelector("#app .opt.bad");
        const g = (el) => {
          const s = el && el.querySelector("svg");
          return s ? s.getAttribute("aria-hidden") === "true" && !!s.querySelector("path") : false;
        };
        return { ok: g(ok), bad: bad ? g(bad) : null };
      });
      assert.ok(r.ok, "the correct option carries an aria-hidden check glyph");
      sawOk = true;
      if (r.bad) { assert.ok(r.bad, "the wrong option carries an aria-hidden cross glyph"); sawBad = true; }
      else await page.click('#app [data-a="qn"]');
    }
    assert.ok(sawOk, "quiz produced an ok option");
    assert.ok(sawBad, "quiz produced a wrong (bad) option across picks");
  } finally { await env.close(); }
});
