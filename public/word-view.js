/*
 * word-view.js - the word page's content and the small parts it shares with the rest of the site (icons, the play
 * button, the reciter chip, the meaning card with its drawing). One source for the app (index.html, window.WordView)
 * and the static pages (scripts/publish-build.mjs, require). Pure: strings in, HTML out.
 *
 *   WordView.word(o)      the word page above the prev/next row. o: { no, slug, surah, label, surahAttr, title (the
 *                         headword's HTML), ayah (the ayah's HTML), ayat (ayah numbers), meaning, meaningAr (an
 *                         English page showing the Arabic meaning), source, links, supplement }
 *   supplement            null or { header, html (its text, the ayah in it drawn: QCF.quote), badge, en }: a text below
 *                         the meaning, such as a hadith; Arabic on the English page too, en: its approved translation
 *   WordView.playIds()    "087005" or "081015,081016": the recitation files of a word's ayat (player.js)
 *   WordView.play()       a play button; WordView.reciter() the chip that opens the reciter picker
 *   WordView.related()    the other words of the surah; WordView.tabs() and nav(): the four tabs
 *   links                 [{ k: "ig" | "tt" | "yt", url }]: only links that exist
 *   WordView.places(no, ay)  every place of a word: its own ayah, then the others (ay.also): [{ no, label, segments, key }];
 *                         key ("88-2") names the place in a word's address: /word/<slug>.html#88-2, #/word/<id>/88-2
 *   WordView.byPlace(a, b)   sorts places by ayah, then by the word's position in it
 *   WordView.show(key)    the word page shows this place: its ayah, label and recitation. o.places of word():
 *                         [{ key, name, surah, label, surahAttr, ayah, ayat, no }], only for a word with more than one
 *
 * Which words have a drawing, and which show the "watch the video" card instead, is listed here; the files are
 * public/clips/<file>.mp4 and .webp (scene.js loads them). ASCII-ONLY (see test/arabic-guard.test.js).
 */
