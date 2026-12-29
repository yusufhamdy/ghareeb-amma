/*
 * english.js - the English version of the site (/en/): the words' meanings and the site's own texts. The Quran text is
 * never translated. ASCII-ONLY: the Arabic originals are \u escapes (test/arabic-guard.test.js).
 *
 *   MEANINGS   slug -> [check, English]. check: the first 8 hex digits of the sha256 of the Arabic meaning this English
 *              was written for. When the Arabic meaning changes, the English page shows the new Arabic one until the
 *              translation is updated, and the publish summary names the word (never a translation of an old meaning).
 *   SURAHS     surah number -> its English name
 *   SOURCE     the source line, [Arabic, English]
 *   APP        [Arabic, English] pieces of public/index.html; appPage() replaces them to make public/en/index.html
 *   STATIC     the texts of the static pages (same keys as A in scripts/publish-build.mjs)
 *   LEGAL      the legal pages; EMAIL stands for the contact address
 *
 * test/english.test.js checks that every word has a translation, every APP piece is still in index.html and no page
 * under /en/ shows Arabic other than the Quran text.
 */
"use strict";

const crypto = require("crypto");

const MEANINGS = {
  "an-nas-4": ["49bdbcce", "The devil who whispers, then draws back and hides when Allah is mentioned."],
  "al-falaq-3": ["a9eb7fe6", "The night when its darkness grows intense and comes over people, with the evils and harmful things in it."],
  "al-falaq-4": ["4610ae99", "The women who practise magic, blowing on the knots they tie for it."],
  "al-ikhlas-2": ["ea665143", "The One to whom all creation turns for its needs."],
  "al-kawthar-3": ["56b2b4c0", "The one who hates and detests."],
  "al-kawthar-3-2": ["9ed24d0b", "Cut off from all good, one whose mention and legacy come to an end."],
  "al-maun-7": ["35799e48", "Simple things that do no harm to lend, such as a pot, a bucket or an axe."],
  "quraysh-2": ["d396fb8c", "Their being used to the two journeys, in winter to Yemen and in summer to Sham (Greater Syria), in safety."],
  "al-fil-4": ["0da421a4", "Stones of hardened clay."],
  "al-fil-5": ["2fdc7830", "Dry crop leaves that animals have eaten and then thrown out."],
  "al-humazah-1": ["e9e6a892", "One who belittles people by his actions and finds fault with them by his words.\nHammaz: one who finds fault with people and attacks them through gestures and actions.\nLammaz: one who finds fault with them through his words."],
  "al-humazah-4": ["8dae1384", "The Fire that crushes and breaks everything thrown into it."],
  "al-qariah-5": ["a0b9463d", "Coloured wool, scattered and flying about."],
  "al-qariah-9": ["3cba5bbf", "One of the names of the Fire, and the abode of those whose good deeds weigh light in the scales."],
  "al-adiyat-1": ["a4219fab", "The horses that run swiftly in the cause of Allah, the sound of their breath heard as they gallop (dabh)."],
  "al-adiyat-2": ["d13047d8", "The horses whose hooves strike sparks as they gallop hard and their hooves scrape against stones."],
  "al-adiyat-3": ["57f9752a", "The horses that charge at the enemy in the morning."],
  "al-adiyat-4": ["a20f5d52", "These horses then raised the dust as they galloped hard on the battlefield."],
  "al-adiyat-5": ["7e50c96d", "These horses then went into the midst of the enemy's ranks."],
  "al-adiyat-6": ["c94aa292", "A person who is ungrateful for blessings."],
  "az-zalzalah-2": ["d472a592", "The dead and the treasures in its belly."],
  "al-bayyinah-1": ["316ea827", "Ceasing and leaving the disbelief they were upon."],
  "al-alaq-15": ["c92853d2", "Pulling forcefully by the front of the head."],
  "al-alaq-18": ["218cdc99", "The angels of punishment, who are the keepers of Hell."],
  "ash-sharh-3": ["2eb08011", "That which wearied you until it almost broke your back."],
  "ad-duha-2": ["f248f508", "The night when it is still and its darkness is intense."],
  "ad-duha-3": ["085791d1", "Detested you."],
  "al-layl-11": ["801fe640", "Falling and perishing in the Fire."],
  "al-layl-14": ["560be80b", "Blazing and glowing fiercely."],
  "ash-shams-6": ["0eab477a", "Spreading out the earth and making it wide."],
  "ash-shams-10": ["214cd8c2", "Hiding the soul and defiling it with sins."],
  "al-balad-2": ["e05c1dd0", "Residing and staying in the city."],
  "al-balad-14": ["28f7204e", "Severe famine."],
  "al-balad-16": ["6e77cb7c", "Extreme poverty that clings to the dust."],
  "al-fajr-5": ["481e0428", "The mind. It is called hijr because it holds a person back from what is unlawful or unfitting."],
  "al-fajr-19": ["bb983e6d", "Inheritance that is devoured out of greed."],
  "al-fajr-19-2": ["35f72861", "Greedily devouring the rights of the weak, women and orphans, without regard for what is lawful or unlawful."],
  "al-ghashiyah-6": ["9e9b918b", "A thorny plant, one of the foulest and most repulsive foods, which neither satisfies hunger nor fattens."],
  "al-ghashiyah-15": ["1847b727", "Cushions and pillows set in rows."],
  "al-ghashiyah-16": ["4f10fc30", "Fine carpets spread out."],
  "al-ala-5": ["8ac754c4", "Dry, broken plants that have turned black."],
  "at-tariq-2": ["2a77c707", "The star that comes by night: the bright, glowing star."],
  "at-tariq-3": ["34e2449a", "The bright star that pierces the darkness."],
  "at-tariq-7": ["9da0500a", "The bones of a woman's chest."],
  "at-tariq-9": ["8d59102c", "The uncovering and testing of secrets and intentions."],
  "al-inshiqaq-11": ["d88fb739", "Calling for one's own destruction."],
  "al-inshiqaq-14": ["e45a003f", "Return to his Lord for the reckoning."],
  "al-inshiqaq-17": ["b0ddf079", "What the night gathers and enfolds."],
  "al-mutaffifin-7": ["2bea6899", "The record and narrow place of the wicked."],
  "al-mutaffifin-14": ["53f5deab", "The rust that has covered their hearts and veiled them because of their many sins."],
  "al-mutaffifin-19": ["aa9fb881", "The high place."],
  "al-mutaffifin-27": ["0952df11", "A spring of Paradise."],
  "at-takwir-2": ["b8762e66", "Fell one after another, their light erased."],
  "at-takwir-4": ["3453cd9f", "Precious pregnant camels, left untended out of sheer terror."],
  "at-takwir-6": ["02cc0870", "Kindled until they became fire."],
  "at-takwir-15": ["086209e6", "The stars whose light disappears by day, which run their course and hide in their constellations."],
  "at-takwir-17": ["a8b35be4", "The coming of the night, or its departure."],
  "at-takwir-24": ["f4c8c962", "Miserly in conveying the revelation."],
  "abasa-28": ["9dd7f1b5", "Green fodder from crops."],
  "abasa-30": ["cc2978d0", "Gardens of huge, densely entwined trees."],
  "abasa-31": ["4769d923", "Grass meant for livestock."],
  "abasa-33": ["5650650f", "The blast of the Resurrection, so terrible that it deafens the ears."],
  "an-naziat-1": ["8616310c", "The angels that tear out the souls of the disbelievers with force and violence."],
  "an-naziat-2": ["307cf9fb", "The angels that take the souls of the believers gently and with ease."],
  "an-naziat-3": ["fd9acc5e", "The angels that glide as they come down from the sky and go up to it."],
  "an-naziat-4": ["89b196bf", "The angels that race to carry out the command of Allah."],
  "an-naziat-5": ["82263a00", "The angels that carry out the command of Allah in what they are entrusted with."],
  "an-naziat-10": ["54cff586", "The first life they had before death."],
  "an-naziat-30": ["af3b47db", "Spread out the earth."],
  "an-naziat-34": ["8c135a3a", "The Great Resurrection and its utmost severity."],
  "an-naba-14": ["c237a048", "Water that pours from the clouds in abundance and with force."],
  "an-naba-25": ["d0e50927", "A cold, foul liquid from the pus of the people of the Fire."],
  "an-naba-34": ["091a4f9e", "A full cup, one after another."]
};

