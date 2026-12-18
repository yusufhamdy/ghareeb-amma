"use strict";
/*
 * word-video.test.js - the "watch the explanation" card on the static word pages (scripts/publish-build.mjs,
 * public/video.js).
 *
 * Build: the YouTube id from every link form; a word whose challenge day has a YouTube link gets the card (its day,
 * its platform links in order, rel/target) and a VideoObject next to the unchanged JSON-LD; a word without one gets
 * neither. The committed pages match the committed challenge, and a Publish run (publishToTree) adds the card to a
 * day's words as soon as the day has a link, with no code change. CSP: only i.ytimg.com (images) and
 * www.youtube-nocookie.com (frames) are added. Browser (390x844, under the site's CSP): nothing from YouTube loads
 * before the tap, the thumbnail is lazy, the 9:16 box doesn't move when it loads, and the tap swaps in the player
 * in the same box. ASCII only. The browser part skips cleanly when Chromium is unavailable.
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

const build = () => import("../scripts/publish-build.mjs");
let WITHOUT_VIDEO; // the first word page (by slug) whose word is in no day with a YouTube link
test.before(async () => {
  const { buildRecords, siteWordKey } = await build();
  const linked = new Set(CH.days.filter((d) => d.reelYt).flatMap((d) => d.w.map((w) => w[0] + "::" + w[1])));
  WITHOUT_VIDEO = buildRecords(SURAHS).map((r) => [r.slug, r.no + "::" + siteWordKey(r.word)]).filter(([, k]) => !linked.has(k)).map(([s]) => s).sort()[0];
});
const ldOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const card = (html) => (html.match(/<div class="g card vcard wv">[\s\S]*?<\/div><\/div><\/div>/) || [])[0] || null;
const hrefs = (html) => [...html.matchAll(/<a class="btn o vb" href="([^"]+)" target="_blank" rel="noopener">/g)].map((m) => m[1]);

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

test("the card on a word with a video: its day, its links in order, the facade, the script and the VideoObject", async () => {
  const { day, r } = await dayOf(WITH_VIDEO);
  assert.ok(day && day.reelYt, WITH_VIDEO + " is in a day with a YouTube link");
  const html = read("word/" + WITH_VIDEO + ".html");
  const c = card(html);
  assert.ok(c, "the card is there");
  assert.ok(c.includes("<h2>" + WATCH + "</h2>"), "title");
  assert.ok(c.includes('<div class="m">' + DAY + day.d + OF_CH + "</div>"), "subtitle with the day number in Western digits");
  const want = ["reelIg", "reelTt", "reelYt"].filter((k) => day[k]).map((k) => day[k]);
  assert.deepStrictEqual(hrefs(c), want, "the day's links, Instagram, TikTok, YouTube");
  assert.ok(c.includes('data-n="' + want.length + '"'));
  const { youtubeId } = await build();
  const id = youtubeId(day.reelYt);
  assert.ok(c.includes('<a class="yt" href="' + day.reelYt + '" data-yt="' + id + '"'), "the facade links to the video");
  assert.ok(c.includes('<img src="https://i.ytimg.com/vi/' + id + '/hqdefault.jpg" alt="" width="480" height="360" loading="lazy" decoding="async">'), "lazy thumbnail");
  assert.ok(!/<iframe/i.test(html), "no player in the page");
  assert.deepStrictEqual([...html.matchAll(/<script[^>]* src="([^"]+)"/g)].map((m) => m[1]).filter((s) => !s.startsWith("/") && !s.includes("cloudflareinsights")), [], "no third-party script");
  assert.ok(html.includes('<script src="/video.js" defer></script>'), "the facade script");
  // the card sits after the meaning card and before the next-word pill
  const i = html.indexOf(c), meaning = html.lastIndexOf('<div class="g card"><div class="m">', i), nx = html.indexOf('class="g pnb nx"', i);
  assert.ok(meaning > 0 && meaning < i && nx > i, "order: meaning card, video card, next word");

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

test("a word without a video: no card, no script, no VideoObject; the other JSON-LD is unchanged", async () => {
  const { day } = await dayOf(WITHOUT_VIDEO);
  assert.ok(!day || !day.reelYt, WITHOUT_VIDEO + " has no video");
  const html = read("word/" + WITHOUT_VIDEO + ".html");
  assert.strictEqual(card(html), null);
  assert.ok(!html.includes("video.js") && !html.includes("ytimg") && !html.includes("youtube"));
  assert.deepStrictEqual(ldOf(html).map((x) => x["@type"]), ["DefinedTerm", "BreadcrumbList"]);
  // with a video, the page's own JSON-LD, title, description and canonical stay exactly as they were
  const { buildRecords, renderWordPage } = await build();
  const r = buildRecords(SURAHS).find((x) => x.slug === WITHOUT_VIDEO);
  const plain = renderWordPage({ ...r, video: null });
  const withV = renderWordPage({ ...r, video: { day: 3, id: "AAAAAAAAAAA", url: "https://youtu.be/AAAAAAAAAAA", at: "2026-11-27T22:00:00+02:00", links: [["reelYt", "https://youtu.be/AAAAAAAAAAA"]] } });
  assert.deepStrictEqual(ldOf(withV).slice(0, 2), ldOf(plain));
  const head = (h) => h.slice(0, h.indexOf('<script type="application/ld+json">'));
  assert.strictEqual(head(withV), head(plain), "title, meta and canonical unchanged");
});

test("every committed word page has the card exactly when its day has a YouTube link", async () => {
  const { buildRecords, siteWordKey } = await build();
  let withCard = 0;
  for (const r of buildRecords(SURAHS)) {
    const day = CH.days.find((d) => d.w.some((w) => w[0] === r.no && w[1] === siteWordKey(r.word)));
    const has = !!card(read("word/" + r.slug + ".html"));
    assert.strictEqual(has, !!(day && day.reelYt), r.slug);
    if (has) {
      withCard++;
      assert.ok(read("word/" + r.slug + ".html").includes('<div class="m">' + DAY + day.d + OF_CH + "</div>"), r.slug + ": day " + day.d);
    }
  }
  assert.ok(withCard > 0);
});

test("Publish adds the card when a day gets its links in the admin, without code changes", async () => {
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
    for (const s of slugs) assert.strictEqual(card(fs.readFileSync(path.join(site, "word", s + ".html"), "utf8")), null, s + ": no card before");
    const { summary } = publishToTree({ surahs: SURAHS, challenge: next, rev: 1 }, { site, firebaseJson: path.join(tmp, "firebase.json"), noImages: true });
    for (const s of slugs) {
      assert.ok(summary.write.includes("word/" + s + ".html"), s + " is rewritten");
      const c = card(fs.readFileSync(path.join(site, "word", s + ".html"), "utf8"));
      assert.ok(c && c.includes('data-yt="AAAAAAAAAAA"') && c.includes(DAY + day.d + OF_CH), s + ": the card with day " + day.d);
      assert.deepStrictEqual(hrefs(c), [day.reelIg, day.reelYt], s + ": only the links the day has");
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

test("browser: no YouTube before the tap, a lazy thumbnail in a fixed 9:16 box, the player on the tap", { timeout: 120000 }, async (t) => {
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
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => {
      const u = route.request().url();
      external.push(u);
      if (u.startsWith("https://i.ytimg.com/")) return route.fulfill({ status: 200, contentType: "image/png", body: fs.readFileSync(path.join(PUBLIC, "icon-192.png")) });
      if (u.startsWith("https://www.youtube-nocookie.com/embed/")) return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>player</title>" });
      return route.abort();
    });
    const page = await context.newPage();
    const cspErrors = [];
    page.on("console", (m) => { if (m.type() === "error" && /Content Security Policy/i.test(m.text())) cspErrors.push(m.text()); });
    await page.addInitScript(() => {
      window.__shifts = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__shifts.push(e.sources.some((s) => s.node && s.node.closest && s.node.closest(".wv .yt"))); }).observe({ type: "layout-shift", buffered: true });
    });

    // a word without a video
    await page.goto(base + "/word/" + WITHOUT_VIDEO + ".html", { waitUntil: "load" });
    assert.strictEqual(await page.locator(".wv").count(), 0, "no card");

    external.length = 0;
    await page.goto(base + "/word/" + WITH_VIDEO + ".html", { waitUntil: "load" });
    const box = () => page.evaluate(() => {
      const yt = document.querySelector(".wv .yt"), r = yt.getBoundingClientRect(), c = yt.parentElement.getBoundingClientRect();
      return { w: r.width, h: r.height, x: r.left, y: r.top + scrollY, cardW: c.width, cx: c.left + c.width / 2, iframes: document.querySelectorAll("iframe").length };
    });
    const before = await box();
    assert.strictEqual(before.iframes, 0, "no iframe before the tap");
    assert.strictEqual(await page.locator(".wv .yt img").getAttribute("loading"), "lazy");
    assert.ok(Math.abs(before.h - before.w * 16 / 9) < 1, "9:16 box");
    assert.ok(before.w > before.cardW * 0.4 && before.w < before.cardW * 0.6, "about half the column");
    assert.ok(Math.abs(before.x + before.w / 2 - before.cx) < 1, "centered");

    await page.locator(".wv .yt").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => { const i = document.querySelector(".wv .yt img"); return i && i.complete && i.naturalWidth > 0; });
    const loaded = await box();
    assert.deepStrictEqual([loaded.w, loaded.h, loaded.y], [before.w, before.h, before.y], "the box doesn't move when the thumbnail loads");
    assert.ok(external.some((u) => u.startsWith("https://i.ytimg.com/vi/")), "the thumbnail loads");
    assert.ok(!external.some((u) => /youtube/.test(u)), "still no YouTube request before the tap");
    assert.ok(!(await page.evaluate(() => window.__shifts)).includes(true), "no layout shift inside the video box");

    await page.locator(".wv .yt").click();
    const frame = page.locator(".wv .yt iframe");
    await frame.waitFor();
    const src = await frame.getAttribute("src");
    const id = src.split("/embed/")[1].split("?")[0];
    assert.match(src, /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}\?autoplay=1&playsinline=1&rel=0$/);
    assert.ok(external.some((u) => u.startsWith("https://www.youtube-nocookie.com/embed/" + id)), "the player loads on the tap");
    assert.match(await frame.getAttribute("allow"), /autoplay/);
    const after = await page.evaluate(() => { const r = document.querySelector(".wv .yt").getBoundingClientRect(); return { w: r.width, h: r.height, y: r.top + scrollY }; });
    assert.deepStrictEqual([after.w, after.h, after.y], [before.w, before.h, before.y], "the player takes the thumbnail's box");
    assert.deepStrictEqual(cspErrors, [], "the CSP allows the thumbnail and the player");
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});
