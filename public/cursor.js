/*
 * cursor.js - the site's mouse pointer: a small dot in the theme colour (a ring around it over links and buttons) with
 * a soft halo that follows it. The dot is a normal CSS cursor image, so it never lags behind the hand and also shows
 * over dialogs. Only with a mouse; text fields keep the normal text cursor; the halo is off when motion is reduced.
 * The styles are in index.html (.halo and --cur, --curp).
 */
(function () {
  "use strict";
  if (!matchMedia("(hover:hover) and (pointer:fine)").matches || matchMedia("(forced-colors:active)").matches) return;
  var root = document.documentElement, body = document.body, still = matchMedia("(prefers-reduced-motion:reduce)");
  var halo = document.createElement("div"), x = 0, y = 0, hx = 0, hy = 0, frame = 0, drawn = "";
  halo.className = "halo";
  halo.setAttribute("aria-hidden", "true");
  body.appendChild(halo);

  function image(shape) {
    return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32">' + shape + "</svg>") + '") 16 16,';
  }
  // the pointer in the colours of the current theme; the edge keeps it visible on a button of the same colour
  function draw() {
    var cs = getComputedStyle(root), ink = cs.getPropertyValue("--ac").trim(), edge = cs.getPropertyValue("--bg").trim();
    if (drawn === ink + edge) return;
    drawn = ink + edge;
    var dot = function (r) { return '<circle cx="16" cy="16" r="' + r + '" fill="' + ink + '" stroke="' + edge + '" stroke-width="1.5"/>'; };
    var ring = function (color, width) { return '<circle cx="16" cy="16" r="12" fill="none" stroke="' + color + '" stroke-width="' + width + '"/>'; };
    body.style.setProperty("--cur", image(dot(6)) + "auto");
    body.style.setProperty("--curp", image(ring(edge, 4) + ring(ink, 2) + dot(3)) + "pointer");
  }
  function follow() {
    hx += (x - hx) * 0.16;
    hy += (y - hy) * 0.16;
    halo.style.transform = "translate3d(" + hx + "px," + hy + "px,0)";
    frame = Math.abs(x - hx) + Math.abs(y - hy) > 0.5 ? requestAnimationFrame(follow) : 0;
  }
  function hide() { halo.classList.remove("on", "over"); }

  addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse" || still.matches || root.classList.contains("cm")) return hide();
    x = e.clientX;
    y = e.clientY;
    if (!halo.classList.contains("on")) { hx = x; hy = y; halo.classList.add("on"); }
    halo.classList.toggle("over", !!(e.target.closest && e.target.closest("a,button,label,summary,[role=button]")));
    if (!frame) frame = requestAnimationFrame(follow);
  }, { passive: true });
  root.addEventListener("pointerleave", hide);

  draw();
  new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ["class", "style"] });
})();
