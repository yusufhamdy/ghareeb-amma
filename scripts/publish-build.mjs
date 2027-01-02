#!/usr/bin/env node
/*
 * publish-build.mjs - free-plan publish generator (Phase 7A).
 *
 * Turns the Firestore source of truth (public/data, public/challenge) into the
 * static Hosting artefacts: words.json, challenge.json, sitemap.xml and the
 * /word/<slug>.html pages, plus rev.json (data rev + content hash).
 *
 * It runs on the free (Spark) plan from a scheduled GitHub Action: no Cloud
 * Functions, no Blaze, no billing. The static pages stay the SEO source.
 *
 * Input:
 *   (default)            Firestore, read-only, with the Firestore client (public/data and public/challenge only; it
 *                        works with the Workload Identity credential, unlike admin.initializeApp())
 *   --from-json PATH     read the surah list from a local JSON file
 *   --challenge-json P   read the challenge doc from a local JSON file
 *   --project ID         Firebase project id for the Firestore path
 *
 * Two modes:
 *   --out DIR            the old mode: write the generated files under DIR (never over public/)
 *     --current-url URL  fetch the live rev.json; skip (no-change) when the content hash matches
 *   --publish            Phase 5: update the site tree (default public/) and firebase.json in place, for a pull
 *                        request. Writes only what changed, deletes stale word and surah pages and share images,
 *                        adds a 301 redirect for each removed page (to its surah page, or the home page when the
 *                        surah is gone too), writes rev.json, and regenerates the share images whose word, surah or
 *                        ayah changed. Prints "publish-build: no-change" and writes nothing when the site is current.
 *     --site DIR         the site tree to update (default public/)
 *     --firebase-json P  the Hosting config whose redirects are updated (default firebase.json)
 *     --report FILE      write the review report (Markdown, scripts/publish-report.mjs) to FILE
 *     --summary FILE     write the change summary (file names and counts only) as JSON to FILE
 *     --no-images        skip the share images (tests)
 *   Both modes:
 *     --allow-removals N        how many words this publish may remove (default 0); it must be exact
 *     --allow-surah-removals L  comma-separated surah numbers this publish may remove (default none)
 *     --max-removals N          a further hard ceiling on removed words (the automatic publish passes 7)
 *     --owner-review            a publish the owner reviews in a pull request (Publish run by hand with an exact
 *                               allow_removals): the 10% ceiling does not apply; the exact count still must match
 *
 * QCF V2: every ayah is rendered with QCF.html (public/qcf.js, table public/qcf-v2.json): the Madinah Mushaf page
 * fonts over the official text. An ayah that does not match the table exactly is shown in Hafs v22; the run prints
 * one line per such segment (slug, ayah id, word positions; never text), appends them to $GITHUB_STEP_SUMMARY when
 * set, and puts them in the --summary JSON (qcf) and the report. A mismatch never fails a publish.
 *
 * Output (--out mode): words.json, challenge.json, sitemap.xml, word/<slug>.html, rev.json
 *   plus the static legal pages about/index.html, privacy/index.html,
 *   terms/index.html, rights/index.html (copy verbatim from shared/legal.js).
 *
 * Safety: the input is checked against a strict shape (no unknown keys), put in the committed shape and order, compared
 * with the committed public/words.json (the removal guard), and its challenge references are resolved. The whole site is
 * built in memory, validated, and only then written. Any failure exits non-zero with nothing written. Messages name
 * positions, surah numbers, day numbers, slugs and field names, never document content.
 *
 * ASCII-ONLY: every Arabic fragment is a \u escape (see
 * test/arabic-guard.test.js, which treats literal Arabic in new files as
 * protected content). The canonical slug scheme comes from shared/seo.js and
 * the public challenge payload from shared/challenge.js, so both stay single
 * sources of truth. The rendered HTML mirrors the committed static pages
 * byte-for-byte (the older committed format, which is the one Google indexed).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const seo = require("../shared/seo.js");
const challenge = require("../shared/challenge.js");
const { LEGAL } = require("../shared/legal.js");
const english = require("../shared/english.js"); // the English version (/en/)
// Cloudflare Web Analytics (cookieless visit counts): on every public page, before </body>. Not on the admin page.
export const CF_BEACON = '<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token": "e4ae8446ec884d63b0308848a90d22ea"}\'></script>';
// How Quran text is shown (shared with the app): the headword in the mushaf's spelling, the highlight on whole words.
const QText = require("../public/qtext.js");
// The Madinah Mushaf page fonts V2 (QCF V2): each ayah's glyphs, from the committed word table (public/qcf-v2.json).
// An ayah that does not match the table is shown in Hafs v22 (QCF.html does that) and listed by qcfReport().
const QCF = require("../public/qcf.js");
const WordView = require("../public/word-view.js");
const AyahCheck = require("../public/admin/ayah-check.js");
const HEADWORDS = require("../public/headwords.json");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SITE = "https://ghareebalquran.com";

// The QCF V2 table is part of the site's code (scripts/build-qcf-table.mjs), not of the published data: read once.
let qcfTable = null;
export function qcfTableData() {
  if (!qcfTable) qcfTable = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "qcf-v2.json"), "utf8"));
  return qcfTable;
}

// --- Arabic fragments (escaped so this module stays ASCII-only) ------------
const A = {
  LOGO: "\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646", // "Ghareeb Al-Quran"
  T_PRE: "\u0645\u0639\u0646\u0649 ", // "meaning of "
  T_IN: " \u0641\u064a \u0633\u0648\u0631\u0629 ", // " in surah "
  T_SUF: " \u0641\u064a \u0627\u0644\u0642\u0631\u0622\u0646", // " in the Quran"
  AYAH: "\u0622\u064a\u0629 ", // "ayah "
  COMMA: "\u060c ", // U+060C ARABIC COMMA, then a space
  OTHER: "\u0643\u0644\u0645\u0627\u062a \u0623\u062e\u0631\u0649 \u0645\u0646 \u0633\u0648\u0631\u0629 ", // "other words from surah "
  APP: "\u062a\u0635\u0641\u0651\u062d \u0627\u0644\u0645\u0648\u0642\u0639", // "browse the site"
  PREV_WORD: "\u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u0633\u0627\u0628\u0642\u0629", // "previous word"
  PREV_SURAH: "\u0627\u0644\u0633\u0648\u0631\u0629 \u0627\u0644\u0633\u0627\u0628\u0642\u0629", // "previous surah"
  NEXT_WORD: "\u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629", // "next word"
  NEXT_SURAH: "\u0627\u0644\u0633\u0648\u0631\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629", // "next surah"
  SURAH_OF: "\u0633\u0648\u0631\u0629 ", // "surah " (accessible name of prev/next)
  DOT: " \u00b7 ",
  FIRST_WORD: "\u0647\u0630\u0647 \u0623\u0648\u0644 \u0643\u0644\u0645\u0629", // "this is the first word"
  LAST_WORD: "\u0647\u0630\u0647 \u0622\u062e\u0631 \u0643\u0644\u0645\u0629", // "this is the last word"
  FIRST_SURAH: "\u0647\u0630\u0647 \u0623\u0648\u0644 \u0633\u0648\u0631\u0629", // "this is the first surah"
  LAST_SURAH: "\u0647\u0630\u0647 \u0622\u062e\u0631 \u0633\u0648\u0631\u0629", // "this is the last surah"
  COMMA: "\u060c ", // ", " (accessible name of the surah-page prev/next)
  ALL_SURAS: "\u0643\u0644 \u0627\u0644\u0633\u0648\u0631", // "all surahs"
  ONE_WORD: "\u0643\u0644\u0645\u0629 \u0648\u0627\u062d\u062f\u0629", // "one word"
  TWO_WORDS: "\u0643\u0644\u0645\u062a\u0627\u0646", // "two words"
  WORDS_PLURAL: " \u0643\u0644\u0645\u0627\u062a", // " words" (count >= 3, <= 10)
  WORD_SINGULAR: " \u0643\u0644\u0645\u0629", // " word" (count > 10)
  IN_THIS_SURAH: " \u0641\u064a \u0647\u0630\u0647 \u0627\u0644\u0633\u0648\u0631\u0629.", // " in this surah."
  HOME: "\u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629", // "home"
  NEXT: "\u0627\u0644\u062a\u0627\u0644\u064a", // "next"
  COPY: "\u00a9", // copyright sign
  F_ABOUT: "\u0639\u0646 \u0627\u0644\u0645\u0648\u0642\u0639", // "about"
  F_PRIVACY: "\u0627\u0644\u062e\u0635\u0648\u0635\u064a\u0629", // "privacy"
  F_TERMS: "\u0627\u0644\u0634\u0631\u0648\u0637", // "terms"
  F_RIGHTS: "\u0627\u0644\u062d\u0642\u0648\u0642 \u0648\u0627\u0644\u0645\u0635\u0627\u062f\u0631", // "rights and sources"
  F_INSTALL: "\u062a\u062b\u0628\u064a\u062a \u0643\u062a\u0637\u0628\u064a\u0642", // "install as an app"
  OL: "\ufd3f", // ornate left parenthesis
  OR: "\ufd3e", // ornate right parenthesis
  SURAH_T_PRE: "\u0645\u0639\u0627\u0646\u064a \u0643\u0644\u0645\u0627\u062a \u0633\u0648\u0631\u0629 ", // "meanings of the words of surah "
  DAY: "\u0627\u0644\u064a\u0648\u0645 ", // "day "
  OF_CHALLENGE: " \u0645\u0646 \u062a\u062d\u062f\u064a \u063a\u0631\u064a\u0628 \u0639\u0645\u0651", // " of the Ghareeb Amma challenge"
  EXPLAIN: "\u0634\u0631\u062d \u0645\u0639\u0646\u0649 ", // "explanation of the meaning of "
};

// The two languages of the static pages: their texts, their address prefix, and their word view.
export const AR = { ...A, lang: "ar", dir: "rtl", locale: "ar_AR", base: "", image: "/og-2027-01.png", manifest: "/manifest.json?v=3", view: WordView };
export const EN = { ...A, ...english.STATIC, lang: "en", dir: "ltr", locale: "en_US", base: "/en", image: "/og-2027-01-en.png", manifest: "/en/manifest.json", view: WordView.in("en") };

// The links between a page and the same page in the other language: for search engines, and the button in the header.
const alternates = (p) =>
  '<link rel="alternate" hreflang="ar" href="' + SITE + p + '"><link rel="alternate" hreflang="en" href="' + SITE + "/en" + p + '"><link rel="alternate" hreflang="x-default" href="' + SITE + p + '">\n';
const langButton = (p, L) =>
  L.lang === "en"
    ? '<a class="g lng" href="' + p + '" lang="ar" hreflang="ar" aria-label="\u0627\u0644\u0639\u0631\u0628\u064a\u0629">\u0639</a>'
    : '<a class="g lng" href="/en' + p + '" lang="en" hreflang="en" aria-label="English">EN</a>';

const SURAH_PREFIX_RE = /^\u0633\u0648\u0631\u0629\s*/; // leading "surah "
const EMAIL_RE = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g; // contact email inside a legal paragraph

