"use strict";
/*
 * new-words.js - adds the 206 words of data/new-words.json (approved by the owner word by word) to a surah list, gives
 * every word its own source line, and lists the other places of a repeated word (ayahs[i].also).
 *
 *   addWords(surahs, file, approved) -> a new surah list; throws when the data is not the one the files were made for.
 *
 * approved (data/approved-meanings.json, approved by the owner): new meanings and sources of words the site already had,
 * each tied to the meaning it replaces, and the supplements of words (ayahs[i].supplement).
 *
 * Quran text is never typed: a word is named by its position in its ayah, and its text is taken from data/quran.
 * New words go after the words a surah already has, so the slugs of those words do not change.
 *
 * ASCII-ONLY: Arabic is written as \u escapes.
 */
const quran = require("../data/quran/index.js");
const seo = require("./seo.js");

// The eight surahs that had no word yet: their names as words.json writes them.
const NEW_SURAHS = {
  82: "\u0627\u0644\u0627\u0646\u0641\u0637\u0627\u0631",
  85: "\u0627\u0644\u0628\u0631\u0648\u062c",
  95: "\u0627\u0644\u062a\u064a\u0646",
  97: "\u0627\u0644\u0642\u062f\u0631",
  102: "\u0627\u0644\u062a\u0643\u0627\u062b\u0631",
  103: "\u0627\u0644\u0639\u0635\u0631",
  110: "\u0627\u0644\u0646\u0635\u0631",
  111: "\u0627\u0644\u0645\u0633\u062f",
};

// Where a word (surah:ayah:position) starts with a waw or a feh that is not one of its letters. The headword leaves it
// out; the ayah shows the whole word.
const ATTACHED = [
  "78:20:1", "78:33:1", "79:23:1", "79:29:1", "79:31:4", "79:36:1", "79:38:1", "82:7:4", "83:27:1", "84:2:1", "84:2:3",
  "84:4:4", "84:5:1", "84:5:3", "84:12:1", "89:3:1", "89:3:2", "89:16:5", "91:1:2", "91:8:1", "91:13:7", "91:14:3",
  "94:7:3", "97:4:3", "100:10:1", "103:1:1", "104:2:4", "108:2:3", "110:1:5",
];

// The other places of three words the site already had.
const EXISTING_ALSO = {
  "al-humazah-4": [{ surah: 104, ayah: 5, words: [4, 4] }],
  "at-tariq-2": [{ surah: 86, ayah: 1, words: [2, 2] }],
  "al-mutaffifin-7": [{ surah: 83, ayah: 8, words: [4, 4] }],
};

const MARKS = /^[\u064b-\u065f\u0670\u06d6-\u06ed]+/;

// One place of a word as an ayah of the data: { label, segments }, the word marked by its positions [first, last].
function place({ surah, ayah, words: [first, last] }) {
  const text = quran.ayah(surah, ayah), at = surah + ":" + ayah;
  if (!text) throw new Error("no ayah " + at);
  const words = text.split(" "); // a hizb mark and its word are one: a no-break space joins them
  if (first < 1 || last < first || last > words.length) throw new Error("no such word position in " + at);
  let start = words.slice(0, first - 1).join(" ").length + (first > 1 ? 1 : 0);
  const end = words.slice(0, last).join(" ").length;
  if (ATTACHED.includes(at + ":" + first)) {
    start += 1;
    start += (text.slice(start).match(MARKS) || [""])[0].length;
  }
  return { label: String(ayah), segments: [{ num: ayah, before: text.slice(0, start), hl: text.slice(start, end), after: text.slice(end) }] };
}

const placeOf = (p) => ({ no: p.surah, ...place(p) });

// The approved meanings, sources and supplements, put into a surah list whose slugs are given.
function applyApproved(out, slugs, approved) {
  const meaning = new Map(approved.meanings.map((m) => [m.slug, m])), extra = new Map(approved.supplements.map((x) => [x.slug, x]));
  const missing = [...meaning.keys(), ...extra.keys()].filter((x) => !slugs.includes(x));
  if (missing.length) throw new Error("words of the approved meanings are not there: " + missing.join(", "));
  let k = 0;
  for (const s of out) {
    s.ayahs = s.ayahs.map((a, i) => {
      const slug = slugs[k++], m = meaning.get(slug), x = extra.get(slug);
      if (m && s.meanings[i] !== m.oldMeaning) throw new Error("the meaning of " + slug + " is not the one the approved meaning replaces");
      if (m) s.meanings[i] = m.meaning;
      return { ...a, ...(m && { source: m.source }), ...(x && { supplement: { header: x.header, text: x.text, badge: x.badge, ayahRef: x.ayahRef } }) };
    });
  }
}

function addWords(surahs, file, approved) {
  const out = surahs.map((s) => ({ ...s, words: s.words.slice(), meanings: s.meanings.slice(), ayahs: s.ayahs.slice() }));
  const number = (s) => quran.surahNumber(s.surah);

  // a surah's words follow its ayat; words of one ayah keep their order, so no slug changes
  for (const s of out) {
    const order = s.ayahs.map((a, i) => i).sort((a, b) => s.ayahs[a].segments[0].num - s.ayahs[b].segments[0].num || a - b);
    for (const k of ["words", "meanings", "ayahs"]) s[k] = order.map((i) => s[k][i]);
  }

  const source = new Map(file.existingSources.map((x) => [x.slug, x.source]));
  const slugs = seo.buildSlugs(out.map((s) => ({ ...s, no: number(s) })));
  const missing = [...source.keys()].filter((x) => !slugs.includes(x)), unknown = slugs.filter((x) => !source.has(x));
  if (missing.length || unknown.length) throw new Error("the words are not the ones the file was made for; missing: " + missing.join(", ") + "; without a source: " + unknown.join(", "));
  let k = 0;
  for (const s of out) {
    s.ayahs = s.ayahs.map((a) => {
      const slug = slugs[k++], also = EXISTING_ALSO[slug];
      return { ...a, source: source.get(slug), ...(also && { also: also.map(placeOf) }) };
    });
  }
  applyApproved(out, slugs, approved);

  for (const x of file.new) {
    let s = out.find((e) => number(e) === x.surah);
    if (!s) {
      if (!NEW_SURAHS[x.surah]) throw new Error("surah " + x.surah + " is not in the data");
      s = { surah: "\u0633\u0648\u0631\u0629 " + NEW_SURAHS[x.surah], ...("no" in out[0] && { no: x.surah }), words: [], meanings: [], ayahs: [], source: out[0].source };
      out.push(s);
    }
    if (s.words.includes(x.search)) throw new Error("a new word of surah " + x.surah + ", ayah " + x.ayah + ", is already there");
    s.words.push(x.search);
    s.meanings.push(x.meaning);
    s.ayahs.push({ ...place(x), source: x.source, ...(x.also.length && { also: x.also.map(placeOf) }) });
  }
  return out.sort((a, b) => number(b) - number(a));
}

module.exports = { addWords, place, ATTACHED, EXISTING_ALSO };
