/* Event Horizon - scene. Draws the hole, the station and what is happening around them. It reads game state and never changes it
 * (the one exception: tapping the cat window calls api.onCat).
 *
 * Battery: the heavy picture (stars, glow, disk, bent light, cat window backdrop) is painted once into an offscreen canvas and only
 * the moving parts are drawn per frame (v0.3.7.1: the heavy layer is repainted for the current zoom, at most every 100 ms while you zoom or pan,
 * and once more when you stop, so a close-up is crisp; in between the old picture is just moved and scaled). Frames come from a timer (not a 60 Hz loop), slow down when you stop touching the screen,
 * stop when the page is hidden, and drop to a lower rate if drawing is slow.
 * prefers-reduced-motion: nothing moves. One calm picture per second (probe positions and counts still update). */
(function (root) {
  'use strict';
  var TAU = Math.PI * 2, HR = 16;           // HR = hole radius in px
  var REACH = { debris: 0.42, ring: 0.68, skirt: 0.9 };    // how far toward the hole each destination goes
  var RING_RGB = { all: '207,233,255', energy: '255,179,71', research: '139,123,255', supplies: '95,211,154' };
  var RING_SHOWN = 36;                                      // only the newest 36 rings get their own line (older ones are just inside)

  // v0.3.9.4 light theme ("dawn"): T() swaps a dark-sky color for its daylight version, C() does the same for bare "r,g,b" triples.
  // The hole itself stays black. Dark theme colors are untouched.
  var light = false;
  var LIGHT = {
    'rgba(255,225,160,0.95)': 'rgba(255,184,64,1)', 'rgba(255,140,50,0.7)': 'rgba(240,108,24,0.86)', 'rgba(180,60,20,0)': 'rgba(196,72,48,0)',
    'rgba(4,3,10,0)': 'rgba(120,32,40,0)', 'rgba(4,3,10,0.12)': 'rgba(120,32,40,0.1)', 'rgba(4,3,10,0.72)': 'rgba(120,32,40,0.6)',
    'rgba(255,170,70,0.5)': 'rgba(255,150,60,0.55)', 'rgba(255,120,40,0.16)': 'rgba(255,140,80,0.22)', 'rgba(255,100,30,0)': 'rgba(255,150,100,0)',
    'rgba(255,238,200,0.98)': 'rgba(255,170,40,1)', 'rgba(255,190,110,0.85)': 'rgba(242,120,30,0.95)', 'rgba(255,120,50,0.34)': 'rgba(206,70,40,0.55)',
    'rgba(255,205,130,0.9)': 'rgba(255,170,50,1)', 'rgba(141,135,168,0.2)': 'rgba(90,78,140,0.28)', 'rgba(160,154,190,0.62)': 'rgba(74,66,110,0.85)',
    'rgba(139,123,255,0.22)': 'rgba(91,70,214,0.4)', 'rgba(255,209,102,0.3)': 'rgba(170,100,0,0.45)', 'rgba(255,209,102,0.55)': 'rgba(170,100,0,0.8)',
    'rgba(255,224,160,0.6)': 'rgba(130,76,0,0.95)', 'rgba(120,220,255,0.8)': 'rgba(0,112,168,0.85)', 'rgba(150,240,255,0.9)': 'rgba(0,120,150,0.9)',
    'rgba(150,240,255,0.35)': 'rgba(0,120,150,0.45)', 'rgba(255,209,102,0.25)': 'rgba(196,112,0,0.25)', 'rgba(150,240,255,0.3)': 'rgba(0,130,170,0.25)',
    'rgba(186,104,200,0.85)': 'rgba(138,48,158,0.9)', '#ffd166': '#c06f00', '#ffffff': '#3a2a86', '#bff4ff': '#007896',
    '#9aa0c8': '#565d8c', '#6f8fe0': '#3457b8', '#ffd27a': '#d98300', 'rgba(255,255,255,0.4)': 'rgba(255,255,255,0.55)', '#ffb347': '#d96a00',
    '#8a82c8': '#6a61a8', '#dcd6ff': '#453a8c', '#2b2748': '#efeaff', '#b9b3ee': '#5a50a0', '#7ff0ff': '#8ff4ff', '#5fd39a': '#168558',
    '#cfc8ff': '#4a3f8f', '#fff': '#2b2358', 'rgba(4,3,10,0.85)': 'rgba(250,246,255,0.9)', '#e8fff4': '#0c6b45', 'rgba(127,240,255,0.85)': 'rgba(0,100,130,1)'
  };
  var LIGHT_RGB = { '207,233,255': '54,104,168', '255,179,71': '194,104,0', '139,123,255': '91,70,214', '95,211,154': '18,128,84',
    '127,240,255': '0,128,156', '190,140,255': '108,54,190', '255,224,150': '214,110,0', '214,236,255': '64,108,170', '255,93,108': '198,42,61', '255,209,102': '176,104,0', '255,255,255': '58,42,134', '150,240,255': '0,120,150' };
  function T(s) { return (light && LIGHT[s]) || s; }
  function C(rgb) { return (light && LIGHT_RGB[rgb]) || rgb; }

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function rrect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }

  // hot spots riding the disk (fixed table: inner ones go round faster, like real orbits)
  var CLUMPS = [];
  (function () {
    for (var i = 0; i < 16; i++) {
      var rho = HR * (1.35 + ((i * 37) % 16) / 16 * 2.0);
      CLUMPS.push({ rho: rho, ph: (i * 2.399963) % TAU, w: 1.05 * Math.pow(HR * 1.35 / rho, 1.5), sz: 1.1 + ((i * 7) % 5) * 0.28 });
    }
  })();

  function create(cv, api) {
    var cx = cv.getContext('2d'), E = api.E;
    var kS = 1, W = 0, H = 0, dpr = 1, bg = null, bgKey = '', stars = null, winBg = null;
    // v0.3.7.1 scene zoom. The view is a zoom (1 = the old whole-scene picture) plus a centre kept as fractions of the scene size, so it survives
    // a resize. Stored per device (localStorage, never the save). Tracking follows the station; any drag or pinch switches it off.
    var VKEY = 'eh_scene_view_v1', ZMAX = 10, vz = 1, vfx = 0, vfy = 0, track = false, preset = 'wide', bgMode = 'full', focused = true;
    var bgZ = 1, bgX = 0, bgY = 0, bgAt = 0, viewAt = 0, settleT = 0, kickPending = false, stPos = { x: 0, y: 0 }, paintMs = 0;
    try { focused = !document.hasFocus || document.hasFocus(); } catch (e) {}
    (function () {
      try {
        var o = JSON.parse(root.localStorage.getItem(VKEY) || 'null');
        if (o && isFinite(o.z) && isFinite(o.fx) && isFinite(o.fy)) { vz = clamp(+o.z, 1, ZMAX); vfx = clamp(+o.fx, -0.5, 0.5); vfy = clamp(+o.fy, -0.5, 0.5); track = !!o.tr; preset = o.p || ''; }
      } catch (e) {}
    })();
    function cenX() { return clamp(W / 2 + vfx * W, W / (2 * vz), W - W / (2 * vz)); }
    function cenY() { return clamp(H / 2 + vfy * H, H / (2 * vz), H - H / (2 * vz)); }
    var mq = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var lite = false;                                   // v0.3.1 setting: calm, battery-friendly scene (same as reduced motion)
    var reduce = !!(mq && mq.matches);
    function calm() { reduce = !!(mq && mq.matches) || lite; if (reduce) { sparks.length = 0; trails = {}; pops.length = 0; pulses.length = 0; } }
    var timer = 0, raf = 0, fps = 60, due = 0, struggling = false, running = false, lastTs = 0, lastTouch = performance.now(), slow = false, avg = 0;
    var ang = 0.9, hot = 0;
    var stats = { frames: 0, ms: 0, maxMs: 0, interval: 0 };
    var SIG_RGB = { debris: '127,240,255', ring: '214,236,255', skirt: '255,93,108' }, sigSeen = null, sigAt = 0;
    var trails = {}, dots = {}, sparks = [], pops = [], seen = null, win = { x: 0, y: 0, w: 0, h: 0 };
    var clockRef = { clock: -1, at: 0 };
    // v0.3.11: ships leaving and docking, space weather, cat moods
    var seenTrips = null, pulses = [], shipsNow = [], wxNow = null, catNow = ['sit', 'loaf'], catPose = null, petAt = 0, flareGlow = null;
    var seenRings = -1, seenLv = [], ringPops = [], beadT = 0;
    // v0.3.6 overlays (wide layout only): orbit radius rings with labels (painted once into the static layer), a time-dilation readout
    // by the station and a thin trajectory line for each trip out (per frame, a handful of strokes).
    var wq = root.matchMedia ? root.matchMedia('(min-width: 1000px)') : null, wide = !!(wq && wq.matches);
    var OV_R = [1.7, 3.2, 6.5, 12, 19, 30], DEST_TAG = { debris: 'Debris', ring: 'Photon Ring', skirt: 'The Skirt' };
    var dilTxt = '', dilFor = -1;
    function orbitX(r) { var t = clamp((r - 1.7) / (30 - 1.7), 0, 1); return Math.max(HR * 2, HR * 2 + t * (W * 0.5 - HR * 2 - 40)); }

    function resize() {
      dpr = Math.min(2, root.devicePixelRatio || 1);
      var r = cv.getBoundingClientRect(), k = api.scale ? api.scale(r.height) : 1; W = r.width / k; H = r.height / k; dpr *= k; kS = k; HR = k > 1 ? 27 : 16;      // a bigger hole on the Bridge
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bgKey = ''; paintStars(); paintWin();
      draw(performance.now());
    }

    // ---------- the static picture ----------
    function ringPath(c, r0, r1, a0, a1) { c.beginPath(); c.arc(0, 0, r1, a0, a1); c.arc(0, 0, r0, a1, a0, true); c.closePath(); }
    function paintDisk(c, mx, my, a0, a1, rin, alpha) {
      // the disk is a flattened ring; one side is brighter because it is coming toward us (Doppler beaming)
      c.save(); c.translate(mx, my); c.scale(1, 0.28);
      var R = HR * 3.6;
      var dg = c.createRadialGradient(0, 0, rin, 0, 0, R);
      dg.addColorStop(0, T('rgba(255,225,160,0.95)')); dg.addColorStop(0.35, T('rgba(255,140,50,0.7)')); dg.addColorStop(1, T('rgba(180,60,20,0)'));
      c.globalAlpha = alpha; c.fillStyle = dg; ringPath(c, rin, R, a0, a1); c.fill();
      var dark = c.createLinearGradient(-R, 0, R, 0);
      dark.addColorStop(0, T('rgba(4,3,10,0)')); dark.addColorStop(0.5, T('rgba(4,3,10,0.12)')); dark.addColorStop(1, T('rgba(4,3,10,0.72)'));
      if (light) c.globalCompositeOperation = 'source-atop';      // shade only the disk, never the bright sky
      c.globalAlpha = 1; c.fillStyle = dark; ringPath(c, rin, R, a0, a1); c.fill();
      var lite = c.createLinearGradient(-R, 0, R, 0);
      lite.addColorStop(0, 'rgba(255,205,130,0.42)'); lite.addColorStop(0.5, 'rgba(255,205,130,0)');
      c.globalCompositeOperation = light ? 'source-atop' : 'lighter'; c.fillStyle = lite; ringPath(c, rin, R, a0, a1); c.fill();
      c.restore();
    }
    // ---------- Ring Observatory: painted into the static layer, so a ring costs nothing per frame ----------
    function ringGeom(j) { var r0 = 64 * HR / 16, rx = r0 + (W * 0.5 - r0 - 9) * (1 - Math.exp(-j / 9)); return { rx: rx, ry: rx * 0.28 }; }
    function ringKey(S) {
      var n = S.obs.rings, sum = 0, i;
      for (i = Math.max(0, n - RING_SHOWN); i < n; i++) sum += S.obs.lv[i] || 0;
      return n + ':' + sum;
    }
    function paintRings(c, mx, my, S, far) {      // far half is painted before the hole (so the hole covers it), near half after the disk
      var n = S.obs.rings, start = Math.max(0, n - RING_SHOWN), mm = E.microMax(S), i;
      c.lineCap = 'round';
      for (i = start; i < n; i++) {
        var g = ringGeom(i - start), lv = S.obs.lv[i] || 0, a = 0.3 + 0.4 * Math.min(1, lv / mm);
        c.strokeStyle = 'rgba(' + C(RING_RGB[E.ringKind(i)]) + ',' + a.toFixed(2) + ')'; c.lineWidth = lv >= mm ? 1.7 : 1.1;
        c.beginPath(); c.ellipse(mx, my, g.rx, g.ry, 0, far ? Math.PI : 0, far ? 2 * Math.PI : Math.PI); c.stroke();
      }
    }
    function paintStars() {                         // opaque sky with stars; never moves with the zoom (they are far away)
      stars = stars || document.createElement('canvas'); stars.width = Math.round(W * dpr); stars.height = Math.round(H * dpr);
      var c = stars.getContext('2d'), i; c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (light) {                                      // dawn: lavender up top, warming to peach at the bottom
        var sky = c.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#cfd0f4'); sky.addColorStop(0.55, '#f0e2f1'); sky.addColorStop(1, '#ffe0c6');
        c.fillStyle = sky;
      } else c.fillStyle = '#04030a';
      c.fillRect(0, 0, W, H);
      for (i = 0; i < 46; i++) { c.fillStyle = light ? 'rgba(84,66,150,' + (0.16 + (i % 5) * 0.07) + ')' : 'rgba(255,255,255,' + (0.12 + (i % 5) * 0.06) + ')'; c.fillRect((i * 83.1) % W, (i * 41.9) % H, i % 7 === 0 ? 1.8 : 1.1, i % 7 === 0 ? 1.8 : 1.1); }
    }
    function paintWin() {                           // window onto the station interior (the cats live here); fixed on the screen, never zoomed
      var ww = 58, wh = 36, wx = 8, wy = H - wh - 8, c, g;
      win = { x: wx, y: wy, w: ww, h: wh };
      winBg = winBg || document.createElement('canvas'); winBg.width = Math.round((ww + 4) * dpr); winBg.height = Math.round((wh + 4) * dpr);
      c = winBg.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, (2 - wx) * dpr, (2 - wy) * dpr);
      c.save(); rrect(c, wx, wy, ww, wh, 7); c.clip();
      g = c.createLinearGradient(0, wy, 0, wy + wh);
      g.addColorStop(0, '#f7c987'); g.addColorStop(1, '#c46f36');
      c.fillStyle = g; c.fillRect(wx, wy, ww, wh);
      var lamp = c.createRadialGradient(wx + ww * 0.78, wy + wh * 0.3, 1, wx + ww * 0.78, wy + wh * 0.3, 30);
      lamp.addColorStop(0, 'rgba(255,245,200,0.8)'); lamp.addColorStop(1, 'rgba(255,245,200,0)');
      c.fillStyle = lamp; c.fillRect(wx, wy, ww, wh);
      c.fillStyle = '#2a2142'; c.fillRect(wx, wy + wh - 6, ww, 6);                 // sill
      c.restore();
      c.strokeStyle = 'rgba(139,123,255,0.75)'; c.lineWidth = 2; rrect(c, wx, wy, ww, wh, 7); c.stroke();
    }
    function baseKey(S) { return W + 'x' + H + '@' + dpr + '|' + ringKey(S) + '|' + (wide ? 'w' : 'n'); }
    function paintBg(S, z, vx, vy, ts) {            // the heavy layer, painted for the current view (transparent: the stars are below it)
      var t0 = performance.now();
      bgKey = baseKey(S); bgZ = z; bgX = vx; bgY = vy; bgAt = ts;
      if (!bg) bg = document.createElement('canvas');
      if (bg.width !== Math.round(W * dpr) || bg.height !== Math.round(H * dpr)) { bg.width = Math.round(W * dpr); bg.height = Math.round(H * dpr); }
      var c = bg.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, bg.width, bg.height);
      c.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - vx * z), dpr * (H / 2 - vy * z));
      var mx = W / 2, my = H / 2, i;
      if (wide) {                                   // orbit radius rings: faint dashed lines, one per marker radius (Rs = horizon radius)
        c.save(); c.setLineDash([2 / z, 5 / z]); c.lineWidth = 1 / z; c.strokeStyle = T('rgba(141,135,168,0.2)');
        for (i = 0; i < OV_R.length; i++) { var ox0 = orbitX(OV_R[i]); c.beginPath(); c.ellipse(mx, my, ox0, ox0 * 0.28, 0, 0, TAU); c.stroke(); }
        c.restore();
      }
      var g = c.createRadialGradient(mx, my, HR * 0.9, mx, my, HR * 4.4);
      g.addColorStop(0, T('rgba(255,170,70,0.5)')); g.addColorStop(0.4, T('rgba(255,120,40,0.16)')); g.addColorStop(1, T('rgba(255,100,30,0)'));
      c.fillStyle = g; c.beginPath(); c.arc(mx, my, HR * 4.4, 0, TAU); c.fill();
      paintDisk(c, mx, my, Math.PI, TAU, HR * 1.05, 0.55);                    // far half of the disk (mostly hidden behind the hole)
      paintRings(c, mx, my, S, true);
      c.fillStyle = '#000'; c.beginPath(); c.arc(mx, my, HR, 0, TAU); c.fill();       // the hole
      // light from the far side of the disk, bent up and over the top of the hole (and a faint copy underneath)
      var lg = c.createLinearGradient(mx - HR * 1.5, 0, mx + HR * 1.5, 0);
      lg.addColorStop(0, T('rgba(255,238,200,0.98)')); lg.addColorStop(0.5, T('rgba(255,190,110,0.85)')); lg.addColorStop(1, T('rgba(255,120,50,0.34)'));
      c.lineCap = 'round'; c.strokeStyle = lg;
      c.globalAlpha = 0.2; c.lineWidth = 9 * HR / 16; c.beginPath(); c.arc(mx, my, HR * 1.34, Math.PI * 1.03, Math.PI * 1.97); c.stroke();
      c.globalAlpha = 0.95; c.lineWidth = 3.2 * HR / 16; c.beginPath(); c.arc(mx, my, HR * 1.34, Math.PI * 1.03, Math.PI * 1.97); c.stroke();
      c.globalAlpha = 0.34; c.lineWidth = 1.3 * HR / 16; c.beginPath(); c.arc(mx, my, HR * 1.78, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      c.globalAlpha = 0.42; c.lineWidth = 1.5 * HR / 16; c.beginPath(); c.arc(mx, my, HR * 1.34, Math.PI * 0.14, Math.PI * 0.86); c.stroke();
      c.globalAlpha = 1;
      c.strokeStyle = T('rgba(255,205,130,0.9)'); c.lineWidth = 1.4; c.beginPath(); c.arc(mx, my, HR + 1, 0, TAU); c.stroke();     // photon ring
      paintDisk(c, mx, my, 0, Math.PI, HR * 0.98, 1);                            // near half of the disk, crossing in front of the hole
      paintRings(c, mx, my, S, false);
      if (wide) {                                   // labels are drawn in screen space (fixed text size), at the right place for the current view
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.font = '9px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textBaseline = 'bottom'; c.textAlign = 'center'; c.fillStyle = T('rgba(160,154,190,0.62)');
        var lastLx = 1e9, ly = (my - vy) * z + H / 2 - 2;                 // outermost first; skip a label that would sit on top of the one outside it
        for (i = OV_R.length - 1; i >= 0; i--) {
          var lx = (Math.min(mx + orbitX(OV_R[i]), W - 14) - vx) * z + W / 2;
          if (lastLx - lx < 34 || lx < 10 || lx > W - 10) continue; lastLx = lx; if (ly > 6 && ly < H) c.fillText(OV_R[i] + ' Rs', lx, ly);
        }
        c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      }
      paintMs += performance.now() - t0;
    }

    // ---------- moving parts ----------
    function smoothClock(S, now) {
      if (S.clock !== clockRef.clock) { clockRef.clock = S.clock; clockRef.at = now; }
      return S.clock + (reduce ? 0 : Math.min(0.3, (now - clockRef.at) / 1000));
    }
    function probePos(p, sx, sy, tx, ty, reach, wob) {
      var q = Math.sin(clamp(p, 0, 1) * Math.PI), dx = tx - sx, dy = ty - sy, len = Math.hypot(dx, dy) || 1;
      var off = Math.sin(p * Math.PI * 2) * wob;
      return { x: sx + dx * q * reach - dy / len * off, y: sy + dy * q * reach + dx / len * off, q: q };
    }
    function pushTrail(key, x, y, max) {
      var t = trails[key] || (trails[key] = []), l = t[t.length - 1];
      if (!l || Math.hypot(l.x - x, l.y - y) > 0.8) { t.push({ x: x, y: y }); if (t.length > max) t.shift(); }
    }
    function drawTrail(c, key, rgb) {
      var t = trails[key]; if (!t || t.length < 2) return;
      c.lineWidth = 1.3 / Math.max(1, vz * 0.6); c.lineCap = 'round';
      for (var i = 1; i < t.length; i++) { c.strokeStyle = 'rgba(' + C(rgb) + ',' + (0.55 * i / t.length).toFixed(2) + ')'; c.beginPath(); c.moveTo(t[i - 1].x, t[i - 1].y); c.lineTo(t[i].x, t[i].y); c.stroke(); }
    }
    function drawLine(c, x0, y0, x1, y1, sag, color, dash) {
      c.strokeStyle = color; c.lineWidth = 1 / vz; if (dash) c.setLineDash(dash);
      c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag, x1, y1); c.stroke();
      if (dash) c.setLineDash([]);
    }
    function drawProbe(c, x, y, core, glow) {
      c.fillStyle = glow; c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill();
      c.fillStyle = core; c.beginPath(); c.arc(x, y, 2.2, 0, TAU); c.fill();
    }

    function drawStation(c, ts, x, y, behind, S) {
      var nC = Math.min(8, S.bld.collector), nL = Math.min(5, S.bld.lab), nF = Math.min(3, S.bld.farm), i;
      var k = behind ? 0.9 : 1.08, blink = !reduce && Math.sin(ts / 380) > 0;
      c.save(); c.translate(x, y); c.scale(k, k); c.globalAlpha = behind ? 0.75 : 1;
      var reach = 5 + Math.ceil(nC / 2) * 3.4;
      c.fillStyle = T('#9aa0c8'); c.fillRect(-reach, -0.5, reach * 2, 1);                                   // truss
      for (i = 0; i < nC; i++) {                                                                          // a sail per Collector (up to 8)
        var px = (i % 2 ? 1 : -1) * (5 + (i >> 1) * 3.4);
        c.fillStyle = S.upg.sails ? T('#ffd27a') : T('#6f8fe0'); c.fillRect(px - 1.2, -4.4, 2.4, 8.8);
        c.fillStyle = T('rgba(255,255,255,0.4)'); c.fillRect(px - 1.2, -4.4, 2.4, 1.1);
        if (blink === (i % 2 === 0)) { c.fillStyle = T('#ffb347'); c.fillRect(px - 0.5, 4.6, 1, 1); }       // tip light
      }
      c.fillStyle = behind ? T('#8a82c8') : T('#dcd6ff'); c.fillRect(-3.4, -2.4, 6.8, 4.8);                    // hub
      c.fillStyle = T('#2b2748'); c.fillRect(-1.8, -1.2, 3.6, 2.4);
      for (i = 0; i < nL; i++) {                                                                          // a lit pod per Lab (up to 5)
        var lx = -(nL - 1) * 1.45 + i * 2.9;
        c.fillStyle = T('#b9b3ee'); c.fillRect(lx - 1.1, 2.4, 2.2, 2.7);
        if (reduce || Math.sin(ts / 430 + i * 1.9) > -0.25) { c.fillStyle = T('#7ff0ff'); c.fillRect(lx - 0.5, 3.2, 1, 1.1); }
      }
      for (i = 0; i < nF; i++) { c.fillStyle = T('#5fd39a'); c.beginPath(); c.arc(-2.4 + i * 2.4, -2.4, 1.5, Math.PI, 0); c.fill(); }   // dome per Hydroponics
      if (S.bayBuilt) { c.strokeStyle = T('#cfc8ff'); c.lineWidth = 1; c.beginPath(); c.moveTo(3.4, 2.2); c.lineTo(8.8, 5.4); c.stroke(); c.fillStyle = T('#fff'); c.fillRect(8.4, 5, 1.3, 1.3); }
      for (i = 1; i < E.bayCap(S); i++) {                                                                 // rails 2+: lower left, then upper right and left
        var rx = i % 2 ? -1 : 1, ry = i < 2 ? 1 : -1, far = i > 3 ? 0.45 : 1;                             // rails 5 and 6 sit flatter
        c.strokeStyle = T('#cfc8ff'); c.beginPath(); c.moveTo(rx * 3.4, ry * 2.2 * far); c.lineTo(rx * 8.8, ry * 5.4 * far); c.stroke(); c.fillStyle = T('#fff'); c.fillRect(rx * 9.05 - 0.65, ry * 5.65 * far - 0.65, 1.3, 1.3);
      }
      c.fillStyle = S.breach ? (blink || reduce ? '#ff5d6c' : '#6d2430') : T('#5fd39a'); c.fillRect(1.6, -1.5, 1.2, 1.2);   // status light
      for (i = pops.length - 1; i >= 0; i--) {                                                            // "just built" flash
        var age = ts - pops[i].t0;
        if (age > 650) { pops.splice(i, 1); continue; }
        c.strokeStyle = (light ? 'rgba(58,42,134,' : 'rgba(255,255,255,') + (0.8 * (1 - age / 650)).toFixed(2) + ')'; c.lineWidth = 1;
        c.beginPath(); c.arc(0, 0, 5 + age / 650 * 14, 0, TAU); c.stroke();
      }
      c.restore();
    }

    // v0.3.11: more for the cats to do. None of it is useful. Each cat changes its mind on its own clock; nothing is saved.
    var NAMI = ['sit', 'sit', 'groom', 'walk', 'sit', 'watch', 'stretch'], JINX = ['loaf', 'loaf', 'yawn', 'loaf', 'swat', 'curl'];
    function mood(list, ts, every, salt) { var n = Math.floor(ts / every) + salt; return list[((Math.imul(n, 2654435761) >>> 0) >>> 8) % list.length]; }
    function catHead(c, x, y, r) {
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
      c.beginPath(); c.moveTo(x - r * 0.9, y - r * 0.35); c.lineTo(x - r * 0.68, y - r * 1.65); c.lineTo(x, y - r * 0.8); c.fill();
      c.beginPath(); c.moveTo(x + r * 0.9, y - r * 0.35); c.lineTo(x + r * 0.68, y - r * 1.65); c.lineTo(x, y - r * 0.8); c.fill();
    }
    function catEyes(c, x, y, shut) { if (shut) return; c.fillStyle = '#ffe27a'; c.fillRect(x - 1.7, y - 0.8, 1.3, 1.1); c.fillRect(x + 0.6, y - 0.8, 1.3, 1.1); c.fillStyle = '#140d16'; }
    function line(c, w, x0, y0, qx, qy, x1, y1) { c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(qx, qy, x1, y1); c.stroke(); }
    function drawNami(c, t, x, y, m) {
      var sw = Math.sin(t / 700) * 3.2, blink = (t / 1000) % 5.3 < 0.14, px = x + 19;
      if (m === 'walk') {                                   // pacing the sill, turning at each end
        var ph = t / 1600, d = Math.cos(ph) >= 0 ? 1 : -1; px = x + 16 + Math.sin(ph) * 4;
        c.beginPath(); c.ellipse(px, y - 11, 6.8, 3.6, 0, 0, TAU); c.fill();
        for (var i = 0; i < 4; i++) { var lx = px - 4.6 + i * 3.1; line(c, 1.5, lx, y - 10, lx, y - 8, lx + Math.sin(t / 130 + i * 2) * 1.3, y - 5.5); }
        catHead(c, px + d * 7.2, y - 15.5, 3.4); catEyes(c, px + d * 7.8, y - 15.5, blink);
        line(c, 2, px - d * 6, y - 12, px - d * 11, y - 15, px - d * 8.5 + sw * 0.4, y - 22);
        return;
      }
      if (m === 'stretch') {                                // front down, back up
        px -= 4;
        c.beginPath(); c.moveTo(px - 8, y - 6); c.quadraticCurveTo(px - 8, y - 20, px - 2, y - 17); c.quadraticCurveTo(px + 4, y - 10, px + 10, y - 10); c.lineTo(px + 10, y - 6); c.fill();
        line(c, 1.8, px + 8, y - 7, px + 12, y - 6, px + 15, y - 6.5);
        catHead(c, px + 9.5, y - 11.5, 3.4); catEyes(c, px + 9.8, y - 11.5, true);
        line(c, 2, px - 7, y - 15, px - 12, y - 20, px - 9 + sw * 0.5, y - 25);
        return;
      }
      var hx = px, hy = y - 21;
      if (m === 'groom') { hx += 1.2; hy += 2 + Math.abs(Math.sin(t / 260)) * 1.4; }
      if (m === 'watch') { hx += Math.sin(t / 1500) * 2.2; hy -= 1.6; }
      c.beginPath(); c.ellipse(px, y - 12, 5.2, 7, 0, 0, TAU); c.fill();
      catHead(c, hx, hy, 3.8);
      line(c, 2.2, px + 4.5, y - 8, px + 12 + sw, y - 8, px + 11 + sw, y - 16 + Math.cos(t / 900) * 1.5);
      if (m === 'groom') {                                  // one paw up, washing
        c.strokeStyle = '#2b1d30'; line(c, 2.4, px + 3, y - 10, px + 7, y - 13, hx + 2.6, hy + 2.2); c.strokeStyle = '#140d16';
        catEyes(c, hx, hy - 0.8, true);
      } else if (m === 'watch') {                           // something tiny crosses the lamp light
        catEyes(c, hx, hy - 0.4, false);
        c.fillStyle = '#7a3d20'; c.beginPath(); c.arc(x + 19 + Math.sin(t / 1500) * 16, y - 30 + Math.sin(t / 420) * 2, 1, 0, TAU); c.fill(); c.fillStyle = '#140d16';
      } else catEyes(c, hx, hy - 0.2, blink);
    }
    function drawJinx(c, t, x, y, m) {
      var br = Math.sin(t / 1300) * 0.45, tail = Math.sin(t / 1100) * 0.8;
      if (m === 'curl') {                                   // a ball with ears
        c.beginPath(); c.ellipse(x + 43, y - 10, 7.4, 6 + br, 0, 0, TAU); c.fill();
        catHead(c, x + 39, y - 9, 3.1);
        c.strokeStyle = '#2b1d30'; line(c, 1.9, x + 50, y - 9, x + 47, y - 4, x + 38, y - 5.5); c.strokeStyle = '#140d16';
        return;
      }
      c.beginPath(); c.ellipse(x + 43, y - 8.6, 8.6, 4.6 + br, 0, 0, TAU); c.fill();
      var up = m === 'yawn' || m === 'swat' ? 2.2 : 0, hy = y - 9.6 - up;
      catHead(c, x + 35.2, hy, 3.3);
      line(c, 1.9, x + 51, y - 6, x + 56, y - 4.5, x + 54, y - 8.6 + (m === 'swat' ? Math.sin(t / 180) * 3 : tail));
      if (m === 'yawn') {
        var o = Math.max(0, Math.sin(t / 650));
        c.fillStyle = '#c65a6a'; c.beginPath(); c.ellipse(x + 35.2, hy + 1.4, 1.2, 0.3 + o * 1.4, 0, 0, TAU); c.fill(); c.fillStyle = '#140d16';
        catEyes(c, x + 35.2, hy - 0.6, o > 0.3);
      } else if (m === 'swat') {                            // batting at a toy on a string
        var sx0 = x + 27 + Math.sin(t / 330) * 2.6, hit = Math.max(0, Math.sin(t / 330));
        c.strokeStyle = 'rgba(42,33,66,0.7)'; line(c, 0.6, x + 27, y - 36, x + 27, y - 24, sx0, y - 17); c.strokeStyle = '#140d16';
        c.fillStyle = '#7b5cff'; c.beginPath(); c.arc(sx0, y - 17, 1.8, 0, TAU); c.fill(); c.fillStyle = '#140d16';
        line(c, 2.2, x + 36, y - 7, x + 31, y - 9 - hit * 3, x + 29.5, y - 9 - hit * 6);
        catEyes(c, x + 35.2, hy - 0.2, false);
      } else if (m === 'loaf' && t) {                       // little sleeping marks
        c.fillStyle = 'rgba(42,33,66,0.8)'; c.font = '6px system-ui, sans-serif';
        for (var i = 0; i < 2; i++) { var u = (t / 2600 + i * 0.5) % 1; c.globalAlpha = 1 - u; c.fillText('z', x + 38 + u * 7, y - 17 - u * 12); }
        c.globalAlpha = 1; c.fillStyle = '#140d16';
      }
    }
    function drawCats(c, ts, S) {
      var t = reduce ? 0 : ts, x = win.x, y = win.y + win.h;
      var nm = reduce ? 'sit' : mood(NAMI, ts, 11000, 3), jm = reduce ? 'loaf' : mood(JINX, ts, 17000, 11);
      if (!reduce && wxNow) { nm = 'watch'; if (jm === 'loaf') jm = 'yawn'; }      // weather wakes everyone
      if (catPose) { nm = catPose[0]; jm = catPose[1]; }
      catNow = [nm, jm];
      c.save(); rrect(c, win.x, win.y, win.w, win.h, 7); c.clip();
      c.fillStyle = '#140d16'; c.strokeStyle = '#140d16'; c.lineCap = 'round';
      drawNami(c, t, x, y, nm);
      c.fillStyle = '#140d16'; c.strokeStyle = '#140d16';
      drawJinx(c, t, x, y, jm);
      if (petAt && ts - petAt < 1400 && !reduce) {          // a petted window gives off one small heart
        var u = (ts - petAt) / 1400, hx = x + 31, hy = y - 16 - u * 14;
        c.fillStyle = 'rgba(214,51,108,' + (1 - u).toFixed(2) + ')';
        c.beginPath(); c.arc(hx - 1.5, hy, 1.8, 0, TAU); c.arc(hx + 1.5, hy, 1.8, 0, TAU); c.fill();
        c.beginPath(); c.moveTo(hx - 3.2, hy + 0.6); c.lineTo(hx, hy + 4); c.lineTo(hx + 3.2, hy + 0.6); c.fill();
      }
      if (S.breach) { c.fillStyle = 'rgba(255,60,80,' + (reduce ? 0.18 : 0.1 + 0.08 * Math.sin(ts / 220)).toFixed(2) + ')'; c.fillRect(win.x, win.y, win.w, win.h); }
      c.restore();
    }

    // ---------- v0.3.11 ships: a little hull with a nose, flame behind it, hold lit on the way home ----------
    function drawShip(c, x, y, a, home, ts, id) {
      c.save(); c.translate(x, y); c.rotate(a);
      c.fillStyle = home ? T('rgba(95,211,154,0.25)') : T('rgba(255,209,102,0.25)'); c.beginPath(); c.arc(0, 0, 6.5, 0, TAU); c.fill();
      if (!reduce) {
        var fl = 4 + Math.sin(ts / 55 + id * 2) * 1.6;
        c.fillStyle = 'rgba(' + C('255,179,71') + ',0.85)'; c.beginPath(); c.moveTo(-3.6, -1.5); c.lineTo(-3.6 - fl, 0); c.lineTo(-3.6, 1.5); c.fill();
      }
      c.fillStyle = home ? T('#5fd39a') : T('#ffd166'); c.beginPath(); c.moveTo(5.8, 0); c.lineTo(-3.8, -3.6); c.lineTo(-2.2, 0); c.lineTo(-3.8, 3.6); c.closePath(); c.fill();
      c.fillStyle = home ? T('#e8fff4') : T('#fff'); c.fillRect(0.2, -0.8, 1.8, 1.6);
      c.restore();
    }
    // ---------- v0.3.11 space weather ----------
    function drawWeather(c, ts, mx, my, z) {
      var w = wxNow, i, k = w.k;
      if (w.kind === 'flare') {
        if (!flareGlow) {                                  // one sprite, painted once: no gradients per frame
          flareGlow = document.createElement('canvas'); flareGlow.width = flareGlow.height = 96;
          var g2 = flareGlow.getContext('2d'), gr = g2.createRadialGradient(48, 48, 2, 48, 48, 48);
          gr.addColorStop(0, 'rgba(255,244,214,0.95)'); gr.addColorStop(0.35, 'rgba(255,176,70,0.55)'); gr.addColorStop(1, 'rgba(255,110,40,0)');
          g2.fillStyle = gr; g2.fillRect(0, 0, 96, 96);
        }
        var fx = mx - HR * 2.5, beat = reduce ? 1 : 0.85 + 0.15 * Math.sin(ts / 190), rad = HR * 2.6 * (0.6 + 0.4 * k) * beat;
        c.globalAlpha = k * (light ? 0.9 : 0.8); c.drawImage(flareGlow, fx - rad, my + 2 - rad * 0.8, rad * 2, rad * 1.6); c.globalAlpha = 1;
        c.lineCap = 'round';
        for (i = 0; i < 3; i++) {                          // loops of hot gas thrown off the bright side of the disk
          var u = reduce ? 0.7 : (ts / 2600 + i / 3) % 1, h = HR * (0.9 + 2.1 * u), a = k * (reduce ? 0.75 : Math.sin(u * Math.PI));
          c.strokeStyle = 'rgba(' + C('255,224,150') + ',' + a.toFixed(2) + ')'; c.lineWidth = 2.4 - 1.4 * u;
          c.beginPath(); c.moveTo(fx - 9 - i * 3, my + 3); c.quadraticCurveTo(fx - 6 - 14 * u, my - h * 1.5, fx + 12 + i * 3, my + 2); c.stroke();
        }
      } else {
        c.lineWidth = 2.2 / Math.max(1, z * 0.6);
        for (i = 0; i < 3; i++) {                          // the tide rolling out from the hole
          var v = reduce ? (i + 1) / 4 : (ts / 4200 + i / 3) % 1, rx = HR * 1.6 + v * (W * 0.5 - HR * 1.6);
          c.strokeStyle = 'rgba(' + C('190,140,255') + ',' + (k * 0.75 * (1 - v * 0.8)).toFixed(2) + ')';
          c.beginPath(); c.ellipse(mx, my, rx, rx * (0.28 + 0.05 * Math.sin(v * Math.PI * 3)), 0, 0, TAU); c.stroke();
        }
      }
    }
    function weatherLabel(c) {
      c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalAlpha = Math.max(0.35, wxNow.k);
      c.font = '10px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textBaseline = 'top'; c.textAlign = 'left';
      c.fillStyle = 'rgba(' + C(wxNow.kind === 'flare' ? '255,224,150' : '190,140,255') + ',1)';
      c.fillText(wxNow.kind === 'flare' ? '\u2600 disk flare' : '\u224b tidal swell', 8, 7);
      c.restore();
    }

    function draw(ts) {
      var S = api.state();
      if (!S || !W || !H) return;
      var dt = lastTs ? Math.min(0.25, (ts - lastTs) / 1000) : 0.04; lastTs = ts;
      var c = cx, mx = W / 2, my = H / 2, i, n;
      var dil = Math.min(3, E.dilation(E.radius(S)));
      if (!reduce) { ang += dt * 0.5 * dil; hot += dt * 0.8 * dil; }
      var clock = smoothClock(S, ts);

      // station on its orbit (worked out first: tracking needs it)
      var rr = E.radius(S), t = (rr - 1.7) / (30 - 1.7);
      var ox = Math.max(HR * 2, HR * 2 + t * (W * 0.5 - HR * 2 - 40)), oy = ox * 0.28;
      var sx = mx + Math.cos(ang) * ox, sy = my + Math.sin(ang) * oy, behind = Math.sin(ang) < 0;
      stPos.x = sx; stPos.y = sy;
      if (track && !gest && vz > 1.001) {                         // Track station: the view eases toward the station (straight there with reduced motion)
        var kt = reduce ? 1 : 1 - Math.exp(-dt * 5), tfx = (sx - W / 2) / W, tfy = (sy - H / 2) / H;
        vfx += (tfx - vfx) * kt; vfy += (tfy - vfy) * kt; viewTouched(false);
      }
      var z = vz, vx = cenX(), vy = cenY();

      // layers: sky, then the heavy picture (repainted for this view at most every 100 ms while the view moves, and again once it settles)
      if (!bg || bgKey !== baseKey(S) || ((bgZ !== z || bgX !== vx || bgY !== vy) && (ts - bgAt > 100 || ts - viewAt > 150))) paintBg(S, z, vx, vy, ts);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      c.drawImage(stars, 0, 0, W, H);
      var kk = z / bgZ;
      c.setTransform(dpr * kk, 0, 0, dpr * kk, dpr * (W / 2 - kk * W / 2 + (bgX - vx) * z), dpr * (H / 2 - kk * H / 2 + (bgY - vy) * z));
      c.drawImage(bg, 0, 0, W, H);
      c.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - vx * z), dpr * (H / 2 - vy * z));      // from here on, drawing is in scene coordinates
      wxNow = E.words.weather(S);

      // hot spots on the disk: bright where the disk comes toward us, dim where it recedes
      for (i = 0; i < CLUMPS.length; i++) {
        var k = CLUMPS[i], th = k.ph + hot * k.w, sn = Math.sin(th), co = Math.cos(th), x = mx + co * k.rho * HR / 16, y = my + sn * k.rho * HR / 16 * 0.28;
        if (sn < 0 && (x - mx) * (x - mx) + (y - my) * (y - my) < HR * HR * 0.96) continue;
        var b = 0.35 + 0.65 * (0.5 - 0.5 * co);
        c.fillStyle = 'rgba(255,' + (190 + 50 * b - (light ? 30 : 0) | 0) + ',' + (110 + 90 * b - (light ? 70 : 0) | 0) + ',' + ((sn < 0 ? 0.45 : 0.9) * b).toFixed(2) + ')';
        c.beginPath(); c.arc(x, y, k.sz, 0, TAU); c.fill();
      }

      if (wxNow) drawWeather(c, ts, mx, my, z);

      // Ring Observatory: one bead per ring riding its line, a flash for a new ring or a tune-up (no flashes with reduced motion)
      var nR = S.obs.rings, startR = Math.max(0, nR - RING_SHOWN), j, gR;
      if (!reduce) beadT += dt;
      for (j = startR; j < nR; j++) {
        gR = ringGeom(j - startR);
        var th = (j * 2.1 + beadT * 0.42 * Math.pow(64 / gR.rx, 1.5)) % TAU, bx = mx + Math.cos(th) * gR.rx, by = my + Math.sin(th) * gR.ry;
        if (Math.sin(th) < 0 && Math.hypot(bx - mx, by - my) < HR * 1.9) continue;     // behind the hole
        c.fillStyle = 'rgba(' + C(RING_RGB[E.ringKind(j)]) + ',0.9)'; c.beginPath(); c.arc(bx, by, 1.5, 0, TAU); c.fill();
      }
      if (seenRings >= 0 && !reduce) {
        if (nR > seenRings) ringPops.push({ i: nR - 1, t0: ts, big: 1 });
        for (j = startR; j < nR; j++) if ((S.obs.lv[j] || 0) > (seenLv[j] || 0) && j < seenRings) ringPops.push({ i: j, t0: ts, big: 0 });
      }
      seenRings = nR; seenLv = S.obs.lv.slice();
      for (j = ringPops.length - 1; j >= 0; j--) {
        var rp = ringPops[j], age = ts - rp.t0, life = rp.big ? 900 : 500;
        if (age > life || rp.i < startR) { ringPops.splice(j, 1); continue; }
        gR = ringGeom(rp.i - startR);
        c.strokeStyle = 'rgba(' + C(RING_RGB[E.ringKind(rp.i)]) + ',' + (0.9 * (1 - age / life)).toFixed(2) + ')'; c.lineWidth = rp.big ? 3 : 2;
        c.beginPath(); c.ellipse(mx, my, gR.rx, gR.ry, 0, 0, TAU); c.stroke();
      }

      c.strokeStyle = T('rgba(139,123,255,0.22)'); c.lineWidth = 1 / z; c.beginPath(); c.ellipse(mx, my, ox, oy, 0, 0, TAU); c.stroke();

      // stranded crew: dots near the horizon that get redder and slower the longer they are stuck
      var live = {}, dotAt = {};
      S.strand.forEach(function (st, idx) {
        var kk = clamp((clock - st.since) / E.DRIFT_AFTER, 0, 1), d = dots[st.id] || (dots[st.id] = { a: st.id * 1.9 });
        if (!reduce) d.a += dt * 1.8 * (1 - 0.9 * kk);
        var R = HR * 1.95 + idx * 7, dx = mx + Math.cos(d.a) * R, dy = my + Math.sin(d.a) * R * 0.5;
        dotAt[st.id] = { x: dx, y: dy }; live['d' + st.id] = 1;
        var pa = reduce ? 0.8 : 0.5 + 0.5 * Math.sin(ts / (260 + 900 * kk)), rgb = light ? (150 + 40 * kk | 0) + ',' + (96 - 70 * kk | 0) + ',' + (20 + 20 * kk | 0) : (255 - 35 * kk | 0) + ',' + (236 - 212 * kk | 0) + ',' + (200 - 160 * kk | 0);
        c.fillStyle = 'rgba(' + rgb + ',' + (0.14 + 0.2 * pa).toFixed(2) + ')'; c.beginPath(); c.arc(dx, dy, 5.5, 0, TAU); c.fill();
        c.fillStyle = 'rgb(' + rgb + ')'; c.beginPath(); c.arc(dx, dy, 2.5, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 0.8; c.beginPath(); c.arc(dx, dy, 2.9, 0, TAU); c.stroke();
      });

      // v0.3.6 (wide only): a thin line from the station to the farthest point of each trip out, with a tiny end mark and the destination's name
      if (wide && S.expeds.length) {
        c.save(); c.lineWidth = 1 / z;
        S.expeds.forEach(function (e) {
          var rch = REACH[e.dest] || 0.6, ex = sx + (mx - sx) * rch, ey = sy + (my - sy) * rch;
          c.strokeStyle = T('rgba(255,209,102,0.3)'); c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.stroke();
          c.fillStyle = T('rgba(255,209,102,0.55)'); c.fillRect(ex - 1.5 / z, ey - 1.5 / z, 3 / z, 3 / z);
        });
        c.setTransform(dpr, 0, 0, dpr, 0, 0);                            // names: screen space, fixed text size
        c.font = '9px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textBaseline = 'middle';
        S.expeds.forEach(function (e) {
          var rch = REACH[e.dest] || 0.6, ex = sx + (mx - sx) * rch, ey = sy + (my - sy) * rch, ps = (ex - vx) * z + W / 2, pt = (ey - vy) * z + H / 2;
          if (Math.hypot(ex - sx, ey - sy) * z > 56 && ps > -40 && ps < W + 40 && pt > -10 && pt < H + 10) { c.fillStyle = T('rgba(255,224,160,0.6)'); c.textAlign = ex > mx ? 'left' : 'right'; c.fillText(DEST_TAG[e.dest] || '', ps + (ex > mx ? 6 : -6), pt + (ey > my ? 8 : -8)); }
        });
        c.restore();
      }
      // expeditions: a ship out and back, fading trail, and the tether line back to the station
      var trips = {};
      shipsNow = [];
      S.expeds.forEach(function (e) {
        trips[e.id] = e.lead;
        if (seenTrips && !seenTrips[e.id] && !reduce) pulses.push({ t0: ts, home: 0 });
        var p = clamp((clock - e.start) / (e.end - e.start), 0, 1), key = 'e' + e.id; live[key] = 1;
        var pp = probePos(p, sx, sy, mx, my, REACH[e.dest] || 0.6, (e.id % 2 ? 1 : -1) * 7);
        if (!reduce) pushTrail(key, pp.x, pp.y, 18);
        var home = p > 0.5, q0 = probePos(p - 0.012, sx, sy, mx, my, REACH[e.dest] || 0.6, (e.id % 2 ? 1 : -1) * 7), q1 = probePos(p + 0.012, sx, sy, mx, my, REACH[e.dest] || 0.6, (e.id % 2 ? 1 : -1) * 7);
        drawTrail(c, key, home ? '95,211,154' : '255,209,102');
        if (e.tether) drawLine(c, sx, sy, pp.x, pp.y, 4 + 5 * (1 - pp.q), T('rgba(120,220,255,0.8)'), [3, 2]);
        drawShip(c, pp.x, pp.y, Math.atan2(q1.y - q0.y, q1.x - q0.x), home, ts, e.id);
        shipsNow.push({ id: e.id, home: home, p: p, x: pp.x, y: pp.y });
        if (e.shield) { c.strokeStyle = T('rgba(186,104,200,0.85)'); c.lineWidth = 1; c.beginPath(); c.arc(pp.x, pp.y, 7, 0, TAU); c.stroke(); }
      });
      // a ship that has gone from the list, with its lead not stranded, has docked
      if (seenTrips && !reduce) for (var tid in seenTrips) if (!trips[tid] && !S.strand.some(function (st) { return st.crew === seenTrips[tid]; })) pulses.push({ t0: ts, home: 1 });
      seenTrips = trips;
      // rescues: a rescuer heads for the stranded dot
      S.strand.forEach(function (st) {
        if (!st.rescue) return;
        var r = st.rescue, tg = dotAt[st.id]; if (!tg) return;
        var p = clamp((clock - r.start) / (r.end - r.start), 0, 1), key = 'r' + st.id; live[key] = 1;
        var pp = probePos(p, sx, sy, tg.x, tg.y, 1, 5);
        if (!reduce) pushTrail(key, pp.x, pp.y, r.method === 'dive' ? 26 : 16);
        drawTrail(c, key, r.method === 'dive' ? '255,255,255' : '150,240,255');
        if (r.method === 'tether') drawLine(c, sx, sy, pp.x, pp.y, 5, T('rgba(150,240,255,0.9)'), null);
        else if (r.method === 'probe') drawLine(c, sx, sy, pp.x, pp.y, 5, T('rgba(150,240,255,0.35)'), [1, 3]);
        drawProbe(c, pp.x, pp.y, r.method === 'dive' ? T('#ffffff') : T('#bff4ff'), T('rgba(150,240,255,0.3)'));
      });
      for (var key in trails) if (!live[key]) delete trails[key];
      for (var dk in dots) if (!live['d' + dk]) delete dots[dk];

      // "just built" flashes (not on first frame, not with reduced motion)
      var cnt = [S.bld.collector, S.bld.lab, S.bld.farm, S.bayBuilt ? 1 : 0, E.bayCap(S)];
      if (seen && !reduce) for (n = 0; n < cnt.length; n++) if (cnt[n] > seen[n]) pops.push({ t0: ts });
      seen = cnt;

      drawStation(c, ts, sx, sy, behind, S);
      for (i = pulses.length - 1; i >= 0; i--) {                     // launch: a ring pushes out (gold). Docking: a ring closes in (green).
        var pu = pulses[i], au = (ts - pu.t0) / 1100;
        if (au >= 1 || reduce) { pulses.splice(i, 1); continue; }
        c.strokeStyle = 'rgba(' + C(pu.home ? '95,211,154' : '255,209,102') + ',' + (0.95 * (1 - au * au)).toFixed(2) + ')'; c.lineWidth = 1.6;
        c.beginPath(); c.arc(sx, sy, pu.home ? 26 - 20 * au : 6 + 20 * au, 0, TAU); c.stroke();
      }
      // v0.3.9.1: a signal reaching the antenna (tinted by where it came from; the Skirt's is stretched)
      var sigc = S.sig && S.sig.cur, sn2 = S.sig ? S.sig.n : 0;
      if (sigSeen !== null && sigc && sn2 > sigSeen) sigAt = ts;
      sigSeen = sn2;
      if (sigc && sigAt && ts - sigAt < 2000) {
        var srgb = SIG_RGB[sigc.src] || SIG_RGB.debris, wx = sigc.src === 'skirt' ? 1.7 : 1;
        if (reduce) { c.fillStyle = 'rgba(' + C(srgb) + ',0.22)'; c.beginPath(); c.arc(sx, sy, 14, 0, TAU); c.fill(); }
        else for (var q = 0; q < 3; q++) {
          var u = (ts - sigAt - q * 320) / 1300;
          if (u <= 0 || u >= 1) continue;
          c.strokeStyle = 'rgba(' + C(srgb) + ',' + (0.6 * (1 - u)).toFixed(2) + ')'; c.lineWidth = 1.2;
          c.beginPath(); c.ellipse(sx, sy, (6 + 46 * u) * wx, 6 + 46 * u, 0, 0, TAU); c.stroke();
        }
      }
      if (wide) {                                                   // time-dilation readout next to the station (text rebuilt only when the orbit changes)
        if (dilFor !== rr) { dilFor = rr; var dd = E.dilation(rr); dilTxt = 'dilation \u00d7' + dd.toFixed(dd < 10 ? 2 : 1); }
        var pxs = (sx - vx) * z + W / 2, pys = (sy - vy) * z + H / 2;
        if (pxs > -60 && pxs < W + 60 && pys > -20 && pys < H + 20) {
          c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0);
          c.font = '10px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textBaseline = 'middle';
          var tx = clamp(pxs, 48, W - 48), ty = pys + (sy > my ? 14 : -14) * Math.min(z, 3);     // centered on the station, on the side away from the hole (trips head toward it)
          c.textAlign = 'center'; c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = T('rgba(4,3,10,0.85)'); c.strokeText(dilTxt, tx, ty);
          c.fillStyle = T('rgba(127,240,255,0.85)'); c.fillText(dilTxt, tx, ty);
          c.restore();
        }
      }

      // hull trouble: red glow and sparks (sparks only with motion on)
      var spawn = S.breach ? 14 : S.hull < 50 ? 3 : 0;
      if (spawn && reduce) { c.fillStyle = 'rgba(255,93,108,0.28)'; c.beginPath(); c.arc(sx, sy, 8, 0, TAU); c.fill(); }
      if (spawn && !reduce) {
        c.fillStyle = 'rgba(255,93,108,' + (0.12 + 0.1 * Math.sin(ts / 160)).toFixed(2) + ')'; c.beginPath(); c.arc(sx, sy, 8, 0, TAU); c.fill();
        var want = spawn * dt + Math.random();
        while (want >= 1 && sparks.length < 30) { want -= 1; var a = Math.random() * TAU, v = 18 + Math.random() * 45, l = 0.35 + Math.random() * 0.5; sparks.push({ x: sx + (Math.random() - 0.5) * 6, y: sy + (Math.random() - 0.5) * 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 10, life: l, max: l }); }
      }
      for (i = sparks.length - 1; i >= 0; i--) {
        var sp = sparks[i]; sp.life -= dt;
        if (sp.life <= 0 || reduce) { sparks.splice(i, 1); continue; }
        sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vy += 30 * dt;
        var f = sp.life / sp.max;
        c.fillStyle = f > 0.5 ? (light ? 'rgba(214,120,0,' : 'rgba(255,240,190,') + f.toFixed(2) + ')' : 'rgba(255,110,60,' + (f * 1.6).toFixed(2) + ')';
        c.fillRect(sp.x, sp.y, 1.5, 1.5);
      }
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (wxNow) weatherLabel(c);
      c.drawImage(winBg, win.x - 2, win.y - 2, win.w + 4, win.h + 4);
      drawCats(c, ts, S);
    }

    // ---------- the view: zoom, pan, presets, tracking ----------
    function touchAction() { cv.style.touchAction = vz > 1.001 ? 'none' : 'pan-y'; cv.style.cursor = vz > 1.001 ? 'grab' : ''; }
    function viewState() { return { z: vz, fx: vfx, fy: vfy, track: track, preset: preset }; }
    function viewTouched(told) {                      // the view moved (by hand, preset or tracking): redraw soon, repaint the heavy layer when it settles, remember it
      viewAt = performance.now();
      if (told !== false) { clearTimeout(settleT); settleT = setTimeout(function () { settleT = 0; saveView(); kick(); }, 180); }
    }
    function saveView() {
      try { root.localStorage.setItem(VKEY, JSON.stringify({ z: +vz.toFixed(3), fx: +vfx.toFixed(4), fy: +vfy.toFixed(4), tr: track, p: preset })); } catch (e) {}
    }
    function announce() { touchAction(); if (api.onView) api.onView(viewState()); }
    function kick() {                                 // draw soon, outside the timer (a gesture must feel live even with reduced motion or a slow timer)
      if (kickPending || document.hidden) return;
      kickPending = true; requestAnimationFrame(function (t) { kickPending = false; draw(t); });
    }
    function setCenter(x, y) { vfx = (clamp(x, W / (2 * vz), W - W / (2 * vz)) - W / 2) / W; vfy = (clamp(y, H / (2 * vz), H - H / (2 * vz)) - H / 2) / H; }
    function zoomAt(nz, ax, ay, bx, by) {             // new zoom, keeping the scene point that was under screen (ax, ay) under screen (bx, by)
      nz = clamp(nz, 1, ZMAX);
      var wx = cenX() + (ax - W / 2) / vz, wy = cenY() + (ay - H / 2) / vz;
      vz = nz; setCenter(wx - (bx - W / 2) / nz, wy - (by - H / 2) / nz);
      preset = ''; announce(); viewTouched(); kick();
    }
    function panBy(dx, dy) {
      var cxn = cenX() - dx / vz, cyn = cenY() - dy / vz;
      setCenter(cxn, cyn); preset = ''; if (track) track = false; announce(); viewTouched(); kick();
    }
    function holeZoom() { return clamp(H * 0.26 / HR, 2, ZMAX); }
    function stationZoom() { return clamp(W * 0.26 / 40, 2, ZMAX); }
    function setPreset(name) {
      if (name === 'wide') { vz = 1; vfx = 0; vfy = 0; track = false; }
      else if (name === 'hole') { vz = holeZoom(); vfx = 0; vfy = 0; track = false; }
      else if (name === 'station') { vz = stationZoom(); setCenter(stPos.x, stPos.y); }
      else return;
      preset = name; announce(); viewTouched(); kick();
    }
    function resetView() { vz = 1; vfx = 0; vfy = 0; track = false; preset = 'wide'; try { root.localStorage.removeItem(VKEY); } catch (e) {} announce(); viewTouched(false); kick(); }
    function setTrack(on) {
      track = !!on; if (track && vz < 1.5) { vz = stationZoom(); preset = 'station'; } else if (track) preset = '';
      if (track) setCenter(stPos.x, stPos.y);
      announce(); viewTouched(); kick();
    }

    // ---------- frame scheduling ----------
    function interval() {
      if (!focused && bgMode === 'pause') return 0;     // window open but not the one in use, and Background scene is Pause (a hidden tab always pauses)
      if (reduce) return 1000;
      if (!focused && bgMode === 'slow') return 250;
      var idle = performance.now() - lastTouch;
      if (idle > 300000) return 250;
      if (idle > 45000) return 83;
      if (!focused) return slow ? 66 : 42;
      // in use: the chosen frame rate (1 = every screen refresh); a device that can't keep up is held to 30
      if (struggling) return 1000 / 30;
      return fps ? 1000 / fps : 1;
    }
    function frame(ts) {
      if (!running) return;
      var t0 = performance.now(); paintMs = 0;
      draw(ts);
      var ms = performance.now() - t0 - paintMs;          // a repaint of the heavy layer (rare) does not count toward "drawing is slow"
      if (paintMs) stats.paints = (stats.paints || 0) + 1;
      stats.frames++; stats.ms += ms; if (ms > stats.maxMs) stats.maxMs = ms;
      avg = avg ? avg * 0.9 + ms * 0.1 : ms;
      if (avg > 7) slow = true;                        // drawing is costly on this device: fewer frames when not in use
      if (avg > 14) struggling = true; else if (avg < 9) struggling = false;
      schedule();
    }
    // In use: follow the screen's refresh (requestAnimationFrame), skipping refreshes above the chosen rate. Idle or background: a slow timer.
    function tick(ts) {
      raf = 0;
      if (!running || document.hidden) return;
      var step = interval();
      if (!step) return;
      if (step > 40) { schedule(); return; }
      if (step > 1 && ts < due - 2) { raf = requestAnimationFrame(tick); return; }
      due = Math.max(due + step, ts);
      frame(ts);
    }
    function schedule() {
      clearTimeout(timer); if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (!running || document.hidden) return;
      stats.interval = interval();
      if (!stats.interval) return;
      if (stats.interval <= 40) raf = requestAnimationFrame(tick);
      else timer = setTimeout(function () { if (!document.hidden) raf = requestAnimationFrame(function (t) { raf = 0; frame(t); }); }, stats.interval);
    }
    function touch() {
      var woke = performance.now() - lastTouch > 45000;
      lastTouch = performance.now();
      if (woke && running) schedule();
    }
    function setFps(v) { fps = v === 'max' ? 0 : (+v || 60); due = 0; schedule(); }

    function start() {
      if (running) return;
      running = true; resize(); schedule();
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden && running) { lastTs = 0; touch(); draw(performance.now()); schedule(); } });
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, touch, { passive: true }); });
    if (mq) {
      var onMq = function () { calm(); draw(performance.now()); schedule(); };
      if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
    }
    if (root.ResizeObserver) new ResizeObserver(function () { if (running) resize(); }).observe(cv); else root.addEventListener('resize', function () { if (running) resize(); });
    cv.addEventListener('click', function (ev) {                                   // tap the window to pet the cats
      if (dragged) { dragged = false; return; }
      var p = rel(ev), x = p.x, y = p.y;
      if (x >= win.x && x <= win.x + win.w && y >= win.y && y <= win.y + win.h && api.onCat) { petAt = performance.now(); api.onCat(); }
    });

    // v0.3.7.1: wheel zoom, drag pan, two-finger pinch (touch-action is pan-y at zoom 1 so the page still scrolls, none once zoomed)
    var ptrs = {}, nPtr = 0, gest = false, dragged = false, downAt = null;
    function rel(ev) { var r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) / kS, y: (ev.clientY - r.top) / kS }; }
    function two() { var k = Object.keys(ptrs), a = ptrs[k[0]], b = ptrs[k[1]]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
    cv.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var p = rel(ev), dy = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaMode === 2 ? ev.deltaY * 100 : ev.deltaY;
      zoomAt(vz * Math.exp(-dy * (ev.ctrlKey ? 0.012 : 0.0016)), p.x, p.y, p.x, p.y);
    }, { passive: false });
    cv.addEventListener('pointerdown', function (ev) {
      var p = rel(ev); ptrs[ev.pointerId] = { x: p.x, y: p.y }; nPtr++; gest = true;
      if (nPtr === 1) { downAt = { x: p.x, y: p.y }; dragged = false; }
      try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    cv.addEventListener('pointermove', function (ev) {
      var q = ptrs[ev.pointerId]; if (!q) return;
      var p = rel(ev);
      if (downAt && Math.hypot(p.x - downAt.x, p.y - downAt.y) > 5) dragged = true;
      if (nPtr === 1) { var dx = p.x - q.x, dy = p.y - q.y; q.x = p.x; q.y = p.y; if (vz > 1.001 && (dx || dy) && dragged) panBy(dx, dy); }
      else if (nPtr === 2) {
        var a = two(); q.x = p.x; q.y = p.y; var b = two(); dragged = true;
        zoomAt(vz * b.d / a.d, a.x, a.y, b.x, b.y);
      }
    });
    function up(ev) {
      if (!ptrs[ev.pointerId]) return;
      delete ptrs[ev.pointerId]; nPtr = Math.max(0, nPtr - 1);
      if (!nPtr) { gest = false; downAt = null; viewTouched(); }
      try { cv.releasePointerCapture(ev.pointerId); } catch (e) {}
    }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    root.addEventListener('blur', function () { focused = false; schedule(); });
    root.addEventListener('focus', function () { focused = true; lastTs = 0; if (running) { draw(performance.now()); schedule(); } });
    touchAction();

    if (wq) {
      var onWq = function () { wide = !!wq.matches; bgKey = ''; draw(performance.now()); };
      if (wq.addEventListener) wq.addEventListener('change', onWq); else if (wq.addListener) wq.addListener(onWq);
    }
    function setLite(v) { lite = !!v; calm(); draw(performance.now()); schedule(); }

    function setTheme(t) { var v = t === 'light'; if (v === light) return; light = v; bgKey = ''; if (W && H) { paintStars(); draw(performance.now()); } }

    function setBg(m) { bgMode = (m === 'slow' || m === 'pause') ? m : 'full'; schedule(); if (running && interval()) kick(); }

    return { start: start, resize: resize, setLite: setLite, setBg: setBg, setFps: setFps, setTheme: setTheme, get theme() { return light ? 'light' : 'dark'; }, get angle() { return ang; }, preset: setPreset, reset: resetView, setTrack: setTrack, view: viewState,
             get bg() { return bgMode; }, get focused() { return focused; }, get station() { return { x: stPos.x, y: stPos.y }; }, get paintedZoom() { return bgZ; }, redraw: function () { draw(performance.now()); },
             get wide() { return wide; }, poseCats: function (p) { catPose = p || null; draw(performance.now()); },
             get fx() { return { weather: wxNow ? wxNow.kind : null, ships: shipsNow.slice(), cats: catNow.slice(), pulses: pulses.length }; }, get stats() { return stats; }, get reduced() { return reduce; }, get interval() { return interval(); } };
  }

  root.EHScene = { create: create };
})(typeof self !== 'undefined' ? self : this);