// Surah name (without the leading "surah " word) -> mushaf number. Fixed set:
// Juz Amma surahs that currently carry words. Used only for the app deep link.
const SURAH_NO = {
  "\u0627\u0644\u0646\u0627\u0633": 114,
  "\u0627\u0644\u0641\u0644\u0642": 113,
  "\u0627\u0644\u0625\u062e\u0644\u0627\u0635": 112,
  "\u0627\u0644\u0643\u0648\u062b\u0631": 108,
  "\u0627\u0644\u0645\u0627\u0639\u0648\u0646": 107,
  "\u0642\u0631\u064a\u0634": 106,
  "\u0627\u0644\u0641\u064a\u0644": 105,
  "\u0627\u0644\u0647\u0645\u0632\u0629": 104,
  "\u0627\u0644\u0642\u0627\u0631\u0639\u0629": 101,
  "\u0627\u0644\u0639\u0627\u062f\u064a\u0627\u062a": 100,
  "\u0627\u0644\u0632\u0644\u0632\u0644\u0629": 99,
  "\u0627\u0644\u0628\u064a\u0646\u0629": 98,
  "\u0627\u0644\u0639\u0644\u0642": 96,
  "\u0627\u0644\u0634\u0631\u062d": 94,
  "\u0627\u0644\u0636\u062d\u0649": 93,
  "\u0627\u0644\u0644\u064a\u0644": 92,
  "\u0627\u0644\u0634\u0645\u0633": 91,
  "\u0627\u0644\u0628\u0644\u062f": 90,
  "\u0627\u0644\u0641\u062c\u0631": 89,
  "\u0627\u0644\u063a\u0627\u0634\u064a\u0629": 88,
  "\u0627\u0644\u0623\u0639\u0644\u0649": 87,
  "\u0627\u0644\u0637\u0627\u0631\u0642": 86,
  "\u0627\u0644\u0627\u0646\u0634\u0642\u0627\u0642": 84,
  "\u0627\u0644\u0645\u0637\u0641\u0641\u064a\u0646": 83,
  "\u0627\u0644\u062a\u0643\u0648\u064a\u0631": 81,
  "\u0639\u0628\u0633": 80,
  "\u0627\u0644\u0646\u0627\u0632\u0639\u0627\u062a": 79,
  "\u0627\u0644\u0646\u0628\u0623": 78,
  "\u0627\u0644\u0627\u0646\u0641\u0637\u0627\u0631": 82,
  "\u0627\u0644\u0628\u0631\u0648\u062c": 85,
  "\u0627\u0644\u062a\u064a\u0646": 95,
  "\u0627\u0644\u0642\u062f\u0631": 97,
  "\u0627\u0644\u062a\u0643\u0627\u062b\u0631": 102,
  "\u0627\u0644\u0639\u0635\u0631": 103,
  "\u0627\u0644\u0646\u0635\u0631": 110,
  "\u0627\u0644\u0645\u0633\u062f": 111,
};

// Extra rules the app renders with JS/markup the static pages also need (legal
// paragraphs, the standalone legal <main>). ASCII only.
const STATIC_CSS_TAIL =
  "\n.para{font-size:17px;line-height:1.95;margin:0 0 14px}\n" +
  ".legal{max-width:680px;margin:0 auto;padding:22px 18px 60px}\n" +
  // M2: the app stacks a card's own children with its flex gap (its cards are
  // flex columns, e.g. .cols .card{...gap:8px} in the app's <style>). The
  // static "other words" card is a plain .card (not inside .cols), so it must
  // carry the same internal stacking; the app's own inter-block gap is 14px.
  // The more specific .cols .card rule above still wins for the word/meaning
  // cards, so the app's look is untouched.
  ".card{display:flex;flex-direction:column;gap:14px}\n" +
  // P1 Tier 4: the legal pages' home link is a small text link, so it gets the
  // same subtle hover colour and light (opacity-only) press as the app's links.
  ":is(.legal>a.b,.para a){transition:color .2s,opacity .15s}\n" +
  "@media(hover:hover){:is(.legal>a.b,.para a):hover{color:color-mix(in srgb,var(--ac) 70%,var(--tx))}}\n" +
  ":is(.legal>a.b,.para a):active{opacity:.7}\n";

// The shared static-page stylesheet: the app's own <style> block (single source
// of truth) read at build time, plus the small tail above. Committed as
// public/css/app.css and linked from every static page.
export function appCss() {
  const html = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
  const m = html.match(/<style>([\s\S]*?)<\/style>/);
  if (!m) throw new Error("public/index.html has no <style> block");
  // the comments stay in index.html: every static page waits for this file before its first paint
  return (m[1] + STATIC_CSS_TAIL).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\n\s*\n+/g, "\n");
}

const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const shortSurah = (s) => String(s == null ? "" : s).replace(SURAH_PREFIX_RE, "");

// Strip a leading "<word>: " prefix from a meaning for the page body. The
// committed static pages strip only when the raw meaning starts with the exact
// word followed by a colon; otherwise the full meaning is kept. (This is
// deliberately stricter than the admin page's diacritic-normalized check, so
// some live pages keep their prefix - matching them byte-for-byte is the goal.)
function strippedMeaning(word, raw) {
  const m = String(raw == null ? "" : raw);
  const prefix = String(word == null ? "" : word) + ":";
  return m.startsWith(prefix) ? m.slice(prefix.length).trim() : m;
}

function renderAyah(surahNo, ayah) {
  const segs = ayah && Array.isArray(ayah.segments) ? ayah.segments : [];
  // the mark covers whole written words and the parentheses stay with their words, like the app (qtext.js); the
  // glyphs of the printed Mushaf (QCF V2) are laid over the official text, which stays for screen readers and copy.
  // An ayah that does not match the table is the Hafs v22 rendering alone.
  return QCF.html(qcfTableData(), surahNo, { segments: segs }, esc, QText);
}

// What the word page shows of a word's supplement (WordView.word)
function supplementOf(r) {
  const s = r.ayah.supplement;
  return s ? { header: s.header, html: QCF.quote(qcfTableData(), s.text, s.ayahRef, esc, QText), badge: s.badge, en: r.supplementEn } : null;
}
// The official text of an ayah in the page fonts' table, or null
const tableAyah = (surah, num) => {
  const words = qcfTableData().ayat[surah + ":" + num];
  return words ? words.slice(0, -1).map((w) => w[2]).join(" ") : null;
};

// A headword in the page glyphs of its ayah (QCF.headword); o: { ayah, slug, dw }, glyphs: its key in headwords.json
// when that is not the slug (another place of a repeated word).
function headword(surahNo, o) {
  const segs = o.ayah && Array.isArray(o.ayah.segments) ? o.ayah.segments : [];
  return QCF.headword(qcfTableData(), HEADWORDS, surahNo, { segments: segs }, o.glyphs || o.slug, o.dw, esc);
}

// Which ayat are not shown in the QCF V2 page fonts (no exact match with the table): ids and positions only, never
// text, for the run summary. A mismatch never fails a publish; the ayah is shown in Hafs v22.
export function qcfReport(records, table) {
  const t = table || qcfTableData();
  const out = { ayat: 0, matched: 0, pages: [], mismatches: [] };
  const pages = new Set();
  for (const r of records) {
    const segs = r.ayah && Array.isArray(r.ayah.segments) ? r.ayah.segments : [];
    for (const place of [{ no: r.no, segments: segs }].concat((r.ayah && r.ayah.also) || [])) {
      const q = QCF.ayah(t, place.no, place);
      out.ayat++;
      if (q.ok) out.matched++;
      q.pages.forEach((p) => pages.add(p));
      q.segments.forEach((p, i) => {
        if (!p.ok) out.mismatches.push({ slug: r.slug, ayah: place.no + ":" + Number(place.segments[i] && place.segments[i].num), segment: i, why: p.why, positions: p.positions || [] });
      });
    }
  }
  out.pages = [...pages].sort((a, b) => a - b);
  return out;
}

// The QCF V2 lines of a run summary (the Actions log and $GITHUB_STEP_SUMMARY): counts, then one line per segment
// that is shown in Hafs v22, by slug, ayah id and word positions.
export function qcfLines(q) {
  const L = ["QCF V2: " + q.matched + " of " + q.ayat + " ayat in the Madinah Mushaf page fonts" + (q.mismatches.length ? "; " + (q.ayat - q.matched) + " in Hafs v22 (no exact match with public/qcf-v2.json)" : "")];
  for (const m of q.mismatches) L.push("  Hafs v22: " + m.slug + " ayah " + m.ayah + " segment " + m.segment + " (" + m.why + ")" + (m.positions.length ? " word positions " + m.positions.join(",") : ""));
  return L;
}

function printQcf(q) {
  const L = qcfLines(q);
  for (const l of L) console.log("publish-build: " + l.trim());
  const f = process.env.GITHUB_STEP_SUMMARY;
  if (f) {
    try { fs.appendFileSync(f, ["", "### QCF V2", ""].concat(L.map((l) => "- " + l.trim())).join("\n") + "\n", "utf8"); } catch (e) { /* the summary is a convenience */ }
  }
}

const surahPage = (r) => seo.SURAH_SLUG[r.surahShort] || "surah-" + r.no;

// The rows of each surah's page: its own words, and the words of other surahs that also occur in it, each with its
// place there (at: that place's part of the word's address). Surah number -> rows in the order of the ayat.
function surahRows(records) {
  const rows = new Map(records.map((r) => [r.no, []]));
  for (const r of records) {
    r.places.forEach((p, i) => {
      if (!rows.has(p.no)) throw new Error("refusing to publish; " + r.slug + " also names surah " + p.no + ", which has no word of its own");
      if (r.places.findIndex((x) => x.no === p.no) !== i) return;
      rows.get(p.no).push({ word: r.word, dw: i ? QText.displayWord(p) : r.dw, slug: r.slug, at: i ? "#" + p.key : "", glyphs: i ? r.slug + "_" + p.key : r.slug, no: p.no, label: p.label, ayah: p });
    });
  }
  for (const list of rows.values()) list.sort((a, b) => WordView.byPlace(a.ayah, b.ayah));
  return rows;
}