const SURAHS = {
  78: "An-Naba", 79: "An-Naziat", 80: "Abasa", 81: "At-Takwir", 82: "Al-Infitar", 83: "Al-Mutaffifin", 84: "Al-Inshiqaq", 85: "Al-Buruj",
  86: "At-Tariq", 87: "Al-A'la", 88: "Al-Ghashiyah", 89: "Al-Fajr", 90: "Al-Balad", 91: "Ash-Shams", 92: "Al-Layl", 93: "Ad-Duha",
  94: "Ash-Sharh", 95: "At-Tin", 96: "Al-Alaq", 97: "Al-Qadr", 98: "Al-Bayyinah", 99: "Az-Zalzalah", 100: "Al-Adiyat", 101: "Al-Qari'ah",
  102: "At-Takathur", 103: "Al-Asr", 104: "Al-Humazah", 105: "Al-Fil", 106: "Quraysh", 107: "Al-Ma'un", 108: "Al-Kawthar", 109: "Al-Kafirun",
  110: "An-Nasr", 111: "Al-Masad", 112: "Al-Ikhlas", 113: "Al-Falaq", 114: "An-Nas"
};

// "Source: at-Tafsir al-Muyassar and the books of tafsir"
const SOURCE = ["\u0627\u0644\u0645\u0635\u062f\u0631: \u0627\u0644\u062a\u0641\u0633\u064a\u0631 \u0627\u0644\u0645\u064a\u0633\u0631 \u0648\u0643\u062a\u0628 \u0627\u0644\u062a\u0641\u0627\u0633\u064a\u0631", "Source: At-Tafsir Al-Muyassar and the books of tafsir"];

