/*
 * nav-glass.js - the bottom bar (phone, tablet) as one piece of liquid glass, like WhatsApp's on iOS 26.
 *
 * The bar never moves and never changes size. At rest the chosen tab is a lighter patch inside the glass. While a finger
 * is on the bar, and while the patch travels, the patch is a clear lens that reaches SWELL px over the top and the
 * bottom of the bar. The bar and the lens are cut from the same glass and share one outline: the bar's edge stops where
 * the lens begins. What lies under the lens is seen only through it: the tabs are cut out where the lens is, and the
 * same tabs are drawn there by the graphics card (WebGL, so Safari too), pixel by pixel:
 *   middle  clear and a little larger, the icons solid and in the chosen colour
 *   rim     the glass is round, so it bends the picture, more and more up to the edge, until it turns over
 *   colour  glass bends each colour of light by its own amount: every pixel adds up BANDS of them, from red to violet.
 *           Where nothing bends they are the plain colour again, at the rim they part into a rainbow
 * The page behind the bar bends in Chromium only (see glass.js); no browser gives its picture to a shader.
 * The place of the lens is the place of .ind, which liquidDrag() and pillMove() move; .ind itself is not drawn here.
 * Calm motion, reduced motion, no WebGL: the patch only. ASCII-ONLY.
 */
