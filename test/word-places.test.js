"use strict";
/*
 * word-places.test.js - the words, sources and places added in 2026-12 (data/new-words.json, shared/new-words.js):
 *   - added to the words as they were before, with the approved meanings (data/approved-meanings.json), they give exactly
 *     public/words.json: no old word, ayah or address changes, and no other meaning;
 *   - the app: a repeated word is one word; its chips switch the ayah in place, it is listed in each of its surahs, and one
 *     search result names all its places;
 *   - the admin (demo mode): the editor shows the source, the places and the video links, and a save keeps or changes them.
 * ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { pathToFileURL } = require("url");
const { execFileSync } = require("child_process");
const { appReady } = require("../scripts/ci/settle.cjs");

const ROOT = path.resolve(__dirname, ".."), PUBLIC = path.join(ROOT, "public");
const read = (f) => fs.readFileSync(path.join(PUBLIC, f), "utf8");
const WORDS = JSON.parse(read("words.json"));
const FILE = require("../data/new-words.json"), APPROVED = require("../data/approved-meanings.json");
const { addWords } = require("../shared/new-words.js");
const BEFORE = "8f760b4"; // the last commit of words.json without them

function staticServer() {
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf" };
  return http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/firebase-config.js") { res.writeHead(200, { "content-type": types[".js"] }); res.end("window.FIREBASE_CONFIG=null;"); return; }
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(PUBLIC, p);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("nf"); return; }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
}

let br, server, base;
test.before(async () => {
  try { br = await require("playwright").chromium.launch(); } catch (e) { br = null; return; }
  server = staticServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port;
});
test.after(async () => { if (br) { await br.close(); server.close(); } });

test("the owner's files added to the words before them give words.json; only the approved meanings change", async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, "scripts", "publish-build.mjs")).href);
  const old = JSON.parse(execFileSync("git", ["show", BEFORE + ":public/words.json"], { cwd: ROOT, encoding: "utf8" }));
  assert.deepStrictEqual([FILE.new.length, FILE.existingSources.length], [206, 73]);
  const next = mod.normaliseSurahs(addWords(old, FILE, APPROVED));
  assert.deepStrictEqual(next, WORDS);
  const a = mod.buildRecords(old), b = new Map(mod.buildRecords(WORDS).map((r) => [r.slug, r]));
  const meanings = new Map(APPROVED.meanings.map((m) => [m.slug, m]));
  assert.strictEqual(meanings.size, 69);
  // the app's id of a word is its position in its surah, in the order of the ayat; visitors' links hold it
  const id = (r) => a.filter((x) => x.no === r.no).sort((x, y) => x.ayah.segments[0].num - y.ayah.segments[0].num || x.idx - y.idx).indexOf(r);
  for (const r of a) {
    const n = b.get(r.slug);
    assert.ok(n, r.slug + " keeps its page");
    const m = meanings.get(r.slug);
    assert.deepStrictEqual([n.word, n.meaning, n.no, n.idx, n.ayah.segments], [r.word, m ? m.meaning : r.meaning, r.no, id(r), r.ayah.segments], r.slug);
    if (m) assert.strictEqual(n.source, m.source, r.slug);
  }
  assert.throws(() => addWords(next, FILE, APPROVED), "it cannot be added twice");
});

test("the app: chips, the word in each of its surahs, one search result with every place", async (t) => {
  if (!br) { t.skip("chromium unavailable"); return; }
  const p = await br.newPage({ viewport: { width: 390, height: 844 } });
  await p.addInitScript(() => { localStorage.setItem("gq-ld", "1"); localStorage.setItem("gq-set", JSON.stringify({ cm: true, snd: false })); });
  await p.goto(base + "/#/");
  await appReady(p);
  const w = await p.evaluate(() => { const x = W.find((e) => e.pl.length > 1 && e.pl[1].no !== e.pl[0].no); return { id: x.id, word: x.word, keys: x.pl.map((k) => k.key), names: x.pl.map((k) => k.s.name + " " + k.label), other: x.pl[1].no }; });
  await p.evaluate((id) => { location.hash = "#/word/" + id; }, w.id);
  await p.waitForSelector(".mpl .pch");
  assert.deepStrictEqual(await p.$$eval(".mpl .pch", (l) => l.map((e) => e.textContent.trim())), w.names);
  const at = () => p.$eval(".wpy .ay:not([hidden])", (e) => e.getAttribute("data-at"));
  assert.strictEqual(await at(), w.keys[0]);
  await p.focus('.pch[data-place="' + w.keys[1] + '"]');
  await p.keyboard.press("Enter");
  await p.waitForSelector('.wpy .ay[data-at="' + w.keys[1] + '"]:not([hidden])');
  assert.deepStrictEqual(await p.$$eval(".pch", (l) => l.map((e) => e.getAttribute("aria-pressed"))), w.keys.map((k, i) => String(i === 1)));
  assert.ok((await p.$eval(".pch", (e) => e.getBoundingClientRect().height)) >= 44, "the chips are 44 px tall");
  await p.evaluate((n) => { location.hash = "#/surah/" + n; }, w.other);
  await p.click('.rs a[data-r="#/word/' + w.id + "/" + w.keys[1] + '"]');
  await p.waitForSelector('.wpy .ay[data-at="' + w.keys[1] + '"]:not([hidden])');
  await p.evaluate(() => { location.hash = "#/"; });
  await p.fill("#q", w.word);
  await p.waitForSelector("#res .row");
  const rows = await p.$$eval("#res .row", (l) => l.map((e) => e.textContent));
  assert.strictEqual(rows.filter((x) => w.names.every((n) => x.includes(n))).length, 1);
  await p.close();
});

test("the admin: a save keeps the source, the places and the links, and changes only what was edited", async (t) => {
  if (!br) { t.skip("chromium unavailable"); return; }
  const si = WORDS.findIndex((s) => s.ayahs.some((a) => a.also)), wi = WORDS[si].ayahs.findIndex((a) => a.also), was = WORDS[si].ayahs[wi];
  const p = await br.newPage({ viewport: { width: 900, height: 900 } }), errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.addInitScript((d) => { if (!localStorage.getItem("gqad")) localStorage.setItem("gqad", d); }, JSON.stringify({ rev: 1, surahs: WORDS }));
  const open = async () => {
    await p.goto(base + "/admin/index.html");
    await p.click('[data-a="tab"][data-v="w"]');
    await p.click('[data-a="editW"][data-v="' + si + "." + wi + '"]');
    await p.waitForSelector("#e-src");
  };
  const stored = () => p.evaluate(([s, w]) => JSON.parse(localStorage.getItem("gqad")).surahs[s].ayahs[w], [si, wi]);
  const save = async (rev) => { await p.click('[data-a="saveW"]'); await p.waitForFunction((r) => JSON.parse(localStorage.getItem("gqad")).rev === r, rev); };
  await open();
  assert.strictEqual(await p.inputValue("#e-src"), was.source);
  assert.strictEqual(await p.locator('[data-a="delP"]').count(), was.also.length);
  await p.fill("#e-m", "changed meaning");
  await save(2);
  assert.deepStrictEqual(await stored(), was, "a meaning edit leaves the ayah entry as it was");

  await open();
  await p.fill("#e-yt", "https://example.com/x");
  await p.click('[data-a="saveW"]');
  await p.waitForSelector('#e-yt[aria-invalid="true"]');
  await p.fill("#e-yt", "https://youtu.be/abc");
  await p.fill("#e-src", "");
  for (let i = was.also.length; i; i--) await p.click('[data-a="delP"][data-v="0"]');
  await save(3);
  const { source, also, ...rest } = was;
  assert.deepStrictEqual(await stored(), { ...rest, reelYt: "https://youtu.be/abc" }, "an emptied field is not stored");

  await open();
  await p.waitForFunction(() => QT);
  await p.click('[data-a="addP"]');
  await p.selectOption('[data-f="al.0.no"]', String(also[0].no));
  await p.fill('[data-f="al.0.label"]', String(also[0].label));
  await p.waitForSelector(".apv .qcf.on .w", { state: "attached" });
  await p.click('[data-a="saveW"]');
  await p.waitForSelector("#md .ferr");
  // a glyph word's box has no height (qcf.css), so the click goes to the middle of its text
  const g = await p.$eval(".apv .qcf-g .w", (e) => { e.scrollIntoView({ block: "center" }); const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
  await p.mouse.click(...g);
  await save(4);
  const saved = (await stored()).also;
  assert.deepStrictEqual([saved.length, saved[0].no, String(saved[0].label), saved[0].segments.length], [1, also[0].no, String(also[0].label), 1]);
  assert.ok(saved[0].segments[0].hl, "the picked word is marked");
  assert.deepStrictEqual(errs, []);
  await p.close();
});