const APP = [
  ["\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646 | Ghareeb Al Quran - \u0645\u0639\u0627\u0646\u064a \u0643\u0644\u0645\u0627\u062a \u062c\u0632\u0621 \u0639\u0645", "Ghareeb Al Quran | Word meanings of Juz Amma"],
  ["\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646 (Ghareeb Al Quran): \u0645\u0639\u0627\u0646\u064a \u0627\u0644\u0643\u0644\u0645\u0627\u062a \u0627\u0644\u063a\u0631\u064a\u0628\u0629 \u0641\u064a \u062c\u0632\u0621 \u0639\u0645 \u0628\u0623\u0633\u0644\u0648\u0628 \u0645\u0628\u0633\u0651\u0637\u060c \u0645\u0639 \u0627\u0644\u0622\u064a\u0629 \u0648\u0627\u0644\u0645\u0639\u0646\u0649 \u0648\u0645\u0635\u062f\u0631\u0647.", "Ghareeb Al Quran: the rare words of Juz Amma explained simply, with the ayah, the meaning and its source."],
  ["L+' | Ghareeb Al Quran - \u0645\u0639\u0627\u0646\u064a \u0643\u0644\u0645\u0627\u062a \u062c\u0632\u0621 \u0639\u0645'", "L+' | Word meanings of Juz Amma'"],
  ["'\u0645\u0639\u0646\u0649 '+dstr(w.word)+' \u0641\u064a \u0633\u0648\u0631\u0629 '+dstr(w.s.name)+' - '+L", "'Meaning of '+dstr(w.word)+' in Surah '+dstr(w.s.name)+' - '+L"],
  ["'\u0645\u0639\u0627\u0646\u064a \u0643\u0644\u0645\u0627\u062a \u0633\u0648\u0631\u0629 '+dstr(s.name)", "'Word meanings of Surah '+dstr(s.name)"],
  ["L='\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646'", "L='Ghareeb Al Quran'"],
  ["'\u0627\u0644\u064a\u0648\u0645 '+(+a)+T", "'Day '+(+a)+T"],
  ["{surahs:'\u0627\u0644\u0633\u0648\u0631',challenge:'\u062a\u062d\u062f\u064a \u063a\u0631\u064a\u0628 \u0639\u0645\u0651',quiz:'\u0627\u062e\u062a\u0628\u0631 \u0646\u0641\u0633\u0643'}", "{surahs:'Surahs',challenge:'Ghareeb Amma Challenge',quiz:'Quiz'}"],
  [">\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646</div><div class=\"lb\">", ">Ghareeb Al Quran</div><div class=\"lb\">"],
  ["<span class=\"vh\">\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646</span>", "<span class=\"vh\">Ghareeb Al Quran</span>"],
  ["aria-label=\"\u0627\u0644\u0633\u0648\u0631\"", "aria-label=\"Surahs\""],
  ["\u0627\u0644\u062a\u0646\u0642\u0644 \u0627\u0644\u0631\u0626\u064a\u0633\u064a", "Main navigation"],
  ["\u00b7 \u0622\u064a\u0629 ${", "\u00b7 Ayah ${"],
  [">\u0622\u064a\u0629 ${", ">Ayah ${"],
  ["label+'\u060c \u0645\u0646 \u0633\u0648\u0631\u0629 '+sur", "label+', from Surah '+sur"],
  ["'\u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u0633\u0627\u0628\u0642\u0629'", "'Previous'"],
  ["'\u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629'", "'Next'"],
  ["'\u0627\u0644\u0633\u0648\u0631\u0629 \u0627\u0644\u0633\u0627\u0628\u0642\u0629'", "'Previous'"],
  ["'\u0627\u0644\u0633\u0648\u0631\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629'", "'Next'"],
  ["aria:label+'\u060c '+o.name", "aria:label+' surah, '+o.name"],
  ["<h1>\u0627\u0644\u0633\u0648\u0631</h1><div class=\"sub\">${S.length} \u0633\u0648\u0631\u0629 \u0641\u064a\u0647\u0627 \u0643\u0644\u0645\u0627\u062a \u062d\u0627\u0644\u064a\u064b\u0627.</div>", "<h1>Surahs</h1><div class=\"sub\">${S.length} surahs have words so far.</div>"],
  ["${wc(s.w.length)} \u0641\u064a \u0647\u0630\u0647 \u0627\u0644\u0633\u0648\u0631\u0629.", "${wc(s.w.length)} in this surah."],
  ["\u0643\u0644 \u0627\u0644\u0633\u0648\u0631", "All surahs"],
  ["}\u0645\u0634\u0627\u0631\u0643\u0629<", "}Share<"],
  ["\u0627\u0633\u062d\u0628 \u0643\u0644\u0645\u0629 \u0623\u062e\u0631\u0649", "Draw another word"],
  ["\u062d\u0641\u0638 \u0643\u0635\u0648\u0631\u0629", "Save image"],
  ["\u0642\u064a\u062f \u0627\u0644\u0625\u0639\u062f\u0627\u062f.", "Coming soon."],
  ["${p==='quiz'?'\u0627\u062e\u062a\u0628\u0631 \u0646\u0641\u0633\u0643':'\u062a\u062d\u062f\u064a \u063a\u0631\u064a\u0628 \u0639\u0645\u0651'}", "${p==='quiz'?'Quiz':'Ghareeb Amma Challenge'}"],
  ["\u0645\u0639\u0627\u0646\u064a \u0643\u0644\u0645\u0627\u062a \u0627\u0644\u0642\u0631\u0622\u0646 \u0627\u0644\u0643\u0631\u064a\u0645", "Meanings of the words <br>of the Holy Quran"],
  ["${W.length} \u0643\u0644\u0645\u0629 \u0645\u0646 \u062c\u0632\u0621 \u0639\u0645\u0651\u060c \u0628\u0622\u064a\u0627\u062a\u0647\u0627 \u0648\u0645\u0635\u0627\u062f\u0631\u0647\u0627.", "${W.length} words from Juz Amma, with their ayat and sources."],
  ["\u0627\u0628\u062d\u062b \u0639\u0646 \u0643\u0644\u0645\u0629 \u0623\u0648 \u0633\u0648\u0631\u0629...", "Search for a word or surah..."],
  ["\u0645\u0633\u062d \u0627\u0644\u0628\u062d\u062b", "Clear the search"],
  ["\u0627\u0643\u062a\u0628 \u0643\u0644\u0645\u0629 \u0623\u0648 \u0645\u0639\u0646\u0627\u0647\u0627 \u0623\u0648 \u0627\u0633\u0645 \u0633\u0648\u0631\u0629\u060c \u0628\u0627\u0644\u062a\u0634\u0643\u064a\u0644 \u0623\u0648 \u0628\u062f\u0648\u0646\u0647.", "Type an Arabic word, with or without diacritics, its meaning in English, or a surah name."],
  ["<b>\u0633\u0648\u0631\u0629 ${esc(s.name)}</b><span", "<b>Surah ${esc(s.name)}</b><span"],
  ["aria-label=\"\u0628\u062d\u062b\"", "aria-label=\"Search\""],
  ["\u0643\u0644\u0645\u0629 \u0645\u0646 \u062c\u0632\u0621 \u0639\u0645\u0651", "From Juz Amma"],
  ["${SHUF}\u0643\u0644\u0645\u0629 \u0623\u062e\u0631\u0649", "${SHUF}Another"],
  ["\u0627\u0644\u0635\u0641\u062d\u0629 \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f\u0629. <a href=\"#/\" style=\"color:var(--ac)\">\u0627\u0644\u0639\u0648\u062f\u0629 \u0625\u0644\u0649 \u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629</a>", "Page not found. <a href=\"#/\" style=\"color:var(--ac)\">Back to the home page</a>"],
  ["h.includes('\u0627\u0644\u0635\u0641\u062d\u0629 \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f\u0629.')", "h.includes('Page not found.')"],
  ["'\u062a\u0634\u063a\u064a\u0644 \u062a\u0628\u062f\u064a\u0644 \u0627\u0644\u0628\u0637\u0627\u0642\u0627\u062a':'\u0625\u064a\u0642\u0627\u0641 \u062a\u0628\u062f\u064a\u0644 \u0627\u0644\u0628\u0637\u0627\u0642\u0627\u062a'", "'Play the cards':'Pause the cards'"],
  ["\u0627\u0639\u0631\u0641 \u0627\u0644\u0645\u0639\u0646\u0649", "See the meaning"],
  ["href=\"#/challenge\">\u062a\u062d\u062f\u064a \u063a\u0631\u064a\u0628 \u0639\u0645\u0651<svg", "href=\"#/challenge\">Ghareeb Amma Challenge<svg"],
  ["`\u0623\u0643\u0645\u0644\u062a ${dn.length} \u0645\u0646 ${CH.length}`", "`${dn.length} of ${CH.length} done`"],
  ["'\u062a\u0627\u0628\u0639 \u0627\u0644\u064a\u0648\u0645 '+nd:'\u0627\u0628\u062f\u0623 \u0627\u0644\u062a\u062d\u062f\u064a'", "'Continue day '+nd:'Start the challenge'"],
  ["\u0644\u0627 \u062a\u0648\u062c\u062f \u0646\u062a\u064a\u062c\u0629 \u0644\u0640 \u00ab'+esc(q)+'\u00bb. \u062c\u0631\u0651\u0628 \u0643\u0644\u0645\u0629 \u0623\u062e\u0631\u0649. <a href=\"#/surahs\" style=\"color:var(--ac)\">\u062a\u0635\u0641\u0651\u062d \u0628\u0627\u0644\u0633\u0648\u0631\u0629</a>", "No results for \"'+esc(q)+'\". Try another word. <a href=\"#/surahs\" style=\"color:var(--ac)\">Browse by surah</a>"],
  ["n===1?'\u0643\u0644\u0645\u0629 \u0648\u0627\u062d\u062f\u0629':n===2?'\u0643\u0644\u0645\u062a\u0627\u0646':(n<=10?n+' \u0643\u0644\u0645\u0627\u062a':n+' \u0643\u0644\u0645\u0629')", "n===1?'1 word':n+' words'"],
  ["NW=['\u0643\u0644\u0645\u0629 \u0648\u0627\u062d\u062f\u0629','\u0643\u0644\u0645\u062a\u064a\u0646','\u0643\u0644\u0645\u0627\u062a','\u0643\u0644\u0645\u0629'],ND=['\u064a\u0648\u0645 \u0648\u0627\u062d\u062f','\u064a\u0648\u0645\u0627\u0646','\u0623\u064a\u0627\u0645','\u064a\u0648\u0645\u064b\u0627'],NDC=['\u064a\u0648\u0645 \u0648\u0627\u062d\u062f \u0645\u0643\u062a\u0645\u0644','\u064a\u0648\u0645\u064a\u0646 \u0645\u0643\u062a\u0645\u0644\u064a\u0646','\u0623\u064a\u0627\u0645 \u0645\u0643\u062a\u0645\u0644\u0629','\u064a\u0648\u0645\u064b\u0627 \u0645\u0643\u062a\u0645\u0644\u064b\u0627']", "NW=['1 word','2 words','words','words'],ND=['1 day','2 days','days','days'],NDC=['1 day done','2 days done','days done','days done']"],
  ["aria-label=\"\u0627\u0633\u062d\u0628 \u0643\u0644\u0645\u0629\"><div class=\"rout\">\u0627\u0633\u062d\u0628 \u0643\u0644\u0645\u0629</div><div class=\"rous\">\u062c\u0627\u0631\u064a \u0627\u062e\u062a\u064a\u0627\u0631 \u0643\u0644\u0645\u0629 \u0644\u0643\u2026</div>", "aria-label=\"Draw a word\"><div class=\"rout\">Draw a word</div><div class=\"rous\">Choosing a word for you\u2026</div>"],
  ["\u062a\u062e\u0637\u064e\u0651 ${SKIPICO}", "Skip ${SKIPICO}"],
  ["\u0627\u0644\u0635\u0648\u062a \u0645\u0641\u0639\u0651\u0644 \u00b7 \u064a\u0645\u0643\u0646 \u0625\u064a\u0642\u0627\u0641\u0647 \u0645\u0646 \u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a", "Sound is on \u00b7 turn it off in Settings"],
  ["/fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2", "/fonts/ibm-plex-sans-arabic-latin-400-normal.woff2"],
  ["/fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2", "/fonts/ibm-plex-sans-arabic-latin-600-normal.woff2"],
  ["v<34?'\u062e\u0641\u064a\u0641':v<67?'\u0645\u062a\u0648\u0633\u0637':'\u0642\u0648\u064a'", "v<34?'Light':v<67?'Medium':'Strong'"],
  ["[['auto','\u062a\u0644\u0642\u0627\u0626\u064a'],['light','\u0646\u0647\u0627\u0631'],['dark','\u0644\u064a\u0644']]", "[['auto','Auto'],['light','Day'],['dark','Night']]"],
  ["<b>\u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a</b>", "<b>Settings</b>"],
  ["aria-label=\"\u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a\"", "aria-label=\"Settings\""],
  ["openSh('\u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a'", "openSh('Settings'"],
  [">\u062a\u0645</button>", ">Done</button>"],
  [">\u0627\u0644\u0642\u0627\u0631\u0626</div>", ">Reciter</div>"],
  [">\u0627\u0644\u0645\u0638\u0647\u0631</div>", ">Appearance</div>"],
  [">\u0634\u062f\u0629 \u0627\u0644\u0632\u062c\u0627\u062c</span>", ">Glass</span>"],
  ["aria-label=\"\u0634\u062f\u0629 \u0627\u0644\u0632\u062c\u0627\u062c\"", "aria-label=\"Glass\""],
  [">\u0627\u0644\u0644\u0648\u0646</div>", ">Colour</div>"],
  ["'\u0627\u0644\u0635\u0648\u062a')", "'Sound')"],
  ["'\u0625\u064a\u0642\u0627\u0641 \u0627\u0644\u062d\u0631\u0643\u0629')", "'Reduce motion')"],
  ["\u0627\u0633\u062a\u0639\u0627\u062f\u0629 \u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a \u0627\u0644\u0627\u0641\u062a\u0631\u0627\u0636\u064a\u0629", "Restore default settings"],
  ["\u062a\u0645\u062a \u0627\u0633\u062a\u0639\u0627\u062f\u0629 \u0627\u0644\u0625\u0639\u062f\u0627\u062f\u0627\u062a \u0627\u0644\u0627\u0641\u062a\u0631\u0627\u0636\u064a\u0629", "Default settings restored"],
  [">\u062a\u0631\u0627\u062c\u0639</button>", ">Undo</button>"],
  ["\u062a\u0645 \u0646\u0633\u062e \u0627\u0644\u0631\u0627\u0628\u0637", "Link copied"],
  ["k===1?'\u0643\u0644 \u0644\u064a\u0644\u0629':k===2?'\u0643\u0644 \u0644\u064a\u0644\u062a\u064a\u0646':'\u0643\u0644 '+k+' \u0644\u064a\u0627\u0644\u064d'", "k===1?'every night':k===2?'every two nights':'every '+k+' nights'"],
  ["\u2713 \u0644\u0642\u062f \u0623\u062a\u0645\u0645\u062a \u0627\u0644\u062a\u062d\u062f\u064a", "\u2713 You have completed the challenge"],
  ["\u0634\u0643\u0631\u064b\u0627 \u0644\u0645\u062a\u0627\u0628\u0639\u062a\u0643 \u0648\u0627\u0633\u062a\u0645\u0631\u0627\u0631\u0643\u060c \u0648\u0627\u0646\u062a\u0638\u0631\u0648\u0627 \u0627\u0644\u062a\u062d\u062f\u064a \u0627\u0644\u062c\u062f\u064a\u062f \u0642\u0631\u064a\u0628\u064b\u0627 \u0628\u0625\u0630\u0646 \u0627\u0644\u0644\u0647.", "Thank you for following and keeping going. A new challenge is coming soon, God willing."],
  ["'\u0627\u0644\u064a\u0648\u0645 '+n+' \u0644\u0645 \u064a\u064f\u0641\u062a\u062d \u0628\u0639\u062f'", "'Day '+n+' is not open yet'"],
  ["'ar-EG-u-nu-latn'", "'en-GB'"],
  ["'ar-EG'", "'en-GB'"],
  ["'\u064a\u0641\u062a\u062d \u0627\u0644\u064a\u0648\u0645 '+n+' \u064a\u0648\u0645 '+P.weekday+' '+P.day+' '+P.month+' \u0627\u0644\u0633\u0627\u0639\u0629 10 \u0645\u0633\u0627\u0621\u064b'", "'Day '+n+' opens on '+P.weekday+' '+P.day+' '+P.month+' at 10\u00a0pm Cairo time'"],
  ["[' ok','\u0645\u0643\u062a\u0645\u0644'],[' cur','\u0627\u0644\u062a\u0627\u0644\u064a'],['','\u0645\u062a\u0627\u062d'],[' lk','\u0645\u0642\u0641\u0648\u0644']", "[' ok','completed'],[' cur','next'],['','open'],[' lk','locked']"],
  ["aria-label=\"\u0627\u0644\u064a\u0648\u0645 ${n} \u0645\u0642\u0641\u0648\u0644\"", "aria-label=\"Day ${n}, locked\""],
  ["aria-label=\"\u0627\u0644\u064a\u0648\u0645 ${n}${st===3?'':'\u060c '+DAYST[st][1]}\"", "aria-label=\"Day ${n}${st===3?'':', '+DAYST[st][1]}\""],
  ["nc(N,ND)+' \u0644\u0641\u0647\u0645 \u0643\u0644\u0645\u0627\u062a \u062c\u0632\u0621 \u0639\u0645'", "nc(N,ND)+' to understand the words of Juz Amma'"],
  ["`${nc(N,ND)}\u060c \u064a\u064f\u0641\u062a\u062d \u064a\u0648\u0645 \u062c\u062f\u064a\u062f ${everyTxt()} \u0627\u0644\u0633\u0627\u0639\u0629 10 \u0645\u0633\u0627\u0621\u064b\u060c \u0645\u0639 \u0645\u0642\u0637\u0639 \u0645\u0635\u0648\u0651\u0631.`", "`${nc(N,ND)}. A new day opens ${everyTxt()} at 10\u00a0pm Cairo time, with a video.`"],
  ["<h1>\u062a\u062d\u062f\u064a \u063a\u0631\u064a\u0628 \u0639\u0645\u0651</h1>", "<h1>Ghareeb Amma Challenge</h1>"],
  ["${dn.length} \u0645\u0646 ${nc(N,NDC)}", "${dn.length} of ${nc(N,NDC)}"],
  ["'\u0627\u0644\u064a\u0648\u0645 \u0627\u0644\u062d\u0627\u0644\u064a: '+r", "'Current day: '+r"],
  ["\u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u062a\u062d\u062f\u064a", "Restart the challenge"],
  ["\u0647\u0644 \u062a\u0631\u064a\u062f \u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u062a\u062d\u062f\u064a\u061f \u0633\u064a\u064f\u062d\u0630\u0641 \u062a\u0642\u062f\u0651\u0645\u0643.", "Restart the challenge? Your progress will be deleted."],
  ["'\u0625\u0646\u0633\u062a\u062c\u0631\u0627\u0645'", "'Instagram'"],
  ["'\u062a\u064a\u0643 \u062a\u0648\u0643'", "'TikTok'"],
  ["'\u064a\u0648\u062a\u064a\u0648\u0628'", "'YouTube'"],
  ["\u0634\u0627\u0647\u062f \u0634\u0631\u062d \u0627\u0644\u064a\u0648\u0645", "Watch this day's video"],
  ["\u0627\u0642\u0631\u0623 \u0645\u0639\u0627\u0646\u064a \u0643\u0644 \u0627\u0644\u0643\u0644\u0645\u0627\u062a \u0623\u0648\u0644\u064b\u0627", "Read all the meanings first"],
  ["'\u062a\u0645 \u0625\u0646\u062c\u0627\u0632 \u0627\u0644\u064a\u0648\u0645'", "'Mark the day as done'"],
  ["'\u0625\u0644\u063a\u0627\u0621 \u0627\u0644\u0625\u0646\u062c\u0627\u0632'", "'Undo'"],
  ["'\u0627\u0644\u064a\u0648\u0645 \u0627\u0644\u0633\u0627\u0628\u0642':'\u0627\u0644\u064a\u0648\u0645 \u0627\u0644\u062a\u0627\u0644\u064a'", "'Previous':'Next'"],
  ["'\u064a\u0641\u062a\u062d '+new", "'Opens '+new"],
  ["+' 10 \u0645\u0633\u0627\u0621\u064b':'\u0644\u0645 \u064a\u064f\u0641\u062a\u062d \u0628\u0639\u062f'", "+', 10 pm':'Not open yet'"],
  ["K+' \u0645\u0646 '+nc(M,NW)", "K+' of '+nc(M,NW)"],
  ["<h1>\u0627\u0644\u064a\u0648\u0645 ${c.d}</h1>", "<h1>Day ${c.d}</h1>"],
  ["\u0627\u0644\u0639\u0648\u062f\u0629 \u0625\u0644\u0649 \u0627\u0644\u062a\u062d\u062f\u064a", "Back to the challenge"],
  ["<h1>\u0627\u0644\u064a\u0648\u0645 ${c.d} <span class=\"m\">\u0645\u0646 ${CH.length}</span></h1>", "<h1>Day ${c.d} <span class=\"m\">of ${CH.length}</span></h1>"],
  ["${K} \u0645\u0646 ${nc(M,NW)}", "${K} of ${nc(M,NW)}"],
  ["\u062a\u0639\u0630\u0651\u0631 \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0627\u062e\u062a\u0628\u0627\u0631", "The quiz could not load"],
  ["\u062a\u0623\u0643\u062f \u0645\u0646 \u0627\u062a\u0635\u0627\u0644\u0643 \u0628\u0627\u0644\u0625\u0646\u062a\u0631\u0646\u062a \u062b\u0645 \u0623\u0639\u062f \u0627\u0644\u0645\u062d\u0627\u0648\u0644\u0629.", "Check your internet connection, then try again."],
  ["\u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u0645\u062d\u0627\u0648\u0644\u0629", "Try again"],
  ["href=\"#/\">\u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629</a>", "href=\"#/\">Home</a>"],
  ["<h1>\u0646\u062a\u064a\u062c\u062a\u0643</h1>", "<h1>Your score</h1>"],
  ["${Q.s} \u0645\u0646 ${n}", "${Q.s} of ${n}"],
  ["\u0627\u062e\u062a\u0628\u0627\u0631 \u062c\u062f\u064a\u062f", "New quiz"],
  ["<h1>\u0627\u062e\u062a\u0628\u0631 \u0646\u0641\u0633\u0643</h1>", "<h1>Quiz</h1>"],
  ["${Q.i+1} \u0645\u0646 ${n}", "${Q.i+1} of ${n}"],
  ["\u0645\u0627 \u0645\u0639\u0646\u0649 \u0627\u0644\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0638\u0644\u0644\u0629\u061f", "What does the highlighted word mean?"],
  ["'\u0627\u0644\u062a\u0627\u0644\u064a'+BI.fw:'\u0627\u0644\u0646\u062a\u064a\u062c\u0629'", "'Next'+BI.fw:'Result'"],
  ["\u0627\u0641\u062a\u062d \u0627\u0644\u0643\u0644\u0645\u0629", "Open the word"],
  ["<div class=\"lg3 sn\">\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646</div>", "<div class=\"lg3 sn\">Ghareeb Al Quran</div>"],
  [">\u0625\u0644\u063a\u0627\u0621</button>", ">Cancel</button>"],
  ["\u0627\u062e\u062a\u0631 \u0627\u0644\u0645\u0642\u0627\u0633 \u062b\u0645 \u0627\u062d\u0641\u0638 \u0627\u0644\u0635\u0648\u0631\u0629 \u0639\u0644\u0649 \u062c\u0647\u0627\u0632\u0643", "Choose a size, then save the image to your device"],
  ["'\u0639\u0627\u062f\u064a\u0629 \u00b7 <bdi", "'Post \u00b7 <bdi"],
  ["'\u0633\u062a\u0648\u0631\u064a \u00b7 <bdi", "'Story \u00b7 <bdi"],
  ["\u062d\u0641\u0638 \u0639\u0644\u0649 \u062c\u0647\u0627\u0632\u064a", "Save to my device"],
  ["w.s.name+' \u00b7 \u0622\u064a\u0629 '+w.ay.label", "w.s.name+' \u00b7 Ayah '+w.ay.label"],
  ["met(AB(LG),'\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646')", "met(AB(LG),'Ghareeb Al Quran')"],
  ["T('\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646',LTR", "T('Ghareeb Al Quran',LTR"],
  ["AB=s=>'700 '+s+'px \"Amiri\"'", "AB=s=>'600 '+s*.68+'px \"IBM Plex Sans Arabic\"'"],
  ["TM('\u0627\u0644\u0645\u0639\u0646\u0649',", "TM('Meaning',"],
  [">\u0639\u0646 \u0627\u0644\u0645\u0648\u0642\u0639</a>", ">About</a>"],
  [">\u0627\u0644\u062e\u0635\u0648\u0635\u064a\u0629</a>", ">Privacy</a>"],
  [">\u0627\u0644\u0634\u0631\u0648\u0637</a>", ">Terms</a>"],
  [">\u0627\u0644\u062d\u0642\u0648\u0642 \u0648\u0627\u0644\u0645\u0635\u0627\u062f\u0631</a>", ">Rights and sources</a>"],
  ["\u062a\u062b\u0628\u064a\u062a \u0643\u062a\u0637\u0628\u064a\u0642", "Install as an app"],
  ["${new Date().getFullYear()} \u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646", "${new Date().getFullYear()} Ghareeb Al Quran"],
  ["\u0644\u0645\u0634\u0627\u0647\u062f\u0629 \u0634\u0631\u0648\u062d \u0627\u0644\u0643\u0644\u0645\u0627\u062a \u0641\u064a \u0645\u0642\u0627\u0637\u0639 \u0642\u0635\u064a\u0631\u0629\u060c \u062a\u0627\u0628\u0639\u0646\u0627", "Follow us for short videos explaining the words"],
  ["<h1>\u0627\u0644\u0635\u0641\u062d\u0629 \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f\u0629</h1><div class=\"sub\">\u0631\u0628\u0645\u0627 \u062a\u063a\u064a\u0651\u0631 \u0627\u0644\u0631\u0627\u0628\u0637 \u0623\u0648 \u0644\u0645 \u062a\u0639\u062f \u0627\u0644\u0635\u0641\u062d\u0629 \u0645\u062a\u0627\u062d\u0629.</div>", "<h1>Page not found</h1><div class=\"sub\">The link may have changed, or the page is no longer available.</div>"],
  ["}\u0627\u0633\u062d\u0628 \u0643\u0644\u0645\u0629<", "}Draw a word<"],
  ["\u062a\u0639\u0630\u0651\u0631 \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0628\u064a\u0627\u0646\u0627\u062a", "The data could not load"],
  ["['\u0642\u0627\u0639\u062f\u0629 \u0627\u0644\u0628\u064a\u0627\u0646\u0627\u062a','\u0627\u0644\u0646\u0633\u062e\u0629 \u0627\u0644\u0627\u062d\u062a\u064a\u0627\u0637\u064a\u0629']", "['Database','Backup copy']"],
  ["\u2715 \u062a\u0639\u0630\u0651\u0631 \u0627\u0644\u0648\u0635\u0648\u0644", "\u2715 Unreachable"],
  ["'\u0628\u0644\u0627\u063a \u0639\u0646 \u062e\u0637\u0623: '", "'Error report: '"],
  ["\u0623\u0628\u0644\u063a \u0639\u0646 \u062e\u0637\u0623 \u0641\u064a \u0647\u0630\u0647 \u0627\u0644\u0643\u0644\u0645\u0629", "Report an error in this word"],
  ["\u0634\u0627\u0647\u062f \u0634\u0631\u062d \u0627\u0644\u0643\u0644\u0645\u0629 \u0641\u064a \u0645\u0642\u0637\u0639 \u0642\u0635\u064a\u0631", "Watch a short video about this word"]
];

