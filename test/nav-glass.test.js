"use strict";
/*
 * nav-glass.test.js - the bottom bar (phone, tablet) is one piece of liquid glass with a lens in it (public/nav-glass.js),
 * in Chromium and in WebKit:
 *   - at rest: a patch inside the bar, and the lens draws nothing;
 *   - held and dragged: the lens reaches over the bar, the tabs under it are cut out and seen through it, and the colours
 *     part at its rim;
 *   - the bar, its tabs and the page never move;
 *   - after the release: the quiet patch on the chosen tab, and the tabs whole again;
 *   - calm motion and reduced motion: no lens. The desktop bar has none either.
 * ASCII only.
 */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { transitionsDone } = require("../scripts/ci/settle.cjs");

const PUBLIC = path.resolve(__dirname, "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(PUBLIC, p);
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

// in the page: what the bar looks like now
const LOOK = () => {
  const nv = document.getElementById("nv"), box = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
  const patch = nv.querySelector(".npatch"), n = (k) => +patch.getAttribute(k);
  return { fixed: [nv, ...nv.querySelectorAll(".t,.t svg")].flatMap(box), patch: { mid: n("x") + n("width") / 2 - 16, w: n("width"), h: n("height"), top: n("y") },
    bar: nv.offsetHeight, barWidth: nv.offsetWidth, lift: +getComputedStyle(nv.querySelector(".glv")).getPropertyValue("--p"),
    outline: nv.querySelectorAll(".nedge")[1].getBBox().height, room: nv.querySelector(".glv").clientHeight, hash: location.hash };
};
// what the lens shows, read from its canvas: how many pixels are painted, how many of them by colours that part (they are
// neither the colour of a chosen tab nor a grey), and where those are: [left quarter, middle half, right quarter] of the
// lens, and how many of them in the clear centre, away from every rim
const LENS = () => {
  const c = document.querySelector("#nv .glo"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, [r, g, b] = getComputedStyle(document.querySelector("#nv .nink")).color.match(/[\d.]+/g).map(Number);
  const hue = (x, y, z) => Math.atan2(Math.sqrt(3) * (y - z), 2 * x - y - z), plain = hue(r, g, b);
  const patch = document.querySelector("#nv .npatch"), k = c.width / c.clientWidth, left = +patch.getAttribute("x") * k, wide = patch.getAttribute("width") * k;
  let painted = 0, parted = 0;
  const where = [0, 0, 0];
  let centre = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 60) continue;
    painted++;
    const far = Math.abs(hue(d[i], d[i + 1], d[i + 2]) - plain);
    if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 70 && Math.min(far, 2 * Math.PI - far) > 0.8) {
      const x = ((i / 4) % c.width - left) / wide, y = Math.floor(i / 4 / c.width) / c.height;
      parted++;
      where[x < 0.25 ? 0 : x > 0.75 ? 2 : 1]++;
      if (Math.abs(x - 0.5) < 0.2 && Math.abs(y - 0.5) < 0.2) centre++;
    }
  }
  return { painted, parted, where, centre, cut: [...document.querySelectorAll("#nv .t")].map((t) => t.style.clipPath.startsWith("path")) };
};
const TOUCH = ([type, k]) => {
  Element.prototype.setPointerCapture = () => {};
  const nv = document.getElementById("nv"), ts = nv.querySelectorAll(".t"), b = ts[Math.floor(k)].getBoundingClientRect(), c = ts[Math.min(3, Math.ceil(k))].getBoundingClientRect();
  const x = (b.left + b.width / 2) * (1 - k % 1) + (c.left + c.width / 2) * (k % 1);
  (type === "pointerdown" ? ts[Math.floor(k)] : nv).dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "touch", isPrimary: true, button: type === "pointermove" ? -1 : 0, clientX: x, clientY: b.top + b.height / 2, bubbles: true, cancelable: true }));
};
const lifted = (page, full) => page.waitForFunction((f) => { const p = +getComputedStyle(document.querySelector("#nv .glv")).getPropertyValue("--p"); return f ? p > 0.98 : p === 0; }, full);

