// Renders the share images with the site's own data, fonts and scripts, in a look of their own (scripts/share-card.css,
// green palette, day), so a change to the site's design does not change them:
//   public/og-2026-10.png (general), public/og/word/<slug>.png (one per word, 1200x630).
// The icons (favicon-32.png, favicon.ico, the app icons) come from scripts/gen-icons.mjs.
// Nothing here changes the site. Before each screenshot the computed fonts are checked, and the run fails if any differ or if a
// word's card does not fit between the header and the domain. The ayah is shown in the Madinah Mushaf page fonts
// (QCF V2, public/qcf.js): every ayah that matches the table (qcf-v2.json) must show its glyph layer, each glyph word
// in its own page font ("QCF2 <page>"), loaded; an ayah that does not match stays in KFGQPC Hafs, checked as before.
//   node scripts/gen-share-images.js [--only general,79-6,83-0] [--root DIR]
// --root renders from and writes into another copy of the site (the publish build passes its tree); default public/.
// Run scripts/gen-favicon.py first if the favicon design changed, or with --full for the general image's icon.
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const lib = require("./checks/lib.js");
const { chromium, serve } = lib;
const ROOT = (() => { const i = process.argv.indexOf("--root"); return i < 0 ? lib.ROOT : path.resolve(process.argv[i + 1]); })();

const OG_WORD = path.join(ROOT, "og", "word");
const SET = { style: "glass", mode: "light", pal: "def", cm: true, sv: 2 };
const COLORS = { "--bg": "#F2F0E8", "--ac": "#1E6B50", "--b1": "#8FCBAE", "--b2": "#EBC98A", "--tx": "#1D2B25", "--mu": "#55645D" };
const VIEW = { width: 900, height: 473 }, DSF = 1.3334;
const DOMAIN = "ghareebalquran.com";
const AMIRI = "Amiri", PLEX = "IBM Plex Sans Arabic", KFGQPC = "KFGQPC";
const ONLY = (() => { const i = process.argv.indexOf("--only"); return i < 0 ? null : process.argv[i + 1].split(","); })();
// the QCF V2 module and table of the tree being rendered (the publish build's copy, or public/)
const QCF = require(fs.existsSync(path.join(ROOT, "qcf.js")) ? path.join(ROOT, "qcf.js") : path.join(lib.ROOT, "qcf.js"));
const QCF_TABLE = JSON.parse(fs.readFileSync(fs.existsSync(path.join(ROOT, "qcf-v2.json")) ? path.join(ROOT, "qcf-v2.json") : path.join(lib.ROOT, "qcf-v2.json"), "utf8"));
const LOOK = fs.readFileSync(path.join(__dirname, "share-card.css"), "utf8");
const FULL_ICON = "data:image/svg+xml;base64," + fs.readFileSync(path.join(__dirname, "share-icon-full.svg")).toString("base64");

