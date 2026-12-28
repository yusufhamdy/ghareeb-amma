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
  [...fs.readFileSync(path.join(PUB, "word", f), "utf8").matchAll(/data-play="([\d,]+)"/g)].flatMap((m) => m[1].split(","))));

test("both languages list the same reciters, and each has a folder", () => {
  assert.deepStrictEqual(english, arabic);
  assert.deepStrictEqual([...arabic].sort(), fs.readdirSync(path.join(PUB, "audio")).sort());
});

test("every reciter has every needed ayah and no other file", () => {
  assert.ok(needed.size > 0);
  const files = [...needed].map((id) => id + ".mp3").sort();
  for (const id of arabic) assert.deepStrictEqual(fs.readdirSync(path.join(PUB, "audio", id)).sort(), files, id);
});

test("a joined passage belongs to a listed reciter and contains its ayah", () => {
  const joined = new Function("return " + player.match(/var JOINED = (\{[\s\S]*?\n  \});/)[1])();
  for (const [id, passages] of Object.entries(joined)) {
    assert.ok(arabic.includes(id), id);
    for (const [ayah, [from, to]] of Object.entries(passages)) {
      assert.ok(needed.has(ayah), id + " " + ayah);
      assert.ok(from < to && from <= +ayah.slice(3) && +ayah.slice(3) <= to, id + " " + ayah);
    }
  }
});
