// Every reciter in the picker has a recitation for every ayah of the words, and nothing else is published.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const PUB = path.join(__dirname, "../public");
const player = fs.readFileSync(path.join(PUB, "player.js"), "utf8");
const lists = player.slice(player.indexOf("var RECITERS"), player.indexOf("var JOINED")).split("] : [");
const [english, arabic] = lists.map((l) => [...l.matchAll(/^    \["([a-z-]+)", /gm)].map((m) => m[1]));
const needed = new Set(fs.readdirSync(path.join(PUB, "word")).flatMap((f) =>
  [...fs.readFileSync(path.join(PUB, "word", f), "utf8").matchAll(/data-(?:play|ids)="([\d,]+)"/g)].flatMap((m) => m[1].split(","))));
const joined = new Function("return " + player.match(/var JOINED = (\{[\s\S]*?\n  \});/)[1])();

test("both languages list the same reciters, and each has a folder", () => {
  assert.deepStrictEqual(english, arabic);
  assert.deepStrictEqual([...arabic].sort(), fs.readdirSync(path.join(PUB, "audio")).sort());
});

test("every reciter has the file of every needed ayah and no file of another", () => {
  assert.ok(needed.size > 0);
  const from = player.indexOf("  function file("), to = player.indexOf("  // an ayah that another file", from);
  const file = new Function("JOINED", player.slice(from, to) + "return file")(joined);
  for (const id of arabic) {
    const files = fs.readdirSync(path.join(PUB, "audio", id)).map((f) => f.replace(/\.mp3$/, ""));
    assert.deepStrictEqual([...needed].filter((ayah) => !files.includes(file(ayah, [id]))), [], id + ": missing");
    assert.deepStrictEqual(files.filter((f) => !needed.has(f)), [], id + ": not needed");
  }
});

test("two ayat of one button that share a passage are played once", () => {
  const from = player.indexOf("  function span("), to = player.indexOf("  // \"Surah X", from);
  const once = new Function("JOINED", player.slice(from, to) + "return once")({ a: { "081015": [15, 16], "081016": [15, 16] }, b: { "081016": [16, 17] }, c: { "081015": [14, 15], "081016": [15, 16] } });
  const pair = ["081015", "081016"];
  assert.deepStrictEqual(once(pair, ["a"]), ["081015"]);
  assert.deepStrictEqual(once(pair, ["b"]), pair);
  assert.deepStrictEqual(once(pair, ["c"]), ["081016"]);
  assert.deepStrictEqual(once(pair, ["none"]), pair);
});

test("a joined passage belongs to a listed reciter and contains its ayah", () => {
  for (const [id, passages] of Object.entries(joined)) {
    assert.ok(arabic.includes(id), id);
    for (const [ayah, [from, to]] of Object.entries(passages)) {
      assert.ok(needed.has(ayah), id + " " + ayah);
      assert.ok(from < to && from <= +ayah.slice(3) && +ayah.slice(3) <= to, id + " " + ayah);
    }
  }
});
