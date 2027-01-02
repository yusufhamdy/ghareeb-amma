// The launch write (scripts/add-words-firestore.mjs) against the emulators, as the owner will run it: a dry run writes
// nothing; the real run writes the words with their history rows; the result is public/words.json; a second run stops.
// Run by test/add-words-emulator.test.js. ASCII only.
import { createRequire } from "node:module";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normaliseSurahs } from "../publish-build.mjs";

const require = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error("run inside the emulators"); process.exit(2); }
const PROJECT = "demo-ghareeb", admin = require("firebase-admin");
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
let bad = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) bad++; };
const CHILD_ENV = { ...process.env, GITHUB_STEP_SUMMARY: "", GITHUB_OUTPUT: "" };
const run = (...a) => { const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "add-words-firestore.mjs"), "--project", PROJECT, ...a], { cwd: ROOT, encoding: "utf8", env: CHILD_ENV }); return { code: r.status, out: r.stdout + r.stderr }; };
const data = async () => (await db.doc("public/data").get()).data(), count = async (c) => (await db.collection(c).get()).size;

const owner = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8").match(/return mail\(\) == '([^']+)';/)[1];
await admin.auth().createUser({ uid: "owner-uid", email: owner });
const old = JSON.parse(execFileSync("git", ["show", "8f760b4:public/words.json"], { cwd: ROOT, encoding: "utf8" }));
await db.doc("public/data").set({ rev: 8, surahs: old, by: "owner-uid" });

const dry = run("--dry-run");
ok(dry.code === 0 && dry.out.includes("every check passed"), "dry run passes");
ok((await data()).rev === 8 && await count("history") === 0, "dry run writes nothing");
ok(run().code === 2 && run("--apply").code === 2, "no write without --apply --confirm");
const real = run("--apply", "--confirm");
ok(real.code === 0 && real.out.includes("written, rev 9"), "the write succeeds" + (real.code ? ": " + real.out.slice(-600) : ""));
const d = await data();
ok(d.rev === 9 && d.by === "owner-uid", "rev + 1, by the owner");
ok(JSON.stringify(normaliseSurahs(d.surahs)) === JSON.stringify(JSON.parse(fs.readFileSync(path.join(ROOT, "public", "words.json"), "utf8"))), "Firestore now holds public/words.json");
ok(await count("snapshots") === 2 && await count("history") === 2, "the version before it and the new one are recorded");
const h = (await db.doc("history/9").get()).data();
ok(h.kind === "edit" && h.summary.length <= 300 && h.byEmail === owner, "its history row is a valid one");
const twice = run("--apply", "--confirm");
ok(twice.code !== 0 && (await data()).rev === 9, "a second run stops and writes nothing");
console.log(bad ? bad + " FAILED" : "ALL CHECKS PASSED");
process.exit(bad ? 1 : 0);