// Flatten the raw surah list into one record per word, in canonical order.
export function buildRecords(surahs) {
  const slugs = seo.buildSlugs(surahs);
  const records = [];
  let si = 0;
  surahs.forEach((e, surahSeq) => {
    const words = Array.isArray(e.words) ? e.words : [];
    const meanings = Array.isArray(e.meanings) ? e.meanings : [];
    const ayahs = Array.isArray(e.ayahs) ? e.ayahs : [];
    const short = shortSurah(e.surah);
    const items = [];
    for (let i = 0; i < words.length; i++) {
      const a = ayahs[i] || ayahs[0] || {};
      const label = String(a.label == null ? "" : a.label) || String(i + 1);
      items.push({
        i,
        label,
        labelNum: Number(String(label).split("-")[0]) || i + 1,
        slug: slugs[si++], // slugs are assigned in data order (see shared/seo.js)
        word: words[i],
        dw: QText.displayWord(a) || words[i],
        raw: meanings[i] || "",
        ayah: a,
      });
    }
    // the pages show a surah's words by ayah, then by position in the ayah, like the app
    items.sort((x, y) => WordView.byPlace(x.ayah, y.ayah));
    items.forEach((it) => {
      const no = SURAH_NO[short];
      records.push({
        surahSeq,
        surahFull: e.surah,
        surahShort: short,
        source: it.ayah.source || e.source,
        word: it.word,
        dw: it.dw,
        rawMeaning: it.raw,
        meaning: strippedMeaning(it.word, it.raw),
        label: it.label,
        labelNum: it.labelNum,
        slug: it.slug,
        no,
        idx: it.i, // the word's number in its app address (#/word/<surah>-<idx>)
        ayah: it.ayah,
        places: WordView.places(no, it.ayah),
      });
    });
  });
  const rows = surahRows(records);
  records.forEach((r) => { const list = rows.get(r.no); r.others = WordView.near(list, list.findIndex((o) => o.slug === r.slug)); });
  // Surah-level links for the static surah pages (prev/next surah + the surah
  // slug shared with the word pages). Prev/next follow the app's order: surah number.
  const seqOrder = [];
  records.forEach((r) => {
    if (!seqOrder.includes(r.surahSeq)) seqOrder.push(r.surahSeq);
  });
  const noOf = (seq) => records.find((x) => x.surahSeq === seq).no;
  const nameOf = (seq) => records.find((x) => x.surahSeq === seq).surahShort;
  seqOrder.sort((a, b) => noOf(a) - noOf(b));
  records.forEach((r) => {
    const i = seqOrder.indexOf(r.surahSeq);
    const slugOf = (seq) => surahPage(records.find((x) => x.surahSeq === seq));
    r.surahSlug = slugOf(r.surahSeq);
    r.surahPrev = i > 0 ? { no: noOf(seqOrder[i - 1]), slug: slugOf(seqOrder[i - 1]), name: nameOf(seqOrder[i - 1]) } : null;
    r.surahNext = i < seqOrder.length - 1 ? { no: noOf(seqOrder[i + 1]), slug: slugOf(seqOrder[i + 1]), name: nameOf(seqOrder[i + 1]) } : null;
  });
  // Word-page prev/next always lead to a word, in the app's order (surah number,
  // then the sorted order above); crossing into another surah carries its name.
  const flat = records.slice().sort((x, y) => x.no - y.no);
  flat.forEach((r, k) => {
    const p = flat[k - 1], n = flat[k + 1];
    const step = (x) => (x ? { no: x.no, slug: x.slug, ayah: x.ayah, glyphs: x.glyphs, dw: x.dw, word: x.word, label: x.label, surah: x.surahShort } : null);
    r.wordPrev = step(p);
    r.wordNext = step(n);
    r.places = r.places.map((p) => { const s = records.find((x) => x.no === p.no); return { ...p, surah: s.surahShort, surahSlug: surahPage(s) }; });
  });
  return records;
}

// Installable like the app (word and surah pages): the same manifest, and install.js, which shows the install banner and
// the footer link and registers the same service worker (data-sw). The theme colour and the touch icon are in the head.
const installHead = (L) => '<link rel="manifest" href="' + L.manifest + '">\n';
export const INSTALL_HEAD_LINK = installHead(AR);
export const INSTALL_SCRIPT = '<script src="/install.js" data-sw defer></script>\n';
const DOWNLOAD_ICON = '<svg class="im i-dl" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="w" d="M12 3v12m0 0-4-4m4 4 4-4M4 21h16"/><path class="pt ar" d="M12 3v12m0 0-4-4m4 4 4-4"/><path class="pt st" d="M4 21h16"/></svg>';
const installLink = (L) => '<a href="#" class="fi" role="button">' + DOWNLOAD_ICON + L.F_INSTALL + "</a>";
export const INSTALL_FOOTER_LINK = installLink(AR);

// Shared head for every static page: fonts, the extracted app stylesheet and
// the synchronous theme bootstrap (applied before first paint). Every value is
// HTML-escaped here (they come from admin-written data); callers pass raw text.
function staticHead(o, L) {
  // a page with its own share image (a word) names it and its alt text; every other page has the general image
  const img = o.ogImage || SITE + L.image;
  const alt = (k) => (o.ogImageAlt ? '<meta ' + k + ':image:alt" content="' + esc(o.ogImageAlt) + '">' : "");
  return (
    "<!doctype html>\n" +
    '<html lang="' + L.lang + '" dir="' + L.dir + '" class="dk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n' +
    '<meta name="theme-color" content="#0A0E1D">\n' +
    "<title>" + esc(o.title) + "</title>\n" +
    '<meta name="description" content="' + esc(o.desc) + '">\n' +
    '<link rel="canonical" href="' + SITE + L.base + esc(o.path) + '">\n' +
    alternates(o.path) +
    '<meta property="og:type" content="' + esc(o.type || "website") + '"><meta property="og:title" content="' + esc(o.ogTitle) + '"><meta property="og:description" content="' + esc(o.ogDesc) + '"><meta property="og:image" content="' + img + '"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' + alt('property="og') + '<meta property="og:locale" content="' + L.locale + '">\n' +
    '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="' + esc(o.ogTitle) + '"><meta name="twitter:description" content="' + esc(o.ogDesc) + '"><meta name="twitter:image" content="' + img + '">' + alt('name="twitter') + '\n' +
    '<link rel="icon" href="/favicon.svg?v=3" type="image/svg+xml"><link rel="icon" href="/favicon-32.png?v=3" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=3">\n' +
    installHead(L) +
    '<link rel="stylesheet" href="/fonts/fonts.css">\n<link rel="stylesheet" href="/css/app.css">\n' +
    // the ayah's Mushaf page fonts (word pages): the layer's stylesheet, and its loader, which fetches only the page
    // fonts the ayah needs and swaps it from Hafs v22 once they have loaded
    (o.qcf ? '<link rel="stylesheet" href="/qcf.css">\n' : "") +
    // without JavaScript qcf-dom.js never runs: show the ayat in Hafs v22 (qcf.css keeps them invisible while waiting)
    (o.qcf ? "<noscript><style>.qcf>.qcf-g{display:none}.qcf>.qcf-t{position:static;width:auto;height:auto;margin:0;overflow:visible;clip:auto;clip-path:none;white-space:normal}</style></noscript>\n" : "") +
    '<script src="/theme-boot.js"></script>\n<script src="/qfont.js"></script>\n' +
    // the Quran face the page shows first: a word page's Mushaf page fonts (Hafs, its fallback, then loads after them
    // instead of sharing the line), a surah page's Hafs. After the files that block the first paint
    (o.qcfPages || []).map((n) => '<link rel="preload" href="/fonts/qcf-v2/' + QCF.FILE(n) + '" as="font" type="font/ttf" crossorigin>\n').join("") +
    (o.qcfPages ? "" : '<link rel="preload" href="/fonts/kfgqpc-uthmanic-hafs-v22.ttf" as="font" type="font/ttf" crossorigin>\n') +
    INSTALL_SCRIPT +
    (o.qcf ? '<script src="/qcf-dom.js" defer></script>\n<script src="/word-view.js" defer></script><script src="/player.js" defer></script><script src="/scene.js" defer></script>\n' : "") +
    '<script src="/glass.js" defer></script><script src="/nav-glass.js" defer></script><script src="/cursor.js" defer></script>\n' +
    (o.jsonLd || []).map((j) => '<script type="application/ld+json">' + jsonLd(j) + "</script>\n").join("") +
    "</head>\n"
  );
}

const CHEV_L = '<svg class="i-cv i-cl" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
// list rows keep a plain chevron: they are rows, not buttons, and do not nudge
// a surah's number inside the rosette that index.html defines as the symbol #ros
function rosette(n) {
  const d = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8").match(/<symbol id="ros"[^>]*><path d="([^"]+)"/)[1];
  return '<span class="bd"><svg viewBox="0 0 40 40" aria-hidden="true"><path class="r2" d="' + d + '"/></svg><b>' + n + "</b></span>";
}
const ROW_CHEV = CHEV_L.replace(' class="i-cv i-cl"', "");
const EXT =
  '<svg class="im i-ex" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4 10 14M18 14v6H4V6h6"/></svg>';
// The open book, split into its halves so they open on hover/focus/press wherever it sits in a button (S12).
const BOOK =
  '<svg class="im i-bk" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="w" d="M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2zM22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z"/><path class="pt bl" d="M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2z"/><path class="pt br" d="M22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z"/></svg>';


// The app's existing count phrasing ("كلمة واحدة" / "كلمتان" / "n كلمات" /
// "n كلمة"), escaped for this ASCII-only module.
function countPhrase(n, L) {
  if (n === 1) return L.ONE_WORD;
  if (n === 2) return L.TWO_WORDS;
  if (n <= 10) return n + L.WORDS_PLURAL;
  return n + L.WORD_SINGULAR;
}

// One deterministic diacritics stripper for the title/description copies only
// (the body keeps the original). Removes the tashkeel marks, the dagger alif,
// the Quranic annotation marks and the tatweel.
const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
function stripDiacritics(s) {
  return String(s == null ? "" : s).replace(DIACRITICS, "");
}

// Cut a copy at a word boundary so it never exceeds max characters.
function cutAtWord(s, max) {
  const t = String(s == null ? "" : s).trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const i = head.lastIndexOf(" ");
  return (i > 0 ? head.slice(0, i) : head).trim();
}

// JSON-LD for the static pages, ASCII-escaped so the generator stays ASCII-only;
// "<" is escaped too (<), so no data value can close the <script> element.
function jsonLd(obj) {
  return JSON.stringify(obj).replace(/[<\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

// A BreadcrumbList from an ordered [{ name, item }] trail.
function breadcrumb(trail) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: t.item })),
  };
}

function staticFooter(year, L) {
  return (
    '<footer class="ft g"><div class="fl"><a href="' + L.base + '/about/">' + L.F_ABOUT + '</a><a href="' + L.base + '/privacy/">' + L.F_PRIVACY +
    '</a><a href="' + L.base + '/terms/">' + L.F_TERMS + '</a><a href="' + L.base + '/rights/">' + L.F_RIGHTS + "</a>" + installLink(L) + '</div><div class="m">' +
    L.COPY + " " + year + " " + L.LOGO + "</div></footer>\n"
  );
}

