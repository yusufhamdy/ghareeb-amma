/*
 * theme-copies.test.js - the theme definitions (GQ_THEME: palette names, light/dark colours and swatch gradients, picker order, default,
 * glass default, migration of saved settings, continuous glass mapping) exist in three copies: inline in
 * public/index.html (the app may not load the static pages' bootstrap), public/theme-boot.js (static pages) and
 * public/theme.js (admin). The two public copies must be identical, as text and in behaviour. The admin keeps its own
 * colours and glass, but its palette names, order, default, swatches and migration must agree with the site's.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const PUBLIC = path.resolve(__dirname, "..", "public");
const FILES = ["index.html", "theme-boot.js", "theme.js"];

// the block between the markers, with the indentation of its first line removed from every line
function block(file) {
  const s = fs.readFileSync(path.join(PUBLIC, file), "utf8");
  const a = s.indexOf("/* GQ_THEME:begin"), b = s.indexOf("/* GQ_THEME:end */");
  assert.ok(a >= 0 && b > a, file + " has the GQ_THEME block");
  assert.strictEqual(s.indexOf("/* GQ_THEME:begin", a + 1), -1, file + " has exactly one GQ_THEME block");
  const lineStart = s.lastIndexOf("\n", a) + 1, indent = s.slice(lineStart, a);
  assert.ok(/^\s*$/.test(indent), file + ": the block starts its own line");
  const text = s.slice(lineStart, b + "/* GQ_THEME:end */".length);
  return text.split("\n").map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l)).join("\n");
}
function load(file) {
  const ctx = {};
  vm.runInNewContext(block(file) + "\nthis.T = GQ_THEME;", ctx);
  return ctx.T;
}

test("theme definitions: the two public copies are identical text, every copy is ASCII-only", () => {
  const [app, boot, admin] = FILES.map(block);
  for (const b of [app, admin]) assert.ok(!/[^\x00-\x7F]/.test(b), "the block is ASCII-only (names as escapes)");
  assert.strictEqual(boot, app, "theme-boot.js differs from index.html");
});

