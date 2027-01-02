"use strict";
/*
 * supplement.test.js - a word's supplement (ayahs[i].supplement: a text below its meaning, such as a hadith) and the
 * approved meanings (data/approved-meanings.json):
 *   - the publish check: its shape, and the ayah it quotes is the one it names;
 *   - the word page, static and in the app, Arabic and English: below the source, as written, the ayah in the Mushaf's page
 *     fonts; a word without one shows nothing, and search, the quiz and the meanings file do not have it;
 *   - the admin (demo mode): added, checked, changed and removed;
 *   - the launch script lets exactly the approved changes through.
 * Messages name slugs and fields, never the text. ASCII only.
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
const clone = (x) => JSON.parse(JSON.stringify(x));
const WORDS = JSON.parse(read("words.json")), APPROVED = require("../data/approved-meanings.json");
const load = (f) => import(pathToFileURL(path.join(ROOT, "scripts", f)).href);
const SUP = APPROVED.supplements[0], SLUG = SUP.slug;
const STORED = { header: SUP.header, text: SUP.text, badge: SUP.badge, ayahRef: SUP.ayahRef };
const SI = WORDS.findIndex((s) => s.ayahs.some((a) => a.supplement)), WI = WORDS[SI].ayahs.findIndex((a) => a.supplement);
const [BEFORE_AYAH, AFTER_AYAH] = [SUP.text.split("\ufd3f")[0], SUP.text.split("\ufd3e")[1]];

test("one word has a supplement: the approved one, exactly", () => {
  assert.deepStrictEqual(WORDS.flatMap((s) => s.ayahs.filter((a) => a.supplement).map((a) => a.supplement)), [STORED]);
});

test("the publish check refuses a supplement that is not whole, and keeps its keys in order", async () => {
  const { validateShape, normaliseSurahs } = await load("publish-build.mjs");
  const withSup = (v) => { const w = clone(WORDS); w[SI].ayahs[WI].supplement = v; return w; };
  validateShape(withSup({ header: "h", text: "no ayah", badge: "b" }));
  const turned = Object.fromEntries(Object.entries(STORED).reverse());
  assert.strictEqual(JSON.stringify(normaliseSurahs(withSup(turned))), JSON.stringify(WORDS));
  for (const [v, why] of [
    ["text", /supplement: not an object/],
    [{ ...STORED, note: "x" }, /unknown key "note"/],
    [{ ...STORED, header: " " }, /header is not a non-empty string/],
    [{ header: "h", text: "t" }, /badge is not a non-empty string/],
    [{ ...STORED, ayahRef: "83:99" }, /ayahRef is not an ayah/],
    [{ ...STORED, ayahRef: undefined }, /ayahRef is not an ayah/],
    [{ ...STORED, ayahRef: "83:15" }, /quotes another ayah/],
    [{ ...STORED, text: BEFORE_AYAH }, /quotes another ayah/],
  ]) assert.throws(() => validateShape(withSup(v)), why);
});

test("the static page shows it below the source, as written, and only on its word", async () => {
  for (const dir of ["word", "en/word"]) {
    const html = read(dir + "/" + SLUG + ".html"), at = ['class="msr"', 'class="sup"', 'class="sph"', 'class="spt"', 'class="spb"'].map((x) => html.indexOf(x));
    assert.ok(at.every((x, i) => x > 0 && (!i || x > at[i - 1])), dir + ": order");
    assert.ok(html.includes('<p class="sph">' + SUP.header + '</p><p class="spt">' + BEFORE_AYAH) && html.includes(AFTER_AYAH + '</p><p class="spb">' + SUP.badge + "</p>"), dir + ": the exact text");
    assert.ok(/<p class="spt">[^<]*<span class="q"><span class="qcf" /.test(html), dir + ": the ayah in the page glyphs");
    const others = fs.readdirSync(path.join(PUBLIC, dir)).filter((f) => f !== SLUG + ".html" && read(dir + "/" + f).includes('class="sup"'));
    assert.deepStrictEqual(others, [], dir);
  }
  assert.ok(read("en/word/" + SLUG + ".html").includes('<div class="mlb">Hadith</div><div lang="ar" dir="rtl">'), "the English page: an English label, the text in Arabic");
  assert.ok(!read("word/" + SLUG + ".html").includes(">Hadith<"));
  assert.deepStrictEqual(JSON.parse(read("en/meanings.json")).supplements, {}, "no translation until one is approved");
});

test("an approved English supplement is shown after the Arabic one, and only for the text it was made from", async () => {
  const english = require("../shared/english.js");
  english.SUPPLEMENTS[SLUG] = [english.keyOf([SUP.header, SUP.text, SUP.badge].join("\n")), "An English text."];
  try {
    const { buildSite } = await load("publish-build.mjs"), files = buildSite(WORDS, JSON.parse(read("challenge.json"))).files;
    assert.ok(files["en/word/" + SLUG + ".html"].includes('</p></div><p class="spt">An English text.</p>'));
    assert.ok(!files["word/" + SLUG + ".html"].includes("An English text."));
    assert.strictEqual(english.supplementOf(SLUG, { ...STORED, badge: "other" }), null);
  } finally { delete english.SUPPLEMENTS[SLUG]; }
});

test("the launch script: exactly the approved meanings and the supplement, and it stops on anything else", async () => {
  const { plan } = await load("add-words-firestore.mjs");
  const old = () => JSON.parse(execFileSync("git", ["show", "8f760b4:public/words.json"], { cwd: ROOT, encoding: "utf8" }));
  const p = plan(old(), WORDS);
  assert.deepStrictEqual([p.stop, p.meanings, p.supplements, p.before, p.after], [[], 69, 1, 73, 279]);
  const edited = old(), m = APPROVED.meanings[0], s = edited.find((x) => x.meanings.includes(m.oldMeaning));
  s.meanings[s.meanings.indexOf(m.oldMeaning)] += " ";
  assert.throws(() => plan(edited, WORDS), new RegExp("the meaning of " + m.slug + " is not"));
  // another meaning changed in the admin meanwhile: kept by the script, but not this checkout's words.json
  const other = old(), free = new Set(APPROVED.meanings.map((x) => x.oldMeaning)), o = other.find((x) => x.meanings.some((y) => !free.has(y)));
  o.meanings[o.meanings.findIndex((y) => !free.has(y))] += " ";
  assert.deepStrictEqual(plan(other, WORDS).stop, ["the result is not this checkout's public/words.json"]);
});

test("browser: the app's word page, and the admin adds, checks and removes it", { timeout: 120000 }, async (t) => {
  let br;
  try { br = await require("playwright").chromium.launch(); } catch (e) { t.skip("chromium unavailable"); return; }
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf" };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/firebase-config.js") { res.writeHead(200, { "content-type": types[".js"] }); res.end("window.FIREBASE_CONFIG=null;"); return; }
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(PUBLIC, p);
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("nf"); return; }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    for (const lang of ["", "/en"]) {
      const p = await br.newPage({ viewport: { width: 360, height: 800 } });
      await p.goto(base + lang + "/#/word/83-" + WI);
      await appReady(p);
      await p.waitForSelector(".sup .qcf.on");
      const box = await p.$eval(".sup [lang=ar]", (e) => ({ header: e.querySelector(".sph").textContent, before: e.querySelector(".spt").firstChild.data, badge: e.querySelector(".spb").textContent, dir: getComputedStyle(e).direction,
        small: parseFloat(getComputedStyle(e.querySelector(".spt")).fontSize) < parseFloat(getComputedStyle(document.querySelector(".mn")).fontSize), wide: document.documentElement.scrollWidth > innerWidth }));
      assert.deepStrictEqual(box, { header: SUP.header, before: BEFORE_AYAH, badge: SUP.badge, dir: "rtl", small: true, wide: false }, "app" + lang);
      const other = await p.evaluate((slug) => { const w = W.find((x) => x.slug !== slug); return { at: w.id, found: W.filter((x) => x.skm.includes(QText.searchNorm(W.find((y) => y.slug === slug).ay.supplement.badge))).length }; }, SLUG);
      assert.strictEqual(other.found, 0, "search does not read it");
      await p.evaluate((id) => { location.hash = "#/word/" + id; }, other.at);
      await p.waitForFunction(() => !document.querySelector(".sup") && document.querySelector(".wp"));
      await p.close();
    }

    const p = await br.newPage({ viewport: { width: 900, height: 900 } }), errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript((d) => { if (!localStorage.getItem("gqad")) localStorage.setItem("gqad", d); }, JSON.stringify({ rev: 1, surahs: WORDS }));
    const open = async () => {
      await p.goto(base + "/admin/index.html");
      await p.click('[data-a="tab"][data-v="w"]');
      await p.click('[data-a="editW"][data-v="' + SI + "." + WI + '"]');
      await p.waitForSelector("#e-sp-text");
    };
    const stored = () => p.evaluate(([s, w]) => JSON.parse(localStorage.getItem("gqad")).surahs[s].ayahs[w], [SI, WI]);
    const save = async (rev) => { await p.click('[data-a="saveW"]'); await p.waitForFunction((r) => JSON.parse(localStorage.getItem("gqad")).rev === r, rev); };
    await open();
    for (const k of Object.keys(STORED)) assert.strictEqual(await p.inputValue("#e-sp-" + k), STORED[k], k);
    await p.fill("#e-m", "changed meaning");
    await save(2);
    assert.deepStrictEqual((await stored()).supplement, STORED, "an edit of the meaning leaves it as it was");

    await open();
    for (const [k, v] of [["ayahRef", "83:15"], ["badge", ""]]) {
      await p.fill("#e-sp-" + k, v);
      await p.click('[data-a="saveW"]');
      await p.waitForSelector("#e-sp-" + (k === "badge" ? k : "text") + '[aria-invalid="true"]');
    }
    await p.fill("#e-sp-ayahRef", STORED.ayahRef);
    await p.fill("#e-sp-badge", "new badge");
    await save(3);
    assert.deepStrictEqual((await stored()).supplement, { ...STORED, badge: "new badge" });

    await open();
    for (const k of Object.keys(STORED)) await p.fill("#e-sp-" + k, "");
    await save(4);
    assert.ok(!("supplement" in await stored()), "an emptied one is not stored");
    assert.deepStrictEqual(errs, []);
  } finally { await br.close(); server.close(); }
});
