/*
 * scene.js - the drawing under a word's meaning (.sc, word-view.js). When it comes into view the drawing unfolds from
 * behind the meaning card, plays once and rests on its poster frame; the small button in the card replays it. The
 * poster comes with the page, the video only when it is about to be seen. With data saver, reduced motion or the
 * site's own "stop motion" setting only the poster shows. ASCII-ONLY.
 */
(function () {
  "use strict";
  var EASE = "cubic-bezier(.2,.75,.2,1)";

  function still() {
    var c = navigator.connection;
    return (c && c.saveData) || document.documentElement.classList.contains("cm") || document.body.classList.contains("cm") ||
      matchMedia("(prefers-reduced-motion:reduce)").matches;
  }

  function play(sc) {
    var v = sc.querySelector("video");
    if (!v) {
      v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.setAttribute("muted", "");
      v.setAttribute("playsinline", "");
      v.setAttribute("aria-hidden", "true");
      v.tabIndex = -1;
      v.preload = "auto";
      v.src = sc.getAttribute("data-clip");
      v.addEventListener("playing", function () { sc.classList.add("on"); });
      v.addEventListener("ended", function () { sc.classList.remove("on"); });
      sc.querySelector(".scn").appendChild(v);
    }
    v.currentTime = 0;
    var p = v.play();
    if (p && p.catch) p.catch(function () { sc.classList.remove("on"); });
  }

  // the video waits for the page and its Quran glyphs, so it never slows them down
  function textReady() {
    var loaded = document.readyState === "complete" ? Promise.resolve() : new Promise(function (r) { addEventListener("load", r, { once: true }); });
    return loaded.then(function () { return document.fonts ? document.fonts.ready : null; });
  }

  // from the meaning card's own box to the full drawing
  function unfold(sc) {
    var scn = sc.querySelector(".scn"), m = sc.querySelector(".mg");
    if (!scn.animate) return Promise.resolve();
    var bottom = Math.max(0, scn.offsetHeight - m.offsetTop - m.offsetHeight), side = m.offsetLeft, r = getComputedStyle(scn).borderTopLeftRadius;
    return scn.animate([
      { clipPath: "inset(" + m.offsetTop + "px " + side + "px " + bottom + "px " + side + "px round 26px)", transform: "translateY(-14px)" },
      { clipPath: "inset(0 0 0 0 round " + r + ")", transform: "none" }
    ], { duration: 900, easing: EASE }).finished.catch(function () {});
  }

  function show(sc) {
    var img = sc.querySelector("img");
    var ready = img.decode ? img.decode().catch(function () {}) : Promise.resolve();
    ready.then(function () {
      sc.classList.remove("wait");
      return unfold(sc);
    }).then(textReady).then(function () { if (sc.isConnected) play(sc); });
  }

  var seen = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { seen.unobserve(e.target); show(e.target); } });
  }, { threshold: 0.25 }) : null;

  function add(sc) {
    if (sc.__scene) return;
    sc.__scene = true;
    if (still() || !seen) { sc.classList.add("still"); return; }
    sc.classList.add("wait");
    seen.observe(sc);
  }
  function scan(n) {
    if (n.nodeType !== 1) return;
    if (n.classList.contains("sc")) add(n);
    n.querySelectorAll(".sc").forEach(add);
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".rp");
    if (b) play(b.closest(".sc"));
  });
  function start() {
    scan(document.body);
    new MutationObserver(function (l) { l.forEach(function (m) { m.addedNodes.forEach(scan); }); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
