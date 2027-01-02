// Renders the share images with the site's own data, fonts and scripts, in a look of their own (scripts/share-card.css:
// night glass, turquoise palette), so a change to the site's design does not change them:
//   public/og-2027-01.png and og-2027-01-en.png (general), public/og/word/<slug>.png (one per word, 1200x630).
// The icons (favicon-32.png, favicon.ico, the app icons) come from scripts/gen-icons.mjs.
// Nothing here changes the site. Before each screenshot the computed fonts are checked, and the run fails if any differ or if a
// word's text does not fit its card. The headword and the ayah are shown in the Madinah Mushaf page fonts
// (QCF V2, public/qcf.js): every ayah that matches the table (qcf-v2.json) must show its glyph layer, each glyph word
// in its own page font ("QCF2 <page>"), loaded; an ayah that does not match stays in KFGQPC Hafs, checked as before.
//   node scripts/gen-share-images.js [--only general,79-6,83-0] [--root DIR]
// --root renders from and writes into another copy of the site (the publish build passes its tree); default public/.
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const lib = require("./checks/lib.js");
const { chromium, serve } = lib;
const ROOT = (() => { const i = process.argv.indexOf("--root"); return i < 0 ? lib.ROOT : path.resolve(process.argv[i + 1]); })();

const OG_WORD = path.join(ROOT, "og", "word");
const SET = { style: "glass", mode: "dark", pal: "neo", cm: true, sv: 2 };
const COLORS = { "--bg": "#0A0E1D", "--ac": "#9FB4FF", "--b1": "#24508A", "--b2": "#1B6670", "--tx": "#ECEFFA", "--mu": "#A3ABC9" };
const SIZE = { width: 1200, height: 630 };
const GLOWS = [[1130, -40, 900, 640, COLORS["--b1"], 0.85], [40, 650, 860, 620, COLORS["--b2"], 0.75]]; // see backdrop()
const DOMAIN = "ghareebalquran.com";
const PLEX = "IBM Plex Sans Arabic", KFGQPC = "KFGQPC";
const PAGES = 4; // words are shared out over this many pages
const ONLY = (() => { const i = process.argv.indexOf("--only"); return i < 0 ? null : process.argv[i + 1].split(","); })();
const QCF = require(fs.existsSync(path.join(ROOT, "qcf.js")) ? path.join(ROOT, "qcf.js") : path.join(lib.ROOT, "qcf.js"));
const QCF_TABLE = JSON.parse(fs.readFileSync(fs.existsSync(path.join(ROOT, "qcf-v2.json")) ? path.join(ROOT, "qcf-v2.json") : path.join(lib.ROOT, "qcf-v2.json"), "utf8"));
const LOOK = fs.readFileSync(path.join(__dirname, "share-card.css"), "utf8");
const LOGO = "data:image/svg+xml;base64," + fs.readFileSync(path.join(ROOT, "logo-night.svg")).toString("base64");
const GENERAL = [
  ["og-2027-01.png", "rtl", "معاني كلمات القرآن الكريم بآياتها ومصادرها"],
  ["og-2027-01-en.png", "ltr", "Meanings of the words of the Holy Quran"],
];

