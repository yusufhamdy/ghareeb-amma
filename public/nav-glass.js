/*
 * nav-glass.js - the bottom bar (phone, tablet) as one piece of liquid glass, like WhatsApp's on iOS 26.
 *
 * The bar never moves and never changes size. At rest the chosen tab is a lighter patch inside the glass. While a finger
 * is on the bar, and while the patch travels, the patch is a clear lens that reaches SWELL px over the top and the
 * bottom of the bar. The bar and the lens are cut from the same glass and share one outline: the bar's edge stops where
 * the lens begins. The bar brightens a little, and what lies under the lens bends:
 *   icons   their lines are redrawn point by point through the lens, so they stretch in every browser, Safari included
 *   labels  stretch and lean with the lens (text cannot be bent point by point)
 *   page    the edge of the lens refracts the page behind the bar (Chromium only, see glass.js)
 * Glass bends blue more than red. So each of these is taken apart into its red, green and blue, each part goes through
 * the lens with its own strength, and the three are put together again: where the lens does not bend, they give the
 * first colour back, and where it bends the colours part. The faster the lens moves, the further they part.
 * The place of the lens is the place of .ind, which liquidDrag() and
 * pillMove() move; .ind itself is not drawn here. Calm motion and reduced motion: the patch only. ASCII-ONLY.
 */