// One surah group per surah, in data order, with its words in the same sorted
// order the word pages use (ascending ayah).
export function buildSurahs(records) {
  const out = [], rows = surahRows(records);
  records.forEach((r) => {
    if (out.length && out[out.length - 1].seq === r.surahSeq) return;
    out.push({ seq: r.surahSeq, no: r.no, slug: r.surahSlug, name: r.surahShort, prev: r.surahPrev, next: r.surahNext, words: rows.get(r.no) });
  });
  return out;
}

// --- The word's video (a challenge day's YouTube Short) ---------------------------------------------------------------

// The YouTube video id of a link in any of its forms (youtube.com/shorts/ID, youtu.be/ID, watch?v=ID, embed/ID), or null.
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
export function youtubeId(url) {
  let u;
  try {
    u = new URL(String(url));
  } catch (e) {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const parts = u.pathname.split("/").filter(Boolean);
  let id = null;
  if (host === "youtu.be") id = parts[0];
  else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) {
    if (parts[0] === "watch") id = u.searchParams.get("v");
    else if (["shorts", "embed", "live"].includes(parts[0])) id = parts[1];
  }
  return id && YT_ID.test(id) ? id : null;
}

// The ISO time (Cairo offset) day n of the challenge opened: 22:00 Cairo on its date, or null when it has no date.
function dayOpensIso(state, n) {
  const at = challenge.dayOpensAt(state, n);
  if (at == null) return null;
  const date = challenge.dayDate(state, n);
  const [y, m, d] = date.split("-").map(Number);
  const off = Math.round((Date.UTC(y, m - 1, d, 22) - at) / 60000);
  const pad = (x) => String(x).padStart(2, "0");
  return date + "T22:00:00" + (off < 0 ? "-" : "+") + pad(Math.floor(Math.abs(off) / 60)) + ":" + pad(Math.abs(off) % 60);
}

// The video of every word whose challenge day has a link, keyed "surahNo::siteWordKey": { day, id, url, at, links }; id
// (the YouTube video) is null when the day has no YouTube link yet.
// links are the day's published platform links in the challenge page's order (Instagram, TikTok, YouTube).
export function wordVideos(pub) {
  const out = new Map();
  for (const day of (pub && pub.days) || []) {
    const id = youtubeId(day.reelYt);
    const links = REEL_LINKS.filter(([key]) => typeof day[key] === "string" && day[key]).map(([key]) => [key, day[key]]);
    if (!links.length) continue;
    const video = { day: day.d, id, url: day.reelYt, at: dayOpensIso(pub, day.d), links };
    for (const ref of day.w) {
      const key = ref[0] + "::" + ref[1];
      if (!out.has(key)) out.set(key, video);
    }
  }
  return out;
}

// A word's own video links in front of those of its challenge day. A link of its own has no date, so a YouTube one of its
// own says nothing to search engines (videoLd needs the day the video came out).
function ownVideo(ayah, video) {
  const own = REEL_LINKS.map(([key]) => key).filter((key) => ayah[key]);
  if (!own.length) return video;
  const links = REEL_LINKS.map(([key]) => [key, ayah[key] || ((video && video.links.find((l) => l[0] === key)) || [])[1]]).filter((l) => l[1]);
  return ayah.reelYt || !video ? { id: null, links } : { ...video, links };
}

const PLATFORM = { reelIg: "ig", reelTt: "tt", reelYt: "yt" };
export const ytThumb = (id) => "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
export const ytEmbed = (id) => "https://www.youtube-nocookie.com/embed/" + id;

function videoLd(r, v, L) {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: L.EXPLAIN + stripDiacritics(r.word) + " - " + L.DAY + v.day + L.OF_CHALLENGE,
    thumbnailUrl: ytThumb(v.id),
    embedUrl: ytEmbed(v.id),
    contentUrl: v.url,
    uploadDate: v.at,
  };
}

export function renderWordPage(r, L = AR) {
  // K2: title/description copies are diacritics-stripped copies of the page data;
  // the body keeps the original diacritics.
  const title = L.T_PRE + stripDiacritics(r.word) + L.T_IN + stripDiacritics(r.surahShort || r.surahName || r.surahFull) + " - " + L.LOGO;
  const ogTitle = title;
  const desc = cutAtWord(stripDiacritics(r.rawMeaning), 155);
  const page = "/word/" + r.slug + ".html";
  const wordUrl = SITE + L.base + page;
  const surahUrl = SITE + L.base + "/surah/" + r.surahSlug + ".html";
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "DefinedTerm",
      name: r.word,
      description: r.rawMeaning,
      inDefinedTermSet: { "@type": "DefinedTermSet", name: L.LOGO, url: SITE + L.base + "/" },
      url: wordUrl,
    },
    breadcrumb([
      { name: L.LOGO, item: SITE + L.base + "/" },
      { name: r.surahShort, item: surahUrl },
      { name: r.word, item: wordUrl },
    ]),
  ];
  const v = r.video;
  if (v && v.id && v.at) ld.push(videoLd(r, v, L));
  const ayah = renderAyah(r.no, r.ayah);
  const link = (w, label, none) =>
    w ? { label, main: headword(w.no, w), word: true, sub: w.surah + L.DOT + L.AYAH + w.label, href: L.base + "/word/" + w.slug + ".html", aria: label + L.COMMA + (L.base ? L.SURAH_OF + w.surah + L.COMMA + L.AYAH + w.label : stripDiacritics(w.word) + L.COMMA + L.SURAH_OF + w.surah) } : { label, main: none };
  const pv = link(r.wordPrev, L.PREV_WORD, L.FIRST_WORD);
  const nx = link(r.wordNext, L.NEXT_WORD, L.LAST_WORD);
  const word = L.view.word({
    no: r.no,
    slug: r.slug,
    surah: r.surahShort,
    label: r.label,
    surahAttr: 'href="' + L.base + '/surah/' + r.surahSlug + '.html"',
    title: headword(r.no, r),
    ayah,
    ayat: WordView.ayatOf(r.ayah),
    meaning: r.meaning,
    meaningAr: r.meaningAr,
    source: r.source,
    supplement: supplementOf(r),
    links: v ? v.links.map(([key, url]) => ({ k: PLATFORM[key], url })) : [],
    places: r.places.map((p) => ({ ...p, surahAttr: 'href="' + L.base + '/surah/' + p.surahSlug + '.html"', ayah: renderAyah(p.no, p), ayat: WordView.ayatOf(p) })),
  });
  const others = r.others.map((o) => ({ attr: 'href="' + L.base + '/word/' + o.slug + '.html' + o.at + '"', html: headword(r.no, o), label: o.label }));
  const year = new Date().getFullYear();
  return (
    staticHead({ title, desc, path: page, ogTitle, ogDesc: desc, type: "article", jsonLd: ld, ogImage: SITE + "/og/word/" + r.slug + ".png", ogImageAlt: ogTitle, qcf: true, qcfPages: QCF.ayah(qcfTableData(), r.no, r.ayah).pages }, L) +
    '<body><div id="bg"><i></i><i></i><i></i></div><div class="wrap">' +
    '<header><a class="lgx" href="' + L.base + '/"><span class="vh">' + L.LOGO + "</span></a>" + langButton(page, L) +
    '<a class="pill" href="' + L.base + '/#/word/' + r.no + "-" + r.idx + '">' + EXT + L.APP + "</a></header>\n" +
    "<main>" +
    word + '<div class="cw wnv">' + L.view.step(pv, "pv") + L.view.step(nx, "nx") + "</div>\n" +
    L.view.related(others, 'href="' + L.base + '/surah/' + r.surahSlug + '.html"') +
    "</main>" +
    staticFooter(year, L) +
    '<script src="/word-gap.js" defer></script>' +
    "</div>" + L.view.nav(1) + CF_BEACON + "</body></html>"
  );
}

export function renderSurahPage(s, L = AR) {
  const title = L.SURAH_T_PRE + stripDiacritics(s.name) + " - " + L.LOGO;
  const count = countPhrase(s.words.length, L) + L.IN_THIS_SURAH;
  const desc = cutAtWord(stripDiacritics(s.name) + " - " + count, 155);
  const page = "/surah/" + s.slug + ".html";
  const surahUrl = SITE + L.base + page;
  const ld = [
    breadcrumb([
      { name: L.LOGO, item: SITE + L.base + "/" },
      { name: s.name, item: surahUrl },
    ]),
  ];
  const sbtn = (o, dir) => {
    const label = dir === "pv" ? L.PREV_SURAH : L.NEXT_SURAH;
    return L.view.step(o ? { label, main: esc(o.name), href: L.base + "/surah/" + o.slug + ".html", aria: label + L.COMMA + o.name } : { label, main: dir === "pv" ? L.FIRST_SURAH : L.LAST_SURAH }, dir);
  };
  const rows = s.words
    .map(
      (w) =>
        '<a class="row" href="' + L.base + '/word/' + w.slug + '.html' + w.at + '">' +
        '<span class="w q">' + headword(s.no, w) + "</span>" +
        '<span class="m">' + L.AYAH + esc(w.label) + "</span>" + ROW_CHEV + "</a>"
    )
    .join("");
  const year = new Date().getFullYear();
  return (
    staticHead({ title, desc, path: page, ogTitle: title, ogDesc: desc, type: "website", jsonLd: ld, qcf: true }, L) +
    '<body><div id="bg"><i></i><i></i><i></i></div><div class="wrap">' +
    '<header><a class="lgx" href="' + L.base + '/"><span class="vh">' + L.LOGO + "</span></a>" + langButton(page, L) +
    '<a class="pill" href="' + L.base + '/#/surah/' + s.no + '">' + EXT + L.APP + "</a></header>\n" +
    "<main>" +
    '<div class="shd"><div class="sht2">' + rosette(s.no) + "<div><h1>" + esc(s.name) + '</h1><div class="sub">' + count + "</div></div></div>" +
    '<div class="cw snav">' +
    '<div class="list g rs">' + rows + "</div>" +
    sbtn(s.prev, "pv") + sbtn(s.next, "nx") + "</div></div>\n" +
    '<div class="acts"><a class="btn o g mib" href="' + L.base + '/#/surah/' + s.no + '">' + BOOK + L.ALL_SURAS + "</a></div>\n" +
    "</main>" +
    staticFooter(year, L) +
    "</div>" + L.view.nav(1) + CF_BEACON + "</body></html>"
  );
}

