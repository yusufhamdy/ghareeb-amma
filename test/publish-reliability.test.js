"use strict";
/*
 * publish-reliability.test.js - a data-only Publish fails only on the data, and a failed one is built again.
 *
 *   - A failed build leaves no "already handled" marker: the next scheduled run builds the same state again.
 *   - The [timing] tests (scripts/ci/timing.cjs) are skipped in Publish only when the code being published is exactly
 *     a tree a CI run passed; anything unproven runs them. Every other check always runs.
 *   - A check that npm test runs inside a workflow step never writes into that run's step summary or outputs.
 * ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");
const YAML = require("yaml");

const ROOT = path.resolve(__dirname, "..");
const workflow = (f) => YAML.parse(fs.readFileSync(path.join(ROOT, ".github", "workflows", f), "utf8"));
const hasBash = () => spawnSync("bash", ["-c", "true"]).status === 0;

test("publish.yml: a failed build leaves no marker, so the next scheduled run builds the same state again", () => {
  const j = workflow("publish.yml").jobs;
  const cond = j.remember.if.replace(/\s+/g, " ").trim();
  assert.strictEqual(cond, "always() && needs.check.outputs.changed == 'true' && needs.build.result == 'success' && ( needs.build.outputs.result == 'none' || needs.pr.result == 'success')");
  assert.ok(!/failure/.test(j.remember.if), "a failure is never remembered");
  assert.deepStrictEqual(j.remember.needs, ["check", "build", "pr"]);
  // a remembered state is skipped on a schedule only; a run by hand builds it
  const seen = j.check.steps.find((s) => s.id === "seen");
  assert.strictEqual(seen.if, "steps.compare.outputs.changed == 'true' && github.event_name == 'schedule'");
  assert.ok(!/failed/.test(j.check.steps.find((s) => s.id === "go").run), "the summary no longer calls a remembered state failed");
});

// The decision step, run in bash in a scratch repository with a stub gh that answers from a table
function timingDecision(c) {
  const step = workflow("publish.yml").jobs.build.steps.find((s) => s.id === "code");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "publish-timing-"));
  const git = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8" }).trim();
  const put = (f, v) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), v); };
  const out = dir + "-out.txt", sum = dir + "-sum.txt";
  try {
    git("init", "-q"); git("config", "user.email", "t@example.test"); git("config", "user.name", "owner");
    put("public/index.html", "app"); put("public/words.json", "[1]"); put("public/challenge.json", "{}"); put("public/word/a.html", "a");
    git("add", "-A"); git("commit", "-qm", "A pull request (#12)");
    const merge = git("rev-parse", "HEAD"), tree = git("rev-parse", "HEAD^{tree}");
    for (const p of c.publishes || []) {
      put(p.file, p.value); git("add", "-A");
      git("-c", "user.name=" + (p.author || "github-actions[bot]"), "commit", "-qm", p.subject || "Publish: Firestore rev 8");
    }
    for (const [f, v] of Object.entries(c.work || {})) put(f, v);
    const bin = dir + "-bin"; fs.mkdirSync(bin);
    const answers = c.gh ? c.gh(merge, tree) : {
      ["repos/owner/repo/commits/" + merge + "/pulls"]: "12 headsha",
      ["ci-passed-tree-" + tree]: "777",
      "repos/owner/repo/actions/runs/777": ".github/workflows/ci.yml completed success pull_request owner/repo headsha",
    };
    const table = Object.entries(answers).map(([k, v]) => '  *"' + k + '"*) ' + "printf '%s\\n' '" + v + "';;").join("\n");
    fs.writeFileSync(path.join(bin, "gh"), "#!/usr/bin/env bash\ncase \"$2\" in\n" + table + "\n  *) exit 1;;\nesac\n", { mode: 0o755 });
    const env = Object.assign({}, process.env, { PATH: bin + path.delimiter + process.env.PATH, REPO: "owner/repo", GH_TOKEN: "x", GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum });
    // exactly as GitHub runs a step: bash --noprofile --norc -eo pipefail
    const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", step.run], { cwd: dir, encoding: "utf8", env });
    assert.strictEqual(r.status, 0, r.stderr);
    return { skip: fs.readFileSync(out, "utf8").trim() === "skip_timing=true", why: fs.readFileSync(sum, "utf8").trim() };
  } finally {
    for (const p of [dir, dir + "-bin", out, sum]) fs.rmSync(p, { recursive: true, force: true });
  }
}

test("publish.yml: the [timing] tests are skipped only when the code being published is a tree CI passed", (t) => {
  if (!hasBash()) { t.skip("bash not available"); return; }
  const data = { "public/challenge.json": '{"d":2}', "public/rev.json": "9", "public/word/b.html": "new page", "test/fixtures/arabic-baseline.json": "x" };
  const pub = [{ file: "public/challenge.json", value: '{"d":1}' }, { file: "public/rev.json", value: "8" }];
  let r = timingDecision({ work: data });
  assert.strictEqual(r.skip, true, r.why);
  assert.match(r.why, /^\[timing\] tests skipped: only data changed since [0-9a-f]{40}, and CI run 777 passed the full suite on its tree [0-9a-f]{40} \(pull request #12\)\.$/);
  r = timingDecision({ publishes: pub, work: data });
  assert.strictEqual(r.skip, true, "earlier automatic publishes on top of the merge: " + r.why);
  const pulls = (m) => "repos/owner/repo/commits/" + m + "/pulls";
  const runIs = (s) => (m, tr) => ({ [pulls(m)]: "12 headsha", ["ci-passed-tree-" + tr]: "777", "repos/owner/repo/actions/runs/777": s });
  for (const [what, c] of [
    ["the app's code changed in the working tree", { work: Object.assign({}, data, { "public/index.html": "app2" }) }],
    ["a new file that is not data", { work: { "public/new.js": "x" } }],
    ["a code change committed by an automatic publish", { publishes: [{ file: "public/index.html", value: "app3" }], work: data }],
    ["a commit by someone else named like a publish", { publishes: [{ file: "public/challenge.json", value: "1", author: "someone" }], work: data }],
    ["no CI run recorded the tree", { work: data, gh: (m) => ({ [pulls(m)]: "12 headsha" }) }],
    ["a failed CI run", { work: data, gh: runIs(".github/workflows/ci.yml completed failure pull_request owner/repo headsha") }],
    ["CI ran on another head", { work: data, gh: runIs(".github/workflows/ci.yml completed success pull_request owner/repo oldhead") }],
    ["a fork", { work: data, gh: runIs(".github/workflows/ci.yml completed success pull_request someone/fork headsha") }],
    ["no merged pull request", { work: data, gh: () => ({}) }],
  ]) {
    r = timingDecision(c);
    assert.strictEqual(r.skip, false, what + ": the [timing] tests run (" + r.why + ")");
    assert.match(r.why, /^\[timing\] tests run: /, what);
  }
  // the gh answers above are keyed on the arguments the step sends; check they are what it really asks
  const run = workflow("publish.yml").jobs.build.steps.find((s) => s.id === "code").run;
  assert.ok(run.includes('"repos/$REPO/commits/$c/pulls"') && run.includes('"repos/$REPO/actions/artifacts?name=ci-passed-tree-$tree&per_page=50"') && run.includes('"repos/$REPO/actions/runs/$id"'));
  assert.ok(run.includes('= ".github/workflows/ci.yml completed success pull_request $REPO $head"'));
});

test("publish.yml: only npm test reads the decision; every other check always runs; CI and Release always run [timing]", () => {
  const steps = workflow("publish.yml").jobs.build.steps;
  const unit = steps.find((s) => s.run === "npm test");
  assert.deepStrictEqual(unit.env, { SKIP_TIMING_TESTS: "${{ steps.code.outputs.skip_timing == 'true' && '1' || '' }}" });
  const code = steps.findIndex((s) => s.id === "code");
  assert.ok(code >= 0 && code < steps.indexOf(unit));
  assert.strictEqual(steps[code].if, "steps.build.outputs.changed == 'true'");
  assert.ok(!steps[code]["continue-on-error"]);
  for (const s of steps) if (s !== unit) assert.ok(!/SKIP_TIMING|skip_timing/.test(JSON.stringify(s.env || {}) + (s.if || "")), s.name + " does not depend on the decision");
  for (const re of [/^npm run rules:test$/, /csp-update\.mjs --check/, /scripts\/ci\/checks\.mjs/, /check-private\.ps1/]) {
    const s = steps.find((x) => re.test(x.run || ""));
    assert.ok(s && s.if === "steps.build.outputs.changed == 'true'", re + " runs for every publish");
  }
  for (const w of ["ci.yml", "release.yml"]) assert.ok(!/SKIP_TIMING_TESTS/.test(fs.readFileSync(path.join(ROOT, ".github", "workflows", w), "utf8")), w + " always runs the [timing] tests");
});

test("a check run inside a workflow step never writes into the run's step summary or outputs", () => {
  // From 2026-11-30 every Publish summary showed a test's deliberate ayah edit (publish-emulator.mjs step 4) as a Hafs v22
  // fallback of the real data: the child build inherited GITHUB_STEP_SUMMARY. The checks start each command that writes
  // there with those variables cleared.
  const writers = /publish-build\.mjs|publish-plan\.mjs|backup\.mjs/;
  const dir = path.join(ROOT, "scripts", "checks");
  const spawners = fs.readdirSync(dir).filter((f) => /\.mjs$/.test(f)).map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")])
    .filter(([, src]) => writers.test(src) && /spawn(Sync)?\(process\.execPath/.test(src));
  assert.deepStrictEqual(spawners.map(([f]) => f).sort(), ["add-words-emulator.mjs", "backup-e2e.mjs", "publish-auto-emulator.mjs", "publish-emulator.mjs"]);
  for (const [f, src] of spawners) {
    assert.ok(src.includes('const CHILD_ENV = { ...process.env, GITHUB_STEP_SUMMARY: "", GITHUB_OUTPUT: "" };'), f + " defines CHILD_ENV");
    assert.ok(!/env:\s*process\.env\b|env:\s*\{\s*\.\.\.process\.env\b/.test(src), f + " passes no child the unfiltered environment");
  }
  // the writers treat an empty variable as unset
  for (const f of ["scripts/publish-build.mjs", "scripts/publish-plan.mjs", "scripts/backup.mjs"]) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8");
    for (const m of src.matchAll(/process\.env\.(GITHUB_STEP_SUMMARY|GITHUB_OUTPUT)/g)) {
      const line = src.slice(src.lastIndexOf("\n", m.index) + 1, src.indexOf("\n", m.index));
      assert.ok(/if \(process\.env\.GITHUB_(OUTPUT|STEP_SUMMARY)\)|const f = process\.env\.GITHUB_STEP_SUMMARY;/.test(line), f + ": " + m[1] + " is used only when set");
    }
  }
});

test("publish-build: with GITHUB_STEP_SUMMARY empty, a build with a mismatching ayah writes no summary anywhere", (t) => {
  // the real path the emulator check takes: the CLI in --out mode with the QCF report, an ayah that does not match
  const words = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "words.json"), "utf8"));
  const ch = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "challenge.json"), "utf8"));
  const seg = words[9].ayahs[0].segments[words[9].ayahs[0].segments.length - 1];
  seg.after = seg.after + " ا";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qcf-summary-"));
  try {
    fs.writeFileSync(path.join(dir, "w.json"), JSON.stringify(words)); fs.writeFileSync(path.join(dir, "c.json"), JSON.stringify(ch));
    const sum = path.join(dir, "summary.md");
    const run = (v) => spawnSync(process.execPath, [path.join(ROOT, "scripts", "publish-build.mjs"), "--from-json", path.join(dir, "w.json"), "--challenge-json", path.join(dir, "c.json"), "--out", path.join(dir, "out"), "--no-images"],
      { cwd: ROOT, encoding: "utf8", env: Object.assign({}, process.env, { GITHUB_STEP_SUMMARY: v, GITHUB_OUTPUT: "" }) });
    let r = run(sum);
    if (r.status !== 0) { t.skip("the --out build did not run here: " + String(r.stderr).split("\n")[0]); return; }
    assert.match(fs.readFileSync(sum, "utf8"), /Hafs v22: /, "set: the mismatch goes to the summary (the control)");
    fs.rmSync(sum);
    r = run("");
    assert.strictEqual(r.status, 0);
    assert.match(r.stdout, /Hafs v22: /, "the log line still prints");
    assert.ok(!fs.existsSync(sum), "empty: nothing is written");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
