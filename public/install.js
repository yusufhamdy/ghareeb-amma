/* install.js - the "install the app" banner and the footer link of the app (index.html).
   Android / Chrome: the browser's own prompt (beforeinstallprompt). iPhone Safari: the Add to Home Screen steps for
   iOS 26+ or for older iOS. Instagram / TikTok / Facebook in-app browsers: how to open the site in the browser.
   Never shown when the app is already installed. The banner opens by itself once per browser session; the footer link
   opens it again. detect() is pure and exported for the tests. */
(function () {
  "use strict";

  var TITLE = "ثبّت غريب القرآن على شاشتك الرئيسية";
  var ADD_HOME = "«إضافة إلى الشاشة الرئيسية»";
  var TEXT = {
    prompt: { title: TITLE, steps: [] },
    ios26: {
      title: TITLE,
      steps: [
        "1. اضغط على ⋯ بجوار شريط العنوان",
        "2. اختر «مشاركة»",
        "3. مرّر للأسفل واختر " + ADD_HOME
      ]
    },
    iosOld: {
      title: TITLE,
      steps: [
        "1. اضغط على زر المشاركة ↑",
        "2. اختر " + ADD_HOME
      ]
    },
    inapp: {
      title: "لتثبيت الموقع، افتحه في المتصفح",
      steps: [
        "1. اضغط على ⋯ في الأعلى",
        "2. اختر «فتح في المتصفح»"
      ]
    }
  };
  var INSTALL = "تثبيت";
  var CLOSE = "إغلاق";
  var SEEN = "gq-inst";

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
    module.exports = { detect: detect, TEXT: TEXT };
    return;
  }

  var deferred = null;
  var banner = null;

  function installed() {
    try {
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
    } catch (e) {}
    return window.navigator.standalone === true;
  }
  function seen() {
    try { return sessionStorage.getItem(SEEN) === "1"; } catch (e) { return false; }
  }
  function markSeen() {
    try { sessionStorage.setItem(SEEN, "1"); } catch (e) {}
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

  function measure() {
    if (banner) document.documentElement.style.setProperty("--ih", banner.box.offsetHeight + "px");
  }

  function hide() {
    if (!banner) return;
    banner.box.remove();
    if (banner.top) banner.top.remove();
    banner = null;
    document.documentElement.classList.remove("gq-inst-on");
    window.removeEventListener("resize", measure);
  }

  function show(k) {
    hide();
    if (!k || !document.body) return;
    var t = TEXT[k];
    var box = el("aside", "inst inst-" + k);
    box.id = "inst";
    box.setAttribute("aria-labelledby", "inst-t");
    var logo = el("img", "inst-lg");
    logo.src = "/icon-192.png?v=2";
    logo.alt = "";
    logo.width = 48;
    logo.height = 48;
    var body = el("div", "inst-b");
    var title = el("b", "inst-t", t.title);
    title.id = "inst-t";
    body.appendChild(title);
    t.steps.forEach(function (s) { body.appendChild(el("span", "inst-s", s)); });
    var x = el("button", "inst-x");
    x.type = "button";
    x.setAttribute("aria-label", CLOSE);
    x.appendChild(icon(X_PATH, 20));
    x.addEventListener("click", function () { markSeen(); hide(); });
    box.appendChild(logo);
    box.appendChild(body);
    if (k === "prompt") {
      var go = el("button", "btn inst-go", INSTALL);
      go.type = "button";
      go.addEventListener("click", runPrompt);
      box.appendChild(go);
    }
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
    measure();
    window.addEventListener("resize", measure);
  }

  function runPrompt() {
    var p = deferred;
    if (!p) return;
    deferred = null;
    markSeen();
    hide();
    syncLink();
    p.prompt();
  }

  function onReady() {
    syncLink();
    var k = kind();
    if (k && !seen()) {
      markSeen();
      show(k);
    }
  }

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    if (installed()) return;
    syncLink();
    if (!seen() && document.readyState !== "loading") {
      markSeen();
      show("prompt");
    }
  });
  window.addEventListener("appinstalled", function () {
    deferred = null;
    markSeen();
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

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onReady);
  else onReady();
})();
