"use strict";
/*
 * install-banner.test.js - the "install the app" banner and footer link (public/install.js).
 *
 * Unit: the user agent decides the banner kind (Android Chrome, iOS 26 and iOS 18 Safari, Instagram, TikTok,
 * Facebook, other iPhone browsers, desktop). Browser: the banner opens once per browser session and stays closed
 * after X for that session, opens again in a new session, never shows when installed, sits above the bottom nav,
 * has a 44x44 close button, the Android prompt runs on "install" and hides on appinstalled, the footer link shows
 * only where install is possible and reopens the banner, and the arrow does not move with reduced motion.
 * ASCII only: the texts come from install.js itself. Skips cleanly when Chromium is unavailable.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { appReady } = require("../scripts/ci/settle.cjs");
const { detect, TEXT } = require("../public/install.js");

const PUBLIC = path.resolve(__dirname, "..", "public");
const WORDS_JSON = fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8");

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
    assert.ok(!/[٠-٩۰-۹]/.test(TEXT[k].title + TEXT[k].steps.join("")), k + ": no Eastern digits");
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
  let s = "window.__WORDS__=" + WORDS_JSON + ";window.__CH__=[];";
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
  await page.goto(base + "/index.html", { waitUntil: "load" });
  await appReady(page);
  return page;
}

// Fires the browser's install prompt the way Chrome does; prompt() records the call.
const firePrompt = (page) => page.evaluate(() => {
  window.__prompted = 0;
  const e = new Event("beforeinstallprompt", { cancelable: true });
  e.prompt = () => { window.__prompted++; return Promise.resolve(); };
  e.userChoice = Promise.resolve({ outcome: "accepted" });
  window.dispatchEvent(e);
});

const state = (page) => page.evaluate(() => {
  const b = document.getElementById("inst");
  const r = (e) => { if (!e) return null; const x = e.getBoundingClientRect(); return { top: x.top, bottom: x.bottom, left: x.left, right: x.right, w: x.width, h: x.height }; };
  const fi = document.querySelector("#app .ft .fi");
  const ar = document.querySelector(".inst-ar");
  return {
    shown: !!b,
    kind: b ? b.className.replace(/^inst inst-/, "") : null,
    title: b ? b.querySelector(".inst-t").textContent : null,
    steps: b ? [...b.querySelectorAll(".inst-s")].map((s) => s.textContent) : [],
    go: b && b.querySelector(".inst-go") ? b.querySelector(".inst-go").textContent : null,
    x: b ? Object.assign(r(b.querySelector(".inst-x")), { label: b.querySelector(".inst-x").getAttribute("aria-label") }) : null,
    logo: b ? b.querySelector(".inst-lg").getAttribute("src") : null,
    box: r(b), nav: r(document.getElementById("nv")),
    arrows: [...document.querySelectorAll(".inst-ar")].map((a) => a.className.replace("inst-ar inst-ar-", "")),
    arrowAnim: ar ? getComputedStyle(ar).animationName : null,
    link: fi ? getComputedStyle(fi).display !== "none" : null,
  };
});

test("browser: banner per kind, session show/hide, standalone, footer link", { timeout: 180000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable"); return; }
  const server = staticServer(PUBLIC);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const phone = (ua) => browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: ua });
  try {
    await t.test("iOS 26 Safari: steps, arrow to the bottom right, X, once per session", async () => {
      const ctx = await phone(UA.ios26);
      const page = await open(ctx, base);
      const s = await state(page);
      assert.strictEqual(s.kind, "ios26");
      assert.strictEqual(s.title, TEXT.ios26.title);
      assert.deepStrictEqual(s.steps, TEXT.ios26.steps);
      assert.strictEqual(s.go, null);
      assert.strictEqual(s.logo, "/icon-192.png?v=2", "the site logo");
      assert.strictEqual(s.x.label, "إغلاق");
      assert.ok(s.x.w >= 44 && s.x.h >= 44, "close target " + s.x.w + "x" + s.x.h);
      assert.deepStrictEqual(s.arrows, ["end"]);
      assert.notStrictEqual(s.arrowAnim, "none", "the arrow moves");
      assert.ok(s.box.bottom + 16 <= s.nav.top, "the banner and its arrow stay above the nav (" + s.box.bottom + " / " + s.nav.top + ")");
      assert.ok(s.link, "footer link shown");

      await page.click(".inst-x");
      assert.strictEqual((await state(page)).shown, false, "X hides it");
      await page.reload({ waitUntil: "load" });
      await appReady(page);
      assert.strictEqual((await state(page)).shown, false, "hidden for the rest of the visit");
      assert.ok((await state(page)).link, "the footer link stays");
      await page.click("#app .ft .fi");
      const again = await state(page);
      assert.strictEqual(again.kind, "ios26", "the footer link opens the banner");
      assert.strictEqual(await page.evaluate(() => location.hash), "", "the link does not route");
      await ctx.close();

      const ctx2 = await phone(UA.ios26);
      const next = await open(ctx2, base);
      assert.strictEqual((await state(next)).kind, "ios26", "a new session shows it again");
      await ctx2.close();
    });

    await t.test("shown once per visit: a reload without X does not show it again", async () => {
      const ctx = await phone(UA.ios18);
      const page = await open(ctx, base);
      const s = await state(page);
      assert.strictEqual(s.kind, "iosOld");
      assert.deepStrictEqual(s.steps, TEXT.iosOld.steps);
      assert.deepStrictEqual(s.arrows, ["mid"]);
      await page.reload({ waitUntil: "load" });
      await appReady(page);
      assert.strictEqual((await state(page)).shown, false);
      await ctx.close();
    });

    await t.test("in-app browsers: open-in-browser steps and an arrow to the top", async () => {
      for (const ua of [UA.instagramIos, UA.tiktokAndroid, UA.facebookIos]) {
        const ctx = await phone(ua);
        const page = await open(ctx, base);
        const s = await state(page);
        assert.strictEqual(s.kind, "inapp");
        assert.strictEqual(s.title, TEXT.inapp.title);
        assert.deepStrictEqual(s.steps, TEXT.inapp.steps);
        assert.deepStrictEqual(s.arrows, ["top"]);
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
      assert.strictEqual(s.go, "تثبيت");
      assert.deepStrictEqual(s.steps, []);
      assert.deepStrictEqual(s.arrows, []);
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

    await t.test("installed (standalone): no banner and no link on any kind", async () => {
      for (const ua of [UA.ios26, UA.instagramIos, UA.android]) {
        const ctx = await phone(ua);
        const page = await open(ctx, base, { standalone: true });
        await firePrompt(page);
        const s = await state(page);
        assert.strictEqual(s.shown, false, ua);
        assert.strictEqual(s.link, false, ua);
        await ctx.close();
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
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
