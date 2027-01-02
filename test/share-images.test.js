"use strict";
/*
 * share-images.test.js - every word page shares its own image, and the favicon is the tile of the logo.
 *   - each public/word/<slug>.html points og:image and twitter:image at /og/word/<slug>.png, with width 1200, height 630
 *     and alt; that file exists and is a 1200x630 PNG; there is no image without a page;
 *   - the generator writes the same tags, so a publish keeps them;
 *   - favicon.svg has the letter as a path (no web font, no text), the logo's navy, gold and white only (one identity, also in
 *     dark browser tabs); favicon-32.png is 32x32;
 *   - the general image stays 1200x630.
 * ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const SITE = "https://ghareebalquran.com";
const pngSize = (f) => { const b = fs.readFileSync(f); assert.strictEqual(b.toString("latin1", 1, 4), "PNG", f + " is a PNG"); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const meta = (html, attr, key) => { const m = html.match(new RegExp("<meta " + attr + '="' + key + '" content="([^"]*)">')); return m ? m[1] : null; };

const pages = fs.readdirSync(path.join(PUBLIC, "word")).filter((f) => f.endsWith(".html"));

function checkTags(html, slug, where) {
  const img = SITE + "/og/word/" + slug + ".png";
  assert.strictEqual(meta(html, "property", "og:image"), img, where + " og:image");
  assert.strictEqual(meta(html, "name", "twitter:image"), img, where + " twitter:image");
  assert.strictEqual(meta(html, "property", "og:image:width"), "1200", where + " width");
  assert.strictEqual(meta(html, "property", "og:image:height"), "630", where + " height");
  assert.ok(meta(html, "property", "og:image:alt"), where + " og:image:alt");
  assert.ok(meta(html, "name", "twitter:image:alt"), where + " twitter:image:alt");
}

const WORD_COUNT = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "public", "words.json"), "utf8")).reduce((n, s) => n + s.words.length, 0); // the published words: pages, images and sitemap entries must equal it exactly

test("every word page has its own 1200x630 share image", () => {
  assert.strictEqual(pages.length, WORD_COUNT);
  for (const f of pages) {
    const slug = f.replace(/\.html$/, ""), png = path.join(PUBLIC, "og", "word", slug + ".png");
    checkTags(fs.readFileSync(path.join(PUBLIC, "word", f), "utf8"), slug, f);
    assert.ok(fs.existsSync(png), slug + ".png exists");
    assert.deepStrictEqual(pngSize(png), [1200, 630], slug + ".png is 1200x630");
  }
  const images = fs.readdirSync(path.join(PUBLIC, "og", "word"));
  assert.strictEqual(images.length, WORD_COUNT, "one image per word, and no others");
});

test("the generator writes the same word-page tags, and the general image for other pages", async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, "scripts/publish-build.mjs")).href);
  const { files } = mod.buildSite(JSON.parse(fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8")), JSON.parse(fs.readFileSync(path.join(PUBLIC, "challenge.json"), "utf8")));
  const keys = Object.keys(files).filter((k) => /^word\/.+\.html$/.test(k));
  assert.strictEqual(keys.length, WORD_COUNT);
  for (const k of keys) {
    checkTags(files[k], k.slice(5, -5), k);
    assert.strictEqual(files[k], fs.readFileSync(path.join(PUBLIC, k), "utf8"), k + " is what the generator writes");
  }
  const surah = Object.keys(files).find((k) => k.startsWith("surah/") && k.endsWith(".html"));
  assert.strictEqual(meta(files[surah], "property", "og:image"), SITE + "/og-2027-01.png", "a surah page keeps the general image");
  assert.strictEqual(meta(files[surah], "property", "og:image:alt"), null);
});

test("the favicon: the tile of the logo (no dark variant), the letter as a path", () => {
  const svg = fs.readFileSync(path.join(PUBLIC, "favicon.svg"), "utf8");
  assert.ok(!/<text|<image|font-family|@font-face|url\(http/.test(svg), "no text, image or web font");
  assert.ok(/<path class="f" d="M/.test(svg), "the letter is a path");
  assert.ok(!/prefers-color-scheme|@media/.test(svg), "no dark variant");
  for (const c of ["#1F2B58", "#FBFAF5", "#E9C37C"]) assert.ok(svg.includes(c), c + " in the design");
  for (const d of svg.match(/ d="[^"]+"/g)) assert.ok(fs.readFileSync(path.join(PUBLIC, "logo-night.svg"), "utf8").includes(d), "the letter and its star are the logo's");
  assert.strictEqual((svg.match(/<rect width="100" height="100" rx="24"/g) || []).length, 3, "the background has the logo's corners");
  assert.deepStrictEqual(pngSize(path.join(PUBLIC, "favicon-32.png")), [32, 32]);
  assert.strictEqual(fs.readFileSync(path.join(PUBLIC, "favicon-32.png"))[25], 6, "favicon-32.png has alpha, for its rounded corners");
});

test("the service worker precaches no share image", () => {
  const sw = fs.readFileSync(path.join(PUBLIC, "sw.js"), "utf8");
  const list = sw.match(/assetsToCache = \[([\s\S]*?)\]/)[1];
  assert.ok(!/\/og/.test(list), "no og image in the precache list");
});

test("the general image has its new name everywhere, and the old file is gone", () => {
  assert.ok(!fs.existsSync(path.join(PUBLIC, "og.png")), "og.png is deleted");
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const old = walk(PUBLIC).filter((f) => /\.(html|js|json|xml|css)$/.test(f) && /\/og\.png/.test(fs.readFileSync(f, "utf8")));
  assert.deepStrictEqual(old, [], "nothing in public/ points at /og.png");
  const home = fs.readFileSync(path.join(PUBLIC, "index.html"), "utf8");
  assert.strictEqual(meta(home, "property", "og:image"), SITE + "/og-2027-01.png");
  assert.strictEqual(meta(home, "name", "twitter:image"), SITE + "/og-2027-01.png");
});

test("the general images are 1200x630, and the English pages show theirs", () => {
  assert.deepStrictEqual(pngSize(path.join(PUBLIC, "og-2027-01-en.png")), [1200, 630]);
  assert.strictEqual(meta(fs.readFileSync(path.join(PUBLIC, "en", "index.html"), "utf8"), "property", "og:image"), SITE + "/og-2027-01-en.png");
  assert.deepStrictEqual(pngSize(path.join(PUBLIC, "og-2027-01.png")), [1200, 630]);
});
