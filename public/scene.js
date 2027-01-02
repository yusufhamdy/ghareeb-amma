/*
 * scene.js - the drawing under a word's meaning (.sc, word-view.js). When it comes into view the drawing slides
 * out from under the meaning card, plays once and rests on its last moment; the small button on it replays it. The
 * page brings the picture of its first moment, which stays until the video plays, so the end never shows first. The
 * picture of the end (data-end) takes its place when nothing will move: data saver, reduced motion, the site's own
 * "stop motion" setting, or a video that can't play. ASCII-ONLY.
 */
(function () {
  "use strict";
  var EASE = "cubic-bezier(.2,.75,.2,1)";

  function still() {
    var c = navigator.connection;
    return (c && c.saveData) || document.documentElement.classList.contains("cm") || document.body.classList.contains("cm") ||
      matchMedia("(prefers-reduced-motion:reduce)").matches;
  }

  // the drawing without its motion: the picture of its end
  function rest(sc) {
    sc.classList.remove("on");
    sc.querySelector("img").src = sc.getAttribute("data-end");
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
      v.addEventListener("error", function () { rest(sc); });
      sc.querySelector(".scn").appendChild(v);
    }
    v.currentTime = 0;
    var p = v.play();
    if (p && p.catch) p.catch(function () { rest(sc); });
  }

  // the video waits for the page and its Quran glyphs, so it never slows them down
  function textReady() {
    var loaded = document.readyState === "complete" ? Promise.resolve() : new Promise(function (r) { addEventListener("load", r, { once: true }); });
    return loaded.then(function () { return document.fonts ? document.fonts.ready : null; });
  }

  // out from under the meaning card's lower edge down to its own place, which is kept free from the start; no part of it
  // is ever drawn behind the card
  function unfold(sc) {
    var scn = sc.querySelector(".scn");
    if (!scn.animate) return Promise.resolve();
    var r = getComputedStyle(scn).borderTopLeftRadius, h = scn.offsetHeight;
    return scn.animate([
      { clipPath: "inset(" + h * 0.8 + "px 6% 0 6% round " + r + ")", transform: "translateY(" + -(h * 0.8 + 10) + "px)", opacity: 0 },
      { opacity: 1, offset: 0.35 },
      { clipPath: "inset(0 0 0 0 round " + r + ")", transform: "none", opacity: 1 }
    ], { duration: 1000, easing: EASE }).finished.catch(function () {});
  }

  function show(sc) {
    var img = sc.querySelector("img");
    var ready = img.decode ? img.decode().catch(function () {}) : Promise.resolve();
    ready.then(function () {
      sc.classList.add("opening");
      sc.classList.remove("wait");
      return unfold(sc);
    }).then(function () { sc.classList.remove("opening"); }).then(textReady).then(function () { if (sc.isConnected) play(sc); });
  }

  var seen = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { seen.unobserve(e.target); show(e.target); } });
  }, { threshold: 0.25 }) : null;

  function add(sc) {
    if (sc.__scene) return;
    sc.__scene = true;
    if (still() || !seen) { sc.classList.add("still"); rest(sc); return; }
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
