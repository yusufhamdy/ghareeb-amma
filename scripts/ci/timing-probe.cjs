"use strict";
// Run by test/timing-tag.test.js in its own process: one [timing] test that always passes. ASCII only.
// Kept outside test/ so `node --test` with no arguments (and the CI shard list) never runs it as a test file.
const { timingTest } = require("./timing.cjs");
timingTest("probe", () => {});