const STATIC = {
  LOGO: "Ghareeb Al Quran",
  AYAH: "Ayah ",
  COMMA: ", ",
  APP: "Browse",
  PREV_WORD: "Previous",
  NEXT_WORD: "Next",
  PREV_SURAH: "Previous",
  NEXT_SURAH: "Next",
  FROM_SURAH: ", from Surah ",
  ALL_SURAS: "All surahs",
  ONE_WORD: "1 word",
  TWO_WORDS: "2 words",
  WORDS_PLURAL: " words",
  WORD_SINGULAR: " words",
  IN_THIS_SURAH: " in this surah.",
  F_ABOUT: "About",
  F_PRIVACY: "Privacy",
  F_TERMS: "Terms",
  F_RIGHTS: "Rights and sources",
  F_INSTALL: "Install as an app",
  T_PRE: "Meaning of ",
  T_IN: " in Surah ",
  SURAH_T_PRE: "Word meanings of Surah ",
  DAY: "Day ",
  OF_CHALLENGE: " of the Ghareeb Amma challenge",
  EXPLAIN: "The meaning of "
};

const LEGAL = {
  about: {
    title: "About",
    paras: [
      "Ghareeb Al Quran explains the rare words of the Holy Quran in simple language, and shows the ayah, its number and the source of the meaning.",
      "The site starts with Juz Amma and will grow step by step to cover the rest of the Holy Quran, God willing.",
      "To contact us or report an error: EMAIL"
    ]
  },
  privacy: {
    title: "Privacy policy",
    paras: [
      "The site does not ask visitors to register, and does not collect their names or personal data.",
      "Your appearance settings and your progress in the challenge are saved on your device only and are not sent to any server. The site does not use cookies.",
      "The site uses Cloudflare Web Analytics only to count visits, without cookies and without collecting any personal data. The site shows no ads.",
      "The site uses Sentry only to detect technical faults. If an error happens while you browse, a technical report with the page address, the browser type and the operating system is sent to the service's servers in the European Union, without storing the network address. It is used only to fix faults.",
      "The hosting and database servers (Google's Firebase) keep the usual technical logs, such as the network address and the browser type, for operation and security.",
      "Links to videos and accounts take you to other sites such as Instagram, TikTok, YouTube and X, which have their own privacy policies.",
      "Some word pages show YouTube videos. A video loads only when you press play, and YouTube's privacy policy then applies.",
      "Signing in with a Google account is only for the site's admins.",
      "For any question about privacy: EMAIL"
    ]
  },
  terms: {
    title: "Terms of use",
    paras: [
      "By using the site you agree to these terms.",
      "The content is provided for learning and to make the words of the Quran easier to understand. It does not replace the books of tafsir and the people of knowledge.",
      "We work hard to review the content. If you find an error, we would be glad to hear from you.",
      "You may share the content if you name the source and link to the site. You may not republish for commercial use what the site has prepared without written permission. This limit does not cover the text of the Holy Quran or what is quoted from the books of tafsir: each has its own owners' rights and terms.",
      "We may update these terms from time to time. Continuing to use the site means you agree to the updated version."
    ]
  },
  rights: {
    title: "Rights and sources",
    paras: [
      "All rights to the design of the site and the arrangement of its content are reserved to Ghareeb Al Quran.",
      "The text of the Holy Quran, in the narration of Hafs from Asim and in the Uthmani script, comes from the digital text of the King Fahd Complex for the Printing of the Holy Quran. It is shown in the Complex's page fonts of the Madinah Mushaf (QCF V2), so every word looks as it is printed in the Mushaf. If a page font cannot load, the text is shown in the Complex's Madinah Mushaf font for desktop publishing. The explained word is shown alone, without the letter joined to it, and appears in full in the ayah below it. The fonts and the text belong to the Complex and are used as they are, without any change.",
      "The recitations come from EveryAyah.com and mp3quran.net and from the reciters' published recordings. The reciter's name is shown with every recitation. The rights belong to their owners, and any recitation is removed at once if its owner asks.",
      "The meanings of the words are taken from At-Tafsir Al-Muyassar and the books of tafsir, and the source is given with every word. The English meanings are the site's own translation of the Arabic ones.",
      "The fonts of the site's interface, Amiri, Amiri Quran, IBM Plex Sans Arabic and IBM Plex Mono, are licensed under the SIL Open Font License.",
      "If you see content attributed to you that needs to be corrected or removed, write to us: EMAIL"
    ]
  }
};

