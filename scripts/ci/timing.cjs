"use strict";
/*
 * timing.cjs - the timing and performance test category.
 *
 * A test that asserts wall-clock time or main-thread work (a CPU-throttled run, long tasks, Total Blocking Time, "done
 * within N ms") is declared with timingTest() instead of test(). Its name gets the "[timing]" tag, so the category shows
 * in every report, and it is skipped when SKIP_TIMING_TESTS is "1".
 *
 * Only the Publish workflow sets SKIP_TIMING_TESTS, and only when it has proved that the code being published (every
 * file except the data the build writes) is exactly a tree a CI run already passed, timing tests included (handbook 7).
 * A data-only publish cannot change what these tests measure. CI and Release always run them.
 *
 * test/timing-tag.test.js fails if a test that measures time is not declared with timingTest().
 * Lives outside test/ so `node --test` does not run it as a test file. ASCII only.
 */
const test = require("node:test");

const TAG = "[timing] ";
const skipped = () => process.env.SKIP_TIMING_TESTS === "1";

function timingTest(name, opts, fn) {
  if (typeof opts === "function") { fn = opts; opts = {}; }
  const o = Object.assign({}, opts || {});
  if (skipped()) o.skip = "timing test: this code already passed it in CI (SKIP_TIMING_TESTS=1, set by Publish)";
  return test(TAG + name, o, fn);
}

module.exports = { timingTest, TAG, skipped };