(function (root, make) {
  // node: the Arabic one, and WordView.in("en") the English one; a page: the one of its own language
  if (typeof module !== "undefined" && module.exports) { module.exports = make("ar"); module.exports.in = make; }
  if (root) root.WordView = make(document.documentElement.lang);
})(typeof window !== "undefined" ? window : null, function (lang) {
  "use strict";

  // slug -> the drawing: f the file name when it is not the slug, dark when the drawing's top is dark
  var CLIPS = {
    "al-falaq-3": { dark: true },
    "an-nas-4": {},
    "al-maun-7": {},
    "quraysh-2": {},
    "al-fil-4": {},
    "al-fil-5": {},
    "al-humazah-1": {},
    "al-qariah-5": {},
    "al-adiyat-1": {},
    "al-adiyat-2": {},
    "al-adiyat-3": {},
    "al-adiyat-4": {},
    "al-adiyat-5": {},
    "al-adiyat-6": {},
    "az-zalzalah-2": {},
    "al-alaq-15": {},
    "ad-duha-2": { dark: true },
    "ash-shams-10": { dark: true },
    "al-balad-14": {},
    "al-balad-16": {},
    "al-balad-2": {},
    "al-fajr-5": {},
    "al-fajr-19": {},
    "al-fajr-19-2": { f: "al-fajr-19" },
    "al-ghashiyah-6": {},
    "al-ala-5": {},
    "at-tariq-2": { dark: true },
    "at-tariq-7": {},
    "at-tariq-3": { dark: true },
    "al-mutaffifin-14": {},
    "at-takwir-2": { dark: true },
    "at-takwir-4": {},
    "at-takwir-6": {},
    "at-takwir-15": { dark: true },
    "at-takwir-17": { dark: true },
    "al-falaq-4": {},
    "al-bayyinah-1": {},
    "al-inshiqaq-17": { dark: true },
    "at-tariq-9": { dark: true },
    "ash-shams-6": {},
    "al-kawthar-3-2": {},
    "al-kawthar-3": {},
    "at-takwir-18": {},
    "at-tin-3": {},
    "al-mutaffifin-1": {},
    "al-qariah-4": {},
    "al-fil-3": {},
    "al-balad-11": {},
    "al-balad-4": {},
    "al-balad-13": {},
    "al-layl-10": {},
    "al-ala-8": {},
    "al-layl-18": {},
    "al-alaq-17": {},
    "ash-sharh-7": {},
    "al-inshiqaq-19": {},
    "al-bayyinah-3": {},
    "al-bayyinah-5": {},
    "al-humazah-2": {},
    "az-zalzalah-6-2": {},
    "al-maun-5": {},
    "al-ghashiyah-3": {},
    "an-naziat-31": {},
    "at-tariq-12": {},
    "an-naba-11": {},
    "al-mutaffifin-3": {},
    "an-naba-7": {},
    "an-naba-10": { dark: true },
    "an-naba-13": {},
    "an-naba-14-2": {},
    "an-naba-16": {},
    "at-takwir-1": { dark: true },
    "at-tin-1": {},
    "al-balad-10": {},
    "at-tin-2": {},
    "ash-shams-1": {},
    "ash-shams-2": { dark: true },
    "ash-shams-4": { dark: true },
    "al-fajr-4": { dark: true },
    "at-tariq-11": {},
    "al-buruj-1": { dark: true },
    "al-buruj-4": {},
    "al-inshiqaq-16": {},
    "al-inshiqaq-18": { dark: true },
    "al-infitar-3": {},
    "at-takwir-3": {},
    "an-naziat-14": {},
    "an-naziat-28": { dark: true },
    "an-naba-6": {},
    "an-naba-20": {},
    "al-masad-4": {},
    "al-masad-5-2": {},
    "al-maun-2": {},
    "az-zalzalah-7": {},
    "al-alaq-2": {},
    "ad-duha-8": {},
    "ad-duha-10": {},
    "al-balad-6": {},
    "al-fajr-3": {},
    "al-fajr-3-2": {},
    "al-fajr-9": {},
    "al-fajr-20": {},
    "at-tariq-7-2": {},
    "al-inshiqaq-25": {},
    "al-mutaffifin-2": {},
    "an-naziat-11": {},
    "an-naba-9": { dark: true },
    "az-zalzalah-1": {},
    "at-takathur-2": {},
    "abasa-28": {},
    "abasa-30": {},
    "abasa-31": {},
    "an-nasr-1": {},
    "al-kawthar-2": {},
    "al-asr-1": {},
    "at-takathur-7": {},
    "al-adiyat-10": {},
    "al-bayyinah-5-2": {},
    "ash-shams-9": {},
    "ash-shams-11": {},
    "ash-shams-15": {},
    "al-fajr-2": { dark: true },
    "al-fajr-7": {},
    "al-fajr-10": {},
    "al-fajr-16": {},
    "al-fajr-27": {},
    "at-tariq-6": {},
    "at-tariq-17": {},
    "al-buruj-10": { dark: true },
    "at-takwir-8": {},
    "abasa-3": {},
    "an-naziat-8": {},
    "al-humazah-3": {},
    "al-asr-2": {},
    "al-adiyat-7": {},
    "al-bayyinah-6": {},
    "ad-duha-9": {},
    "al-layl-4": {},
    "ash-shams-13": {},
    "ash-shams-12": {},
    "al-balad-15": {},
    "al-buruj-8": {},
    "al-inshiqaq-6": {},
    "al-mutaffifin-30": {},
    "al-mutaffifin-31": {},
    "al-infitar-7": {},
    "at-takwir-5": {},
    "an-naziat-9": {},
    "an-naziat-10": {},
    "an-naziat-12": {},
    "an-naziat-23": {},
    "an-naziat-25": {},
    "an-naziat-33": {},
    "an-naziat-38": {},
    "al-ghashiyah-11": {},
    "al-inshiqaq-23": {},
    "an-naziat-17": {},
    "al-fil-2": {},
    "al-fajr-18": {},
    // the same meaning as a word that is drawn already: its drawing
    "an-naziat-29": { f: "al-falaq-3", dark: true },
    "an-naziat-30": { f: "ash-shams-6" },
    "al-ghashiyah-20": { f: "ash-shams-6" },
    "al-infitar-2": { f: "at-takwir-2", dark: true },
    "al-inshiqaq-4": { f: "az-zalzalah-2" },
    "al-falaq-1": { f: "at-takwir-18" },
    "al-layl-2": { f: "at-takwir-18" },
    "ash-shams-3": { f: "at-takwir-18" },
    "al-adiyat-8": { f: "al-humazah-2" },
    "an-naziat-32": { f: "an-naba-7" },
    "al-mutaffifin-3-2": { f: "al-mutaffifin-1" },
    "ash-shams-8": { f: "al-balad-10" },
    "an-naba-14": { f: "an-naba-14-2" },
    "an-naba-35": { f: "al-ghashiyah-11" },
    "an-naziat-18": { f: "abasa-3" }
  };
  // raise it (and CLIP_CACHE in sw.js) when a published drawing changes: browsers keep the files for a week
  var CLIP_SET = "?v=6";
  // words that are never drawn (the religious rule in the handbook): their page points to the video instead
  var VIDEO_ONLY = ["al-ikhlas-2", "al-humazah-4", "al-qariah-9", "al-layl-14", "al-layl-11", "al-mutaffifin-7", "al-mutaffifin-19",
    "al-mutaffifin-27", "al-ghashiyah-15", "al-ghashiyah-16", "al-alaq-18", "ad-duha-3", "at-takwir-24", "al-inshiqaq-11", "al-inshiqaq-14", "ash-sharh-3"];

  // the ayat that have a recitation, for every reciter (public/audio/<reciter>/<surah><ayah>.mp3): no other ayah has a
  // play button
  var RECITED = {
    78: [6, 7, 9, 10, 11, 12, 13, 14, 16, 17, 20, 21, 22, 23, 25, 26, 33, 34, 35, 38, 39],
    79: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18, 23, 25, 28, 29, 30, 31, 32, 33, 34, 36, 37, 38,
      42],
    80: [1, 3, 7, 15, 16, 17, 22, 23, 28, 30, 31, 32, 33, 38, 40, 41],
    81: [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 15, 16, 17, 18, 20, 21, 24, 25],
    82: [1, 2, 3, 4, 6, 7, 9, 15, 17, 18],
    83: [1, 2, 3, 7, 8, 9, 11, 14, 19, 20, 23, 24, 25, 27, 30, 31, 35, 36],
    84: [2, 4, 5, 6, 11, 12, 14, 16, 17, 18, 19, 23, 25],
    85: [1, 4, 8, 10],
    86: [1, 2, 3, 6, 7, 9, 11, 12, 13, 14, 17],
    87: [4, 5, 8, 12, 14, 16],
    88: [1, 2, 3, 4, 5, 6, 11, 15, 16, 20],
    89: [2, 3, 4, 5, 7, 9, 10, 13, 14, 16, 18, 19, 20, 21, 27],
    90: [2, 3, 4, 6, 10, 11, 13, 14, 15, 16, 18, 19, 20],
    91: [1, 2, 3, 4, 6, 8, 9, 10, 11, 12, 13, 14, 15],
    92: [1, 2, 4, 6, 7, 9, 10, 11, 14, 15, 18],
    93: [2, 3, 8, 9, 10],
    94: [1, 2, 3, 7],
    95: [1, 2, 3, 5, 6, 7],
    96: [2, 8, 15, 17, 18],
    97: [1, 2, 3, 4],
    98: [1, 3, 4, 5, 6, 7, 8],
    99: [1, 2, 5, 6, 7, 8],
    100: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    101: [1, 2, 3, 4, 5, 9],
    102: [2, 7],
    103: [1, 2],
    104: [1, 2, 3, 4, 5, 8, 9],
    105: [2, 3, 4, 5],
    106: [2],
    107: [1, 2, 5, 7],
    108: [1, 2, 3],
    110: [1],
    111: [1, 3, 4, 5],
    112: [1, 2, 4],
    113: [1, 3, 4],
    114: [4, 6]
  };

  var svg = function (size, width, body, attrs) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + width +
      '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (attrs || "") + ">" + body + "</svg>";
  };
  var PLAY_PATH = '<path class="i-play" d="M6.5 5.7c0-.9 1-1.5 1.8-1l10 6.3c.7.5.7 1.5 0 2l-10 6.3c-.8.5-1.8-.1-1.8-1z"/>';
  var PAUSE_PATH = '<path class="i-pause" d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z"/>';
  var ICON = {
    play: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + PLAY_PATH + PAUSE_PATH + "</svg>",
    mic: svg(17, 1.9, '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>', ' class="i-mc"'),
    down: svg(15, 2.2, '<path d="M7 10l5 5 5-5"/>', ' class="i-dn"'),
    back: svg(18, 1.9, '<path d="M5 12h14M13 6l6 6-6 6"/>', ' class="i-cv i-cr"'),
    forward: svg(18, 1.9, '<path d="M19 12H5M11 6l-6 6 6 6"/>', ' class="i-cv i-cl"'),
    row: svg(18, 2, '<path d="M15 5l-7 7 7 7"/>'),
    replay: svg(16, 2, '<path d="M19.65 12A7.65 7.65 0 1 1 12 4.350c2.140 0 4.190.850 5.730 2.330L19.650 8.600M19.650 4.350v4.250h-4.250"/>', ' class="i-re"'),
    ig: svg(20, 1.7, '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.600"/>', ' class="im i-pf"'),
    tt: svg(20, 1.7, '<path d="M14 4v10.500a3.500 3.500 0 1 1-3.500-3.500M14 4c.4 2.400 2 4 4.500 4.200"/>', ' class="im i-pf"'),
    yt: svg(20, 1.7, '<rect x="2.500" y="5.500" width="19" height="13" rx="4"/><path d="M10 9.500l5 2.500-5 2.500z" fill="currentColor"/>', ' class="im i-pf"')
  };
  var T = lang === "en" ? {
    AYAH: "Ayah ", DOT: " \u00b7 ", SURAH: "Surah ", MEANING: "Meaning", HADITH: "Hadith", LISTEN: "Listen to the ayah", RECITER: "Reciter",
    WATCH: "Watch the explanation", WATCH_CARD: "Watch the video to understand the meaning", REPLAY: "Play the drawing again", OTHERS: "Other words from this surah", ALL: "All words of the surah", ALSO: "Appears in", NAV: "Main navigation",
    ig: "Instagram", tt: "TikTok", yt: "YouTube", FIRST: ["Siddiq Al-Minshawi", "Al-Minshawi"], TABS: ["Home", "Surahs", "Challenge", "Quiz"], HOME: "/en/"
  } : {
    AYAH: "\u0622\u064a\u0629 ", DOT: " \u00b7 ", SURAH: "\u0633\u0648\u0631\u0629 ", MEANING: "\u0627\u0644\u0645\u0639\u0646\u0649", LISTEN: "\u0627\u0633\u062a\u0645\u0639 \u0625\u0644\u0649 \u0627\u0644\u0622\u064a\u0629", RECITER: "\u0627\u0644\u0642\u0627\u0631\u0626",
    WATCH: "\u0634\u0627\u0647\u062f \u0634\u0631\u062d \u0627\u0644\u0643\u0644\u0645\u0629", WATCH_CARD: "\u0634\u0627\u0647\u062f \u0627\u0644\u0641\u064a\u062f\u064a\u0648 \u0644\u0641\u0647\u0645 \u0627\u0644\u0645\u0639\u0646\u0649", REPLAY: "\u0625\u0639\u0627\u062f\u0629 \u0639\u0631\u0636 \u0627\u0644\u0631\u0633\u0645", ALSO: "\u0648\u0631\u062f\u062a \u0641\u064a", OTHERS: "\u0643\u0644\u0645\u0627\u062a \u0623\u062e\u0631\u0649 \u0645\u0646 \u0646\u0641\u0633 \u0627\u0644\u0633\u0648\u0631\u0629", ALL: "\u0639\u0631\u0636 \u0643\u0644 \u0643\u0644\u0645\u0627\u062a \u0627\u0644\u0633\u0648\u0631\u0629", NAV: "\u0627\u0644\u062a\u0646\u0642\u0644 \u0627\u0644\u0631\u0626\u064a\u0633\u064a",
    ig: "\u0625\u0646\u0633\u062a\u062c\u0631\u0627\u0645", tt: "\u062a\u064a\u0643 \u062a\u0648\u0643", yt: "\u064a\u0648\u062a\u064a\u0648\u0628", FIRST: ["\u0645\u062d\u0645\u062f \u0635\u062f\u064a\u0642 \u0627\u0644\u0645\u0646\u0634\u0627\u0648\u064a", "\u0627\u0644\u0645\u0646\u0634\u0627\u0648\u064a"], TABS: ["\u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629", "\u0627\u0644\u0633\u0648\u0631", "\u0627\u0644\u062a\u062d\u062f\u064a", "\u0627\u062e\u062a\u0628\u0631 \u0646\u0641\u0633\u0643"], HOME: "/"
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function pad(n) { return ("00" + Number(n)).slice(-3); }
  function ayatOf(ay) {
    var out = [];
    ((ay && ay.segments) || []).forEach(function (g) { var n = Number(g.num); if (n > 0 && out.indexOf(n) < 0) out.push(n); });
    return out;
  }
  function places(no, ay) {
    return [{ no: no, label: ay.label, segments: ay.segments }].concat(ay.also || []).map(function (p) {
      return { no: p.no, label: p.label, segments: p.segments, key: p.no + "-" + p.label };
    });
  }
  function byPlace(a, b) {
    var x = (a.segments || [])[0] || {}, y = (b.segments || [])[0] || {};
    return x.num - y.num || String(x.before || "").length - String(y.before || "").length;
  }
  function recited(o) { return o.ayat.every(function (n) { return (RECITED[o.no] || []).indexOf(n) >= 0; }); }
  function playIds(no, ayat) { return ayat.map(function (n) { return pad(no) + pad(n); }).join(","); }
  function playData(o) {
    return ' data-play="' + playIds(o.no, o.ayat) + '" data-title="' + esc(T.SURAH + o.surah + T.DOT + T.AYAH + o.label) + '"';
  }
  function play(o) {
    return recited(o) ? '<button type="button" class="ply" aria-label="' + T.LISTEN + '"' + playData(o) + ">" + ICON.play + "</button>" : "";
  }
  // the reciter chip: player.js writes the chosen reciter's name (short on small chips, data-full: the full name)
  function reciter(full, cls) {
    return '<button type="button" class="rc' + (cls ? " " + cls : "") + '" data-reciter' + (full ? ' data-full="1"' : "") + ' aria-haspopup="dialog">' + ICON.mic +
      '<span class="vh">' + T.RECITER + ': </span><span class="rcn">' + T.FIRST[full ? 0 : 1] + "</span>" + (cls === "rcs" ? '<span class="rcf">' + T.FIRST[0] + "</span>" : "") + ICON.down + "</button>";
  }

  function link(l, cls, text) {
    return '<a class="' + cls + '" href="' + esc(l.url) + '" target="_blank" rel="noopener"' + (text ? "" : ' aria-label="' + T.WATCH + ": " + T[l.k] + '"') + ">" +
      ICON[l.k] + "<span>" + T[l.k] + "</span></a>";
  }
  // the link a play button opens: YouTube when there is one
  function mainLink(links) { return links.filter(function (l) { return l.k === "yt"; })[0] || links[0]; }
  function videoRow(links) {
    if (!links.length) return "";
    return '<div class="g vrow"><b><a class="vgo" href="' + esc(mainLink(links).url) + '" target="_blank" rel="noopener">' + T.WATCH + "</a></b><span>" + links.map(function (l) { return link(l, "vri"); }).join("") + "</span></div>";
  }
  function videoCard(links) {
    if (!links.length) return "";
    return '<div class="g vbig"><a class="vplay" href="' + esc(mainLink(links).url) + '" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">' + ICON.play +
      "</a><b>" + T.WATCH_CARD + '</b><div class="vbs" data-n="' + links.length + '">' + links.map(function (l) { return link(l, "vb", true); }).join("") + "</div></div>";
  }
  function meaningText(o) {
    return '<div class="mlb">' + T.MEANING + '</div><div class="mn"' + (o.meaningAr ? ' lang="ar"' : "") + '>' + esc(o.meaning) + "</div>" + (o.source ? '<div class="msr">' + esc(o.source) + "</div>" : "") + supplement(o.supplement) + also(o.places);
  }
  function supplement(s) {
    if (!s) return "";
    return '<div class="sup">' + (T.HADITH ? '<div class="mlb">' + T.HADITH + "</div>" : "") + '<div lang="ar" dir="rtl"><p class="sph">' + esc(s.header) + '</p><p class="spt">' + s.html + '</p><p class="spb">' + esc(s.badge) + "</p></div>" +
      (s.en ? '<p class="spt">' + esc(s.en) + "</p>" : "") + "</div>";
  }
  // the places of a repeated word: each one shows its ayah in the page
  function also(list) {
    if (!list || list.length < 2) return "";
    return '<div class="mpl" role="group" aria-label="' + T.ALSO + '"><span class="mlb" aria-hidden="true">' + T.ALSO + "</span>" + list.map(function (p, i) {
      return '<button type="button" class="pch" data-place="' + p.key + '" aria-pressed="' + !i + '"' + (recited(p) ? playData(p).replace("data-play", "data-ids") : "") + ">" + esc(p.surah) + " " + esc(p.label) + "</button>";
    }).join("") + "</div>";
  }
  function meaning(o) {
    var c = Object.prototype.hasOwnProperty.call(CLIPS, o.slug) ? CLIPS[o.slug] : null;
    var card = '<div class="g mcard">' + meaningText(o) + "</div>";
    if (!c) return card;
    var src = "/clips/" + (c.f || o.slug);
    return card + '<div class="sc' + (c.dark ? " sdk" : "") + '" data-clip="' + src + '.mp4' + CLIP_SET + '" data-end="' + src + '.webp' + CLIP_SET + '"><div class="scn"><img src="' + src + '-start.webp' + CLIP_SET + '" alt="" width="720" height="814" decoding="async"></div><button type="button" class="rp" aria-label="' + T.REPLAY + '">' + ICON.replay + "</button></div>";
  }

  // does the word's page show more than the meaning: a drawing or a video
  function explains(slug, links) { return Object.prototype.hasOwnProperty.call(CLIPS, slug) || links.length > 0; }

  function word(o) {
    var links = o.links || [], drawn = Object.prototype.hasOwnProperty.call(CLIPS, o.slug), list = o.places && o.places.length > 1 ? o.places : [o];
    // what differs from place to place is in the page once for each: show() switches between them
    var each = function (html) { return list.map(function (p, i) { return html(p, list.length < 2 ? "" : ' data-at="' + p.key + '"' + (i ? " hidden" : "")); }).join(""); };
    return '<div class="wp' + (drawn || links.length ? "" : " solo") + '"><div class="wpa"><div class="wpt">' + each(function (p, at) {
      return '<a class="bk g" data-gl="16" ' + (o.back ? o.back.attr : p.surahAttr) + at + ">" + ICON.back + (o.back ? "<span><b>" + esc(o.back.label) + "</b><span>" + T.DOT : "") + esc(p.surah) + T.DOT + T.AYAH + esc(p.label) + (o.back ? "</span></span>" : "") + "</a>";
    }) + reciter(false, "rcs") + '</div><h1 class="wd q">' + o.title + '</h1><div class="wpy">' + each(function (p, at) { return '<div class="ay q"' + at + ">" + p.ayah + "</div>"; }) + play(o) + "</div>" +
      (recited(o) ? '<div class="wpl"><button type="button" class="btn"' + playData(o) + ">" + ICON.play + T.LISTEN + "</button>" + reciter(true, "g") + "</div>" : "") + "</div>" +
      '<div class="wpb">' + meaning(o) + (drawn ? videoRow(links) : videoCard(links)) + "</div></div>";
  }

  // the card of the books the meanings come from (the rights page); c: { title, intro, groups: [[heading, [[book, author]]]] }
  function books(c) {
    return !c ? "" : '<section class="g card lg2 bks" data-gl="30"><h2>' + esc(c.title) + "</h2><p>" + esc(c.intro) + "</p>" + c.groups.map(function (g) {
      return "<h3>" + esc(g[0]) + "</h3><dl>" + g[1].map(function (b) { return "<div><dt>" + esc(b[0]) + "</dt><dd>" + esc(b[1]) + "</dd></div>"; }).join("") + "</dl>";
    }).join("") + "</section>";
  }

  // The button to the previous (pv) or next (nx) word, surah or day: what it is, where it leads (main, HTML), and at its
  // far end the place (sub). No href: there is nothing that way, or (lock: the day) it is not open yet.
  function step(o, dir) {
    var back = dir === "pv", sub = o.sub ? '<span class="ps">' + (o.ic || "") + esc(o.sub) + "</span>" : "";
    var chev = '<svg class="i-cv i-c' + (back ? "r" : "l") + '" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (back ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7") + '"/></svg>';
    var text = '<span class="pt"><span class="pl">' + esc(o.label) + ' </span><b class="pw' + (o.word ? " q" : "") + '">' + o.main + "</b></span>";
    var inner = back ? chev + text + sub : sub + text + chev, cls = ' class="g pnb ' + dir + (o.lock ? " lk" : "") + '"';
    if (o.lock) return '<button type="button"' + cls + ' aria-disabled="true" data-a="lock" data-d="' + o.lock + '">' + inner + "</button>";
    return o.href ? "<a" + cls + ' href="' + o.href + '"' + (o.r ? ' data-r="' + o.r + '"' : "") + (o.aria ? ' aria-label="' + esc(o.aria) + '"' : "") + ">" + inner + "</a>" :
      "<span" + cls + ' aria-disabled="true">' + inner + "</span>";
  }

  function show(key) {
    var chip = document.querySelector('.wp [data-place="' + key + '"]');
    if (!chip) return false;
    document.querySelectorAll(".wp [data-place]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === chip)); });
    document.querySelectorAll(".wp [data-at]").forEach(function (e) { e.hidden = e.getAttribute("data-at") !== key; });
    document.querySelectorAll(".wp .ply,.wp .wpl .btn").forEach(function (b) {
      b.hidden = !chip.hasAttribute("data-ids");
      if (b.hidden) return;
      b.setAttribute("data-play", chip.getAttribute("data-ids"));
      b.setAttribute("data-title", chip.getAttribute("data-title"));
    });
    document.dispatchEvent(new Event("place"));
    return true;
  }
  if (typeof document !== "undefined") {
    document.addEventListener("click", function (e) {
      var chip = e.target.closest && e.target.closest("[data-place]"), key = chip && chip.getAttribute("data-place"), app = /^(#\/word\/[^/]+)/.exec(location.hash);
      if (chip && show(key)) history.replaceState(history.state, "", (app ? app[1] + "/" : "#") + key);
    });
    // a static page opened at a place; the app does this itself after each render
    var atPlace = function () { if (/^#\d+-\d+/.test(location.hash)) show(location.hash.slice(1)); };
    window.addEventListener("hashchange", atPlace);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", atPlace); else atPlace();
  }

  // the NEAR rows closest to row i of a surah's list, without it; the rest are one tap away, on the surah's page
  var NEAR = 8;
  function near(rows, i) {
    var from = Math.max(0, Math.min(i - NEAR / 2, rows.length - NEAR - 1));
    return rows.filter(function (row, k) { return k !== i && k >= from && k <= from + NEAR; });
  }

  // the other words of the surah, as the rows of the surah's page: [{ attr, html (the headword), label (the ayah) }]
  function related(list, surahAttr) {
    var rows = list.map(function (o) {
      return '<a class="row" ' + o.attr + '><span class="w q">' + o.html + '</span><span class="m">' + T.AYAH + esc(o.label) + "</span>" + ICON.row + "</a>";
    });
    return '<section class="rel snav"><h2>' + T.OTHERS + "</h2>" + (rows.length ? '<div class="list g rs">' + rows.join("") + "</div>" : "") +
      '<a class="btn o g" ' + surahAttr + ">" + T.ALL + ICON.forward + "</a></section>";
  }

  // The tabs: [route, name, icon]. Each moving part of an icon is named (nvh house, nvl/nvr the book's halves, nvo the
  // rosette, nvq the question mark, which opens to the other side in Arabic) for the motion that plays once when its tab becomes the active one.
  var TABS = [
    ["", T.TABS[0], '<path class="nvh" d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'],
    ["surahs", T.TABS[1], '<path class="nvr" d="M12 6c2-1.500 5-2 8-2v14c-3 0-6 .5-8 2z"/><path class="nvl" d="M12 6C10 4.500 7 4 4 4v14c3 0 6 .5 8 2z"/>'],
    ["challenge", T.TABS[2], '<path class="nvo" d="M21.60 12.00L21.49 12.62L21.18 13.21L20.76 13.74L20.30 14.22L19.90 14.68L19.63 15.16L19.49 15.69L19.44 16.30L19.42 16.96L19.35 17.64L19.15 18.27L18.79 18.79L18.27 19.15L17.64 19.35L16.96 19.42L16.30 19.44L15.69 19.49L15.16 19.63L14.68 19.90L14.22 20.30L13.74 20.76L13.21 21.18L12.62 21.49L12.00 21.60L11.38 21.49L10.79 21.18L10.26 20.76L9.78 20.30L9.32 19.90L8.84 19.63L8.31 19.49L7.70 19.44L7.04 19.42L6.36 19.35L5.73 19.15L5.21 18.79L4.85 18.27L4.65 17.64L4.58 16.96L4.56 16.30L4.51 15.69L4.37 15.16L4.10 14.68L3.70 14.22L3.24 13.74L2.82 13.21L2.51 12.62L2.40 12.00L2.51 11.38L2.82 10.79L3.24 10.26L3.70 9.78L4.10 9.32L4.37 8.84L4.51 8.31L4.56 7.70L4.58 7.04L4.65 6.36L4.85 5.73L5.21 5.21L5.73 4.85L6.36 4.65L7.04 4.58L7.70 4.56L8.31 4.51L8.84 4.37L9.32 4.10L9.78 3.70L10.26 3.24L10.79 2.82L11.38 2.51L12.00 2.40L12.62 2.51L13.21 2.82L13.74 3.24L14.22 3.70L14.68 4.10L15.16 4.37L15.69 4.51L16.30 4.56L16.96 4.58L17.64 4.65L18.27 4.85L18.79 5.21L19.15 5.73L19.35 6.36L19.42 7.04L19.44 7.70L19.49 8.31L19.63 8.84L19.90 9.32L20.30 9.78L20.76 10.26L21.18 10.79L21.49 11.38Z"/><path d="M8.500 12.200l2.500 2.500 4.600-5" fill="none"/>'],
    ["quiz", T.TABS[3], '<path d="M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18z"/><path class="nvq" d="' + (lang === "en" ? "M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .9-1 1.700M12 16.800v.1" : "M14.500 9.500a2.500 2.500 0 1 0-3.500 2.300c.7.3 1 .9 1 1.700M12 16.800v.1") + '" fill="none"/>']
  ];
  function tabs(base, active) {
    return '<i class="ind"></i>' + TABS.map(function (t, i) {
      return '<a href="' + base + t[0] + '" class="t' + (i === active ? " on" : "") + '">' + svg(23, 1.7, t[2]) + "<span>" + t[1] + "</span></a>";
    }).join("");
  }
  // the static pages' navigation: the same tabs, opening the app; active: the tab's index
  function nav(active) {
    return '<nav class="g" id="nv" data-gl="20,44,7" style="--i:' + active + '" aria-label="' + T.NAV + '">' + tabs(T.HOME + "#/", active) + "</nav>";
  }

  return { word: word, explains: explains, related: related, tabs: tabs, nav: nav, TABS: TABS, near: near, play: play, reciter: reciter, playIds: playIds, ayatOf: ayatOf, places: places, byPlace: byPlace, show: show, step: step, books: books, RECITED: RECITED, videoCard: videoCard, ICON: ICON, CLIPS: CLIPS, VIDEO_ONLY: VIDEO_ONLY };
});