test("theme definitions: the values, and what every copy must agree on", () => {
  const T = FILES.map(load);
  const ref = T[0];
  // the values themselves (so a change has to be made on purpose, in every copy)
  assert.strictEqual(JSON.stringify(ref.ORDER), JSON.stringify(["neo", "gold", "def", "lav", "sun"]));
  assert.strictEqual(ref.DEFAULT, "neo", "a first visit gets the turquoise palette");
  assert.strictEqual(ref.SV, 2);
  assert.strictEqual(ref.GLASS_DEFAULT, 100, "a first visit gets the clearest glass");
  assert.strictEqual(JSON.stringify(ref.ORDER.map((k) => ref.PAL[k].n)), JSON.stringify(["فيروزي", "ذهبي", "زمردي", "بنفسجي", "غروب"]));
  // [background, accent, glow 1, glow 2]: one background per mode, whatever the palette
  assert.strictEqual(JSON.stringify(ref.ORDER.map((k) => ref.PAL[k].l)), JSON.stringify([
    ["#F4F2EC", "#0B6E8A", "#C2E1EA", "#DDEFE6"], ["#F4F2EC", "#7A5412", "#F0E2B4", "#F1E3CC"], ["#F4F2EC", "#1E6B50", "#C6E2D3", "#F3E6CC"],
    ["#F4F2EC", "#4B3CD8", "#DAD7F8", "#D3DDF8"], ["#F4F2EC", "#A8381F", "#F6D9C6", "#F1DCE8"]]));
  assert.strictEqual(JSON.stringify(ref.ORDER.map((k) => ref.PAL[k].d)), JSON.stringify([
    ["#0A0E1D", "#9FB4FF", "#24508A", "#1B6670"], ["#0A0E1D", "#F0CD78", "#5A431A", "#3E3420"], ["#0A0E1D", "#8EE6B4", "#1B5A45", "#1C5A63"],
    ["#0A0E1D", "#B7B2FF", "#3A3F8F", "#4A3F78"], ["#0A0E1D", "#FFB38A", "#6B2F52", "#6A4229"]]));
  // glass: the approved look at 50, clearer above it, more solid below it, clamped outside 0..100
  assert.strictEqual(JSON.stringify([ref.glass(50, false), ref.glass(50, true)]), JSON.stringify([
    { bl: "17px", sat: "160%", g1: 0.14, g2: 0.4, gk: 1 }, { bl: "17px", sat: "160%", g1: 0.055, g2: 0.1, gk: 1 }]));
  for (const dark of [false, true]) {
    for (let v = 1; v <= 100; v++) {
      const a = ref.glass(v - 1, dark), b = ref.glass(v, dark);
      assert.ok(b.g1 <= a.g1 && b.g2 <= a.g2 && b.gk >= a.gk && parseFloat(b.bl) >= parseFloat(a.bl), "glass " + v + " is not less clear than " + (v - 1));
    }
    assert.strictEqual(JSON.stringify([ref.glass(-5, dark), ref.glass(105, dark)]), JSON.stringify([ref.glass(0, dark), ref.glass(100, dark)]));
  }
  // the picker swatches: a 135deg gradient [start, end] per palette, the same in light and dark
  assert.strictEqual(JSON.stringify(ref.ORDER.map((k) => ref.PAL[k].sw)), JSON.stringify([["#0B6E8A", "#9FB4FF"], ["#B59045", "#F0CD78"], ["#56A882", "#8EE6B4"], ["#8177EC", "#B7B2FF"], ["#D47654", "#FFB38A"]]));
  // the admin keeps its own default palette, so inputs without a known palette are not compared
  assert.strictEqual(T[2].DEFAULT, "def", "the admin's default palette");
  const inputs = [];
  for (const pal of ["gold", "def", "lav", "sun", "neo", "min"]) for (const sv of [undefined, 1, 2]) for (const [gl, gv] of [[undefined, undefined], [0, undefined], [1, undefined], [2, undefined], [1, 2], [3, 2], [5, 2], [9, 2], [37, 3], [101, 3]]) inputs.push({ pal, sv, gl, gv });
  const behaviour = (t) => ({
    names: JSON.stringify(t.ORDER.map((k) => [k, t.PAL[k].n, t.PAL[k].sw])),
    keys: Object.keys(t.PAL).join(),
    order: t.ORDER.join(), glassDefault: t.GLASS_DEFAULT, sv: t.SV,
    upgrade: JSON.stringify(inputs.concat([{}]).map((s) => t.upgrade(Object.assign({}, s)))),
    migrate: JSON.stringify(inputs.map((s) => t.migrate(Object.assign({}, s)))),
  });
  const look = (t) => ({ colours: JSON.stringify(t.ORDER.map((k) => [t.PAL[k].l, t.PAL[k].d])), glass: JSON.stringify([...Array(101).keys()].map((v) => [t.glass(v, false), t.glass(v, true)])) });
  assert.deepStrictEqual(look(T[1]), look(ref), "theme-boot.js differs from index.html in its colours or glass");
  const want = behaviour(ref);
  T.slice(1).forEach((t, i) => {
    const got = behaviour(t);
    for (const k of Object.keys(want)) assert.strictEqual(got[k], want[k], FILES[i + 1] + " differs from index.html in: " + k);
  });
  // the app uses the inline copy, and loads no bootstrap file for it (phase K, K1)
  const html = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
  assert.ok(html.includes("const GQT=GQ_THEME,PAL="), "the app takes its palettes from the inline copy");
  assert.ok(fs.readFileSync(path.join(PUBLIC, "theme.js"), "utf8").includes("const GT=GQ_THEME,PAL="), "the admin takes its palettes from its copy");
});
