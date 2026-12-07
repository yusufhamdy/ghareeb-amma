"use strict";
/*
 * settle.cjs - waits for browser tests, so a test never reads the page before the change it checks has happened.
 *
 * The races these close (handbook 9):
 *   - the page "load" event does not wait for the app's first render (it waits for words, challenge and the QCF
 *     table), and #app is in the static HTML, so waiting for "#app" proves nothing: use appReady();
 *   - a CSS transition starts at its old value, so a style read right after hover/click can see the start: use
 *     transitionsDone();
 *   - late fonts (the QCF page fonts) can change a box after a fixed sleep: use layoutStable() for a baseline;
 *   - a new tab opened by a click is about:blank until it navigates: wait with page.waitForURL() before reading it.
 * test/race-guard.test.js checks the patterns. Lives outside test/ so `node --test` does not run it. ASCII only.
 */

// The app's first render is done: the loader is gone (or was never there, as on the static pages).
async function appReady(page, timeout = 20000) {
  await page.waitForFunction(() => {
    const l = document.getElementById("ld");
    return document.readyState !== "loading" && (!l || l.classList.contains("gone"));
  }, null, { timeout });
}

// Every animation and transition on the element (and below it) has finished.
async function transitionsDone(page, sel, timeout = 5000) {
  await page.waitForSelector(sel, { timeout });
  await page.$eval(sel, (el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))));
}

// Fonts are loaded and the boxes of sel's children stay the same for quietMs.
async function layoutStable(page, sel, { quietMs = 300, timeout = 10000 } = {}) {
  await page.evaluate(() => document.fonts.ready.then(() => null));
  await page.waitForFunction(({ sel, quietMs }) => {
    const el = document.querySelector(sel);
    if (!el || document.fonts.status !== "loaded") return false;
    const key = [...el.children].map((c) => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => v.toFixed(1)).join(","); }).join("|");
    const now = performance.now(), s = window.__settle || (window.__settle = {});
    if (s.key !== key || s.sel !== sel) { s.key = key; s.sel = sel; s.at = now; return false; }
    return now - s.at >= quietMs;
  }, { sel, quietMs }, { timeout, polling: 50 });
  await page.evaluate(() => { window.__settle = null; });
}

module.exports = { appReady, transitionsDone, layoutStable };
