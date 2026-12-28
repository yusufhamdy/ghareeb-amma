"use strict";
/* Phase N - the rows of the home page and the word page's action buttons are
 * balanced and aligned.
 *
 * ASCII only: no Arabic literals; the typed query is a \uXXXX escape.
 *
 * Home, night and day:
 *   - at 360 / 390 / 430 / 820 px the search box, the word deck, the challenge
 *     box and the social strip share the same left and right edges (within 1px)
 *   - at 1440 px the search box and the deck end on the two edges that the
 *     challenge box spans, and the page is centered in the viewport
 *   - every button is >= 44px tall with text >= 14px, not clipped
 *   - searching takes the deck, the challenge and the strip out of the page and
 *     out of the tab order; clearing restores the exact resting rects.
 * Word page, action row:
 *   - phones: "random word" spans the row; below it two equal buttons, 10px gap
 *   - 820 / 1440 px: one centered line of three buttons, 10px gaps.
 */

const test = require("node:test");
const { layoutStable } = require("../scripts/ci/settle.cjs");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function startServer() {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || "/").split("?")[0]);
    if (p === "/") p = "/index.html";
    const file = path.join(PUBLIC, p);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end("nf");
      return;
    }
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const THEMES = [
  { name: "night", set: { mode: "dark", pal: "def", gl: 3, cm: false, gv: 2, snd: false }, scheme: "dark" },
  { name: "day", set: { mode: "light", pal: "def", gl: 3, cm: false, gv: 2, snd: false }, scheme: "light" },
];
const PHONE_WIDTHS = [360, 390, 430];
const WIDE_WIDTHS = [820, 1440];
const BLOCKS = ["#app .sb", "#app .deck", "#app .hmc .box", "#app .strip"];
const HOME_BUTTONS = ["#app .hmc .btn", '#app .hmd [data-a="next"]', "#app .cd .btn"];
const ACTIONS = ['#app .acts [data-a="rnd"]', '#app .acts [data-a="card"]', '#app .acts [data-a="share"]'];

const measure = (page, sels) => page.evaluate((sels) => sels.map((s) => {
  const e = document.querySelector(s), r = e.getBoundingClientRect();
  return { x: r.x, right: r.right, y: r.y, w: r.width, h: r.height, fs: parseFloat(getComputedStyle(e).fontSize), sw: e.scrollWidth, cw: e.clientWidth };
}), sels);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

function checkButtons(list, tag) {
  list.forEach((b, i) => {
    assert.ok(b.h >= 44, tag + ": button " + i + " height " + b.h);
    assert.ok(b.fs >= 14, tag + ": button " + i + " font size " + b.fs);
    assert.ok(b.sw <= b.cw, tag + ": button " + i + " text is clipped (" + b.sw + "/" + b.cw + ")");
  });
}

async function open(browser, base, theme, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme.scheme });
  await ctx.addInitScript((s) => localStorage.setItem("gq-set", JSON.stringify(s)), theme.set);
  const page = await ctx.newPage();
  await page.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#app .hm", { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await layoutStable(page, "#app");
  return { ctx, page };
}

test("phase N: the home rows and the word page's action buttons are balanced and aligned", { timeout: 300000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable: " + e.message); return; }
  const server = await startServer();
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    for (const theme of THEMES) for (const width of PHONE_WIDTHS.concat(WIDE_WIDTHS)) {
      const { ctx, page } = await open(browser, base, theme, width);
      const tag = theme.name + "@" + width;
      const [sb, deck, box, strip] = await measure(page, BLOCKS);

      assert.ok(near(box.x, width - box.right, 1), tag + ": the challenge box is not centered (" + box.x + " vs " + (width - box.right) + ")");
      assert.ok(near(strip.x, box.x, 1) && near(strip.right, box.right, 1), tag + ": the strip and the challenge box differ");
      if (width < 1024) {
        for (const [name, r] of [["search box", sb], ["deck", deck]]) {
          assert.ok(near(r.x, box.x, 1) && near(r.right, box.right, 1), tag + ": " + name + " " + r.x + ".." + r.right + " vs challenge box " + box.x + ".." + box.right);
        }
      } else {
        assert.ok(near(sb.right, box.right, 1), tag + ": search box right " + sb.right + " vs challenge box " + box.right);
        assert.ok(near(deck.x, box.x, 1), tag + ": deck left " + deck.x + " vs challenge box " + box.x);
        assert.ok(deck.right < sb.x, tag + ": the deck and the search box stand side by side");
      }
      checkButtons(await measure(page, HOME_BUTTONS), tag + " home");

      await page.evaluate(() => { location.hash = "#/word/78-0"; });
      await page.waitForSelector("#app .acts", { timeout: 20000 });
      await layoutStable(page, "#app");
      const [row, ...btns] = await measure(page, ["#app .acts"].concat(ACTIONS));
      const [rnd, card, share] = btns;
      checkButtons(btns, tag + " word");
      assert.ok(near(card.w, share.w, 1), tag + ": button widths " + card.w + " vs " + share.w);
      assert.ok(near(card.x - share.right, 10, 1), tag + ": button gap " + (card.x - share.right));
      assert.ok(near(card.y, share.y, 0.5), tag + ": the two buttons must not wrap");
      if (width < 600) {
        assert.ok(near(rnd.x, row.x, 1) && near(rnd.right, row.right, 1), tag + ": the random word button spans the row");
        assert.ok(near(share.x, row.x, 1) && near(card.right, row.right, 1), tag + ": the pair fills the row");
        assert.ok(near(card.y - (rnd.y + rnd.h), 10, 1), tag + ": row gap " + (card.y - rnd.y - rnd.h));
      } else {
        assert.ok(near(rnd.y, card.y, 0.5), tag + ": the three buttons share one line");
        assert.ok(near(rnd.x - card.right, 10, 1), tag + ": button gap " + (rnd.x - card.right));
        assert.ok(near(share.x - row.x, row.right - rnd.right, 1), tag + ": the buttons are not centered in the row");
      }
      await ctx.close();
    }

    // --- collapse safety -------------------------------------------------
    for (const width of [390, 1440]) {
      const { ctx, page } = await open(browser, base, THEMES[0], width);
      const rest = await measure(page, BLOCKS);
      const reachable = () => page.evaluate(() => [...document.querySelectorAll("#app .hmd :is(a,button), #app .hmc :is(a,button), #app .strip a")]
        .filter((b) => { b.focus(); const on = document.activeElement === b; b.blur(); return on; }).length);
      assert.ok(await reachable() >= 4, width + ": the controls take focus at rest");

      await page.fill("#q", "\u0627");
      await page.waitForFunction(() => document.body.classList.contains("searching"), null, { timeout: 10000 });
      await page.waitForFunction(() => [".hmd", ".hmc", ".strip"].every((s) => document.querySelector("#app " + s).getBoundingClientRect().height <= 1), null, { timeout: 10000 });
      assert.strictEqual(await reachable(), 0, width + ": a hidden control must not take focus");

      await page.fill("#q", "");
      await page.waitForFunction(() => !document.body.classList.contains("searching"), null, { timeout: 10000 });
      await page.evaluate(() => scrollTo(0, 0));
      await layoutStable(page, "#app");
      (await measure(page, BLOCKS)).forEach((back, i) => {
        const diffs = ["x", "right", "y", "w", "h"].map((k) => Math.abs(back[k] - rest[i][k]));
        assert.ok(Math.max(...diffs) <= 0.5, width + ": " + BLOCKS[i] + " did not return to its resting rect (" + JSON.stringify(diffs) + ")");
      });
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
