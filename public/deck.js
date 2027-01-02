/*
 * deck.js - the pile of word cards on the home page. Every few seconds the top card slides out with a small tilt, goes
 * round behind the others to the back of the pile, and the next one comes up; a swipe or the button does the same.
 *   Deck.mount(el, { next, card, still })   el: the pile; next(): a word that is not on the pile; card(word): its HTML;
 *                                            still(): motion is off (cards change without moving, and never by themselves)
 *   Deck.advance()  Deck.pause(on)  Deck.paused()
 * It waits while an ayah plays, while a card is touched, hovered or focused, and while the tab or the pile is not seen.
 * A card behind another is cut along that one's outline, so it never shows through the glass. The cut is on the card's
 * frame (.cdw), which moves and turns with the card above: so the outline itself stays the same while they move. An
 * outline that changes is drawn again on every frame and made the motion stutter; only an inset() may change. The
 * bottom edges of the pile are two empty cards (.cde) that never move.
 * ASCII-ONLY.
 */
(function () {
  "use strict";
  var EVERY = 7000, AIR = 16, STEP = 0.05, PULL = 48, FLICK = 0.35, INSET = 15, PEEK = 9, FADE = [1, 0.8, 0.55];
  var ROUND = 920, REACH = 1.02, TILT = 5, RISE = 10, DIM = 0.15, CLEAR = 0.2; // the way round: time, how far out, tilt, lift, least opacity, and where the glass is gone
  var D = null, paused = false;

  var idle = window.requestIdleCallback ? function (f) { window.requestIdleCallback(f, { timeout: 2000 }); } : function (f) { setTimeout(f, 50); };

  function lerp(a, b, t) { return a + (b - a) * t; }
  function land(t) { return 1 - (1 - t) * (1 - t); }
  function glide(t) { return t * t * (3 - 2 * t); }

  // the place of a card at a depth in the pile (0 is the top), moved x px sideways; one that is out tilts and rises a little
  function place(depth, x) {
    var out = Math.max(-1, Math.min(1, x / (D.w * REACH)));
    return { depth: depth, x: x, y: PEEK * depth - RISE * out * out, r: TILT * out, s: (D.w - 2 * INSET * depth) / D.w };
  }
  function shade(depth) { var i = Math.min(1, Math.floor(depth)); return lerp(FADE[i], FADE[i + 1], depth - i); }
  // everything but the outline of a full-size card
  function hole() {
    var w = D.w, h = D.h, r = D.radius, far = 2 * w, arc = "a" + r + " " + r + " 0 0 1 ";
    return 'path(evenodd,"M' + -far + " " + -far + "H" + 2 * far + "V" + 2 * far + "H" + -far + "ZM" + r + " 0H" + (w - r) + arc + r + " " + r + "V" + (h - r) + arc + -r + " " + r + "H" + r + arc + -r + " " + -r + "V" + r + arc + r + " " + -r + 'Z")';
  }
  // what is past the side edge of a card that grows
  function beside(at, above) {
    var far = -2 * D.w + "px", cut = (D.w * (1 + above.s) / 2).toFixed(2) + "px";
    return at.x < above.x ? "inset(" + [far, cut, far, far].join(" ") + ")" : "inset(" + [far, far, far, cut].join(" ") + ")";
  }
  // Put a card at a place. With `above`, the place of the card that covers it, only what that one leaves free shows: the
  // frame stands and turns with the card above, and the card takes that back.
  function put(c, at, opacity, above) {
    var f = c.parentNode.style, a = above || { x: 0, y: 0, r: 0 }, cut = !above ? "none" : above.s === 1 ? D.hole : beside(at, above);
    f.transform = above ? "translate(" + a.x.toFixed(2) + "px," + a.y.toFixed(2) + "px) rotate(" + a.r.toFixed(3) + "deg)" : "none";
    if (c.__cut !== cut) c.__cut = f.clipPath = cut;
    c.style.transform = "rotate(" + (-a.r).toFixed(3) + "deg) translate(" + (at.x - a.x).toFixed(2) + "px," + (at.y - a.y).toFixed(2) + "px) rotate(" + at.r.toFixed(3) + "deg) scale(" + at.s.toFixed(5) + ")";
    c.style.opacity = opacity.toFixed(3);
  }
  // a card on its way out fades with the distance, under a finger too
  function fadeAt(x) { return Math.max(DIM, 1 - (1 - DIM) * Math.abs(x) / (D.w * REACH)); }
  // The glass shows only under a card that fills its place: it fades while the top card leaves and comes back with the next.
  function glass(part) { D.glass.style.opacity = Math.max(0, Math.min(1, part)).toFixed(3); }
  // the empty cards under the pile: only what the card above each of them does not cover
  function edges() {
    D.edges.forEach(function (el, i) {
      var a = place(i, 0), b = place(i + 1, 0), k = a.s / b.s, x = D.w * (1 - k) / 2, y = D.h * (1 - k) + (a.y - b.y) / b.s, r = D.radius * k, w = D.w * k - 2 * r, h = D.h * k - 2 * r, arc = "a" + r + " " + r + " 0 0 1 ";
      el.style.transform = "translateY(" + b.y + "px) scale(" + b.s + ")";
      el.style.opacity = i ? FADE[2] : 0; // the next card shows its own edge until it comes up
      el.style.clipPath = 'path(evenodd,"M-60 -60H' + (D.w + 60) + "V" + (D.h + 60) + "H-60ZM" + (x + r) + " " + y + "h" + w + arc + r + " " + r + "v" + h + arc + -r + " " + r + "h" + -w + arc + -r + " " + -r + "v" + -h + arc + r + " " + -r + 'Z")';
    });
  }
  function settle() {
    // read once here: reading a size between two moves of a frame is a slow layout each time
    D.w = D.el.offsetWidth;
    D.h = D.el.offsetHeight;
    D.hole = hole();
    edges();
    glass(1);
    D.cards.forEach(function (c, i) {
      put(c, place(i, 0), FADE[i], i ? place(i - 1, 0) : null);
      c.parentNode.style.zIndex = 3 - i;
      c.inert = i > 0;
      c.setAttribute("aria-hidden", i > 0 ? "true" : "false");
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

  // the card that comes up must have its word; the last one can wait
  function ready() { if (!D.cards[1].__word) fill(D.cards[1]); }

  // a card behind, in its own idle slot once its fonts are here (measuring without them is several times slower)
  function fillLater(d, i) {
    var c = d.cards[i];
    if (D !== d || !c) return;
    if (c.__word) { fillLater(d, i + 1); return; }
    if (d.moving || d.drag) { setTimeout(function () { fillLater(d, i); }, 200); return; }
    var w = pick(), t = document.createElement("template");
    t.innerHTML = d.card(w);
    var pages = [].map.call(t.content.querySelectorAll("[data-p]"), function (x) { return x.getAttribute("data-p"); }).join(" ").split(" ").filter(Boolean);
    Promise.race([window.QCFDom ? window.QCFDom.load(pages) : null, new Promise(function (r) { setTimeout(r, 3000); })]).then(function () {
      idle(function () {
        if (D !== d) return;
        if (!c.__word && !d.moving && !d.drag) fill(c, w);
        fillLater(d, 1);
      });
    });
  }

  // One loop without a stop: s goes from 0 to 1, the card is furthest out at 0.5, clear of the others, and there it
  // passes from the front of the pile to the back. A swipe joins the loop where the finger left the card.
  function advance(from, dir) {
    if (!D || D.moving) return;
    ready();
    var d = D, top = d.cards[0], next = d.cards[1], x0 = from || 0, behind = false;
    if (d.still()) { turn(d); return; }
    d.moving = true;
    top.inert = true;
    var edge = (dir || -1) * Math.max(Math.abs(x0), d.w * REACH), s0 = Math.asin(x0 / edge) / Math.PI, time = ROUND * (x0 ? 0.8 : 1) * (1 - s0), gone = 0, last = 0;
    requestAnimationFrame(function frame(t) {
      if (D !== d || !top.isConnected) return;
      // after a hitch of the browser the card goes on from where it was, it does not jump
      gone += Math.min(t - (last || t), 40);
      last = t;
      var p = Math.min(1, gone / time), s = lerp(s0, 1, x0 ? land(p) : glide(p)), x = edge * Math.sin(Math.PI * s), e = glide((s - s0) / (1 - s0));
      var up = place(1 - e, 0), at;
      d.edges[0].style.opacity = (e * FADE[1]).toFixed(3);
      if (s < 0.5) {
        at = place(0, x);
        put(top, at, fadeAt(x));
        put(next, up, shade(1 - e), at);
        glass(1 - Math.abs(x) / (D.w * CLEAR));
      } else {
        if (!behind) {
          behind = true;
          top.parentNode.style.zIndex = 0;
        }
        var q = glide(2 * s - 1);
        put(top, place(2 * q, x), lerp(DIM, FADE[2], q), up);
        put(next, up, shade(1 - e));
        glass((e - 0.6) / 0.4);
      }
      if (p < 1) requestAnimationFrame(frame); else { d.moving = false; turn(d); }
    });
    d.last = performance.now();
  }
  // a card that was not pulled far enough goes back to its place
  function back(x0) {
    var d = D, t0 = 0;
    d.moving = true;
    requestAnimationFrame(function frame(t) {
      if (D !== d) return;
      t0 = t0 || t;
      var p = Math.min(1, (t - t0) / 220);
      follow(x0 * (1 - land(p)));
      if (p < 1) requestAnimationFrame(frame); else { d.moving = false; settle(); }
    });
  }
  // The card follows the finger over half its width, then resists: it stays near the pile, never over the page's text.
  function pull(dx) {
    var free = D.w / 2, give = D.w * 0.3, more = Math.abs(dx) - free;
    return more <= 0 ? dx : (dx < 0 ? -1 : 1) * (free + give * (1 - Math.exp(-more / give)));
  }
  // the top card at x px, and what it uncovers of the next one
  function follow(x) {
    var at = place(0, x);
    put(D.cards[0], at, fadeAt(x));
    put(D.cards[1], place(1, 0), FADE[1], at);
    glass(1 - Math.abs(x) / (D.w * CLEAR));
  }
  // the top card is now the last one; it gets its new word when the browser is free, not while it lands
  function turn(d) {
    var c = d.cards.shift();
    d.cards.push(c);
    c.__word = null;
    settle();
    fillLater(d, 1);
  }

  function busy() {
    return paused || D.moving || D.drag || D.hover || !D.seen || document.hidden || D.still() || (window.GQPlayer && window.GQPlayer.playing()) || D.el.contains(document.activeElement) ||
      !!document.querySelector("dialog[open],#sh.open,.searching");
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
      if (!e.buttons) { end(e); return; } // let go outside the window
      g.dx = e.clientX - g.x;
      g.trail = g.trail.filter(function (p) { return e.timeStamp - p.t < 100; }).concat({ t: e.timeStamp, x: g.dx });
      if (!g.on) {
        if (Math.abs(g.dx) < 8 || Math.abs(g.dx) < Math.abs(e.clientY - g.y)) return;
        g.on = true;
        ready();
        try { el.setPointerCapture(g.id); } catch (err) {}
      }
      follow(pull(g.dx));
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
      if (Math.abs(g.dx) > PULL || (Math.abs(g.dx) > 16 && speed * way > FLICK)) { advance(pull(g.dx), way); return; }
      if (D.still()) settle(); else back(pull(g.dx));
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
    D = { el: el, next: o.next, card: o.card, still: o.still, cards: [], edges: [], last: performance.now(), seen: true };
    // the glass itself stays in its place under the cards: one that moves is slow to draw
    D.glass = document.createElement("div");
    D.glass.className = "cdg";
    D.glass.setAttribute("data-gl", "34,90,3.5");
    el.appendChild(D.glass);
    for (var j = 0; j < 2; j++) {
      var edge = document.createElement("div");
      edge.className = "g cde";
      el.appendChild(edge);
      D.edges.push(edge);
    }
    for (var i = 0; i < 3; i++) {
      var c = document.createElement("article");
      c.className = "g cd";
      var frame = document.createElement("div");
      frame.className = "cdw";
      frame.appendChild(c);
      el.appendChild(frame);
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
