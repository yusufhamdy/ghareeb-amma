/*
 * challenge-schedule-changes.test.js - schedule changes (owner decision, 2026-12): from day 18 the challenge opens one
 * day every 2 days, starting Sat 12 Dec 2026 at 22:00 Cairo (schedule [{ from: 18, date: "2026-12-12", every: 2 }]).
 *
 *   - shared/challenge.js: day 18 opens 2026-12-12 22:00 Cairo, nothing opens on 12-11 or 12-13, day 19 on 12-14,
 *     day 30 on 2027-01-05; days 1-17 stay as they are; a schedule across the daylight-saving changes; validation;
 *     the public file carries the field only when there is an entry;
 *   - public/admin/challenge-logic.js gives the same answers (the admin preview and its checks);
 *   - public/index.html (released(), dayOpensAt, lockMsg, the header): the same answers in a browser, and day 18 opens
 *     at 22:00 without a reload;
 *   - the admin: the settings save sends the field "schedule" only when there is at least one entry (so saves keep
 *     working with the Firestore rules from before it), the preview, and a bad row blocks the save;
 *   - the publish build refuses a bad schedule; seeding keeps it.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const C = require("../shared/challenge.js");
const CL = require("../public/admin/challenge-logic.js");
const { buildFirestoreChallenge } = require("../src/utils/migrate.js");
const { serve } = require("../scripts/checks/lib.js");

const PUBLIC = path.join(__dirname, "..", "public");
const days = JSON.parse(fs.readFileSync(path.join(PUBLIC, "challenge.json"), "utf8")).days;
const SCH = [{ from: 18, date: "2026-12-12", every: 2 }];
const NEW = { startDate: "2026-11-25", releasedUpTo: 17, schedule: SCH, days };
const TEMP = { startDate: "2026-11-25", releasedUpTo: 17, days }; // the admin's temporary values, before the change
const at = (iso) => Date.parse(iso);
const iso = (t) => new Date(t).toISOString();
// Cairo is UTC+2 in December and January: 22:00 Cairo is 20:00Z
const cairo = (date, hm) => { const [h, m] = hm.split(":").map(Number); return at(date + "T00:00:00Z") + ((h - 2) * 60 + m) * 60000; };

test("shared rule: day 18 opens 2026-12-12 22:00 Cairo, then one day every 2 days to day 30 on 2027-01-05", () => {
  assert.strictEqual(days.length, 30);
  assert.strictEqual(iso(C.dayOpensAt(NEW, 18)), "2026-12-12T20:00:00.000Z");
  assert.strictEqual(iso(C.dayOpensAt(NEW, 19)), "2026-12-14T20:00:00.000Z");
  assert.strictEqual(iso(C.dayOpensAt(NEW, 30)), "2027-01-05T20:00:00.000Z");
  for (let n = 18; n <= 30; n++) assert.strictEqual(C.dayDate(NEW, n), C.addDays("2026-12-12", (n - 18) * 2), "day " + n);
  assert.strictEqual(C.computeUnlocked(NEW, {}, cairo("2026-12-12", "21:59") + 59999), 17, "21:59:59.999: day 18 still locked");
  assert.strictEqual(C.computeUnlocked(NEW, {}, cairo("2026-12-12", "22:00")), 18, "22:00: day 18 open");
  assert.strictEqual(C.computeUnlocked(NEW, {}, cairo("2027-01-05", "21:59")), 29);
  assert.strictEqual(C.computeUnlocked(NEW, {}, cairo("2027-01-05", "22:00")), 30);
  assert.strictEqual(C.computeUnlocked(NEW, {}, at("2027-03-01T00:00:00Z")), 30);
});

test("shared rule: nothing opens on 2026-12-11 or 2026-12-13 (the temporary values would open day 19 on 12-13)", () => {
  for (const hm of ["00:00", "21:59", "22:00", "23:59"]) {
    assert.strictEqual(C.computeUnlocked(NEW, {}, cairo("2026-12-11", hm)), 17, "12-11 " + hm);
    assert.strictEqual(C.computeUnlocked(NEW, {}, cairo("2026-12-13", hm)), 18, "12-13 " + hm);
  }
  assert.strictEqual(C.computeUnlocked(NEW, {}, cairo("2026-12-14", "21:59")), 18);
  assert.strictEqual(C.computeUnlocked(NEW, {}, cairo("2026-12-14", "22:00")), 19);
  // why the change is needed: without it day 19 opens a day early
  assert.strictEqual(C.computeUnlocked(TEMP, {}, cairo("2026-12-13", "22:00")), 19);
});

test("shared rule: days 1-17 stay as they are; the field changes nothing until its first day", () => {
  for (const t of [cairo("2026-12-10", "23:00"), cairo("2026-12-11", "22:30"), cairo("2026-12-12", "21:00")]) {
    assert.strictEqual(C.computeUnlocked(NEW, {}, t), C.computeUnlocked(TEMP, {}, t));
    for (let n = 1; n <= 17; n++) assert.strictEqual(C.dayStatus(NEW, n, { done: [1, 2] }, t), C.dayStatus(TEMP, n, { done: [1, 2] }, t), "day " + n);
  }
  for (let n = 1; n <= 17; n++) assert.strictEqual(C.dayOpensAt(NEW, n), C.dayOpensAt(TEMP, n));
  // the days, their words and their order are untouched
  assert.deepStrictEqual(C.sanitizePublicChallenge(NEW).days, C.sanitizePublicChallenge(TEMP).days);
});

test("shared rule: 22:00 Cairo wall-clock time across the daylight-saving changes (April and October)", () => {
  const dst = { startDate: "2026-04-10", releasedUpTo: null, schedule: [{ from: 5, date: "2026-04-20", every: 2 }, { from: 15, date: "2026-10-24", every: 3 }], days };
  assert.deepStrictEqual(C.validateSchedule(dst), []);
  const utcHours = new Set();
  for (let n = 1; n <= 30; n++) {
    const t = C.dayOpensAt(dst, n), p = C.cairoParts(t);
    assert.deepStrictEqual([p.date, p.hour, p.minute, p.second], [C.dayDate(dst, n), 22, 0, 0], "day " + n + " opens at 22:00 Cairo");
    assert.strictEqual(C.computeUnlocked(dst, {}, t - 1), n - 1, "day " + n + ": not a millisecond early");
    assert.strictEqual(C.computeUnlocked(dst, {}, t), n, "day " + n + ": open at its time");
    utcHours.add(new Date(t).getUTCHours());
  }
  assert.deepStrictEqual([...utcHours].sort(), [19, 20], "both offsets are covered (UTC+3 summer, UTC+2 winter)");
});

test("validation: what the admin blocks and the publish build refuses", () => {
  const v = (schedule, extra) => C.validateSchedule(Object.assign({ startDate: "2026-11-25", days, schedule }, extra || {})).map((e) => e.i + ":" + e.code);
  assert.deepStrictEqual(v(SCH), []);
  assert.deepStrictEqual(v(undefined), []);
  assert.deepStrictEqual(v([]), []);
  assert.deepStrictEqual(v([{ from: 18, date: "2026-12-11", every: 2 }]), ["0:early"], "day 17 is on 12-11 by the start date: day 18 must come after it");
  assert.deepStrictEqual(v([{ from: 1, date: "2026-12-12", every: 2 }]), ["0:from"]);
  assert.deepStrictEqual(v([{ from: 31, date: "2026-12-12", every: 2 }]), ["0:from"]);
  assert.deepStrictEqual(v([{ from: 18.5, date: "2026-12-12", every: 2 }]), ["0:from"]);
  assert.deepStrictEqual(v([{ from: 18, date: "2026-12-12", every: 0 }]), ["0:every"]);
  assert.deepStrictEqual(v([{ from: 18, date: "2026-12-12", every: 8 }]), ["0:every"]);
  assert.deepStrictEqual(v([{ from: 18, date: "2026-02-30", every: 2 }]), ["0:date"]);
  assert.deepStrictEqual(v([{ from: 18, date: "12/12/2026", every: 2 }]), ["0:date"]);
  assert.deepStrictEqual(v([SCH[0], { from: 18, date: "2027-01-01", every: 1 }]), ["1:order"]);
  assert.deepStrictEqual(v([SCH[0], { from: 20, date: "2026-12-14", every: 1 }]), ["1:early"], "day 19 is on 12-14: day 20 must come after it");
  assert.deepStrictEqual(v([SCH[0], { from: 20, date: "2026-12-15", every: 1 }]), []);
  assert.deepStrictEqual(v(Array.from({ length: 11 }, (_, i) => ({ from: 18 + i, date: C.addDays("2026-12-12", i), every: 1 }))), ["-1:many"]);
  assert.deepStrictEqual(v({ from: 18 }), ["-1:list"]);
  assert.deepStrictEqual(v(SCH, { startDate: null }), [], "without a start date there is no day before it to compare with");
  // the admin's copy agrees on every case
  for (const s of [SCH, [{ from: 18, date: "2026-12-11", every: 2 }], [{ from: 1, date: "x", every: 0 }], [SCH[0], { from: 18, date: "2027-01-01", every: 1 }]]) {
    const st = { startDate: "2026-11-25", days, schedule: s };
    assert.deepStrictEqual(CL.validateSchedule(st), C.validateSchedule(st));
  }
});

test("the admin's copy gives the same dates as shared/challenge.js", () => {
  const states = [NEW, TEMP, { startDate: null, days, schedule: SCH }, { startDate: "2026-04-10", days, schedule: [{ from: 5, date: "2026-04-20", every: 2 }, { from: 15, date: "2026-10-24", every: 3 }] }];
  for (const st of states) for (let n = 1; n <= 30; n++) assert.strictEqual(CL.dayDate(st, n), C.dayDate(st, n), "day " + n);
  assert.deepStrictEqual(CL.normalizeSchedule([{ from: "18", date: "2026-12-12", every: "2" }]), C.normalizeState({ schedule: [{ from: "18", date: "2026-12-12", every: "2" }] }).schedule);
});

test("the public file: schedule only when there is an entry; a challenge without one is unchanged", async () => {
  const build = await import("../scripts/publish-build.mjs");
  assert.deepStrictEqual(Object.keys(C.sanitizePublicChallenge(TEMP)), ["startDate", "releasedUpTo", "days"]);
  assert.deepStrictEqual(Object.keys(C.sanitizePublicChallenge(Object.assign({}, TEMP, { schedule: [] }))), ["startDate", "releasedUpTo", "days"]);
  assert.deepStrictEqual(Object.keys(C.sanitizePublicChallenge(NEW)), ["startDate", "releasedUpTo", "schedule", "days"]);
  assert.deepStrictEqual(C.sanitizePublicChallenge(Object.assign({}, NEW, { schedule: [{ from: 18, date: "2026-12-12", every: 2, note: "x" }] })).schedule, SCH, "no other field reaches the file");
  // the file on main today: same bytes as the build writes for it
  const committed = fs.readFileSync(path.join(PUBLIC, "challenge.json"), "utf8");
  assert.strictEqual(JSON.stringify(build.publicChallenge(JSON.parse(committed)), null, 1), committed.replace(/\n$/, ""));
  // the build refuses a bad schedule
  const surahs = JSON.parse(fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8"));
  const bySurah = Array.isArray(surahs) ? surahs : surahs.surahs;
  assert.throws(() => build.checkChallenge(build.publicChallenge(Object.assign({}, NEW, { schedule: [{ from: 18, date: "2026-12-11", every: 2 }] })), bySurah, JSON.parse(committed)), /schedule entry 1: date is invalid \(early\)/);
  assert.throws(() => build.checkChallenge(build.publicChallenge(Object.assign({}, NEW, { schedule: [{ from: 18, date: "2026-12-12", every: 9 }] })), bySurah, JSON.parse(committed)), /schedule entry 1: every is invalid/);
  // seeding (emulator and first setup) keeps it, and leaves the field out without one
  assert.deepStrictEqual(buildFirestoreChallenge(NEW).schedule, SCH);
  assert.ok(!("schedule" in buildFirestoreChallenge(TEMP)));
});

test("the site: same rule in a browser, the lock message, the header, and day 18 opens at 22:00 without a reload", { timeout: 120000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  const { server, base } = await serve();
  const br = await chromium.launch();
  try {
    const ctx = await br.newContext({ viewport: { width: 390, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem("gq-ld", "1"); } catch (e) {} });
    await ctx.route("**/challenge.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(C.sanitizePublicChallenge(NEW)) }));
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.install({ time: new Date(cairo("2026-12-12", "21:58")) });
    await page.goto(base + "/#/challenge");
    await page.waitForSelector("#app .cg .dy");

    for (const d of ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2027-01-05"]) {
      for (const hm of ["21:59", "22:00", "23:59"]) {
        const tt = cairo(d, hm);
        assert.strictEqual(await page.evaluate((x) => released(x), tt), C.computeUnlocked(NEW, {}, tt), "released() at " + d + " " + hm);
      }
    }
    for (let n = 1; n <= 30; n++) assert.strictEqual(await page.evaluate((x) => dayOpensAt(x), n), C.dayOpensAt(NEW, n), "dayOpensAt(" + n + ")");
    assert.strictEqual(await page.evaluate(() => lockMsg(19)), "يفتح اليوم 19 يوم الاثنين 14 ديسمبر الساعة 10 مساءً");
    assert.strictEqual(await page.evaluate(() => lockMsg(30)), "يفتح اليوم 30 يوم الثلاثاء 5 يناير الساعة 10 مساءً");
    assert.match(await page.textContent("#app .sub"), /يُفتح يوم جديد كل ليلتين الساعة 10 مساءً/, "the header says every two nights");

    const state = () => page.evaluate(() => [...document.querySelectorAll("#app .cg .dy")].map((e) => (e.classList.contains("lk") ? "L" : "o")).join(""));
    assert.strictEqual(await state(), "o".repeat(17) + "L".repeat(13), "21:58 Cairo on 12-12: days 1-17 open, day 18 locked (page time " + await page.evaluate(() => new Date(Date.now()).toISOString()) + ")");
    // The installed clock keeps flowing in real time, so counting 119 s forward from 21:58 lands past 22:00 when the page
    // took over a second to get here. Pause at 21:59:59 instead, step over 22:00, then let it flow again.
    await page.clock.pauseAt(new Date(cairo("2026-12-12", "21:59") + 59000)); // 21:59:59
    assert.strictEqual(await state(), "o".repeat(17) + "L".repeat(13), "21:59:59: still locked");
    await page.clock.runFor(2 * 1000); // 22:00:01
    await page.clock.resume();
    await page.waitForFunction(() => !document.querySelector('#app .cg .dy:nth-child(18)').classList.contains("lk"), null, { timeout: 5000 });
    assert.strictEqual(await state(), "o".repeat(18) + "L".repeat(12), "22:00: day 18 opens by itself, day 19 stays locked");
    assert.deepStrictEqual(errors, []);
  } finally {
    await br.close();
    server.close();
  }
});

