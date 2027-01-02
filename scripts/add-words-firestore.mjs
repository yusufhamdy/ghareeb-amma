#!/usr/bin/env node
/*
 * add-words-firestore.mjs - writes the 206 new words and every word's own source (data/new-words.json), and the 69
 * approved meanings and the supplement (data/approved-meanings.json), through shared/new-words.js, into the production words document (Firestore public/data), once, at the launch of the redesign.
 * The order of the launch steps is in the handbook (runbook 10.12): the site's new code must be live first, because the
 * code before it refuses the new fields.
 *
 *   node scripts/add-words-firestore.mjs --dry-run            read only: back up, check, print the counts
 *   node scripts/add-words-firestore.mjs --apply --confirm    back up, check, then write (owner approval)
 *   options: --project ID (default ghareebalquran-d9ae5), --from-json FILE (dry run on a saved copy, no Firestore)
 *
 * It adds to the live document as it is now, so admin edits made meanwhile stay. It stops with no write when
 *   - a new word is already there, or a word that gets a source is gone or was renamed (shared/new-words.js);
 *   - an approved meaning's word does not have the meaning it replaces;
 *   - the result does not have the published shape, or anything else of an existing word would change: its text, ayah,
 *     address or video links, a meaning or a supplement that is not in the approved file;
 *   - the result is not public/words.json of this checkout, byte for byte (run it from the released commit).
 * The write is one transaction like an admin save: public/data with rev + 1, snapshots/{rev} and history/{rev} (and the
 * record of the version it replaces, when it has none), so it can be undone from the admin's version history.
 *
 * Prints counts and ids only. Uses the firebase-admin SDK with application default credentials. ASCII-only.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { normaliseSurahs, wordIndex } from "./publish-build.mjs";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { addWords } = require("../shared/new-words.js");
const HistoryLogic = require("../public/admin/history-logic.js");
const FILE = require("../data/new-words.json"), APPROVED = require("../data/approved-meanings.json");

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const DRY = argv.includes("--dry-run"), APPLY = argv.includes("--apply") && argv.includes("--confirm");
const PROJECT = opt("--project") || "ghareebalquran-d9ae5", FROM_JSON = opt("--from-json");

// The next surahs, and what stops the write (empty: nothing does).
export function plan(surahs, committed) {
  const next = addWords(surahs, FILE, APPROVED), stop = [];
  const before = wordIndex(normaliseSurahs(surahs)), after = wordIndex(normaliseSurahs(next));
  const meanings = new Map(APPROVED.meanings.map((x) => [x.slug, x])), sources = new Map(FILE.existingSources.map((x) => [x.slug, x.source]));
  const supplements = new Map(APPROVED.supplements.map(({ slug, header, text, badge, ayahRef }) => [slug, { header, text, badge, ayahRef }]));
  for (const [slug, w] of before) {
    const n = after.get(slug), m = meanings.get(slug), x = supplements.get(slug);
    const kept = ({ word, ayah }) => JSON.stringify([word, ayah.label, ayah.segments, ayah.reelIg, ayah.reelTt, ayah.reelYt]);
    if (!n || kept(n) !== kept(w)) { stop.push("the word at " + slug + " would change"); continue; }
    if (n.meaning !== (m ? m.meaning : w.meaning) || (m && w.meaning !== m.oldMeaning)) stop.push("the meaning at " + slug + " would change to one that is not approved");
    if (n.source !== (m ? m.source : sources.get(slug))) stop.push("the source at " + slug + " is not the approved one");
    if (JSON.stringify(n.ayah.supplement) !== JSON.stringify(x || w.ayah.supplement)) stop.push("the supplement at " + slug + " is not the approved one");
  }
  if (after.size !== before.size + FILE.new.length) stop.push("words: " + before.size + " + " + FILE.new.length + " is not " + after.size);
  if (JSON.stringify(normaliseSurahs(next)) !== JSON.stringify(committed)) stop.push("the result is not this checkout's public/words.json");
  return { next, stop, before: before.size, after: after.size, meanings: meanings.size, supplements: supplements.size };
}

async function connect() {
  const admin = require("firebase-admin");
  if (!admin.apps.length) admin.initializeApp({ projectId: PROJECT });
  return admin;
}

// the owner's account, named in the history like an admin save (the address is in firestore.rules, never printed)
async function owner(admin) {
  const m = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8").match(/function isOwner\(\)\s*\{\s*return mail\(\) == '([^']+)';/);
  if (!m) throw new Error("no owner address in firestore.rules isOwner()");
  return { uid: (await admin.auth().getUserByEmail(m[1])).uid, email: m[1] };
}

async function write(admin, rev0, committed) {
  const db = admin.firestore(), at = require("firebase-admin/firestore").FieldValue.serverTimestamp(), me = await owner(admin);
  return db.runTransaction(async (tx) => {
    const ref = db.doc("public/data"), cur = (await tx.get(ref)).data(), rev = cur.rev || 0;
    if (rev !== rev0) throw new Error("public/data changed since the backup (rev " + rev + "); run again");
    const p = plan(cur.surahs, committed);
    if (p.stop.length) throw new Error(p.stop.join("; "));
    const recorded = (await tx.get(db.doc("history/" + rev))).exists;
    const record = (r, kind, surahs, summary) => {
      tx.create(db.doc("snapshots/" + r), { rev: r, surahs });
      tx.create(db.doc("history/" + r), { rev: r, kind, summary, by: me.uid, byEmail: me.email, at });
    };
    if (!recorded) record(rev, "baseline", cur.surahs, HistoryLogic.summary("baseline"));
    record(rev + 1, "edit", p.next, HistoryLogic.summary("edit", cur.surahs, p.next));
    tx.set(ref, { rev: rev + 1, surahs: p.next, updatedAt: at, by: me.uid });
    return rev + 1;
  });
}

async function main() {
  if (DRY === APPLY || (FROM_JSON && APPLY)) {
    console.log("add-words-firestore: pass --dry-run, or --apply --confirm (owner approval, at launch).");
    return 2;
  }
  const admin = FROM_JSON ? null : await connect();
  const doc = admin ? (await admin.firestore().doc("public/data").get()).data() : JSON.parse(fs.readFileSync(FROM_JSON, "utf8"));
  if (!doc) throw new Error("public/data does not exist");
  const surahs = Array.isArray(doc) ? doc : doc.surahs;
  if (admin) {
    const file = path.join(ROOT, "backup", "firestore", "public-data-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json"); // git-ignored
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ rev: doc.rev, surahs }, null, 2));
    console.log("backup: " + path.relative(ROOT, file));
  }
  const committed = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "words.json"), "utf8")), p = plan(surahs, committed);
  console.log("public/data rev " + (doc.rev == null ? "?" : doc.rev) + ": " + p.before + " words in " + surahs.length + " surahs -> " + p.after + " words in " + p.next.length + " surahs");
  console.log("approved changes: " + p.meanings + " meanings, " + p.supplements + " supplement (every other existing word keeps its meaning)");
  console.log("document size: " + Buffer.byteLength(JSON.stringify(surahs)) + " -> " + Buffer.byteLength(JSON.stringify(p.next)) + " bytes (Firestore's limit: 1048576)");
  p.stop.forEach((s) => console.log("STOP: " + s));
  if (p.stop.length) { console.log("add-words-firestore: nothing written."); return 1; }
  if (DRY) { console.log("add-words-firestore: every check passed; dry run, nothing written."); return 0; }
  console.log("add-words-firestore: written, rev " + (await write(admin, doc.rev || 0, committed)));
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => { process.exitCode = c; }, (e) => { console.error("add-words-firestore: " + e.message); process.exitCode = 1; });
}