// Static legal pages: /about, /privacy, /terms, /rights. Text is verbatim from
// shared/legal.js (never retyped here). Same look as the word pages.
export function renderLegalPage(entry, L = AR) {
  const page = "/" + entry.slug + "/";
  const title = esc(entry.title) + " | " + L.LOGO;
  // The contact email becomes a mailto link; the paragraph text itself is unchanged.
  const paras = entry.paras.map((p) => '<p class="para">' + esc(p).replace(EMAIL_RE, '<a href="mailto:$&">$&</a>') + "</p>").join("\n");
  return (
    "<!doctype html>\n" +
    '<html lang="' + L.lang + '" dir="' + L.dir + '" class="dk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0A0E1D">\n' +
    "<title>" + title + "</title>\n" +
    '<meta name="description" content="' + esc(entry.title) + '">\n' +
    '<link rel="canonical" href="' + SITE + L.base + page + '">\n' +
    alternates(page) +
    '<meta property="og:type" content="website"><meta property="og:title" content="' + esc(entry.title) + '"><meta property="og:description" content="' + esc(entry.title) + '"><meta property="og:image" content="' + SITE + L.image + '"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="' + L.locale + '">\n' +
    '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="' + esc(entry.title) + '"><meta name="twitter:description" content="' + esc(entry.title) + '"><meta name="twitter:image" content="' + SITE + L.image + '">\n' +
    '<link rel="icon" href="/favicon.svg?v=3" type="image/svg+xml"><link rel="icon" href="/favicon-32.png?v=3" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=3">\n' +
    '<link rel="stylesheet" href="/fonts/fonts.css">\n<link rel="stylesheet" href="/css/app.css">\n' +
    '<script src="/theme-boot.js"></script>\n<script src="/glass.js" defer></script><script src="/nav-glass.js" defer></script><script src="/cursor.js" defer></script></head>\n' +
    '<body><div id="bg"><i></i><i></i><i></i></div><div class="wrap">' +
    '<header><a class="lgx" href="' + L.base + '/"><span class="vh">' + L.LOGO + "</span></a>" + langButton(page, L) + "</header>\n" +
    '<main class="nar"><h1>' + esc(entry.title) + "</h1>\n" + L.view.books(entry.books) +
    '<div class="g card lg2" data-gl="30">' + paras + "</div></main>\n" +
    staticFooter(new Date().getFullYear(), L).replace(installLink(L), "") +
    "</div>" + L.view.nav(-1) + CF_BEACON + "</body></html>"
  );
}

// The English version's records: the same words with English surah names, meanings and source. A word whose Arabic
// meaning has no current translation keeps the Arabic one (meaningAr), and its slug goes into the run summary.
export function englishRecords(records) {
  const name = (short) => english.SURAHS[SURAH_NO[short]] || short;
  const near = (w) => w && { ...w, surah: name(w.surah) };
  const around = (x) => x && { ...x, name: name(x.name) };
  return records.map((r) => {
    const t = english.meaningOf(r.slug, r.meaning);
    return { ...r, surahShort: name(r.surahShort), meaning: t || r.meaning, rawMeaning: t || r.rawMeaning, meaningAr: !t, source: english.sourceOf(r.source), supplementEn: english.supplementOf(r.slug, r.ayah.supplement), places: r.places.map((p) => ({ ...p, surah: name(p.surah) })),
      wordPrev: near(r.wordPrev), wordNext: near(r.wordNext), surahPrev: around(r.surahPrev), surahNext: around(r.surahNext) };
  });
}
const ENGLISH_LEGAL = LEGAL.map((e) => {
  const mail = (e.paras.join(" ").match(EMAIL_RE) || [])[0];
  return { slug: e.slug, title: english.LEGAL[e.slug].title, paras: english.LEGAL[e.slug].paras.map((p) => p.replace("EMAIL", mail)), books: english.LEGAL[e.slug].books };
});

// The files of the English version (en/...); index: the finished Arabic home page; arabic: the Arabic records.
function englishFiles(records, index, arabic) {
  const files = {}, surahList = buildSurahs(records);
  const list = '<nav class="sfb" aria-label="Surahs">' + surahLinks(surahList, EN) + "</nav>";
  files["en/index.html"] = english.appPage(index.replace(SURAH_LINKS, () => "<!-- surah-links:begin -->" + list + "<!-- surah-links:end -->"));
  files["en/manifest.json"] = english.manifest(fs.readFileSync(path.join(ROOT, "public", "manifest.json"), "utf8"));
  const translated = records.filter((r) => !r.meaningAr);
  files["en/meanings.json"] = JSON.stringify({ meanings: Object.fromEntries(translated.map((r) => [r.slug, r.meaning])), sources: Object.fromEntries([...new Set(arabic.map((r) => r.source))].sort().map((x) => [x, english.sourceOf(x)])), supplements: Object.fromEntries(records.filter((r) => r.supplementEn).map((r) => [r.slug, r.supplementEn])) }, null, 1) + "\n";
  for (const r of records) files["en/word/" + r.slug + ".html"] = renderWordPage(r, EN);
  for (const x of surahList) files["en/surah/" + x.slug + ".html"] = renderSurahPage(x, EN);
  for (const e of ENGLISH_LEGAL) files["en/" + e.slug + "/index.html"] = renderLegalPage(e, EN);
  return files;
}

function buildSitemap(records, surahList, dates) {
  const lm = (u) => (dates && dates[u] ? "<lastmod>" + dates[u].lastmod + "</lastmod>" : "");
  // The committed sitemap lists each surah's words in ascending ayah order
  // (the static pages keep the raw data order). Stable tie-break on data index.
  const ordered = records
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.surahSeq - b.r.surahSeq || a.r.labelNum - b.r.labelNum || a.i - b.i)
    .map((x) => x.r);
  let xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    "<url><loc>" + SITE + "/</loc>" + lm("/") + "<priority>1.0</priority></url>\n";
  for (const r of ordered) {
    xml += "<url><loc>" + SITE + "/word/" + r.slug + ".html</loc>" + lm("/word/" + r.slug + ".html") + "<priority>0.6</priority></url>\n";
  }
  for (const s of surahList || []) {
    xml += "<url><loc>" + SITE + "/surah/" + s.slug + ".html</loc>" + lm("/surah/" + s.slug + ".html") + "<priority>0.5</priority></url>\n";
  }
  for (const entry of LEGAL) {
    xml += "<url><loc>" + SITE + "/" + entry.slug + "/</loc>" + lm("/" + entry.slug + "/") + "<priority>0.4</priority></url>\n";
  }
  // the English version: the same pages under /en/
  const arabic = xml.slice(xml.indexOf("<url>"));
  xml += arabic.replace(/<loc>([^<]*)<\/loc>(?:<lastmod>[^<]*<\/lastmod>)?/g, (m, u) => { const p = "/en" + u.slice(SITE.length); return "<loc>" + SITE + p + "</loc>" + lm(p); });
  return xml + "</urlset>\n";
}

export function hashFiles(files) {
  const h = crypto.createHash("sha256");
  for (const name of Object.keys(files).sort()) {
    h.update(name);
    h.update("\u0000");
    h.update(files[name]);
    h.update("\u0000");
  }
  return h.digest("hex");
}

// Empty data is always refused. How far the data may shrink is decided against the committed site (guardRemovals),
// not by a fixed minimum, so a deliberate, counted deletion is possible.
export function validateInput(surahs) {
  if (!Array.isArray(surahs) || !surahs.length) {
    throw new Error("no surah data (empty input)");
  }
  const total = surahs.reduce((n, e) => n + (Array.isArray(e.words) ? e.words.length : 0), 0);
  if (!total) throw new Error("refusing to publish: no words");
}

// The ayah label format: an ayah number or a range. Also enforced in the admin (wordErrors and the JSON import).
export const AYAH_LABEL_RE = /^[0-9]+(-[0-9]+)?$/;

function validateRecords(records) {
  const problems = [];
  records.forEach((r, i) => {
    if (!r.word) problems.push("word#" + i + ": empty word");
    if (!r.meaning) problems.push("word#" + i + ": empty meaning");
    if (!r.slug) problems.push("word#" + i + ": empty slug");
    if (!r.label) problems.push("word#" + i + ": empty label");
    // an ayah label is the ayah number or a range ("3" or "3-4"): it becomes part of the word page's file name and URL
    else if (!AYAH_LABEL_RE.test(r.label)) problems.push("word#" + i + ": ayah label is not a number or a range (" + JSON.stringify(r.label) + ")");
    if (!r.no) problems.push("word#" + i + ": unknown surah number");
    const segs = r.ayah && Array.isArray(r.ayah.segments) ? r.ayah.segments : [];
    if (!segs.length) problems.push("word#" + i + ": no ayah segments");
  });
  if (problems.length) {
    throw new Error("refusing to publish; invalid words:\n" + problems.join("\n"));
  }
}

// Per-platform video links: reelIg / reelTt / reelYt, each https on its platform's host. The public challenge carries
// a link only when it is set and valid; every other field of a day (private notes included) stays out, exactly as
// sanitizePublicChallenge decides. The old single "reel" link is kept as it is until release.
export const REEL_LINKS = [
  ["reelIg", ["instagram.com", "www.instagram.com"]],
  ["reelTt", ["tiktok.com", "www.tiktok.com", "vm.tiktok.com"]],
  ["reelYt", ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]],
];
export function reelLinkOk(url, hosts) {
  try {
    const u = new URL(String(url));
    return u.protocol === "https:" && hosts.includes(u.hostname.toLowerCase());
  } catch (e) {
    return false;
  }
}
export function publicChallenge(state) {
  const out = challenge.sanitizePublicChallenge(state);
  const src = state && Array.isArray(state.days) ? state.days : [];
  out.days.forEach((day, i) => {
    const s = src[i] || {};
    // a word reference keeps only its surah number and word, as the [no, word] pair of the committed file (Firestore,
    // which can't hold a list inside a list, stores it as {no, word}): no other field can reach the file
    day.w = day.w.map((r) => (Array.isArray(r) ? [r[0], r[1]] : [r && r.no, r && r.word]));
    for (const [key, hosts] of REEL_LINKS) {
      if (typeof s[key] !== "string" || !s[key]) continue;
      if (!reelLinkOk(s[key], hosts)) throw new Error("refusing to publish; day " + day.d + " has an invalid " + key + ": " + s[key]);
      day[key] = s[key];
    }
  });
  return out;
}

// --- Phase 5: the committed shape, strict checks, and the guards against the committed site --------------------------

// The committed public/words.json: surahs from 114 down, each with exactly these keys in this order.
export const SURAH_KEYS = ["surah", "words", "meanings", "ayahs", "source"];
export const AYAH_KEYS = ["label", "segments"];
// What an ayah entry may also carry for its word: its own source line (else the surah's), the other places where the word
// occurs ({ no: surah, label, segments }), a supplement (a text below the meaning, such as a hadith), and its own video links (else those of its challenge day).
export const WORD_KEYS = ["source", "also", "supplement", "reelIg", "reelTt", "reelYt"];
export const SUPPLEMENT_KEYS = ["header", "text", "badge", "ayahRef"];
export const PLACE_KEYS = ["no", "label", "segments"];
export const SEGMENT_KEYS = ["num", "before", "hl", "after"];
// Hard ceiling on the words one publish may remove, whatever --allow-removals says: 10% of the committed words.
export const MAX_REMOVAL_SHARE = 0.1;

