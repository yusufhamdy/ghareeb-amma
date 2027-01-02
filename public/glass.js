/*
 * glass.js - liquid glass. Every glass surface (.g) is a translucent gradient with a bright rim (the stylesheet). What
 * is behind it is treated in one of three ways:
 *   Chromium              refraction at the edge: a displacement map drawn once per size, used as an SVG backdrop filter
 *   Safari, iOS, Firefox  the stylesheet's blur and saturation (they accept url() in backdrop-filter but ignore it)
 *   no support, or a weak device (html.gsolid)  a nearly solid fill
 * Only surfaces with data-gl="edge,strength,blur" refract (edge: how far in from the border, px). The glass strength
 * setting scales the refraction through --gk. ASCII-ONLY.
 */
(function () {
  "use strict";
  var root = document.documentElement, ua = navigator.userAgent;
  var chromium = /Chrom(e|ium)\//.test(ua) && window.CSS && CSS.supports("backdrop-filter", "url(#a)");
  var weak = navigator.deviceMemory <= 2 || navigator.hardwareConcurrency <= 2;
  if (weak) root.classList.add("gsolid");
  if (!chromium || weak || navigator.deviceMemory < 4 || !window.ResizeObserver) return;

  var NS = "http://www.w3.org/2000/svg", defs = null, made = {}, count = 0;

  // The displacement map of a rounded box: red and green hold how far each pixel near the border looks outward. Half
  // the size is enough, the filter scales it smoothly. cut: nothing outside the box (it lies over another map).
  function map(w, h, r, edge, cut) {
    var c = document.createElement("canvas");
    w = Math.ceil(w / 2); h = Math.ceil(h / 2); r /= 2; edge /= 2;
    c.width = w; c.height = h;
    var x = c.getContext("2d"), img = x.createImageData(w, h), d = img.data;
    for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) {
      var px = i + 0.5 - w / 2, py = j + 0.5 - h / 2, qx = Math.abs(px) - w / 2 + r, qy = Math.abs(py) - h / 2 + r;
      var out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)), depth = -(out + Math.min(Math.max(qx, qy), 0) - r), nx = 0, ny = 0;
      if (qx > 0 && qy > 0) { nx = qx / out * Math.sign(px); ny = qy / out * Math.sign(py); }
      else if (qx > qy) nx = Math.sign(px);
      else ny = Math.sign(py);
      var t = Math.max(0, 1 - depth / edge), bend = 1 - Math.sqrt(Math.max(0, 1 - t * t)), k = (j * w + i) * 4;
      d[k] = 128 - nx * bend * 127; d[k + 1] = 128 - ny * bend * 127; d[k + 2] = 128; d[k + 3] = cut ? 255 * Math.min(1, Math.max(0, depth)) : 255;
    }
    x.putImageData(img, 0, 0);
    return c.toDataURL();
  }
  window.glassMap = map; // nav-glass.js builds the bottom bar's refraction from it

  function filter(w, h, r, edge, scale, blur) {
    var key = [w, h, r, edge, scale, blur].join("_");
    if (made[key]) return made[key];
    if (!defs) {
      defs = document.createElementNS(NS, "svg");
      defs.setAttribute("aria-hidden", "true");
      defs.setAttribute("width", "0");
      defs.setAttribute("height", "0");
      defs.style.position = "absolute";
      document.body.appendChild(defs);
    }
    var id = "gl" + count++, box = ' x="0" y="0" width="' + w + '" height="' + h + '"';
    defs.insertAdjacentHTML("beforeend", '<filter id="' + id + '"' + box + ' filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">' +
      '<feGaussianBlur in="SourceGraphic" stdDeviation="' + blur + '" result="s"/><feImage href="' + map(w, h, r, edge) + '"' + box + ' result="m"/>' +
      '<feDisplacementMap in="s" in2="m" scale="' + scale + '" xChannelSelector="R" yChannelSelector="G"/></filter>');
    return (made[key] = id);
  }

  // what a surface needs, read before anything is written: each read after a write would lay the page out again
  function look(el) {
    var w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h) return null;
    var a = el.getAttribute("data-gl").split(","), cs = getComputedStyle(el), k = parseFloat(cs.getPropertyValue("--gk")) || 1;
    var r = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, h / 2, w / 2), edge = Math.min(+a[0] || 26, h / 2);
    return function () {
      var id = filter(w, h, r, edge, Math.round((+a[1] || 70) * k), +((+a[2] || 3) * k).toFixed(1));
      el.style.backdropFilter = "url(#" + id + ") saturate(1.18)";
    };
  }

  var queue = new Set(), writes = [], frame = 0;
  // one surface a frame; until its turn it has the stylesheet's plain blur
  function step() {
    frame = 0;
    if (queue.size) {
      var found = Array.from(queue).filter(function (e) { return e.isConnected; }).map(look).filter(Boolean);
      queue.clear();
      writes = writes.concat(found);
    }
    if (writes.length) writes.shift()();
    if (writes.length) frame = requestAnimationFrame(step);
  }
  function later(el) {
    queue.add(el);
    if (!frame) frame = requestAnimationFrame(step);
  }
  var sizes = new ResizeObserver(function (es) { es.forEach(function (e) { later(e.target); }); });
  function scan(n) {
    if (n.nodeType !== 1) return;
    if (n.hasAttribute("data-gl")) sizes.observe(n);
    n.querySelectorAll("[data-gl]").forEach(function (e) { sizes.observe(e); });
  }
  function start() {
    scan(document.body);
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        m.addedNodes.forEach(scan);
        m.removedNodes.forEach(function (n) {
          if (n.nodeType === 1) [n].concat(Array.from(n.querySelectorAll("[data-gl]"))).forEach(function (e) { sizes.unobserve(e); });
        });
      });
    }).observe(document.body, { childList: true, subtree: true });
  }
  // the glass strength changed: every surface again
  window.addEventListener("gq-glass", function () { document.querySelectorAll("[data-gl]").forEach(later); });
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