const family = (s) => s.split(",")[0].replace(/["']/g, "").trim();

// runs in the page: each expected font must be the element's first family and actually loaded
async function checkFonts(page, expected, tag) {
  const got = await page.evaluate(async (exp) => {
    await document.fonts.ready;
    return exp.map(([sel, fam, weight]) => {
      const el = document.querySelector(sel);
      if (!el) return { sel, missing: true };
      const c = getComputedStyle(el), text = el.textContent.trim();
      const spec = c.fontWeight + " " + c.fontSize + " '" + c.fontFamily.split(",")[0].replace(/["']/g, "").trim() + "'";
      return { sel, family: c.fontFamily, weight: c.fontWeight, wantFam: fam, wantWeight: weight, loaded: document.fonts.check(spec, text) };
    });
  }, expected);
  for (const g of got) {
    if (g.missing) throw new Error(tag + ": no element " + g.sel);
    if (family(g.family).indexOf(g.wantFam) !== 0) throw new Error(tag + ": " + g.sel + " font is " + g.family + ", not " + g.wantFam);
    if (g.wantWeight && g.weight !== g.wantWeight) throw new Error(tag + ": " + g.sel + " weight is " + g.weight + ", not " + g.wantWeight);
    if (!g.loaded) throw new Error(tag + ": " + g.sel + " font " + g.wantFam + " is not loaded");
  }
}
// the ayah's QCF V2 layer: shown ("on") exactly when the ayah matches the table, on the pages it needs, and every
// glyph word in its own page font, loaded. A page font that is missing (or fails) leaves the layer off: an error.
async function checkQcf(page, want, tag) {
  if (want.ok) {
    try { await page.waitForFunction(() => { const q = document.querySelectorAll("#share .ay .qcf"); return q.length && [...q].every((e) => e.classList.contains("on")); }, null, { timeout: 15000 }); }
    catch (e) { /* reported below */ }
  }
  const got = await page.evaluate(() => {
    const q = [...document.querySelectorAll("#share .ay .qcf")];
    return { n: q.length, on: q.filter((e) => e.classList.contains("on")).length, pages: q.map((e) => e.getAttribute("data-p")).join(" "),
      words: [...document.querySelectorAll("#share .ay .qcf.on .qcf-g .w")].map((w) => {
        const c = getComputedStyle(w), fam = c.fontFamily.split(",")[0].replace(/["']/g, "").trim(), cls = (w.className.match(/\bp(\d+)\b/) || [])[1];
        return { fam, cls, shown: w.getClientRects().length > 0, loaded: document.fonts.check(c.fontWeight + " " + c.fontSize + " '" + fam + "'", w.textContent) };
      }) };
  });
  if (!want.ok) { if (got.n) throw new Error(tag + ": the ayah does not match the QCF table but shows a glyph layer"); return; }
  if (!got.n) throw new Error(tag + ": the ayah matches the QCF table but the page shows no glyph layer");
  if (got.on !== got.n) throw new Error(tag + ": a QCF V2 page font did not load (" + want.pages.join(" ") + ")");
  if (got.pages.split(" ").map(Number).sort((a, b) => a - b).join(" ") !== want.pages.join(" ")) throw new Error(tag + ": QCF pages " + got.pages + ", not " + want.pages.join(" "));
  if (got.words.length !== want.words) throw new Error(tag + ": " + got.words.length + " glyph words shown, not " + want.words);
  for (const w of got.words) {
    if (!w.cls || w.fam !== QCF.family(w.cls)) throw new Error(tag + ": a glyph word's font is " + w.fam + ", not " + QCF.family(w.cls));
    if (!w.shown) throw new Error(tag + ": a glyph word is not shown");
    if (!w.loaded) throw new Error(tag + ": font " + w.fam + " is not loaded");
  }
}
async function checkColors(page, tag) {
  const got = await page.evaluate((keys) => { const c = getComputedStyle(document.documentElement); return keys.map((k) => c.getPropertyValue(k).trim().toUpperCase()); }, Object.keys(COLORS));
  Object.keys(COLORS).forEach((k, i) => { if (got[i] !== COLORS[k].toUpperCase()) throw new Error(tag + ": " + k + " is " + got[i] + ", not " + COLORS[k]); });
}
function pngSize(file) { const b = fs.readFileSync(file); return [b.readUInt32BE(16), b.readUInt32BE(20)]; }
function assert1200x630(file) { const [w, h] = pngSize(file); if (w !== 1200 || h !== 630) throw new Error(file + " is " + w + "x" + h + ", not 1200x630"); }

async function shot(page, out) {
  const rgba = await page.context().newPage().then(async (p) => {
    const src = "data:image/png;base64," + (await page.screenshot()).toString("base64");
    const data = await p.evaluate(async (src) => {
      const i = new Image(); i.src = src; await i.decode();
      const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
      const g = c.getContext("2d"); g.drawImage(i, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let s = "";
      for (let k = 0; k < d.length; k += 32768) s += String.fromCharCode.apply(null, d.subarray(k, k + 32768));
      return btoa(s);
    }, src);
    await p.close();
    return data;
  });
  fs.writeFileSync(out, encodePng(SIZE.width, SIZE.height, Buffer.from(rgba, "base64")));
  assert1200x630(out);
}

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

// PNG, 8-bit RGB (these images are opaque): each row with the filter that leaves the smallest residuals, best deflate.
// Lossless, and about half the size of a canvas PNG.
function encodePng(w, h, rgba) {
  const stride = w * 3, raw = Buffer.alloc((stride + 1) * h), prev = Buffer.alloc(stride), row = Buffer.alloc(stride);
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  const cand = [0, 1, 2, 3, 4].map(() => Buffer.alloc(stride));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (rgba[i + 3] !== 255) throw new Error("not opaque"); row[x * 3] = rgba[i]; row[x * 3 + 1] = rgba[i + 1]; row[x * 3 + 2] = rgba[i + 2]; }
    let best = 0, bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= 3 ? row[i - 3] : 0, b = prev[i], c = i >= 3 ? prev[i - 3] : 0;
        const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : paeth(a, b, c);
        const v = (row[i] - pred) & 255;
        cand[f][i] = v; sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) { bestSum = sum; best = f; }
    }
    raw[y * (stride + 1)] = best; cand[best].copy(raw, y * (stride + 1) + 1);
    row.copy(prev);
  }
  const chunk = (type, data) => { const t = Buffer.from(type, "latin1"), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([n, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9, memLevel: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

// runs in the page: the two glows of the background. Chromium adds noise to a CSS gradient, which triples the size of a
// PNG, so the pixels are computed here: [centre x, y, radius x, y, colour, strength].
function backdrop(bg, glows) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const c = document.createElement("canvas"); c.width = innerWidth; c.height = innerHeight;
  const g = c.getContext("2d"), img = g.createImageData(c.width, c.height), base = rgb(bg);
  const lights = glows.map(([x, y, rx, ry, color, a]) => ({ x, y, rx, ry, a, color: rgb(color) }));
  for (let y = 0, i = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) {
    const p = base.slice();
    for (const l of lights) {
      const t = Math.max(0, 1 - Math.hypot((x - l.x) / l.rx, (y - l.y) / l.ry)) * l.a;
      for (let k = 0; k < 3; k++) p[k] += (l.color[k] - p[k]) * t;
    }
    for (let k = 0; k < 3; k++) img.data[i + k] = Math.round(p[k]);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  document.body.style.backgroundImage = "url(" + c.toDataURL() + ")";
}

async function openSite(br, base) {
  const ctx = await br.newContext({ viewport: SIZE, colorScheme: "dark" });
  await ctx.addInitScript((set) => { localStorage.setItem("gq-ld", "1"); localStorage.setItem("gq-set", JSON.stringify(set)); }, SET);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { throw e; });
  await page.goto(base + "/#/", { waitUntil: "load" });
  await page.waitForSelector("#app header");
  await page.evaluate(([css, domain, logo]) => {
    document.querySelectorAll("style").forEach((s) => s.remove());
    document.documentElement.removeAttribute("style");
    document.head.appendChild(document.createElement("style")).textContent = css;
    document.getElementById("app").innerHTML = "";
    const s = document.body.appendChild(document.createElement("div"));
    s.id = "share";
    s.innerHTML = '<img class="logo" alt=""><div id="content"></div><div class="domain">' + domain + "</div>";
    s.querySelector(".logo").src = logo;
  }, [LOOK, DOMAIN, LOGO]);
  await page.evaluate(`(${backdrop})(${JSON.stringify(COLORS["--bg"])}, ${JSON.stringify(GLOWS)})`);
  await page.waitForFunction(() => { const i = document.querySelector("#share .logo"); return i.complete && i.naturalWidth > 0; });
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

async function general(br, base) {
  const { ctx, page } = await openSite(br, base);
  for (const [file, dir, text] of GENERAL) {
    await page.evaluate(async ([dir, text]) => {
      document.getElementById("share").className = "general";
      document.getElementById("content").innerHTML = '<div class="sub" dir="' + dir + '"></div>';
      document.querySelector(".sub").textContent = text;
      await document.fonts.load("500 39px 'IBM Plex Sans Arabic'", text);
    }, [dir, text]);
    await checkColors(page, "general");
    await checkFonts(page, [[".sub", PLEX, "500"], [".domain", PLEX, "500"]], "general");
    await shot(page, path.join(ROOT, file));
  }
  await ctx.close();
}

// runs in the page: the word's card, its text made smaller in steps until it fits
async function draw(id) {
  const w = byId(id), box = document.getElementById("content");
  box.innerHTML = '<div class="card"><div class="label">' + esc(w.s.name) + " · آية " + esc(w.ay.label) + '</div><div class="body"><h1 class="wd q">' + HW(w) + '</h1><div class="ay q">' + AY(w) + "</div></div></div>";
  window.QCFDom.scan();
  await document.fonts.ready;
}
function fit() {
  const card = document.querySelector("#share .card"), body = card.querySelector(".body"), parts = [...body.children];
  const free = () => body.clientHeight - parts.reduce((h, e) => h + e.offsetHeight, 0) - parseFloat(getComputedStyle(body).rowGap);
  let k = 1;
  while (free() < 0 && k > 0.5) card.style.setProperty("--k", (k -= 0.04).toFixed(2));
  window.markInk();
  const wide = parts.some((e) => e.scrollWidth > e.clientWidth + 1);
  return { k, free: free(), wide, fallback: document.documentElement.classList.contains("qf") };
}

async function word(page, id, slug, want) {
  await page.evaluate(draw, id);
  if (want.ok) await page.waitForFunction(() => { const q = [...document.querySelectorAll("#share .qcf")]; return q.length > 1 && q.every((e) => e.classList.contains("on")); }, null, { timeout: 15000 }).catch(() => { throw new Error(id + ": a page font did not load"); });
  const m = await page.evaluate(fit);
  await page.waitForFunction(() => [...document.querySelectorAll("#share mark")].filter((m) => !m.closest(".qcf.on > .qcf-t")).every((m) => m.style.getPropertyValue("--hl-w")), null, { timeout: 15000 });
  await checkColors(page, id);
  await checkFonts(page, [[".label", PLEX, "600"], [".domain", PLEX, "500"], ["#share .wd", KFGQPC, null], ["#share .ay", KFGQPC, null]], id);
  await checkQcf(page, want, id);
  if (m.fallback) throw new Error(id + ": the page fell back from the KFGQPC font");
  if (m.free < 0 || m.wide) throw new Error(id + " (" + slug + "): the text does not fit its card");
  await shot(page, path.join(OG_WORD, slug + ".png"));
}

async function words(br, base) {
  fs.mkdirSync(OG_WORD, { recursive: true });
  const first = await openSite(br, base);
  // what each ayah must show: its QCF match (pages and glyph words), from the same data the page renders
  const list = (await first.page.evaluate(() => W.map((w) => [w.id, w.slug, w.s.num, { segments: w.ay.segments }]))).map(([id, slug, no, ay]) => {
    const r = QCF.ayah(QCF_TABLE, no, ay);
    return { id, slug, want: { ok: r.ok, pages: r.pages, words: r.segments.reduce((n, g) => n + (g.words ? g.words.length : 0), 0) } };
  });
  // every word of this tree's words.json, no more and no fewer
  const total = JSON.parse(fs.readFileSync(path.join(ROOT, "words.json"), "utf8")).reduce((n, s) => n + s.words.length, 0);
  if (list.length !== total) throw new Error("expected " + total + " words, found " + list.length);
  const queue = list.filter((w) => !ONLY || ONLY.includes(w.id)), bad = [];
  const work = async ({ ctx, page }) => {
    for (let w; (w = queue.shift());) {
      if (!fs.existsSync(path.join(ROOT, "word", w.slug + ".html"))) { bad.push(w.id + ": no static page " + w.slug); continue; }
      try { await word(page, w.id, w.slug, w.want); } catch (e) { bad.push(e.message); }
    }
    await ctx.close();
  };
  const more = Math.min(PAGES, queue.length) - 1;
  await Promise.all([work(first), ...Array.from({ length: Math.max(0, more) }, () => openSite(br, base).then(work))]);
  return bad;
}

(async () => {
  const { server, base } = await serve(ROOT);
  const br = await chromium.launch();
  try {
    if (!ONLY || ONLY.includes("general")) await general(br, base);
    const bad = ONLY && ONLY.every((id) => id === "general") ? [] : await words(br, base);
    if (bad.length) { console.log("failed:\n  " + bad.join("\n  ")); process.exitCode = 1; }
    else console.log("share images written" + (ONLY ? " (" + ONLY.join(",") + ")" : ": " + GENERAL.map((g) => g[0]).join(", ") + ", og/word/ x " + fs.readdirSync(OG_WORD).length));
  } finally {
    await br.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