// common to both kinds of image: no animation, no scrollbars, the domain line
const BASE_CSS = `
html,body{overflow:hidden!important}
#bg i{animation:none!important}
#gear,#nv,#sh{display:none!important}
.share-domain{font-family:'${PLEX}',sans-serif;font-size:17px;font-weight:500;color:var(--mu);direction:ltr;text-align:center}
`;
// only the word card, 640px wide and centred; the header at the top and the domain at the bottom
const WORD_CSS = BASE_CSS + `
#app{min-height:${VIEW.height}px!important;height:${VIEW.height}px;max-width:none!important;width:100%!important;margin:0!important;padding:16px 0 44px!important;gap:0!important;box-sizing:border-box;display:flex!important;flex-direction:column;align-items:center}
#app>header{width:640px;flex:none;margin:0 0 6px!important}
#app>header .lgi{display:none!important}
#app>a.pill{flex:none;align-self:center;margin:auto 0 12px!important}
#app>a.pill svg{display:none!important}
.pnb,.acts,#app>a.m,footer,.ft,.cols>.card:nth-child(2){display:none!important}
.cw{display:block!important;width:640px!important;margin:0 0 auto!important;padding:0!important;flex:none}
.cols{display:block!important;width:640px!important;margin:0!important;padding:0!important}
.cols>.card:first-child{width:640px!important;box-sizing:border-box;margin:0!important}
.share-domain{position:fixed;left:0;right:0;bottom:12px}
`;
const GENERAL_CSS = BASE_CSS + `
#app{display:none!important}
.share-general{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.share-general img{width:92px;height:92px;border-radius:21px;display:block;margin-bottom:10px;box-shadow:0 10px 30px rgba(29,43,37,.14)}
.share-general .sn{font-size:84px;line-height:1.25;color:var(--ac)}
.share-general .share-sub{font-family:'${PLEX}',sans-serif;font-size:24px;color:var(--mu);margin-bottom:16px}
`;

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
    try { await page.waitForFunction(() => { const q = document.querySelectorAll("#app .cols .ay .qcf"); return q.length && [...q].every((e) => e.classList.contains("on")); }, null, { timeout: 15000 }); }
    catch (e) { /* reported below */ }
  }
  const got = await page.evaluate(() => {
    const q = [...document.querySelectorAll("#app .cols .ay .qcf")];
    return { n: q.length, on: q.filter((e) => e.classList.contains("on")).length, pages: q.map((e) => e.getAttribute("data-p")).join(" "),
      words: [...document.querySelectorAll("#app .cols .ay .qcf.on .qcf-g .w")].map((w) => {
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

// 473 * 1.3334 rounds up to 631 device pixels, and a screenshot clip is rounded to whole CSS pixels (629 or 631). So the
// whole viewport is captured and the last row, which is empty background, is cropped on a canvas.
async function shot(page, out) {
  const png = await page.screenshot();
  const crop = await page.context().newPage();
  const rgba = await crop.evaluate(async (src) => {
    const i = new Image(); i.src = src; await i.decode();
    const c = document.createElement("canvas"); c.width = 1200; c.height = 630;
    const g = c.getContext("2d"); g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, 1200, 630).data; let s = "";
    for (let k = 0; k < d.length; k += 32768) s += String.fromCharCode.apply(null, d.subarray(k, k + 32768));
    return btoa(s);
  }, "data:image/png;base64," + png.toString("base64"));
  await crop.close();
  fs.writeFileSync(out, encodePng(1200, 630, Buffer.from(rgba, "base64")));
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

async function openSite(br, base) {
  const ctx = await br.newContext({ viewport: VIEW, deviceScaleFactor: DSF, colorScheme: "light" });
  await ctx.addInitScript((set) => { localStorage.setItem("gq-ld", "1"); localStorage.setItem("gq-set", JSON.stringify(set)); }, SET);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { throw e; });
  await page.goto(base + "/#/", { waitUntil: "load" });
  await page.waitForSelector("#app header");
  await page.evaluate((css) => {
    document.querySelectorAll("style").forEach((s) => s.remove());
    document.documentElement.removeAttribute("style");
    document.head.appendChild(document.createElement("style")).textContent = css;
    document.getElementById("app").innerHTML = "";
  }, LOOK);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

async function general(br, base) {
  const { ctx, page } = await openSite(br, base);
  await page.addStyleTag({ content: GENERAL_CSS });
  await page.evaluate(([domain, icon]) => {
    const d = document.createElement("div"); d.className = "share-general";
    d.innerHTML = '<img src="' + icon + '" alt=""><div class="sn" id="s-name">غريب القرآن</div><div class="share-sub" id="s-sub">معاني الكلمات الغريبة في جزء عمّ، بأسلوب مبسّط</div><div class="share-domain" id="s-domain">' + domain + "</div>";
    document.body.appendChild(d);
  }, [DOMAIN, FULL_ICON]);
  await page.waitForFunction(() => document.querySelector(".share-general img").complete && document.querySelector(".share-general img").naturalWidth > 0);
  await page.evaluate(async () => { await Promise.all([document.fonts.load("700 84px Amiri", "غريب"), document.fonts.load("400 24px 'IBM Plex Sans Arabic'", "معاني"), document.fonts.load("500 17px 'IBM Plex Sans Arabic'", "ghareebalquran.com")]); });
  await checkColors(page, "general");
  await checkFonts(page, [["#s-name", AMIRI, "700"], ["#s-sub", PLEX, null], ["#s-domain", PLEX, "500"]], "general");
  const out = path.join(ROOT, "og-2026-10.png");
  await shot(page, out);
  await ctx.close();
}

async function words(br, base) {
  fs.mkdirSync(OG_WORD, { recursive: true });
  const { ctx, page } = await openSite(br, base);
  await page.addStyleTag({ content: WORD_CSS });
  await page.evaluate((domain) => { const d = document.createElement("div"); d.className = "share-domain"; d.id = "s-domain"; d.textContent = domain; document.body.appendChild(d); }, DOMAIN);
  const list = await page.evaluate(() => W.map((w) => [w.id, w.slug]));
  // what each ayah must show: its QCF match (pages and glyph words), from the same data the page renders
  const qcfWant = new Map((await page.evaluate(() => W.map((w) => [w.id, w.s.num, { segments: w.ay.segments }]))).map(([id, no, ay]) => {
    const r = QCF.ayah(QCF_TABLE, no, ay);
    return [id, { ok: r.ok, pages: r.pages, words: r.segments.reduce((n, g) => n + (g.words ? g.words.length : 0), 0) }];
  }));
  // every word of this tree's words.json, no more and no fewer
  const want = JSON.parse(fs.readFileSync(path.join(ROOT, "words.json"), "utf8")).reduce((n, s) => n + s.words.length, 0);
  if (list.length !== want) throw new Error("expected " + want + " words, found " + list.length);
  const bad = [], tall = [];
  for (const [id, slug] of list) {
    if (ONLY && !ONLY.includes(id)) continue;
    if (!fs.existsSync(path.join(ROOT, "word", slug + ".html"))) { bad.push(id + ": no static page " + slug); continue; }
    // the styles are in place before this word renders, so the highlight is measured in its final layout
    await page.evaluate((id) => {
      const w = byId(id);
      document.getElementById("app").innerHTML = '<header><a class="logo sn">غريب القرآن</a></header><a class="pill">' + esc(w.s.name) + " · آية " + esc(w.ay.label) + "</a>" +
        '<div class="cw"><div class="cols"><div class="g card"><h1 class="wd q">' + esc(w.dw) + '</h1><div class="vr"><div class="ay q">' + AY(w) + "</div></div></div></div></div>";
      window.QCFDom.scan();
      window.wordGap();
      window.markInk();
    }, id);
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
    // the ayah's QCF V2 layer swaps in once its page fonts have loaded; the highlight is measured after that
    // (checkQcf below fails the image if it never does)
    if (qcfWant.get(id).ok) await page.waitForFunction(() => { const q = document.querySelectorAll("#app .cols .ay .qcf"); return q.length && [...q].every((e) => e.classList.contains("on")); }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(250);
    await page.waitForFunction(() => [...document.querySelectorAll("#app .cols mark")].filter((m) => !m.closest(".qcf.on > .qcf-t")).every((m) => m.style.getPropertyValue("--hl-w")), null, { timeout: 15000 });
    // a long ayah: closer lines, so the card stays above the domain
    const long = await page.evaluate(() => {
      const card = document.querySelector("#app .cols .card");
      if (card.getBoundingClientRect().bottom <= document.querySelector("#s-domain").getBoundingClientRect().top - 4) return false;
      card.classList.add("long");
      window.markInk();
      return true;
    });
    if (long) await page.waitForTimeout(250);
    try {
      await checkColors(page, id);
      await checkFonts(page, [["#app header .sn", AMIRI, "700"], ["#app>a.pill", PLEX, null], ["#s-domain", PLEX, "500"], ["#app .cols .wd", KFGQPC, null], ["#app .cols .ay", KFGQPC, null]], id);
      await checkQcf(page, qcfWant.get(id), id);
      const m = await page.evaluate(() => {
        const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
        const shown = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).length;
        const c = r("#app .cols .card"), d = r("#s-domain"), h = r("#app>header");
        const ink = document.querySelector("#app .cols .ay"), wd = document.querySelector("#app .cols .wd");
        return { w: c.width, cx: c.left + c.width / 2, top: c.top, bottom: c.bottom, dTop: d.top, hBottom: h.bottom, vw: innerWidth, fb: document.documentElement.classList.contains("qf"),
          overflow: ink.scrollWidth > ink.clientWidth + 1 || wd.scrollWidth > wd.clientWidth + 1,
          hidden: { meaning: shown(".cols>.card:nth-child(2)"), buttons: shown(".acts"), nav: shown("#nv"), prevNext: shown(".pnb"), report: shown("#app>a.m"), arrow: shown("#app>a.pill svg"), gear: shown("#gear"), footer: shown("#app footer") }, cards: shown("#app .card"), bodyText: document.querySelector("#app .cols .wd").textContent };
      });
      if (m.fb) throw new Error(id + ": the page fell back from the KFGQPC font");
      if (Math.abs(m.w - 640) > 0.5) throw new Error(id + ": card width " + m.w);
      if (Math.abs(m.cx - m.vw / 2) > 0.5) throw new Error(id + ": card not centred (" + m.cx + ")");
      if (m.overflow) throw new Error(id + ": text overflows its box");
      const shownBad = Object.entries(m.hidden).filter(([, n]) => n).map(([k]) => k);
      if (shownBad.length) throw new Error(id + ": should be hidden: " + shownBad.join(","));
      if (m.cards !== 1) throw new Error(id + ": " + m.cards + " cards shown");
      if (m.top < m.hBottom) throw new Error(id + ": the card overlaps the header");
      if (m.bottom > m.dTop - 4) { tall.push(id + " (" + slug + "): card bottom " + m.bottom.toFixed(1) + " past " + (m.dTop - 4).toFixed(1)); continue; }
      const out = path.join(OG_WORD, slug + ".png");
      await shot(page, out);
    } catch (e) { bad.push(e.message); }
  }
  await ctx.close();
  return { bad, tall };
}

(async () => {
  const { server, base } = await serve(ROOT);
  const br = await chromium.launch();
  try {
    if (!ONLY || ONLY.includes("general")) await general(br, base);
    const { bad, tall } = ONLY && ONLY.every((id) => id === "general") ? { bad: [], tall: [] } : await words(br, base);
    if (tall.length) console.log("does not fit:\n  " + tall.join("\n  "));
    if (bad.length) console.log("failed:\n  " + bad.join("\n  "));
    if (bad.length || tall.length) process.exitCode = 1;
    else console.log("share images written" + (ONLY ? " (" + ONLY.join(",") + ")" : ": og-2026-10.png, og/word/ x " + fs.readdirSync(OG_WORD).length));
  } finally {
    await br.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
