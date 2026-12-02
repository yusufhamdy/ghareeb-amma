"use strict";
/*
 * timing-tag.test.js - every timing or performance test is in the [timing] category (scripts/ci/timing.cjs).
 *
 * Publish skips that category when the code being published already passed CI (handbook 7), so a test that measures
 * time but is declared with plain test() would still fail a data-only publish on a slow runner. This reads every test
 * file, splits it into its top-level tests, and fails for a test() whose body measures time: a CPU-throttled run, long
 * tasks or Total Blocking Time, or a wall-clock reading (performance.now / Date.now) with an assertion in milliseconds.
 * ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { timingTest, TAG } = require("../scripts/ci/timing.cjs");

const DIR = __dirname;
const START = /^(test|timingTest)\(\s*"([^"]+)"/;

function blocks(src) {
  const out = []; let cur = null;
  for (const line of src.split("\n")) {
    const m = line.match(START);
    if (m) { cur = { kind: m[1], name: m[2], body: "" }; out.push(cur); }
    if (cur) cur.body += line + "\n";
  }
  return out;
}

const MEASURES = [
  [/setCPUThrottlingRate/, "a CPU-throttled run"],
  [/["']longtask["']|\bTBT\b|__LT\b/, "long tasks or Total Blocking Time"],
];
function measuresTime(body) {
  for (const [re, why] of MEASURES) if (re.test(body)) return why;
  if (/\b(performance|Date)\.now\(\)/.test(body) && /assert[^\n]*<=?\s*\d+[^\n]*\d\s*ms\b/.test(body)) return "a wall-clock time asserted in ms";
  return null;
}

test("every test that measures time is a [timing] test (timingTest from scripts/ci/timing.cjs)", () => {
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".test.js") && f !== "timing-tag.test.js");
  const bad = [], tagged = [];
  for (const f of files) {
    for (const b of blocks(fs.readFileSync(path.join(DIR, f), "utf8"))) {
      const why = measuresTime(b.body);
      if (b.kind === "timingTest") tagged.push(f + ": " + b.name);
      else if (why) bad.push(f + ": " + b.name + " (" + why + ")");
    }
  }
  assert.deepStrictEqual(bad, [], "declare these with timingTest() so a data-only Publish can skip them");
  // the known timing tests (more may be added; none may silently drop out)
  for (const n of ["phase-j.test.js: K4: at 4x CPU", "phase-j.test.js: K4c:", "phase-c.test.js: C1t:"]) assert.ok(tagged.some((x) => x.startsWith(n)), n + " is a [timing] test");
});

test("the guard recognises time measurements and ignores the rest", () => {
  assert.ok(measuresTime('await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });'));
  assert.ok(measuresTime("observe({entryTypes:['longtask']})"));
  assert.ok(measuresTime('const t0 = performance.now();\nassert.ok(ms <= 500, "within 500ms (got " + ms + "ms)");'));
  assert.strictEqual(measuresTime('assert.ok(v.last < 0.25, "cue is shorter than 250 ms");'), null, "a duration computed from data, not the clock");
  assert.strictEqual(measuresTime('await page.waitForTimeout(500);\nassert.equal(a, b);'), null);
});

test("timingTest: the [timing] tag always, and a skip only when SKIP_TIMING_TESTS is 1", () => {
  assert.strictEqual(TAG, "[timing] ");
  assert.strictEqual(typeof timingTest, "function");
  const probe = path.join(DIR, "..", "scripts", "ci", "timing-probe.cjs");
  const run = (v) => {
    const env = Object.assign({}, process.env); delete env.SKIP_TIMING_TESTS; delete env.NODE_TEST_CONTEXT;
    if (v != null) env.SKIP_TIMING_TESTS = v;
    const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap", probe], { encoding: "utf8", env });
    return r.stdout;
  };
  const off = run(null), on = run("1"), other = run("true");
  assert.match(off, /^ok 1 - \[timing\] probe$/m); assert.doesNotMatch(off, /# SKIP/);
  assert.match(on, /^ok 1 - \[timing\] probe # SKIP timing test/m);
  assert.doesNotMatch(other, /# SKIP/, "only the exact value 1 skips");
});