export const surahNumber = (name) => SURAH_NO[shortSurah(name)];
const isObj = (v) => v != null && typeof v === "object" && !Array.isArray(v);

// The problems of a label with its segments: an ayah entry, or another place of its word.
function placeProblems(a, at, keys) {
  const p = [];
  for (const k of Object.keys(a)) if (!keys.includes(k)) p.push(at + ": unknown key " + JSON.stringify(k));
  if (typeof a.label !== "string" || !AYAH_LABEL_RE.test(a.label)) p.push(at + ": the label is not a number or a range");
  if (!Array.isArray(a.segments) || !a.segments.length) return p.concat(at + ": segments is not a non-empty list");
  a.segments.forEach((g, n) => {
    const gw = at + " segment#" + n;
    if (!isObj(g)) return p.push(gw + ": not an object");
    for (const k of Object.keys(g)) if (!SEGMENT_KEYS.includes(k)) p.push(gw + ": unknown key " + JSON.stringify(k));
    if (!Number.isInteger(g.num)) p.push(gw + ": num is not a whole number");
    for (const k of ["before", "after"]) if (typeof g[k] !== "string") p.push(gw + ": " + k + " is not a string");
    if (typeof g.hl !== "string" || !g.hl) p.push(gw + ": hl is not a non-empty string");
  });
  return p;
}

// The strict shape of public/data's surah list (Firestore's, which may also carry "no", or the committed file's).
// Messages name positions and field names only.
export function validateShape(surahs) {
  if (!Array.isArray(surahs) || !surahs.length) throw new Error("no surah data (empty input)");
  const p = [];
  if (surahs.length > 114) p.push("more than 114 surahs");
  const seen = new Set();
  surahs.forEach((s, i) => {
    const at = "surah#" + i;
    if (!isObj(s)) return p.push(at + ": not an object");
    for (const k of Object.keys(s)) if (!SURAH_KEYS.includes(k) && k !== "no") p.push(at + ": unknown key " + JSON.stringify(k));
    const no = typeof s.surah === "string" ? surahNumber(s.surah) : undefined;
    if (!no) p.push(at + ": the surah name is not one of the known surahs");
    else {
      if (seen.has(no)) p.push(at + ": surah " + no + " appears twice");
      seen.add(no);
    }
    if ("no" in s && (!Number.isInteger(s.no) || s.no < 1 || s.no > 114)) p.push(at + ": no is not a whole number from 1 to 114");
    else if ("no" in s && no && s.no !== no) p.push(at + ": no (" + s.no + ") does not match the surah name (" + no + ")");
    if (typeof s.source !== "string") p.push(at + ": source is not a string");
    const lists = ["words", "meanings", "ayahs"];
    for (const k of lists) if (!Array.isArray(s[k])) p.push(at + ": " + k + " is not a list");
    if (!lists.every((k) => Array.isArray(s[k]))) return;
    if (!s.words.length) p.push(at + ": no words");
    if (s.words.length !== s.meanings.length || s.words.length !== s.ayahs.length) p.push(at + ": words, meanings and ayahs differ in length");
    s.words.forEach((w, j) => { if (typeof w !== "string" || !w.trim()) p.push(at + " word#" + j + ": the word is not a non-empty string"); });
    s.meanings.forEach((m, j) => { if (typeof m !== "string" || !m.trim()) p.push(at + " word#" + j + ": the meaning is not a non-empty string"); });
    s.ayahs.forEach((a, j) => {
      const aw = at + " ayah#" + j;
      if (!isObj(a)) return p.push(aw + ": not an object");
      p.push(...placeProblems(a, aw, AYAH_KEYS.concat(WORD_KEYS)));
      if ("source" in a && (typeof a.source !== "string" || !a.source.trim())) p.push(aw + ": source is not a non-empty string");
      for (const [k, hosts] of REEL_LINKS) if (k in a && !reelLinkOk(a[k], hosts)) p.push(aw + ": " + k + " is not a link of its platform");
      if ("supplement" in a) {
        const sw = aw + " supplement";
        if (!isObj(a.supplement)) p.push(sw + ": not an object");
        else {
          for (const k of Object.keys(a.supplement)) if (!SUPPLEMENT_KEYS.includes(k)) p.push(sw + ": unknown key " + JSON.stringify(k));
          for (const k of AyahCheck.supplement(a.supplement, tableAyah)) p.push(sw + ": " + k + (k === "ayahRef" ? " is not an ayah of the page fonts" : k === "text" ? " is empty, or quotes another ayah than ayahRef" : " is not a non-empty string"));
        }
      }
      if (!("also" in a)) return;
      if (!Array.isArray(a.also) || !a.also.length) return p.push(aw + ": also is not a non-empty list");
      const taken = new Set([no + "-" + a.label]);
      a.also.forEach((x, n) => {
        const xw = aw + " also#" + n;
        if (!isObj(x)) return p.push(xw + ": not an object");
        p.push(...placeProblems(x, xw, PLACE_KEYS));
        if (!Number.isInteger(x.no) || x.no < 1 || x.no > 114) p.push(xw + ": no is not a surah number");
        if (taken.has(x.no + "-" + x.label)) p.push(xw + ": the same place twice");
        taken.add(x.no + "-" + x.label);
      });
    });
  });
  if (p.length) throw new Error("refusing to publish; the data does not have the expected shape:\n" + p.join("\n"));
}

// Put the surah list in the committed shape: surahs from 114 down, keys in the committed order, no "no" field.
// Every text value is copied exactly as it is; nothing is trimmed or normalised.
export function normaliseSurahs(surahs) {
  validateShape(surahs);
  const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
  const text = (a) => ({ label: a.label, segments: a.segments.map((g) => pick(g, SEGMENT_KEYS)) });
  const entry = (a) => {
    const out = { ...text(a), ...pick(a, WORD_KEYS) };
    if (a.also) out.also = a.also.map((x) => ({ no: x.no, ...text(x) }));
    if (a.supplement) out.supplement = pick(a.supplement, SUPPLEMENT_KEYS);
    return out;
  };
  return surahs
    .map((s) => ({ s, no: surahNumber(s.surah) }))
    .sort((a, b) => b.no - a.no)
    .map(({ s }) => ({
      surah: s.surah,
      words: s.words.slice(),
      meanings: s.meanings.slice(),
      ayahs: s.ayahs.map(entry),
      source: s.source,
    }));
}

// One entry per word, keyed by its page slug: the identity of a word on the site.
export function wordIndex(surahs) {
  const slugs = seo.buildSlugs(surahs.map((s) => ({ ...s, no: surahNumber(s.surah) })));
  const out = new Map();
  let k = 0;
  surahs.forEach((s) => {
    const no = surahNumber(s.surah);
    s.words.forEach((w, i) => {
      const slug = slugs[k++];
      out.set(slug, { slug, no, i, id: no + "-" + i, surah: s.surah, word: w, meaning: s.meanings[i], ayah: s.ayahs[i], source: s.ayahs[i].source || s.source });
    });
  });
  return out;
}

// The large-removal guard. Removed words are counted against the committed site: the count must equal
// allowRemovals exactly, it may never exceed 10% of the committed words (unless ownerReview: a pull request the owner
// reviews, opened by a Publish run started by hand with that exact count), never exceed maxRemovals when given (the
// automatic publish passes 7), and a surah may disappear only when its number is listed in allowSurahRemovals.
export function guardRemovals(committed, next, opt = {}) {
  const allow = opt.allowRemovals == null ? 0 : Number(opt.allowRemovals);
  const allowSurahs = (opt.allowSurahRemovals || []).map(Number);
  if (!Number.isInteger(allow) || allow < 0) throw new Error("refusing to publish: allow-removals must be a whole number, 0 or more");
  const before = wordIndex(committed), after = wordIndex(next);
  const removed = [...before.keys()].filter((s) => !after.has(s));
  const added = [...after.keys()].filter((s) => !before.has(s));
  const nosBefore = new Set(committed.map((s) => surahNumber(s.surah)));
  const nosAfter = new Set(next.map((s) => surahNumber(s.surah)));
  const removedSurahs = [...nosBefore].filter((n) => !nosAfter.has(n)).sort((a, b) => a - b);
  const ceiling = Math.floor(before.size * MAX_REMOVAL_SHARE);
  const max = opt.maxRemovals == null ? null : Number(opt.maxRemovals);
  if (max != null && !(Number.isInteger(max) && max >= 0)) throw new Error("refusing to publish: max-removals must be a whole number, 0 or more");
  const p = [];
  if (!after.size) p.push("the new data has no words");
  if (max != null && removed.length > max) p.push(removed.length + " words would be removed, more than the ceiling of " + max + " for this publish, whatever allow-removals says");
  else if (!opt.ownerReview && removed.length > ceiling) p.push(removed.length + " words would be removed, more than the ceiling of " + ceiling + " (10% of " + before.size + "), whatever allow-removals says; run Publish by hand with allow_removals " + removed.length + " to open a pull request for the owner");
  else if (removed.length !== allow) p.push(removed.length + " words would be removed (" + removed.join(", ") + ") but allow-removals is " + allow + "; it must match exactly");
  const unlisted = removedSurahs.filter((n) => !allowSurahs.includes(n));
  if (unlisted.length) p.push("surahs " + unlisted.join(", ") + " would be removed; list them in allow-surah-removals to allow it");
  if (p.length) throw new Error("refusing to publish; removal guard:\n" + p.join("\n"));
  return { removed, added, removedSurahs, before, after };
}

// The site's own word key (public/index.html, `k:norm(word)`): a challenge reference [no, key] names the word of surah
// no whose key is exactly that. test/publish-build.test.js keeps this copy identical to the site's.
export const siteWordKey = (s) =>
  String(s)
    .replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/\u0624/g, "\u0648")
    .replace(/\u0626/g, "\u064A")
    .replace(/\s+/g, " ")
    .trim();