(function () {
  "use strict";
  var nv = document.getElementById("nv");
  if (!nv || !window.ResizeObserver || !window.CSS || !CSS.supports("clip-path", 'path("M0 0L1 1")')) return;

  var PAD = 16;        // room around the bar for the lens to reach into
  var SWELL = 6, WIDER = 0.1;
  var ZOOM = 0.14;     // the middle of the lens
  var RIM = 0.4;       // how much of the lens, from its edge inwards, is round
  var DEPTH = 0.72;    // how far the very edge looks into the lens, in half heights
  var SPLIT = 0.36;    // how much less red and more violet bend than green
  var GLOW = 0.5;      // the light on the bar's edge, seen through the rim
  var PULL = 9;        // the speed at which the lens leans fully to one side
  var CLEAR = 0.8;     // the blur left in the lens, the bar has 7
  var PAGE = 14;       // how far red and blue of the page behind part (Chromium)
  var NS = "http://www.w3.org/2000/svg";
  var phone = matchMedia("(max-width:1023px)"), still = matchMedia("(prefers-reduced-motion:reduce)");
  var glass, clear, art, parts, size, tabs = null, lens = null, gl = null;
  var p = 0, speed = 0, held = false, last = 0, was = null, drift = 0, split = 0, loop = 0, warm = false, warming = false;

  function calm() { return still.matches || document.body.classList.contains("cm"); }
  function mix(a, b, k) { return a + (b - a) * k; }
  function soft(a, b, x) { var k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); }
  function make(tag, attrs, box) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (box) box.appendChild(e);
    return e;
  }

  // the glass and its light, behind the tabs
  function build() {
    glass = document.createElement("i");
    glass.className = "g gls";
    clear = document.createElement("i");
    clear.className = "g gls gln";
    art = make("svg", { "class": "glv", "aria-hidden": "true" });
    var defs = make("defs", {}, art), rim = make("linearGradient", { id: "nvr", gradientUnits: "userSpaceOnUse" }, defs), light = make("linearGradient", { id: "nvl" }, defs);
    [[0, "e"], [0.28, "a"], [0.5, "b"], [0.74, "c"], [1, "e"]].forEach(function (s) { make("stop", { offset: s[0], "class": "nr-" + s[1] }, rim); });
    parts = { rim: rim, stops: [0, 0.24, 0.5, 0.76, 1].map(function (o) { return make("stop", { offset: o, "class": "nl" }, light); }) };
    parts.ink = make("path", { "class": "nink" }, art); // draws nothing: it has the colours of a chosen tab
    parts.glow = make("path", { "class": "nglow", mask: "url(#nvn)" }, art);
    parts.patch = make("rect", { "class": "npatch", fill: "url(#nvl)" }, art);
    // one outline for both: the bar's edge without what the lens covers, and the lens's without what is inside the bar
    parts.inBar = hole("nvb", defs);
    parts.inLens = hole("nvn", defs);
    parts.bar = edge("nvn");
    parts.lens = edge("nvb");
    attach();
  }
  function attach() {
    nv.insertBefore(art, nv.firstChild);
    nv.insertBefore(glass, art);
    nv.insertBefore(clear, art);
    if (gl) nv.appendChild(gl.shown);
  }

  function hole(id, defs) {
    var m = make("mask", { id: id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: "100%", height: "100%" }, defs);
    make("rect", { width: "100%", height: "100%", fill: "#fff" }, m);
    return make("path", { "class": "nhole" }, m);
  }
  function edge(mask) {
    var g = make("g", { mask: "url(#" + mask + ")" }, art);
    return [make("path", { "class": "nedge" }, g), make("path", { "class": "nline", stroke: "url(#nvr)" }, g)];
  }

  // a rounded pill around a centre
  function pill(x, y, w, h) {
    var r = Math.min(w, h), n = function (v) { return v.toFixed(2); }, arc = "A" + n(r) + " " + n(r) + " 0 0 1 ";
    return "M" + n(x - w + r) + " " + n(y - h) + "H" + n(x + w - r) + arc + n(x + w) + " " + n(y - h + r) + "V" + n(y + h - r) + arc + n(x + w - r) + " " + n(y + h) +
      "H" + n(x - w + r) + arc + n(x - w) + " " + n(y + h - r) + "V" + n(y - h + r) + arc + n(x - w + r) + " " + n(y - h) + "Z";
  }

  // everything but the lens
  function allBut(x, y) { return 'path(evenodd,"M-99-99H1999V299H-99Z' + pill(x, y, lens.w, lens.h) + '")'; }

  // The lens as a program of the graphics card. All lengths are in px of the page, from the corner of the canvas.
  var BANDS = 24;
  var VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
  var FRAGMENT = [
    "precision highp float;",
    "uniform sampler2D tabs;uniform vec2 room,at,half_;uniform vec3 back;uniform vec2 glow;uniform float dpr,p,lean,shine;",
    "void main(){",
    "  vec2 q=vec2(gl_FragCoord.x,room.y*dpr-gl_FragCoord.y)/dpr-at;",
    "  float r=min(half_.x,half_.y),line=max(half_.x-r,0.);",
    "  vec2 v=q-vec2(clamp(q.x,-line,line),0.);",
    "  float far=length(v),inside=clamp(.5+(r-far)*dpr,0.,1.);",
    "  if(inside==0.){gl_FragColor=vec4(0.);return;}",
    // which way the rim leans: round all the way, so the picture does not break where the straight part begins
    "  vec2 out_=normalize(q/(half_*half_)+1e-6);",
    // a round rim: flat where it begins, steepest at the edge
    "  float t=clamp(1.-(r-far)/(r*" + RIM.toFixed(2) + "),0.,1.);",
    // less at the top and the bottom: the words are close to them, and would be seen there a second time
    "  float bend=t*t*t*mix(.3,1.,smoothstep(.15,.85,abs(out_.x)))*r*" + DEPTH.toFixed(2) + "*(1.+.45*lean*out_.x)*p;",
    "  float part=" + SPLIT.toFixed(2) + "*(.7+.3*abs(lean));",
    "  vec2 near=q/(1.+" + ZOOM.toFixed(2) + "*p);",
    "  vec3 ink=vec3(0.),cover=vec3(0.),sum=vec3(0.);",
    "  for(int i=0;i<" + BANDS + ";i++){",
    "    float u=(float(i)+.5)/" + BANDS + ".*2.-1.;",
    // the picture has two rows: the icons as they rest, and solid, as a lens shows them
    "    vec2 from=(at+near-out_*bend*(1.+part*u))/room*vec2(1.,.5);",
    "    vec4 c=mix(texture2D(tabs,from),texture2D(tabs,from+vec2(0.,.5)),smoothstep(.1,.8,p));",
    "    vec3 w=max(1.-abs(vec3(u+.67,u,u-.67))/.67,0.);",
    // the light on the bar's own edge comes through the outermost glass
    "    vec2 e=at+near-out_*t*(2.2+2.4*u)*p-room*.5;",
    "    float er=room.y*.5-" + PAD + ".,ed=length(vec2(max(abs(e.x)-room.x*.5+er+" + PAD + ".,0.),e.y))-er;",
    "    float light=exp(-ed*ed/1.8)*glow.x*p;",
    "    c=c+vec4(vec3(glow.y),1.)*light*(1.-c.a);",
    "    ink+=w*c.rgb;cover+=w*c.a;sum+=w;",
    "  }",
    "  ink/=sum;cover/=sum;",
    // one opacity has to serve three colours: what is missing of a colour is filled with the glass behind
    "  float a=max(cover.r,max(cover.g,cover.b));",
    "  vec4 seen=vec4(ink+back*(a-cover),a);",
    // the lamp on the polished edge: a hair of light, strongest at the upper left and the lower right
    "  float hair=(r-far-.9)/.65,lamp=exp(-hair*hair)*(.25+.75*pow(abs(dot(out_,vec2(.55,.83))),3.))*shine*p;",
    "  seen=seen*(1.-lamp)+vec4(vec3(glow.y),1.)*lamp;",
    "  gl_FragColor=seen*inside;",
    "}"].join("\n");

  function optics() {
    var canvas = document.createElement("canvas"), g = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, powerPreference: "high-performance" });
    if (!g) return null;
    // what is seen is a plain canvas: Safari shows a WebGL one a frame late, and the lens would trail behind its hole
    var shown = document.createElement("canvas");
    shown.className = "glo";
    shown.setAttribute("aria-hidden", "true");
    var o = { canvas: canvas, shown: shown, g: g, picture: document.createElement("canvas"), ink: "" };
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); o.u = null; });
    canvas.addEventListener("webglcontextrestored", function () { o.ink = ""; program(o); });
    return program(o) ? o : null;
  }
  function program(o) {
    var g = o.g, pr = g.createProgram();
    [[g.VERTEX_SHADER, VERTEX], [g.FRAGMENT_SHADER, FRAGMENT]].forEach(function (s) {
      var sh = g.createShader(s[0]);
      g.shaderSource(sh, s[1]); g.compileShader(sh); g.attachShader(pr, sh);
    });
    g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) return false;
    g.useProgram(pr);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.bindAttribLocation(pr, 0, "a");
    g.vertexAttribPointer(g.getAttribLocation(pr, "a"), 2, g.FLOAT, false, 0, 0);
    g.bindTexture(g.TEXTURE_2D, g.createTexture());
    [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]].forEach(function (v) { g.texParameteri(g.TEXTURE_2D, v[0], v[1]); });
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    o.u = {};
    ["room", "at", "half_", "back", "dpr", "p", "lean", "glow", "shine"].forEach(function (n) { o.u[n] = g.getUniformLocation(pr, n); });
    return true;
  }

  function readTabs() {
    var bar = nv.getBoundingClientRect();
    tabs = Array.from(nv.querySelectorAll(".t")).map(function (t) {
      var b = t.getBoundingClientRect(), svg = t.querySelector("svg"), r = svg.getBoundingClientRect(), label = t.querySelector("span"), l = label.getBoundingClientRect();
      return { el: t, left: b.left - bar.left, top: b.top - bar.top, right: b.right - bar.left, svg: svg, x: r.left - bar.left, y: r.top - bar.top, k: r.width / 24,
        label: label, lx: l.left - bar.left + l.width / 2, ly: l.top - bar.top + l.height / 2, shown: l.width > 1 };
    });
  }
  // The picture the lens looks at: every tab in the colours of the chosen one. Drawn again only when
  // those colours or the size change.
  function picture() {
    var cs = getComputedStyle(parts.ink), dpr = Math.min(3, window.devicePixelRatio || 1);
    var dots = nv.querySelectorAll(".dt").length, ink = [cs.color, cs.fill, dpr, dots].join();
    if (gl.ink === ink) return;
    gl.ink = ink;
    gl.dpr = dpr;
    var c = gl.picture, w = Math.round((size.w + 2 * PAD) * dpr), h = Math.round((size.h + 2 * PAD) * dpr);
    [[c, 2 * h], [gl.canvas, h], [gl.shown, h]].forEach(function (e) { if (e[0].width !== w || e[0].height !== e[1]) { e[0].width = w; e[0].height = e[1]; } });
    var x = c.getContext("2d");
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, w, 2 * h);
    [false, true].forEach(function (solid) {
      x.setTransform(dpr, 0, 0, dpr, 0, solid ? h : 0);
      tabs.forEach(function (t) { paint(x, t, cs, solid); });
    });
    gl.back = rgb(getComputedStyle(document.documentElement).getPropertyValue("--bg")).map(function (n) { return mix(n / 255, 1, 0.12); });
    gl.g.texImage2D(gl.g.TEXTURE_2D, 0, gl.g.RGBA, gl.g.RGBA, gl.g.UNSIGNED_BYTE, c);
  }
  function paint(x, t, cs, solid) {
    x.save();
    x.translate(PAD + t.x, PAD + t.y);
    x.scale(t.k, t.k);
    x.lineWidth = 1.7;
    x.lineCap = x.lineJoin = "round";
    x.strokeStyle = cs.color;
    x.fillStyle = solid ? cs.color : cs.fill;
    var bodies = 0;
    t.svg.querySelectorAll("path").forEach(function (e) {
      var d = new Path2D(e.getAttribute("d")), line = e.getAttribute("fill") === "none";
      if (!line) { bodies++; x.fill(d); }
      if (solid && line) cutLine(x, d); else x.stroke(d);
    });
    if (solid && bodies === 2) cutLine(x, new Path2D("M12 7v12.500")); // the fold between the two halves of the book
    x.restore();
    if (t.shown) {
      var f = getComputedStyle(t.label);
      x.font = f.fontWeight + " " + f.fontSize + " " + f.fontFamily;
      x.direction = f.direction;
      x.textAlign = "center";
      x.fillStyle = cs.color;
      var m = x.measureText(t.label.textContent);
      x.fillText(t.label.textContent, PAD + t.lx, PAD + t.ly + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
    }
    var dot = t.el.querySelector(".dt");
    if (dot) {
      var ds = getComputedStyle(dot), rim = parseFloat(ds.borderTopWidth), mx = PAD + t.left + dot.offsetLeft + dot.offsetWidth / 2, my = PAD + t.top + dot.offsetTop + dot.offsetHeight / 2;
      [[ds.borderTopColor, 0], [ds.backgroundColor, rim]].forEach(function (v) { x.fillStyle = v[0]; x.beginPath(); x.arc(mx, my, dot.offsetWidth / 2 - v[1], 0, 7); x.fill(); });
    }
  }
  // on a solid icon its inner lines are left open
  function cutLine(x, d) {
    x.save();
    x.globalCompositeOperation = "destination-out";
    x.lineWidth = 2;
    x.stroke(d);
    x.restore();
  }
  // the browser writes a colour in several ways: one painted pixel reads them all
  function rgb(color) {
    var canvas = document.createElement("canvas"), x = canvas.getContext("2d");
    canvas.width = canvas.height = 1;
    x.fillStyle = color;
    x.fillRect(0, 0, 1, 1);
    return Array.from(x.getImageData(0, 0, 1, 1).data).slice(0, 3);
  }

  // the tabs as the lens shows them; where it is, the tabs themselves are cut out
  function look() {
    var on = p > 0, draws = on || warming, g = gl.g, u = gl.u;
    if (draws) {
      picture();
      g.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      g.uniform1i(u.tabs, 0);
      g.uniform2f(u.room, size.w + 2 * PAD, size.h + 2 * PAD);
      g.uniform2f(u.at, PAD + lens.x, PAD + lens.y);
      g.uniform2f(u.half_, on ? lens.w : 0, on ? lens.h : 0);
      g.uniform3fv(u.back, gl.back);
      g.uniform1f(u.dpr, gl.dpr);
      g.uniform1f(u.p, p);
      g.uniform1f(u.lean, drift / PULL);
      g.uniform2f(u.glow, GLOW, gl.back[0] < 0.5 ? 1 : 0.3); // by day the edge is the darker line
      g.uniform1f(u.shine, gl.back[0] < 0.5 ? 0.6 : 0.22);
      g.drawArrays(g.TRIANGLES, 0, 3);
    }
    if (draws || gl.drawn) {
      var x = gl.shown.getContext("2d");
      x.clearRect(0, 0, gl.shown.width, gl.shown.height);
      if (draws) x.drawImage(gl.canvas, 0, 0);
    }
    gl.drawn = draws;
    nv.toggleAttribute("data-lens", on);
    tabs.forEach(function (t) {
      var cut = on && t.right > lens.x - lens.w && t.left < lens.x + lens.w;
      if (cut) t.el.style.clipPath = allBut(lens.x - t.left, lens.y - t.top);
      else if (t.cut) t.el.style.clipPath = "";
      t.cut = cut;
    });
  }
  // the tabs are read again after a change of size
  function forget() {
    if (tabs) tabs.forEach(function (t) { if (t.cut) t.el.style.clipPath = ""; });
    tabs = null;
    if (gl) gl.ink = "";
  }

  // Chromium: the page behind bends at the edge of the bar and, while it is a lens, at the edge of the lens
  var filter = null;
  function refraction() {
    if (filter) filter.box.remove();
    filter = null;
    if (!window.glassMap) return;
    var k = parseFloat(getComputedStyle(nv).getPropertyValue("--gk")) || 1;
    var box = make("svg", { width: 0, height: 0, "aria-hidden": "true", style: "position:absolute" }, document.body);
    var bar = bender("nvg", box, window.glassMap(size.w, size.h, size.h / 2, 20, true), 44 * k);
    bar.blur.setAttribute("stdDeviation", (7 * k).toFixed(1));
    place(bar.image, 0, 0, size.w, size.h);
    glass.style.backdropFilter = "url(#nvg) saturate(1.18)";
    // the lens: the same, and red bends less and blue more
    var w = Math.round((size.w - 10) / 4 * (1 + WIDER)), h = Math.round(size.h + 2 * SWELL), lensOnly = bender("nvp", box, window.glassMap(w, h, h / 2, 26, true), 0), f = lensOnly.filter;
    lensOnly.bend.setAttribute("result", "g");
    filter = { box: box, k: k, image: lensOnly.image, blur: lensOnly.blur, bends: [lensOnly.bend] };
    ["r", "b"].forEach(function (c) { filter.bends.push(make("feDisplacementMap", { "in": "s", in2: "m", scale: 0, xChannelSelector: "R", yChannelSelector: "G", result: c }, f)); });
    ["r", "g", "b"].forEach(function (c, i) {
      make("feColorMatrix", { "in": c, values: [0, 1, 2].map(function (row) { return [0, 1, 2, 3, 4].map(function (col) { return +(row === i && col === i); }).join(" "); }).join(" ") + " 0 0 0 1 0", result: c + "1" }, f);
    });
    make("feComposite", { "in": "r1", in2: "g1", operator: "arithmetic", k1: 0, k2: 1, k3: 1, k4: 0, result: "rg" }, f);
    make("feComposite", { "in": "rg", in2: "b1", operator: "arithmetic", k1: 0, k2: 1, k3: 1, k4: 0 }, f);
    clear.style.setProperty("--bend", "url(#nvp) saturate(1.18)");
  }
  // a filter that blurs the page and bends it by a map (glass.js)
  function bender(id, box, map, scale) {
    var f = make("filter", { id: id, x: 0, y: 0, width: size.w + 2 * PAD, height: size.h + 2 * PAD, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" }, box);
    var blur = make("feGaussianBlur", { "in": "SourceGraphic", stdDeviation: 0, result: "s" }, f);
    make("feFlood", { "flood-color": "rgb(128,128,128)", result: "n" }, f);
    var image = make("feImage", { href: map, preserveAspectRatio: "none", result: "b" }, f), all = make("feMerge", { result: "m" }, f);
    ["n", "b"].forEach(function (n) { make("feMergeNode", { "in": n }, all); });
    return { filter: f, blur: blur, image: image, bend: make("feDisplacementMap", { "in": "s", in2: "m", scale: Math.round(scale), xChannelSelector: "R", yChannelSelector: "G" }, f) };
  }
  function refract() {
    place(filter.image, PAD + lens.x - lens.w, PAD + lens.y - lens.h, 2 * lens.w, 2 * lens.h);
    filter.blur.setAttribute("stdDeviation", (filter.k * mix(7, CLEAR, p)).toFixed(2));
    [0, -1, 1].forEach(function (h, i) { filter.bends[i].setAttribute("scale", ((44 + h * split * PAGE) * p * filter.k).toFixed(2)); });
  }
  function place(e, x, y, w, h) {
    e.setAttribute("x", x.toFixed(1)); e.setAttribute("y", y.toFixed(1));
    e.setAttribute("width", w.toFixed(1)); e.setAttribute("height", h.toFixed(1));
  }

  function draw() {
    var ind = nv.querySelector(".ind"), bar = nv.getBoundingClientRect(), r = ind.getBoundingClientRect(), none = !r.width || nv.classList.contains("none");
    lens = { x: r.left - bar.left + r.width / 2, y: size.h / 2, w: r.width / 2 * (1 + WIDER * p), h: mix(r.height / 2, size.h / 2 + SWELL, p) };
    var x = PAD + lens.x, y = PAD + lens.y, out = none ? "" : pill(x, y, lens.w, lens.h);
    // while there is a lens the frosted glass of the bar is open there, and the clear glass of the lens fills the opening
    var open = (p > 0 || warming) && !none;
    glass.style.clipPath = open ? allBut(lens.x, lens.y) : "";
    clear.classList.toggle("on", open);
    clear.style.clipPath = 'path("' + (out || "M0 0") + '")';
    clear.style.setProperty("--p", p.toFixed(3));
    parts.inLens.setAttribute("d", out);
    parts.lens[0].setAttribute("d", out);
    parts.lens[1].setAttribute("d", none ? "" : pill(x, y, lens.w - 0.75, lens.h - 0.75));
    place(parts.patch, PAD + lens.x - lens.w, PAD + lens.y - lens.h, 2 * lens.w, 2 * lens.h);
    parts.patch.setAttribute("rx", Math.min(lens.w, lens.h).toFixed(1));
    parts.patch.style.opacity = none ? 0 : "";
    // the middle of the lens is clear, its light gathers at the two ends
    [0.3, 0.1, 0, 0.1, 0.3].forEach(function (v, i) { parts.stops[i].setAttribute("stop-opacity", mix(1, v, p).toFixed(3)); });
    art.style.setProperty("--p", p.toFixed(3));
    if (filter && open) refract();
    if (tabs && gl && gl.u) look();
    return lens.x;
  }

  function travelling() {
    var a = nv.querySelector(".ind").getAnimations().find(function (x) { return x.id === "pill" && x.playState === "running"; });
    return a ? a.currentTime / a.effect.getTiming().duration : 1;
  }
  // one frame: how much of a lens the patch is (a spring with no bounce: up in 0.15 s, back in 0.3 s), then the drawing
  function frame() {
    var now = performance.now(), dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000)), way = travelling();
    last = now;
    var goal = gl && gl.u && !calm() && (held || nv.classList.contains("drag") || way < 0.5) ? 1 : 0, w = goal ? 30 : 19;
    nv.toggleAttribute("data-held", !!goal);
    // the exact step of that spring, so a slow frame never makes it shake
    var off = p - goal, n = (speed + w * off) * dt, e = Math.exp(-w * dt);
    speed = (speed - w * n) * e;
    p = Math.min(1, Math.max(0, goal + (off + n) * e));
    if (calm() || !goal && p < 0.004) p = speed = 0;
    var x = draw(), v = was === null ? 0 : (x - was) / dt / 1000;
    was = x;
    drift += (Math.max(-PULL, Math.min(PULL, v * 12)) - drift) * (1 - Math.exp(-dt / 0.05));
    split = 0.7 + 0.3 * Math.abs(drift) / PULL;
    return goal || p > 0 || way < 1;
  }
  function tick() {
    loop = 0;
    // a drag draws the bar in its own frame, right after it has moved the lens
    if (nv.classList.contains("drag") || frame()) loop = requestAnimationFrame(tick);
    else was = null;
  }
  function wake() {
    if (loop || !nv.dataset.lq) return;
    if (!tabs) readTabs();
    if (!warm) prepare(); // the motion was calm until now
    last = performance.now();
    loop = requestAnimationFrame(tick);
  }

  function fit() {
    if (!phone.matches || !nv.querySelector(".ind")) { delete nv.dataset.lq; return; }
    if (!glass) build(); else if (!glass.isConnected) { attach(); forget(); }
    nv.dataset.lq = warm && !warming ? "ready" : "1";
    var w = nv.offsetWidth, h = nv.offsetHeight;
    if (!w || !h) return;
    if (!size || size.w !== w || size.h !== h) {
      size = { w: w, h: h };
      forget();
      art.setAttribute("viewBox", "0 0 " + (w + 2 * PAD) + " " + (h + 2 * PAD));
      var c = (w + h) / 4, mx = PAD + w / 2, my = PAD + h / 2;
      [["x1", mx - c], ["y1", my - c], ["x2", mx + c], ["y2", my + c]].forEach(function (a) { parts.rim.setAttribute(a[0], a[1]); });
      size.pill = pill(mx, my, w / 2, h / 2);
      parts.glow.setAttribute("d", size.pill);
      parts.inBar.setAttribute("d", size.pill);
      parts.bar[0].setAttribute("d", size.pill);
      parts.bar[1].setAttribute("d", pill(mx, my, w / 2 - 0.75, h / 2 - 0.75));
      refraction();
    }
    draw();
    (window.requestIdleCallback || setTimeout)(prepare);
  }
  // Ahead of the first touch the tabs are measured, and everything the lens uses is drawn once with no lens (it looks the
  // same), so the graphics card has it ready and the first touch does not wait for it.
  function prepare() {
    if (!nv.dataset.lq) return;
    if (!tabs) readTabs();
    if (warm || p || calm()) return;
    warm = warming = true;
    gl = optics();
    attach();
    draw();
    setTimeout(function () { warming = false; if (nv.dataset.lq) { nv.dataset.lq = "ready"; draw(); } }, 120);
  }

  window.NavGlass = { frame: frame };
  nv.addEventListener("pointerdown", function (e) { if (!e.button && nv.dataset.lq && !nv.classList.contains("none")) { held = true; wake(); } });
  ["pointerup", "pointercancel"].forEach(function (k) { addEventListener(k, function () { held = false; }); });
  // a long touch holds the lens: it does not open the link's menu
  nv.addEventListener("contextmenu", function (e) { if (held) e.preventDefault(); });
  new MutationObserver(function (list) {
    if (list.some(function (m) { return m.type === "childList"; })) fit();
    wake();
  }).observe(nv, { childList: true, attributes: true, attributeFilter: ["style", "class"] });
  new ResizeObserver(fit).observe(nv);
  phone.addEventListener("change", fit);
  addEventListener("gq-glass", function () { if (nv.dataset.lq && size) { refraction(); draw(); } });
  if (document.fonts) document.fonts.ready.then(function () { forget(); fit(); });
  fit();
})();