const PALETTES = { neo: "Turquoise", gold: "Gold", def: "Emerald", lav: "Violet", sun: "Sunset" };
const SITE = "https://ghareebalquran.com";

// Ties a translation to the exact Arabic meaning it was made from.
const keyOf = (arabic) => crypto.createHash("sha256").update(String(arabic), "utf8").digest("hex").slice(0, 8);

// The English of a word's Arabic meaning, or null when there is none for exactly this meaning.
function meaningOf(slug, arabic) {
  const t = Object.prototype.hasOwnProperty.call(MEANINGS, slug) ? MEANINGS[slug] : null;
  return t && t[0] === keyOf(arabic) ? t[1] : null;
}

const sourceOf = (arabic) => (arabic === SOURCE[0] ? SOURCE[1] : arabic);

// public/en/index.html from public/index.html (html: with its surah links already in English)
function appPage(html) {
  const legal = "const LEG=" + JSON.stringify(Object.fromEntries(Object.entries(LEGAL).map(([k, e]) => [k, [e.title, e.paras]]))).replace(/EMAIL/g, '<a href=\\"mailto:"+MAIL+"\\">"+MAIL+"</a>') + ";";
  const swap = (from, to) => { html = html.split(from).join(to); };
  html = html.replace(/^const LEG=.*$/m, () => legal);
  // the longest first: a piece can be part of a longer one
  for (const [ar, en] of [...APP].sort((a, b) => b[0].length - a[0].length)) swap(ar, en);
  swap('<html lang="ar" dir="rtl"', '<html lang="en" dir="ltr"');
  swap('content="ar_AR"', 'content="en_US"');
  swap('<link rel="canonical" href="' + SITE + '/">', '<link rel="canonical" href="' + SITE + '/en/">');
  swap('href="/manifest.json?v=2"', 'href="/en/manifest.json"');
  swap("const EN=null,", "const EN=" + JSON.stringify({ surahs: SURAHS }) + ",");
  swap("[GQT.PAL[k].n,", "[(" + JSON.stringify(PALETTES) + ")[k],");
  // the structured data: this page's own address, language and name
  return html.replace(/<script type="application\/ld\+json">(\{.*?\})<\/script>/g, (tag, json) => {
    const d = JSON.parse(json);
    if (d["@type"] === "WebSite") Object.assign(d, { "@id": SITE + "/en/#website", url: SITE + "/en/", inLanguage: "en" });
    d.name = "Ghareeb Al Quran";
    return '<script type="application/ld+json">' + JSON.stringify(d).replace(/[<\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + "</script>";
  });
}

// public/en/manifest.json: the English site as an installed app
function manifest(text) {
  return JSON.stringify({ id: "/en/", ...JSON.parse(text), name: "Ghareeb Al Quran", short_name: "Ghareeb Quran", description: "Understand the rare words of the Quran.", lang: "en", dir: "ltr", start_url: "/en/", scope: "/" }, null, 2) + "\n";
}

module.exports = { MEANINGS, SURAHS, SOURCE, APP, STATIC, LEGAL, keyOf, meaningOf, sourceOf, appPage, manifest };
