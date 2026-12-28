/*
 * cursor.js - the site's mouse pointer: a rounded arrow in the colour of the text with a small, faint halo around it. The
 * arrow is a normal CSS cursor image, so it never lags behind the hand. Over links and buttons it turns into a
 * see-through arrow that inverts the colours under it (.inv): a cursor image cannot blend with the page, so that one is
 * an element. Over a modal dialog, which covers every element, and with reduced motion the image stays, in the theme
 * colour. Only with a mouse; text fields keep the normal text cursor. The styles are in index.html.
 */
(function () {
  "use strict";
  if (!matchMedia("(hover:hover) and (pointer:fine)").matches || matchMedia("(forced-colors:active)").matches) return;
  var root = document.documentElement, body = document.body, still = matchMedia("(prefers-reduced-motion:reduce)");
  var PRESS = ":is(a,button,label,summary,[role=button],.cd,input[type=range]):not(:disabled,[aria-disabled=true])";
  var halo = document.createElement("div"), inv = document.createElement("div"), x = 0, y = 0, hx = 0, hy = 0, frame = 0, last = 0, drawn = "";
  halo.className = "halo";
  halo.setAttribute("aria-hidden", "true");
  body.appendChild(halo);
  inv.className = /Chrom(e|ium)\//.test(navigator.userAgent) ? "inv" : "inv blend";
  inv.setAttribute("aria-hidden", "true");
  inv.appendChild(document.createElement("i"));
  body.appendChild(inv);

  function arrow(color) {
    return '<path d="M6 6L23.500 12.600L15.800 15.800L12.600 23.500Z" fill="' + color + '" stroke="' + color + '" stroke-width="3" stroke-linejoin="round"/>';
  }
  function image(shape) {
    return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">' + shape + "</svg>") + '") 5 5,';
  }
  // the pointer in the colours of the current theme; the thin edge keeps it visible on any colour
  function draw() {
    var cs = getComputedStyle(root), link = cs.getPropertyValue("--ac").trim(), text = cs.getPropertyValue("--tx").trim(), edge = cs.getPropertyValue("--bg").trim();
    if (drawn === link + text + edge) return;
    drawn = link + text + edge;
    var edged = function (color) { return arrow(edge).replace('stroke-width="3"', 'stroke-width="6"') + arrow(color); };
    body.style.setProperty("--cur", image(edged(text)) + "auto");
    body.style.setProperty("--curp", image(edged(link)) + "pointer");
  }
  // the same speed on every screen: the distance left shrinks with time, not with the number of frames
  function follow(now) {
    var part = 1 - Math.exp(-Math.min(now - last, 50) / 9);
    last = now;
    hx += (x - hx) * part;
    hy += (y - hy) * part;
    halo.style.transform = "translate3d(" + hx + "px," + hy + "px,0)";
    frame = Math.abs(x - hx) + Math.abs(y - hy) > 0.3 ? requestAnimationFrame(follow) : 0;
  }
  function hide() { halo.classList.remove("on"); body.classList.remove("inverted"); }
  function invert(target) {
    var over = !!(target.closest && target.closest(PRESS) && !target.closest("dialog"));
    if (over !== body.classList.contains("inverted")) body.classList.toggle("inverted", over);
  }

  function move(e) {
    if (e.pointerType !== "mouse" || still.matches || root.classList.contains("cm")) return hide();
    x = e.clientX;
    y = e.clientY;
    if (!halo.classList.contains("on")) { hx = x; hy = y; halo.classList.add("on"); }
    inv.style.transform = "translate3d(" + x + "px," + y + "px,0)";
    invert(e.target);
    if (!frame) { last = performance.now() - 8; frame = requestAnimationFrame(follow); }
  }
  addEventListener("pointermove", move, { passive: true });
  // the page can also move under a mouse that stands still
  addEventListener("pointerover", move, { passive: true });
  root.addEventListener("pointerleave", hide);

  draw();
  new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ["class", "style"] });
})();
