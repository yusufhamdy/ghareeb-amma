/* install.js - the "install the app" banner and the footer link of the app (index.html).
   Android / Chrome: the browser's own prompt (beforeinstallprompt). iPhone Safari: the Add to Home Screen steps for
   iOS 26+ or for older iOS. Instagram / TikTok / Facebook in-app browsers: how to open the site in the browser.
   Never shown when the app is already installed. The banner opens by itself twice at most: after DELAY on a page, when
   nothing plays and no panel is open, and once more 30 days later. The footer link opens it at any time. detect() is pure and exported for the tests. */
(function () {
  "use strict";

  var TITLE = "\u062B\u0628\u0651\u062A \u063A\u0631\u064A\u0628 \u0627\u0644\u0642\u0631\u0622\u0646 \u0643\u062A\u0637\u0628\u064A\u0642 \u0639\u0644\u0649 \u0634\u0627\u0634\u062A\u0643 \u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629";
  var ADD_HOME = "\u00AB\u0625\u0636\u0627\u0641\u0629 \u0625\u0644\u0649 \u0627\u0644\u0634\u0627\u0634\u0629 \u0627\u0644\u0631\u0626\u064A\u0633\u064A\u0629\u00BB";
  var TEXT = {
    prompt: { title: TITLE, steps: [] },
    ios26: {
      title: TITLE,
      steps: [
        "1. \u0627\u0636\u063A\u0637 \u0639\u0644\u0649 \u22EF \u0628\u062C\u0648\u0627\u0631 \u0634\u0631\u064A\u0637 \u0627\u0644\u0639\u0646\u0648\u0627\u0646",
        "2. \u0627\u062E\u062A\u0631 \u00AB\u0645\u0634\u0627\u0631\u0643\u0629\u00BB",
        "3. \u0645\u0631\u0651\u0631 \u0644\u0644\u0623\u0633\u0641\u0644 \u0648\u0627\u062E\u062A\u0631 " + ADD_HOME
      ]
    },
    iosOld: {
      title: TITLE,
      steps: [
        "1. \u0627\u0636\u063A\u0637 \u0639\u0644\u0649 \u0632\u0631 \u0627\u0644\u0645\u0634\u0627\u0631\u0643\u0629 \u2191",
        "2. \u0627\u062E\u062A\u0631 " + ADD_HOME
      ]
    },
    inapp: {
      title: "\u0644\u062A\u062B\u0628\u064A\u062A \u0627\u0644\u0645\u0648\u0642\u0639 \u0643\u062A\u0637\u0628\u064A\u0642\u060C \u0627\u0641\u062A\u062D\u0647 \u0641\u064A \u0627\u0644\u0645\u062A\u0635\u0641\u062D",
      steps: [
        "1. \u0627\u0636\u063A\u0637 \u0639\u0644\u0649 \u22EF \u0641\u064A \u0627\u0644\u0623\u0639\u0644\u0649",
        "2. \u0627\u062E\u062A\u0631 \u00AB\u0641\u062A\u062D \u0641\u064A \u0627\u0644\u0645\u062A\u0635\u0641\u062D\u00BB"
      ]
    }
  };
  var INSTALL = "\u062A\u062B\u0628\u064A\u062A \u0643\u062A\u0637\u0628\u064A\u0642";
  var CLOSE = "\u0625\u063A\u0644\u0627\u0642";
  var LATER = "\u0644\u064A\u0633 \u0627\u0644\u0622\u0646";
  // the same on an English page (/en/)
  var EN_TITLE = "Install Ghareeb Al Quran as an app on your home screen", EN_ADD = "\u201CAdd to Home Screen\u201D";
  var EN_TEXT = {
    prompt: { title: EN_TITLE, steps: [] },
    ios26: { title: EN_TITLE, steps: ["1. Tap \u22EF next to the address bar", "2. Choose \u201CShare\u201D", "3. Scroll down and choose " + EN_ADD] },
    iosOld: { title: EN_TITLE, steps: ["1. Tap the Share button \u2191", "2. Choose " + EN_ADD] },
    inapp: { title: "To install the site as an app, open it in your browser", steps: ["1. Tap \u22EF at the top", "2. Choose \u201COpen in browser\u201D"] }
  };
  var SEEN = "gq-inst"; // { n: times shown, t: when last }
  var DELAY = 8000, RETRY = 3000, MOST = 2, REST = 30 * 24 * 3600 * 1000;

  // The banner kind for a user agent: "inapp", "ios26", "iosOld", "prompt" (the browser offered its own prompt) or
  // null (nothing to offer). iOS 26 freezes the OS version in the UA, so Safari's own Version/NN decides; without it,
  // the iOS 26 steps.
  function detect(ua, hasPrompt) {
    ua = String(ua || "");
    if (/Instagram|FBAN|FBAV|FB_IAB|FBIOS|musical_ly|TikTok|BytedanceWebview|trill_/i.test(ua)) return "inapp";
    var iphone = /iPhone|iPod/.test(ua);
    var otherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|YaBrowser|DuckDuckGo/.test(ua);
    if (iphone && !otherIosBrowser && /Safari\//.test(ua)) {
      var v = /Version\/(\d+)/.exec(ua);
      return v && +v[1] < 26 ? "iosOld" : "ios26";
    }
    return hasPrompt ? "prompt" : null;
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { detect: detect, TEXT: TEXT, EN_TEXT: EN_TEXT };
    return;
  }
  if (document.documentElement.lang === "en") { TEXT = EN_TEXT; INSTALL = "Install as an app"; CLOSE = "Close"; LATER = "Not now"; }

  var deferred = null;
  var banner = null;
  // the static word and surah pages load this file with data-sw: it registers the app's service worker there
  var me = document.currentScript;
  if (me && me.hasAttribute("data-sw") && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(function () {});

  function installed() {
    try {
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
    } catch (e) {}
    return window.navigator.standalone === true;
  }
  function shows() {
    try { return JSON.parse(localStorage.getItem(SEEN)) || { n: 0, t: 0 }; } catch (e) { return { n: MOST, t: 0 }; }
  }
  function remember(n) {
    try { localStorage.setItem(SEEN, JSON.stringify({ n: n, t: Date.now() })); } catch (e) {}
  }
  function due() {
    var s = shows();
    return !s.n || (s.n < MOST && Date.now() - s.t > REST);
  }
  // nothing plays, no panel is open and nobody is typing
  function calm() {
    return !document.hidden && !document.querySelector(".gq-play,dialog[open],#sh.open,input[type=search]:focus");
  }
  var timer = 0;
  function plan(wait) {
    if (!timer && due()) timer = setTimeout(offer, wait);
  }
  function offer() {
    timer = 0;
    var k = kind();
    if (!k || banner || !due()) return;
    if (!calm()) { plan(RETRY); return; }
    remember(shows().n + 1);
    show(k);
  }
  function kind() {
    return installed() ? null : detect(navigator.userAgent, !!deferred);
  }
  function syncLink() {
    document.documentElement.classList.toggle("gq-can-inst", !!kind());
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  var SVG = "http://www.w3.org/2000/svg";
  function icon(d, size) {
    var s = document.createElementNS(SVG, "svg");
    s.setAttribute("width", size);
    s.setAttribute("height", size);
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("fill", "none");
    s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "2.2");
    s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round");
    s.setAttribute("aria-hidden", "true");
    var p = document.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    s.appendChild(p);
    return s;
  }
  var X_PATH = "M6 6l12 12M18 6L6 18";
  var DOWN_PATH = "M12 4v15M6 13l6 6 6-6";
  var UP_PATH = "M12 20V5M6 11l6-6 6 6";

  // "1. text": the number and its period in their own isolate, in the page's direction, so the digit always comes first
  function step(s) {
    var m = /^(\d+\.)(\s[\s\S]*)$/.exec(s);
    var e = el("span", "inst-s");
    if (!m) { e.textContent = s; return e; }
    var n = el("bdi", "inst-n", m[1]);
    n.dir = document.documentElement.dir;
    e.appendChild(n);
    e.appendChild(document.createTextNode(m[2]));
    return e;
  }

  function measure() {
    if (banner) document.documentElement.style.setProperty("--ih", banner.box.offsetHeight + "px");
  }

  function still() {
    return document.documentElement.classList.contains("cm") || window.matchMedia("(prefers-reduced-motion:reduce)").matches;
  }
  function hide() {
    if (!banner) return;
    var box = banner.box;
    box.removeAttribute("id");
    box.setAttribute("inert", "");
    box.classList.add("inst-out");
    setTimeout(function () { box.remove(); }, still() ? 0 : 260);
    if (banner.top) banner.top.remove();
    banner = null;
    document.documentElement.classList.remove("gq-inst-on", "gq-inst-top");
    window.removeEventListener("resize", measure);
  }

  function show(k) {
    hide();
    if (!k || !document.body) return;
    var t = TEXT[k];
    var box = el("aside", "inst inst-" + k + " g" + (document.getElementById("nv") ? "" : " inst-solo"));
    box.id = "inst";
    box.setAttribute("aria-labelledby", "inst-t");
    var logo = el("span", "inst-lg");
    var body = el("div", "inst-b");
    var title = el("b", "inst-t", t.title);
    title.id = "inst-t";
    body.appendChild(title);
    t.steps.forEach(function (s) { body.appendChild(step(s)); });
    var x = el("button", "inst-x");
    x.type = "button";
    x.setAttribute("aria-label", CLOSE);
    var ring = el("span", "inst-xc");
    ring.appendChild(icon(X_PATH, 18));
    x.appendChild(ring);
    x.addEventListener("click", hide);
    if (k === "prompt") {
      var go = el("button", "btn inst-go", INSTALL);
      go.type = "button";
      go.addEventListener("click", runPrompt);
      var later = el("button", "inst-no", LATER);
      later.type = "button";
      later.addEventListener("click", hide);
      var acts = el("div", "inst-acts");
      acts.appendChild(go);
      acts.appendChild(later);
      body.appendChild(acts);
    }
    box.appendChild(logo);
    box.appendChild(body);
    box.appendChild(x);
    if (k === "ios26" || k === "iosOld") {
      var down = el("span", "inst-ar inst-ar-" + (k === "ios26" ? "end" : "mid"));
      down.setAttribute("aria-hidden", "true");
      down.appendChild(icon(DOWN_PATH, 26));
      box.appendChild(down);
    }
    var top = null;
    if (k === "inapp") {
      top = el("span", "inst-ar inst-ar-top");
      top.setAttribute("aria-hidden", "true");
      top.appendChild(icon(UP_PATH, 26));
      document.body.appendChild(top);
    }
    document.body.appendChild(box);
    banner = { box: box, top: top, kind: k };
    document.documentElement.classList.add("gq-inst-on");
    if (top) document.documentElement.classList.add("gq-inst-top");
    measure();
    window.addEventListener("resize", measure);
  }

  function runPrompt() {
    var p = deferred;
    if (!p) return;
    deferred = null;
    remember(MOST);
    hide();
    syncLink();
    p.prompt();
  }

  function onReady() {
    syncLink();
    if (kind()) plan(DELAY);
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (installed()) return;
    syncLink();
    if (document.readyState !== "loading") plan(DELAY);
  });
  window.addEventListener("appinstalled", function () {
    deferred = null;
    remember(MOST);
    hide();
    syncLink();
  });
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(".fi");
    if (!a) return;
    e.preventDefault();
    var k = kind();
    if (k === "prompt") runPrompt();
    else if (k) show(k);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onReady);
  else onReady();
})();