test("the bottom bar's lens", { timeout: 240000 }, async (t) => {
  let pw;
  try { pw = require("playwright"); } catch (e) { t.skip("playwright not installed"); return; }
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const open = async (browser, width, set, reducedMotion) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: reducedMotion || "no-preference", hasTouch: width < 1024 });
    await context.addInitScript((s) => { localStorage.setItem("gq-ld", "1"); localStorage.setItem("gq-set", s); }, JSON.stringify(Object.assign({ mode: "dark", pal: "neo", sv: 2, gl: 100, gv: 3, snd: false }, set)));
    const page = await context.newPage();
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForSelector("#nv .t.on");
    await page.evaluate(() => document.fonts.ready);
    await transitionsDone(page, "#nv");
    return page;
  };
  let ran = 0;
  try {
    for (const engine of ["chromium", "webkit"]) {
      let browser;
      try { browser = await pw[engine].launch(); } catch (e) { continue; }
      ran++;
      try {
        for (const width of engine === "chromium" ? [360, 390, 834] : [390]) {
          const name = engine + " " + width, page = await open(browser, width);
          await page.waitForSelector("#nv[data-lq=ready]");
          const rest = await page.evaluate(LOOK), none = { painted: 0, parted: 0, where: [0, 0, 0], centre: 0, cut: [false, false, false, false] };
          assert.deepStrictEqual(await page.evaluate(LENS), none, name + ": at rest the lens draws nothing and no tab is cut");
          assert.ok(rest.patch.h < rest.bar && rest.patch.top > 16, name + ": at rest the patch is inside the bar");
          await page.evaluate(TOUCH, ["pointerdown", 0]);
          await lifted(page, true);
          const held = await page.evaluate(LOOK);
          assert.ok(Math.abs(held.patch.h - rest.bar - 12) < 0.6, name + ": the lens reaches 6 px over and under the bar (" + held.patch.h + ")");
          assert.ok(held.outline > rest.bar + 11 && held.outline <= held.room, name + ": the glass has room for the whole lens");
          const through = await page.evaluate(LENS);
          assert.ok(through.cut[0] && !through.cut[2] && !through.cut[3], name + ": the tab under the lens is seen only through it, the others are untouched");
          assert.ok(through.painted > 300, name + ": the lens shows the tab");
          assert.ok(await page.evaluate(() => { const c = [...document.querySelectorAll("#nv .t")]; return document.getElementById("nv").hasAttribute("data-held") && c.every((t) => getComputedStyle(t.querySelector("svg")).fill === "none"); }), name + ": only what the lens shows is chosen");
          for (const k of [0.1, 0.2, 0.3, 0.4, 0.5]) await page.evaluate(TOUCH, ["pointermove", k]);
          const half = (rest.fixed[4] + rest.fixed[6] / 2 + rest.fixed[12] + rest.fixed[14] / 2) / 2 - rest.fixed[0];
          await page.waitForFunction((x) => { const e = document.querySelector("#nv .npatch"); return Math.abs(+e.getAttribute("x") + e.getAttribute("width") / 2 - 16 - x) < 1.5; }, half);
          const between = await page.evaluate(LOOK);
          assert.deepStrictEqual((await page.evaluate(LENS)).cut, [true, true, false, false], name + ": between two tabs both are cut at the lens's edge");
          const sides = await page.evaluate(() => {
            const c = document.querySelector("#nv .glo"), g = c.getContext("2d"), e = document.querySelector("#nv .npatch"), mid = Math.round((+e.getAttribute("x") + e.getAttribute("width") / 2) * c.width / c.clientWidth);
            return [[0, mid], [mid, c.width - mid]].map(([x, w]) => g.getImageData(x, 0, w, c.height).data.filter((v, i) => i % 4 === 3 && v > 200).length);
          });
          assert.ok(Math.min(...sides) > 80, name + ": between two tabs the lens shows a part of each (" + sides + ")");
          // the rim gathers what lies beside the lens: over one tab its left and right ends are plain, between two tabs both
          // are coloured, each by its own tab. So the colours follow what is under the glass
          const ends = {}, colours = [];
          for (const k of [0.7, 0.9, 1.1, 1.3, 1.5, 1.7, 1.9, 2]) {
            await page.evaluate(TOUCH, ["pointermove", k]);
            await page.waitForFunction((x) => { const e = document.querySelector("#nv .npatch"); return Math.abs(+e.getAttribute("x") + e.getAttribute("width") / 2 - 16 - x) < 1; }, rest.fixed[4] + rest.fixed[6] / 2 - rest.fixed[0] + k * (rest.fixed[12] - rest.fixed[4]));
            await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
            const look = await page.evaluate(LENS);
            ends[k] = [look.where[0], look.where[2]];
            colours.push(look.parted);
            // the third tab has its own red mark, which the centre shows as it is
            if (k <= 1.5) assert.ok(look.centre < 5, name + ", at " + k + ": the centre is clear (" + look.centre + ")");
          }
          assert.ok(Math.max(...colours) > 100 && Math.min(...colours) > 50, name + ": colours part at the rim, wherever the lens is (" + colours + ")");
          assert.ok(Math.min(...ends[1.5]) > 20, name + ": between two tabs both ends are coloured (" + ends[1.5] + ")");
          for (const k of [1.1, 2]) assert.ok(ends[1.5][0] + ends[1.5][1] > 4 * (ends[k][0] + ends[k][1]), name + ": over one tab the ends are plain (" + ends[k] + " against " + ends[1.5] + ")");
          await page.evaluate(TOUCH, ["pointerup", 2]);
          await page.waitForFunction(() => location.hash === "#/challenge");
          await lifted(page, false);
          await transitionsDone(page, "#nv");
          const end = await page.evaluate(LOOK);
          for (const s of [held, between, end]) assert.ok(s.fixed.every((v, i) => Math.abs(v - rest.fixed[i]) < 0.5), name + ": the bar and its tabs never move");
          assert.deepStrictEqual(await page.evaluate(LENS), none, name + ": nothing of the lens is left");
          assert.ok(end.patch.h === rest.patch.h && Math.abs(end.patch.mid - (end.fixed[4 + 2 * 8] + end.fixed[6 + 2 * 8] / 2 - end.fixed[0])) < 1.5, name + ": the quiet patch is on the chosen tab");
          await page.context().close();
        }
        {
          const page = await open(browser, 390);
          await page.waitForSelector("#nv[data-lq=ready]");
          await page.evaluate(TOUCH, ["pointerdown", 0]);
          await lifted(page, true);
          await page.setViewportSize({ width: 430, height: 844 });
          await page.evaluate(TOUCH, ["pointerup", 0]);
          await lifted(page, false);
          assert.deepStrictEqual(await page.evaluate(LENS), { painted: 0, parted: 0, where: [0, 0, 0], centre: 0, cut: [false, false, false, false] }, engine + ": turning the phone during a press leaves nothing behind");
          await page.context().close();
        }
        for (const [name, set, motion] of [["calm motion", { cm: true }], ["reduced motion", {}, "reduce"]]) {
          const page = await open(browser, 390, set, motion), rest = await page.evaluate(LOOK);
          await page.evaluate(TOUCH, ["pointerdown", 0]);
          await page.evaluate(TOUCH, ["pointermove", 0.5]);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          const now = await page.evaluate(LOOK);
          assert.ok(now.lift === 0 && now.patch.h === rest.patch.h, engine + ", " + name + ": no lens");
          assert.ok(await page.evaluate(() => !document.querySelector("#nv .glo") && !document.querySelector("#nv .t[style]")), engine + ", " + name + ": nothing bends");
          if (set.cm) {
            await page.evaluate(TOUCH, ["pointerup", 0]);
            await page.evaluate(() => document.body.classList.remove("cm"));
            await page.evaluate(TOUCH, ["pointerdown", 0]);
            await lifted(page, true);
            assert.ok((await page.evaluate(LENS)).painted > 300, engine + ": the lens is there once the motion is no longer calm");
          }
          await page.context().close();
        }
        const page = await open(browser, 1280);
        assert.ok(await page.evaluate(() => !document.getElementById("nv").dataset.lq && !document.querySelector("#nv .gls")), engine + ": the desktop bar is as it was");
      } finally { await browser.close(); }
    }
    if (!ran) t.skip("no browser");
  } finally { await new Promise((r) => server.close(r)); }
});
