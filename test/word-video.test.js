"use strict";
/*
 * word-video.test.js - the links to a word's explanation video on the word pages (public/word-view.js,
 * scripts/publish-build.mjs).
 *
 * Build: the YouTube id from every link form; a word whose challenge day has video links shows them in order
 * (rel/target, a name for screen readers) in a row under the meaning, or in the "watch the video" card for the words
 * that are never drawn; a VideoObject is added next to the unchanged JSON-LD only when there is a YouTube link. A word
 * without links gets neither. The committed pages match the committed challenge, and a Publish run (publishToTree) adds
 * the links to a day's words as soon as the day has them, with no code change. CSP: the YouTube hosts it allows.
 * Browser (390x844, under the site's CSP): nothing from another site loads, every link is a 44px target inside the
 * page, and the app shows the same links as the static page. ASCII only. The browser part skips cleanly when Chromium
 * is unavailable.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const challenge = require("../shared/challenge.js");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const read = (p) => fs.readFileSync(path.join(PUBLIC, p), "utf8");
const CH = JSON.parse(read("challenge.json"));
const SURAHS = JSON.parse(read("words.json"));
const WATCH = "\u0634\u0627\u0647\u062f \u0634\u0631\u062d \u0627\u0644\u0643\u0644\u0645\u0629";
const DAY = "\u0627\u0644\u064a\u0648\u0645 ";
const OF_CH = " \u0645\u0646 \u062a\u062d\u062f\u064a \u063a\u0631\u064a\u0628 \u0639\u0645\u0651";
const EXPLAIN = "\u0634\u0631\u062d \u0645\u0639\u0646\u0649 ";
const WITH_VIDEO = "al-fajr-5";
const WordView = require("../public/word-view.js");

const build = () => import("../scripts/publish-build.mjs");
let WITHOUT_VIDEO; // the first word page (by slug) whose word is in no day with a video link
test.before(async () => {
  const { buildRecords, siteWordKey } = await build();
  const linked = new Set(CH.days.filter((d) => linksOf(d).length).flatMap((d) => d.w.map((w) => w[0] + "::" + w[1])));
  WITHOUT_VIDEO = buildRecords(SURAHS).map((r) => [r.slug, r.no + "::" + siteWordKey(r.word)]).filter(([, k]) => !linked.has(k)).map(([s]) => s).sort()[0];
});
const ldOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
// the links row, or the "watch the video" card of a word that is never drawn
const block = (html) => (html.match(/<div class="g (?:vrow|vbig)"[\s\S]*?<\/a>(?:<\/span>|<\/div>)<\/div>/) || [])[0] || null;
const hrefs = (html) => [...html.matchAll(/<a class="(?:vri|vb)" href="([^"]+)" target="_blank" rel="noopener"/g)].map((m) => m[1]);
const linksOf = (day) => ["reelIg", "reelTt", "reelYt"].filter((k) => day && day[k]).map((k) => day[k]);

// the day of a word page and its record, from the committed data
async function dayOf(slug) {
  const { buildRecords, siteWordKey } = await build();
  const r = buildRecords(SURAHS).find((x) => x.slug === slug);
  const day = CH.days.find((d) => d.w.some((w) => w[0] === r.no && w[1] === siteWordKey(r.word)));
  return { r, day };
}

test("youtubeId: shorts, youtu.be, watch, embed, with or without query; anything else is null", async () => {
  const { youtubeId } = await build();
  const id = "VBe6C_Ts9j0";
  for (const u of ["https://www.youtube.com/shorts/" + id, "https://youtube.com/shorts/" + id + "?si=x", "https://youtu.be/" + id,
    "https://youtu.be/" + id + "?si=abc", "https://www.youtube.com/watch?v=" + id + "&t=3", "https://m.youtube.com/watch?v=" + id,
    "https://www.youtube.com/embed/" + id]) assert.strictEqual(youtubeId(u), id, u);
  for (const u of ["https://youtube.com/@channel", "https://www.youtube.com/watch", "https://youtu.be/", "https://evil.com/shorts/" + id,
    "https://www.youtube.com/shorts/short", "not a url", undefined]) assert.strictEqual(youtubeId(u), null, String(u));
});

test("a word with a video: its day's links in order, no player, no third-party script, and the VideoObject", async () => {
  const { day, r } = await dayOf(WITH_VIDEO);
  assert.ok(day && day.reelYt, WITH_VIDEO + " is in a day with a YouTube link");
  const html = read("word/" + WITH_VIDEO + ".html");
  const c = block(html);
  assert.ok(c && c.startsWith('<div class="g vrow"'), "the row is there");
  assert.ok(c.includes('<b><a class="vgo" href="' + day.reelYt + '" target="_blank" rel="noopener">' + WATCH + "</a></b>"), "the title opens the YouTube video");
  assert.deepStrictEqual(hrefs(c), linksOf(day), "the day's links, Instagram, TikTok, YouTube");
  assert.strictEqual((c.match(new RegExp('aria-label="' + WATCH + ": ", "g")) || []).length, linksOf(day).length, "every icon link has a name");
  const { youtubeId } = await build();
  const id = youtubeId(day.reelYt);
  assert.ok(!/<iframe|<img[^>]*ytimg/i.test(html), "no player and no thumbnail in the page");
  assert.deepStrictEqual([...html.matchAll(/<script[^>]* src="([^"]+)"/g)].map((m) => m[1]).filter((s) => !s.startsWith("/") && !s.includes("cloudflareinsights")), [], "no third-party script");
  // the row sits after the meaning and before the next-word link
  const i = html.indexOf(c), meaning = html.indexOf('<div class="mn">'), nx = html.indexOf('class="g pnb nx"');
  assert.ok(meaning > 0 && meaning < i && nx > i, "order: meaning, video, next word");

  const ld = ldOf(html);
  assert.deepStrictEqual(ld.map((x) => x["@type"]), ["DefinedTerm", "BreadcrumbList", "VideoObject"]);
  const v = ld[2];
  assert.deepStrictEqual(Object.keys(v), ["@context", "@type", "name", "thumbnailUrl", "embedUrl", "contentUrl", "uploadDate"]);
  assert.strictEqual(v["@context"], "https://schema.org");
  const plain = r.word.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "");
  assert.strictEqual(v.name, EXPLAIN + plain + " - " + DAY + day.d + OF_CH);
  assert.strictEqual(v.thumbnailUrl, "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg");
  assert.strictEqual(v.embedUrl, "https://www.youtube-nocookie.com/embed/" + id);
  assert.strictEqual(v.contentUrl, day.reelYt);
  assert.match(v.uploadDate, /^\d{4}-\d{2}-\d{2}T22:00:00[+-]\d{2}:\d{2}$/, "ISO time with the Cairo offset");
  assert.strictEqual(Date.parse(v.uploadDate), challenge.dayOpensAt(CH, day.d), "the day's opening time, 22:00 Cairo");
});

test("a word that is never drawn: the watch card with the same links and one big play link", async () => {
  const { buildRecords } = await build();
  let seen = 0;
  for (const r of buildRecords(SURAHS).filter((x) => WordView.VIDEO_ONLY.includes(x.slug))) {
    const { day } = await dayOf(r.slug), links = linksOf(day), html = read("word/" + r.slug + ".html"), c = block(html);
    assert.ok(!html.includes('class="g vrow"') && !html.includes("data-clip="), r.slug + ": no row and no drawing");
    if (!links.length) { assert.strictEqual(c, null, r.slug); continue; }
    seen++;
    assert.ok(c.startsWith('<div class="g vbig"'), r.slug + ": the card");
    assert.deepStrictEqual(hrefs(c), links, r.slug);
    const big = c.match(/<a class="vplay" href="([^"]+)" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">/);
    assert.strictEqual(big && big[1], day.reelYt || links[0], r.slug + ": the play link repeats YouTube, or the first link");
  }
  assert.ok(seen > 0);
});

test("a word without a video: no links, no VideoObject; the other JSON-LD is unchanged", async () => {
  const { day } = await dayOf(WITHOUT_VIDEO);
  assert.deepStrictEqual(linksOf(day), [], WITHOUT_VIDEO + " has no video");
  const html = read("word/" + WITHOUT_VIDEO + ".html");
  assert.strictEqual(block(html), null);
  assert.ok(!html.includes("ytimg") && !html.includes("youtube"));
  assert.deepStrictEqual(ldOf(html).map((x) => x["@type"]), ["DefinedTerm", "BreadcrumbList"]);
  // with a video, the page's own JSON-LD, title, description and canonical stay exactly as they were
  const { buildRecords, renderWordPage } = await build();
  const r = buildRecords(SURAHS).find((x) => x.slug === WITHOUT_VIDEO);
  const plain = renderWordPage({ ...r, video: null });
  const withV = renderWordPage({ ...r, video: { day: 3, id: "AAAAAAAAAAA", url: "https://youtu.be/AAAAAAAAAAA", at: "2026-11-27T22:00:00+02:00", links: [["reelYt", "https://youtu.be/AAAAAAAAAAA"]] } });
  assert.deepStrictEqual(ldOf(withV).slice(0, 2), ldOf(plain));
  const head = (h) => h.slice(0, h.indexOf('<script type="application/ld+json">'));
  assert.strictEqual(head(withV), head(plain), "title, meta and canonical unchanged");
  // links without YouTube: the row, but no VideoObject
  const noYt = renderWordPage({ ...r, video: { day: 3, id: null, url: undefined, at: "2026-11-27T22:00:00+02:00", links: [["reelTt", "https://www.tiktok.com/@a/video/1"]] } });
  assert.deepStrictEqual(hrefs(block(noYt)), ["https://www.tiktok.com/@a/video/1"]);
  assert.deepStrictEqual(ldOf(noYt), ldOf(plain));
});

test("every committed word page has exactly its day's links, and a VideoObject exactly with a YouTube link", async () => {
  const { buildRecords, siteWordKey } = await build();
  let withLinks = 0;
  for (const r of buildRecords(SURAHS)) {
    const day = CH.days.find((d) => d.w.some((w) => w[0] === r.no && w[1] === siteWordKey(r.word)));
    const html = read("word/" + r.slug + ".html"), c = block(html);
    assert.deepStrictEqual(c ? hrefs(c) : [], linksOf(day), r.slug);
    assert.strictEqual(ldOf(html).some((x) => x["@type"] === "VideoObject"), !!(day && day.reelYt), r.slug + ": VideoObject");
    if (c) withLinks++;
  }
  assert.ok(withLinks > 0);
});

test("Publish adds the links when a day gets its links in the admin, without code changes", async () => {
  const { publishToTree, buildRecords, siteWordKey } = await build();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "word-video-"));
  try {
    const site = path.join(tmp, "public");
    fs.mkdirSync(site);
    for (const f of ["words.json", "challenge.json"]) fs.copyFileSync(path.join(PUBLIC, f), path.join(site, f));
    for (const d of ["word", "surah"]) fs.cpSync(path.join(PUBLIC, d), path.join(site, d), { recursive: true });
    fs.copyFileSync(path.join(ROOT, "firebase.json"), path.join(tmp, "firebase.json"));
    const next = JSON.parse(JSON.stringify(CH));
    const day = next.days.find((d) => !d.reelYt && !d.reelIg && !d.reelTt);
    assert.ok(day, "a day without links");
    day.reelIg = "https://www.instagram.com/reel/BBBBBBBBBBB/";
    day.reelYt = "https://www.youtube.com/watch?v=AAAAAAAAAAA";
    const slugs = buildRecords(SURAHS).filter((r) => day.w.some((w) => w[0] === r.no && w[1] === siteWordKey(r.word))).map((r) => r.slug);
    assert.ok(slugs.length, "the day's words have pages");
    for (const s of slugs) assert.strictEqual(block(fs.readFileSync(path.join(site, "word", s + ".html"), "utf8")), null, s + ": no links before");
    const { summary } = publishToTree({ surahs: SURAHS, challenge: next, rev: 1 }, { site, firebaseJson: path.join(tmp, "firebase.json"), noImages: true });
    for (const s of slugs) {
      assert.ok(summary.write.includes("word/" + s + ".html"), s + " is rewritten");
      const html = fs.readFileSync(path.join(site, "word", s + ".html"), "utf8"), v = ldOf(html)[2];
      assert.ok(v && v.embedUrl.endsWith("/AAAAAAAAAAA") && v.name.endsWith(DAY + day.d + OF_CH), s + ": the VideoObject of day " + day.d);
      assert.deepStrictEqual(hrefs(block(html)), [day.reelIg, day.reelYt], s + ": only the links the day has");
    }
    assert.ok(summary.write.filter((f) => f.startsWith("word/")).every((f) => slugs.includes(f.slice(5, -5))), "no other word page changes");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("CSP: only i.ytimg.com images and www.youtube-nocookie.com frames are added", async () => {
  const { policy } = await import("../scripts/csp-update.mjs");
  const dir = Object.fromEntries(policy().split("; ").map((d) => { const [k, ...v] = d.split(" "); return [k, v]; }));
  assert.deepStrictEqual(dir["img-src"], ["'self'", "data:", "blob:", "https://www.google.com", "https://i.ytimg.com"]);
  assert.deepStrictEqual(dir["frame-src"], ["https://ghareebalquran-d9ae5.firebaseapp.com", "https://www.youtube-nocookie.com"]);
  assert.ok(!/youtube\.com|ytimg/.test(dir["script-src"].join(" ") + dir["connect-src"].join(" ")), "no YouTube script or connection");
});

function staticServer(root, csp) {
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".woff2": "font/woff2" };
  return http.createServer((req, res) => {
    const p = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.join(root, p);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", "content-security-policy": csp });
    fs.createReadStream(file).pipe(res);
  });
}

test("browser: nothing from another site loads, the links are full targets, the app shows the same ones", { timeout: 120000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  let browser;
  try { browser = await chromium.launch(); } catch (e) { t.skip("chromium unavailable"); return; }
  const fb = JSON.parse(fs.readFileSync(path.join(ROOT, "firebase.json"), "utf8"));
  const csp = fb.hosting.headers.find((h) => h.source === "**").headers.find((h) => h.key === "Content-Security-Policy").value;
  const server = staticServer(PUBLIC, csp);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    const external = [];
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => { external.push(route.request().url()); return route.abort(); });
    const page = await context.newPage();
    const cspErrors = [];
    page.on("console", (m) => { if (m.type() === "error" && /Content Security Policy/i.test(m.text())) cspErrors.push(m.text()); });
    const LINKS = ".wpb :is(.vri,.vb)";
    const shown = () => page.$$eval(LINKS, (as) => as.map((a) => { const r = a.getBoundingClientRect(); return { href: a.href, w: r.width, h: r.height, left: r.left, right: innerWidth - r.right }; }));

    await page.goto(base + "/word/" + WITHOUT_VIDEO + ".html", { waitUntil: "load" });
    assert.strictEqual(await page.locator(".vrow,.vbig").count(), 0, "no links on a word without a video");

    const watchCard = WordView.VIDEO_ONLY[0];
    for (const slug of [WITH_VIDEO, watchCard]) {
      const { day } = await dayOf(slug), want = linksOf(day);
      assert.ok(want.length, slug + " has links");
      await page.goto(base + "/word/" + slug + ".html", { waitUntil: "load" });
      const links = await shown();
      assert.deepStrictEqual(links.map((l) => l.href), want, slug + ": the links on the static page");
      for (const l of links) assert.ok(l.w >= 44 && l.h >= 44 && l.left >= 0 && l.right >= 0, slug + ": a full target inside the page " + JSON.stringify([l.w, l.h, l.left, l.right]));
      assert.strictEqual(await page.locator("iframe").count(), 0, slug + ": no player");
      const route = await page.getAttribute("header a.pill", "href");
      await page.goto(base + "/index.html" + route.slice(1), { waitUntil: "load" });
      await page.waitForSelector(LINKS);
      assert.deepStrictEqual((await shown()).map((l) => l.href), want, slug + ": the same links in the app");
    }
    assert.deepStrictEqual(external.filter((u) => /youtube|ytimg|instagram|tiktok/.test(u)), [], "no request to a video platform");
    assert.deepStrictEqual(cspErrors, [], "no CSP error");
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});