test("the admin: the settings save sends schedule only with an entry; preview; a bad row blocks the save", { timeout: 120000 }, async (t) => {
  let chromium;
  try { ({ chromium } = require("playwright")); } catch (e) { t.skip("playwright not installed"); return; }
  const { server, base } = await serve();
  const br = await chromium.launch();
  try {
    const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } });
    const words = JSON.parse(fs.readFileSync(path.join(PUBLIC, "words.json"), "utf8"));
    const surahs = Array.isArray(words) ? words : words.surahs;
    await ctx.addInitScript(([d, c]) => {
      try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.setItem("gqad", JSON.stringify({ rev: 6, surahs: d })); localStorage.setItem("gqch", JSON.stringify(c)); } } catch (e) {}
    }, [surahs, TEMP]);
    await ctx.route("**/firebase-config.js", (r) => r.fulfill({ contentType: "text/javascript", body: "window.FIREBASE_CONFIG=null;" }));
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/admin/", { waitUntil: "load" });
    await page.waitForSelector("#app .tabs", { timeout: 25000 });
    await page.click('[data-a="tab"][data-v="c"]');
    await page.waitForSelector('[data-a="chSaveMeta"]');

    // From here the page writes through a stand-in for Firestore that records each document it sets: the same code
    // path a signed-in admin uses (store.chUpdate -> chDoc -> transaction.set).
    await page.evaluate((doc) => {
      window.__sets = [];
      let cur = doc;
      window.FIREBASE_CONFIG = { apiKey: "test" };
      FB = { db: {}, fs: {
        doc: (db, a, b) => a + "/" + b,
        runTransaction: async (db, fn) => fn({ get: async () => ({ exists: () => true, data: () => JSON.parse(JSON.stringify(cur)) }), set: (ref, data) => { window.__sets.push({ ref, data: JSON.parse(JSON.stringify(data)) }); cur = data; } }),
      } };
    }, buildFirestoreChallenge(TEMP));
    const lastSet = () => page.evaluate(() => window.__sets[window.__sets.length - 1]);
    const save = async () => {
      const n = await page.evaluate(() => window.__sets.length);
      await page.click('[data-a="chSaveMeta"]');
      await page.waitForFunction((k) => window.__sets.length > k, n, { timeout: 10000 });
      await page.waitForSelector('[data-a="chSaveMeta"]');
    };

    // 1. no schedule: the document has exactly the keys it had before (the rules from before the change accept it)
    await save();
    let s = await lastSet();
    assert.strictEqual(s.ref, "public/challenge");
    assert.deepStrictEqual(Object.keys(s.data).sort(), ["days", "releasedUpTo", "startDate"], "no schedule field without an entry");
    assert.strictEqual(s.data.startDate, "2026-11-25");
    assert.strictEqual(s.data.releasedUpTo, 17);

    // 2. a bad row: message, no preview, save disabled
    await page.click('[data-a="schAdd"]');
    await page.fill('[data-f="m.sch.0.from"]', "18");
    await page.fill('[data-f="m.sch.0.every"]', "2");
    await page.fill('[data-f="m.sch.0.date"]', "2026-12-11");
    await page.waitForFunction(() => document.querySelector('[data-a="chSaveMeta"]').disabled);
    assert.match(await page.textContent("#sch .ferr"), /بعد موعد اليوم السابق/);

    // 3. the right row: preview with the dates, save sends the schedule
    await page.fill('[data-f="m.sch.0.date"]', "2026-12-12");
    await page.waitForFunction(() => !document.querySelector('[data-a="chSaveMeta"]').disabled);
    assert.strictEqual(await page.$("#sch .ferr"), null);
    const pv = await page.$$eval("#sch-pv-list .row", (r) => r.map((x) => x.textContent));
    assert.strictEqual(pv.length, 14, "preview: day 17 to day 30");
    assert.match(pv[0], /^17مفتوح$/);
    assert.match(pv[1], /^18السبت.*12 ديسمبر 2026.*10:00 مساءً$/);
    assert.match(pv[2], /^19الاثنين.*14 ديسمبر 2026/);
    assert.match(pv[13], /^30الثلاثاء.*5 يناير 2027/);
    await save();
    s = await lastSet();
    assert.deepStrictEqual(s.data.schedule, SCH);
    assert.deepStrictEqual(Object.keys(s.data).sort(), ["days", "releasedUpTo", "schedule", "startDate"]);
    assert.deepStrictEqual(s.data.days, buildFirestoreChallenge(TEMP).days, "days, words and order unchanged");

    // 4. a later save of another kind keeps it; removing the last row removes the field
    await save();
    assert.deepStrictEqual((await lastSet()).data.schedule, SCH, "kept on the next save");
    await page.click('[data-a="schDel"][data-v="0"]');
    await save();
    s = await lastSet();
    assert.ok(!("schedule" in s.data), "the field is gone, not an empty list");
    assert.deepStrictEqual(errors, []);
  } finally {
    await br.close();
    server.close();
  }
});
