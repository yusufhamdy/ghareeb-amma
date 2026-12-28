/* GQ_THEME:begin - the theme definitions: palettes (names, light/dark colours, swatch gradient), picker order, default, migration of
   saved settings, and the continuous glass mapping. Identical copies live in the public folder: index.html (inline),
   theme-boot.js and theme.js; test/theme-copies.test.js fails if any copy differs. ASCII-only. */
var GQ_THEME = (function () {
  // [background, accent, glow 1, glow 2] per mode (each palette keeps one hue family in light and dark); sw: the
  // picker swatch, a 135deg gradient [start, end], the same in light and dark. neo's night is the old site's default
  // night (palette "def" before 2026-10-28), unchanged.
  var PAL = {
    neo: { n: "\u0641\u064a\u0631\u0648\u0632\u064a", l: ["#EEF3F6", "#0B6E8A", "#72CFF0", "#8FE6DA"], d: ["#0A0E1F", "#9FB4FF", "#4B5BDB", "#2FB5A8"], sw: ["#0B6E8A", "#9FB4FF"] },
    gold: { n: "\u0630\u0647\u0628\u064a", l: ["#F4EDD8", "#7A5412", "#E3C94F", "#E2CC8E"], d: ["#14100A", "#F0CD78", "#B9862A", "#7C5A24"], sw: ["#B59045", "#F0CD78"] },
    def: { n: "\u0632\u0645\u0631\u062f\u064a", l: ["#F2F0E8", "#1E6B50", "#8FCBAE", "#EBC98A"], d: ["#07140F", "#8EE6B4", "#1F8A57", "#2C6E44"], sw: ["#56A882", "#8EE6B4"] },
    lav: { n: "\u0628\u0646\u0641\u0633\u062c\u064a", l: ["#F1F0F8", "#4B3CD8", "#B9B4FF", "#8FA8FF"], d: ["#0B0D22", "#B7B2FF", "#5B6CF0", "#C6B8FF"], sw: ["#8177EC", "#B7B2FF"] },
    sun: { n: "\u063a\u0631\u0648\u0628", l: ["#F6EFEA", "#A8381F", "#F2A97B", "#E8B5D6"], d: ["#140A1C", "#FFB38A", "#E0689B", "#F2A97B"], sw: ["#D47654", "#FFB38A"] }
  };
  // DEFAULT: the palette of a first visit (no saved palette), "def" (the green palette) since 2026-11-11; it was neo.
  // A first-visit record carries sv, so migrate() never takes this "def" for the pre-2026-10-28 one.
  var ORDER = ["neo", "gold", "def", "lav", "sun"], DEFAULT = "def", GLASS_DEFAULT = 100, SV = 2;
  // Glass strength 0..100, piecewise-linear through the old site's five levels (0, 25, 50, 75, 100 are exactly levels
  // 1..5): [blur px, saturate %, fill alpha light, fill alpha dark, rim alpha light, rim alpha dark].
  var GL = [[4, 140, 0.88, 0.26, 0.55, 0.10], [12, 160, 0.80, 0.22, 0.63, 0.13], [22, 180, 0.72, 0.18, 0.71, 0.16], [34, 200, 0.64, 0.15, 0.79, 0.19], [48, 220, 0.56, 0.12, 0.87, 0.22]];
  function glass(v, dark) {
    var x = Math.min(100, Math.max(0, +v || 0)) / 25, i = Math.min(3, Math.floor(x)), t = x - i;
    var at = function (k) { return t === 0 ? GL[i][k] : GL[i][k] + (GL[i + 1][k] - GL[i][k]) * t; };
    return { bl: +at(0).toFixed(2) + "px", sat: +at(1).toFixed(1) + "%", gb: +at(dark ? 3 : 2).toFixed(3), gbr: +at(dark ? 5 : 4).toFixed(3) };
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
const GT=GQ_THEME,PAL=Object.fromEntries(GT.ORDER.map(k=>[k,{n:GT.PAL[k].n,l:GT.PAL[k].l,d:GT.PAL[k].d}]));
// no saved choice: light (day) and the default palette (the site itself opens in night)
var ST={mode:"light",pal:GT.DEFAULT,gl:1,rm:false};try{Object.assign(ST,JSON.parse(localStorage.getItem("gq")||"{}"))}catch(e){}
if(ST.pal==="min")ST.pal="def";if(!PAL[ST.pal])ST.pal=GT.DEFAULT;
const isNight=()=>ST.mode==="dark"||(ST.mode==="auto"&&matchMedia("(prefers-color-scheme:dark)").matches);
function theme(){
 const n=isNight(),p=PAL[ST.pal]||PAL[GT.DEFAULT],c=n?p.d:p.l,r=document.documentElement.style,a=[.05,.08,.12][ST.gl],b=[.38,.5,.62][ST.gl];
 const v={"--bg":c[0],"--ac":c[1],"--b1":c[2],"--b2":c[3],"--tx":n?"#ECEFFA":"#1D2B25","--mu":n?"#A3ABC9":"#55645D",
  "--gb":n?`rgba(255,255,255,${a})`:`rgba(255,255,255,${b})`,"--gbr":n?"rgba(255,255,255,.22)":"rgba(255,255,255,.85)",
  "--btf":n?c[0]:"#FFFFFF","--ln":n?"rgba(255,255,255,.12)":"rgba(29,43,37,.12)","--ring":n?"rgba(255,255,255,.16)":"rgba(29,43,37,.14)",
  "--sh":n?"rgba(18,24,44,.88)":"rgba(250,248,242,.9)","--dg":n?"#ff9a86":"#b8402c","--bl":[10,22,34][ST.gl]+"px"};
 for(const k in v)r.setProperty(k,v[k]);
 document.body.classList.toggle("rm",ST.rm||matchMedia("(prefers-reduced-motion:reduce)").matches);
 // .dk: night as painted (the saved mode, or the device when it is auto); the admin's own night colours follow it
 document.documentElement.classList.toggle("dk",n);
 const m=document.querySelector('meta[name="theme-color"]');if(m)m.content=c[0];
}
theme();matchMedia("(prefers-color-scheme:dark)").addEventListener("change",theme);