// Challenge integrity: the days are numbered 1..N with N as committed, every word reference resolves to a word of the
// new data, every day has at least one word, and the dates are null or valid. Messages name days and positions, never
// the words.
export function checkChallenge(pub, surahs, committedChallenge) {
  const p = [];
  const bySurah = new Map(surahs.map((s) => [surahNumber(s.surah), new Set(s.words.map(siteWordKey))]));
  const days = Array.isArray(pub && pub.days) ? pub.days : [];
  const want = committedChallenge && Array.isArray(committedChallenge.days) ? committedChallenge.days.length : days.length;
  if (days.length !== want) p.push("the challenge has " + days.length + " days, the site has " + want);
  days.forEach((day, i) => {
    if (day.d !== i + 1) p.push("day #" + (i + 1) + " is numbered " + JSON.stringify(day.d));
    // visitors finish a day by marking its words; a day with none can't be finished, so every day after it stays locked
    if (!Array.isArray(day.w) || !day.w.length) p.push("day " + day.d + " has no words; visitors could not finish it and the days after it would stay locked. Add a word to it in the admin's Challenge tab");
    (day.w || []).forEach((r, k) => {
      const set = bySurah.get(r[0]);
      if (!set || !set.has(r[1])) p.push("day " + day.d + ": word reference " + (k + 1) + " (surah " + r[0] + ") is not a word of the new data");
    });
  });
  if (pub.startDate != null && !(/^\d{4}-\d{2}-\d{2}$/.test(pub.startDate) && !isNaN(Date.parse(pub.startDate)))) p.push("startDate is not a date");
  if (pub.releasedUpTo != null && !(Number.isInteger(pub.releasedUpTo) && pub.releasedUpTo >= 0 && pub.releasedUpTo <= days.length)) p.push("releasedUpTo is not a day number");
  // schedule changes (shared/challenge.js validateSchedule): the same rule the admin applies before a save
  for (const e of challenge.validateSchedule(pub)) p.push("schedule" + (e.i >= 0 ? " entry " + (e.i + 1) : "") + ": " + e.field + " is invalid (" + e.code + ")");
  if (p.length) throw new Error("refusing to publish; challenge:\n" + p.join("\n"));
}

// The generated site must hang together: one page per word, and the sitemap lists exactly the generated pages.
export function checkSiteFiles(files, wordCount) {
  const p = [];
  const pages = Object.keys(files).filter((f) => /^word\/[^/]+\.html$/.test(f));
  if (pages.length !== wordCount) p.push(pages.length + " word pages for " + wordCount + " words");
  const locs = [...String(files["sitemap.xml"] || "").matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1].replace(SITE, ""));
  const fileOf = (u) => (u === "/" ? null : u.endsWith("/") ? u.slice(1) + "index.html" : u.slice(1));
  for (const u of locs) { const f = fileOf(u); if (f && !(f in files)) p.push("the sitemap lists " + u + ", which is not generated"); }
  const listed = new Set(locs.map(fileOf));
  for (const f of Object.keys(files)) if (/^(en\/)?(word|surah)\/[^/]+\.html$/.test(f) && !listed.has(f)) p.push(f + " is not in the sitemap");
  const urls = [...String(files["sitemap.xml"] || "").matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
  const noDate = urls.filter((u) => !/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(u)).length;
  if (noDate) p.push(noDate + " sitemap URLs have no valid <lastmod>");
  if (p.length) throw new Error("refusing to publish; generated site:\n" + p.join("\n"));
}

// The redirects for removed pages (owner decision D-4): a removed word page goes to its surah page, or to the home page
// when the surah is gone too; a removed surah page goes to the home page. A redirect whose source is a live page again
// is dropped, and one that pointed at a page removed now is pointed at that page's new destination.
export function updateRedirects(redirects, { removedPages, livePages }) {
  const out = [];
  for (const r of redirects || []) {
    if (livePages.has(r.source)) continue;
    out.push(removedPages.has(r.destination) ? { ...r, destination: removedPages.get(r.destination) } : r);
  }
  const sources = new Set(out.map((r) => r.source));
  for (const [source, destination] of removedPages) if (!sources.has(source)) out.push({ source, destination, type: 301 });
  return out;
}

// Which share images to make again: new words, and words whose image inputs (the word, its surah, its ayah) changed.
// The meaning is not on the image, so a meaning-only edit keeps the image as it is.
export function imagesToMake(before, after) {
  const key = (w) => JSON.stringify([w.surah, w.word, w.ayah.label, w.ayah.segments]);
  return [...after.values()].filter((w) => !before.has(w.slug) || key(before.get(w.slug)) !== key(w));
}

const GENERATED_DIRS = [["word", ".html"], ["surah", ".html"], ["en/word", ".html"], ["en/surah", ".html"], ["og/word", ".png"]];

// Phase 5 publish: update the site tree and the Hosting config in place. Returns a summary of file names and counts.
export function publishToTree(input, opt) {
  const site = path.resolve(opt.site);
  const committed = JSON.parse(fs.readFileSync(path.join(site, "words.json"), "utf8"));
  const committedChallenge = JSON.parse(fs.readFileSync(path.join(site, "challenge.json"), "utf8"));
  const surahs = normaliseSurahs(input.surahs);
  const g = guardRemovals(committed, surahs, opt);
  const pub = publicChallenge(input.challenge);
  checkChallenge(pub, surahs, committedChallenge);
  const built = buildSite(surahs, input.challenge);
  checkSiteFiles(built.files, built.wordCount);

  // what changes in the tree
  const write = Object.keys(built.files).filter((f) => {
    const p = path.join(site, f);
    return !fs.existsSync(p) || fs.readFileSync(p, "utf8") !== built.files[f];
  });
  const slugs = new Set(g.after.keys());
  const remove = [];
  for (const [dir, ext] of GENERATED_DIRS) {
    const d = path.join(site, dir);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (!f.endsWith(ext)) continue;
      const rel = dir + "/" + f;
      const keep = dir === "og/word" ? slugs.has(f.slice(0, -ext.length)) : rel in built.files;
      if (!keep) remove.push(rel);
    }
  }
  remove.sort();
  const surahSlugOf = new Map(built.surahs.map((s) => [s.no, s.slug]));
  const removedPages = new Map();
  for (const f of remove) {
    const [, en = "", dir, slug] = /^(en\/)?(word|surah)\/(.+)\.html$/.exec(f) || [];
    if (!dir) continue;
    const was = dir === "word" && g.before.get(slug);
    const to = was && surahSlugOf.get(was.no);
    removedPages.set("/" + f, "/" + en + (to ? "surah/" + to + ".html" : ""));
  }
  const livePages = new Set(Object.keys(built.files).filter((f) => /^(en\/)?(word|surah)\//.test(f)).map((f) => "/" + f));
  const fbPath = path.resolve(opt.firebaseJson);
  const fbText = fs.readFileSync(fbPath, "utf8");
  const fb = JSON.parse(fbText);
  const redirects = updateRedirects(fb.hosting.redirects, { removedPages, livePages });
  const redirectsChanged = JSON.stringify(redirects) !== JSON.stringify(fb.hosting.redirects || []);
  const images = imagesToMake(g.before, g.after).map((w) => ({ slug: w.slug, id: w.id }));

  const summary = {
    changed: !!(write.length || remove.length || redirectsChanged || images.length),
    rev: input.rev == null ? null : input.rev,
    words: { before: g.before.size, after: g.after.size, added: g.added, removed: g.removed },
    surahs: { before: committed.length, after: surahs.length, removed: g.removedSurahs },
    write, remove, images: images.map((x) => x.slug),
    // the ayat shown in Hafs v22 because they do not match the QCF V2 table (ids and positions only)
    qcf: built.qcf,
    // the words whose Arabic meaning has no current English translation (slug and key for shared/english.js, no text)
    untranslated: built.untranslated,
    redirects: { added: [...removedPages.keys()].filter((s) => !(fb.hosting.redirects || []).some((r) => r.source === s)), changed: redirectsChanged },
  };
  if (!summary.changed) return { summary, surahs, committed, pub, committedChallenge };

  for (const f of remove) fs.rmSync(path.join(site, f));
  writeSite(site, Object.fromEntries(write.map((f) => [f, built.files[f]])), null);
  fs.writeFileSync(path.join(site, "rev.json"), JSON.stringify({ rev: summary.rev, hash: built.hash, words: built.wordCount }, null, 1) + "\n", "utf8");
  summary.write.push("rev.json");
  if (redirectsChanged) {
    fb.hosting.redirects = redirects;
    fs.writeFileSync(fbPath, JSON.stringify(fb, null, 2) + "\n", "utf8");
  }
  if (images.length && !opt.noImages) makeShareImages(site, images.map((x) => x.id));
  return { summary, surahs, committed, pub, committedChallenge };
}

// The share images, made by scripts/gen-share-images.js in Chromium from the updated tree.
export function makeShareImages(site, ids) {
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "gen-share-images.js"), "--root", site, "--only", ids.join(",")], { encoding: "utf8", timeout: 600000 });
  if (r.status !== 0) throw new Error("share images failed (exit " + r.status + ")\n" + String(r.stdout || "").slice(-2000) + String(r.stderr || "").slice(-2000));
}

// The sitemap's <lastmod>: the date each page's content last changed, kept in public/.sitemap-dates.json
// ({ "<path>": { lastmod: "YYYY-MM-DD", hash } }; a dotfile, so Hosting doesn't serve it, and Publish commits it with
// the rest of public/). A page whose content hash is unchanged keeps its date; a changed or new page gets `today`
// (UTC). So the dates don't move on a rebuild or a deploy, only when a page changes.
// The hash covers only the page's own content, the data it shows, never its HTML: a template change (scripts, CSS,
// head tags, ?v= strings, the footer year) moves no date. Word page: headword, ayah, meaning, source, surah and ayah
// label, its supplement and its video link when it has one. Surah page: its name and its words (headword and ayah label). Legal
// page: its title and paragraphs. Home: words.json and the home's own text in index.html (its <title> and meta
// description), not the page's code.
export const DATES_FILE = ".sitemap-dates.json";
export function pageContents(surahs, records, surahList, homeHtml, legal = LEGAL) {
  const head = String(homeHtml || "");
  const tag = (re) => (head.match(re) || [])[1] || "";
  const c = { "/": [JSON.stringify(surahs), tag(/<title>([^<]*)<\/title>/), tag(/<meta name="description" content="([^"]*)">/)] };
  for (const r of records) c["/word/" + r.slug + ".html"] = [r.dw, { label: r.ayah.label, segments: r.ayah.segments }, r.meaning, r.source || "", r.surahShort, r.label].concat(r.video && r.video.id ? [r.video.url] : [], r.places.length > 1 ? [r.places.map((p) => p.key)] : [], r.ayah.supplement ? [SUPPLEMENT_KEYS.map((k) => r.ayah.supplement[k] || "")] : []);
  for (const x of surahList) c["/surah/" + x.slug + ".html"] = [x.name, x.words.map((w) => [w.dw, w.label])];
  for (const e of legal) c["/" + e.slug + "/"] = [e.title, e.paras].concat(e.books ? [e.books] : []);
  return c;
}
export function sitemapDates(contents, urls, prev, today) {
  const out = {};
  for (const u of urls) {
    if (!contents[u]) throw new Error("no content for sitemap URL " + u);
    const hash = crypto.createHash("sha256").update("content-v2\u0000" + u + "\u0000" + JSON.stringify(contents[u])).digest("hex").slice(0, 32);
    const was = prev && prev[u];
    out[u] = { lastmod: was && was.hash === hash && /^\d{4}-\d{2}-\d{2}$/.test(was.lastmod) ? was.lastmod : today, hash };
  }
  return out;
}
function readDates(p) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch (e) { return {}; }
}

