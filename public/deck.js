/*
 * deck.js - the pile of word cards on the home page. Every few seconds the top card leaves to the left, goes to the back
 * of the pile with a new word, and the next one comes up; a swipe or the button does the same.
 *   Deck.mount(el, { next, card, still })   el: the pile; next(): a word that is not on the pile; card(word): its HTML;
 *                                            still(): motion is off (cards change without moving, and never by themselves)
 *   Deck.advance()  Deck.pause(on)  Deck.paused()
 * It waits while an ayah plays, while a card is touched, hovered or focused, and while the tab or the pile is not seen.
 * A card behind is clipped to the part the card above it does not cover, also while they move, so it never shows
 * through the glass. ASCII-ONLY.
 */
(function () {
  "use strict";
  var EVERY = 7000, AIR = 16, MOVE = 850, INSET = 15, PEEK = 9, FADE = [1, 0.8, 0.55];
  var D = null, paused = false;

  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  // a card at a depth in the pile (0 is the top), moved x px sideways
  function pose(el, depth, x, fade) {
    var i = Math.min(1, Math.floor(depth)), w = D.el.offsetWidth, s = (w - 2 * INSET * depth) / w;
    el.__box = { s: s, x: x, y: PEEK * depth };
    el.style.transform = "translate(" + x.toFixed(2) + "px," + (PEEK * depth).toFixed(2) + "px) scale(" + s.toFixed(5) + ")";
    el.style.opacity = (fade === undefined ? lerp(FADE[i], FADE[i + 1], depth - i) : fade).toFixed(3);
  }
  // hide the part of a card that the card above it covers (cards scale from the middle of their bottom edge)
  function clip(el, above) {
    var w = el.offsetWidth, h = el.offsetHeight, a = above.__box, b = el.__box, k = a.s / b.s, r = D.radius * k;
    var cw = w * k, ch = h * k, x = (a.x - b.x) / b.s + (w - cw) / 2, y = (a.y - b.y) / b.s + h - ch;
    var n = function (v) { return v.toFixed(2); }, arc = "a" + n(r) + " " + n(r) + " 0 0 1 ";
    el.style.clipPath = 'path(evenodd,"M-60 -60H' + (w + 60) + "V" + (h + 60) + "H-60ZM" + n(x + r) + " " + n(y) + "h" + n(cw - 2 * r) + arc + n(r) + " " + n(r) + "v" + n(ch - 2 * r) + arc + n(-r) + " " + n(r) +
      "h" + n(2 * r - cw) + arc + n(-r) + " " + n(-r) + "v" + n(2 * r - ch) + arc + n(r) + " " + n(-r) + 'Z")';
  }
  function settle() {
    D.cards.forEach(function (c, i) {
      pose(c, i, 0);
      c.style.zIndex = 3 - i;
      c.inert = i > 0;
      c.setAttribute("aria-hidden", i > 0 ? "true" : "false");
      if (i) clip(c, D.cards[i - 1]); else c.style.clipPath = "";
    });
  }
  function fill(c) {
    c.__word = D.next(D.cards.map(function (x) { return x.__word; }));
    c.innerHTML = D.card(c.__word);
    fit(c);
  }
  // the headword and a long ayah get smaller together (--k) until they fit their card with some air around them
  function fit(c) {
    var ay = c.querySelector(".ay"), box = ay && ay.parentElement, k = 1;
    if (!box) return;
    var tall = function () { return [].reduce.call(box.children, function (a, x) { return a + x.offsetHeight; }, 3 * AIR) > box.clientHeight; };
    c.style.removeProperty("--k");
    while (k > 0.5 && tall()) { k -= 0.05; c.style.setProperty("--k", k.toFixed(2)); }
  }

  function advance(from, dir) {
    if (!D || D.moving) return;
    var d = D, top = d.cards[0], x0 = from || 0, way = dir || -1, far = way * (d.el.offsetWidth + 80), done = function () {
      d.cards.push(d.cards.shift());
      fill(top);
      d.moving = false;
      settle();
      if (d.still()) return;
      top.animate([{ opacity: 0 }, { opacity: FADE[2] }], { duration: 300 });
    };
    if (d.still()) { done(); return; }
    d.moving = true;
    top.inert = true;
    var t0 = performance.now(), from0 = Math.abs(x0) / Math.abs(far);
    (function frame(t) {
      if (D !== d || !top.isConnected) return;
      var p = Math.min(1, Math.max(0, (t - t0) / MOVE)), e = ease(p);
      pose(top, 0, lerp(x0, far, from0 ? 1 - Math.pow(1 - p, 3) : e), 1 - Math.max(0, p - 0.7) / 0.3);
      pose(d.cards[1], 1 - e, 0);
      pose(d.cards[2], 2 - e, 0);
      clip(d.cards[1], top);
      clip(d.cards[2], d.cards[1]);
      if (p < 1) requestAnimationFrame(frame); else done();
    })(t0);
    d.last = performance.now();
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
      D.drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, on: false, id: e.pointerId };
    });
    el.addEventListener("pointermove", function (e) {
      var g = D.drag;
      if (!g || e.pointerId !== g.id) return;
      g.dx = e.clientX - g.x;
      if (!g.on) {
        if (Math.abs(g.dx) < 8 || Math.abs(g.dx) < Math.abs(e.clientY - g.y)) return;
        g.on = true;
        try { el.setPointerCapture(g.id); } catch (err) {}
      }
      pose(D.cards[0], 0, g.dx);
      clip(D.cards[1], D.cards[0]);
    });
    var end = function (e) {
      var g = D.drag;
      if (!g || e.pointerId !== g.id) return;
      D.drag = null;
      D.last = performance.now();
      if (!g.on) return;
      D.swiped = performance.now();
      var fast = Math.abs(g.dx) / Math.max(1, e.timeStamp - g.t) > 0.5;
      if (e.type === "pointerup" && (Math.abs(g.dx) > 70 || fast)) { advance(g.dx, g.dx < 0 ? -1 : 1); return; }
      settle();
      if (!D.still()) D.cards[0].animate([{ transform: "translateX(" + g.dx + "px)" }, { transform: "none" }], { duration: 220, easing: "ease-out" });
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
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
      fill(c);
    }
    D.radius = parseFloat(getComputedStyle(D.cards[0]).borderTopLeftRadius) || 34;
    settle();
    swipe(el);
    D.size = new ResizeObserver(function () { if (D && !D.moving) { D.cards.forEach(fit); settle(); } });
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