(function () {
  "use strict";
  var nv = document.getElementById("nv");
  if (!nv || !window.ResizeObserver || !window.CSS || !CSS.supports("clip-path", 'path("M0 0L1 1")')) return;

  var PAD = 16;        // room around the bar for the lens to reach into
  var SWELL = 6, WIDER = 0.1;
  var ZOOM = 0.15, BEND = 0.9, PULL = 9;
  var SPLIT = 0.17;    // how much more blue bends than green, and green than red
  var NARROW = 45;     // half the width up to which that grows with the lens: on a tablet the colours part no further
  var BLEED = 0.38;    // how much of red and blue stays with green, as the bands of real light overlap: soft colours
  var TINGE = 0.2;     // and how much of green goes to each of them: orange and sky at the edges, not red and blue
  var DEEP = 150;      // the page lies deeper under the glass than the icons, so its colours part further
  var HUES = [-1, 0, 1]; // red, green, blue
  var NS = "http://www.w3.org/2000/svg";
  var phone = matchMedia("(max-width:1023px)"), still = matchMedia("(prefers-reduced-motion:reduce)");
  var glass, art, parts, size, tabs = null, lens = null;
  var p = 0, speed = 0, held = false, last = 0, was = null, drift = 0, split = 0, loop = 0, warm = false, warming = false;

  function calm() { return still.matches || document.body.classList.contains("cm"); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function soft(a, b, x) { var k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); }
  function make(tag, attrs, box) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (box) box.appendChild(e);
    return e;
  }

  // the glass and its light, behind the tabs
  function build() {
    glass = document.createElement("i");
    glass.className = "g gls";
    art = make("svg", { "class": "glv", "aria-hidden": "true" });
    var defs = make("defs", {}, art), rim = make("linearGradient", { id: "nvr", gradientUnits: "userSpaceOnUse" }, defs), light = make("linearGradient", { id: "nvl" }, defs);
    [[0, "e"], [0.28, "a"], [0.5, "b"], [0.74, "c"], [1, "e"]].forEach(function (s) { make("stop", { offset: s[0], "class": "nr-" + s[1] }, rim); });
    parts = { rim: rim, stops: [0, 0.24, 0.5, 0.76, 1].map(function (o) { return make("stop", { offset: o, "class": "nl" }, light); }) };
    parts.glow = make("path", { "class": "nglow" }, art);
    parts.patch = make("rect", { "class": "npatch", fill: "url(#nvl)" }, art);
    // the light the moving lens gathers on one side; its colours come from spectrum()
    parts.light = make("radialGradient", { id: "nvs" }, defs);
    parts.hues = Array.from({ length: 15 }, function (_, i) { return make("stop", { offset: (0.58 + i * 0.03).toFixed(2), "stop-opacity": 0 }, parts.light); });
    parts.fade = make("linearGradient", { id: "nvf" }, defs);
    [0, 0.45, 1].forEach(function (o, i) { make("stop", { offset: o, "stop-color": "#fff", "stop-opacity": i === 2 ? 1 : 0 }, parts.fade); });
    make("rect", { width: 1, height: 1, fill: "url(#nvf)" }, make("mask", { id: "nvh", maskContentUnits: "objectBoundingBox" }, defs));
    parts.spectrum = make("rect", { "class": "nspec", fill: "url(#nvs)", mask: "url(#nvh)" }, art);
    // one outline for both: the bar's edge without what the lens covers, and the lens's without what is inside the bar
    parts.inBar = hole("nvb", defs);
    parts.inLens = hole("nvn", defs);
    parts.bar = edge("nvn");
    parts.lens = edge("nvb");
    nv.insertBefore(art, nv.firstChild);
    nv.insertBefore(glass, art);
  }

  function hole(id, defs) {
    var m = make("mask", { id: id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: "100%", height: "100%" }, defs);
    make("rect", { width: "100%", height: "100%", fill: "#fff" }, m);
    return make("path", { "class": "nhole" }, m);
  }
  function edge(mask) {
    var g = make("g", { mask: "url(#" + mask + ")" }, art);
    return [make("path", { "class": "nedge" }, g), make("path", { "class": "nline", stroke: "url(#nvr)" }, g)];
  }

  // a rounded pill around a centre
  function pill(x, y, w, h) {
    var r = Math.min(w, h), n = function (v) { return v.toFixed(2); }, arc = "A" + n(r) + " " + n(r) + " 0 0 1 ";
    return "M" + n(x - w + r) + " " + n(y - h) + "H" + n(x + w - r) + arc + n(x + w) + " " + n(y - h + r) + "V" + n(y + h - r) + arc + n(x + w - r) + " " + n(y + h) +
      "H" + n(x - w + r) + arc + n(x - w) + " " + n(y + h - r) + "V" + n(y - h + r) + arc + n(x - w + r) + " " + n(y - h) + "Z";
  }

  // Each icon as points, in the bar's pixels
  function trace(el, box, k) {
    var d = el.getAttribute("d"), probe = make("path", {});
    var lines = d.match(/M[^M]+/g).map(function (one) {
      probe.setAttribute("d", one);
      var len = probe.getTotalLength(), n = Math.max(1, Math.ceil(len / 0.45)), pts = [];
      for (var i = 0; i <= n; i++) { var q = probe.getPointAtLength(len * i / n); pts.push(box.x + q.x * k, box.y + q.y * k); }
      return { pts: pts, end: /z\s*$/i.test(one) ? "Z" : "" };
    });
    return { el: el, d: d, lines: lines, bent: false };
  }
  function readTabs() {
    var bar = nv.getBoundingClientRect();
    tabs = Array.from(nv.querySelectorAll(".t")).map(function (t) {
      var svg = t.querySelector("svg"), r = svg.getBoundingClientRect(), k = r.width / 24, box = { x: r.left - bar.left, y: r.top - bar.top };
      var label = t.querySelector("span"), l = label.getBoundingClientRect();
      return { el: t, svg: svg, box: box, k: k, label: label, x: l.left - bar.left + l.width / 2, y: l.top - bar.top + l.height / 2, bent: false,
        shapes: Array.from(svg.querySelectorAll("path")).map(function (e) { return trace(e, box, k); }) };
    });
  }

  // how far the lens moves a point of the bar: larger in the middle, squeezed at the edge, pulled along with the movement
  function shift(x, y) {
    var dx = x - lens.x, dy = y - lens.y, r = Math.sqrt(dx * dx / (lens.w * lens.w) + dy * dy / (lens.h * lens.h));
    if (r >= 1) return [0, 0];
    var k = p * (ZOOM * (1 - r * r) + BEND * r * r * r * (1 - r)), s = 1 - r * r;
    return [dx * k + drift * p * s * s, dy * k];
  }
  function bendTabs() {
    var near = tabs.filter(function (t) { return warming || p > 0.004 && Math.abs(t.x - lens.x) < lens.w + 40; });
    var inks = near.map(function (t) { return getComputedStyle(t.el).color; });
    tabs.forEach(function (t) { if (t.hues && near.indexOf(t) < 0) join(t); });
    near.forEach(function (t, i) {
      if (!t.hues) part(t);
      bendIcon(t);
      bendLabel(t);
      if (t.ink === inks[i]) return;
      t.ink = inks[i];
      channels(t.ink).forEach(function (color, c) { t.hues[c].g.style.color = color; t.label.style.setProperty("--c" + c, color); });
    });
  }
  // A colour as its red, green and blue parts. On a dark page they are screened and on a light one multiplied, and both
  // give exactly the colour back where the three lie on each other.
  function channels(color) {
    var v = rgb(color).map(function (n) { return n / 255; });
    var dark = document.documentElement.classList.contains("dk");
    return HUES.map(function (_, c) {
      return "rgb(" + v.map(function (n, i) {
        var part = i === 1 ? (c === 1 ? 1 - 2 * TINGE : TINGE) : c === 1 ? BLEED : i === c ? 1 - BLEED : 0;
        return Math.round(255 * (dark ? 1 - Math.pow(1 - n, part) : Math.pow(n, part)));
      }).join() + ")";
    });
  }
  // the browser writes a colour in several ways (rgb, color, and oklab while it changes): one painted pixel reads them all
  var pixel = null;
  function rgb(color) {
    if (!pixel) {
      var canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      pixel = canvas.getContext("2d", { willReadFrequently: true });
    }
    pixel.fillStyle = color;
    pixel.fillRect(0, 0, 1, 1);
    return Array.from(pixel.getImageData(0, 0, 1, 1).data).slice(0, 3);
  }
  function part(t) {
    var box = make("g", { "class": "nhues" }, t.svg);
    t.hues = HUES.map(function () {
      var g = make("g", {}, box);
      return { g: g, paths: t.shapes.map(function (s) { var e = make("path", { "class": s.el.getAttribute("class") || "" }, g); follow(e, s.el); return e; }) };
    });
    t.label.dataset.t = t.label.textContent;
    t.el.classList.add("split");
  }
  // an icon that is playing its little motion goes on from where it is
  function follow(copy, el) {
    var a = el.getAnimations()[0], b = a && copy.getAnimations()[0];
    if (b) b.currentTime = a.currentTime;
  }
  function join(t) {
    t.svg.lastChild.remove();
    t.hues = t.ink = null;
    t.el.classList.remove("split");
    t.label.removeAttribute("data-t");
    t.label.removeAttribute("style");
    t.shapes.forEach(function (s) { s.el.setAttribute("d", s.d); });
  }
  // the tabs are read again after a change of size; an icon that is in its colours then is put together first
  function forget() {
    if (tabs) tabs.forEach(function (t) { if (t.hues) join(t); });
    tabs = null;
  }
  function bendIcon(t) {
    t.shapes.forEach(function (s, n) {
      var d = ["", "", ""];
      s.lines.forEach(function (l) {
        for (var i = 0; i < l.pts.length; i += 2) {
          var m = shift(l.pts[i], l.pts[i + 1]);
          for (var c = 0; c < 3; c++) {
            var k = 1 + HUES[c] * split;
            d[c] += (i ? "L" : "M") + ((l.pts[i] + m[0] * k - t.box.x) / t.k).toFixed(2) + " " + ((l.pts[i + 1] + m[1] * k - t.box.y) / t.k).toFixed(2);
          }
        }
        for (c = 0; c < 3; c++) d[c] += l.end;
      });
      HUES.forEach(function (_, c) { t.hues[c].paths[n].setAttribute("d", d[c]); });
      s.el.setAttribute("d", d[1]); // the fill of the chosen icon
    });
  }
  // text has no points to move: it stretches and leans as a whole (green), red and blue a little less and more than that
  function bendLabel(t) {
    var e = 7, c = shift(t.x, t.y), l = shift(t.x - e, t.y), r = shift(t.x + e, t.y), u = shift(t.x, t.y - e), b = shift(t.x, t.y + e);
    HUES.forEach(function (h, i) {
      var n = h ? h * split : 1, k = n / e / 2;
      t.label.style.setProperty("--m" + i, "matrix(" + [1 + (r[0] - l[0]) * k, (r[1] - l[1]) * k, (b[0] - u[0]) * k, 1 + (b[1] - u[1]) * k, c[0] * n, c[1] * n].map(function (v) { return v.toFixed(4); }).join() + ")");
    });
  }

  // The light in the glass: each colour gathers at its own distance from the middle, on the side the lens moves to.
  // Together they are white; only what is left when they part is drawn.
  function spectrum() {
    var side = drift / PULL;
    parts.light.setAttribute("cx", (0.5 - 0.13 * side).toFixed(4));
    parts.fade.setAttribute("x1", side < 0 ? 1 : 0);
    parts.fade.setAttribute("x2", side < 0 ? 0 : 1);
    parts.hues.forEach(function (stop, i) {
      var r = 0.58 + i * 0.03, v = HUES.map(function (h) { var q = (r - 0.87 - h * split * 0.3) / 0.075; return Math.exp(-q * q); });
      var low = Math.min.apply(null, v), high = Math.max.apply(null, v) - low;
      stop.setAttribute("stop-color", "rgb(" + v.map(function (n) { return Math.round(high ? 255 * (n - low) / high : 255); }).join() + ")");
      stop.setAttribute("stop-opacity", (high * p * side * side).toFixed(3));
    });
  }

  // Chromium: the page behind bends at the edge of the bar and, while it is a lens, at the edge of the lens
  var filter = null;
  function refraction() {
    if (filter) filter.box.remove();
    filter = null;
    if (!window.glassMap) return;
    var cs = getComputedStyle(nv), k = parseFloat(cs.getPropertyValue("--gk")) || 1, w = size.w + 2 * PAD, h = size.h + 2 * PAD;
    var box = make("svg", { width: 0, height: 0, "aria-hidden": "true", style: "position:absolute" }, document.body);
    var f = make("filter", { id: "nvg", x: 0, y: 0, width: w, height: h, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" }, box);
    var lw = Math.round((size.w - 10) / 4 * (1 + WIDER)), lh = Math.round(size.h + 2 * SWELL);
    make("feGaussianBlur", { "in": "SourceGraphic", stdDeviation: (7 * k).toFixed(1), result: "s" }, f);
    make("feFlood", { "flood-color": "rgb(128,128,128)", result: "n" }, f);
    filter = { box: box, bar: make("feImage", { href: window.glassMap(size.w, size.h, size.h / 2, 20, true), preserveAspectRatio: "none", result: "b" }, f),
      lens: make("feImage", { href: window.glassMap(lw, lh, lh / 2, 26, true), preserveAspectRatio: "none", result: "l" }, f) };
    place(filter.bar, PAD, PAD, size.w, size.h);
    filter.fade = make("feFuncA", { type: "linear", slope: 0 }, make("feComponentTransfer", { "in": "l", result: "f" }, f));
    var all = make("feMerge", { result: "m" }, f);
    ["n", "b", "f"].forEach(function (n) { make("feMergeNode", { "in": n }, all); });
    make("feDisplacementMap", { "in": "s", in2: "m", scale: Math.round(44 * k), xChannelSelector: "R", yChannelSelector: "G" }, f);
    glass.style.backdropFilter = "url(#nvg) saturate(1.18)";
    // while it is a lens: the same, then the lens alone moves red one way and blue the other
    var lensOnly = f.cloneNode(true);
    lensOnly.id = "nvp";
    box.appendChild(lensOnly);
    filter.split = lensOnly;
    filter.k = k;
    filter.copy = lensOnly.querySelectorAll("feImage")[1];
    filter.copyFade = lensOnly.querySelector("feFuncA");
    lensOnly.lastChild.setAttribute("result", "g");
    all = make("feMerge", { result: "o" }, lensOnly);
    ["n", "f"].forEach(function (n) { make("feMergeNode", { "in": n }, all); });
    filter.shifts = ["r", "b"].map(function (c) { return make("feDisplacementMap", { "in": "g", in2: "o", scale: 0, xChannelSelector: "R", yChannelSelector: "G", result: c }, lensOnly); });
    ["r", "g", "b"].forEach(function (c, i) {
      make("feColorMatrix", { "in": c, values: [0, 1, 2].map(function (row) { return [0, 1, 2, 3, 4].map(function (col) { return +(row === i && col === i); }).join(" "); }).join(" ") + " 0 0 0 1 0", result: c + "1" }, lensOnly);
    });
    make("feComposite", { "in": "r1", in2: "g1", operator: "arithmetic", k1: 0, k2: 1, k3: 1, k4: 0, result: "rg" }, lensOnly);
    make("feComposite", { "in": "rg", in2: "b1", operator: "arithmetic", k1: 0, k2: 1, k3: 1, k4: 0 }, lensOnly);
  }
  function refract(none) {
    var on = (p > 0 || warming) && !none, image = on ? filter.copy : filter.lens;
    if (on !== filter.on) { filter.on = on; glass.style.backdropFilter = "url(#" + (on ? "nvp" : "nvg") + ") saturate(1.18)"; }
    place(image, PAD + lens.x - lens.w, PAD + lens.y - lens.h, 2 * lens.w, 2 * lens.h);
    (on ? filter.copyFade : filter.fade).setAttribute("slope", on ? p.toFixed(3) : 0);
    if (on) [-1, 1].forEach(function (h, i) { filter.shifts[i].setAttribute("scale", (h * split * DEEP * filter.k).toFixed(2)); });
  }
  function place(e, x, y, w, h) {
    e.setAttribute("x", x.toFixed(1)); e.setAttribute("y", y.toFixed(1));
    e.setAttribute("width", w.toFixed(1)); e.setAttribute("height", h.toFixed(1));
  }

  function draw() {
    var ind = nv.querySelector(".ind"), bar = nv.getBoundingClientRect(), r = ind.getBoundingClientRect(), none = !r.width || nv.classList.contains("none");
    lens = { x: r.left - bar.left + r.width / 2, y: size.h / 2, w: r.width / 2 * (1 + WIDER * p), h: mix(r.height / 2, size.h / 2 + SWELL, p) };
    var x = PAD + lens.x, y = PAD + lens.y, out = none ? "" : pill(x, y, lens.w, lens.h), d = size.pill + out;
    glass.style.clipPath = 'path("' + d + '")';
    parts.glow.setAttribute("d", d);
    parts.inLens.setAttribute("d", out);
    parts.lens[0].setAttribute("d", out);
    parts.lens[1].setAttribute("d", none ? "" : pill(x, y, lens.w - 0.75, lens.h - 0.75));
    place(parts.patch, PAD + lens.x - lens.w, PAD + lens.y - lens.h, 2 * lens.w, 2 * lens.h);
    parts.patch.setAttribute("rx", Math.min(lens.w, lens.h).toFixed(1));
    parts.patch.style.opacity = none ? 0 : "";
    // the middle of the lens is clear, its light gathers at the two ends
    [1.5, 0.75, 0.3, 0.75, 1.5].forEach(function (v, i) { parts.stops[i].setAttribute("stop-opacity", mix(1, v, p).toFixed(3)); });
    art.style.setProperty("--p", p.toFixed(3));
    place(parts.spectrum, PAD + lens.x - lens.w, PAD + lens.y - lens.h, 2 * lens.w, 2 * lens.h);
    parts.spectrum.setAttribute("rx", Math.min(lens.w, lens.h).toFixed(1));
    spectrum();
    if (filter) refract(none);
    if (tabs) bendTabs();
    return lens.x;
  }

  function travelling() {
    var a = nv.querySelector(".ind").getAnimations().find(function (x) { return x.id === "pill" && x.playState === "running"; });
    return a ? a.currentTime / a.effect.getTiming().duration : 1;
  }
  // one frame: how much of a lens the patch is (a spring with no bounce: up in 0.15 s, back in 0.3 s), then the drawing
  function frame() {
    var now = performance.now(), dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000)), way = travelling();
    last = now;
    var goal = !calm() && (held || nv.classList.contains("drag") || way < 0.5) ? 1 : 0, w = goal ? 30 : 19;
    // the exact step of that spring, so a slow frame never makes it shake
    var off = p - goal, n = (speed + w * off) * dt, e = Math.exp(-w * dt);
    speed = (speed - w * n) * e;
    p = Math.min(1, Math.max(0, goal + (off + n) * e));
    if (calm() || !goal && p < 0.004) p = speed = 0;
    var x = draw(), v = was === null ? 0 : (x - was) / dt / 1000;
    was = x;
    drift += (Math.max(-PULL, Math.min(PULL, v * 12)) - drift) * (1 - Math.exp(-dt / 0.05));
    split += (SPLIT * Math.min(1, NARROW / lens.w) * (0.35 + 0.65 * Math.abs(drift) / PULL) - split) * (1 - Math.exp(-dt / 0.09));
    return goal || p > 0 || way < 1;
  }
  function tick() {
    loop = 0;
    // a drag draws the bar in its own frame, right after it has moved the lens
    if (nv.classList.contains("drag") || frame()) loop = requestAnimationFrame(tick);
    else was = null;
  }
  function wake() {
    if (loop || !nv.dataset.lq) return;
    if (!tabs) readTabs();
    last = performance.now();
    loop = requestAnimationFrame(tick);
  }

  function fit() {
    if (!phone.matches || !nv.querySelector(".ind")) { delete nv.dataset.lq; return; }
    if (!glass) build(); else if (!glass.isConnected) { nv.insertBefore(art, nv.firstChild); nv.insertBefore(glass, art); forget(); }
    nv.dataset.lq = warm && !warming ? "ready" : "1";
    var w = nv.offsetWidth, h = nv.offsetHeight;
    if (!w || !h) return;
    if (!size || size.w !== w || size.h !== h) {
      size = { w: w, h: h };
      forget();
      art.setAttribute("viewBox", "0 0 " + (w + 2 * PAD) + " " + (h + 2 * PAD));
      var c = (w + h) / 4, mx = PAD + w / 2, my = PAD + h / 2;
      [["x1", mx - c], ["y1", my - c], ["x2", mx + c], ["y2", my + c]].forEach(function (a) { parts.rim.setAttribute(a[0], a[1]); });
      size.pill = pill(mx, my, w / 2, h / 2);
      parts.inBar.setAttribute("d", size.pill);
      parts.bar[0].setAttribute("d", size.pill);
      parts.bar[1].setAttribute("d", pill(mx, my, w / 2 - 0.75, h / 2 - 0.75));
      refraction();
    }
    draw();
    (window.requestIdleCallback || setTimeout)(prepare);
  }
  // Ahead of the first touch the icons are traced, and everything the lens uses is drawn once with no lens (it looks the
  // same), so the graphics card has it ready and the first touch does not wait for it.
  function prepare() {
    if (!nv.dataset.lq) return;
    if (!tabs) readTabs();
    if (warm || p || calm()) return;
    warm = warming = true;
    draw();
    setTimeout(function () { warming = false; if (nv.dataset.lq) { nv.dataset.lq = "ready"; draw(); } }, 120);
  }

  window.NavGlass = { frame: frame };
  nv.addEventListener("pointerdown", function (e) { if (!e.button && nv.dataset.lq && !nv.classList.contains("none")) { held = true; wake(); } });
  ["pointerup", "pointercancel"].forEach(function (k) { addEventListener(k, function () { held = false; }); });
  // a long touch holds the lens: it does not open the link's menu
  nv.addEventListener("contextmenu", function (e) { if (held) e.preventDefault(); });
  new MutationObserver(function (list) {
    if (list.some(function (m) { return m.type === "childList"; })) fit();
    wake();
  }).observe(nv, { childList: true, attributes: true, attributeFilter: ["style", "class"] });
  new ResizeObserver(fit).observe(nv);
  phone.addEventListener("change", fit);
  addEventListener("gq-glass", function () { if (nv.dataset.lq && size) { refraction(); draw(); } });
  if (document.fonts) document.fonts.ready.then(function () { forget(); fit(); });
  fit();
})();
