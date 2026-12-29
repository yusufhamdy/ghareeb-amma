/*
 * player.js - the recitation of the ayat and the choice of reciter, on the app and the static word pages.
 *   [data-play="087005"]   a button that plays an ayah ("081015,081016": one after the other); again: pause
 *   [data-reciter]         a chip with the chosen reciter's name; opens the picker
 * One sound at a time: starting an ayah stops the one before it, sends "gq-audio" on document (the deck pauses) and
 * GQPlayer.playing() keeps the interface sounds quiet. On phones and tablets a small player shows above the tabs. The
 * choice is saved on the device (gq-rec). Files: /audio/<reciter>/<surah><ayah>.mp3, on this site only.
 * RECITERS lists only reciters whose every needed ayah has been checked (handbook, the reciters rule). ASCII-ONLY.
 */
(function () {
  "use strict";
  var EN = document.documentElement.lang === "en";
  // id, full name, short name for the small chip
  var RECITERS = EN ? [
    ["minshawi", "Siddiq Al-Minshawi", "Al-Minshawi"],
    ["husary", "Mahmoud Khalil Al-Husary", "Al-Husary"],
    ["abdulbasit", "Abdul Basit Abdus Samad", "Abdul Basit"],
    ["banna", "Mahmoud Ali Al-Banna", "Al-Banna"],
    ["mustafa-ismail", "Mustafa Ismail", "Mustafa Ismail"],
    ["tablawi", "Muhammad Al-Tablawi", "Al-Tablawi"],
    ["jibreel", "Muhammad Jibreel", "Muhammad Jibreel"],
    ["dosari", "Yasser Al-Dosari", "Al-Dosari"],
    ["qatami", "Nasser Al-Qatami", "Al-Qatami"],
    ["muaiqly", "Maher Al-Muaiqly", "Al-Muaiqly"],
    ["ghamdi", "Saad Al-Ghamdi", "Al-Ghamdi"],
    ["shuraim", "Saud Al-Shuraim", "Al-Shuraim"],
    ["ayyub", "Muhammad Ayyub", "Muhammad Ayyub"],
    ["hudhaify", "Ali Al-Hudhaify", "Al-Hudhaify"],
    ["shatri", "Abu Bakr Al-Shatri", "Al-Shatri"],
    ["rifai", "Hani Al-Rifai", "Al-Rifai"],
    ["jaber", "Ali Jaber", "Ali Jaber"],
    ["abbad", "Fares Abbad", "Fares Abbad"],
    ["turki", "Badr Al-Turki", "Al-Turki"],
    ["hameed", "Ahmad bin Talib bin Humaid", "Bin Humaid"]
  ] : [
    ["minshawi", "\u0645\u062d\u0645\u062f \u0635\u062f\u064a\u0642 \u0627\u0644\u0645\u0646\u0634\u0627\u0648\u064a", "\u0627\u0644\u0645\u0646\u0634\u0627\u0648\u064a"],
    ["husary", "\u0645\u062d\u0645\u0648\u062f \u062e\u0644\u064a\u0644 \u0627\u0644\u062d\u0635\u0631\u064a", "\u0627\u0644\u062d\u0635\u0631\u064a"],
    ["abdulbasit", "\u0639\u0628\u062f \u0627\u0644\u0628\u0627\u0633\u0637 \u0639\u0628\u062f \u0627\u0644\u0635\u0645\u062f", "\u0639\u0628\u062f \u0627\u0644\u0628\u0627\u0633\u0637"],
    ["banna", "\u0645\u062d\u0645\u0648\u062f \u0639\u0644\u064a \u0627\u0644\u0628\u0646\u0627", "\u0627\u0644\u0628\u0646\u0627"],
    ["mustafa-ismail", "\u0645\u0635\u0637\u0641\u0649 \u0625\u0633\u0645\u0627\u0639\u064a\u0644", "\u0645\u0635\u0637\u0641\u0649 \u0625\u0633\u0645\u0627\u0639\u064a\u0644"],
    ["tablawi", "\u0645\u062d\u0645\u062f \u0645\u062d\u0645\u0648\u062f \u0627\u0644\u0637\u0628\u0644\u0627\u0648\u064a", "\u0627\u0644\u0637\u0628\u0644\u0627\u0648\u064a"],
    ["jibreel", "\u0645\u062d\u0645\u062f \u062c\u0628\u0631\u064a\u0644", "\u0645\u062d\u0645\u062f \u062c\u0628\u0631\u064a\u0644"],
    ["dosari", "\u064a\u0627\u0633\u0631 \u0627\u0644\u062f\u0648\u0633\u0631\u064a", "\u0627\u0644\u062f\u0648\u0633\u0631\u064a"],
    ["qatami", "\u0646\u0627\u0635\u0631 \u0627\u0644\u0642\u0637\u0627\u0645\u064a", "\u0627\u0644\u0642\u0637\u0627\u0645\u064a"],
    ["muaiqly", "\u0645\u0627\u0647\u0631 \u0627\u0644\u0645\u0639\u064a\u0642\u0644\u064a", "\u0627\u0644\u0645\u0639\u064a\u0642\u0644\u064a"],
    ["ghamdi", "\u0633\u0639\u062f \u0627\u0644\u063a\u0627\u0645\u062f\u064a", "\u0627\u0644\u063a\u0627\u0645\u062f\u064a"],
    ["shuraim", "\u0633\u0639\u0648\u062f \u0627\u0644\u0634\u0631\u064a\u0645", "\u0627\u0644\u0634\u0631\u064a\u0645"],
    ["ayyub", "\u0645\u062d\u0645\u062f \u0623\u064a\u0648\u0628", "\u0645\u062d\u0645\u062f \u0623\u064a\u0648\u0628"],
    ["hudhaify", "\u0639\u0644\u064a \u0627\u0644\u062d\u0630\u064a\u0641\u064a", "\u0627\u0644\u062d\u0630\u064a\u0641\u064a"],
    ["shatri", "\u0623\u0628\u0648 \u0628\u0643\u0631 \u0627\u0644\u0634\u0627\u0637\u0631\u064a", "\u0627\u0644\u0634\u0627\u0637\u0631\u064a"],
    ["rifai", "\u0647\u0627\u0646\u064a \u0627\u0644\u0631\u0641\u0627\u0639\u064a", "\u0627\u0644\u0631\u0641\u0627\u0639\u064a"],
    ["jaber", "\u0639\u0644\u064a \u062c\u0627\u0628\u0631", "\u0639\u0644\u064a \u062c\u0627\u0628\u0631"],
    ["abbad", "\u0641\u0627\u0631\u0633 \u0639\u0628\u0627\u062f", "\u0641\u0627\u0631\u0633 \u0639\u0628\u0627\u062f"],
    ["turki", "\u0628\u062f\u0631 \u0627\u0644\u062a\u0631\u0643\u064a", "\u0627\u0644\u062a\u0631\u0643\u064a"],
    ["hameed", "\u0623\u062d\u0645\u062f \u0628\u0646 \u0637\u0627\u0644\u0628 \u0628\u0646 \u062d\u0645\u064a\u062f", "\u0627\u0628\u0646 \u062d\u0645\u064a\u062f"]
  ];
  // Ayat the reciter joins to the next or the one before: the file runs from pause to pause, and the player names the range.
  var JOINED = {
    dosari: { "088015": [15, 16], "088016": [15, 16], "089019": [19, 20], "092014": [14, 15], "107007": [6, 7] },
    shuraim: { "086002": [1, 3], "086003": [1, 3], "086007": [6, 7], "100001": [1, 2], "100002": [1, 2], "107007": [6, 7] },
    shatri: { "107007": [6, 7] },
    rifai: { "080028": [27, 28], "088015": [15, 16], "088016": [15, 16], "093002": [1, 2], "100004": [4, 5], "107007": [6, 7] },
    hameed: { "088015": [15, 16], "088016": [15, 16] },
    turki: { "078034": [33, 34], "081017": [17, 18], "084011": [11, 12], "086002": [2, 3], "086003": [2, 3], "088015": [15, 16], "088016": [15, 16], "091006": [6, 7], "093002": [1, 2] },
    qatami: { "078034": [33, 34], "079001": [1, 3], "079002": [1, 3], "079003": [1, 3], "079004": [4, 5], "079005": [4, 5], "093002": [1, 2], "099002": [2, 3], "101009": [8, 9], "104001": [1, 3], "106002": [1, 2] },
    muaiqly: { "079001": [1, 3], "079002": [1, 3], "079003": [1, 3], "080028": [27, 28], "081002": [1, 2], "081004": [3, 4], "081006": [5, 6], "081017": [17, 18], "083014": [13, 14], "084011": [10, 11], "084014": [14, 15], "086007": [6, 7], "088015": [15, 16], "088016": [15, 16], "090014": [13, 14], "090016": [15, 16], "091010": [9, 10], "092014": [12, 14], "093002": [1, 2], "096018": [17, 18], "100002": [2, 3], "100003": [2, 3], "100005": [5, 6], "101009": [8, 9], "106002": [1, 2], "107007": [6, 7] },
    abbad: { "078034": [33, 36], "079002": [2, 3], "079003": [2, 3], "080028": [27, 29], "080030": [30, 31], "080031": [30, 31], "081016": [15, 16], "081017": [17, 18], "081024": [23, 24], "084011": [10, 11], "084017": [16, 17], "086002": [1, 2], "086003": [3, 4], "086009": [8, 9], "087005": [5, 6], "088015": [14, 15], "088016": [16, 17], "090002": [1, 2], "090016": [15, 16], "091006": [6, 7], "091010": [9, 10], "093002": [1, 3], "093003": [1, 3], "094003": [3, 4], "096018": [17, 18], "099002": [1, 2], "100001": [1, 3], "100002": [1, 3], "100003": [1, 3], "100004": [4, 5], "100005": [4, 5], "101009": [8, 9], "104001": [1, 2], "104004": [4, 5], "106002": [1, 2], "107007": [6, 7], "112002": [2, 4], "113003": [3, 4], "113004": [3, 4], "114004": [4, 5] },
    jaber: { "078034": [33, 35], "079001": [1, 4], "079002": [1, 4], "079003": [1, 4], "079004": [1, 4], "080028": [27, 30], "080030": [27, 30], "080031": [31, 32], "081016": [15, 18], "081017": [15, 18], "081024": [23, 24], "083007": [7, 9], "083019": [18, 21], "083027": [27, 28], "084011": [10, 11], "084014": [14, 15], "086002": [1, 2], "086003": [1, 3], "086007": [5, 7], "086009": [9, 10], "087005": [1, 5], "088006": [6, 7], "088015": [13, 16], "088016": [13, 16], "089019": [19, 20], "090002": [1, 4], "090014": [11, 14], "090016": [15, 16], "091006": [5, 8], "091010": [9, 10], "092014": [14, 16], "093002": [1, 3], "093003": [1, 3], "094003": [2, 4], "101005": [4, 5], "101009": [8, 9], "104004": [4, 5], "107007": [6, 7] },
    ghamdi: { "078025": [24, 25], "078034": [31, 34], "079001": [1, 4], "079002": [1, 4], "079003": [1, 4], "079004": [1, 4], "079010": [10, 12], "079030": [30, 32], "080030": [30, 31], "080031": [30, 31], "081002": [1, 2], "081015": [15, 16], "081016": [15, 16], "081017": [17, 18], "081024": [22, 24], "083007": [7, 8], "083019": [18, 20], "083027": [27, 28], "084011": [11, 12], "084017": [17, 19], "086002": [1, 3], "086003": [1, 3], "086009": [8, 10], "087005": [1, 5], "088015": [13, 16], "088016": [13, 16], "089019": [19, 20], "090014": [13, 15], "091006": [5, 6], "091010": [9, 10], "093002": [1, 2], "094003": [1, 3], "096018": [17, 18], "099002": [2, 3], "100001": [1, 3], "100002": [1, 3], "100003": [1, 3], "100004": [4, 5], "100005": [4, 5], "101009": [8, 9], "104001": [1, 2], "105004": [3, 4], "107007": [6, 7], "112002": [1, 2] }
  };
  var KEY = "gq-rec", SITE = EN ? "Ghareeb Al Quran" : "\u063a\u0631\u064a\u0628 \u0627\u0644\u0642\u0631\u0622\u0646";
  var T = EN ? { LISTEN: "Listen to the ayah", PAUSE: "Pause", CLOSE: "Close", PICK: "Choose a reciter", EVERYWHERE: "Used across the whole site", SAMPLE: "Listen to ", PAIR: "Ayat ", AND: " and ", AYAT: "Ayat ", TO: " to ",
    OFFLINE: "Check your internet connection, then try again." } : { LISTEN: "\u0627\u0633\u062a\u0645\u0639 \u0625\u0644\u0649 \u0627\u0644\u0622\u064a\u0629", PAUSE: "\u0625\u064a\u0642\u0627\u0641 \u0645\u0624\u0642\u062a", CLOSE: "\u0625\u063a\u0644\u0627\u0642", PICK: "\u0627\u062e\u062a\u0631 \u0627\u0644\u0642\u0627\u0631\u0626", EVERYWHERE: "\u064a\u064f\u0633\u062a\u062e\u062f\u0645 \u0641\u064a \u0627\u0644\u0645\u0648\u0642\u0639 \u0643\u0644\u0647", SAMPLE: "\u0627\u0633\u062a\u0645\u0639 \u0625\u0644\u0649 ", PAIR: "\u0627\u0644\u0622\u064a\u062a\u0627\u0646 ", AND: " \u0648", AYAT: "\u0627\u0644\u0622\u064a\u0627\u062a ", TO: " \u0625\u0644\u0649 ",
    OFFLINE: "\u062a\u0623\u0643\u062f \u0645\u0646 \u0627\u062a\u0635\u0627\u0644\u0643 \u0628\u0627\u0644\u0625\u0646\u062a\u0631\u0646\u062a \u062b\u0645 \u0623\u0639\u062f \u0627\u0644\u0645\u062d\u0627\u0648\u0644\u0629." };
  var ICON = window.WordView.ICON;
  var CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12.500l4 4 8-9"/></svg>';
  var CROSS = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';

  var audio = null, now = null, slow = 0, bar = null, dialog = null;

  function find(id) { return RECITERS.filter(function (r) { return r[0] === id; })[0]; }
  function chosen() {
    var id = null;
    try { id = localStorage.getItem(KEY); } catch (e) {}
    return find(id) || RECITERS[0];
  }
  function choose(id) {
    try { localStorage.setItem(KEY, id); } catch (e) {}
    names(document);
  }
  function names(root) {
    var r = chosen();
    root.querySelectorAll("[data-reciter]").forEach(function (b) { 
      b.querySelector(".rcn").textContent = b.hasAttribute("data-full") ? r[1] : r[2];
      var f = b.querySelector(".rcf"); // the full name, shown in place of the short one on a tablet
      if (f) f.textContent = r[1];
    });
    root.querySelectorAll("[data-sample]").forEach(function (b) {
      b.setAttribute("data-rec", r[0]);
      b.setAttribute("aria-label", b.__label = T.SAMPLE + r[1]);
    });
  }
  // the settings row: the reciter's full name (opens the picker) and a sample of the voice
  function row() {
    var r = chosen();
    return '<div class="setr"><button type="button" data-reciter data-full>' + ICON.mic + '<span class="rcn">' + r[1] + '</span></button><button type="button" class="ply" data-sample data-play="' + sampleIds() +
      '" data-rec="' + r[0] + '" data-title="' + SITE + '" aria-label="' + T.SAMPLE + r[1] + '">' + ICON.play + "</button></div>";
  }
  function playing() { return !!(audio && now && !audio.paused); }

  // now: { ids, i, title, rec, sample }
  function same(b) {
    if (!now || b.getAttribute("data-play") !== now.key) return false;
    return (b.getAttribute("data-rec") || null) === (now.sample ? now.rec[0] : null);
  }
  function paint() {
    var on = playing();
    document.querySelectorAll("[data-play]").forEach(function (b) {
      var is = on && same(b);
      b.classList.toggle("playing", is);
      if (b.hasAttribute("aria-label")) {
        if (!b.__label) b.__label = b.getAttribute("aria-label");
        b.setAttribute("aria-label", is ? T.PAUSE : b.__label);
      } else b.setAttribute("aria-pressed", is ? "true" : "false");
    });
    drawBar();
    if (!on) waiting(false);
    document.dispatchEvent(new CustomEvent("gq-audio", { detail: { playing: on } }));
  }

  // the ayah is still on its way: a ring turns around the button, only when it takes a moment
  function waiting(on) {
    clearTimeout(slow);
    var show = function () { document.querySelectorAll(".ply").forEach(function (b) { b.classList.toggle("wait", on && b.classList.contains("playing")); }); };
    if (on) slow = setTimeout(show, 200); else show();
  }

  function load(start) {
    audio.src = "/audio/" + now.rec[0] + "/" + file(now.ids[now.i], now.rec) + ".mp3";
    if (!start) return;
    var p = audio.play();
    if (p && p.catch) p.catch(function (e) { if (e && e.name !== "AbortError") fail(); });
    session();
  }
  // the ayat a file holds: [first, last]
  function span(id, rec) { return (JOINED[rec[0]] || {})[id] || [+id.slice(3), +id.slice(3)]; }
  // ayat that share a passage share one file, named after the first of them
  function file(id, rec) {
    var all = JOINED[rec[0]] || {}, s = all[id];
    return s ? Object.keys(all).sort().filter(function (x) { return x.slice(0, 3) === id.slice(0, 3) && all[x][0] === s[0] && all[x][1] === s[1]; })[0] : id;
  }
  // an ayah that another file of the same button already holds is not played twice
  function once(ids, rec) {
    return ids.reduce(function (list, id) {
      var s = span(id, rec), n = +id.slice(3), inside = function (r, k) { return r[0] <= k && k <= r[1]; };
      if (list.some(function (x) { return inside(span(x, rec), n); })) return list;
      return list.filter(function (x) { return !inside(s, +x.slice(3)); }).concat(id);
    }, []);
  }
  // "Surah X \u00b7 Ayah 7", or the range the reciter joins
  function heading(ids, title, rec) {
    var dot = title.lastIndexOf(" \u00b7 "), all = ids.map(function (id) { return span(id, rec); }), from = all[0][0], to = all[all.length - 1][1];
    if (dot < 0 || !all.some(function (r) { return r[0] < r[1]; })) return title;
    return title.slice(0, dot + 3) + (to - from === 1 ? T.PAIR + from + T.AND : T.AYAT + from + T.TO) + to;
  }
  function start(ids, title, rec, sample) {
    if (!audio) create();
    var files = once(ids, rec);
    now = { key: ids.join(","), ids: files, i: 0, title: heading(files, title, rec), rec: rec, sample: sample };
    load(true);
  }
  function stop() {
    if (!now) return;
    now = null;
    audio.pause();
    audio.removeAttribute("src");
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
    paint();
  }
  function fail() {
    stop();
    document.querySelectorAll(".toast.tpl").forEach(function (t) { t.remove(); });
    var t = document.createElement("div");
    t.className = "g toast tpl";
    t.setAttribute("role", "status");
    t.textContent = T.OFFLINE;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3000);
  }
  function toggle() {
    if (!now) return;
    if (audio.paused) audio.play().catch(fail); else audio.pause();
  }
  function create() {
    audio = new Audio();
    audio.preload = "auto";
    audio.addEventListener("play", function () { paint(); if (audio.readyState < 3) waiting(true); });
    audio.addEventListener("waiting", function () { waiting(true); });
    audio.addEventListener("playing", function () { waiting(false); });
    audio.addEventListener("pause", function () { if (now && !audio.ended) paint(); });
    audio.addEventListener("error", function () { if (now && audio.getAttribute("src")) fail(); });
    audio.addEventListener("timeupdate", progress);
    audio.addEventListener("ended", function () {
      if (!now) return;
      if (now.i < now.ids.length - 1) { now.i++; load(true); } else stop();
    });
  }
  function session() {
    if (!("mediaSession" in navigator) || !window.MediaMetadata) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: now.title, artist: now.rec[1], album: SITE, artwork: [{ src: "/icon-512.png", sizes: "512x512", type: "image/png" }] });
    [["play", toggle], ["pause", toggle], ["stop", stop]].forEach(function (h) { try { navigator.mediaSession.setActionHandler(h[0], h[1]); } catch (e) {} });
  }

  // --- the small player (phones and tablets; the stylesheet hides it on desktop) ---
  function drawBar() {
    var show = now && !now.sample;
    document.documentElement.classList.toggle("gq-play", !!show);
    if (!show) { if (bar) { bar.remove(); bar = null; } return; }
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "g mini";
      bar.setAttribute("role", "group");
      bar.setAttribute("aria-label", T.LISTEN);
      bar.innerHTML = '<button type="button" class="ply" data-mini="toggle">' + ICON.play + '</button><div class="mit"><b></b><span></span></div><i class="eq" aria-hidden="true"><u></u><u></u><u></u><u></u></i><button type="button" class="mix" data-mini="close" aria-label="' + T.CLOSE + '">' + CROSS + '</button><i class="mip"></i>';
      document.body.appendChild(bar);
    }
    bar.querySelector("b").textContent = now.title;
    bar.querySelector(".mit span").textContent = now.rec[1];
    var b = bar.querySelector(".ply"), on = playing();
    b.classList.toggle("playing", on);
    bar.classList.toggle("on", on);
    b.setAttribute("aria-label", on ? T.PAUSE : T.LISTEN);
    progress();
  }
  function progress() {
    if (!bar || !now) return;
    var part = audio.duration > 0 ? audio.currentTime / audio.duration : 0;
    bar.querySelector(".mip").style.transform = "scaleX(" + ((now.i + part) / now.ids.length).toFixed(4) + ")";
  }

  // --- the picker ---
  function sampleIds() {
    var b = document.querySelector("#app [data-play],main [data-play]");
    return b ? b.getAttribute("data-play").split(",")[0] : "112002";
  }
  function openPicker() {
    if (dialog) return;
    var cur = chosen()[0], ids = sampleIds();
    dialog = document.createElement("dialog");
    dialog.className = "pick";
    dialog.setAttribute("aria-labelledby", "pickt");
    dialog.innerHTML = '<div class="pickh"><div><h2 id="pickt">' + T.PICK + "</h2><p>" + T.EVERYWHERE + '</p></div><button type="button" class="mix" data-pick="close" aria-label="' + T.CLOSE + '">' + CROSS + '</button></div><div class="pickl" role="radiogroup" aria-labelledby="pickt">' +
      RECITERS.map(function (r) {
        var on = r[0] === cur;
        return '<div class="pickr"><button type="button" role="radio" aria-checked="' + on + '" tabindex="' + (on ? 0 : -1) + '" data-pick="' + r[0] + '"><i>' + CHECK + "</i><b>" + r[1] +
          '</b></button><button type="button" class="ply" data-play="' + ids + '" data-rec="' + r[0] + '" data-title="' + SITE + '" aria-label="' + T.SAMPLE + r[1] + '">' + ICON.play + "</button></div>";
      }).join("") + "</div>";
    dialog.addEventListener("close", function () {
      if (now && now.sample) stop();
      dialog.remove();
      dialog = null;
    });
    dialog.addEventListener("click", function (e) { if (e.target === dialog) shut(); });
    dialog.addEventListener("cancel", function (e) { e.preventDefault(); shut(); });
    dialog.addEventListener("keydown", function (e) {
      if (e.key === "Escape") e.stopPropagation(); // closes the picker only, not the settings under it
      var step = { ArrowDown: 1, ArrowLeft: 1, ArrowUp: -1, ArrowRight: -1 }[e.key], r = [].slice.call(dialog.querySelectorAll('[role="radio"]')), i = r.indexOf(document.activeElement);
      if (!step || i < 0) return;
      e.preventDefault();
      var n = r[(i + step + r.length) % r.length];
      n.click();
      n.focus();
    });
    document.body.appendChild(dialog);
    dialog.showModal();
    dialog.querySelector('[aria-checked="true"]').focus();
  }
  // the list slides away; at once when motion is off
  function shut() {
    if (!dialog || dialog.classList.contains("out")) return;
    var d = dialog;
    d.classList.add("out");
    Promise.all(d.getAnimations().map(function (a) { return a.finished; })).catch(function () {}).then(function () { d.close(); });
  }
  function pick(id) {
    choose(id);
    dialog.querySelectorAll('[role="radio"]').forEach(function (b) {
      var on = b.getAttribute("data-pick") === id;
      b.setAttribute("aria-checked", on);
      b.tabIndex = on ? 0 : -1;
    });
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-play],[data-reciter],[data-mini],[data-pick]");
    if (!t) return;
    if (t.hasAttribute("data-play")) {
      if (same(t)) { toggle(); return; }
      var rec = find(t.getAttribute("data-rec"));
      start(t.getAttribute("data-play").split(","), t.getAttribute("data-title"), rec || chosen(), !!rec);
    } else if (t.hasAttribute("data-reciter")) openPicker();
    else if (t.hasAttribute("data-mini")) { if (t.getAttribute("data-mini") === "close") stop(); else toggle(); }
    else if (t.getAttribute("data-pick") === "close") shut();
    else {
      pick(t.getAttribute("data-pick"));
      // a tap or Enter is the choice: the mark is seen on the name, then the list closes. The arrow keys only move it
      if (e.isTrusted) setTimeout(shut, 320);
    }
  });
  // another page of the app: its ayah is not on screen any more
  window.addEventListener("hashchange", function () { if (dialog) dialog.close(); stop(); });

  document.addEventListener("place", stop); // the word page shows another ayah (word-view.js)

  function init() {
    names(document);
    new MutationObserver(function (l) {
      l.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType !== 1 || !n.querySelector("[data-reciter]")) return; names(n); if (now) paint(); }); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) init(); else document.addEventListener("DOMContentLoaded", init);

  window.GQPlayer = { playing: playing, row: row, stop: stop, open: openPicker, reciter: function () { return chosen()[1]; }, reset: function () { try { localStorage.removeItem(KEY); } catch (e) {} names(document); } };
})();
