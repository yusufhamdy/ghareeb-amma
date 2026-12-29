/*
 * deck.js - the pile of word cards on the home page. Every few seconds the top card slides out with a small tilt, goes
 * round behind the others to the back of the pile, and the next one comes up; a swipe or the button does the same.
 *   Deck.mount(el, { next, card, still })   el: the pile; next(): a word that is not on the pile; card(word): its HTML;
 *                                            still(): motion is off (cards change without moving, and never by themselves)
 *   Deck.advance()  Deck.pause(on)  Deck.paused()
 * It waits while an ayah plays, while a card is touched, hovered or focused, and while the tab or the pile is not seen.
 * A card behind is clipped to the part the card above it does not cover, also while they move, so it never shows
 * through the glass. ASCII-ONLY.
 */
(function () {
  "use strict";
  var EVERY = 7000, AIR = 16, STEP = 0.05, PULL = 48, FLICK = 0.35, INSET = 15, PEEK = 9, FADE = [1, 0.8, 0.55];
  var OUT = 400, BACK = 480, REACH = 0.74, TILT = 5, RISE = 10, DIM = 0.45; // the way round: times, how far out, tilt, lift, least opacity
  var D = null, paused = false;

  var idle = window.requestIdleCallback ? function (f) { window.requestIdleCallback(f, { timeout: 2000 }); } : function (f) { setTimeout(f, 50); };

  function lerp(a, b, t) { return a + (b - a) * t; }
  function land(t) { return 1 - Math.pow(1 - t, 3); }
  function glide(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // a card at a depth in the pile (0 is the top), moved x px sideways; one that is out tilts and rises a little
  function pose(el, depth, x, fade) {
    var i = Math.min(1, Math.floor(depth)), w = D.el.offsetWidth, s = (w - 2 * INSET * depth) / w, out = Math.max(-1, Math.min(1, x / (w * REACH)));
    el.__box = { s: s, x: x, y: PEEK * depth - RISE * out * out, r: TILT * out };
    el.style.transform = "translate(" + x.toFixed(2) + "px," + el.__box.y.toFixed(2) + "px) rotate(" + el.__box.r.toFixed(3) + "deg) scale(" + s.toFixed(5) + ")";
    el.style.opacity = (fade === undefined ? lerp(FADE[i], FADE[i + 1], depth - i) : fade).toFixed(3);
  }
  // a card on its way out fades with the distance, under a finger too
  function fadeAt(x) { return Math.max(DIM, 1 - (1 - DIM) * Math.abs(x) / (D.el.offsetWidth * REACH)); }
  // hide the part of a card that the card above it covers, and `more` px under that one's bottom edge. Both cards scale
  // and turn around the middle of their bottom edge; the outline of the one above is written in the space of this one.
  function clip(el, above, more) {
    var w = el.offsetWidth, h = el.offsetHeight, a = above.__box, b = el.__box, R = D.radius, H = h + (more || 0), turn = (a.r - b.r) * Math.PI / 180, back = -b.r * Math.PI / 180, k = a.s / b.s;
    var dx = (a.x - b.x) / b.s, dy = (a.y - b.y) / b.s, ox = dx * Math.cos(back) - dy * Math.sin(back) + w / 2, oy = dx * Math.sin(back) + dy * Math.cos(back) + h;
    var at = function (x, y) {
      x = (x - w / 2) * k; y = (y - h) * k;
      return (ox + x * Math.cos(turn) - y * Math.sin(turn)).toFixed(2) + " " + (oy + x * Math.sin(turn) + y * Math.cos(turn)).toFixed(2);
    };
    var r = (R * k).toFixed(2), arc = "A" + r + " " + r + " 0 0 1 ";
    el.style.clipPath = 'path(evenodd,"M-60 -60H' + (w + 60) + "V" + (h + 60) + "H-60ZM" + at(R, 0) + "L" + at(w - R, 0) + arc + at(w, R) + "L" + at(w, H - R) + arc + at(w - R, H) +
      "L" + at(R, H) + arc + at(0, H - R) + "L" + at(0, R) + arc + at(R, 0) + 'Z")';
  }
  function settle() {
    D.cards.forEach(function (c, i) {
      c.classList.toggle("cdbehind", i > 0);
      pose(c, i, 0);
      c.style.zIndex = 3 - i;
      c.inert = i > 0;
      c.setAttribute("aria-hidden", i > 0 ? "true" : "false");
      if (i) clip(c, D.cards[i - 1]); else c.style.clipPath = "";
    });
  }
  function pick() { return D.next(D.cards.map(function (x) { return x.__word; })); }
  function fill(c, w) {
    c.__word = w || pick();
    c.innerHTML = D.card(c.__word);
    fit(c);
  }
  // the headword and a long ayah get smaller together (--k, in steps) until they fit their card with some air around
  // them. Every new font size is a slow layout, so one measurement at full size gives the first step that can fit.
  function fit(c) {
    var ay = c.querySelector(".ay"), box = ay && ay.parentElement, n = 0;
    if (!box) return;
    c.__size = c.offsetWidth + "x" + c.offsetHeight;
    var room = box.clientHeight - 3 * AIR, set = function () { c.style.setProperty("--k", (1 - n * STEP).toFixed(2)); };
    var tall = function () { return [].reduce.call(box.children, function (a, x) { return a + x.offsetHeight; }, 0) > room; };
    set();
    if (!tall()) return;
    var least = estimate(c, ay);
    while (n < 10 && least(1 - (n + 1) * STEP) > room) n++;
    do { n++; set(); } while (n < 10 && tall());
  }
  // the least height the headword and the ayah can take at a scale k, from their sizes at full scale
  function estimate(c, ay) {
    var wd = c.querySelector(".wd"), qh = wd.querySelector(".qh") || wd, now = px(qh, "fontSize"), full = px(wd, "fontSize");
    if (qh.classList.contains("q2") && qh.offsetHeight > 2 * now) full = now;
    var h = wd.offsetHeight, line = px(ay, "lineHeight"), w = ay.clientWidth, len = 0;
    ay.querySelectorAll(".w").forEach(function (x) { len += x.offsetWidth; });
    return function (k) { return h * Math.min(k * full, now) / now + Math.max(1, Math.ceil(len * k / w)) * line * k - 2; };
  }
  function px(el, name) { return parseFloat(getComputedStyle(el)[name]) || 0; }

  function fillAll() {
    D.cards.forEach(function (c) { if (!c.__word) fill(c); });
  }

  // a card behind, in its own idle slot once its fonts are here (measuring without them is several times slower)
  function fillLater(d, i) {
    var c = d.cards[i];
    if (D !== d || !c) return;
    if (c.__word) { fillLater(d, i + 1); return; }
    var w = pick(), t = document.createElement("template");
    t.innerHTML = d.card(w);
    var pages = [].map.call(t.content.querySelectorAll("[data-p]"), function (x) { return x.getAttribute("data-p"); }).join(" ").split(" ").filter(Boolean);
    Promise.race([window.QCFDom ? window.QCFDom.load(pages) : null, new Promise(function (r) { setTimeout(r, 3000); })]).then(function () {
      idle(function () {
        if (D !== d) return;
        if (!c.__word) fill(c, w);
        fillLater(d, i + 1);
      });
    });
  }

  function advance(from, dir) {
    if (!D || D.moving) return;
    fillAll();
    var d = D, top = d.cards[0], next = d.cards[1], last = d.cards[2], x0 = from || 0, way = dir || -1, behind = false;
    next.classList.remove("cdbehind");
    if (d.still()) { turn(d); return; }
    d.moving = true;
    top.inert = true;
    // a finger has already done a part of the way out
    var edge = way * Math.max(Math.abs(x0), d.el.offsetWidth * REACH), out = OUT * (x0 ? 0.6 * (1 - x0 / edge) : 1), t0 = performance.now();
    (function frame(t) {
      if (D !== d || !top.isConnected) return;
      var gone = Math.max(0, t - t0), p = Math.min(1, gone / (out + BACK)), e = x0 ? land(p) : glide(p);
      pose(next, 1 - e, 0);
      pose(last, 2 - e, 0);
      if (gone < out) {
        var x = lerp(x0, edge, x0 ? land(gone / out) : glide(gone / out));
        pose(top, 0, x, fadeAt(x));
        clip(next, top);
      } else {
        if (!behind) {
          behind = true;
          top.style.zIndex = 0;
          top.classList.add("cdbehind");
          next.style.clipPath = "";
        }
        var q = glide(Math.min(1, (gone - out) / BACK));
        pose(top, 2 * q, edge * (1 - q), lerp(fadeAt(edge), FADE[2], q));
        clip(top, next, PEEK);
      }
      clip(last, next);
      if (p < 1) requestAnimationFrame(frame); else { d.moving = false; turn(d); }
    })(t0);
    d.last = performance.now();
  }
  // the top card is now the last one and gets a new word
  function turn(d) {
    d.cards.push(d.cards.shift());
    settle();
    fill(d.cards[2]);
  }

  function busy() {
    return paused || D.moving || D.drag || D.hover || !D.seen || document.hidden || D.still() || (window.GQPlayer && window.GQPlayer.playing()) || D.el.contains(document.activeElement) ||
      !!document.querySelector("dialog[open],#sh.open");
  }
  function tick() {
    if (!D) return;
    if (!D.el.isConnected) { unmount(); return; }
    var t = performance.now();
    if (busy()) { D.last = t; return; }
    if (t - D.last >= EVERY) advance();
  }

  function swipe(el) {
    el.addEventListener("pointerdown", function (e) {
      if (!e.isPrimary || D.moving || e.button) return;
      D.drag = { x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId, trail: [] };
    });
    el.addEventListener("pointermove", function (e) {
      var g = D.drag;
      if (!g || e.pointerId !== g.id) return;
      g.dx = e.clientX - g.x;
      g.trail = g.trail.filter(function (p) { return e.timeStamp - p.t < 100; }).concat({ t: e.timeStamp, x: g.dx });
      if (!g.on) {
        if (Math.abs(g.dx) < 8 || Math.abs(g.dx) < Math.abs(e.clientY - g.y)) return;
        g.on = true;
        fillAll();
        D.cards[1].classList.remove("cdbehind");
        try { el.setPointerCapture(g.id); } catch (err) {}
      }
      pose(D.cards[0], 0, g.dx, fadeAt(g.dx));
      clip(D.cards[1], D.cards[0]);
    });
    var end = function (e) {
      var g = D.drag;
      if (!g || e.pointerId !== g.id) return;
      D.drag = null;
      D.last = performance.now();
      if (!g.on) return;
      D.swiped = performance.now();
      // far enough, or a flick that still moves the same way when the finger leaves
      var first = g.trail[0], speed = (g.dx - first.x) / Math.max(16, e.timeStamp - first.t), way = g.dx < 0 ? -1 : 1;
      if (Math.abs(g.dx) > PULL || (Math.abs(g.dx) > 16 && speed * way > FLICK)) { advance(g.dx, way); return; }
      var from = { transform: D.cards[0].style.transform, opacity: fadeAt(g.dx) };
      settle();
      if (!D.still()) D.cards[0].animate([from, { transform: "none", opacity: 1 }], { duration: 220, easing: "ease-out" });
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    // once the card follows the finger, the page does not scroll with it
    el.addEventListener("touchmove", function (e) { if (D.drag && D.drag.on && e.cancelable) e.preventDefault(); }, { passive: false });
    // the click that ends a swipe is not a tap on the card's buttons
    el.addEventListener("click", function (e) { if (performance.now() - (D.swiped || -1e4) < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
    el.addEventListener("dragstart", function (e) { e.preventDefault(); });
    el.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") D.hover = true; });
    el.addEventListener("pointerleave", function () { D.hover = false; });
  }

  function unmount() {
    if (!D) return;
    clearInterval(D.timer);
    D.size.disconnect();
    if (D.view) D.view.disconnect();
    D = null;
  }
  function mount(el, o) {
    unmount();
    D = { el: el, next: o.next, card: o.card, still: o.still, cards: [], last: performance.now(), seen: true };
    for (var i = 0; i < 3; i++) {
      var c = document.createElement("article");
      c.className = "g cd";
      c.setAttribute("data-gl", "34,90,3.5");
      el.appendChild(c);
      D.cards.push(c);
    }
    fill(D.cards[0]);
    // only the edges of the two cards behind show, so their words can wait for the first paint
    var d = D;
    setTimeout(function () { fillLater(d, 1); }, 600);
    D.radius = parseFloat(getComputedStyle(D.cards[0]).borderTopLeftRadius) || 34;
    settle();
    swipe(el);
    D.size = new ResizeObserver(function () { if (D && !D.moving) { D.cards.forEach(function (c) { if (c.__size !== c.offsetWidth + "x" + c.offsetHeight) fit(c); }); settle(); } });
    D.size.observe(el);
    if (window.IntersectionObserver) {
      D.view = new IntersectionObserver(function (es) { if (D) D.seen = es[es.length - 1].isIntersecting; });
      D.view.observe(el);
    }
    D.timer = setInterval(tick, 250);
  }

  window.Deck = {
    fit: fit,
    mount: mount,
    advance: function () { advance(); },
    pause: function (on) { paused = !!on; },
    paused: function () { return paused; }
  };
})();
