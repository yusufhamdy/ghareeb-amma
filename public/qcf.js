/*
 * qcf.js - the Madinah Mushaf page fonts V2 (QCF V2, King Fahd Glorious Quran Printing Complex): from an ayah's
 * stored segments to the glyphs of the printed Mushaf. Pure: no DOM, no network, no globals besides the UMD export
 * (window.QCF in a browser, module.exports in Node). Used by the site (index.html), the admin preview, the static
 * page generator (scripts/publish-build.mjs), the save and share images and the match check (test/qcf.test.js).
 *
 * Data (never changed by this module):
 *   table  public/qcf-v2.json (scripts/build-qcf-table.mjs): table.ayat["78:1"] = [[page, code_v2, text_qpc_hafs,
 *          width], ...], one entry per word in order (position = index + 1); the last entry is the ayah-end marker.
 *          width: the glyph's advance in em (scripts/qcf-widths.mjs), so a glyph word has its final width before its
 *          font has loaded.
 *   fonts  public/fonts/qcf-v2/QCF2{page}.ttf, pages table.first..table.last (582-604), unmodified. Each code_v2
 *          is one glyph (or a few) of its own page's font; an ayah that crosses a page uses each word's own page.
 *   ayah   as stored in words.json / Firestore: { label, segments: [{ num, before, hl, after }] }. label may name
 *          several ayat ("1-2"); every segment names its own ayah (num), so each one is matched on its own.
 *
 * API
 *   QCF.FILE                  "QCF2" + page + ".ttf" for a page (file name in public/fonts/qcf-v2/).
 *   QCF.family(page)          the CSS / canvas font family of a page font: "QCF2 582".
 *   QCF.segment(table, surah, seg)
 *       Matches one segment to its ayah's words. before + hl + after (outer spaces removed) must equal, letter by
 *       letter, a run of whole words of the table's QPC Hafs text of ayah seg.num, joined by single spaces.
 *       -> { ok: true, words: [{ pos, page, code, text, width, hl, end }] }   (text: the official word; end: the ayah-end
 *          marker, added when the segment reaches the ayah's last word; hl: the word is (partly) in seg.hl, so the
 *          highlight always covers whole words, like QText.markParts)
 *       -> { ok: false, why: "ayah" | "text", positions: [word positions that differ] }
 *   QCF.ayah(table, surah, ayah)
 *       -> { ok, segments: [QCF.segment result per segment], pages: [page numbers needed, ascending] }
 *       ok only when every segment matched; a caller then shows the whole ayah with the fallback (Hafs) font.
 *   QCF.glyphHtml(parts, esc)  the HTML adapter: the glyph layer of a matched ayah (QCF.ayah result) as HTML.
 *       Each segment in ornate parentheses (drawn by the surrounding Quran font, as today) kept with its first and
 *       last word; each word <span class="w p582" style="--w:0.79em" data-t="official word">code</span> (the
 *       width from the table: qcf.css lays the word out as an inline-block of that width, so the ayah has its final
 *       size before its font loads); a run of highlighted words in one <mark>. The caller puts it inside
 *       aria-hidden="true" next to the official text (see qcf-dom.js).
 *   QCF.html(table, surah, ayah, esc, QText)
 *       The whole ayah for a page: '<span class="qcf" data-p="582 583" data-qs="78"><span class="qcf-t">official text
 *       (Hafs, QText.ayahHtml)</span><span class="qcf-g" aria-hidden="true">glyphs</span></span>'. When the ayah does
 *       not match the table it is QText.ayahHtml alone (the Hafs rendering). public/qcf.css: until public/qcf-dom.js
 *       has loaded every page font the ayah needs, the glyph layer holds the ayah's final space, invisible (never the
 *       Hafs rendering first); class "on" shows the glyphs, class "hafs" (a font failed or took over ~1 s) the Hafs
 *       rendering. data-qs: the surah, used to warm its other page fonts.
 *   QCF.quote(table, text, ref, esc, QText)
 *       A text that quotes one whole ayah (ref: "83:14") between ornate parentheses, as HTML: the ayah drawn like every
 *       other (QCF.html), the rest as written. Without the table or the ref it is the escaped text.
 *   QCF.headword(table, special, surah, ayah, slug, text, esc)
 *       The headword alone, in the same page glyphs as its ayah: '<span class="qcf qh" ...>' with the same two layers and
 *       states as QCF.html; text is the official headword (QText.displayWord), used for copy, search and screen readers.
 *       special is public/headwords.json: for the words written with an attached waw the glyph is drawn as SVG text and
 *       the waw is masked, and two words are composed of whole letter shapes. A long headword (q2)
 *       has one place where it may break: the page keeps it on one line and breaks it only where it would get too small.
 *       --n is the width of the longest line in em (--n1: all of it on one line), so a surface fits the word to its card with font-size alone.
 *       --a and --z (special.ink) are the empty space above and below its letters in em, at a line height of 1.5: a
 *       surface takes them off (--a1 and --z1, special.line: the same on one line), so low and tall letters keep the same distance to what is around them.
 *       Without a match it is the escaped text (the Hafs rendering).
 *   QCF.layout(items, maxWidth, gap)  the canvas adapter: greedy right-to-left line breaking of measured items
 *       ({ w: width, ... }) -> [{ items, width }], each item given x: its distance from the line's right edge.
 *       Lines wrap to the given width (the card), not to the Mushaf's lines.
 *
 * Reels (or any other renderer) reuse it the same way: copy public/qcf.js, public/qcf-v2.json and
 * public/fonts/qcf-v2/; in Node: const QCF = require("./qcf.js"), table = JSON.parse(<qcf-v2.json>);
 * QCF.ayah(table, surah, { segments: [{ num, before: "", hl: <words to mark>, after: "" }] }) gives the glyphs;
 * register each page font under QCF.family(page) (e.g. @font-face or registerFont) and draw word.code in it. For a
 * whole ayah, pass the whole official text as hl or as before.
 *
 * ASCII-ONLY (see test/arabic-guard.test.js).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.QCF = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  var OL = "\ufd3f", OR = "\ufd3e";

  function FILE(page) { return "QCF2" + page + ".ttf"; }
  function family(page) { return "QCF2 " + page; }

  function entries(table, surah, num) {
    var a = table && table.ayat ? table.ayat[surah + ":" + num] : null;
    return Array.isArray(a) && a.length > 1 ? a : null;
  }

  // The ayah's words (without the end marker) joined by single spaces, with each word's [start, end) in that string.
  function joined(e) {
    var s = "", r = [];
    for (var i = 0; i < e.length - 1; i++) {
      if (i) s += " ";
      r.push([s.length, s.length + e[i][2].length]);
      s += e[i][2];
    }
    return { s: s, r: r };
  }

  // Word positions that differ, for the report: the stored text and the table's words split at white space, the
  // stored tokens slid along the table's tokens to the offset where most are equal; the positions of the unequal ones.
  function diffPositions(e, t) {
    var tt = [], tp = [];
    for (var i = 0; i < e.length - 1; i++) e[i][2].split(/\s+/).forEach(function (x) { if (x) { tt.push(x); tp.push(i + 1); } });
    var st = t.split(/\s+/).filter(Boolean), best = -1, at = 0;
    for (var o = 0; o + st.length <= Math.max(tt.length, st.length); o++) {
      var n = 0;
      for (var k = 0; k < st.length; k++) if (st[k] === tt[o + k]) n++;
      if (n > best) { best = n; at = o; }
    }
    var out = [];
    for (var j = 0; j < st.length; j++) {
      var p = tp[at + j] || tp[tp.length - 1];
      if (st[j] !== tt[at + j] && out.indexOf(p) < 0) out.push(p);
    }
    return out;
  }

  function segment(table, surah, g) {
    var e = entries(table, surah, Number(g && g.num));
    if (!e) return { ok: false, why: "ayah", positions: [] };
    var b = String(g.before || ""), h = String(g.hl || ""), a = String(g.after || "");
    var raw = b + h + a, t = raw.replace(/^\s+/, ""), lead = raw.length - t.length;
    t = t.replace(/\s+$/, "");
    var J = joined(e), starts = {}, ends = {};
    J.r.forEach(function (r, i) { starts[r[0]] = i; ends[r[1]] = i; });
    var k = -1, from = 0;
    while (t && (from = J.s.indexOf(t, from)) >= 0) {
      if (from in starts && (from + t.length) in ends) { k = from; break; }
      from++;
    }
    if (k < 0) return { ok: false, why: "text", positions: diffPositions(e, t) };
    var hs = k + b.length - lead, he = hs + h.length;
    while (hs < he && /\s/.test(raw.charAt(hs - k + lead))) hs++;
    while (he > hs && /\s/.test(raw.charAt(he - 1 - k + lead))) he--;
    var first = starts[k], last = ends[k + t.length], words = [];
    for (var i = first; i <= last; i++) {
      var r = J.r[i];
      words.push({ pos: i + 1, page: e[i][0], code: e[i][1], text: e[i][2], width: e[i][3], hl: he > hs && r[0] < he && r[1] > hs, end: false });
    }
    if (last === e.length - 2) {
      var m = e[e.length - 1];
      words.push({ pos: e.length, page: m[0], code: m[1], text: m[2], width: m[3], hl: false, end: true });
    }
    return { ok: true, words: words };
  }

  function ayah(table, surah, ay) {
    var segs = ay && Array.isArray(ay.segments) ? ay.segments : [];
    var parts = segs.map(function (g) { return segment(table, surah, g); }), pages = [];
    parts.forEach(function (p) { (p.words || []).forEach(function (w) { if (pages.indexOf(w.page) < 0) pages.push(w.page); }); });
    pages.sort(function (x, y) { return x - y; });
    return { ok: parts.length > 0 && parts.every(function (p) { return p.ok; }), segments: parts, pages: pages };
  }

  function glyphHtml(parts, esc) {
    var nb = function (x) { return '<span class="nb">' + x + "</span>"; };
    return parts.segments.map(function (p) {
      var ws = p.words, html = [], run = null;
      var word = function (w) { return '<span class="w p' + w.page + '"' + (w.width > 0 ? ' style="--w:' + w.width + 'em"' : "") + ' data-t="' + (w.end ? "" : esc(w.text)) + '">' + esc(w.code) + "</span>"; };
      ws.forEach(function (w) {
        var x = word(w);
        if (w.hl) { if (run) run.push(x); else { run = [x]; html.push(run); } }
        else { run = null; html.push(x); }
      });
      var out = html.map(function (x) { return Array.isArray(x) ? "<mark>" + x.join(" ") + "</mark>" : x; });
      if (!out.length) return "";
      // the ayah-end marker stays on the line of the word before it (never alone at a line start)
      if (out.length > 1 && ws[ws.length - 1].end && !ws[ws.length - 1].hl) out.splice(out.length - 2, 2, out[out.length - 2] + " " + out[out.length - 1]);
      // the parentheses stay outside the mark and on the line of the first / last item (never alone at a line end)
      out[0] = '<b class="br o">' + OL + "</b>" + out[0];
      out[out.length - 1] = out[out.length - 1] + '<b class="br c">' + OR + "</b>";
      if (out.length > 1) { out[0] = nb(out[0]); out[out.length - 1] = nb(out[out.length - 1]); } else out[0] = nb(out[0]);
      return out.join(" ");
    }).join(" ");
  }

  function html(table, surah, ay, esc, QText) {
    var plain = QText.ayahHtml(ay, esc), parts = ayah(table, surah, ay);
    if (!parts.ok) return plain;
    return '<span class="qcf" data-p="' + parts.pages.join(" ") + '" data-qs="' + Number(surah) + '"><span class="qcf-t">' + plain +
      '</span><span class="qcf-g" aria-hidden="true">' + glyphHtml(parts, esc) + "</span></span>";
  }

  function quote(table, text, ref, esc, QText) {
    var m = String(text).match(/^([^\ufd3f]*)\ufd3f[^\ufd3e]*\ufd3e([\s\S]*)$/), at = String(ref || "").split(":"), e = entries(table, at[0], at[1]);
    if (!m || !e) return esc(text);
    return esc(m[1]) + '<span class="q">' + html(table, at[0], { segments: [{ num: Number(at[1]), before: joined(e).s, hl: "", after: "" }] }, esc, QText) + "</span>" + esc(m[2]);
  }

  var GAP = 0.24, ONE_LINE = 4.6, maskCount = 0;
  function chr(code) { return "&#x" + code + ";"; }
  function num(x) { return String(+x.toFixed(4)); }

  // the page glyph of a word written with an attached waw, with the waw masked out (font units, scaled to 100 per em)
  function masked(m, slug, upem) {
    var k = 100 / upem, x = m.ink[0] * k - 3, w = (m.ink[1] - m.ink[0]) * k + 6, id = "hm-" + slug + (typeof window !== "undefined" ? "-" + ++maskCount : ""); // the same word can be on a page twice
    // drawn twice: the mask would cut the waw out of the selection colour too, so that shows on a copy clipped to the word (.qsel)
    var glyph = function (fill) {
      return '<text x="0" y="0" text-anchor="start" font-size="100" fill="' + fill + '" style="font-family:\'QCF2 ' + m.page + "\'\">" + chr(m.code) + "</text>";
    };
    return { w: w / 100, html: '<svg viewBox="' + num(x) + " -112 " + num(w) + ' 172" style="height:1.72em;vertical-align:-.6em"><defs><mask id="' + id +
      '" maskUnits="userSpaceOnUse" x="-20" y="-200" width="400" height="340"><rect x="-20" y="-200" width="400" height="340" fill="#fff"/><path transform="scale(' + k +
      ')" d="' + m.hide + '" fill="#000" stroke="#000" stroke-width="' + (m.grow || 0) + '"/></mask><clipPath id="' + id + 'c"><rect x="' + num(x) + '" y="-200" width="' + num(w) + '" height="340"/></clipPath></defs>' +
      '<g class="qsel" clip-path="url(#' + id + 'c)">' + glyph("none") + '</g><g mask="url(#' + id + ')">' + glyph("currentColor") + "</g></svg>" };
  }
  // one piece of a composed word: a letter shape (bounds: left, bottom, right, top) or a glyph of a page font
  function piece(p, upem) {
    if (!p.d) return { w: 0, page: p.page, html: '<span style="font-family:\'QCF2 ' + p.page + "\'\">" + chr(p.code) + "</span>" };
    var b = p.bounds, h = b[3] - b[1];
    return { w: (b[2] - b[0]) / upem, html: '<svg viewBox="' + [b[0], -b[3], b[2] - b[0], h].join(" ") + '" style="height:' + num(h / upem) + "em;vertical-align:" + num(b[1] / upem) +
      'em"><path fill-rule="evenodd" fill="currentColor" d="' + p.d + '"/></svg>' };
  }

  // where measured words may break: nowhere when they are short, else into the two most even lines
  function split(ws) {
    var width = function (l) { return l.reduce(function (a, w) { return a + w.w; }, 0) + GAP * (l.length - 1); };
    if (width(ws) <= ONE_LINE || ws.length < 2) return [ws];
    var best = null;
    for (var i = 1; i < ws.length; i++) {
      var n = Math.max(width(ws.slice(0, i)), width(ws.slice(i)));
      if (!best || n < best.n) best = { n: n, i: i };
    }
    return [ws.slice(0, best.i), ws.slice(best.i)];
  }

  function headword(table, special, surah, ay, slug, text, esc) {
    var parts = ayah(table, surah, ay), sp = special || {};
    if (!parts.ok) return esc(text);
    var ws = [], widths = {}, pages = [], lines;
    parts.segments.forEach(function (p) {
      p.words.forEach(function (w) {
        widths[w.page + ":" + w.code] = w.width;
        if (w.hl) ws.push({ w: w.width, page: w.page, html: '<span class="w p' + w.page + '" style="--w:' + w.width + 'em">' + esc(w.code) + "</span>" });
      });
    });
    var ink = sp.ink && sp.ink[slug], line = sp.line && sp.line[slug]; // space above and below the ink: as shown, and on one line
    var m = sp.masked && sp.masked[slug], c = sp.composed && sp.composed[slug];
    if (m) lines = [[Object.assign(masked(m, slug, sp.upem), { page: m.page })]];
    else if (c) {
      lines = c.map(function (l) {
        return l.map(function (p) {
          var x = piece(p, sp.upem);
          if (p.page) x.w = widths[p.page + ":" + String.fromCharCode(parseInt(p.code, 16))] || 1;
          return x;
        });
      });
    } else lines = split(ws);
    if (!lines[0] || !lines[0].length) return esc(text);
    var n = 0, all = -GAP, html = lines.map(function (l) {
      var width = l.reduce(function (a, w) { return a + w.w; }, 0) + GAP * (l.length - 1);
      n = Math.max(n, width);
      all += width + GAP;
      l.forEach(function (w) { if (w.page && pages.indexOf(w.page) < 0) pages.push(w.page); });
      return '<span class="ql">' + l.map(function (w) { return w.html; }).join(" ") + "</span>";
    }).join(" ");
    return '<span class="qcf qh' + (lines.length > 1 ? " q2" : "") + '" style="--n:' + num(n) + (lines.length > 1 ? ";--n1:" + num(all) : "") + (ink ? ";--a:" + ink[0] + ";--z:" + ink[1] : "") + (line ? ";--a1:" + line[0] + ";--z1:" + line[1] : "") + '" data-p="' + pages.join(" ") + '" data-qs="' + Number(surah) + '"><span class="qcf-t">' + esc(text) +
      '</span><span class="qcf-g" aria-hidden="true"><span class="w" data-t="' + esc(text) + '">' + html + "</span></span></span>";
  }

  function layout(items, maxWidth, gap) {
    var lines = [], cur = null;
    (items || []).forEach(function (it) {
      if (cur && cur.items.length && cur.width + gap + it.w > maxWidth) cur = null;
      if (!cur) { cur = { items: [], width: 0 }; lines.push(cur); }
      if (cur.items.length) cur.width += gap;
      it.x = cur.width;
      cur.width += it.w;
      cur.items.push(it);
    });
    return lines;
  }

  return { FILE: FILE, family: family, segment: segment, ayah: ayah, glyphHtml: glyphHtml, html: html, quote: quote, headword: headword, layout: layout };
});
