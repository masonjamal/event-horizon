/* Event Horizon - scene. Draws the hole, the station and what is happening around them. It reads game state and never changes it
 * (the one exception: tapping the cat window calls api.onCat).
 *
 * Battery: the heavy picture (stars, glow, disk, bent light, cat window backdrop) is painted once into an offscreen canvas and only
 * the moving parts are drawn per frame. Frames come from a timer (not a 60 Hz loop), slow down when you stop touching the screen,
 * stop when the page is hidden, and drop to a lower rate if drawing is slow.
 * prefers-reduced-motion: nothing moves. One calm picture per second (probe positions and counts still update). */
(function (root) {
  'use strict';
  var TAU = Math.PI * 2, HR = 16;           // HR = hole radius in px
  var REACH = { debris: 0.42, ring: 0.68, skirt: 0.9 };    // how far toward the hole each destination goes
  var RING_RGB = { all: '207,233,255', energy: '255,179,71', research: '139,123,255', supplies: '95,211,154' };
  var RING_SHOWN = 36;                                      // only the newest 36 rings get their own line (older ones are just inside)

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
    var W = 0, H = 0, dpr = 1, bg = null, bgKey = '';
    var mq = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var lite = false;                                   // v0.3.1 setting: calm, battery-friendly scene (same as reduced motion)
    var reduce = !!(mq && mq.matches);
    function calm() { reduce = !!(mq && mq.matches) || lite; if (reduce) { sparks.length = 0; trails = {}; pops.length = 0; } }
    var timer = 0, running = false, lastTs = 0, lastTouch = performance.now(), slow = false, avg = 0;
    var ang = 0.9, hot = 0;
    var stats = { frames: 0, ms: 0, maxMs: 0, interval: 0 };
    var trails = {}, dots = {}, sparks = [], pops = [], seen = null, win = { x: 0, y: 0, w: 0, h: 0 };
    var clockRef = { clock: -1, at: 0 };
    var seenRings = -1, seenLv = [], ringPops = [], beadT = 0;
    // v0.3.6 overlays (wide layout only): orbit radius rings with labels (painted once into the static layer), a time-dilation readout
    // by the station and a thin trajectory line for each trip out (per frame, a handful of strokes).
    var wq = root.matchMedia ? root.matchMedia('(min-width: 1000px)') : null, wide = !!(wq && wq.matches);
    var OV_R = [1.7, 3.2, 6.5, 12, 19, 30], DEST_TAG = { debris: 'Debris', ring: 'Photon Ring', skirt: 'The Skirt' };
    var dilTxt = '', dilFor = -1;
    function orbitX(r) { var t = clamp((r - 1.7) / (30 - 1.7), 0, 1); return Math.max(HR * 2, HR * 2 + t * (W * 0.5 - HR * 2 - 40)); }

    function resize() {
      dpr = Math.min(2, root.devicePixelRatio || 1);
      var r = cv.getBoundingClientRect(); W = r.width; H = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bgKey = '';
      draw(performance.now());
    }

    // ---------- the static picture ----------
    function ringPath(c, r0, r1, a0, a1) { c.beginPath(); c.arc(0, 0, r1, a0, a1); c.arc(0, 0, r0, a1, a0, true); c.closePath(); }
    function paintDisk(c, mx, my, a0, a1, rin, alpha) {
      // the disk is a flattened ring; one side is brighter because it is coming toward us (Doppler beaming)
      c.save(); c.translate(mx, my); c.scale(1, 0.28);
      var R = HR * 3.6;
      var dg = c.createRadialGradient(0, 0, rin, 0, 0, R);
      dg.addColorStop(0, 'rgba(255,225,160,0.95)'); dg.addColorStop(0.35, 'rgba(255,140,50,0.7)'); dg.addColorStop(1, 'rgba(180,60,20,0)');
      c.globalAlpha = alpha; c.fillStyle = dg; ringPath(c, rin, R, a0, a1); c.fill();
      var dark = c.createLinearGradient(-R, 0, R, 0);
      dark.addColorStop(0, 'rgba(4,3,10,0)'); dark.addColorStop(0.5, 'rgba(4,3,10,0.12)'); dark.addColorStop(1, 'rgba(4,3,10,0.72)');
      c.globalAlpha = 1; c.fillStyle = dark; ringPath(c, rin, R, a0, a1); c.fill();
      var lite = c.createLinearGradient(-R, 0, R, 0);
      lite.addColorStop(0, 'rgba(255,205,130,0.42)'); lite.addColorStop(0.5, 'rgba(255,205,130,0)');
      c.globalCompositeOperation = 'lighter'; c.fillStyle = lite; ringPath(c, rin, R, a0, a1); c.fill();
      c.restore();
    }
    // ---------- Ring Observatory: painted into the static layer, so a ring costs nothing per frame ----------
    function ringGeom(j) { var rx = 64 + (W * 0.5 - 64 - 9) * (1 - Math.exp(-j / 9)); return { rx: rx, ry: rx * 0.28 }; }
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
        c.strokeStyle = 'rgba(' + RING_RGB[E.ringKind(i)] + ',' + a.toFixed(2) + ')'; c.lineWidth = lv >= mm ? 1.7 : 1.1;
        c.beginPath(); c.ellipse(mx, my, g.rx, g.ry, 0, far ? Math.PI : 0, far ? 2 * Math.PI : Math.PI); c.stroke();
      }
    }
    function paintBg(S) {
      var key = W + 'x' + H + '@' + dpr + '|' + ringKey(S) + '|' + (wide ? 'w' : 'n');
      if (bg && key === bgKey) return;
      bgKey = key;
      bg = document.createElement('canvas'); bg.width = Math.round(W * dpr); bg.height = Math.round(H * dpr);
      var c = bg.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      var mx = W / 2, my = H / 2, i;
      c.fillStyle = '#04030a'; c.fillRect(0, 0, W, H);
      for (i = 0; i < 46; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.12 + (i % 5) * 0.06) + ')'; c.fillRect((i * 83.1) % W, (i * 41.9) % H, i % 7 === 0 ? 1.8 : 1.1, i % 7 === 0 ? 1.8 : 1.1); }
      if (wide) {                                   // orbit radius rings: faint dashed lines, one per marker radius (Rs = horizon radius)
        c.save(); c.setLineDash([2, 5]); c.lineWidth = 1; c.strokeStyle = 'rgba(141,135,168,0.2)';
        for (i = 0; i < OV_R.length; i++) { var ox0 = orbitX(OV_R[i]); c.beginPath(); c.ellipse(mx, my, ox0, ox0 * 0.28, 0, 0, TAU); c.stroke(); }
        c.restore();
      }
      var g = c.createRadialGradient(mx, my, HR * 0.9, mx, my, HR * 4.4);
      g.addColorStop(0, 'rgba(255,170,70,0.5)'); g.addColorStop(0.4, 'rgba(255,120,40,0.16)'); g.addColorStop(1, 'rgba(255,100,30,0)');
      c.fillStyle = g; c.beginPath(); c.arc(mx, my, HR * 4.4, 0, TAU); c.fill();
      paintDisk(c, mx, my, Math.PI, TAU, HR * 1.05, 0.55);                    // far half of the disk (mostly hidden behind the hole)
      paintRings(c, mx, my, S, true);
      c.fillStyle = '#000'; c.beginPath(); c.arc(mx, my, HR, 0, TAU); c.fill();       // the hole
      // light from the far side of the disk, bent up and over the top of the hole (and a faint copy underneath)
      var lg = c.createLinearGradient(mx - HR * 1.5, 0, mx + HR * 1.5, 0);
      lg.addColorStop(0, 'rgba(255,238,200,0.98)'); lg.addColorStop(0.5, 'rgba(255,190,110,0.85)'); lg.addColorStop(1, 'rgba(255,120,50,0.34)');
      c.lineCap = 'round'; c.strokeStyle = lg;
      c.globalAlpha = 0.2; c.lineWidth = 9; c.beginPath(); c.arc(mx, my, HR * 1.34, Math.PI * 1.03, Math.PI * 1.97); c.stroke();
      c.globalAlpha = 0.95; c.lineWidth = 3.2; c.beginPath(); c.arc(mx, my, HR * 1.34, Math.PI * 1.03, Math.PI * 1.97); c.stroke();
      c.globalAlpha = 0.34; c.lineWidth = 1.3; c.beginPath(); c.arc(mx, my, HR * 1.78, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
      c.globalAlpha = 0.42; c.lineWidth = 1.5; c.beginPath(); c.arc(mx, my, HR * 1.34, Math.PI * 0.14, Math.PI * 0.86); c.stroke();
      c.globalAlpha = 1;
      c.strokeStyle = 'rgba(255,205,130,0.9)'; c.lineWidth = 1.4; c.beginPath(); c.arc(mx, my, HR + 1, 0, TAU); c.stroke();     // photon ring
      paintDisk(c, mx, my, 0, Math.PI, HR * 0.98, 1);                            // near half of the disk, crossing in front of the hole
      paintRings(c, mx, my, S, false);
      // window onto the station interior (the cats live here)
      var ww = 58, wh = 36, wx = 8, wy = H - wh - 8;
      win = { x: wx, y: wy, w: ww, h: wh };
      c.save(); rrect(c, wx, wy, ww, wh, 7); c.clip();
      var wg = c.createLinearGradient(0, wy, 0, wy + wh);
      wg.addColorStop(0, '#f7c987'); wg.addColorStop(1, '#c46f36');
      c.fillStyle = wg; c.fillRect(wx, wy, ww, wh);
      var lamp = c.createRadialGradient(wx + ww * 0.78, wy + wh * 0.3, 1, wx + ww * 0.78, wy + wh * 0.3, 30);
      lamp.addColorStop(0, 'rgba(255,245,200,0.8)'); lamp.addColorStop(1, 'rgba(255,245,200,0)');
      c.fillStyle = lamp; c.fillRect(wx, wy, ww, wh);
      c.fillStyle = '#2a2142'; c.fillRect(wx, wy + wh - 6, ww, 6);                 // sill
      c.restore();
      c.strokeStyle = 'rgba(139,123,255,0.75)'; c.lineWidth = 2; rrect(c, wx, wy, ww, wh, 7); c.stroke();
      if (wide) {
        c.font = '9px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textBaseline = 'bottom'; c.textAlign = 'center'; c.fillStyle = 'rgba(160,154,190,0.62)';
        var lastLx = 1e9;                                     // outermost first; skip a label that would sit on top of the one outside it
        for (i = OV_R.length - 1; i >= 0; i--) { var lx = Math.min(mx + orbitX(OV_R[i]), W - 14); if (lastLx - lx < 34) continue; lastLx = lx; c.fillText(OV_R[i] + ' Rs', lx, my - 2); }
        c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      }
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
      c.lineWidth = 1.3; c.lineCap = 'round';
      for (var i = 1; i < t.length; i++) { c.strokeStyle = 'rgba(' + rgb + ',' + (0.55 * i / t.length).toFixed(2) + ')'; c.beginPath(); c.moveTo(t[i - 1].x, t[i - 1].y); c.lineTo(t[i].x, t[i].y); c.stroke(); }
    }
    function drawLine(c, x0, y0, x1, y1, sag, color, dash) {
      c.strokeStyle = color; c.lineWidth = 1; if (dash) c.setLineDash(dash);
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
      c.fillStyle = '#9aa0c8'; c.fillRect(-reach, -0.5, reach * 2, 1);                                   // truss
      for (i = 0; i < nC; i++) {                                                                          // a sail per Collector (up to 8)
        var px = (i % 2 ? 1 : -1) * (5 + (i >> 1) * 3.4);
        c.fillStyle = S.upg.sails ? '#ffd27a' : '#6f8fe0'; c.fillRect(px - 1.2, -4.4, 2.4, 8.8);
        c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(px - 1.2, -4.4, 2.4, 1.1);
        if (blink === (i % 2 === 0)) { c.fillStyle = '#ffb347'; c.fillRect(px - 0.5, 4.6, 1, 1); }       // tip light
      }
      c.fillStyle = behind ? '#8a82c8' : '#dcd6ff'; c.fillRect(-3.4, -2.4, 6.8, 4.8);                    // hub
      c.fillStyle = '#2b2748'; c.fillRect(-1.8, -1.2, 3.6, 2.4);
      for (i = 0; i < nL; i++) {                                                                          // a lit pod per Lab (up to 5)
        var lx = -(nL - 1) * 1.45 + i * 2.9;
        c.fillStyle = '#b9b3ee'; c.fillRect(lx - 1.1, 2.4, 2.2, 2.7);
        if (reduce || Math.sin(ts / 430 + i * 1.9) > -0.25) { c.fillStyle = '#7ff0ff'; c.fillRect(lx - 0.5, 3.2, 1, 1.1); }
      }
      for (i = 0; i < nF; i++) { c.fillStyle = '#5fd39a'; c.beginPath(); c.arc(-2.4 + i * 2.4, -2.4, 1.5, Math.PI, 0); c.fill(); }   // dome per Hydroponics
      if (S.bayBuilt) { c.strokeStyle = '#cfc8ff'; c.lineWidth = 1; c.beginPath(); c.moveTo(3.4, 2.2); c.lineTo(8.8, 5.4); c.stroke(); c.fillStyle = '#fff'; c.fillRect(8.4, 5, 1.3, 1.3); }
      if (E.bayCap(S) > 1) { c.strokeStyle = '#cfc8ff'; c.beginPath(); c.moveTo(-3.4, 2.2); c.lineTo(-8.8, 5.4); c.stroke(); c.fillStyle = '#fff'; c.fillRect(-9.7, 5, 1.3, 1.3); }
      c.fillStyle = S.breach ? (blink || reduce ? '#ff5d6c' : '#6d2430') : '#5fd39a'; c.fillRect(1.6, -1.5, 1.2, 1.2);   // status light
      for (i = pops.length - 1; i >= 0; i--) {                                                            // "just built" flash
        var age = ts - pops[i].t0;
        if (age > 650) { pops.splice(i, 1); continue; }
        c.strokeStyle = 'rgba(255,255,255,' + (0.8 * (1 - age / 650)).toFixed(2) + ')'; c.lineWidth = 1;
        c.beginPath(); c.arc(0, 0, 5 + age / 650 * 14, 0, TAU); c.stroke();
      }
      c.restore();
    }

    function drawCats(c, ts, S) {
      var t = reduce ? 0 : ts, x = win.x, y = win.y + win.h;
      c.save(); rrect(c, win.x, win.y, win.w, win.h, 7); c.clip();
      c.fillStyle = '#140d16'; c.strokeStyle = '#140d16'; c.lineCap = 'round';
      // Nami: sitting up, tail swishing
      var sw = Math.sin(t / 700) * 3.2;
      c.beginPath(); c.ellipse(x + 19, y - 12, 5.2, 7, 0, 0, TAU); c.fill();
      c.beginPath(); c.arc(x + 19, y - 21, 3.8, 0, TAU); c.fill();
      c.beginPath(); c.moveTo(x + 15.6, y - 22.4); c.lineTo(x + 16.4, y - 27.2); c.lineTo(x + 19, y - 24); c.fill();
      c.beginPath(); c.moveTo(x + 22.4, y - 22.4); c.lineTo(x + 21.6, y - 27.2); c.lineTo(x + 19, y - 24); c.fill();
      c.lineWidth = 2.2; c.beginPath(); c.moveTo(x + 23.5, y - 8); c.quadraticCurveTo(x + 31 + sw, y - 8, x + 30 + sw, y - 16 + Math.cos(t / 900) * 1.5); c.stroke();
      var open = !((t / 1000) % 5.3 < 0.14);
      if (open) { c.fillStyle = '#ffe27a'; c.fillRect(x + 17.3, y - 21.8, 1.3, 1.1); c.fillRect(x + 19.6, y - 21.8, 1.3, 1.1); }
      // Jinx: a loaf, asleep, breathing
      var br = Math.sin(t / 1300) * 0.45;
      c.fillStyle = '#140d16'; c.beginPath(); c.ellipse(x + 43, y - 8.6, 8.6, 4.6 + br, 0, 0, TAU); c.fill();
      c.beginPath(); c.arc(x + 35.2, y - 9.6, 3.3, 0, TAU); c.fill();
      c.beginPath(); c.moveTo(x + 32.6, y - 11.4); c.lineTo(x + 33, y - 15.2); c.lineTo(x + 35.3, y - 12.4); c.fill();
      c.beginPath(); c.moveTo(x + 38.1, y - 11.4); c.lineTo(x + 37.6, y - 15.2); c.lineTo(x + 35.3, y - 12.4); c.fill();
      c.lineWidth = 1.9; c.beginPath(); c.moveTo(x + 51, y - 6); c.quadraticCurveTo(x + 56, y - 4.5, x + 54, y - 8.6 + Math.sin(t / 1100) * 0.8); c.stroke();
      if (S.breach) { c.fillStyle = 'rgba(255,60,80,' + (reduce ? 0.18 : 0.1 + 0.08 * Math.sin(ts / 220)).toFixed(2) + ')'; c.fillRect(win.x, win.y, win.w, win.h); }
      c.restore();
    }

    function draw(ts) {
      var S = api.state();
      if (!S || !W || !H) return;
      var dt = lastTs ? Math.min(0.25, (ts - lastTs) / 1000) : 0.04; lastTs = ts;
      var c = cx, mx = W / 2, my = H / 2, i, n;
      paintBg(S);
      c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      c.drawImage(bg, 0, 0, W, H);
      var dil = Math.min(3, E.dilation(E.radius(S)));
      if (!reduce) { ang += dt * 0.5 * dil; hot += dt * 0.8 * dil; }
      var clock = smoothClock(S, ts);

      // hot spots on the disk: bright where the disk comes toward us, dim where it recedes
      for (i = 0; i < CLUMPS.length; i++) {
        var k = CLUMPS[i], th = k.ph + hot * k.w, sn = Math.sin(th), co = Math.cos(th), x = mx + co * k.rho, y = my + sn * k.rho * 0.28;
        if (sn < 0 && (x - mx) * (x - mx) + (y - my) * (y - my) < HR * HR * 0.96) continue;
        var b = 0.35 + 0.65 * (0.5 - 0.5 * co);
        c.fillStyle = 'rgba(255,' + (190 + 50 * b | 0) + ',' + (110 + 90 * b | 0) + ',' + ((sn < 0 ? 0.45 : 0.9) * b).toFixed(2) + ')';
        c.beginPath(); c.arc(x, y, k.sz, 0, TAU); c.fill();
      }

      // Ring Observatory: one bead per ring riding its line, a flash for a new ring or a tune-up (no flashes with reduced motion)
      var nR = S.obs.rings, startR = Math.max(0, nR - RING_SHOWN), j, gR;
      if (!reduce) beadT += dt;
      for (j = startR; j < nR; j++) {
        gR = ringGeom(j - startR);
        var th = (j * 2.1 + beadT * 0.42 * Math.pow(64 / gR.rx, 1.5)) % TAU, bx = mx + Math.cos(th) * gR.rx, by = my + Math.sin(th) * gR.ry;
        if (Math.sin(th) < 0 && Math.hypot(bx - mx, by - my) < HR * 1.9) continue;     // behind the hole
        c.fillStyle = 'rgba(' + RING_RGB[E.ringKind(j)] + ',0.9)'; c.beginPath(); c.arc(bx, by, 1.5, 0, TAU); c.fill();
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
        c.strokeStyle = 'rgba(' + RING_RGB[E.ringKind(rp.i)] + ',' + (0.9 * (1 - age / life)).toFixed(2) + ')'; c.lineWidth = rp.big ? 3 : 2;
        c.beginPath(); c.ellipse(mx, my, gR.rx, gR.ry, 0, 0, TAU); c.stroke();
      }

      // station on its orbit
      var rr = E.radius(S), t = (rr - 1.7) / (30 - 1.7);
      var ox = Math.max(HR * 2, HR * 2 + t * (W * 0.5 - HR * 2 - 40)), oy = ox * 0.28;
      var sx = mx + Math.cos(ang) * ox, sy = my + Math.sin(ang) * oy, behind = Math.sin(ang) < 0;
      c.strokeStyle = 'rgba(139,123,255,0.22)'; c.lineWidth = 1; c.beginPath(); c.ellipse(mx, my, ox, oy, 0, 0, TAU); c.stroke();

      // stranded crew: dots near the horizon that get redder and slower the longer they are stuck
      var live = {}, dotAt = {};
      S.strand.forEach(function (st, idx) {
        var kk = clamp((clock - st.since) / E.DRIFT_AFTER, 0, 1), d = dots[st.id] || (dots[st.id] = { a: st.id * 1.9 });
        if (!reduce) d.a += dt * 1.8 * (1 - 0.9 * kk);
        var R = HR * 1.95 + idx * 7, dx = mx + Math.cos(d.a) * R, dy = my + Math.sin(d.a) * R * 0.5;
        dotAt[st.id] = { x: dx, y: dy }; live['d' + st.id] = 1;
        var pa = reduce ? 0.8 : 0.5 + 0.5 * Math.sin(ts / (260 + 900 * kk)), rgb = (255 - 35 * kk | 0) + ',' + (236 - 212 * kk | 0) + ',' + (200 - 160 * kk | 0);
        c.fillStyle = 'rgba(' + rgb + ',' + (0.14 + 0.2 * pa).toFixed(2) + ')'; c.beginPath(); c.arc(dx, dy, 5.5, 0, TAU); c.fill();
        c.fillStyle = 'rgb(' + rgb + ')'; c.beginPath(); c.arc(dx, dy, 2.5, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = 0.8; c.beginPath(); c.arc(dx, dy, 2.9, 0, TAU); c.stroke();
      });

      // v0.3.6 (wide only): a thin line from the station to the farthest point of each trip out, with a tiny end mark and the destination's name
      if (wide && S.expeds.length) {
        c.save(); c.lineWidth = 1; c.font = '9px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textBaseline = 'middle';
        S.expeds.forEach(function (e) {
          var rch = REACH[e.dest] || 0.6, ex = sx + (mx - sx) * rch, ey = sy + (my - sy) * rch;
          c.strokeStyle = 'rgba(255,209,102,0.3)'; c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.stroke();
          c.fillStyle = 'rgba(255,209,102,0.55)'; c.fillRect(ex - 1.5, ey - 1.5, 3, 3);
          if (Math.hypot(ex - sx, ey - sy) > 56) { c.fillStyle = 'rgba(255,224,160,0.6)'; c.textAlign = ex > mx ? 'left' : 'right'; c.fillText(DEST_TAG[e.dest] || '', ex + (ex > mx ? 6 : -6), ey + (ey > my ? 8 : -8)); }
        });
        c.restore();
      }
      // expeditions: probe, fading trail, and the tether line back to the station
      S.expeds.forEach(function (e) {
        var p = clamp((clock - e.start) / (e.end - e.start), 0, 1), key = 'e' + e.id; live[key] = 1;
        var pp = probePos(p, sx, sy, mx, my, REACH[e.dest] || 0.6, (e.id % 2 ? 1 : -1) * 7);
        if (!reduce) pushTrail(key, pp.x, pp.y, 18);
        drawTrail(c, key, '255,209,102');
        if (e.tether) drawLine(c, sx, sy, pp.x, pp.y, 4 + 5 * (1 - pp.q), 'rgba(120,220,255,0.8)', [3, 2]);
        drawProbe(c, pp.x, pp.y, '#ffd166', 'rgba(255,209,102,0.25)');
        if (e.shield) { c.strokeStyle = 'rgba(186,104,200,0.85)'; c.lineWidth = 1; c.beginPath(); c.arc(pp.x, pp.y, 3.9, 0, TAU); c.stroke(); }
      });
      // rescues: a rescuer heads for the stranded dot
      S.strand.forEach(function (st) {
        if (!st.rescue) return;
        var r = st.rescue, tg = dotAt[st.id]; if (!tg) return;
        var p = clamp((clock - r.start) / (r.end - r.start), 0, 1), key = 'r' + st.id; live[key] = 1;
        var pp = probePos(p, sx, sy, tg.x, tg.y, 1, 5);
        if (!reduce) pushTrail(key, pp.x, pp.y, r.method === 'dive' ? 26 : 16);
        drawTrail(c, key, r.method === 'dive' ? '255,255,255' : '150,240,255');
        if (r.method === 'tether') drawLine(c, sx, sy, pp.x, pp.y, 5, 'rgba(150,240,255,0.9)', null);
        else if (r.method === 'probe') drawLine(c, sx, sy, pp.x, pp.y, 5, 'rgba(150,240,255,0.35)', [1, 3]);
        drawProbe(c, pp.x, pp.y, r.method === 'dive' ? '#ffffff' : '#bff4ff', 'rgba(150,240,255,0.3)');
      });
      for (var key in trails) if (!live[key]) delete trails[key];
      for (var dk in dots) if (!live['d' + dk]) delete dots[dk];

      // "just built" flashes (not on first frame, not with reduced motion)
      var cnt = [S.bld.collector, S.bld.lab, S.bld.farm, S.bayBuilt ? 1 : 0, E.bayCap(S)];
      if (seen && !reduce) for (n = 0; n < cnt.length; n++) if (cnt[n] > seen[n]) pops.push({ t0: ts });
      seen = cnt;

      drawStation(c, ts, sx, sy, behind, S);
      if (wide) {                                                   // time-dilation readout next to the station (text rebuilt only when the orbit changes)
        if (dilFor !== rr) { dilFor = rr; var dd = E.dilation(rr); dilTxt = 'dilation \u00d7' + dd.toFixed(dd < 10 ? 2 : 1); }
        c.font = '10px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textBaseline = 'middle';
        var tx = clamp(sx, 48, W - 48), ty = sy + (sy > my ? 14 : -14);     // centered on the station, on the side away from the hole (trips head toward it)
        c.textAlign = 'center'; c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = 'rgba(4,3,10,0.85)'; c.strokeText(dilTxt, tx, ty);
        c.fillStyle = 'rgba(127,240,255,0.85)'; c.fillText(dilTxt, tx, ty);
        c.textAlign = 'left'; c.textBaseline = 'alphabetic';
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
        c.fillStyle = f > 0.5 ? 'rgba(255,240,190,' + f.toFixed(2) + ')' : 'rgba(255,110,60,' + (f * 1.6).toFixed(2) + ')';
        c.fillRect(sp.x, sp.y, 1.5, 1.5);
      }
      drawCats(c, ts, S);
    }

    // ---------- frame scheduling ----------
    function interval() {
      if (reduce) return 1000;
      var idle = performance.now() - lastTouch;
      return idle > 300000 ? 250 : idle > 45000 ? 83 : slow ? 66 : 42;
    }
    function frame(ts) {
      if (!running) return;
      var t0 = performance.now();
      draw(ts);
      var ms = performance.now() - t0;
      stats.frames++; stats.ms += ms; if (ms > stats.maxMs) stats.maxMs = ms;
      avg = avg ? avg * 0.9 + ms * 0.1 : ms;
      if (avg > 7) slow = true;                        // drawing is costly on this device: fewer frames
      schedule();
    }
    function schedule() {
      clearTimeout(timer);
      if (!running || document.hidden) return;
      stats.interval = interval();
      timer = setTimeout(function () { if (!document.hidden) requestAnimationFrame(frame); }, stats.interval);
    }
    function touch() { lastTouch = performance.now(); }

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
      var r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      if (x >= win.x && x <= win.x + win.w && y >= win.y && y <= win.y + win.h && api.onCat) api.onCat();
    });

    if (wq) {
      var onWq = function () { wide = !!wq.matches; bgKey = ''; draw(performance.now()); };
      if (wq.addEventListener) wq.addEventListener('change', onWq); else if (wq.addListener) wq.addListener(onWq);
    }
    function setLite(v) { lite = !!v; calm(); draw(performance.now()); schedule(); }

    return { start: start, resize: resize, setLite: setLite, redraw: function () { draw(performance.now()); },
             get wide() { return wide; }, get stats() { return stats; }, get reduced() { return reduce; }, get interval() { return interval(); } };
  }

  root.EHScene = { create: create };
})(typeof self !== 'undefined' ? self : this);
