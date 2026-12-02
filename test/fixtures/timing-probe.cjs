"use strict";
// Run by test/timing-tag.test.js in its own process: one [timing] test that always passes. ASCII only.
// Not under test/*.test.js, but `node --test` with no arguments runs every .cjs under test/, where it simply passes.
const { timingTest } = require("../../scripts/ci/timing.cjs");
timingTest("probe", () => {});