// The home page's links to every surah page, in the initial HTML of public/index.html between the surah-links markers,
// inside the container the app replaces: crawlers that don't run scripts (Bing) find every surah page from the home
// page. Hidden when scripts run (.sfb in index.html), so the page looks the same. The names are the surah pages' own.
const surahLinks = (list, L) => [...list].sort((a, b) => a.no - b.no).map((x) => '<a href="' + L.base + "/surah/" + x.slug + '.html">' + esc(x.name) + "</a>").join("");
const SURAH_LINKS = /<!-- surah-links:begin -->[\s\S]*?<!-- surah-links:end -->/;
export function indexHtml(surahList, template) {
  const html = template == null ? fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8") : template;
  if (!SURAH_LINKS.test(html)) throw new Error("public/index.html has no surah-links markers");
  return html.replace(SURAH_LINKS, () => '<!-- surah-links:begin --><nav class="sfb" aria-label="\u0627\u0644\u0633\u0648\u0631">' + surahLinks(surahList, AR) + "</nav><!-- surah-links:end -->");
}

// Build the whole site in memory. Returns { files, hash, wordCount }.
// opt.dates: the previous dates (default: the committed public/.sitemap-dates.json); opt.today: "YYYY-MM-DD" (UTC now);
// opt.template: the home page template (default: public/index.html; tests pass a changed copy)
export function buildSite(surahs, challengeState, opt = {}) {
  validateInput(surahs);
  const records = buildRecords(surahs);
  validateRecords(records);
  const surahList = buildSurahs(records);
  const pub = publicChallenge(challengeState);
  const videos = wordVideos(pub);
  for (const r of records) r.video = ownVideo(r.ayah, videos.get(r.no + "::" + siteWordKey(r.word)) || null);
  const files = {};
  files["words.json"] = JSON.stringify(surahs, null, 2);
  files["challenge.json"] = JSON.stringify(pub, null, 1);
  files["css/app.css"] = appCss();
  files["index.html"] = indexHtml(surahList, opt.template);
  for (const r of records) files["word/" + r.slug + ".html"] = renderWordPage(r);
  for (const s of surahList) files["surah/" + s.slug + ".html"] = renderSurahPage(s);
  for (const entry of LEGAL) files[entry.slug + "/index.html"] = renderLegalPage(entry);
  const enRecords = englishRecords(records);
  Object.assign(files, englishFiles(enRecords, files["index.html"], records));
  const arabicUrls = ["/"].concat(records.map((r) => "/word/" + r.slug + ".html"), surahList.map((s) => "/surah/" + s.slug + ".html"), LEGAL.map((e) => "/" + e.slug + "/"));
  const prev = opt.dates || readDates(path.join(ROOT, "public", DATES_FILE));
  const urls = arabicUrls.concat(arabicUrls.map((u) => "/en" + u));
  const contents = pageContents(surahs, records, surahList, files["index.html"]);
  const enContents = pageContents(enRecords.map((r) => [r.slug, r.meaning]), enRecords, buildSurahs(enRecords), files["en/index.html"], ENGLISH_LEGAL);
  for (const u of Object.keys(enContents)) contents["/en" + u] = enContents[u];
  const dates = sitemapDates(contents, urls, prev, opt.today || new Date().toISOString().slice(0, 10));
  files[DATES_FILE] = JSON.stringify(dates, null, 1) + "\n";
  files["sitemap.xml"] = buildSitemap(records, surahList, dates);
  return { files, hash: hashFiles(files), wordCount: records.length, surahs: surahList, qcf: qcfReport(records), untranslated: enRecords.filter((r) => r.meaningAr).map((r) => r.slug + " [" + english.keyOf(r.meaning) + "]") };
}

export function writeSite(outDir, files, meta) {
  const out = path.resolve(outDir);
  for (const [name, content] of Object.entries(files)) {
    const p = path.resolve(out, name);
    // every generated file stays inside the output folder (a name with ".." or an absolute path is refused)
    if (!p.startsWith(out + path.sep)) throw new Error("refusing to write outside " + out + ": " + JSON.stringify(name));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content, "utf8");
  }
  if (!meta) return; // the publish mode writes its own rev.json
  const revJson = {
    rev: meta.rev == null ? null : meta.rev,
    hash: meta.hash,
    words: meta.wordCount,
    generatedAtUtc: new Date().toISOString(),
  };
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "rev.json"), JSON.stringify(revJson, null, 1), "utf8");
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(path.resolve(p), "utf8"));
}

function parseArgs(argv) {
  const args = { allowRemovals: 0, allowSurahRemovals: [] };
  const num = (v, name) => {
    if (!/^[0-9]+$/.test(String(v))) throw new Error(name + " must be a whole number, 0 or more");
    return Number(v);
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--from-json") args.fromJson = argv[++i];
    else if (a === "--challenge-json") args.challengeJson = argv[++i];
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--current-url") args.currentUrl = argv[++i];
    else if (a === "--project") args.project = argv[++i];
    else if (a === "--publish") args.publish = true;
    else if (a === "--site") args.site = argv[++i];
    else if (a === "--firebase-json") args.firebaseJson = argv[++i];
    else if (a === "--report") args.report = argv[++i];
    else if (a === "--summary") args.summary = argv[++i];
    else if (a === "--no-images") args.noImages = true;
    else if (a === "--allow-removals") args.allowRemovals = num(argv[++i], "--allow-removals");
    else if (a === "--max-removals") args.maxRemovals = num(argv[++i], "--max-removals");
    else if (a === "--owner-review") args.ownerReview = true;
    else if (a === "--allow-surah-removals") args.allowSurahRemovals = String(argv[++i] || "").split(",").filter(Boolean).map((v) => num(v.trim(), "--allow-surah-removals"));
    else throw new Error("unknown argument: " + a);
  }
  return args;
}

// Read-only: the two public documents and nothing else (never admin/challengeNotes). The Firestore client itself, not
// admin.initializeApp(): firebase-admin 12 refuses the short-lived Workload Identity credential file, while the client
// accepts it (see scripts/firestore-export.mjs). It also follows FIRESTORE_EMULATOR_HOST, which the tests use.
export const READ_DOCS = ["public/data", "public/challenge"];
export async function loadFromFirestore(projectId) {
  const { Firestore } = require("firebase-admin").firestore;
  const db = new Firestore(projectId ? { projectId } : {});
  try {
    const [dataSnap, chSnap] = await Promise.all(READ_DOCS.map((d) => db.doc(d).get()));
    const d = dataSnap.exists ? dataSnap.data() : {};
    const c = chSnap.exists ? chSnap.data() : {};
    const surahs = Array.isArray(d.surahs) ? d.surahs : [];
    return { surahs, rev: d.rev == null ? null : d.rev, challenge: c };
  } finally {
    await db.terminate();
  }
}

async function fetchRev(url) {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

// never fails a publish: these English pages show the Arabic meaning until shared/english.js has the new translation
function printUntranslated(slugs) {
  if (slugs.length) console.log("publish-build: " + slugs.length + " word(s) without a current English meaning: " + slugs.join(", "));
}

export async function main(argv) {
  const args = parseArgs(argv);
  if (!args.out && !args.publish) throw new Error("--out DIR or --publish is required");

  let surahs = null;
  let challengeState = null;
  let rev = null;

  if (args.fromJson) {
    const j = readJson(args.fromJson);
    surahs = Array.isArray(j) ? j : j && j.surahs;
    if (j && !Array.isArray(j) && j.rev != null) rev = j.rev;
  }
  if (args.challengeJson) challengeState = readJson(args.challengeJson);

  if (!surahs || !challengeState) {
    const loaded = await loadFromFirestore(args.project);
    if (!surahs) {
      surahs = loaded.surahs;
      rev = loaded.rev;
    }
    if (!challengeState) challengeState = loaded.challenge;
  }

  if (args.publish) {
    const site = args.site || path.join(ROOT, "public");
    const res = publishToTree({ surahs, challenge: challengeState, rev }, {
      site, firebaseJson: args.firebaseJson || path.join(ROOT, "firebase.json"), noImages: !!args.noImages,
      allowRemovals: args.allowRemovals, allowSurahRemovals: args.allowSurahRemovals,
      maxRemovals: args.maxRemovals, ownerReview: !!args.ownerReview,
    });
    // file names and counts only: this goes to the (public) Actions log
    if (args.summary) fs.writeFileSync(path.resolve(args.summary), JSON.stringify(res.summary, null, 1) + "\n", "utf8");
    printQcf(res.summary.qcf);
    printUntranslated(res.summary.untranslated);
    if (!res.summary.changed) {
      console.log("publish-build: no-change");
      return 0;
    }
    if (args.report) {
      const { buildReport } = await import("./publish-report.mjs");
      fs.writeFileSync(path.resolve(args.report), buildReport({ before: res.committed, after: res.surahs, beforeChallenge: res.committedChallenge, afterChallenge: res.pub, summary: res.summary }), "utf8");
    }
    const sm = res.summary;
    console.log("publish-build: changed (rev " + sm.rev + "; words " + sm.words.before + " -> " + sm.words.after + "; " + sm.write.length + " written, " + sm.remove.length + " removed, " + sm.images.length + " share images)");
    return 0;
  }

  // the --out mode puts the data in the committed shape and applies the same guards before building
  const committedDir = path.join(ROOT, "public");
  const committed = JSON.parse(fs.readFileSync(path.join(committedDir, "words.json"), "utf8"));
  surahs = normaliseSurahs(surahs);
  guardRemovals(committed, surahs, args);
  checkChallenge(publicChallenge(challengeState), surahs, JSON.parse(fs.readFileSync(path.join(committedDir, "challenge.json"), "utf8")));
  const { files, hash, wordCount, qcf, untranslated } = buildSite(surahs, challengeState);
  checkSiteFiles(files, wordCount);
  printQcf(qcf);
  printUntranslated(untranslated);

  if (args.currentUrl) {
    const live = await fetchRev(args.currentUrl);
    if (live && live.hash && live.hash === hash) {
      console.log("publish-build: no-change");
      return 0;
    }
  }

  writeSite(args.out, files, { rev, hash, wordCount });
  console.log("publish-build: changed");
  return 0;
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main(process.argv.slice(2)).catch((e) => {
    console.error("publish-build: " + e.message);
    process.exit(1);
  });
}
