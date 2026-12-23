"use strict";
// race-guard.test.js - browser tests must wait for the change they check (scripts/ci/settle.cjs, handbook 9).
// Static checks over test/ and the scripts/checks/*.mjs checks that npm test and Publish run (the manual .js probes
// are not), each with a self-test on a known good and a known bad snippet. ASCII only.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SOURCES = [
  ...fs.readdirSync(path.join(ROOT, "test")).filter((f) => /\.(c?js|mjs)$/.test(f)).map((f) => "test/" + f),
  ...fs.readdirSync(path.join(ROOT, "scripts", "checks")).filter((f) => /\.mjs$/.test(f)).map((f) => "scripts/checks/" + f),
].filter((f) => f !== "test/race-guard.test.js");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").split(/\r?\n/);
const code = (l) => !/^\s*\/\//.test(l);

// 1. A tab or popup opened by a click is about:blank until it navigates: wait for its URL before using it.
function newTabWithoutUrlWait(lines) {
  const bad = [];
  lines.forEach((l, i) => {
    if (!code(l) || !/waitForEvent\(\s*["'](page|popup)["']/.test(l)) return;
    if (!lines.slice(i, i + 5).some((x) => /waitForURL\(/.test(x))) bad.push(i + 1);
  });
  return bad;
}

// 2. #app is in the static HTML, so waiting for it alone does not wait for the app's first render.
function bareAppWait(lines) {
  const bad = [];
  lines.forEach((l, i) => { if (code(l) && /waitForSelector\(\s*["']#app["']/.test(l)) bad.push(i + 1); });
  return bad;
}

// 3. A hover starts CSS transitions at their old value: wait for them before reading computed style.
function hoverThenStyle(lines) {
  const bad = [];
  lines.forEach((l, i) => {
    if (!code(l) || !/\.hover\(/.test(l)) return;
    const next = lines.slice(i + 1).find((x) => x.trim() && code(x));
    if (next && /getComputedStyle/.test(next) && !/transitionsDone\(/.test(next)) bad.push(i + 1);
  });
  return bad;
}

// 4. An installed page clock flows in real time: runFor() lands on an exact time only while the clock is paused.
function runForOnFlowingClock(lines) {
  const bad = [];
  let paused = false;
  lines.forEach((l, i) => {
    if (!code(l)) return;
    if (/clock\.(install|resume)\(/.test(l)) paused = false;
    if (/clock\.pauseAt\(/.test(l)) paused = true;
    if (/clock\.runFor\(/.test(l) && !paused) bad.push(i + 1);
  });
  return bad;
}

test("race guard: the checks catch the known bad patterns and pass the fixed ones", () => {
  assert.deepStrictEqual(newTabWithoutUrlWait([
    'const [tab] = await Promise.all([ctx.waitForEvent("page"), p.click("a", { modifiers: ["Control"] })]);',
    'await tab.waitForLoadState("domcontentloaded");',
    "assert.strictEqual(new URL(tab.url()).pathname, pill);",
  ]), [1]);
  assert.deepStrictEqual(newTabWithoutUrlWait([
    'const [tab] = await Promise.all([ctx.waitForEvent("page"), p.click("a", { modifiers: ["Control"] })]);',
    'await tab.waitForURL((u) => u.protocol !== "about:");',
  ]), []);
  assert.deepStrictEqual(bareAppWait(['await page.waitForSelector("#app", { timeout: 20000 });']), [1]);
  assert.deepStrictEqual(bareAppWait(['await page.waitForSelector("#app .sb", { timeout: 20000 });']), []);
  assert.deepStrictEqual(hoverThenStyle(["await page.hover(sel);", "const t = await page.$eval(sel, (e) => getComputedStyle(e).transform);"]), [1]);
  assert.deepStrictEqual(hoverThenStyle(["await page.hover(sel);", "await transitionsDone(page, sel);", "const t = await page.$eval(sel, (e) => getComputedStyle(e).transform);"]), []);
  assert.deepStrictEqual(runForOnFlowingClock(["await page.clock.install({ time });", "await page.clock.runFor(119 * 1000);"]), [2]);
  assert.deepStrictEqual(runForOnFlowingClock(["await page.clock.pauseAt(t);", "await page.clock.resume();", "await page.clock.runFor(2000);"]), [3]);
  assert.deepStrictEqual(runForOnFlowingClock(["await page.clock.install({ time });", "await page.clock.pauseAt(t);", "await page.clock.runFor(2000);"]), []);
});

test("race guard: no browser test reads a new tab, the app or a hover style before it is ready, or steps a flowing clock", () => {
  const found = [];
  for (const f of SOURCES) {
    const lines = read(f);
    for (const [name, check] of [["new tab read before its URL", newTabWithoutUrlWait], ["bare #app wait", bareAppWait], ["style read right after hover", hoverThenStyle], ["clock.runFor() without pauseAt()", runForOnFlowingClock]]) {
      for (const n of check(lines)) found.push(f + ":" + n + " " + name);
    }
  }
  assert.deepStrictEqual(found, [], "use scripts/ci/settle.cjs, page.waitForURL or page.clock.pauseAt (handbook 9)");
});
