"use strict";
/*
 * install-banner.test.js - the "install the app" banner and footer link (public/install.js).
 *
 * Unit: the user agent decides the banner kind (Android Chrome, iOS 26 and iOS 18 Safari, Instagram, TikTok,
 * Facebook, other iPhone browsers, desktop). Browser: the banner opens by itself after a delay, never while an ayah
 * plays, twice at most and 30 days apart, closes with X, "not now" or Escape, never shows when installed, sits above the bottom nav,
 * has a 44x44 close button lined up with the logo and the title, the Android prompt runs on "install" and hides on
 * appinstalled, the footer link shows only where install is possible and reopens the banner, the arrows keep clear of
 * the card, the nav and the header, the step numbers read "1." right to left, and the arrow does not move with reduced
 * motion. Static word and surah pages: the same banner and footer link, once per visit across them and the app, the
 * service worker registered, and the install additions are the only change to those pages (never inside an SEO field).
 * ASCII only: the texts come from install.js itself. Skips cleanly when Chromium is unavailable.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { appReady } = require("../scripts/ci/settle.cjs");
const { pathToFileURL } = require("url");
const { detect, TEXT } = require("../public/install.js");

const PUBLIC = path.resolve(__dirname, "..", "public");
const WORDS_JSON = fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8");
const CLOSE = "\u0625\u063A\u0644\u0627\u0642";
const INSTALL = "\u062A\u062B\u0628\u064A\u062A \u0643\u062A\u0637\u0628\u064A\u0642";
const WORD_PAGE = "/word/" + fs.readdirSync(path.join(PUBLIC, "word")).filter((f) => f.endsWith(".html")).sort()[0];
const SURAH_PAGE = "/surah/" + fs.readdirSync(path.join(PUBLIC, "surah")).filter((f) => f.endsWith(".html")).sort()[0];

const UA = {
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  ios26: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  ios18: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iosNoVersion: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari/604.1",
  iosChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  instagramIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 361.0.0.35.82 (iPhone15,2; iOS 18_5; en_US; en; scale=3.00; 1179x2556; 674117118)",
  instagramAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36 Instagram 361.0.0.46.88 Android",
  tiktokIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_37.5.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/ar Region/EG",
  tiktokAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 trill_370504 BytedanceWebview/d8a21c6",
  facebookIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.41.105;FBBV/672345643;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.5;FBSS/3;FBLC/ar_AR]",
  desktop: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

test("UA: each browser gets the right banner kind", () => {
  assert.strictEqual(detect(UA.android, true), "prompt", "Android Chrome with the browser's prompt");
  assert.strictEqual(detect(UA.android, false), null, "Android Chrome before (or without) the prompt");
  assert.strictEqual(detect(UA.ios26, false), "ios26", "iOS 26 Safari: Version/26, OS number frozen at 18_6");
  assert.strictEqual(detect(UA.ios26.replace("Version/26.0", "Version/27.1"), false), "ios26", "later Safari");
  assert.strictEqual(detect(UA.ios18, false), "iosOld", "iOS 18 Safari");
  assert.strictEqual(detect(UA.iosNoVersion, false), "ios26", "unsure: the iOS 26 steps");
  assert.strictEqual(detect(UA.iosChrome, false), null, "Chrome on iPhone is not Safari");
  for (const k of ["instagramIos", "instagramAndroid", "tiktokIos", "tiktokAndroid", "facebookIos"]) {
    assert.strictEqual(detect(UA[k], false), "inapp", k);
    assert.strictEqual(detect(UA[k], true), "inapp", k + " even if a prompt came");
  }
  assert.strictEqual(detect(UA.desktop, false), null, "desktop without the prompt");
  assert.strictEqual(detect(UA.desktop, true), "prompt", "desktop Chrome with the prompt");
});

test("texts: one title per kind, steps numbered from 1, Western digits", () => {
  assert.strictEqual(TEXT.ios26.title, TEXT.prompt.title);
  assert.strictEqual(TEXT.iosOld.title, TEXT.prompt.title);
  assert.notStrictEqual(TEXT.inapp.title, TEXT.prompt.title);
  assert.deepStrictEqual(Object.keys(TEXT).map((k) => TEXT[k].steps.length), [0, 3, 2, 2]);
  for (const k of Object.keys(TEXT)) {
    TEXT[k].steps.forEach((s, i) => assert.ok(s.startsWith(i + 1 + ". "), k + " step " + (i + 1)));
    assert.ok(!/[\u0660-\u0669\u06F0-\u06F9]/.test(TEXT[k].title + TEXT[k].steps.join("")), k + ": no Eastern digits");
  }
});

function staticServer(root) {
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf" };
  return http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || "/").split("?")[0]);
    if (p === "/") p = "/index.html";
    const file = path.join(root, p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
}

// standalone: the page runs as the installed app (display-mode standalone and navigator.standalone).
function initScript(opts) {
  // the banner's 8 s wait is skipped, its other timers are not
  const wait = "{const st=window.setTimeout;window.setTimeout=(f,d,...a)=>st(f,d===8000&&!window.__wait?0:d,...a);}";
  let s = wait + (opts.static ? "" : "if(location.pathname==='/index.html'){window.__WORDS__=" + WORDS_JSON + ";window.__CH__=[];}");
  if (opts.standalone) {
    s += "(()=>{const mm=window.matchMedia.bind(window);window.matchMedia=(q)=>/display-mode:\\s*standalone/.test(q)?Object.assign(mm('(min-width:0px)'),{matches:true,media:q}):mm(q);" +
      "Object.defineProperty(navigator,'standalone',{get:()=>true});})();";
  }
  return s;
}

async function open(context, base, opts = {}) {
  const page = await context.newPage();
  await page.addInitScript({ content: initScript(opts) });
  if (opts.reducedMotion) await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(base + (opts.path || "/index.html"), { waitUntil: "load" });
  await appReady(page);
  return page;
}
async function go(page, base, p) {
  await page.goto(base + p, { waitUntil: "load" });
  await appReady(page);
}

// Fires the browser's install prompt the way Chrome does; prompt() records the call.
const firePrompt = (page) => page.evaluate(() => {
  window.__prompted = 0;
  const e = new Event("beforeinstallprompt", { cancelable: true });
  e.prompt = () => { window.__prompted++; return Promise.resolve(); };
  e.userChoice = Promise.resolve({ outcome: "accepted" });
  window.dispatchEvent(e);
  return new Promise((r) => setTimeout(r, 30)); // the banner opens in a later task
});

// The banner and its geometry; arrows are measured at rest (their animation removed for the measurement).
const state = (page) => page.evaluate(() => {
  const b = document.getElementById("inst");
  if (b) b.getAnimations().forEach((x) => x.finish()); // measured at rest, after it has risen
  const r = (e) => { if (!e) return null; const x = e.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, left: x.left, right: x.right, w: x.width, h: x.height, cy: x.top + x.height / 2 }; };
  const fi = document.querySelector("footer .fi");
  const ars = [...document.querySelectorAll(".inst-ar")];
  const anim = ars[0] ? getComputedStyle(ars[0]).animationName : null;
  ars.forEach((a) => { a.style.animation = "none"; });
  const arrowRects = ars.map(r);
  ars.forEach((a) => { a.style.animation = ""; });
  let title1 = null, digits = [];
  if (b) {
    const t = b.querySelector(".inst-t").firstChild, range = document.createRange();
    range.setStart(t, 0); range.setEnd(t, 1); title1 = r(range);
    // each step's number: is the digit to the right of its period?
    digits = [...b.querySelectorAll(".inst-n")].map((n) => {
      const d = document.createRange(), p = document.createRange();
      d.setStart(n.firstChild, 0); d.setEnd(n.firstChild, 1); p.setStart(n.firstChild, 1); p.setEnd(n.firstChild, 2);
      return d.getBoundingClientRect().left > p.getBoundingClientRect().left;
    });
  }
  return {
    shown: !!b,
    kind: b ? b.className.split(" ")[1].replace("inst-", "") : null,
    solo: b ? b.classList.contains("inst-solo") : null,
    title: b ? b.querySelector(".inst-t").textContent : null,
    steps: b ? [...b.querySelectorAll(".inst-s")].map((s) => s.textContent) : [],
    digits,
    go: b && b.querySelector(".inst-go") ? b.querySelector(".inst-go").textContent : null,
    goBox: b ? r(b.querySelector(".inst-go")) : null,
    goLines: b && b.querySelector(".inst-go") ? (() => { const range = document.createRange(); range.selectNodeContents(b.querySelector(".inst-go")); return new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size; })() : null,
    x: b ? Object.assign(r(b.querySelector(".inst-x")), { label: b.querySelector(".inst-x").getAttribute("aria-label") }) : null,
    xc: b ? r(b.querySelector(".inst-xc")) : null,
    lg: b ? r(b.querySelector(".inst-lg")) : null,
    text: b ? r(b.querySelector(".inst-b")) : null,
    title1,
    titleBox: b ? r(b.querySelector(".inst-t")) : null,
    titleLines: b ? Math.round(b.querySelector(".inst-t").getBoundingClientRect().height / parseFloat(getComputedStyle(b.querySelector(".inst-t")).lineHeight)) : null,
    logo: b ? getComputedStyle(b.querySelector(".inst-lg")).backgroundImage : null,
    no: b ? r(b.querySelector(".inst-no")) : null,
    box: r(b), nav: r(document.getElementById("nv")), vh: innerHeight,
    header: r(document.querySelector("header .lgx")), gear: r(document.getElementById("gear")),
    arrows: ars.map((a) => a.className.replace("inst-ar inst-ar-", "")), arrowRects,
    arrowAnim: anim,
    link: fi ? getComputedStyle(fi).display !== "none" : null,
    sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller) || null,
  };
});

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, msg + " (" + a.toFixed(1) + " vs " + b.toFixed(1) + ")");
const apart = (a, b, gap) => a.right + gap <= b.left || b.right + gap <= a.left || a.bottom + gap <= b.top || b.bottom + gap <= a.top;

// The close button looks and sits the same in every state: a 34px circle in a 44x44 target, as far from the top and
// left edges as the logo is from the top and right ones, centred on the title's first line. Android: the install button
// on its own row under the title, its text on one line, so the title keeps its width.
function checkClose(s) {
  assert.strictEqual(s.x.label, CLOSE);
  assert.ok(s.x.w >= 44 && s.x.h >= 44, "close target " + s.x.w + "x" + s.x.h);
  assert.deepStrictEqual([s.xc.w, s.xc.h], [34, 34], "the visible circle");
  near(s.xc.left - s.box.left, s.box.right - s.lg.right, 1.5, "side inset: the circle like the logo");
  near(s.xc.top - s.box.top, s.lg.top - s.box.top, 1.5, "top inset: the circle like the logo");
  near(s.xc.cy, s.title1.cy, 2.5, "the circle centred on the title's first line");
  if (s.kind === "prompt") {
    assert.ok(s.goBox.top >= s.titleBox.bottom, "the install button on its own row, under the title");
    near(s.goBox.right, s.titleBox.right, 1, "the button lines up with the title's start");
    assert.strictEqual(s.goLines, 1, "the button text on one line");
    assert.ok(s.no.h >= 44 && Math.abs(s.no.top - s.goBox.top) < 1 && s.no.left >= s.box.left, "\"not now\" beside it, inside the card");
    assert.ok(s.goBox.h >= 44, "the install button is a full target (" + s.goBox.h + ")");
    assert.ok(s.titleLines <= 2, "the title keeps its width (" + s.titleLines + " lines)");
  }
}
function checkSteps(s, kind) {
  assert.strictEqual(s.kind, kind);
  assert.strictEqual(s.title, TEXT[kind].title);
  assert.deepStrictEqual(s.steps, TEXT[kind].steps, "the texts are unchanged");
  assert.deepStrictEqual(s.digits, TEXT[kind].steps.map(() => true), "each number reads digit then period, right to left");
}

test("browser: banner per kind, session show/hide, standalone, footer link", { timeout: 240000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable"); return; }
  const server = staticServer(PUBLIC);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const phone = (ua) => browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: ua });
  try {
    await t.test("iOS 26 Safari: steps, arrow to the bottom right, X, then not again for 30 days", async () => {
      const ctx = await phone(UA.ios26);
      const page = await open(ctx, base);
      const s = await state(page);
      checkSteps(s, "ios26");
      assert.strictEqual(s.go, null);
      assert.match(s.logo, /logo-(day|night-neo)\.svg/, "the mark of the header logo");
      checkClose(s);
      assert.deepStrictEqual(s.arrows, ["end"]);
      const a = s.arrowRects[0];
      assert.ok(a.top >= s.box.bottom + 4, "the arrow is clear of the card's edge");
      assert.ok(s.box.right - a.right >= 28 && a.left > s.box.left + s.box.w / 2, "bottom right, away from the corner");
      assert.ok(a.bottom + 6 <= s.nav.top, "the arrow, at the end of its bounce, stays above the nav");
      assert.notStrictEqual(s.arrowAnim, "none", "the arrow moves");
      assert.ok(s.link, "footer link shown");

      await page.click(".inst-x");
      assert.strictEqual((await state(page)).shown, false, "X hides it");
      await page.reload({ waitUntil: "load" });
      await appReady(page);
      assert.strictEqual((await state(page)).shown, false, "not on the next page");
      assert.ok((await state(page)).link, "the footer link stays");
      await page.click("#app .ft .fi");
      const again = await state(page);
      assert.strictEqual(again.kind, "ios26", "the footer link opens the banner");
      assert.strictEqual(await page.evaluate(() => location.hash), "", "the link does not route");
      await ctx.close();

    });

    await t.test("twice at most, 30 days apart; not while an ayah plays; Escape closes it", async () => {
      const ctx = await phone(UA.ios26);
      const page = await open(ctx, base);
      const days = (n) => page.evaluate((n) => { const s = JSON.parse(localStorage.getItem("gq-inst")); s.t = Date.now() - n * 864e5; localStorage.setItem("gq-inst", JSON.stringify(s)); }, n);
      const reopen = async () => { await page.reload({ waitUntil: "load" }); await appReady(page); return (await state(page)).shown; };
      assert.ok((await state(page)).shown, "the first time");
      await page.keyboard.press("Escape");
      assert.strictEqual((await state(page)).shown, false, "Escape closes it");
      await days(29);
      assert.strictEqual(await reopen(), false, "29 days later");
      await days(31);
      assert.strictEqual(await reopen(), true, "31 days later");
      await days(400);
      assert.strictEqual(await reopen(), false, "never a third time");
      await ctx.close();

      const ctx2 = await phone(UA.ios26);
      await ctx2.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.documentElement.classList.add("gq-play")));
      assert.strictEqual((await state(await open(ctx2, base))).shown, false, "it waits while an ayah plays");
      await ctx2.close();
    });

    await t.test("older iOS; shown once per visit: a reload without X does not show it again", async () => {
      const ctx = await phone(UA.ios18);
      const page = await open(ctx, base);
      const s = await state(page);
      checkSteps(s, "iosOld");
      checkClose(s);
      assert.deepStrictEqual(s.arrows, ["mid"]);
      near(s.arrowRects[0].left + s.arrowRects[0].w / 2, s.box.left + s.box.w / 2, 1, "the arrow at the centre");
      assert.ok(s.arrowRects[0].bottom + 6 <= s.nav.top, "above the nav");
      await page.reload({ waitUntil: "load" });
      await appReady(page);
      assert.strictEqual((await state(page)).shown, false);
      await ctx.close();
    });

    await t.test("in-app browsers: open-in-browser steps and an arrow to the top, clear of the header", async () => {
      for (const ua of [UA.instagramIos, UA.tiktokAndroid, UA.facebookIos]) {
        const ctx = await phone(ua);
        const page = await open(ctx, base);
        const s = await state(page);
        checkSteps(s, "inapp");
        checkClose(s);
        assert.deepStrictEqual(s.arrows, ["top"]);
        const a = s.arrowRects[0], bounced = Object.assign({}, a, { top: a.top - 3 });
        assert.ok(a.top <= 8 && 390 - a.right <= 16, "at the top-right corner");
        assert.ok(apart(bounced, s.header, 8) && apart(bounced, s.gear, 8), "a clear gap to the logo and the settings button");
        await page.click(".inst-x");
        assert.deepStrictEqual((await state(page)).arrows, [], "X removes the top arrow too");
        await ctx.close();
      }
    });

    await t.test("Android Chrome: the install button runs the browser's prompt; appinstalled hides all", async () => {
      const ctx = await phone(UA.android);
      const page = await open(ctx, base);
      let s = await state(page);
      assert.strictEqual(s.shown, false, "nothing before the browser offers to install");
      assert.strictEqual(s.link, false);
      await firePrompt(page);
      s = await state(page);
      assert.strictEqual(s.kind, "prompt");
      assert.strictEqual(s.go, INSTALL);
      assert.deepStrictEqual(s.steps, []);
      assert.deepStrictEqual(s.arrows, []);
      checkClose(s);
      assert.ok(s.box.bottom <= s.nav.top, "above the nav");
      assert.ok(s.link);
      await page.click(".inst-go");
      assert.strictEqual(await page.evaluate(() => window.__prompted), 1);
      s = await state(page);
      assert.strictEqual(s.shown, false);
      assert.strictEqual(s.link, false, "a used prompt cannot run again");

      await firePrompt(page);
      assert.strictEqual((await state(page)).shown, false, "a later prompt in the same visit does not reopen the banner");
      assert.ok((await state(page)).link);
      await page.click("#app .ft .fi");
      assert.strictEqual(await page.evaluate(() => window.__prompted), 1, "the footer link runs the new prompt");
      await firePrompt(page);
      await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
      s = await state(page);
      assert.strictEqual(s.shown, false);
      assert.strictEqual(s.link, false);
      await ctx.close();
    });

    await t.test("Android at 360px: the button on one line under a two-line title, in the app and on a word page", async () => {
      for (const p of ["/index.html", WORD_PAGE]) {
        const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true, userAgent: UA.android });
        const page = await open(ctx, base, { path: p });
        await firePrompt(page);
        const s = await state(page);
        assert.strictEqual(s.kind, "prompt", p);
        checkClose(s);
        await ctx.close();
      }
    });

    await t.test("installed (standalone): no banner and no link on any kind, in the app and on static pages", async () => {
      for (const p of ["/index.html", WORD_PAGE, SURAH_PAGE]) {
        for (const ua of [UA.ios26, UA.instagramIos, UA.android]) {
          const ctx = await phone(ua);
          const page = await open(ctx, base, { standalone: true, path: p });
          await firePrompt(page);
          const s = await state(page);
          assert.strictEqual(s.shown, false, p + " " + ua);
          assert.strictEqual(s.link, false, p + " " + ua);
          await ctx.close();
        }
      }
    });

    await t.test("desktop: nothing without the browser's prompt", async () => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: UA.desktop });
      const page = await open(ctx, base);
      const s = await state(page);
      assert.strictEqual(s.shown, false);
      assert.strictEqual(s.link, false);
      await ctx.close();
    });

    await t.test("reduced motion: the arrow stays still", async () => {
      const ctx = await phone(UA.ios26);
      const page = await open(ctx, base, { reducedMotion: true });
      assert.strictEqual((await state(page)).arrowAnim, "none");
      await ctx.close();
    });

    await t.test("static word and surah pages: the same banner and footer link, above the nav", async () => {
      for (const p of [WORD_PAGE, SURAH_PAGE]) {
        const ctx = await phone(UA.ios26);
        const page = await open(ctx, base, { static: true, path: p });
        const s = await state(page);
        checkSteps(s, "ios26");
        checkClose(s);
        assert.strictEqual(s.solo, false, "the page has the nav");
        assert.ok(s.arrowRects[0].bottom + 6 <= s.nav.top, "the arrow stays above the nav");
        assert.ok(s.link, p + " footer link shown");
        await page.click(".inst-x");
        await page.click("footer .fi");
        assert.strictEqual((await state(page)).kind, "ios26", "the footer link opens the banner");
        await ctx.close();
      }
      const ctx = await phone(UA.instagramIos);
      const page = await open(ctx, base, { static: true, path: SURAH_PAGE });
      const s = await state(page);
      checkSteps(s, "inapp");
      assert.ok(apart(Object.assign({}, s.arrowRects[0], { top: s.arrowRects[0].top - 3 }), s.header, 8), "the top arrow is clear of the logo");
      await ctx.close();

      const actx = await phone(UA.android);
      const apage = await open(actx, base, { static: true, path: WORD_PAGE });
      assert.strictEqual((await state(apage)).link, false);
      await firePrompt(apage);
      const a = await state(apage);
      assert.strictEqual(a.kind, "prompt");
      checkClose(a);
      assert.ok(a.link);
      await apage.click(".inst-go");
      assert.strictEqual(await apage.evaluate(() => window.__prompted), 1);
      await actx.close();
    });

    await t.test("once per visit across the app and the static pages; the service worker controls the static pages", async () => {
      const ctx = await phone(UA.ios26);
      const page = await open(ctx, base, { path: WORD_PAGE });
      assert.strictEqual((await state(page)).kind, "ios26", "first page of the visit: a word page");
      await page.evaluate(() => navigator.serviceWorker.ready);
      await go(page, base, "/index.html");
      let s = await state(page);
      assert.strictEqual(s.shown, false, "the app, same visit");
      assert.ok(s.link);
      await go(page, base, SURAH_PAGE);
      s = await state(page);
      assert.strictEqual(s.shown, false, "a surah page, same visit");
      assert.strictEqual(s.sw, true, "the worker registered on the word page controls the surah page");
      await ctx.close();

      const ctx2 = await phone(UA.ios26);
      const app = await open(ctx2, base);
      assert.strictEqual((await state(app)).kind, "ios26", "first page of the visit: the app");
      await go(app, base, WORD_PAGE);
      assert.strictEqual((await state(app)).shown, false, "a word page, same visit");
      await ctx2.close();
    });
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});

// The static pages: exactly three additions in fixed places, none inside the SEO fields (title, description, canonical,
// Open Graph, Twitter, JSON-LD, headings); removing them leaves no trace of the feature. scripts/publish-build.mjs
// builds them; T-30 (test/publish-build.test.js) proves the committed pages are its output.
test("static pages: the install additions are the only change, outside every SEO field", async () => {
  const m = await import(pathToFileURL(path.join(__dirname, "..", "scripts", "publish-build.mjs")).href);
  const pages = ["word", "surah"].flatMap((d) => fs.readdirSync(path.join(PUBLIC, d)).filter((f) => f.endsWith(".html")).map((f) => d + "/" + f));
  assert.ok(pages.length > 50);
  const ICONS = '<link rel="apple-touch-icon" href="/apple-touch-icon.png?v=3">\n';
  const RIGHTS = '<a href="/rights/">' + "\u0627\u0644\u062D\u0642\u0648\u0642 \u0648\u0627\u0644\u0645\u0635\u0627\u062F\u0631" + "</a>";
  for (const p of pages) {
    const html = fs.readFileSync(path.join(PUBLIC, p), "utf8");
    for (const a of [m.INSTALL_HEAD_LINK, m.INSTALL_SCRIPT, m.INSTALL_FOOTER_LINK]) assert.strictEqual(html.split(a).length - 1, 1, p + " has each addition once");
    assert.ok(html.includes(ICONS + m.INSTALL_HEAD_LINK), p + ": the manifest link follows the icons");
    assert.ok(html.indexOf(m.INSTALL_SCRIPT) < html.indexOf("</head>"), p + ": install.js in the head");
    assert.ok(html.includes(RIGHTS + m.INSTALL_FOOTER_LINK), p + ": the footer link follows the rights link");
    assert.ok(/<meta name="theme-color" content="#0A0E1D">/.test(html), p + ": theme colour");
    const seo = [
      ...html.match(/<title>[^<]*<\/title>/g), ...html.match(/<meta (name|property)="[^"]*" content="[^"]*">/g),
      ...html.match(/<link rel="canonical"[^>]*>/g), ...html.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g),
      ...html.match(/<h[1-6][\s\S]*?<\/h[1-6]>/g), html.match(/<main>[\s\S]*<\/main>/)[0],
    ];
    assert.ok(seo.every((f) => !/manifest|install|class="fi"/.test(f)), p + ": no SEO field carries an addition");
    const stripped = html.replace(m.INSTALL_HEAD_LINK, "").replace(m.INSTALL_SCRIPT, "").replace(m.INSTALL_FOOTER_LINK, "");
    assert.ok(!/manifest\.json|install\.js|class="fi"/.test(stripped), p + ": nothing else of the feature");
  }
  for (const s of ["about", "privacy", "terms", "rights"]) {
    assert.ok(!/manifest\.json|install\.js/.test(fs.readFileSync(path.join(PUBLIC, s, "index.html"), "utf8")), s + ": unchanged");
  }
});
