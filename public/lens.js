/*
 * lens.js - the glass behind the chosen tab or option moves like the tab bar of iOS 26. At rest it is the bar's own
 * frosted pill. On a tap or a drag it lifts into a clear lens a little taller than the bar, travels on a spring,
 * stretches with its speed, magnifies what it passes over, and settles back into the pill.
 * The lens is an overlay that exists only while something moves: it holds a copy of the items in their chosen colour,
 * and the items themselves are cut out where it covers them. The springs are those measured on iOS 26 (response in
 * seconds, damping ratio). ASCII-ONLY.
 *   GQLens.to(bar, pill, target)   to the pill's new place, or to the box of an item
 *   GQLens.drag(bar, pill, x)      under the finger (x: the middle, in the bar's coordinates)
 */
(function () {
  "use strict";
  var OUT = 4, SIDE = 8, HANG = 0.22, ZOOM = 0.1, GAIN = 0.0173, STRETCH = 0.2, SWELL = 0.07;
  var TRAVEL = spring(0.405, 0.85), LIFT = spring(0.25, 1), SOFT = spring(0.5, 1);
  var live = new WeakMap(), rim = null;

  function spring(response, ratio) { var w = 2 * Math.PI / response; return [w * w, 2 * ratio * w]; }
  // one step of a spring on s = [value, speed]
  function pull(s, goal, k, dt) { s[1] += (k[0] * (goal - s[0]) - k[1] * s[1]) * dt; s[0] += s[1] * dt; }
  function el(cls, parent) { var e = document.createElement("div"); e.className = cls; parent.appendChild(e); return e; }
  function calm() { return document.body.classList.contains("cm") || matchMedia("(prefers-reduced-motion:reduce)").matches; }

  // Chromium: the rim of the lens bends what is under it (the displacement map of glass.js, stretched to the lens)
  function bend() {
    if (rim || !window.gqRim) return rim;
    var NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("aria-hidden", "true"); svg.setAttribute("width", "0"); svg.setAttribute("height", "0");
    svg.style.position = "absolute";
    svg.innerHTML = '<filter id="lens-rim" x="-30" y="-30" width="300" height="160" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">' +
      '<feImage href="' + window.gqRim(128, 72, 36, 20) + '" x="0" y="0" width="128" height="72" preserveAspectRatio="none" result="m"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>';
    document.body.appendChild(svg);
    return (rim = { box: svg.querySelector("filter"), img: svg.querySelector("feImage"), map: svg.querySelector("feDisplacementMap") });
  }

  function boxIn(bar, e) {
    var b = bar.getBoundingClientRect(), r = e.getBoundingClientRect ? e.getBoundingClientRect() : e;
    return { x: (r.left + r.right) / 2 - b.left - bar.clientLeft, y: (r.top + r.bottom) / 2 - b.top - bar.clientTop, w: r.width, h: r.height };
  }

  function make(bar, pill, from) {
    var p = boxIn(bar, from || pill);
    p.y = boxIn(bar, pill).y; // from was measured earlier, and the bar may have slid up or down since
    var L = { bar: bar, pill: pill, y: p.y, h: p.h, x: [p.x, 0], w: [p.w, 0], lift: [0, 0], soft: [0, 0], speed: 0, age: 0, last: 0, finger: null, off: [0, 0], barH: bar.clientHeight };
    L.goal = p;
    L.frame = function (t) { step(L, t); };
    live.set(bar, L);
    L.raf = requestAnimationFrame(L.frame);
    return L;
  }

  // the overlay: built in the first frame, when the bar already has its new state
  function build(L) {
    var bar = L.bar;
    L.items = Array.from(bar.children).filter(function (e) { return e !== L.pill && e.matches(".t,button"); });
    L.root = document.createElement("div");
    L.root.className = "lens"; L.root.setAttribute("aria-hidden", "true"); L.root.inert = true;
    var rest = el("lens-rest", L.root), cs = getComputedStyle(L.pill);
    rest.style.background = cs.background; rest.style.boxShadow = cs.boxShadow;
    L.rest = rest;
    L.glass = el("lens-glass", L.root);
    L.win = el("lens-win", L.root);
    L.bent = el("lens-bent", L.win);
    L.row = el("lens-row", L.bent);
    L.places = L.items.map(function (e) {
      var c = document.createElement(e.tagName === "A" ? "span" : e.tagName), cs = getComputedStyle(e), at = [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight];
      c.className = e.className.replace(/\bpv\b/, "") + " on"; c.innerHTML = e.innerHTML;
      c.style.cssText = "position:absolute;margin:0;display:" + cs.display + ";flex-direction:" + cs.flexDirection + ";align-items:" + cs.alignItems + ";justify-content:" + cs.justifyContent + ";left:" + at[0] + "px;top:" + at[1] + "px;width:" + at[2] + "px;height:" + at[3] + "px";
      L.row.appendChild(c);
      return at;
    });
    bar.appendChild(L.root);
    bar.classList.add("lensing");
    L.rim = bend();
    if (L.rim) L.bent.style.filter = "url(#lens-rim)";
  }

  function round(x, y, w, h) {
    var r = h / 2, l = x - w / 2, t = y - r, e = x + w / 2;
    return "M" + (l + r).toFixed(1) + " " + t.toFixed(1) + "H" + (e - r).toFixed(1) + "A" + r.toFixed(1) + " " + r.toFixed(1) + " 0 0 1 " + (e - r).toFixed(1) + " " + (t + h).toFixed(1) +
      "H" + (l + r).toFixed(1) + "A" + r.toFixed(1) + " " + r.toFixed(1) + " 0 0 1 " + (l + r).toFixed(1) + " " + t.toFixed(1) + "Z";
  }

  function layers(L, set) { set(L.rest.style); set(L.glass.style); }

  function draw(L) {
    var up = Math.max(0, L.lift[0]), m = L.soft[0], tall = L.barH / 2 + OUT - L.h / 2;
    var w = (L.w[0] + 2 * SIDE * up) * (1 + 0.6 * m), h = (L.h + 2 * tall * up) * (1 - 0.5 * m), x = L.x[0], y = L.y, zoom = 1 + ZOOM * up;
    // the layers keep the size of the place they are going to and are scaled, their corners corrected to stay round:
    // a layer that changes its size while it moves would count as a layout shift of the page
    if (L.base !== L.goal) { L.base = L.goal; layers(L, function (s) { s.width = L.base.w + "px"; s.height = L.h + "px"; }); }
    var sx = w / L.base.w, sy = h / L.h;
    layers(L, function (s) {
      s.transform = "translate(" + (x - w / 2).toFixed(1) + "px," + (y - h / 2).toFixed(1) + "px) scale(" + sx.toFixed(4) + "," + sy.toFixed(4) + ")";
      s.borderRadius = (h / 2 / sx).toFixed(1) + "px/" + (h / 2 / sy).toFixed(1) + "px";
    });
    L.rest.style.opacity = (1 - 0.72 * Math.min(1, up)).toFixed(3);
    L.glass.style.opacity = Math.min(1, up).toFixed(3);
    L.row.style.transform = "translate(" + (x - x * zoom).toFixed(2) + "px," + (y - y * zoom).toFixed(2) + "px) scale(" + zoom.toFixed(3) + ")";
    L.win.style.clipPath = 'path("' + round(x, y, w, h) + '")';
    if (L.rim) {
      var left = x - w / 2, top = y - h / 2;
      L.rim.box.setAttribute("x", Math.floor(left) - 30); L.rim.box.setAttribute("y", Math.floor(top) - 30);
      L.rim.img.setAttribute("x", left.toFixed(1)); L.rim.img.setAttribute("y", top.toFixed(1));
      L.rim.box.setAttribute("width", Math.ceil(w) + 60); L.rim.box.setAttribute("height", Math.ceil(h) + 60);
      L.rim.img.setAttribute("width", w.toFixed(1)); L.rim.img.setAttribute("height", h.toFixed(1));
      L.rim.map.setAttribute("scale", (-22 * Math.min(1, up)).toFixed(1));
    }
    // the items without what the lens covers
    L.items.forEach(function (e, i) {
      var a = L.places[i], near = x + w / 2 > a[0] && x - w / 2 < a[0] + a[2];
      e.style.clipPath = near ? 'path(evenodd,"M-40 -40H' + (a[2] + 40) + "V" + (a[3] + 40) + "H-40Z" + round(x - a[0], y - a[1], w, h) + '")' : "";
    });
  }

  function step(L, t) {
    if (!L.bar.isConnected || !L.pill.isConnected) return end(L);
    if (!L.root) build(L);
    // a tap also draws a new page, and that first frame is the slow one: the lens sets off once the frames are quick again
    if (!L.going && L.next === undefined) {
      L.held = (L.held || 0) + 1;
      L.going = L.last > 0 && t - L.last < 24 || L.held > 6;
      if (!L.going) { L.last = t; draw(L); L.raf = requestAnimationFrame(L.frame); return; }
    }
    // a frame that came late moves the lens on by two frames at most: it waits rather than jumps
    var dt = L.last ? Math.min(0.034, Math.max(0.001, (t - L.last) / 1000)) : 1 / 60, n = Math.ceil(dt / 0.004), d = dt / n, was = L.x[0];
    L.last = t;
    if (L.next !== undefined) L.finger = L.next(t);
    for (var i = 0; i < n; i++) {
      if (L.finger === null) pull(L.x, L.goal.x, TRAVEL, d);
      else pull(L.off, 0, TRAVEL, d);
      pull(L.w, L.goal.w, TRAVEL, d);
      pull(L.lift, L.still ? 0 : L.finger !== null || L.age < HANG ? 1 : 0, LIFT, d);
      L.age += d;
    }
    if (L.finger !== null) { L.x[0] = L.finger + L.off[0]; L.x[1] = (L.x[0] - was) / dt; }
    // the speed, smoothed over 20 ms: gaining it stretches the lens, losing it swells it
    var v = L.speed + (Math.abs(L.x[1]) - L.speed) * (1 - Math.exp(-dt / 0.02));
    if (!L.still) {
      L.soft[1] += GAIN * (v - L.speed);
      for (i = 0; i < n; i++) pull(L.soft, 0, SOFT, d);
      L.soft[0] = Math.max(-SWELL, Math.min(STRETCH, L.soft[0]));
    }
    L.speed = v;
    if (L.finger === null && L.age > HANG && Math.abs(L.x[0] - L.goal.x) < 0.4 && Math.abs(L.x[1]) < 12 && L.lift[0] < 0.015 && Math.abs(L.soft[0]) < 0.006) return end(L);
    draw(L);
    L.raf = requestAnimationFrame(L.frame);
  }

  function end(L) {
    cancelAnimationFrame(L.raf);
    live.delete(L.bar);
    if (!L.root) return;
    L.root.remove();
    L.items.forEach(function (e) { e.style.clipPath = ""; });
    // the items take their own colours at once, not over their usual transition
    L.bar.classList.add("lensed"); L.bar.classList.remove("lensing");
    void L.bar.offsetWidth;
    requestAnimationFrame(function () { L.bar.classList.remove("lensed"); });
  }

  function to(bar, pill, target, from) {
    var L = live.get(bar);
    if (calm()) { if (L) end(L); return; }
    var goal = boxIn(bar, target || pill);
    if (!goal.w) { if (L) end(L); return; }
    if (!L) {
      var a = from && boxIn(bar, from);
      if (a && a.w && Math.abs(a.x - goal.x) < 1 && Math.abs(a.w - goal.w) < 1) return;
      L = make(bar, pill, from);
    } else if (L.finger === null && Math.abs(L.goal.x - goal.x) > 1) L.age = 0;
    // let go of: the lens starts to settle at once
    if (L.finger !== null) { L.finger = null; L.next = undefined; L.age = HANG; }
    L.goal = goal;
  }

  // next(t): the middle of the lens at frame time t; goal: the item under the finger
  function drag(bar, pill, next, item) {
    var L = live.get(bar) || make(bar, pill);
    if (L.next === undefined) { L.next = next; L.still = calm(); L.off = [L.x[0] - next(performance.now()), 0]; L.finger = L.x[0] - L.off[0]; }
    var b = boxIn(bar, item);
    L.goal = { x: b.x, y: L.y, w: b.w, h: L.h };
  }

  addEventListener("resize", function () { document.querySelectorAll(".lensing").forEach(function (b) { var L = live.get(b); if (L) end(L); }); });
  window.GQLens = { to: to, drag: drag };
})();
