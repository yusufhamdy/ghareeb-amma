/* Shared synchronous theme bootstrap for the static pages.
 *
 * GQ_THEME holds the theme definitions (palettes, picker order, default, migration, glass mapping); the same block is
 * copied verbatim into index.html and theme.js and test/theme-copies.test.js keeps the copies identical. The bootstrap
 * mirrors the app's own applySet(): it reads the saved "gq-set" record and applies the mode, palette, glass strength
 * and style (glass/shade) to <html> before first paint, so a stored theme never flashes. It also mirrors the app's
 * shade variables (--tc/--sf/--sbd/--ln) and the .cm class used by the reduced-motion rules, plus the .dk dark-mode
 * marker used by the word pages' chips. ASCII-only: it holds hex colours and logic; the palette names are escapes.
 */
(function () {
  /* GQ_THEME:begin - the theme definitions: palettes (names, light/dark colours, swatch gradient), picker order, default, migration of
     saved settings, and the continuous glass mapping. Identical copies live in index.html (inline) and theme-boot.js; the
     admin's theme.js has the same names, order and migration with its own colours and glass (the admin keeps its look).
     test/theme-copies.test.js checks both. ASCII-only. */
  var GQ_THEME = (function () {
    // [background, accent, glow 1, glow 2] per mode. The background is the same in every palette; a palette drives the
    // accent and the glows. sw: the picker swatch, a 135deg gradient [start, end], the same in light and dark.
    var DAY = "#F4F2EC", NIGHT = "#0A0E1D";
    var PAL = {
      neo: { n: "\u0641\u064a\u0631\u0648\u0632\u064a", l: [DAY, "#0B6E8A", "#C2E1EA", "#DDEFE6"], d: [NIGHT, "#9FB4FF", "#24508A", "#1B6670"], sw: ["#0B6E8A", "#9FB4FF"] },
      gold: { n: "\u0630\u0647\u0628\u064a", l: [DAY, "#7A5412", "#F0E2B4", "#F1E3CC"], d: [NIGHT, "#F0CD78", "#5A431A", "#3E3420"], sw: ["#B59045", "#F0CD78"] },
      def: { n: "\u0632\u0645\u0631\u062f\u064a", l: [DAY, "#1E6B50", "#C6E2D3", "#F3E6CC"], d: [NIGHT, "#8EE6B4", "#1B5A45", "#1C5A63"], sw: ["#56A882", "#8EE6B4"] },
      lav: { n: "\u0628\u0646\u0641\u0633\u062c\u064a", l: [DAY, "#4B3CD8", "#DAD7F8", "#D3DDF8"], d: [NIGHT, "#B7B2FF", "#3A3F8F", "#4A3F78"], sw: ["#8177EC", "#B7B2FF"] },
      sun: { n: "\u063a\u0631\u0648\u0628", l: [DAY, "#A8381F", "#F6D9C6", "#F1DCE8"], d: [NIGHT, "#FFB38A", "#6B2F52", "#6A4229"], sw: ["#D47654", "#FFB38A"] }
    };
    // DEFAULT: the palette of a first visit (no saved palette), "neo" (turquoise).
    // A first-visit record carries sv, so migrate() never touches it.
    var ORDER = ["neo", "gold", "def", "lav", "sun"], DEFAULT = "neo", GLASS_DEFAULT = 100, SV = 2;
    // Glass strength 0..100, piecewise-linear through five levels (0, 25, 50, 75, 100); 50 is the approved look, less is
    // more solid and more is clearer: [blur px, saturate %, fill alpha light (middle, edge), fill alpha dark (middle,
    // edge), refraction].
    var GL = [[10, 140, 0.55, 0.78, 0.16, 0.24, 0.5], [14, 150, 0.30, 0.58, 0.10, 0.16, 0.75], [17, 160, 0.14, 0.40, 0.055, 0.10, 1], [20, 170, 0.09, 0.30, 0.04, 0.075, 1.25], [24, 180, 0.05, 0.20, 0.025, 0.05, 1.5]];
    function glass(v, dark) {
      var x = Math.min(100, Math.max(0, +v || 0)) / 25, i = Math.min(3, Math.floor(x)), t = x - i;
      var at = function (k) { return t === 0 ? GL[i][k] : GL[i][k] + (GL[i + 1][k] - GL[i][k]) * t; };
      return { bl: +at(0).toFixed(2) + "px", sat: +at(1).toFixed(1) + "%", g1: +at(dark ? 4 : 2).toFixed(3), g2: +at(dark ? 5 : 3).toFixed(3), gk: +at(6).toFixed(3) };
    }
    // Settings version (sv): records saved before 2026-10-28 have none. Then "def" was the default palette (blue at
    // night), which became neo; "def" is now the green palette. upgrade(saved) returns the saved record moved to the
    // current version (a saved "def" becomes "neo", once), or null when there is nothing to change: no record, or one
    // already at version SV (so a "def" chosen after the release stays green).
    function upgrade(saved) {
      if (!saved || typeof saved !== "object" || !Object.keys(saved).length || saved.sv >= SV) return null;
      var out = {};
      for (var k in saved) out[k] = saved[k];
      if (out.pal === "def") out.pal = "neo";
      out.sv = SV;
      return out;
    }
    // Settings in use: the version upgrade first, then "min" (removed) becomes the green palette and an unknown or
    // missing palette the default; glass strength moves to 0..100 (gv 3) from the 1..5 scale (gv 2) or the older 0/1/2
    // scale. Every record gets sv, so whatever is saved from it is never upgraded again.
    function migrate(s) {
      if (!(s.sv >= SV)) { if (s.pal === "def") s.pal = "neo"; s.sv = SV; }
      if (s.pal === "min") s.pal = "def";
      if (!PAL[s.pal]) s.pal = DEFAULT;
      if (s.gv !== 3) {
        var g = s.gl;
        if (s.gv !== 2) g = g === 0 ? 1 : g === 1 ? 3 : g === 2 ? 5 : (g >= 1 && g <= 5 ? g : 3);
        else if (!(g >= 1 && g <= 5)) g = 3;
        s.gl = Math.round((g - 1) * 25);
        s.gv = 3;
      }
      if (!(s.gl >= 0 && s.gl <= 100)) s.gl = GLASS_DEFAULT;
      return s;
    }
    return { PAL: PAL, ORDER: ORDER, DEFAULT: DEFAULT, GLASS_DEFAULT: GLASS_DEFAULT, SV: SV, glass: glass, upgrade: upgrade, migrate: migrate };
  })();
  /* GQ_THEME:end */
  var PAL = GQ_THEME.PAL, DEFAULT = GQ_THEME.DEFAULT, GLASS_DEFAULT = GQ_THEME.GLASS_DEFAULT, glass = GQ_THEME.glass, migrate = GQ_THEME.migrate;

  function rgba(h, a) {
    h = h.replace("#", "");
    if (h.length === 3) h = h.replace(/./g, function (x) { return x + x; });
    var n = parseInt(h, 16);
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }
  // a first visit (no saved choice): the clearest glass, night and the turquoise palette; a saved mode or palette always wins
  var set = { mode: "dark", pal: DEFAULT, sv: GQ_THEME.SV, gl: GLASS_DEFAULT, gv: 3, cm: false, style: "glass" };
  var hasCm = false, hasGl = false;
  try {
    var saved = JSON.parse(localStorage.getItem("gq-set") || "{}");
    // a record saved before the settings version: moved to it once, and saved back (GQ_THEME.upgrade)
    var up = GQ_THEME.upgrade(saved);
    if (up) { saved = up; localStorage.setItem("gq-set", JSON.stringify(up)); }
    for (var k in saved) { if (saved[k] !== undefined) set[k] = saved[k]; }
    hasCm = saved.cm !== undefined;
    hasGl = saved.gl !== undefined;
    if (!hasGl) set.gv = 3;
  } catch (e) {}
  // K3: on the first visit (no saved choice) stop-motion follows the device's
  // prefers-reduced-motion; once toggled, the saved choice always wins.
  if (!hasCm) set.cm = matchMedia("(prefers-reduced-motion:reduce)").matches;
  migrate(set);
  function apply() {
    var dark = set.mode === "dark" || (set.mode === "auto" && matchMedia("(prefers-color-scheme:dark)").matches);
    var p = PAL[set.pal] || PAL[DEFAULT];
    var c = dark ? p.d : p.l;
    var gl = glass(set.gl, dark);
    var r = document.documentElement.style;
    r.setProperty("--bg", c[0]); r.setProperty("--ac", c[1]); r.setProperty("--b1", c[2]); r.setProperty("--b2", c[3]);
    r.setProperty("--tx", dark ? "#ECEFFA" : "#1D2B25");
    r.setProperty("--mu", dark ? "#A3ABC9" : "#55645D");
    r.setProperty("--g1", rgba("#ffffff", gl.g1));
    r.setProperty("--g2", rgba("#ffffff", gl.g2));
    r.setProperty("--gk", gl.gk);
    r.setProperty("--sat", gl.sat);
    r.setProperty("--bl", gl.bl);
    r.setProperty("--btf", dark ? c[0] : "#fff");
    r.setProperty("--ln", dark ? "rgba(255,255,255,.12)" : "rgba(29,43,37,.12)");
    document.documentElement.classList.toggle("cm", !!set.cm);
    // .dk marks night: the stylesheet's own night values; set here, before first paint
    document.documentElement.classList.toggle("dk", dark);
    document.documentElement.dataset.pal = set.pal;
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = c[0];
  }
  // the admin's day / night button: the choice is saved in the same record, so the site follows it on this device
  window.gqMode = function (mode) {
    set.mode = mode;
    try {
      var rec = JSON.parse(localStorage.getItem("gq-set") || "{}");
      rec.mode = mode; rec.sv = GQ_THEME.SV;
      localStorage.setItem("gq-set", JSON.stringify(rec));
    } catch (e) {}
    apply();
  };
  apply();
  try { matchMedia("(prefers-color-scheme:dark)").addEventListener("change", apply); } catch (e) {}

  // Icon motion (the "all surahs" book): hover and focus-visible run it from the stylesheet; a press (pointer, Enter or
  // Space) replays it once through .imp, the same as the app. .imp is dropped once the motion is over and the control
  // is neither hovered nor focused.
  var hv = matchMedia("(hover:hover)");
  function drop(c) {
    if (c._imt || (hv.matches && c.matches(":hover")) || c.matches(":focus-visible")) return;
    c.classList.remove("imp");
  }
  function press(e) {
    var c = e.target.closest && e.target.closest("a,button");
    if (!c || !c.querySelector("svg.im") || c.disabled || c.getAttribute("aria-disabled") === "true") return;
    c.classList.remove("imp"); void c.offsetWidth; c.classList.add("imp");
    clearTimeout(c._imt);
    c._imt = setTimeout(function () { c._imt = 0; drop(c); }, 600);
  }
  function out(e) {
    var c = e.target.closest && e.target.closest(".imp");
    if (c) setTimeout(function () { drop(c); }, 0);
  }
  addEventListener("pointerdown", press, true);
  addEventListener("keydown", function (e) { if (!e.repeat && (e.key === "Enter" || e.key === " ")) press(e); }, true);
  addEventListener("mouseout", out, true);
  addEventListener("focusout", out, true);
})();
