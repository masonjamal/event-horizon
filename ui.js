/* Event Horizon - UI. Renders panels, wires taps, saves progress. */
(function () {
  'use strict';
  var E = window.EH;
  var KEY = 'eh_save_v1', BAK = 'eh_save_v1_bak', BAD = 'eh_save_v1_corrupt';

  var S, tab = 'home', backTab = 'home', planOpen = false, logAll = false, xpOpen = '', railHold = null, upAt = 0, upAmber = false, upT = 0, awayReport = null, lastSig = '', lastSave = 0, lastBak = 0, exportText = '', resetArm = 0;
  var sy = null, syShow = false, syLastHide = 0, SYNC_DEFAULT_URL = 'https://event-horizon-sync.jamalmillsap99.workers.dev', hold = null, appliedLite = false, evOpen = false, evArm = 0, lastPend = '', scene = null, lastDiary = null, showAllRings = false, nextCache = null;
  // v0.3.6.1: Screen size slider (PC layout). Stored on this device only (not in the save, so phone and PC can differ). Capped so three columns always fit.
  var UIKEY = 'eh_ui_scale_v1', uiDrag = false;
  // Frame rate of the scene while in use. Per device, like Screen size. The browser never draws faster than the screen refreshes.
  var THKEY = 'eh_theme_v1';
  function themePref() { var v = 'dark'; try { v = localStorage.getItem(THKEY) || 'dark'; } catch (e) {} return v === 'light' ? 'light' : 'dark'; }
  function applyTheme() {
    var t = themePref(); document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t === 'light' ? '#f6f3fb' : '#07060d');
    if (scene) scene.setTheme(t);
  }
  var FPSKEY = 'eh_fps_v1', FPS = [['60', '60'], ['120', '120'], ['165', '165'], ['max', 'Max']];
  function fpsPref() { var v = '60'; try { v = localStorage.getItem(FPSKEY) || '60'; } catch (e) {} return v === '120' || v === '165' || v === 'max' ? v : '60'; }
  var FSKEY = 'eh_fullscreen_v1';      // v0.4.2.2
  var BGKEY = 'eh_scene_bg_v1';      // v0.3.7.1: Background scene (Full / Slow / Pause), this device only, never in the save
  function bgPref() { var m = 'full'; try { m = localStorage.getItem(BGKEY) || 'full'; } catch (e) {} return m === 'slow' || m === 'pause' ? m : 'full'; }
  function uiPref() { var u = 1; try { u = +localStorage.getItem(UIKEY) || 1; } catch (e) {} return Math.max(0.7, Math.min(1.4, u)); }
  // v0.3.13 The Bridge: a window stretched across three side-by-side monitors gets one column per monitor. Per device, on by default.
  // Three 16:9 screens are about 5.3 wide per 1 tall; two (3.6) and 32:9 superwides stay on the normal layout.
  // The Bridge: the window stretched over 2 or 3 side-by-side screens. Stored per device: nothing = auto, '0' off, '2', '3'.
  var BRKEY = 'eh_bridge_v1', SIDEKEY = 'eh_bridge_side_v1', brLast = 0;
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function bridgePref() { var v = store(BRKEY); return v === '0' || v === '2' || v === '3' ? v : 'auto'; }
  function holeLeft() { return store(SIDEKEY) === 'l'; }
  function bridgeAuto() { var w = window.innerWidth, a = w / (window.innerHeight || 1); return w >= 3600 && a >= 4.3 ? 3 : w >= 2500 && a >= 2.7 ? 2 : 0; }
  function bridgeN() { var v = bridgePref(), w = window.innerWidth; return v === '0' ? 0 : v === '2' ? (w >= 2000 ? 2 : 0) : v === '3' ? (w >= 3000 ? 3 : 0) : bridgeAuto(); }
  function isBridge() { return bridgeN() > 0; }
  function screenW() { return window.innerWidth / (bridgeN() || 1); }      // one monitor's width
  function uiBase() { var w = screenW(); return w >= 2200 ? 0.78 : w >= 1700 ? 0.9 : 1; }
  function uiEff() { return Math.min(uiPref(), screenW() / ((isBridge() ? 700 : 1040) * uiBase())); }
  function applyUi() { document.documentElement.style.setProperty('--ui', uiEff().toFixed(3)); document.documentElement.style.setProperty('--bz', uiBase()); var l = $('uival'); if (l) l.textContent = Math.round(uiPref() * 100) + '%' + (uiEff() < uiPref() - 0.005 ? ' (window too narrow for more)' : ''); }
  var sel = { oc: 'energy', orbit: null, len: 0, dest: 'debris', lead: null, diver: null, tether: false, shield: false, rations: false, probes: false, charts: false, raw: false, resc: {} };
  var wasAuto, wasRelay = false, stView = 'mods', wsArm = 0;      // v0.3.8: phone Station tab view; part buttons wake a moment after they appear
  var $ = function (id) { return document.getElementById(id); };

  // ---------- util ----------
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) {
    if (!isFinite(n)) return '0';
    var a = Math.abs(n);
    if (a >= 1e18 || (a >= 1000 && S && S.set && S.set.fmt === 'sci')) return n.toExponential(2).replace('e+', 'e');
    if (a < 1000) return a < 10 ? (Math.round(n * 10) / 10).toString() : Math.floor(n).toString();
    var u = ['K', 'M', 'B', 'T', 'Qa', 'Qi'], i = -1;
    while (Math.abs(n) >= 1000 && i < u.length - 1) { n /= 1000; i++; }
    return n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) + u[i];
  }
  function nice(t) { return String(t).replace(/\d{5,}/g, function (n) { return fmt(+n); }); }      // long raw numbers in messages and log entries
  function fmtRate(n) { return n < 10 ? n.toFixed(2) : fmt(n); }
  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return sec + 's';
    var m = Math.floor(sec / 60), s = sec % 60;
    if (m < 60) return m + 'm ' + (s < 10 ? '0' : '') + s + 's';
    var h = Math.floor(m / 60);
    if (h >= 48) return Math.floor(h / 24) + 'd ' + (h % 24) + 'h';
    return h + 'h ' + (m % 60) + 'm';
  }
  function pct(x) { return Math.round(x * 100) + '%'; }
  // v0.3.8.4: resource icons. Text carries a marker (tok) and mk() turns it into the icon, so live text and static cards share one path.
  // The icon replaces the word; the word stays as its accessible label and hover tip.
  var ICONS = {
    energy: '<path d="M8 .5 9.9 6.1 15.5 8 9.9 9.9 8 15.5 6.1 9.9.5 8 6.1 6.1z" fill="currentColor"/>',
    research: '<g fill="none" stroke="currentColor" stroke-width="1.3"><ellipse cx="8" cy="8" rx="7" ry="2.9" transform="rotate(45 8 8)"/><ellipse cx="8" cy="8" rx="7" ry="2.9" transform="rotate(-45 8 8)"/></g><circle cx="8" cy="8" r="1.8" fill="currentColor"/>',
    supplies: '<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M2 6h12M2 10h12M4.5 10l7-4"/></g>',
    exotic: '<path d="M8.2 8.1c-.1-1 1.7-.9 1.6.5-.2 1.9-3.6 1.7-3.5-.9C6.5 4.500 11.800 4.400 11.900 8.500c.1 4.600-7.700 5.700-8.900.4C1.900 3.800 7.400.2 12.100 2.600" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
    scrap: '<path d="M2.500 2 11 3.200 14.500 7.500 9.500 8.200 12 14 3 12.500 5 7z" fill="currentColor"/><circle cx="6.500" cy="4.800" r="1.200" fill="#12101c"/>',
    lens: '<path d="M8 1C13.500 4.500 13.500 11.500 8 15 2.500 11.500 2.500 4.500 8 1z" fill="currentColor" fill-opacity=".3" stroke="currentColor" stroke-width="1.4"/><path d="M6.300 5.200c-.8 1.700-.8 3.900 0 5.600" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>'
  };
  var ICON_NAME = { energy: 'energy', research: 'research', supplies: 'supplies', exotic: 'Strangelets', scrap: 'scrap', lens: 'lens glass' };
  var KIT_SHORT = { rations: 'Rations', probes: 'Probes', charts: 'Charts' };
  var KIT_ICONS = {      // ration tin, probe with antennae, folded chart
    rations: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 7h14v13H5zM4 4h16v3H4zM5 11h14M5 16h14"/></g>',
    probes: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="13" r="5"/><path d="M8.5 9.5 4 4M15.5 9.5 20 4M12 18v4M7 13H2M17 13h5"/></g>',
    charts: '<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/></g><circle cx="12" cy="11" r="1.6" fill="currentColor"/>'
  };
  function ic(k) { return '<span class="ri ri-' + k + '" role="img" aria-label="' + ICON_NAME[k] + '" title="' + ICON_NAME[k] + '"><svg viewBox="0 0 16 16" aria-hidden="true">' + ICONS[k] + '</svg></span>'; }
  function tok(k) { return '\u0002' + k + '\u0002'; }
  function amt(n, k) { return n + '\u00a0' + tok(k); }
  function mk(t) { return esc(t).replace(/\u0002(\w+)\u0002/g, function (m, k) { return ic(k); }); }
  function costStr(c) {
    var out = [];
    for (var k in c) out.push(amt(fmt(Math.ceil(c[k])), k));
    return out.join(' + ');
  }
  function costH(c) { return mk(costStr(c)); }
  function toast(msg) {
    if (!msg) return;
    var t = $('toast'); t.textContent = nice(msg); t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function syLock(p, what) { toast('Syncing\u2026'); p.then(function (r) { syncMsg(r, what); }, function () { toast('Sync hit an error.'); }); }
  function diveDone(r) {      // the page shows its own messages; a finished dive leaves the summary up
    if (!r.ok) return;
    if (dvOpen && !S.dive.cur) dvEnd = r.msg;
    if (dvOpen) r.msg = '';
  }
  function buzz() {      // a very short haptic tick on a buy (Android; iPhone ignores it). Off switch in More.
    if (S && S.set && S.set.haptics && navigator.vibrate) { try { navigator.vibrate(6); } catch (e) {} }
  }

  // ---------- cloud sync (v0.3.3) ----------
  function adoptCloud(ns, info) {       // another save won: switch to it quietly (the one we left is kept: More > Cloud sync > Swap)
    stopHold(); dvEnd = '';
    S = ns; setRun(); lastSave = 0; nextCache = null; lastSig = ''; tuneCache.t = 0; rdCache.t = 0;
    lastDiary = S.diary[S.diary.length - 1];
    save(true); syncLite();
    toast(info.kind === 'swap' ? 'Swapped to the other save.' : 'Loaded your newer save from the cloud.');
    render();
  }
  function syncMsg(r, what) {
    if (!r) return;
    var m = { pushed: what === 'setup' ? 'Cloud sync is on.' : 'Synced.', adopted: null, kept: 'Synced. Kept this device (more progress).', offline: 'Offline. Try again later.',
      badurl: 'That address does not look right.', badlink: 'That link code did not work.', refused: 'Update this device first: the cloud save is newer.', error: 'Sync hit an error. It will retry.', busy: 'Already syncing.' }[r.kind];
    if (m) toast(m);
    lastSig = ''; refresh(); if (tab === 'more' || isWide()) render();
  }
  function syncAgo(t) { var s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; }
  function syncStatus() {
    var c = sy && sy.cfg(), st = sy && sy.status();
    if (!c) return '';
    if (st.state === 'syncing') return 'Syncing\u2026';
    if (st.state === 'offline' || st.state === 'error' || st.state === 'refused') return st.msg + (c.at ? ' Last synced ' + syncAgo(c.at) + '.' : '');
    return c.at ? 'Linked. Last synced ' + syncAgo(c.at) + '.' : 'Linked. Waiting for the first sync.';
  }
  function syncCard() {
    if (!sy) return '<h2>Cloud sync</h2><div class="card muted small">Cloud sync needs a secure (https) page. Open the installed app or the web address.</div>';
    var c = sy.cfg(), h = '<h2>Cloud sync</h2><div class="card">';
    if (!c) {
      h += '<div class="small">Keep one save on your phone and your PC. Free, with your own Cloudflare Worker (see the repo\u2019s cloud folder). You can still use Export/Import below.</div>' +
        '<input id="syurl" class="field" type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="https://event-horizon-sync.yourname.workers.dev" value="' + esc(SYNC_DEFAULT_URL) + '">' +
        '<button class="btn" data-act="sycreate">Create sync on this device</button>' +
        '<div class="small muted" style="margin-top:12px">Already set up on another device?</div>' +
        '<textarea id="sylink" placeholder="Paste the link code from your other device"></textarea><button class="btn alt" data-act="sylink">Link this device</button>';
    } else {
      h += '<div class="small" data-bind="syncst"></div>' +
        '<button class="btn" data-act="sysync">Sync now</button>' +
        '<button class="btn alt" data-act="sycode">' + (syShow ? 'Hide link code' : 'Show link code (for your other device)') + '</button>';
      if (syShow) h += '<textarea id="sycodeout" readonly>' + esc(sy.linkString()) + '</textarea><div class="small muted">Anyone with this code can read and change your cloud save. Keep it private.</div><button class="btn alt" data-act="sycopy">Copy link code</button>';
      var o = sy.other();
      if (o) h += '<div class="small" style="margin-top:12px">The other save (from ' + esc(o.from) + ', ' + syncAgo(o.at) + ', progress ' + fmt(o.score) + ') is kept.</div><button class="btn alt" data-act="syswap">Swap to the other save</button>';
      h += '<button class="btn alt" data-act="syunlink">Unlink this device</button>';
    }
    return h + '</div>';
  }

  // ---------- save / load ----------
  function loadSave() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return null;
      var s = E.deserialize(raw);
      if (s) return s;
      try { localStorage.setItem(BAD, raw); } catch (e2) {}
    } catch (e) {}
    return null;
  }
  // v0.4.0: another tab or window that fell in since must not be written over by this older run.
  var RUNKEY = 'eh_run_v1', PREFALL = 'eh_prefall_v1';
  function setRun() { store(RUNKEY, String(S.meta.runs)); }
  function save(force) {
    var now = Date.now();
    if (!force && now - lastSave < 4000) return;
    lastSave = now; S.wall = S.wall || now;
    if (+store(RUNKEY) > S.meta.runs) { var newer = loadSave(); if (newer && newer.meta.runs > S.meta.runs) { stopHold(); S = newer; lastSig = ''; nextCache = null; lastDiary = S.diary[S.diary.length - 1]; return; } }
    try {
      var cur = localStorage.getItem(KEY);
      if (cur && now - lastBak > 10 * 60 * 1000) { localStorage.setItem(BAK, cur); lastBak = now; }
      localStorage.setItem(KEY, E.serialize(S)); setRun();
    } catch (e) {}
  }

  // ---------- bindings (live text/bars/enabled state, no re-render) ----------
  function can(key) {
    var p = key.split(':');
    switch (p[0]) {
      case 'b':
        if (S.set.qty === 'max') return E.maxBuyable(S, p[1]) >= 1;
        if (S.set.qty === '10') return S.res.energy >= E.buildingCostN(S, p[1], 10);
        return S.res.energy >= E.buildingCost(S, p[1]);
      case 'tuneall': return tuneCount() > 0;
      case 'ws': return E.wsCanBuy(S, p[1]).ok;
      case 'wp': return Date.now() >= wsArm;
      case 'oc': return E.ocCanStart(S, p[1]).ok;
      case 'lever': return !!S.oc.sys || E.ocCanStart(S, sel.oc).ok;
      case 'oset': var t = orbitAim(); return t !== S.orbit && (t < S.orbit || E.canPay(S, E.orbitPath(S, t)));
      case 'u': return E.canPay(S, E.UPGRADES[p[1]].cost);
      case 'gb': return E.buildCan(S, p[1]).ok;
      case 'vent': return (!!S.oc.sys || S.oc.heat > 0) && !(S.oc.vent && !S.oc.sys);
      case 'ping': return S.clock >= S.con.ping;
      case 'diallock': return E.dialLocked(S, dialV);
      case 'fire': return coverAt > Date.now();      // always pressable with the cover up, so a skipped rail can say why
      case 'orbit': var c = E.orbitCost(S); return !!c && E.canPay(S, c);
      case 'bay': return E.canPay(S, { energy: 100, supplies: 10 });
      case 'dvc': return E.diveChoices(S).some(function (c) { return c.id === p[1] && c.can; });
      case 'dive': return !!sel.diver && E.diveCan(S, sel.diver).ok;
      case 'launch': return !!sel.lead && E.crewHome(S, sel.lead) && E.destUnlocked(S, sel.dest) && S.expeds.length < E.bayCap(S) &&
        E.canPay(S, E.tripCost(S, sel.dest, sel.lead, gearSel(), selLen()));
      case 'resc': var r = sel.resc[p[1]]; return !!r && E.crewHome(S, r) && E.canPay(S, E.rescueCost(S, p[2]));
      case 'hullkit': return E.hullKitCan(S).ok;
      case 'dec': return S.res.research >= E.decodeCost(S);
      case 'xp': return E.xpCanStart(S, p[1]).ok;
      case 'siglisten': return !S.sig.cur && S.clock >= S.sig.listen;
      case 'ring': return E.canPay(S, E.ringCost(S.obs.rings, S));
      case 'micro': var mc = +p[1]; return mc < S.obs.rings && (S.obs.lv[mc] || 0) < E.microMax(S) && E.canPay(S, E.microCost(S, mc));
      case 'op': return E.opCanStart(S, p[1]).ok;
      case 'next': var nx = nextUp(); return !!nx && E.canPay(S, nx.cost);
      case 'ev':      // choice buttons wake up a moment after the event opens, so a fast tap can not land on one
        if (Date.now() < evArm) return false;
        var cs = E.eventChoices(S);
        for (var q = 0; q < cs.length; q++) if (cs[q].id === p[1]) return cs[q].can;
        return false;
    }
    return true;
  }
  function selLen() { return E.riskUnknown(S, sel.dest) ? 0 : Math.min(sel.len, E.destLevel(S, sel.dest)); }
  function gearSel() { var g = {}; E.GEAR_IDS.forEach(function (id) { g[id] = sel[id]; }); g.raw = sel.raw; return E.allowGear(S, g); }
  function clearGear() { E.GEAR_IDS.forEach(function (id) { sel[id] = false; }); sel.raw = false; }
  function rng2(a) { return a[0] === a[1] ? String(a[0]) : a[0] + '\u2013' + a[1]; }
  function lootText(l) {
    var o = [amt(rng2(l.sup), 'supplies')];
    if (l.scrap) o.push(amt(rng2(l.scrap), 'scrap'));
    if (l.lens) o.push(amt(rng2(l.lens), 'lens'));
    if (l.exo) o.push(amt(rng2([l.exo.min, l.exo.max]), 'exotic') + (l.exo.chance < 1 ? ' (' + Math.round(l.exo.chance * 100) + '% chance)' : ''));
    if (l.res) o.push(amt(rng2(l.res), 'research'));
    if (l.take) o.push('+' + l.take + ' ' + E.SPARE[l.spare].name);
    return o.join(' \u00b7 ');
  }
  function riskText(r) { return pct(r) + ' risk'; }
  function planText(p) {
    var g = E.GEAR_IDS.filter(function (id) { return p.gear[id]; }).map(function (id) { return E.GEAR[id].name; });
    return E.CREW[p.lead].name + ' \u2192 ' + E.DESTS[p.dest].name + (g.length ? ' with ' + g.join(', ') : '') + (p.gear.raw ? ', raw' : '') + (p.len ? ', ' + fmtTime(E.tripDur(S, p.dest, p.len)) + ' run' : '');
  }
  // v0.3.9.3e: one line per free rail under the launch switch, then what the last flip did
  function switchText() {
    if (!S.bayBuilt) return 'Build the Launch Bay first.';
    if (!E.hasPlan(S)) return 'Launch a trip from Trips once first.';
    var rows = E.railRows(S);
    if (!rows.length) return 'Every rail is busy.';
    return rows.map(function (w) {
      var p = w.plan;
      return 'Rail ' + (w.rail + 1) + ': ' + (p ? planText(p) : '') + (w.ok ? ' \u00b7 ' + (E.riskUnknown(S, p.dest) ? 'risk ??' : riskText(E.tripRisk(S, p.dest, p.lead, p.gear, p.len))) : (p ? ' \u00b7 skip: ' : '') + w.why);
    }).join('\n');
  }
  function stopText(why) {
    if (why === 'hull') return 'the hull is low.';
    if (why.indexOf('res:') === 0) { var k = why.slice(4); return 'it would dip under your reserve of ' + amt(fmt(E.autoReserve(S)[k]), k) + '.'; }
    return why;
  }
  var WAIT = { stranded: 'Paused until everyone is home.', out: 'Waiting for the crew to get back.', rail: 'Waiting for a free rail.', locked: 'Waiting.', first: 'Send the first Skirt trip yourself.', noplan: '' };
  var SHORT = { out: 'Out now.', rail: 'Waiting for a free rail.', tired: 'Resting, then off again.', first: 'Send the first Skirt trip yourself.' };
  function autoText() {
    var a = S.auto;
    if (!E.hasPlan(S)) return 'Launch a trip once, then it can repeat.';
    var tail = a.last ? ' Last repeat, ' + a.last : '';
    var idle = a.why ? 'Stopped: ' + stopText(a.why) : 'Base pay, only while the game is open.';
    if (E.bayCap(S) < 2) {
      var p = a.plans[0], t = planText(p) + '. ';
      if (a.on) { var c = E.autoCheck(S, 0); t += c.wait === 'tired' ? 'Letting ' + E.CREW[p.lead].name + ' rest, then off again.' : c.wait ? WAIT[c.wait] : 'Launching.'; }
      else t += idle;
      return t + tail;
    }
    var lines = [], paused = a.on && S.strand.length > 0;
    for (var i = 0; i < E.bayCap(S); i++) {
      var q = a.plans[i], line = 'Rail ' + (i + 1) + ': ';
      if (!q) line += 'send a trip to save one.';
      else {
        line += planText(q) + '.';
        if (a.on && !paused) { var k = E.autoCheck(S, i); line += ' ' + (k.wait ? SHORT[k.wait] || WAIT[k.wait] : 'Launching.'); }
      }
      lines.push(line);
    }
    var foot = (paused ? WAIT.stranded : a.on ? '' : idle) + tail;
    if (foot.trim()) lines.push(foot.trim());
    return lines.join('\n');
  }
  var SKIP = { out: 'out', diving: 'diving', stranded: 'stranded', locked: 'locked this run', resting: 'resting' };
  var GIVES = { pip: 'next gets +3% supplies and materials', flux: 'next pays 15% less energy', vik: 'next tires 20% less', rook: 'next has 3% less risk' };
  function relayText() {
    var r = S.auto.relay;
    if (!E.hasPlan(S)) return 'Launch a trip once, then the crew can take turns.';
    if (!r.on) return r.why ? 'Stopped: ' + stopText(r.why) : 'Leads take turns on your saved trips. Base pay plus order bonuses, only while the game is open.';
    var lines = [];
    for (var i = 0; i < E.bayCap(S); i++) {
      var q = S.auto.plans[i], c = q && E.relayCheck(S, i), line = (E.bayCap(S) > 1 ? 'Rail ' + (i + 1) + ': ' : '');
      if (!q) line += 'send a trip to save one.';
      else {
        line += E.DESTS[q.dest].name + '. ';
        line += c.wait === 'nobody' ? 'Waiting for a lead.' : c.wait ? SHORT[c.wait] || WAIT[c.wait] : c.stop ? 'Stopping.' : 'Next: ' + E.CREW[c.lead].name + (c.bonus.why.length ? ' (' + c.bonus.why.join(', ') + ')' : '') + '.';
      }
      lines.push(line);
    }
    return lines.join('\n');
  }
  function relayRows() {
    var o = S.auto.relay.order;
    function arrow(id, by, ok) { return '<button class="pick mini" data-act="' + (by < 0 ? 'relup' : 'reldown') + '" data-id="' + id + '" data-f="rel' + by + id + '" aria-label="Move ' + E.CREW[id].name + (by < 0 ? ' earlier' : ' later') + '"' + (ok ? '' : ' disabled') + '>' + (by < 0 ? '\u25b2' : '\u25bc') + '</button>'; }
    return '<div class="relorder">' + o.map(function (id, i) {
      var slot = i === 0 ? 'First: +3% haul. ' : i === o.length - 1 ? 'Last: extra rest. ' : '';
      return '<div class="row"><div><b class="small">' + (i + 1) + '. ' + E.CREW[id].name + '</b> <span class="muted small" data-bind="relwho:' + id + '"></span><div class="muted small">' + slot + 'Then ' + GIVES[id] + '.</div></div><div class="relbtns">' + arrow(id, -1, i > 0) + arrow(id, 1, i < o.length - 1) + '</div></div>';
    }).join('') + '<div class="muted small">A bonded pair back to back: +3%. Haul bonuses stop at +5%.</div></div>';
  }
  function bindText(key) {
    var p = key.split(':'), r = E.rates(S), i;
    switch (p[0]) {
      case 'energy': return fmt(S.res.energy);
      case 'research': return fmt(S.res.research);
      case 'supplies': return fmt(S.res.supplies);
      case 'exotic': return fmt(S.res.exotic);
      case 'mat': return fmt(S.res[p[1]]);
      case 'rephold': return S.hull >= 100 ? 'Hull 100%' : 'Hull ' + Math.floor(S.hull) + '% \u00b7 ' + amt(fmt(Math.ceil(E.repairCost(S))), 'supplies') + ' per 1%';
      case 'vent': return S.oc.vent ? 'Venting: heat ' + Math.ceil(S.oc.heat) : S.oc.sys ? 'Stops and cools' : S.oc.heat > 0 ? 'Heat ' + Math.ceil(S.oc.heat) : 'Cold';
      case 'ping': return S.clock < S.con.ping ? 'Sonar ' + fmtTime(S.con.ping - S.clock) : 'Sonar ping';
      case 'dial': return !S.sig.cur ? 'Only static. Try the sonar, or wait for one.' : E.dialLocked(S, dialV) ? 'Locked. Press Lock on.' : E.dialStrength(S, dialV) > 0 ? 'Getting warmer\u2026' : 'A signal is out there. Turn the dial.';
      case 'swplan': return switchText();
      case 'oct':
        if (S.oc.sys) return 'Boosting ' + S.oc.sys + ' \u00d7' + (S.oc.heat > 100 ? E.OC.pushBoost : E.OC.boost) + ' \u00b7 heat ' + Math.floor(S.oc.heat) + (S.oc.heat > 100 ? ' \u00b7 breach at ' + E.OC.max : '') +
          (!S.oc.push ? ' \u00b7 stops in ' + fmtTime(E.ocLeft(S)) : ' \u00b7 push armed');
        return S.oc.heat > 0 ? 'Cooling: heat ' + Math.ceil(S.oc.heat) + ' \u00b7 ready in ' + fmtTime(S.oc.heat / E.OC.cool) : 'Cold and ready. ' + costStr(E.ocCost(S)) + ' per run, 10 minutes.';
      case 'crank': var bonus = fmtTime(S.oc.charge * E.OC.bank * E.OC.secs);
        return S.oc.charge >= 1 ? 'Full: next run +' + bonus : S.oc.charge > 0 ? 'Charge ' + Math.floor(S.oc.charge * 100) + '% \u00b7 next run +' + bonus : 'Hold or turn to charge';
      case 'opre': var ot = orbitAim(), ra = E.ratesAt(S, ot), now = E.rates(S);
        return (ot === S.orbit ? E.ORBITS[ot] + ' Rs' : E.ORBITS[S.orbit] + ' \u2192 ' + E.ORBITS[ot] + ' Rs') + ' \u00b7 yield \u00d7' + ra.yield.toFixed(2) + (ot === S.orbit ? '' : ' (now \u00d7' + now.yield.toFixed(2) + ')') +
          ' \u00b7 ' + fcText(ot);
      case 'oset': var ov = orbitAim();
        return ov === S.orbit ? 'Slide to pick an orbit' : ov < S.orbit ? 'Back off to ' + E.ORBITS[ov] + ' Rs (free)' : 'Move in to ' + E.ORBITS[ov] + ' Rs \u00b7 ' + costStr(E.orbitPath(S, ov));
      case 'kit': return costStr(E.kitCost(S, p[1]));
      case 'part': return String(S.sal.parts[p[1]]);
      case 'stock': var st = S.sal.stock[p[1]]; return Math.floor(st) + ' waiting' + (st >= E.SAL.stock ? ' (full)' : ' \u00b7 next ' + fmtTime((Math.floor(st) + 1 - st) * E.SAL.restock));
      case 'fc': return S.orbit + 1 < E.ORBITS.length ? 'At ' + E.ORBITS[S.orbit + 1] + ' Rs: ' + fcText(S.orbit + 1) : '';
      case 'fcnow': return fcText(S.orbit);
      case 'spare': var sd = E.spareOf(sel.dest); return E.SPARE[sd].name + ': ' + Math.floor(S.sal.stock[sel.dest]) + ' waiting at the site.';
      case 'chip': return lootText(E.tripLoot(S, p[1], sel.lead, gearSel(), p[1] === sel.dest ? selLen() : 0));
      case 'rcost': return costStr(E.rescueCost(S, p[1]));
      case 'haul': return 'Brings back ' + costStr(E.rescueHaul(S, p[1]));
      case 'wscost': return 'Level up \u00b7 ' + costStr(E.wsCost(S, p[1]));
      case 'hullkit': return 'Hull repair kit \u00b7 ' + costStr(E.hullKitCost(S));
      case 'rate': return r[p[1]] > 0 ? '+' + fmtRate(r[p[1]]) + '/s' : '\u00a0';
      case 'brate': var b = E.BUILDINGS[p[1]]; return b.res + ' +' + fmtRate(E.moduleRate(S, p[1])) + '/s each';
      case 'ms': var mn = S.bld[p[1]], mm = E.milestoneMult(mn); return (mm > 1 ? 'Milestone bonus \u00d7' + mm : 'No milestone bonus yet') + ' \u00b7 next at ' + E.milestoneNext(mn) + ' owned: \u00d7' + (mm * 2) + ' (' + (E.milestoneNext(mn) - mn) + ' to go)';
      case 'r': return r.radius + ' Rs';
      case 'alleft': return S.al.cur ? fmtTime(S.al.cur.exp - S.clock) : '';
      case 'alpay': return S.al.cur ? '+' + fmt(E.alertPay(S)) + ' ' + S.al.cur.sys : '';
      case 'linkdil': return 'Station clock runs \u00d7' + r.dil.toFixed(2) + ' slow';
      case 'radar': return S.expeds.length || S.strand.length ? S.expeds.length + ' out' + (S.strand.length ? ' \u00b7 ' + S.strand.length + ' stranded' : '') : 'No one is out.';
      case 'vital': var vc = S.crew[p[1]], ex = S.expeds.filter(function (e) { return e.lead === p[1]; })[0], at = E.STATION_IDS.filter(function (k) { return S.post[k] === p[1]; })[0];
        return (ex ? 'out: ' + E.DESTS[ex.dest].name : vc.status !== 'ready' ? vc.status : at ? E.STATIONS[at].name : 'home') + ' \u00b7 ' + Math.round(vc.fatigue) + '% tired';
      case 'runl':
        if (!S.bayBuilt) return 'No launch bay yet.';
        if (!S.expeds.length) return 'No rails out.';
        return S.expeds.length + ' of ' + E.bayCap(S) + ' rails out \u00b7 next back in ' + fmtTime(Math.min.apply(null, S.expeds.map(function (x) { return x.end - S.clock; })));
      case 'goaln': return nextGoal().label;
      case 'goalt': var gp = goalPart(); return Math.floor(gp.p * 100) + '% \u00b7 ' + etaText(gp.g.cost);
      case 'dil': return '\u00d7' + r.dil.toFixed(2);
      case 'yield': return '\u00d7' + r.yield.toFixed(2);
      case 'hull': return Math.round(S.hull) + '%' + (S.breach ? ' BREACH' : '');
      case 'drain': return '-' + (r.drain * 60).toFixed(2) + '/min';
      case 'repair': return '+' + (r.repair * 60).toFixed(1) + '/min';
      case 'fat': return Math.round(S.crew[p[1]].fatigue) + '% tired';
      case 'expt': for (i = 0; i < S.expeds.length; i++) if (S.expeds[i].id == p[1]) return fmtTime(S.expeds[i].end - S.clock) + ' left'; return '';
      case 'strt':
        var st = E.findStrand(S, +p[1]); if (!st) return '';
        var el = S.clock - st.since;
        return 'Their clock: ' + fmtTime(el / E.DILATION_RATIO) + ' \u00b7 Ours: ' + fmtTime(el) + (st.rescue ? '' : ' \u00b7 drifts free in ' + fmtTime(E.DRIFT_AFTER - el));
      case 'rescrisk': var rs = sel.resc[p[1]]; return rs ? riskText(E.rescueRisk(S, +p[1], rs, p[2])) : 'pick a rescuer';
      case 'resct': var st2 = E.findStrand(S, +p[1]); return st2 && st2.rescue ? fmtTime(st2.rescue.end - S.clock) + ' left' : '';
      case 'trip':
        if (!sel.lead) return 'No crew at home.';
        var unknown = E.riskUnknown(S, sel.dest);
        var rk = unknown ? 'risk ?? (Horizon cannot model it)' : riskText(E.tripRisk(S, sel.dest, sel.lead, gearSel(), selLen()));
        return 'Cost ' + costStr(E.tripCost(S, sel.dest, sel.lead, gearSel(), selLen())) + ' \u00b7 ' + fmtTime(E.tripDur(S, sel.dest, selLen())) + ' \u00b7 ' + rk;
      case 'xpcost': return 'Run again \u00b7 ' + costStr(E.xpCost(S, p[1]));
      case 'sigpay': return 'Pays +' + fmt(E.sigPay(S)) + ' research and counts for your streak.';
      case 'sigcool': var sl = S.sig.listen - S.clock; return S.sig.cur ? 'Signal waiting' : sl > 0 ? 'Listen in \u00b7 ready in ' + fmtTime(sl) : 'Listen in';
      case 'xpt': var xa = E.xpRunning(S, p[1]); return xa ? fmtTime(xa.end - S.clock) + ' left' : '';
      case 'opt': return S.op.active ? fmtTime(S.op.active.end - S.clock) + ' left' : '';
      case 'ringb': return ringBonusText();
      case 'echo': return echoLine();
      case 'next': var n2 = nextUp(); return n2 ? n2.label + ' \u00b7 ' + costStr(n2.cost) + ' \u00b7 ' + etaText(n2.cost) + (n2.kind === 'op' && S.op.active ? ' \u00b7 the Faculty is busy' : '') : 'Nothing to buy right now.';
      case 'eta': var et = etaText(p[1] === 'ring' ? E.ringCost(S.obs.rings, S) : p[1] === 'op' ? E.opCost(S, p[2]) : E.microCost(S, +p[2])); return p[1] === 'micro' && et === 'ready now' ? '' : et;
      case 'evleft': return S.ev.pending ? fmtTime(S.ev.pending.exp - S.clock) + ' left' : '';
      case 'buyl':
        var q = S.set.qty, bn = E.qtyOf(S, p[1], q);
        return q === '1' || bn < 1 ? 'Build \u00b7 ' + amt(fmt(E.buildingCost(S, p[1])), 'energy') : 'Build \u00d7' + bn + ' \u00b7 ' + amt(fmt(E.buildingCostN(S, p[1], bn)), 'energy');
      case 'cnt': return '\u00d7' + S.bld[p[1]];
      case 'mlv': return (S.obs.lv[+p[1]] || 0) + '/' + E.microMax(S);
      case 'mcost': return 'Tune \u00b7 ' + costStr(E.microCost(S, +p[1]));
      case 'tuneall': var tn = tuneCount(); return tn + ' tune-up' + (tn === 1 ? '' : 's');
      case 'nexthd': var nh = nextUp(); return nh && nh.pinned ? 'PINNED \u2605' : 'NEXT UP';
      case 'loot': return 'Reward ' + lootText(E.tripLoot(S, sel.dest, sel.lead, gearSel(), selLen()));
      case 'lootmods': var lm = E.tripLoot(S, sel.dest, sel.lead, gearSel(), selLen()); return (lm.mods.length ? lm.mods.join(' \u00b7 ') + ' \u00b7 ' : '') + 'If it goes wrong: about ' + Math.round(lm.fail * 100) + '% of that';
      case 'clk': return 'SYS T+ ' + fmtTime(S.clock);
      case 'yieldl': return 'yield ' + '\u00d7' + r.yield.toFixed(2);
      case 'stressl': return 'hull ' + (S.breach ? 'BREACH' : (r.drain > 0 ? '-' + (r.drain * 60).toFixed(2) + '/min' : 'steady')) + ' \u00b7 repair +' + (r.repair * 60).toFixed(1) + '/min';
      case 'syncst': return syncStatus();
      case 'autost': return autoText();
      case 'relayst': return relayText();
      case 'relwho': var sk = E.relaySkip(S, p[1]); return sk ? '\u00b7 ' + SKIP[sk] : '';
      case 'dvwait': return fmtTime(E.diveWait(S));
      case 'dvhull': return String(Math.round(S.hull));
      case 'streak': return streakText();
      case 'catch': return '';
    }
    return '';
  }
  function barVal(key) {
    var p = key.split(':'), i;
    switch (p[0]) {
      case 'hull': return S.hull / 100;
      case 'goal': return goalPart().p;
      case 'fat': return S.crew[p[1]].fatigue / 100;
      case 'oc': return S.oc.heat / E.OC.max;
      case 'crank': return S.oc.charge;
      case 'dial': return E.dialStrength(S, dialV);
      case 'exp': for (i = 0; i < S.expeds.length; i++) { var e = S.expeds[i]; if (e.id == p[1]) return (S.clock - e.start) / (e.end - e.start); } return 0;
      case 'resc': var st = E.findStrand(S, +p[1]); return st && st.rescue ? (S.clock - st.rescue.start) / (st.rescue.end - st.rescue.start) : 0;
      case 'xp': var xa = E.xpRunning(S, p[1]); return xa ? E.xpProgress(S, xa) : 0;
      case 'op': return E.opProgress(S);
      case 'next':
        var nx0 = nextUp(), f = 1;
        if (!nx0) return 0;
        for (var ck in nx0.cost) if (nx0.cost[ck] > 0) f = Math.min(f, S.res[ck] / nx0.cost[ck]);
        return f;
    }
    return 0;
  }
  // ---------- v0.3.5: telemetry (PC layout only): live production sparklines and gauges. History lives in memory only, never in the save. ----------
  var hist = { n: 0, last: 0, energy: [], research: [], supplies: [] }, HMAX = 120, drawnN = -1;
  function sampleHist(force) {
    var now = Date.now();
    if (!force && now - hist.last < 5000) return;
    hist.last = now; hist.n++;
    var r = E.rates(S);
    ['energy', 'research', 'supplies'].forEach(function (k) { hist[k].push(+r[k] || 0); if (hist[k].length > HMAX) hist[k].shift(); });
  }
  var ARC = Math.PI * 30;
  function gaugeVal(k) {
    var r = E.rates(S);
    if (k === 'hull') return S.hull / 100;
    if (k === 'orbit') return (30 - r.radius) / (30 - 1.7);
    return (r.dil - 1) / 0.6;      // dilation
  }
  function drawTelem() {
    var i, n = document.querySelectorAll('[data-spark]');
    if (n.length && drawnN !== hist.n) {
      drawnN = hist.n;
      for (i = 0; i < n.length; i++) {
        var a = hist[n[i].getAttribute('data-spark')] || [], mx = 0, j, pts = [];
        for (j = 0; j < a.length; j++) if (a[j] > mx) mx = a[j];
        if (a.length < 2) a = [a[0] || 0, a[0] || 0];
        mx = mx || 1;
        for (j = 0; j < a.length; j++) pts.push((j / (a.length - 1) * 200).toFixed(1) + ',' + (36 - a[j] / mx * 32).toFixed(1));
        var line = pts.join(' ');
        n[i].innerHTML = '<polygon class="sa" points="0,38 ' + line + ' 200,38"/><polyline class="sl" points="' + line + '"/><circle class="sd" cx="200" cy="' + pts[pts.length - 1].split(',')[1] + '" r="2.4"/>';
      }
    }
    n = document.querySelectorAll('[data-gauge]');
    for (i = 0; i < n.length; i++) {
      var v = Math.max(0, Math.min(1, gaugeVal(n[i].getAttribute('data-gauge'))));
      var arc = n[i].querySelector('.gf'); if (arc) arc.setAttribute('stroke-dasharray', (v * ARC).toFixed(1) + ' ' + ARC.toFixed(1));
      var nd = n[i].querySelector('.gn'); if (nd) nd.setAttribute('transform', 'rotate(' + (-90 + v * 180).toFixed(1) + ' 40 44)');
    }
  }
  function refresh() {
    var i, n;
    n = document.querySelectorAll('[data-bind]');
    for (i = 0; i < n.length; i++) {
      var t = bindText(n[i].getAttribute('data-bind'));
      if (t.indexOf('\u0002') >= 0) { if (n[i].__ic !== t) { n[i].innerHTML = mk(t); n[i].__ic = t; } }
      else if (n[i].__ic || n[i].textContent !== t) { n[i].textContent = t; n[i].__ic = null; }
    }
    n = document.querySelectorAll('[data-bar]');
    for (i = 0; i < n.length; i++) {
      var v = Math.max(0, Math.min(1, barVal(n[i].getAttribute('data-bar'))));
      n[i].style.width = (v * 100).toFixed(1) + '%';
      var p = n[i].parentNode;
      var k = n[i].getAttribute('data-bar').split(':')[0];
      if (k === 'hull') p.className = 'bar hull' + (S.hull < 30 ? ' low' : '');
      if (k === 'oc') p.className = 'bar heat' + (S.oc.heat > 100 ? ' low' : S.oc.heat > 75 ? ' fat' : '');
      if (k === 'fat') p.className = 'bar' + (v > 0.6 ? ' fat' : '');
    }
    n = document.querySelectorAll('[data-needle]');      // Console dials
    for (i = 0; i < n.length; i++) n[i].style.transform = 'rotate(' + (needleVal(n[i].getAttribute('data-needle')) * 180 - 90).toFixed(1) + 'deg)';
    document.body.classList.toggle('calm', milePlain());
    n = document.querySelectorAll('[data-can]');
    for (i = 0; i < n.length; i++) { var ok = can(n[i].getAttribute('data-can')); if (n[i].disabled === ok) n[i].disabled = !ok; }
    var dn = document.querySelector('#nav [data-id="deep"]');      // quiet ready dot: something on Deep is affordable (no popup, no sound)
    if (dn) { var rd = tab !== 'deep' && deepReadyCached(); if (dn.classList.contains('ready') !== rd) dn.classList.toggle('ready', rd); }
    drawTelem();
    drawAlarm();
    drawUplink();
    var al = $('alarm').querySelectorAll('[data-bind="alleft"]');
    for (i = 0; i < al.length; i++) al[i].textContent = S.al.cur ? fmtTime(S.al.cur.exp - S.clock) : '';
  }
  var rdCache = { t: 0, v: false }, tuneCache = { t: 0, v: 0 };
  function deepReadyCached() { var now = Date.now(); if (now - rdCache.t > 400) rdCache = { t: now, v: !!(S.flags.deep && E.deepReady(S)) }; return rdCache.v; }
  function tuneCount() { var now = Date.now(); if (now - tuneCache.t > 400) tuneCache = { t: now, v: E.deepOpen(S) ? E.tuneAll(S, true).n : 0 }; return tuneCache.v; }

  // ---------- render ----------
  function chip(key) { return '<div class="chip"><small>' + ic(key) + '</small><b data-bind="' + key + '"></b><i data-bind="rate:' + key + '"></i></div>'; }
  function renderRes() { $('res').innerHTML = chip('energy') + chip('research') + chip('supplies') + chip('exotic'); }

  var TABS = [['home', '\u2302', 'Home'], ['station', '\u25c9', 'Station'], ['trips', '\u2197', 'Trips'], ['gear', '\u2692', 'Gear'], ['deep', '\u25c8', 'Deep'], ['diary', '\u270e', 'Log']];
  function inSettings() { return tab === 'more' || tab === 'stats' || tab === 'help'; }
  function renderNav() {
    $('nav').innerHTML = TABS.map(function (t) {
      var lock = (t[0] === 'trips' && !S.flags.signal) || (t[0] === 'gear' && !gearOpen()) || (t[0] === 'deep' && !S.flags.deep);
      var badge = t[0] === 'trips' && (S.strand.length || S.sig.cur || (tab !== 'trips' && E.beatsWaiting(S))) ? '<span class="badge"></span>' : '';
      if ((t[0] === 'station' && S.al.cur) || (t[0] === 'gear' && (S.ws.offer || buildReady()) && tab !== 'gear')) badge = '<span class="badge"></span>';
      return '<button data-act="tab" data-id="' + t[0] + '"' + (lock ? ' disabled' : '') + (tab === t[0] ? ' class="on"' : '') + '><b>' + t[1] + '</b>' + t[2] + badge + '</button>';
    }).join('');
    var g = $('gearbtn'); if (g) g.setAttribute('aria-pressed', inSettings() ? 'true' : 'false');
  }
  // Jump to where something lives: a tab on a phone, a scroll on a wide window.
  function goTo(w) {
    dgClose();
    if (w === 'con' || w === 'orbit') { tab = 'station'; stView = 'con'; }
    else if (w === 'mods') { tab = 'station'; stView = 'mods'; }
    else tab = w === 'ws' ? 'gear' : w;
    window.scrollTo(0, 0); render();
    if (!isWide()) return;
    var el = $('sec-' + (w === 'con' || w === 'orbit' ? 'orbit' : w === 'mods' ? 'station' : tab));
    if (el) el.scrollIntoView({ block: 'start' });
  }
  // The uplink dish: dim, pulses while sending, one quiet line when it gets home, amber until it does.
  function drawUplink() {
    var d = $('dish'), line = $('syncline'); if (!d) return;
    var c = sy && sy.cfg(), st = c ? sy.status() : null, state = st ? st.state : '';
    if (state === 'offline' || state === 'error' || state === 'refused') upAmber = true;
    if (state === 'ok') upAmber = false;
    if (!c) upAmber = false;
    var cls = (state === 'syncing' ? 'sending ' : '') + (upAmber ? 'amber' : '');
    if (d.className !== cls) d.className = cls;
    var title = c ? syncStatus() + ' Tap to sync now.' : 'Cloud sync is not set up. Tap to set it up.';
    if (d.title !== title) d.title = title;
    if (state === 'ok' && st.at !== upAt) {
      upAt = st.at; line.textContent = 'Sent home \u00b7 just now'; line.className = 'show';
      clearTimeout(upT); upT = setTimeout(function () { line.className = ''; }, 3200);
    }
  }

  // ---------- v0.3.13.1: stations (power, posts, alerts) ----------
  var GLYPH = {
    energy: '<svg viewBox="0 0 40 40"><g class="a-spin"><circle cx="20" cy="20" r="13" stroke-dasharray="14 6.4"/></g><circle class="a-pulse fill" cx="20" cy="20" r="5"/></svg>',
    research: '<svg viewBox="0 0 40 40"><rect x="7" y="7" width="26" height="26" rx="4"/><line class="a-scan" x1="10" y1="12" x2="30" y2="12"/><circle class="fill a-pulse" cx="20" cy="27" r="2.5"/></svg>',
    supplies: '<svg viewBox="0 0 40 40"><path d="M8 33H32"/><g class="a-sway"><path d="M20 33V14"/><path class="fill" d="M20 22C12 22 10 16 10 14C16 14 20 17 20 22ZM20 17C27 17 30 11 30 9C24 9 20 12 20 17Z"/></g></svg>'
  };
  function pStations() {
    if (!E.wsOpen(S)) return '';
    var al = S.al.cur, h = '<div class="card stations"><div class="row"><b>Stations &amp; power</b><button type="button" class="pick mini" data-act="pweven" data-f="pweven">Even split</button></div>';
    E.STATION_IDS.forEach(function (k) {
      var st = E.STATIONS[k], id = S.post[k], on = E.posted(S, k), pc = Math.round((E.pwMult(S, k) - 1) * 100), hot = al && al.sys === k, cells = '';
      for (var i = 0; i < E.PW.max; i++) cells += '<i' + (i < S.pw[k] ? ' class="on"' : '') + '></i>';
      h += '<div class="stn ' + k + (on ? ' active' : ' empty') + (hot ? ' alarm' : '') + '" data-station="' + k + '">' +
        '<div class="stnhd"><span class="glyph" aria-hidden="true">' + GLYPH[k] + '</span><div class="stnname"><b>' + st.name + '</b> <i class="lamp" aria-hidden="true"></i><div class="small muted">' +
        (on ? E.CREW[id].name + ' on post \u00b7 +' + Math.round(E.POST.bonus * 100) + '%' : id ? 'Empty \u00b7 ' + E.CREW[id].name + ' is out' : 'Empty') + '</div></div>' +
        '<div class="pwr" role="group" aria-label="' + st.name + ' power"><button type="button" class="pick mini" data-act="pw" data-id="' + k + '" data-d="-1" data-f="pwm-' + k + '" aria-label="Less power to ' + st.name + '"' + (S.pw[k] <= 0 ? ' disabled' : '') + '>\u2212</button>' +
        '<span class="cells" aria-hidden="true">' + cells + '</span><button type="button" class="pick mini" data-act="pw" data-id="' + k + '" data-d="1" data-f="pwp-' + k + '" aria-label="More power to ' + st.name + '"' + (S.pw[k] >= E.PW.max ? ' disabled' : '') + '>+</button>' +
        '<small class="muted">' + st.feeds + ' ' + (pc > 0 ? '+' : pc < 0 ? '\u2212' : '\u00b1') + Math.abs(pc) + '%</small></div></div>' +
        '<div class="posts" role="group" aria-label="Post to ' + st.name + '">' + E.CREW_IDS.map(function (c) {
          var gone = id === c && !E.crewHome(S, c);
          return '<button type="button" class="pick mini' + (id === c ? ' on' : '') + (gone ? ' away' : '') + '" data-act="post" data-id="' + k + '" data-who="' + c + '" data-f="post-' + k + '-' + c + '" aria-pressed="' + (id === c) + '"' + (id !== c && !E.crewHome(S, c) ? ' disabled' : '') + '>' + E.CREW[c].name + (gone ? '<small>away</small>' : '') + '</button>';
        }).join('') + '</div>' +
        (hot ? '<button type="button" class="btn go answer" data-act="answer" data-f="answer"><b>' + esc(al.text) + '</b> \u00b7 <span data-bind="alpay"></span> \u00b7 <span data-bind="alleft"></span></button>' : '') + '</div>';
    });
    return h + '</div>';
  }
  // The alert bar runs across the whole window, with its message once on every screen.
  var alarmKey = '';
  function drawAlarm() {
    var el = $('alarm'), c = S.al.cur, n = isWide() ? bridgeN() || 1 : 1, key = c ? c.sys + c.exp + n : '';
    document.body.classList.toggle('alerting', !!c);
    if (key === alarmKey) return;
    alarmKey = key;
    var one = c ? '<button type="button" data-act="algo"><b>\u26a0 ' + E.STATIONS[c.sys].name + ': ' + esc(c.text.toLowerCase()) + '</b><span>' + (isWide() ? 'answer on Engineering' : 'tap to answer') + ' \u00b7 <i data-bind="alleft"></i></span></button>' : '';
    el.innerHTML = c ? new Array(n + 1).join(one) : '';
  }
  function goAlert() {
    if (!S.al.cur) return;
    var k = S.al.cur.sys;
    if (dvOpen && !(isWide() && bridgeN() === 3)) { closeDive(); render(); }
    if (!isWide()) { tab = 'station'; stView = 'con'; window.scrollTo(0, 0); render(); }
    var row = document.querySelector('.stn[data-station="' + k + '"]');
    if (row) { row.scrollIntoView({ block: 'center' }); var b = row.querySelector('.answer'); if (b) b.focus({ preventScroll: true }); }
  }

  // ---------- the next goal (Home and the ready strip) ----------
  function nextGoal() {
    if (S.flags.deep) return { label: 'Ring ' + (S.obs.rings + 1), cost: E.ringCost(S.obs.rings, S) };
    var best = null;
    E.UPGRADE_IDS.forEach(function (id) { var u = E.UPGRADES[id]; if (E.upgradeVisible(S, id) && (!best || u.cost.research < best.cost.research)) best = { label: u.name, cost: u.cost }; });
    if (best) return best;
    var b = E.BUILDING_IDS[1];
    return { label: 'Next ' + E.BUILDINGS[b].name, cost: { energy: E.buildingCost(S, b) } };
  }
  function goalPart() { var g = nextGoal(), p = 1; for (var k in g.cost) p = Math.min(p, S.res[k] / g.cost[k]); return { g: g, p: Math.max(0, p) }; }
  function moduleCard(id) {
    var b = E.BUILDINGS[id];
    return '<div class="card"><div class="row"><div><b>' + b.name + '</b> <span class="muted" data-bind="cnt:' + id + '"></span><div class="muted small">' + b.desc + '</div></div>' +
      '<div class="right small muted" data-bind="brate:' + id + '"></div></div>' +
      '<div class="muted small ms" data-bind="ms:' + id + '"></div>' +
      '<button class="btn holdable" data-act="buy" data-hold="1" data-id="' + id + '" data-can="b:' + id + '" data-bind="buyl:' + id + '"></button></div>';
  }
  // Power, Console and orbit: everything that steers the station.
  function pControls() {
    return pStations() + (E.wsOpen(S) ? pConsole() : '') + '<div id="sec-orbit"><h2>Orbit</h2>' + pOrbit() + '</div>';
  }
  function pModules() {
    var h = pChatter() + '<h2>Station modules</h2>';
    h += '<div class="chips qty" role="group" aria-label="Buy amount">' + [['1', '\u00d71'], ['10', '\u00d710'], ['max', 'Max']].map(function (q) {
      return '<button class="pick mini' + (S.set.qty === q[0] ? ' on' : '') + '" data-act="qty" data-id="' + q[0] + '" aria-pressed="' + (S.set.qty === q[0]) + '">' + q[1] + '</button>';
    }).join('') + '<span class="muted small" style="align-self:center">Hold a button to keep buying.</span></div>';
    E.BUILDING_IDS.forEach(function (id) { h += moduleCard(id); });
    var ups = E.UPGRADE_IDS.filter(function (id) { return E.upgradeVisible(S, id); });
    h += '<h2>The Faculty</h2>';
    if (!ups.length) h += '<div class="card muted small">' + (Object.keys(S.upg).length ? 'Nothing new on the board right now. New ideas turn up when Faculty experiments finish, trips go farther and the orbit moves in.' : 'The Faculty is thinking. Build a couple of labs and new ideas will turn up.') + '</div>';
    ups.forEach(function (id) {
      var u = E.UPGRADES[id];
      h += '<div class="card"><b>' + u.name + '</b><div class="small">' + u.fx + '</div><div class="muted small">' + u.blurb + '</div>' +
        '<button class="btn" data-act="upg" data-id="' + id + '" data-can="u:' + id + '">Research \u00b7 ' + costH(u.cost) + '</button></div>';
    });
    var done = E.UPGRADE_IDS.filter(function (id) { return S.upg[id]; });
    if (done.length) h += '<div class="muted small" style="margin:4px 2px">Researched: ' + done.map(function (id) { return E.UPGRADES[id].name; }).join(', ') + '</div>';
    if (S.relics.length) h += '<div class="muted small" style="margin:6px 2px">Relics: ' + S.relics.map(function (id) { var r = E.RELICS.filter(function (x) { return x.id === id; })[0]; return r.name + ' (' + r.fx + ')'; }).join('; ') + '</div>';
    h += pExperiments();
    h += '<button class="btn alt" data-act="cats">\ud83d\udc08\u200d\u2b1b Nami &amp; Jinx</button>';
    return h;
  }
  function pStation() {
    if (isWide()) return (E.wsOpen(S) ? pControls() + pModules() : pModules() + pControls());
    var h = '<div class="chips seg" role="group" aria-label="Station view">' + [['mods', 'Modules'], ['con', 'Controls' + (S.oc.sys ? ' \u2022' : '') + (S.al.cur ? ' \u2022 alert' : '')]].map(function (v) {
      return '<button class="pick mini' + (stView === v[0] ? ' on' : '') + '" data-act="stview" data-id="' + v[0] + '" aria-pressed="' + (stView === v[0]) + '">' + v[1] + '</button>';
    }).join('') + '</div>';
    return h + (stView === 'con' ? pControls() : pModules());
  }
  // ---------- v0.4.1.2 Salvage: tracker, parts, slots, passages, kits, Tide Frames ----------
  function gearOpen() { return !!S.bayBuilt || E.wsOpen(S); }
  function partsText(cost) { return Object.keys(cost).map(function (k) { return cost[k] + ' ' + E.SPARE[k].name; }).join(' + '); }
  function buildReady() { for (var i = 0; i < E.BUILD_IDS.length; i++) if (E.buildCan(S, E.BUILD_IDS[i]).ok) return E.BUILD_IDS[i]; return null; }
  function trackLines(id) {      // what you hold of each part the target needs, and where it drops
    var c = E.buildCost(S, id);
    return Object.keys(c).map(function (k) {
      return '<div class="small">' + E.SPARE[k].name + ' <b>' + Math.min(S.sal.parts[k], c[k]) + ' / ' + c[k] + '</b> <span class="muted">drops at ' + E.DESTS[E.SPARE[k].dest].name + (E.destUnlocked(S, E.SPARE[k].dest) ? '' : ' (not open yet)') + '</span></div>';
    }).join('');
  }
  function pTracker() {
    var id = E.trackTarget(S);
    if (!id) return '<div class="card muted small">Everything is built. Parts still pile up for later.</div>';
    var b = E.BUILD[id], c = E.buildCost(S, id), have = 0, need = 0;
    for (var k in c) { need += c[k]; have += Math.min(S.sal.parts[k], c[k]); }
    return '<div class="card next"><div class="muted small">Next unlock</div><b>' + b.name + '</b><div class="small">' + b.fx + '</div>' +
      '<div class="bar"><i style="width:' + Math.round(have / need * 100) + '%"></i></div>' + trackLines(id) + '</div>';
  }
  function buildCard(id) {
    var b = E.BUILD[id], on = S.sal.gear.indexOf(id) >= 0, done = E.built(S, id);
    var h = '<div class="card' + (done ? ' dimcard' : '') + '"><div class="row"><div><b>' + b.name + '</b>' + (done ? ' <span class="tag good">' + (b.kind === 'slot' ? (on ? 'fitted' : 'built') : 'built') + '</span>' : S.sal.bp[id] ? ' <span class="tag">blueprint: half price</span>' : '') +
      '<div class="muted small">' + b.fx + '</div></div></div>';
    if (!done) {
      h += '<div class="row"><button type="button" class="btn slim go" data-act="gbuild" data-id="' + id + '" data-f="gb-' + id + '" data-can="gb:' + id + '">Build \u00b7 ' + partsText(E.buildCost(S, id)) + '</button>' +
        (E.trackTarget(S) === id ? '<span class="tag">tracking</span>' : '<button type="button" class="pick mini" data-act="gtrack" data-id="' + id + '" data-f="gt-' + id + '">Track</button>') + '</div>';
    } else if (b.kind === 'slot') {
      h += '<button type="button" class="pick mini' + (on ? ' on' : '') + '" data-act="gslot" data-id="' + id + '" data-f="gs-' + id + '" aria-pressed="' + on + '">' + (on ? 'Take off' : 'Fit') + '</button>';
    }
    return h + '</div>';
  }
  function pSalvage() {
    var h = '<h2>Salvage</h2>' + pTracker() + '<div class="card"><div class="row mats">' + E.SPARE_IDS.map(function (k) {
      var d = E.SPARE[k].dest;
      return '<div><small class="muted">' + E.SPARE[k].name + '</small><b data-bind="part:' + k + '"></b><small class="muted">' + E.DESTS[d].name + '</small><small class="muted" data-bind="stock:' + d + '"></small></div>';
    }).join('') + '</div><div class="muted small">A good trip brings parts home: ' + E.SAL.take[0] + ' when sent by hand, ' + E.SAL.repeat + ' on Repeat, more on long runs. Each site restocks 1 every ' + Math.round(E.SAL.restock / 60) + ' minutes and holds ' + E.SAL.stock + '.</div></div>';
    var n = E.slotCount(S), fitted = S.sal.gear.map(function (id) { return E.BUILD[id].name; });
    h += '<div class="card"><b>Station slots</b> <span class="muted small">' + fitted.length + ' of ' + n + '</span><div class="small">' + (fitted.length ? fitted.join(' \u00b7 ') : 'Nothing fitted.') + '</div>' +
      (n < 3 ? '<div class="muted small">Next slot at ring ' + E.SAL.slotRings[n] + '.</div>' : '') + '</div>';
    [['pass', 'Passages'], ['frame', 'Tide Frames'], ['kit', 'Kits and trip gear'], ['slot', 'Station gear']].forEach(function (g) {
      h += '<h2>' + g[1] + '</h2>' + E.BUILD_IDS.filter(function (id) { return E.BUILD[id].kind === g[0]; }).map(buildCard).join('');
    });
    return h;
  }
  function pGear() {
    if (!gearOpen()) return '<div class="card dimcard muted small">Nothing to work on yet. Build the Launch Bay and salvage starts coming home.</div>';
    return (S.bayBuilt ? pSalvage() : '') + (E.wsOpen(S) ? pWorkshop() : '');
  }

  // ---------- v0.4.1.1: Home (only what is ready) and the ready strip under the hole ----------
  function readyModule() {
    var best = null, cost = Infinity;
    E.BUILDING_IDS.forEach(function (id) { var c = E.buildingCost(S, id); if (c < cost && can('b:' + id)) { cost = c; best = id; } });
    return best;
  }
  function readyLine() {
    if (!E.wsOpen(S)) return null;
    for (var i = 0; i < E.WS_IDS.length; i++) if (E.wsCanBuy(S, E.WS_IDS[i]).ok) return E.WS_IDS[i];
    return null;
  }
  function railsReady() { return E.wsOpen(S) && S.bayBuilt && E.hasPlan(S) && E.railRows(S).some(function (w) { return w.ok; }); }
  function needs() {
    var out = [];
    function add(k, text, label, act, id) { out.push({ k: k, text: text, label: label, act: act, id: id }); }
    if (S.breach) add('breach', 'Hull breach. Production is at 30%.', 'Open', 'go', 'con');
    else if (S.hull < 60) add('hull', 'The hull is getting low.', 'Open', 'go', 'con');
    if (S.al.cur) add('alert', E.STATIONS[S.al.cur.sys].name + ': ' + S.al.cur.text, 'Answer', 'algo', '');
    S.strand.forEach(function (t) { if (!t.rescue) add('strand' + t.id, E.CREW[t.crew].name + ' is stranded.', 'Open', 'go', 'trips'); });
    if (E.beatsWaiting(S)) add('beat' + E.beatQueue(S).id, 'A trip card is waiting.', 'Open', 'go', 'trips');
    if (S.dive.cur) add('dive', E.CREW[S.dive.cur.lead].name + ' is waiting on the dive line.', 'Open', 'go', 'trips');
    if (S.ws.offer) add('offer', 'A Workshop part is waiting.', 'Pick', 'go', 'gear');
    return out;
  }
  function needRow(n) {
    return '<div class="need"><span>' + esc(nice(n.text)) + '</span><button type="button" class="btn slim go" data-act="' + n.act + '" data-id="' + n.id + '">' + n.label + '</button></div>';
  }
  function railsBtn() {
    if (!railsReady()) return '';
    return '<button type="button" class="btn go fallbtn railbtn" data-rails="1" data-f="rails"><i></i><span>Hold to launch free rails</span></button><div class="small muted swplan" data-bind="swplan"></div>';
  }
  function pHome() {
    dgCheck();
    var h = '', list = needs();
    var mod = readyModule(), line = readyLine(), gb = buildReady();
    if (list.length || S.sig.cur) {
      h += '<h2>Needs you</h2>' + (list.length ? '<div class="card warn">' + list.map(needRow).join('') + '</div>' : '') + (S.sig.cur ? sigCard() : '');
    }
    if (mod || line || gb) {
      h += '<h2>Ready to buy</h2>' + (gb ? buildCard(gb) : '') + (mod ? moduleCard(mod) : '');
      if (line) h += '<div class="card"><b>' + E.WS[line].name + '</b> <span class="muted small">Workshop level ' + (S.ws.lv[line] || 0) + '</span>' +
        '<button class="btn" data-act="wsbuy" data-id="' + line + '" data-can="ws:' + line + '" data-bind="wscost:' + line + '"></button></div>';
    }
    if (S.bayBuilt || S.flags.deep) {
      h += '<h2>Running</h2><div class="card">';
      if (S.bayBuilt) h += '<div class="need"><span data-bind="runl"></span><button type="button" class="btn slim alt" data-act="go" data-id="trips">Trips</button></div>';
      if (S.flags.deep) h += '<div class="need"><span class="grow"><b data-bind="goaln"></b><div class="bar"><i data-bar="goal"></i></div><span class="muted small" data-bind="goalt"></span></span><button type="button" class="btn slim alt" data-act="go" data-id="deep">Deep</button></div>';
      h += '</div>';
    }
    h += railsBtn();
    if (!list.length && !S.sig.cur && !mod && !line && !gb) h += '<div class="card muted small">Nothing needs you. The station is running.</div>';
    return h;
  }
  function pStrip() {
    var list = needs();
    if (S.sig.cur) list.push({ text: 'A radio signal is waiting.', label: 'Open', act: 'go', id: 'trips' });
    return '<div class="strip"><div class="card goal"><div class="small muted">Next goal</div><div class="small"><b data-bind="goaln"></b></div><div class="bar"><i data-bar="goal"></i></div><div class="small muted" data-bind="goalt"></div></div>' +
      '<div class="card"><div class="small muted">Trips</div><div class="small" data-bind="runl"></div>' + railsBtn() + '</div>' +
      '<div class="card' + (list.length ? ' warn' : '') + '"><div class="small muted">Alerts</div>' + (list.length ? list.map(needRow).join('') : '<div class="small muted">All quiet.</div>') + '</div></div>';
  }
  function homeKey() { return [needs().map(function (n) { return n.k; }).join(), buildReady(), JSON.stringify(S.sal.parts) + Object.keys(S.sal.built).join() + S.sal.gear.join() + S.sal.track, E.overLv(S), readyModule(), readyLine(), railsReady(), S.expeds.length, S.hull < 60, planOpen, logAll, xpOpen].join(); }

  // v0.3.10: bonded leads who are both home talk; a new exchange every few minutes of station time.
  function pChatter() {
    var c = E.words.chatter(S, E.CREW_IDS);
    if (!c) return '';
    return '<div class="card chatter"><div class="muted small">Around the station \u00b7 ' + c.pair.map(function (id) { return E.CREW[id].name; }).join(' &amp; ') + '</div>' + c.lines.map(function (l) {
      return '<p><b class="who-' + l[0] + '"><span class="dot" style="background:' + E.CREW[l[0]].color + '"></span>' + E.CREW[l[0]].name + '</b> ' + esc(l[1]) + '</p>';
    }).join('') + '</div>';
  }

  // ---------- v0.3.8: Workshop and Overclock ----------
  var LINE_FX = { scoop: 'energy', lens: 'research', core: 'all output' };
  function pWorkshop() {
    var fx = E.partFx(S), h = '<h2>Workshop</h2><div class="card"><div class="row mats">' +
      [['scrap', 'Scrap', 'Debris Field'], ['lens', 'Lens glass', 'Photon Ring'], ['exotic', 'Strangelets', 'The Skirt']].map(function (m) {
        return '<div><small class="muted">' + ic(m[0]) + '</small><b data-bind="mat:' + m[0] + '"></b><small class="muted">' + m[2] + '</small></div>';
      }).join('') + '</div></div>';
    if (S.ws.offer) {
      h += '<div class="card next offer"><b>Pick one part</b> <span class="muted small">for ' + E.WS[S.ws.offer.line].name + '</span>' + S.ws.offer.list.map(function (p, i) {
        var d = E.PARTS[p.k];
        return '<button class="btn choice" data-act="wspick" data-id="' + i + '" data-can="wp"><b>' + d.name + '</b> <span class="tag">' + d.tag + '</span><br><span class="small">' + E.partText(p) + '</span></button>';
      }).join('') + '</div>';
    }
    E.WS_IDS.forEach(function (id) {
      var w = E.WS[id], lv = S.ws.lv[id] || 0;
      if (!E.wsLineOpen(S, id)) { h += '<div class="card dimcard muted small">\u25cb ' + w.name + ' \u2014 opens after a ' + (id === 'lens' ? 'Debris Field' : 'Photon Ring') + ' trip</div>'; return; }
      h += '<div class="card"><div class="row"><div><b>' + w.name + '</b> <span class="muted small">level ' + lv + '</span><div class="muted small">' + LINE_FX[id] + ' +' + Math.round(E.wsBonus(S, id) * 100) + '% now' + (lv >= 20 ? ' (softcapped)' : '') + '</div></div></div>' +
        '<button class="btn" data-act="wsbuy" data-id="' + id + '" data-can="ws:' + id + '" data-bind="wscost:' + id + '"></button></div>';
    });
    if (S.ws.parts.length) {
      var tags = Object.keys(E.SETS).filter(function (t) { return fx.tags[t]; }).map(function (t) {
        var n = fx.tags[t], sets = Math.floor(n / E.SET_SIZE);
        return '<span class="tag' + (sets ? ' good' : '') + '">' + t + ' ' + n + (sets ? ' \u00b7 set +' + sets * E.SETS[t].v + '%' : ' \u00b7 ' + (E.SET_SIZE - n) + ' more for a set') + '</span>';
      }).join(' ');
      var tot = [];
      [['energy', fx.add.energy + fx.bad.energy], ['research', fx.add.research], ['supplies', fx.add.supplies + fx.bad.supplies], ['guard', fx.add.guard], ['repair', fx.add.repair], ['mats', fx.add.mats], ['stress', fx.bad.stress], ['risk', fx.bad.risk]].forEach(function (t) {
        if (Math.abs(t[1]) > 0.001) tot.push((t[1] > 0 ? '+' : '') + Math.round(t[1] * 100) + '% ' + E.STAT_NAMES[t[0]]);
      });
      h += '<div class="card"><b>Fitted parts</b> <span class="muted small">' + S.ws.parts.length + '</span><div class="small" style="margin-top:4px">' + tot.join(' \u00b7 ') + '</div><div class="tags">' + tags + '</div></div>';
    }
    return h;
  }
  // ---------- v0.3.9: the Console (scoop crank, Overclock lever and heat dial, orbit slider) ----------
  function orbitAim() { return sel.orbit === null || sel.orbit === undefined ? S.orbit : sel.orbit; }
  function needleVal(k) {
    if (k === 'heat') return Math.min(1, S.oc.heat / E.OC.max);
    var r = E.ratesAt(S, orbitAim());                    // hull stress against repair: the middle is break-even
    return r.drain / (r.drain + r.repair);
  }
  function dial(key, redFrom) {
    var a = Math.PI * (1 - redFrom), x = (50 + 40 * Math.cos(a)).toFixed(1), y = (50 - 40 * Math.sin(a)).toFixed(1);
    return '<svg class="dial" viewBox="0 0 100 58" aria-hidden="true"><path class="d0" d="M10 50A40 40 0 0 1 90 50"/><path class="d1" d="M' + x + ' ' + y + 'A40 40 0 0 1 90 50"/>' +
      '<line class="nd" data-needle="' + key + '" x1="50" y1="50" x2="50" y2="16"/><circle cx="50" cy="50" r="4"/></svg>';
  }
  function pConsole() {
    var on = !!S.oc.sys, pos = on ? (S.oc.push ? 2 : 1) : 0, sys = S.oc.sys || sel.oc;
    var h = '<div class="card oc console"><b>Console</b> <span class="muted small">finger, pen, mouse or keys</span><div class="cgrid">';
    h += '<div class="cbox"><button type="button" class="crank" data-crank data-f="crank" aria-label="Scoop crank. Hold, turn, or press Space to charge the next overclock.">' +
      '<svg viewBox="0 0 100 100" aria-hidden="true"><g class="wheel" style="transform:rotate(' + Math.round(crankDeg) + 'deg)"><circle class="rim" cx="50" cy="50" r="38"/>' +
      '<path class="spoke" d="M50 12V88M12 50H88"/><circle class="knob" cx="50" cy="12" r="9"/></g><circle class="hub" cx="50" cy="50" r="8"/></svg></button>' +
      '<div class="bar heat"><i data-bar="crank"></i></div><div class="small" data-bind="crank"></div></div>';
    h += '<div class="cbox">' + dial('heat', 100 / E.OC.max) + '<div class="small muted">Overclock heat</div><div class="small" data-bind="oct"></div></div></div>';
    h += '<div class="chips" role="group" aria-label="System to overclock">' + E.OC_SYS.map(function (k) {
      return '<button class="pick mini' + (sys === k ? ' on' : '') + '" data-act="ocsys" data-id="' + k + '" data-f="oc-' + k + '" aria-pressed="' + (sys === k) + '"' + (on ? ' disabled' : '') + '>' + k.charAt(0).toUpperCase() + k.slice(1) + '</button>';
    }).join('') + '</div>';
    h += '<span class="slide"><input type="range" class="lever" min="0" max="2" step="1" value="' + pos + '" data-lever data-f="lever" data-can="lever" aria-label="Overclock lever" aria-valuetext="' + ['Off', 'On', 'Push past the limit'][pos] + '"></span>' +
      '<div class="marks small muted" aria-hidden="true"><span>Off</span><span>On</span><span>Push</span></div>' +
      (S.oc.push ? '<div class="small" style="color:var(--warn);margin-top:4px">Past 100 heat: \u00d72, rising hull stress, and a breach at 150.</div>' : '');
    return h + pAddons() + '</div>';
  }
  // ---------- v0.3.9.3c: Console add-ons ----------
  var HELP = {
    crank: 'Hold or turn to charge. A full charge makes the next overclock run longer. S Pen: press harder to go faster.',
    lever: 'Off, On, or Push past the limit.', orbit: 'Slide to preview an orbit, then press the button to move.',
    repair: 'Hold to patch the hull with supplies. S Pen: press harder to go faster.',
    vent: 'Stops the overclock and cools it 3 times faster.', ping: 'Finds a little scrap, or a signal. Recharges in 15 minutes.',
    night: 'Tired crew recover faster. Energy -4%.', alert: 'Trips launched while on: risk -4 points, loot -8%.',
    cover: 'Lift the safety cover first.', fire: 'One flip sends every free rail, each with its last trip, lead and kits. A rail that cannot go is skipped and says why.',
    dial: 'Turn until the signal is strongest, then lock on. Pays research. Only the colour game builds your streak.',
    intercom: 'Asks the crew for the most useful next move.', cat: 'A button for the cats. It does nothing.'
  };
  var coverAt = 0, coverT = 0, dialV = 50, dialWas = false, icom = null, catN = 0, conHelp = false, swMsg = '', swT = 0;
  var CAT = ['Nothing happens.', 'Still nothing.', 'Nami approves. Nothing happens.', 'Jinx was not consulted. Nothing happens.'];
  function helpLine(k) { return conHelp ? '<div class="chelp small muted">' + HELP[k] + '</div>' : ''; }
  function sw(k, label, on) {
    return '<div><button type="button" class="pick csw' + (on ? ' on' : '') + '" data-act="sw" data-id="' + k + '" data-f="sw-' + k + '" data-help="' + k + '" aria-pressed="' + on + '"><i class="lamp ' + k + '"></i>' + label + '</button>' + helpLine(k) + '</div>';
  }
  function pickLead() {      // shared by the trip card and the launch switch: keep the chosen lead if home, else the first one that is
    var home = E.CREW_IDS.filter(function (id) { return E.crewHome(S, id) && !E.leadBlock(S, id); });
    if (!sel.lead || home.indexOf(sel.lead) < 0) sel.lead = home[0] || null;
    return home;
  }
  function pAddons() {
    pickLead();
    var open = coverAt > Date.now();
    var h = '<div class="addons"><div class="cgrid">' +
      '<div><button type="button" class="btn alt cbtn holdr" data-repair data-f="repair" data-help="repair">Hold to repair</button><div class="bar heat"><i data-bar="hull"></i></div><div class="small" data-bind="rephold"></div>' + helpLine('repair') + '</div>' +
      '<div><button type="button" class="btn alt cbtn" data-act="vent" data-f="vent" data-can="vent" data-help="vent">Vent valve</button><div class="small" data-bind="vent"></div>' + helpLine('vent') + '</div>' +
      sw('night', 'Night lights', S.con.night) + sw('alert', 'Red alert', S.con.alert) + '</div>';
    h += '<div class="csec"><b class="small">Radio dial</b><div class="bar sig"><i data-bar="dial"></i></div>' +
      '<span class="slide"><input type="range" class="tuner" min="0" max="100" step="1" value="' + dialV + '" data-dial data-f="dial" data-help="dial" aria-label="Radio tuning dial"></span>' +
      '<div class="small" data-bind="dial"></div><button type="button" class="btn alt cbtn" data-act="diallock" data-f="diallock" data-can="diallock" data-help="dial">Lock on</button>' + helpLine('dial') + '</div>';
    h += '<div class="csec"><b class="small">Launch switch</b> <span class="small muted">all free rails</span><div class="small muted swplan" data-bind="swplan"></div><div class="lswitch">' +
      '<button type="button" class="cover' + (open ? ' open' : '') + '" data-act="cover" data-f="cover" data-help="cover" aria-pressed="' + open + '">' + (open ? 'Cover up' : 'Safety cover') + '</button>' +
      '<button type="button" class="fire" data-act="fire" data-f="fire" data-can="fire" data-help="fire">LAUNCH</button></div>' + (swMsg ? '<div class="small swmsg" role="status">' + esc(swMsg) + '</div>' : '') + helpLine('cover') + helpLine('fire') + '</div>';
    h += '<div class="csec"><div class="cgrid">' +
      '<div><button type="button" class="btn alt cbtn" data-act="ping" data-f="ping" data-can="ping" data-help="ping" data-bind="ping"></button>' + helpLine('ping') + '</div>' +
      '<div><button type="button" class="btn alt cbtn" data-act="intercom" data-f="intercom" data-help="intercom">Intercom</button>' + helpLine('intercom') + '</div></div>' +
      (icom ? '<div class="icom small" role="status"><b>' + icom.who + ':</b> ' + esc(icom.text) + (icom.go && !isWide() ? ' <button type="button" class="pick mini" data-act="icgo">Show me</button>' : '') + '</div>' : '') + '</div>';
    h += '<div class="csec crow"><button type="button" class="catbtn" data-act="catbtn" data-f="catbtn" data-help="cat" aria-label="Cat button">\ud83d\udc3e</button>' +
      '<button type="button" class="pick mini" data-act="conhelp" data-f="conhelp" aria-pressed="' + conHelp + '">' + (conHelp ? 'Hide help' : 'What do these do?') + '</button></div>' + helpLine('cat') +
      (conHelp ? '<div class="small muted chelp"><b>Crank:</b> ' + HELP.crank + '<br><b>Lever:</b> ' + HELP.lever + '<br><b>Orbit:</b> ' + HELP.orbit + '</div>' : '');
    return h + '</div>';
  }
  // v0.3.9.3e: accidental touches. A finger or pen that moves, turns into a scroll, or only stops a fling does nothing.
  // These listeners are registered before the hold, repair and crank ones on purpose.
  var tap = { x: 0, y: 0, dead: false }, pressWait = null, fling = false, flingAt = 0, SLOP = 12, PRESS_MS = 180;
  function pendDrop() { if (pressWait) { clearTimeout(pressWait.t); pressWait = null; } }
  // Hold buttons wait a moment before the first action with touch or pen. A quick tap acts on release. A mouse acts at once.
  function press(ev, start) {
    pendDrop();
    if (ev.pointerType === 'mouse') { start(); return; }
    if (tap.dead) return;
    pressWait = { pid: ev.pointerId, start: start, t: setTimeout(function () { pressWait = null; start(); }, PRESS_MS) };
  }
  document.addEventListener('pointerdown', function (ev) {
    var soft = ev.pointerType !== 'mouse';
    tap = { x: ev.clientX, y: ev.clientY, dead: soft && fling && Date.now() - flingAt < 100 };
  }, true);
  document.addEventListener('pointermove', function (ev) {
    if (ev.pointerType === 'mouse' || !ev.buttons || Math.abs(ev.clientX - tap.x) + Math.abs(ev.clientY - tap.y) <= SLOP) return;
    tap.dead = true; pendDrop();
  }, true);
  document.addEventListener('pointerup', function (ev) {
    if (!pressWait || ev.pointerId !== pressWait.pid) return;
    var p = pressWait; pendDrop();
    if (!tap.dead) p.start();                          // the stop listeners below end it right after, so this is one action
  }, true);
  document.addEventListener('pointercancel', function (ev) {
    pendDrop(); if (ev.pointerType !== 'mouse') { tap.dead = true; fling = true; flingAt = Date.now(); }
  }, true);
  document.addEventListener('scroll', function () {
    if (!fling) return;
    if (Date.now() - flingAt < 200) flingAt = Date.now(); else fling = false;
  }, true);
  document.addEventListener('click', function (ev) {   // keyboard and scripted clicks have detail 0 and always pass
    if (ev.detail !== 0 && tap.dead) { ev.stopPropagation(); ev.preventDefault(); }
  }, true);

  // Sliders and the lever on a touch screen (style.css turns off the input's own touch there): only a drag that starts on the handle moves them.
  var slide = null, THUMB = 30, REACH = 30;
  function slideVal(x) {
    var i = slide.input, b = i.getBoundingClientRect(), min = +i.min, max = +i.max;
    return Math.round(min + Math.max(0, Math.min(1, (x - b.left - THUMB / 2) / (b.width - THUMB))) * (max - min));
  }
  function slideSet(v) {
    if (+slide.input.value === v) return;
    slide.input.value = v; slide.input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  document.addEventListener('pointerdown', function (ev) {
    if (!ev.target.classList || !ev.target.classList.contains('slide') || ev.button > 0) return;
    var i = ev.target.firstElementChild; if (!i || i.disabled) return;
    var b = i.getBoundingClientRect(), hx = b.left + THUMB / 2 + (i.value - i.min) / (i.max - i.min) * (b.width - THUMB);
    var mouse = ev.pointerType === 'mouse';
    if (!mouse && Math.abs(ev.clientX - hx) > REACH) return;           // a brush on the track
    grab = true;
    slide = { pid: ev.pointerId, input: i, from: +i.value, x: ev.clientX, off: mouse ? 0 : ev.clientX - hx, live: mouse };
    try { ev.target.setPointerCapture(ev.pointerId); } catch (e) {}
    if (mouse) slideSet(slideVal(ev.clientX));
  });
  document.addEventListener('pointermove', function (ev) {
    if (!slide || ev.pointerId !== slide.pid) return;
    if (!slide.live && Math.abs(ev.clientX - slide.x) < 6) return;
    slide.live = true; slideSet(slideVal(ev.clientX - slide.off));
  });
  function slideEnd(ev) {
    if (!slide || ev.pointerId !== slide.pid) return;
    if (ev.type === 'pointercancel') slideSet(slide.from);             // it became a scroll: put it back
    var s = slide; slide = null;
    if (+s.input.value !== s.from) s.input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  document.addEventListener('pointerup', slideEnd);
  document.addEventListener('pointercancel', slideEnd);

  // S Pen: a harder press goes faster (1x to 2x). Fingers and mice report no useful pressure, so they stay at 1x.
  function penMult(ev) { return ev.pointerType === 'pen' && ev.pressure > 0 ? 1 + Math.min(1, ev.pressure) : 1; }
  // Hold to repair
  var rep = null;
  function repairStep(amt) {
    var r = E.handRepair(S, amt);
    if (!r.ok) { toast(r.msg); repairStop(); return; }
    nextCache = null; refresh();
  }
  function repairStop() {
    if (!rep) return;
    clearInterval(rep.timer); if (rep.el) rep.el.classList.remove('held'); rep = null; save(true);
  }
  document.addEventListener('pointerdown', function (ev) {
    var t = ev.target.closest ? ev.target.closest('[data-repair],[data-dial]') : null;
    if (!t || ev.button > 0) return;
    grab = true;
    if (!t.hasAttribute('data-repair')) return;
    if (ev.pointerType === 'mouse') ev.preventDefault();
    repairStop();
    var pid = ev.pointerId, m = penMult(ev);
    press(ev, function () {
      rep = { pid: pid, el: t, m: m }; t.classList.add('held');
      try { t.setPointerCapture(pid); } catch (e) {}
      rep.timer = setInterval(function () { if (rep) repairStep(E.CON.repair / 10 * rep.m); }, 100);
      buzz(); repairStep(E.CON.repair / 10 * rep.m);
    });
  });
  document.addEventListener('pointermove', function (ev) {
    if (crankH && ev.pointerId === crankH.pid) crankH.m = penMult(ev);
    if (!rep || ev.pointerId !== rep.pid) return;
    rep.m = penMult(ev);
    var b = rep.el.getBoundingClientRect();
    if (ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom) repairStop();     // slide off to stop
  });
  document.addEventListener('keydown', function (ev) {
    if (!ev.target.hasAttribute || !ev.target.hasAttribute('data-repair') || [' ', 'Enter'].indexOf(ev.key) < 0) return;
    ev.preventDefault(); repairStep(2); save(false);
  });
  document.addEventListener('contextmenu', function (ev) { if (ev.target.closest && ev.target.closest('.addons')) ev.preventDefault(); });
  document.addEventListener('input', function (ev) {
    if (!ev.target.hasAttribute || !ev.target.hasAttribute('data-dial')) return;
    dialV = +ev.target.value;
    var lk = E.dialLocked(S, dialV); if (lk && !dialWas) buzz(); dialWas = lk;
    refresh();
  });
  // Hover (S Pen or mouse) says what a control does. Fingers get the same words from "What do these do?".
  var hov = null, hovT = 0;
  function hovHide() { clearTimeout(hovT); hov = null; var t = $('hov'); if (t) t.classList.remove('show'); }
  document.addEventListener('pointerover', function (ev) {
    if (ev.pointerType === 'touch' || ev.buttons) return;
    var el = ev.target.classList && ev.target.classList.contains('slide') ? ev.target.firstElementChild : ev.target.closest ? ev.target.closest('[data-help],[data-crank],[data-lever],[data-orbit]') : null;
    if (!el) { hovHide(); return; }
    var k = el.getAttribute('data-help') || (el.hasAttribute('data-crank') ? 'crank' : el.hasAttribute('data-lever') ? 'lever' : 'orbit');
    if (hov === k) return;
    hovHide(); hov = k;
    hovT = setTimeout(function () {
      var t = $('hov'); if (!t) { t = document.createElement('div'); t.id = 'hov'; t.setAttribute('role', 'tooltip'); document.body.appendChild(t); }
      var z = +getComputedStyle(document.body).zoom || 1, b = el.getBoundingClientRect();
      if (!el.isConnected) return;
      t.textContent = HELP[k]; t.classList.add('show');
      var w = t.offsetWidth, th = t.offsetHeight, x = Math.max(6, Math.min(b.left / z, window.innerWidth / z - w - 6)), y = b.top / z - th - 8;
      t.style.left = x + 'px'; t.style.top = (y < 6 ? b.bottom / z + 8 : y) + 'px';
    }, 250);
  });
  document.addEventListener('pointerdown', hovHide, true);
  document.addEventListener('scroll', hovHide, true);
  function pullLever(v) {
    var r;
    if (v === 0) r = S.oc.sys ? E.ocStop(S) : null;
    else if (!S.oc.sys) { r = E.ocStart(S, sel.oc); if (r.ok && v === 2) r = E.ocPush(S); if (r.ok) buzz(); }
    else if ((v === 2) !== S.oc.push) r = E.ocPush(S);
    if (r && r.msg) toast(r.msg);
    rdCache.t = 0; nextCache = null; save(true); render();
  }

  // The crank: hold to charge (10 s to full), or turn it (5 turns to full). Pointer events, so pen, touch and mouse act the same.
  var crankH = null, crankDeg = 0, grab = false;
  function crankAdd(amt) { E.crank(S, amt); refresh(); }
  function crankSpin(deg) {
    if (milePlain()) return;
    crankDeg = (crankDeg + deg) % 360;
    var w = document.querySelectorAll('.crank .wheel'); for (var i = 0; i < w.length; i++) w[i].style.transform = 'rotate(' + crankDeg.toFixed(0) + 'deg)';
  }
  function angleAt(ev) { return Math.atan2(ev.clientY - crankH.cy, ev.clientX - crankH.cx) * 180 / Math.PI; }
  function crankStop() {
    if (!crankH) return;
    clearInterval(crankH.timer); crankH = null; save(true);
  }
  document.addEventListener('pointerdown', function (ev) {
    var t = ev.target.closest ? ev.target.closest('[data-crank],[data-lever],[data-orbit]') : null;
    if (!t || ev.button > 0) return;
    grab = true;                                                  // no re-render under a finger or pen
    if (!t.hasAttribute('data-crank')) return;
    ev.preventDefault(); crankStop();
    var b = t.getBoundingClientRect();
    crankH = { pid: ev.pointerId, cx: b.left + b.width / 2, cy: b.top + b.height / 2, m: penMult(ev) };
    crankH.a = angleAt(ev);
    crankH.timer = setInterval(function () { crankAdd(0.01 * crankH.m); crankSpin(6 * crankH.m); }, 100);
    try { t.setPointerCapture(ev.pointerId); } catch (e) {}
    try { t.focus({ preventScroll: true }); } catch (e) {}
    crankAdd(0.02);
  });
  document.addEventListener('pointermove', function (ev) {
    if (!crankH || ev.pointerId !== crankH.pid) return;
    var a = angleAt(ev), d = a - crankH.a; if (d > 180) d -= 360; if (d < -180) d += 360;
    crankH.a = a;
    if (Math.abs(d) < 90) { crankAdd(Math.abs(d) / 1800 * crankH.m); crankSpin(d); }      // a jump across the hub does not count
  });
  function letGo() { crankStop(); repairStop(); setTimeout(function () { grab = false; }, 0); }  // after the range input has sent its change
  ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, letGo, true); });
  window.addEventListener('blur', letGo);
  document.addEventListener('keydown', function (ev) {
    if (!ev.target.hasAttribute || !ev.target.hasAttribute('data-crank')) return;
    if ([' ', 'Enter', 'ArrowRight', 'ArrowUp'].indexOf(ev.key) < 0) return;
    ev.preventDefault(); crankAdd(0.03); crankSpin(18); save(false);
  });
  document.addEventListener('contextmenu', function (ev) { if (ev.target.closest && ev.target.closest('[data-crank]')) ev.preventDefault(); });
  document.addEventListener('input', function (ev) {
    if (ev.target.hasAttribute && ev.target.hasAttribute('data-orbit')) { sel.orbit = +ev.target.value; refresh(); }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.hasAttribute && ev.target.hasAttribute('data-lever')) pullLever(+ev.target.value);
  });

  function bonusPct(v) { return '+' + (Math.round(v * 1000) / 10) + '%'; }
  function wxTag(k) { return k ? ' <span class="tag wxtag ' + k + '">' + (k === 'flare' ? 'disk flare' : 'tidal swell') + '</span>' : ''; }      // v0.3.11: sent during space weather
  // v0.3.9.1: the radio card (signals on demand)
  var sigShown = -1, sigShownAt = 0;
  var SIG_FROM = { debris: 'Debris Field', ring: 'Photon Ring', skirt: 'The Skirt' };
  function sigCard() {
    if (!E.sigOpen(S)) return '';
    var c = S.sig.cur, h = '';
    if (c && sigShown !== c.n) { sigShown = c.n; sigShownAt = Date.now(); }
    var tuning = c && Date.now() - sigShownAt < 1600;
    h += '<div class="card radio' + (c ? ' ' + c.src : '') + (tuning ? ' tuning' : '') + '"><b>Radio</b>';
    if (c) {
      h += ' <span class="tag">' + SIG_FROM[c.src] + '</span>' + wxTag(c.wx) + '<div class="log' + (c.wx ? ' wx-' + c.wx : '') + '">' + esc(c.text) + '</div>';
      h += dg && dg.sid === 0 && dg.idx === c.n ? pDecode() : '<button class="btn slim go" data-act="dgopen" data-id="0" data-i="' + c.n + '">Tune in</button>';
      h += '<div class="muted small" data-bind="sigpay"></div>';
    } else h += '<div class="muted small">Quiet for now. Signals turn up now and then, or go looking for one.</div>';
    return h + '<button class="btn alt" data-act="siglisten" data-can="siglisten" data-bind="sigcool"></button></div>';
  }

  function pExperiments() {
    if (!S.flags.xpIntro && !S.xp.active.length && !Object.keys(S.xp.done).length) return '';
    var h = '<h2>Faculty experiments</h2>', any = false;
    S.xp.active.forEach(function (a) {
      var x = E.XP[a.id]; any = true;
      h += '<div class="card"><div class="row"><div><b>' + x.name + '</b><div class="muted small">Running. It keeps going while the app is closed.</div></div><div class="right small muted" data-bind="xpt:' + a.id + '"></div></div>' +
        '<div class="bar"><i data-bar="xp:' + a.id + '"></i></div><div class="muted small" style="margin-top:6px">' + (x.unlock ? E.unlockText(x.unlock) : x.gain) + '</div></div>';
    });
    var open = E.XP_IDS.filter(function (id) { return E.xpVisible(S, id); });
    open.sort(function (a, b) { return (S.xp.done[a] ? 1 : 0) - (S.xp.done[b] ? 1 : 0); });      // new experiments first
    open.forEach(function (id) {
      var x = E.XP[id], lv = S.xp.done[id], n, k, short, more, btn; any = true;
      if (lv) {
        n = E.xpLv(S, id); k = E.XPL[id];
        short = 'level ' + (n + 1) + ' \u00b7 ' + fmtTime(E.xpDuration(S, id));
        more = 'Level ' + (n + 2) + ': ' + k.label + ' ' + bonusPct(E.xpBonusAt(id, n)) + ' \u2192 <b>' + bonusPct(E.xpBonusAt(id, n + 1)) + '</b>';
        btn = '<button class="btn slim" data-act="xpstart" data-id="' + id + '" data-can="xp:' + id + '" data-bind="xpcost:' + id + '"></button>';
      } else {
        short = fmtTime(E.xpDuration(S, id)) + ' \u00b7 ' + (x.unlock ? E.unlockText(x.unlock) : x.gain);
        more = x.blurb;
        btn = '<button class="btn slim" data-act="xpstart" data-id="' + id + '" data-can="xp:' + id + '">Start \u00b7 ' + costH(x.cost) + '</button>';
      }
      h += '<div class="card xline' + (lv ? ' xplv' : '') + '"><button type="button" class="xname" data-act="xpinfo" data-id="' + id + '" aria-expanded="' + (xpOpen === id) + '"><b>' + x.name + '</b><span class="small muted">' + short + '</span></button>' + btn +
        (xpOpen === id ? '<div class="muted small xmore">' + more + '</div>' : '') + '</div>';
    });
    var done = E.XP_IDS.filter(function (id) { return S.xp.done[id]; });
    if (!any && !done.length) h += '<div class="card muted small">Nothing to test yet.</div>';
    if (S.xp.active.length >= E.xpCap(S)) h += '<div class="muted small" style="margin:4px 2px">The Faculty can run ' + E.xpCap(S) + ' experiment' + (E.xpCap(S) > 1 ? 's' : '') + ' at a time' + (E.xpCap(S) < 2 ? ' (10 labs make room for a second)' : '') + '.</div>';
    if (done.length) h += '<div class="muted small" style="margin:4px 2px">Repeats cost more and take longer each level; the bonus keeps growing, more slowly.</div>';
    return h;
  }

  // ---------- the long game: Deep tab (Ring Observatory + Open Problems) and the stats page ----------
  var KIND_COLOR = { all: '#cfe9ff', energy: '#ffb347', research: '#8b7bff', supplies: '#5fd39a' };
  function etaOf(c) {      // seconds until affordable from income alone (exotic has no income: it comes from trips and events)
    var r = E.rates(S), worst = 0;
    for (var k in c) { var need = c[k] - S.res[k]; if (need <= 1e-9) continue; if (k === 'exotic' || !(r[k] > 0)) return 1e12 + need; worst = Math.max(worst, need / r[k]); }
    return worst;
  }
  function etaText(c) {
    var r = E.rates(S), worst = 0, miss = [];
    for (var k in c) {
      var need = c[k] - S.res[k]; if (need <= 1e-9) continue;
      if (k === 'exotic' || !(r[k] > 0)) { miss.push(fmt(need) + ' more ' + tok(k)); continue; }
      worst = Math.max(worst, need / r[k]);
    }
    if (miss.length) return 'needs ' + miss.join(', ') + (worst > 0 ? ' (and ' + fmtTime(worst) + ' of income)' : '');
    return worst > 0 ? 'ready in ' + fmtTime(worst) : 'ready now';
  }
  function nextUp() {      // the cheapest-to-reach thing across rings, micro-upgrades and problems, so there is always a next step
    var now = Date.now();
    if (nextCache && now - nextCache.t < 200) return nextCache.v;
    var best = null, i, mm = E.microMax(S), pg = E.deepOpen(S) ? E.pinGoal(S) : null;
    if (pg) {       // a pinned goal always wins; it shows its own ETA and progress
      if (pg.k === 'ring') best = { kind: 'ring', pri: 0, label: 'Build the ' + E.ringName(S.obs.rings), cost: E.ringCost(S.obs.rings, S) };
      else if (pg.k === 'micro') best = { kind: 'micro', pri: 2, id: pg.id, label: 'Tune the ' + E.ringName(pg.id) + ' (' + ((S.obs.lv[pg.id] || 0) + 1) + '/' + mm + ')', cost: E.microCost(S, pg.id) };
      else best = { kind: 'op', pri: 1, id: pg.id, label: 'Start ' + (pg.id === 'frontier' ? 'a new question' : E.OP[pg.id].name), cost: E.opCost(S, pg.id) };
      best.pinned = true; best.eta = etaOf(best.cost);
      nextCache = { t: now, v: best };
      return best;
    }
    function consider(o) {
      o.eta = etaOf(o.cost);
      if (!best || o.eta < best.eta - 1e-9 || (Math.abs(o.eta - best.eta) < 1e-9 && (o.pri < best.pri || (o.pri === best.pri && (o.cost.research || 0) < (best.cost.research || 0))))) best = o;
    }
    if (E.deepOpen(S)) {
      consider({ kind: 'ring', pri: 0, label: 'Build the ' + E.ringName(S.obs.rings), cost: E.ringCost(S.obs.rings, S) });
      if (!S.op.active) E.OP_IDS.concat(['frontier']).forEach(function (id) { if (E.opStatus(S, id) === 'open') consider({ kind: 'op', pri: 1, id: id, label: 'Start ' + (id === 'frontier' ? 'a new question' : E.OP[id].name), cost: E.opCost(S, id) }); });
      for (i = 0; i < S.obs.rings; i++) if ((S.obs.lv[i] || 0) < mm) consider({ kind: 'micro', pri: 2, id: i, label: 'Tune the ' + E.ringName(i) + ' (' + ((S.obs.lv[i] || 0) + 1) + '/' + mm + ')', cost: E.microCost(S, i) });
    }
    nextCache = { t: now, v: best };
    return best;
  }
  function ringBonusText() {
    var m = E.ringMults(S);
    return 'Rings give: energy \u00d7' + m.energy.toFixed(2) + ' \u00b7 research \u00d7' + m.research.toFixed(2) + ' \u00b7 supplies \u00d7' + m.supplies.toFixed(2);
  }
  function kindText(i) {
    var w = E.RING.weights[E.ringKind(i)], pw = E.ringPower(S), out = [];
    ['energy', 'research', 'supplies'].forEach(function (k) { if (w[k] > 0.2) out.push('+' + Math.round(w[k] * pw * 100) + '% ' + k); });
    return 'Up to ' + out.join(', ');
  }
  // v0.3.8.4: where the tune-in streak stands and what it is worth (rules in engine.js STREAK).
  function streakText() {
    var n = S.op.streak || 0, k = E.STREAK, a = S.op.active, next = pct(Math.min(n + 1, k.top) * k.step);
    var t = 'Next clean tune-in cuts up to ' + next + ' off the running problem. ';
    if (!a) return t + 'Nothing running right now.';
    var done = a.cut || 0, full = a.end - a.start + done;
    return t + 'This problem so far: ' + Math.round(done / full * 100) + '% off (' + fmtTime(done) + '), limit ' + pct(k.cap) + '.';
  }
  function streakCard() {
    var k = E.STREAK;
    return '<div class="card streak"><b>Tune-in streak: ' + (S.op.streak || 0) + '</b><div class="small" data-bind="streak"></div>' +
      '<div class="muted small">Each step is ' + pct(k.step) + ', up to ' + pct(k.step * k.top) + ' a log. A wrong tap resets it. Tune in on the radio (Trips tab) or a stranded crew\u2019s logs.</div></div>';
  }
  function reqNames(id) {
    var o = E.OP[id], a = o.req.map(function (x) { return E.OP[x].name; });
    if (o.any) a.push('one of ' + o.any.map(function (x) { return E.OP[x].name; }).join(' / '));
    return a.join(' and ');
  }
  function pinBtn(k, id) {
    var on = !!S.pin && S.pin.k === k && (k === 'ring' || S.pin.id === id);
    return '<button class="pinb' + (on ? ' on' : '') + '" data-act="pin" data-k="' + k + '"' + (id !== undefined ? ' data-id="' + id + '"' : '') + ' aria-pressed="' + on + '" aria-label="' + (on ? 'Unpin this goal' : 'Pin this goal') + '">' + (on ? '\u2605' : '\u2606') + '</button>';
  }
  function foldBtn(key, label, n) {
    var f = S.set.fold[key];
    return '<button class="foldb" data-act="fold" data-id="' + key + '" aria-expanded="' + !f + '">' + (f ? '\u25b8 ' : '\u25be ') + label + ' (' + n + ')</button>';
  }
  function pRings() {
    var n = S.obs.rings, mm = E.microMax(S), h = '<h2>Ring Observatory</h2>';
    h += '<div class="card"><div class="row"><div><b>' + n + ' ring' + (n === 1 ? '' : 's') + ' built</b><div class="muted small">Permanent bonuses. Each one is added to the scene around the hole.</div></div></div><div class="small" style="margin-top:6px" data-bind="ringb"></div></div>';
    h += '<div class="card"><div class="row"><div><b>' + esc(E.ringName(n)) + '</b> <span class="tag">tier ' + (n + 1) + '</span> ' + pinBtn('ring') + '<div class="muted small">' + kindText(n) + '</div></div></div>' +
      '<button class="btn go" data-act="ring" data-can="ring">Build \u00b7 ' + costH(E.ringCost(n, S)) + '</button><div class="small muted" style="margin-top:6px" data-bind="eta:ring"></div></div>';
    if (n) {
      h += '<div class="muted small" style="margin:8px 2px 0">Tune each ring up to ' + mm + ' times. Small, cheap, permanent.</div>';
      var idxs = [], tunedN = 0, i;
      for (i = n - 1; i >= 0; i--) { if ((S.obs.lv[i] || 0) >= mm) tunedN++; if (!(S.set.fold.tuned && (S.obs.lv[i] || 0) >= mm)) idxs.push(i); }
      if (tunedN) h += foldBtn('tuned', 'Tuned rings', tunedN);
      var shownIdx = showAllRings ? idxs : idxs.slice(0, 3);
      shownIdx.forEach(function (i) {
        var lv = S.obs.lv[i] || 0, k = E.ringKind(i);
        h += '<div class="card ringrow"><div class="row"><div><span class="dot" style="background:' + KIND_COLOR[k] + '"></span><b>' + esc(E.ringName(i)) + '</b> <span class="muted small" data-bind="mlv:' + i + '"></span>' +
          (lv >= mm ? ' <span class="tag good">tuned</span>' : ' ' + pinBtn('micro', i) + '<div class="muted small" data-bind="eta:micro:' + i + '"></div>') + '</div>' +
          (lv >= mm ? '' : '<button class="btn slim alt holdable" data-act="micro" data-hold="1" data-id="' + i + '" data-can="micro:' + i + '" data-bind="mcost:' + i + '"></button>') + '</div></div>';
      });
      if (idxs.length > 3) h += '<button class="btn alt" data-act="allrings">' + (showAllRings ? 'Show fewer rings' : 'Show all ' + idxs.length + ' rings') + '</button>';
    }
    return h;
  }
  function pProblems() {
    var h = '<h2>Open Problems</h2><div class="muted small" style="margin:0 2px 8px">The Faculty\'s big questions. Some answers close others: you are choosing what kind of station this is. Timers keep running while the app is closed.</div>';
    h += streakCard();
    var a = S.op.active, solved = [], i, id;
    if (a) {
      var nm = a.id === 'frontier' ? 'A new question' : E.OP[a.id].name;
      h += '<div class="card"><div class="row"><div><b>' + esc(nm) + '</b><div class="muted small">The Faculty is working on it.</div></div><div class="right small muted" data-bind="opt"></div></div><div class="bar"><i data-bar="op"></i></div></div>';
    }
    var locked = '', closed = '';
    for (i = 0; i < E.OP_IDS.length; i++) {
      id = E.OP_IDS[i];
      var st = E.opStatus(S, id), o = E.OP[id];
      if (st === 'solved') solved.push(id);
      else if (st === 'open') h += '<div class="card"><b>' + esc(o.name) + '</b> ' + pinBtn('op', id) + '<div class="small">' + esc(o.perk) + '</div><div class="muted small">' + esc(o.blurb) + '</div>' +
        '<div class="small" style="margin-top:4px">Takes ' + fmtTime(E.opDuration(S, id)) + '</div><button class="btn" data-act="opstart" data-id="' + id + '" data-can="op:' + id + '">Start \u00b7 ' + costH(E.opCost(S, id)) + '</button><div class="small muted" style="margin-top:6px" data-bind="eta:op:' + id + '"></div></div>';
      else if (st === 'locked') locked += '<div class="muted small dim">\u25cb ' + esc(o.name) + ' \u2014 needs ' + esc(reqNames(id)) + '</div>';
      else if (st === 'closed') closed += '<div class="muted small dim">\u2715 ' + esc(o.name) + ' \u2014 closed by ' + esc(E.OP[E.opClosedBy(S, id)].name) + '</div>';
    }
    var fs = E.opStatus(S, 'frontier');
    if (fs === 'open') h += '<div class="card"><b>A new question</b> <span class="muted small">\u00d7' + S.op.frontier + ' answered</span> ' + pinBtn('op', 'frontier') + '<div class="small">Rings 3% stronger per answer (softcapped). Never runs out.</div><div class="muted small">The Faculty keeps asking. The answers keep being a little worse than the questions.</div>' +
      '<div class="small" style="margin-top:4px">Takes ' + fmtTime(E.opDuration(S, 'frontier')) + '</div><button class="btn" data-act="opstart" data-id="frontier" data-can="op:frontier">Start \u00b7 ' + costH(E.opCost(S, 'frontier')) + '</button><div class="small muted" style="margin-top:6px" data-bind="eta:op:frontier"></div></div>';
    else if (fs === 'locked') locked += '<div class="muted small dim">\u25cb A new question \u2014 after ' + E.FRONTIER.need + ' problems are solved</div>';
    if (locked || closed) h += '<div class="card dimcard">' + locked + closed + '</div>';
    if (solved.length) {
      h += '<h2>Solved</h2>' + foldBtn('solved', 'Solved problems', solved.length);
      if (!S.set.fold.solved) solved.forEach(function (sid) { var o = E.OP[sid]; h += '<div class="card"><b>' + esc(o.name) + '</b> <span class="tag good">solved</span><div class="small">' + esc(o.perk.split('. ')[0].replace(/\.$/, '') + '.') + '</div><div class="muted small" style="font-style:italic;margin-top:4px">The Faculty: \u201c' + esc(o.line) + '\u201d</div></div>'; });
    }
    return h;
  }
  // ---------- v0.4.0 Echoes: the fall-in card and shop (Deep tab) ----------
  function echoLine() {
    var g = E.echoGain(S);
    return 'You would get ' + g.total + ' Echoes: ' + g.rings + ' rings, ' + g.problems + ' problems, ' + g.workshop + ' Workshop, ' + g.materials + ' materials' + (g.edge ? ', ' + g.edge + ' from the last orbit' : '') + (g.chal ? ', ' + g.chal + ' from the challenge' : '') + '.';
  }
  function pFall() {
    if (!E.fallShows(S)) return '';
    var m = S.meta, why = E.fallWhy(S), h = '<h2>Fall in</h2><div class="card">';
    if (m.runs) h += '<div><b>' + m.bank + ' Echoes</b> <span class="muted small">\u00b7 fallen ' + m.runs + ' time' + (m.runs > 1 ? 's' : '') + '</span></div>';
    if (S.obs.rings >= E.FALL.rings) h += '<div class="small" data-bind="echo"></div><div class="muted small" style="margin-top:4px">Start over with Echoes. Waiting longer earns more. After a fall your first five rings cost half.</div>';
    else h += '<div class="muted small">Build ring ' + E.FALL.rings + ' again to fall deeper.</div>';
    if (S.obs.rings >= E.FALL.rings) {
      h += '<div class="muted small" style="margin-top:6px"><b>Kept:</b> Echoes, mastery, bonds, relics, places, diary, the other log, stats, settings. <b>Reset:</b> resources, modules, rings, Workshop, orbit, experiments, Open Problems.</div>';
      if (m.shop.part && S.ws.parts.length) {
        var kp = E.keptPart(S), shown = S.ws.parts.map(function (p, i) { return i; }).sort(function (a, b) { return (b === kp) - (a === kp) || S.ws.parts[b].v - S.ws.parts[a].v; }).slice(0, 6);
        h += '<div class="small" style="margin-top:8px"><b>Part you keep</b></div><div class="chips">' + shown.map(function (i) {
          var p = S.ws.parts[i]; return '<button class="pick mini' + (i === kp ? ' on' : '') + '" data-act="keeppart" data-id="' + i + '" aria-pressed="' + (i === kp) + '">' + esc(E.PARTS[p.k].name + ' +' + p.v + '%') + '</button>'; }).join('') + '</div>';
      }
      if (m.shop.perk && E.carryOptions(S).length) {
        var cp = E.carryPick(S);
        h += '<div class="small" style="margin-top:8px"><b>Answer you keep</b></div><div class="chips">' + E.carryOptions(S).map(function (id) {
          return '<button class="pick mini' + (id === cp ? ' on' : '') + '" data-act="keepperk" data-id="' + id + '" aria-pressed="' + (id === cp) + '">' + esc(E.OP[id].name) + '</button>'; }).join('') + '</div>';
      }
      h += why ? '<div class="small" style="margin-top:8px">' + why + '</div>' :
        '<button type="button" class="btn go fallbtn" data-fall="1" data-f="fall"><i></i><span>Hold to fall in</span></button>';
    }
    h += '</div>';
    if (m.runs) h += '<div class="card"><b>Echo shop</b>' + E.ECHO_IDS.map(function (id) {
      var x = E.ECHO[id], c = E.echoCost(S, id), n = m.shop[id] || 0;
      return '<div class="row" style="margin-top:8px"><div><b class="small">' + x.name + '</b>' + (n && x.max > 1 ? ' <span class="tag">\u00d7' + n + '</span>' : '') + '<div class="muted small">' + x.text + (id === 'perk' && m.carry ? ' Keeping now: ' + esc(E.OP[m.carry].name) + '.' : '') + '</div></div>' +
        (c === null ? '<span class="tag good">yours</span>' : '<button class="btn slim" data-act="echo" data-id="' + id + '"' + (m.bank < c ? ' disabled' : '') + '>' + c + ' Echoes</button>') + '</div>';
    }).join('') + '</div>';
    return h;
  }
  // ---------- v0.4.1: choose your signal (a screen after a fall; waits if closed) ----------
  var chalOn = false;
  function signalHtml() {
    if (!E.signalPending(S) || fallAnim) return '';
    var o = E.signalOffer(S), m = S.meta, h = '';
    h += '<div id="signalfx" role="dialog" aria-modal="true" aria-label="Choose your signal"><div class="sigbox"><h2>Choose your signal</h2>' +
      '<div class="small muted">' + (o.late ? 'This one arrived late, for the run you are on. Pick one twist.' : 'Nix: "Three of them, all yours. Pick the one you can live with."') + ' It lasts until you fall again.</div>';
    h += o.twists.map(function (id) {
      var t = E.TWIST[id];
      return '<button type="button" class="sigcard" data-act="signal" data-id="' + id + '" data-f="sig-' + id + '"><b>' + t.name + '</b><span class="good">' + t.good + '</span><span class="bad">Catch: ' + t.bad + '</span></button>';
    }).join('');
    if (o.challenge) {
      var c = E.CHAL[o.challenge.id], lv = o.challenge.level;
      h += '<button type="button" class="pick sigchal' + (chalOn ? ' on' : '') + '" data-act="sigchal" data-f="sigchal" aria-pressed="' + chalOn + '"><b>' + (chalOn ? '\u2713 ' : '') + 'Challenge: ' + c.name + (lv > 1 ? ' ' + ['', 'I', 'II', 'III'][lv] : '') + ' \u00b7 +' + Math.round(E.CHAL_PAY * lv * 100) + '% Echoes</b><span class="small">' + c.rules[lv - 1] + ' Optional. Clear it by reaching ring 5 and falling again.</span></button>';
    }
    h += '<div class="sigrow"><button type="button" class="btn slim" data-act="reroll" data-f="reroll"' + (m.bank < o.cost ? ' disabled' : '') + '>Reroll \u00b7 ' + (o.cost ? o.cost + ' Echoes' : 'free') + '</button>' +
      '<button type="button" class="btn slim" data-act="plain" data-f="plain">Plain run</button></div><div class="small muted">You have ' + m.bank + ' Echoes. Playing on two devices? Reload both before picking.</div></div></div>';
    return h;
  }
  function pSignal() {
    var m = S.meta, t = E.TWIST[m.signal], c = m.chal;
    if (!m.runs || (!t && !c)) return '';
    var h = '<div class="card"><b>This run\u2019s signal</b>';
    if (t) h += '<div class="small" style="margin-top:6px"><b>' + t.name + '</b> ' + t.good + ' <span class="muted">Catch: ' + t.bad + '</span></div>';
    if (c) h += '<div class="small" style="margin-top:6px"><b>Challenge: ' + E.CHAL[c.id].name + (c.level > 1 ? ' ' + ['', 'I', 'II', 'III'][c.level] : '') + '</b> ' + E.CHAL[c.id].rules[c.level - 1] + ' <span class="muted">+' + Math.round(E.CHAL_PAY * c.level * 100) + '% Echoes when you fall.</span></div>' +
      '<button type="button" class="btn slim" data-act="dropchal" data-f="dropchal">' + (dropArm > Date.now() ? 'Tap again to drop it' : 'Drop challenge') + '</button>';
    return h + '</div>';
  }
  var dropArm = 0;
  function pDeep() {
    if (!S.flags.deep) return '<div class="card muted">Nothing this deep yet. Bring back some Strangelets and keep the labs running.</div>';
    var nx = nextUp();
    var h = '<div class="card next"><div class="muted small" data-bind="nexthd"></div><div class="small" data-bind="next"></div>' + (nx && nx.pinned ? '<div class="bar"><i data-bar="next"></i></div>' : '') +
      '<button class="btn go" data-act="next" data-can="next">Do it</button></div>';
    if (S.obs.rings) h += '<button class="btn alt" data-act="tuneall" data-can="tuneall">Tune all affordable \u00b7 <span data-bind="tuneall"></span></button>';
    return h + pSignal() + (E.fallWhy(S) ? pRings() + pProblems() + pFall() : pFall() + pRings() + pProblems());
  }
  function fmtLong(sec) {
    sec = Math.max(0, Math.floor(sec));
    var d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    return d ? d + 'd ' + h + 'h ' + m + 'm' : h ? h + 'h ' + m + 'm' : m + 'm';
  }
  function pHelp() {
    return '<button class="btn alt" data-act="tab" data-id="more">Back</button><h2>How to play</h2>' + window.EHTut.guide(S, E).map(function (g) {
      return '<div class="card"><b>' + g[0] + '</b><div class="small">' + g[1] + '</div></div>';
    }).join('') + '<div class="muted small" style="margin:4px 2px">Further pages turn up as you find things.</div>';
  }
  function tipNow() { var t = window.EHTut && E ? window.EHTut.current(S, E) : null; return t && !awayReport && !S.queue.length && !evOpen ? t : null; }
  function renderTip() {
    var el = $('tip'); if (!el) return;
    var t = tipNow(), id = t ? t.id : '';
    if (el.getAttribute('data-tip') !== id) {
      el.setAttribute('data-tip', id);
      el.innerHTML = t ? '<div class="tiphead"><span>Vik</span><b>' + t.title + '</b></div><p>' + t.text + '</p><div class="tipbtns"><button type="button" class="pick mini on" data-act="tutok" data-id="' + id + '">Got it</button><button type="button" class="pick mini" data-act="tutoff">Turn tips off</button></div>' : '';
    }
    document.body.classList.toggle('hastip', !!t);
    document.documentElement.style.setProperty('--tiph', (t ? el.offsetHeight : 0) + 'px');
  }
  function pStats() {       // read-only, everything comes from state that already exists
    var trips = 0; E.DEST_IDS.forEach(function (d) { trips += S.trips[d] || 0; });
    var answered = Math.max(0, S.ev.count - S.ev.missed - (S.ev.pending ? 1 : 0));
    var rows = [['Time played', fmtLong(S.clock)], ['Rings built', String(S.obs.rings)],
      ['Open Problems solved', String(E.opSolvedCount(S)) + (S.op.frontier ? ' +' + S.op.frontier : '')], ['Rescues', String(S.rescues)], ['Tune-in streak', String(S.op.streak || 0)],
      ['Expeditions', String(trips)], ['Events answered', String(answered)], ['Workshop levels', String(S.ws.lv.scoop + S.ws.lv.lens + S.ws.lv.core)], ['Parts fitted', String(S.ws.parts.length)]];
    if (S.meta.runs) rows.push(['Falls', String(S.meta.runs)], ['Echoes earned', String(S.meta.earned)]);
    return '<div class="card statcard"><div class="brand"><b>EVENT HORIZON</b> <span class="muted">v' + E.GAME_VERSION + '</span></div><div class="muted small">Station report</div>' +
      '<div class="stats big">' + rows.map(function (r) { return '<div class="stat"><small>' + r[0] + '</small><b>' + esc(r[1]) + '</b></div>'; }).join('') + '</div>' +
      '<div class="muted small" style="margin-top:10px">Time played counts station time, including time away (up to 12 h per absence).</div></div>' +
      '<button class="btn alt" data-act="tab" data-id="more">Back</button>';
  }

  function fcText(i) {      // v0.4.1.2: will the hull hold there, and if not, for how long
    var f = E.forecast(S, i);
    if (f.holds) return 'hull holds';
    return 'hull fails in ' + fmtTime(f.secs) + (f.over ? ' (past the Frame rating)' : '');
  }
  function pOrbit() {
    var c = E.orbitCost(S), h = '';
    if (S.breach) h += '<div class="card bad"><b>Hull breach.</b> Production is at 30%. Supplies repair the hull; back off to slow the tides.</div>';
    h += '<div class="card"><div class="stats">' +
      '<div class="stat"><small>Distance</small><b data-bind="r"></b></div>' +
      '<div class="stat"><small>Time dilation</small><b data-bind="dil"></b></div>' +
      '<div class="stat"><small>Station yield</small><b data-bind="yield"></b></div>' +
      '<div class="stat"><small>Hull</small><b data-bind="hull"></b></div></div>' +
      '<div class="bar hull"><i data-bar="hull"></i></div>' +
      '<div class="muted small" style="margin-top:6px">Tidal stress <span data-bind="drain"></span> \u00b7 repair <span data-bind="repair"></span> (costs supplies)</div>' +
      (S.breach || S.hull < E.HULLKIT.below ? '<button class="btn go" data-act="hullkit" data-can="hullkit" data-bind="hullkit"></button><div class="muted small">One press: hull +' + E.HULLKIT.heal + '%.</div>' : '') +
      '<div class="ladder">' + E.ORBITS.map(function (r, i) { return '<i class="' + (i < S.orbit ? 'done' : i === S.orbit ? 'now' : '') + '" title="' + r + ' Rs"></i>'; }).join('') + '</div></div>';
    if (E.wsOpen(S)) h += '<div class="card console"><div class="orow first">' + dial('stress', 0.5) + '<div><b class="small">Orbit</b> <span class="small muted">hull stress needle</span><div class="small" data-bind="opre"></div></div></div>' +
      '<span class="slide"><input type="range" class="orbit" min="0" max="' + (E.ORBITS.length - 1) + '" step="1" value="' + orbitAim() + '" data-orbit data-f="orbit" aria-label="Orbit: farther to closer"></span>' +
      '<div class="marks small muted" aria-hidden="true"><span>Farther</span><span>Closer</span></div>' +
      '<button class="btn alt" data-act="orbitset" data-f="oset" data-can="oset" data-bind="oset"></button></div>';
    h += '<div class="muted small" style="margin:4px 2px">Closer orbits run the station deeper in the hole\'s time well: more of the outside universe arrives per station-second. Yield is dilation cubed. The tides get harsher too.</div>';
    if (E.overLv(S)) h += '<div class="card bad small"><b>Past the Frame rating.</b> Repairs cannot keep up: <span data-bind="fcnow"></span>. Holding Repair only buys time. While you are away the station backs out at ' + E.HULL.backAt + '% hull.</div>';
    if (c) h += '<div class="small" style="margin:4px 2px" data-bind="fc"></div>';
    h += c ? '<button class="btn go" data-act="orbit" data-can="orbit">Move closer to ' + E.ORBITS[S.orbit + 1] + ' Rs \u00b7 ' + costH(c) + '</button>' : '<div class="card muted">You are as close as this station can go.</div>';
    h += '<button class="btn alt" data-act="back"' + (S.orbit <= 0 ? ' disabled' : '') + '>Back off one step (free)</button>';
    return h;
  }

  function crewCard(id) {
    var c = S.crew[id], d = E.CREW[id];
    var tagTxt = c.status === 'ready' ? '<span class="tag good">home</span>' : c.status === 'away' ? '<span class="tag">out</span>' : '<span class="tag bad">stranded</span>';
    return '<div class="card"><div class="row"><div><span class="dot" style="background:' + d.color + '"></span><b>' + d.name + '</b> <span class="muted small">' + d.role + '</span>' + tagTxt +
      '<div class="muted small">' + d.blurb + (c.bond ? ' \u00b7 bond: ' + E.CREW[c.bond].name : '') + ' \u00b7 ' + c.trips + ' trips</div></div>' +
      '<div class="right small muted" data-bind="fat:' + id + '"></div></div><div class="bar"><i data-bar="fat:' + id + '"></i></div></div>';
  }

  // ---------- v0.3.8.2: tune in to a radio log (watch the colours, tap them back). Sound is optional and off by default. ----------
  var DGKEY = 'eh_sound_v1';         // this device only, never in the save
  var DGVKEY = 'eh_sound_vol_v1', DGDEF = 50;   // tune-in note volume, percent. 50 = the loudness before v0.3.12.2
  var DGPADS = [['Red', '\u25b2', 262], ['Gold', '\u25cf', 330], ['Green', '\u25a0', 392], ['Blue', '\u25c6', 523]];
  var dg = null, dgT = [], actx = null;
  function soundOn() { try { return localStorage.getItem(DGKEY) === '1'; } catch (e) { return false; } }
  function dgVol() { try { var v = localStorage.getItem(DGVKEY), n = +v; return v === null || !isFinite(n) ? DGDEF : Math.max(0, Math.min(100, n)); } catch (e) { return DGDEF; } }
  function beep(i) {
    var k = dgVol() / DGDEF, peak = 0.12 * k * k;
    if (!soundOn() || !peak || (window.EHHum && window.EHHum.muted())) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (!actx) actx = new AC();
      if (actx.state === 'suspended') actx.resume();
      var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
      o.type = 'sine'; o.frequency.value = DGPADS[i][2];
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 0.3);
    } catch (e) {}
  }
  function dgClear() { dgT.forEach(clearTimeout); dgT = []; }
  function dgLater(f, ms) { dgT.push(setTimeout(f, ms)); }
  function dgPaint() {
    if (!dg) return;
    document.querySelectorAll('[data-pad]').forEach(function (b) { b.classList.toggle('lit', +b.getAttribute('data-pad') === dg.lit); });
    document.querySelectorAll('.dgmsg').forEach(function (m) { m.textContent = dg.msg; });
    document.querySelectorAll('.dgstreak').forEach(function (m) { m.textContent = 'Streak ' + (S.op.streak || 0) + ' \u00b7 clean tune-ins speed up the running Open Problem'; });
  }
  function dgShow(delay) {
    dgClear(); dg.phase = 'show'; dg.taps = []; dg.lit = -1; dgPaint();
    dgCheck(); if (!dg) return;
    var seq = dgSeq();
    dgLater(function () {
      dg.msg = 'Watch\u2026'; dgPaint();
      seq.forEach(function (p, n) {
        dgLater(function () { dg.lit = p; beep(p); dgPaint(); }, n * 650);
        dgLater(function () { dg.lit = -1; dgPaint(); }, n * 650 + 430);
      });
      dgLater(function () { dg.phase = 'input'; dg.msg = 'Your turn: 0 of ' + seq.length; dgPaint(); }, seq.length * 650);
    }, delay);
  }
  function dgOpen(sid, idx, bi) { dgClear(); dg = { sid: sid, idx: idx, bi: bi, phase: 'show', taps: [], lit: -1, msg: 'Tuning\u2026' }; dgShow(500); }
  function dgClose() { dgClear(); dg = null; }
  function dgTap(p) {
    dgCheck(); if (!dg || dg.phase !== 'input') return;
    var seq = dgSeq();
    beep(p); dg.taps.push(p); dg.lit = p; dgPaint();
    var here = dg, n = dg.taps.length;
    dgLater(function () { if (dg === here && dg.taps.length === n) { dg.lit = -1; dgPaint(); } }, 220);
    if (p !== seq[n - 1]) { if (dg.sid !== 'b') { E.decodePlay(S, dg.sid, dg.idx, dg.taps); save(true); } dg.msg = 'Static. Watch again.'; dg.phase = 'show'; dgLater(function () { if (dg === here) dgShow(200); }, 700); dgPaint(); return; }
    if (n < seq.length) { dg.msg = 'Your turn: ' + n + ' of ' + seq.length; dgPaint(); return; }
    var r = dg.sid === 'b' ? E.beatPick(S, dg.idx, dg.bi, dg.taps) : E.decodePlay(S, dg.sid, dg.idx, dg.taps);
    dgClose(); buzz(); toast(r.msg); save(true); render();
  }
  function dgSeq() { return dg.sid === 'b' ? E.beatSeq(E.findExped(S, dg.idx), dg.bi) : E.decodeSeq(S, dg.sid, dg.idx); }
  function dgCheck() {      // the log can vanish under the game (rescue, drift home, another save)
    if (!dg) return;
    if (dg.sid === 'b') { var x = E.findExped(S, dg.idx); if (!x || !x.beats || !x.beats[dg.bi] || x.beats[dg.bi].done) dgClose(); return; }
    if (!dg.sid) { if (!S.sig.cur || S.sig.cur.n !== dg.idx) dgClose(); return; }
    var st = E.findStrand(S, dg.sid);
    if (!st || !st.logs[dg.idx] || st.logs[dg.idx].decoded) dgClose();
  }
  function pDecode() {
    return '<div class="dg"><div class="dgmsg small" role="status">' + esc(dg.msg) + '</div>' + (dg.sid === 'b' ? '' : '<div class="small muted dgstreak">Streak ' + (S.op.streak || 0) + ' \u00b7 clean tune-ins speed up the running Open Problem</div>') + '<div class="dgpads">' + DGPADS.map(function (q, i) {
      return '<button class="dgpad p' + i + (dg.lit === i ? ' lit' : '') + '" data-act="dgpad" data-pad="' + i + '" aria-label="' + q[0] + '">' + q[1] + '</button>';
    }).join('') + '</div><div class="chips"><button class="pick mini" data-act="dgreplay">Replay</button><button class="pick mini' + (soundOn() ? ' on' : '') + '" data-act="dgsound" aria-pressed="' + soundOn() + '">Sound ' + (soundOn() ? 'on' : 'off') + '</button><button class="pick mini" data-act="dgclose">Close</button></div></div>';
  }

  // ---------- v0.3.12 Away Team: the card on a trip that is out ----------
  var beatSeen = {}, BEAT_NAME = { push: 'Push on or turn back', spend: 'Spend or risk it', radio: 'Radio log', path: 'Between the wells' };
  function beatArm(key) { if (!beatSeen[key]) beatSeen[key] = Date.now(); return Date.now() - beatSeen[key] > 600; }      // a new card ignores taps for a moment
  function beatBtn(e, i, c, label, cls) { return '<button type="button" class="btn slim ' + cls + '" data-act="beat" data-id="' + e.id + '" data-i="' + i + '" data-c="' + c + '">' + label + '</button>'; }
  function beatCard(e, q) {      // q = E.beatQueue(S): only its trip shows a card
    if (!e.beats) return '';
    var i = E.beatOpen(S, e), last = null, m = E.beatMult(e);
    e.beats.forEach(function (b) { if (b.done) last = b; });
    var tail = m !== 1 ? '<div class="small muted">Haul so far ' + (m > 1 ? '+' : '') + Math.round((m - 1) * 100) + '%</div>' : '';
    if (i < 0 || e.id !== q.id) return last ? '<div class="small beatout" role="status">' + esc(last.out) + '</div>' + tail : '';
    var b = e.beats[i], h = '<div class="beat ' + e.dest + '"><div class="small beathd">' + BEAT_NAME[b.type] + '</div><div class="small">' + esc(b.text) + '</div>';
    beatArm(e.id + ':' + i);
    if (b.type === 'push') h += '<div class="beatrow">' + beatBtn(e, i, 'push', 'Push on', 'alt') + beatBtn(e, i, 'back', 'Turn back', 'alt') + '</div>';
    else if (b.type === 'spend') h += '<div class="beatrow">' + beatBtn(e, i, 'spend', 'Spend ' + costH(E.beatCost(S)) + '<br><small>sure +' + Math.round(E.BEAT.bonus * 100) + '%</small>', 'go') +
      beatBtn(e, i, 'risk', 'Risk it<br><small>' + Math.round(E.BEAT.odds * 100) + '%: +' + Math.round(E.BEAT.riskWin * 100) + '%, else -' + Math.round(E.BEAT.riskLoss * 100) + '%</small>', 'alt') + '</div>';
    else if (b.type === 'path') h += '<div class="beatrow">' + b.lanes.map(function (l, n) {
      return '<button type="button" class="btn slim alt lane" data-act="beat" data-id="' + e.id + '" data-i="' + i + '" data-c="' + n + '" aria-label="Lane ' + (n + 1) + ', wells ' + l.join(', ') + '"><small>Lane ' + (n + 1) + '</small>' +
        l.map(function (v) { return '<span class="well w' + v + '" aria-hidden="true">' + (v || '\u00b7') + '</span>'; }).join('') + '</button>'; }).join('') + '</div><div class="small muted">Add up each lane. Lowest total wins.</div>';
    else h += dg && dg.sid === 'b' && dg.idx === e.id && dg.bi === i ? pDecode() : '<div class="beatrow"><button type="button" class="btn slim go" data-act="beattune" data-id="' + e.id + '" data-i="' + i + '">Tune in</button></div>';
    if (q.more) h += '<div class="small muted beatmore">+' + q.more + ' waiting</div>';
    return h + '</div>' + tail;
  }

  // ---------- v0.4.2 "The Descent": the dive card (Trips) and the discovery book (Logbook) ----------
  function dot(id) { return '<span class="dot" style="background:' + E.CREW[id].color + '"></span>'; }
  function lootText(b) {
    var o = E.DIVE_BAG.filter(function (k) { return b[k]; }).map(function (k) { return b[k] + ' ' + (E.SPARE[k] ? E.SPARE[k].name : k === 'exotic' ? 'Strangelets' : k === 'lens' ? 'lens glass' : k); });
    return o.join(', ') || 'empty';
  }
  // v0.4.2.1: climbs from the bottom up and shows one set of choices at a time. Under it, only the path taken; above it, only what Rook scouted.
  function diveMap(r) {
    var h = '';
    for (var t = Math.min(r.map.length - 1, Math.max(r.step, r.scout - 1)); t >= 0; t--) {
      var row = r.map[t], now = t === r.step && r.phase === 'map', ahead = t > r.step, can = now ? E.diveReach(S) : [], out = '';
      row.forEach(function (id, i) {
        var f = E.diveInfo(id), ic2 = '<i aria-hidden="true">' + E.DIVE_ICON[f.type] + '</i>', lab = E.DIVE_TYPES[f.type] + (t < r.scout && t >= r.step ? '<small>' + f.title + '</small>' : '');
        if (now) { if (can.indexOf(i) >= 0) out += '<button type="button" class="dnode open" data-act="dvgo" data-id="' + i + '" data-f="dv' + t + '-' + i + '">' + ic2 + lab + '</button>'; }
        else if (ahead) out += '<span class="dnode ahead">' + ic2 + lab + '</span>';
        else if (r.path[t] === i) out += '<span class="dnode took">' + ic2 + E.DIVE_TYPES[f.type] + '</span>';
      });
      if (out) h += '<div class="drow' + (now ? ' now' : '') + '">' + out + '</div>';
    }
    return '<div class="dmap" aria-label="Dive path, climbing upward">' + h + '</div>';
  }
  function diveCard() {
    if (!E.diveOpen(S)) return '';
    var r = S.dive.cur, h = '<h2>The Descent</h2><div class="card dive">';
    if (!r) {
      var home = E.CREW_IDS.filter(function (id) { return E.crewHome(S, id) && !E.leadBlock(S, id) && S.crew[id].fatigue <= E.DIVE.tired; });
      if (!sel.diver || home.indexOf(sel.diver) < 0) sel.diver = home[0] || null;
      h += (S.dive.last ? '<div class="small" style="margin-bottom:6px">' + esc(S.dive.last) + '</div>' : '') +
        '<div class="muted small">One lead goes down, six steps and a finale. No rail needed, no clock on your choices. Tide Frames soften the tides. Book: ' + E.bookCount(S).have + ' of ' + E.bookCount(S).all + '.</div>';
      if (E.diveWait(S) > 0) return h + '<div class="small" style="margin-top:8px">The line is cooling: <span data-bind="dvwait"></span></div></div>';
      h += '<div class="chips">' + E.CREW_IDS.map(function (id) {
        var free = home.indexOf(id) >= 0;
        return '<button class="pick mini' + (sel.diver === id ? ' on' : '') + '" data-act="dvlead" data-id="' + id + '" aria-pressed="' + (sel.diver === id) + '"' + (free ? '' : ' disabled') + '>' + dot(id) + E.CREW[id].name + '</button>';
      }).join('') + '</div>';
      if (sel.diver) h += '<div class="muted small" style="margin-top:6px">Once per dive: <b>' + E.DIVE_SPECIAL[sel.diver].name + '</b>. ' + E.DIVE_SPECIAL[sel.diver].desc + '</div>';
      return h + '<button class="btn go" data-act="dvstart" data-can="dive">Dive \u00b7 ' + costH(E.diveCost(S)) + '</button></div>';
    }
    return h + '<div class="row"><div>' + dot(r.lead) + '<b>' + E.CREW[r.lead].name + '</b> is down</div><div class="small muted">' + diveWhere(r) + ' \u00b7 hull ' + Math.round(r.hull) + '</div></div>' +
      '<button class="btn go" data-act="dvopen" data-f="dvopen">Open dive</button></div>';
  }
  // v0.5.0.2: the dive has its own page over the game. Closing it leaves the dive as it is.
  var dvOpen = false, dvEnd = '', dvPop = false, dvHtml = '';
  function diveWhere(r) { return r.floor ? 'Deep floor ' + r.floor + ' of ' + E.DIVE.floors : 'Step ' + Math.min(r.step + 1, r.map.length) + ' of ' + r.map.length; }
  function openDive() {
    if (!S.dive.cur) return;
    dvOpen = true; dvEnd = '';
    try { if (!(history.state && history.state.dv)) history.pushState({ dv: 1 }, ''); } catch (e) {}
  }
  function closeDive() {
    if (!dvOpen) return;
    dvOpen = false; dvEnd = '';
    try { if (history.state && history.state.dv) { dvPop = true; history.back(); } } catch (e) {}
  }
  function hullBar(label, v, bind) {
    return '<div class="dvhull"><div class="row small"><span>' + label + '</span><b' + (bind ? ' data-bind="dvhull"' : '') + '>' + Math.round(v) + '</b></div>' +
      '<div class="bar hull' + (v < 30 ? ' low' : '') + '"><i' + (bind ? ' data-bar="hull"' : '') + ' style="width:' + Math.round(v) + '%"></i></div></div>';
  }
  function descentHtml() {
    var r = S.dive.cur, back = '<button type="button" class="pick mini" data-act="dvclose" data-f="dvclose">\u2190 Back</button>';
    if (!r) return '<div class="dvhead">' + back + '<b>The Descent</b></div><div class="dvdone"><div class="card"><b>Dive over</b><div class="log">' + esc(dvEnd) + '</div>' +
      '<button class="btn go" data-act="dvclose" data-f="dvdone">Back to Trips</button></div></div>';
    var main = r.said ? '<div class="log">' + esc(r.said) + '</div>' : '';
    if (r.phase === 'map') main = diveMap(r) + main + '<div class="small muted dvhint">Pick where to go. Every step costs some hull to the tides.</div>';
    if (r.phase === 'node') {
      var f = E.diveInfo(r.node), line = E.diveLine(S);
      main += '<div class="dnow"><small class="muted">' + E.DIVE_TYPES[f.type] + '</small><br><b>' + f.title + '</b><div class="small">' + esc(f.text) + '</div>' + (line ? '<div class="small say">' + dot(r.lead) + esc(line) + '</div>' : '') + '</div>' +
        E.diveChoices(S).map(function (c) { return '<button class="btn choice" data-act="dvpick" data-id="' + c.id + '" data-can="dvc:' + c.id + '"' + (c.can ? '' : ' disabled') + '><b>' + c.label + '</b>' + (c.desc ? '<br><span class="small muted">' + mk(c.desc) + '</span>' : '') + '</button>'; }).join('');
    }
    if (r.phase === 'deeper') {
      var more = r.floor < E.DIVE.floors;
      main += '<div class="dnow"><b>' + (r.floor ? 'Still on the line' : 'The finale is done') + '</b><div class="small">' + (more ? 'Go deeper for richer salvage under harsher tides (-' + E.diveTide(S, E.DIVE.deepTide[r.floor]) + ' hull), or bank and leave. If the hull gives out you lose half of the deeper loot.' : 'This is as deep as the line goes.') + ' Nobody dies.</div></div>' +
        '<button class="btn go" data-act="dvbank">Bank it and leave</button>' + (more ? '<button class="btn" data-act="dvdeep">Go deeper</button>' : '');
    }
    if (r.phase !== 'map' && !r.floor) main += diveMap(r);
    var sp = E.DIVE_SPECIAL[r.lead], can = E.diveSpecialCan(S);
    return '<div class="dvhead">' + back + '<div>' + dot(r.lead) + '<b>' + E.CREW[r.lead].name + '</b></div><div class="small muted">' + diveWhere(r) + '</div></div>' +
      '<div class="dvside">' + hullBar('Dive hull', r.hull) + hullBar('Station hull', S.hull, true) + '</div>' +
      '<div class="dvmain"><div class="dvcol">' + main + '</div></div>' +
      '<div class="dvfoot"><div class="small dvbag"><span class="muted">In the bag:</span> ' + lootText(r.bag) + '</div>' +
      '<button type="button" class="btn alt" data-act="dvspecial" data-f="dvspecial"' + (can ? '' : ' disabled') + '><b>' + sp.name + '</b>' + (can ? '' : ' <span class="tag">' + (r.used ? 'used' : 'not here') + '</span>') + '<br><span class="small muted">' + sp.desc + ' Once per dive.</span></button></div>';
  }
  function renderDive() {
    var el = $('descent'); if (!el) return;
    if (dvOpen && !S.dive.cur && !dvEnd) closeDive();
    var html = dvOpen ? descentHtml() : '';
    document.body.classList.toggle('diving', dvOpen);
    if (html === dvHtml) return;
    var m = el.querySelector('.dvmain'), top = m ? m.scrollTop : 0, at = el.getAttribute('data-at') || '', now = dvOpen && S.dive.cur ? [S.dive.cur.step, S.dive.cur.phase, S.dive.cur.floor].join() : '';
    el.innerHTML = dvHtml = html;
    el.setAttribute('data-at', now);
    if (at === now && (m = el.querySelector('.dvmain'))) m.scrollTop = top;      // same place: keep the scroll; a new place starts at the top
  }
  function pBook() {
    var n = E.bookCount(S), h = '<div class="card"><b>Discovery book</b> <span class="tag">' + n.have + ' of ' + n.all + '</span><div class="muted small">Fills as you dive. It stays with you through a fall.</div></div>';
    E.DIVE_BOOK.forEach(function (b) {
      var have = b[2].filter(function (e) { return S.book[e[0]]; }).length;
      h += '<div class="card"><b>' + b[1] + '</b> <span class="muted small">' + have + ' of ' + b[2].length + '</span>' + b[2].map(function (e) {
        return S.book[e[0]] ? '<div class="log"><b>' + e[1] + '</b><br>' + esc(b[0] === 'puzzle' ? e[2] + ' ' + e[3][e[4]] + '.' : e[2]) + '</div>' : '<div class="log muted">???</div>';
      }).join('') + '</div>';
    });
    return h;
  }

  function pTrips() {
    dgCheck();
    var h = '';
    if (!S.flags.signal) return '<div class="card muted">Nothing out there yet. Keep researching.</div>';
    if (!S.bayBuilt) {
      return '<div class="card"><b>Launch Bay</b><div class="muted small">A rail and a hangar so crew can go and look at the signal. Cost: ' + costH({ energy: 100, supplies: 10 }) + '</div>' +
        '<button class="btn go" data-act="bay" data-can="bay">Build Launch Bay</button></div>';
    }
    // stranded first, they matter
    S.strand.forEach(function (st) {
      var n = E.CREW[st.crew].name;
      h += '<div class="card bad"><div class="row"><div><b>' + n + ' is stranded</b><div class="muted small">' + E.DESTS[st.dest].name + '</div></div></div>' +
        '<div class="small muted" style="margin-top:6px" data-bind="strt:' + st.id + '"></div>';
      if (st.raw && !st.rawPaid) h += '<div class="small" style="margin-top:6px;color:var(--warn)">Raw run: the first log you clear pays ' + mk(amt('+' + fmt(E.rawPay(S)), 'research')) + '.</div>';
      st.logs.forEach(function (l, i) {
        h += '<div class="log' + (l.decoded ? '' : ' garb') + (l.wx ? ' wx-' + l.wx : '') + '">' + (l.wx ? wxTag(l.wx) + '<br>' : '') + (l.decoded && l.th >= 0 ? '<span class="tag thtag">the other log</span><br>' : '') + esc(l.decoded ? l.text : l.garbled);
        if (!l.decoded) h += dg && dg.sid === st.id && dg.idx === i ? pDecode() : '<br><button class="btn slim go" data-act="dgopen" data-id="' + st.id + '" data-i="' + i + '">Tune in</button> <button class="btn slim alt" data-act="decode" data-id="' + st.id + '" data-i="' + i + '" data-can="dec">Auto \u00b7 ' + costH({ research: E.decodeCost(S) }) + '</button>';
        h += '</div>';
      });
      if (st.rescue) {
        h += '<div class="small" style="margin-top:10px">' + E.CREW[st.rescue.rescuer].name + ' is going in (' + E.RESCUE[st.rescue.method].name + ') \u00b7 <span data-bind="resct:' + st.id + '"></span></div><div class="bar"><i data-bar="resc:' + st.id + '"></i></div>';
      } else {
        var home = E.CREW_IDS.filter(function (id) { return E.crewHome(S, id); });
        if (!sel.resc[st.id] || home.indexOf(sel.resc[st.id]) < 0) sel.resc[st.id] = home[0] || null;
        h += '<div class="small" style="margin-top:10px">Rescuer</div><div class="chips">' + (home.length ? home.map(function (id) {
          return '<button class="pick' + (sel.resc[st.id] === id ? ' on' : '') + '" data-act="rescuer" data-id="' + st.id + '" data-who="' + id + '">' + E.CREW[id].name + '</button>';
        }).join('') : '<span class="muted small">Nobody is home. Wait for someone to return.</span>') + '</div>';
        E.RESCUE_IDS.forEach(function (m) {
          var rm = E.RESCUE[m];
          h += '<button class="btn" data-act="rescue" data-id="' + st.id + '" data-m="' + m + '" data-can="resc:' + st.id + ':' + m + '">' + rm.name + ' \u00b7 <span data-bind="rcost:' + m + '"></span> \u00b7 ' + fmtTime(rm.dur) +
            '<br><span class="small muted">' + rm.desc + ' <span data-bind="rescrisk:' + st.id + ':' + m + '"></span> \u00b7 <span data-bind="haul:' + m + '"></span></span></button>';
        });
      }
      h += '</div>';
    });
    h += sigCard();
    h += diveCard();
    // active expeditions
    if (S.expeds.length) {
      h += '<h2>Out now</h2>';
      var bq = E.beatQueue(S);
      S.expeds.forEach(function (e) {
        h += '<div class="card"><div class="row"><div><b>' + E.CREW[e.lead].name + '</b> \u2192 ' + E.DESTS[e.dest].name + '</div><div class="small muted" data-bind="expt:' + e.id + '"></div></div><div class="bar"><i data-bar="exp:' + e.id + '"></i></div>' + beatCard(e, bq) + '</div>';
      });
    }
    // planner (folds away while every rail is out)
    var full = S.expeds.length >= E.bayCap(S);
    var autorow = '<div class="row autorow"><div><b>Repeat last trip</b><div class="muted small" data-bind="autost"></div></div>' +
      '<button class="pick mini' + (S.auto.on ? ' on' : '') + '" data-act="auto" aria-label="Repeat last trip" aria-pressed="' + S.auto.on + '"' + (E.hasPlan(S) && !E.noRepeat(S) ? '' : ' disabled') + '>' + (S.auto.on ? 'On' : 'Off') + '</button></div></div>' +
      '<div class="row autorow"><div><b>Crew relay</b><div class="muted small" data-bind="relayst"></div></div>' +
      '<button class="pick mini' + (S.auto.relay.on ? ' on' : '') + '" data-act="relay" aria-label="Crew relay" aria-pressed="' + S.auto.relay.on + '"' + (E.hasPlan(S) && !E.noRepeat(S) ? '' : ' disabled') + '>' + (S.auto.relay.on ? 'On' : 'Off') + '</button></div>' +
      (E.hasPlan(S) ? relayRows() : '');
    var crew = '<h2>Crew</h2>' + E.CREW_IDS.map(crewCard).join('');
    h += '<h2>Plan an expedition</h2>';
    if (full) h += '<button type="button" class="btn alt" data-act="planopen" aria-expanded="' + planOpen + '" style="margin:0 0 10px">' + (planOpen ? 'Hide the planner' : 'Every rail is out \u00b7 show the planner') + '</button>';
    if (full && !planOpen) return h + '<div class="card">' + autorow + crew;
    h += '<div class="card">';
    h += '<div class="small muted">Destination</div><div class="chips">';
    E.DEST_IDS.forEach(function (id) {
      var d = E.DESTS[id], un = E.destUnlocked(S, id);
      h += '<button class="pick' + (sel.dest === id ? ' on' : '') + '" data-act="dest" data-id="' + id + '"' + (un ? '' : ' disabled') + '>' + d.name + '<small>' + (un ? d.desc : 'Needs the ' + (id === 'ring' ? 'Photon Ring' : 'Skirt') + ' passage (Gear)') + '</small>' + (un ? '<small data-bind="chip:' + id + '"></small>' : '') + '</button>';
    });
    h += '</div>';
    var lv = E.destLevel(S, sel.dest), pts = S.mast[sel.dest] || 0;
    h += '<div class="small muted" style="margin-top:12px">Run length \u00b7 mastery ' + lv + (lv < 3 ? ' (' + pts + ' of ' + E.LONG.need[lv + 1] + ')' : ' (top)') + '</div><div class="chips">' + [0, 1, 2, 3].map(function (n) {
      var open = n <= lv;
      return '<button class="pick mini' + (selLen() === n ? ' on' : '') + '" data-act="len" data-id="' + n + '"' + (open ? '' : ' disabled') + '>' + fmtTime(E.tripDur(S, sel.dest, n)) +
        '<small>' + (!open ? 'mastery ' + n : n ? '+' + Math.round((E.LONG.eff[n] - 1) * 100) + '% salvage' : 'quick') + '</small></button>';
    }).join('') + '</div>';
    var home = pickLead();
    h += '<div class="small muted" style="margin-top:12px">Lead</div><div class="chips">' + E.CREW_IDS.map(function (id) {
      var ok = home.indexOf(id) >= 0 && !E.leadBlock(S, id);
      return '<button class="pick' + (sel.lead === id ? ' on' : '') + '" data-act="lead" data-id="' + id + '"' + (ok ? '' : ' disabled') + '><span class="dot" style="background:' + E.CREW[id].color + '"></span>' + E.CREW[id].name + '<small>' + (ok ? Math.round(S.crew[id].fatigue) + '% tired' : E.leadBlock(S, id) && E.crewHome(S, id) ? 'not this run' : S.crew[id].status) + '</small></button>';
    }).join('') + '</div>';
    h += '<div class="small muted" style="margin-top:12px">Gear (used up each trip)</div><div class="chips">' + E.GEAR_IDS.filter(function (id) { return E.KIT_IDS.indexOf(id) < 0 && !E.needsBuild(S, id); }).map(function (id) {
      var g = E.GEAR[id];
      return '<button class="pick' + (sel[id] ? ' on' : '') + '" data-act="gear" data-id="' + id + '" aria-pressed="' + sel[id] + '">' + g.name +
        '<small>' + costH(g.cost) + ' \u00b7 ' + Math.round(g.risk * 100) + '% risk</small></button>';
    }).join('') + '</div>';
    h += E.kitsBanned(S) ? '<div class="small muted" style="margin-top:12px">No Kits challenge: kits are off this run.</div>' : '<div class="small muted" style="margin-top:12px">Kits</div><div class="kits">' + E.KIT_IDS.filter(function (id) { return !E.needsBuild(S, id); }).map(function (id) {
      var g = E.GEAR[id];
      return '<button class="pick kit' + (sel[id] ? ' on' : '') + '" data-act="gear" data-id="' + id + '" aria-pressed="' + sel[id] + '" aria-label="' + g.name + ', ' + g.fx + '" title="' + g.name + ': ' + g.fx + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' + KIT_ICONS[id] + '</svg><b>' + KIT_SHORT[id] + '</b><small>' + g.fx + '</small><small data-bind="kit:' + id + '"></small></button>';
    }).join('') + '</div>';
    var locked = E.GEAR_IDS.filter(function (id) { return E.needsBuild(S, id); });
    if (locked.length) h += '<div class="muted small">Build on the Gear tab to unlock: ' + locked.map(function (id) { return E.GEAR[id].name; }).join(', ') + '.</div>';
    h += '<button class="pick rawbtn' + (sel.raw ? ' on' : '') + '" data-act="raw" aria-pressed="' + sel.raw + '">Raw run<small>No kits. +' + pct(E.RAW.risk) + ' risk. If they get stranded, the first radio log you clear pays ' + mk(amt('+' + fmt(E.rawPay(S)), 'research')) + '.</small></button>';
    h += '<div class="small" style="margin-top:12px" data-bind="trip"></div><div class="small" style="margin-top:6px" data-bind="loot"></div><div class="muted small" data-bind="lootmods"></div><div class="muted small" data-bind="spare"></div>';
    if (E.trackTarget(S)) h += '<div class="small muted">Next unlock: ' + E.BUILD[E.trackTarget(S)].name + ' (' + partsText(E.buildCost(S, E.trackTarget(S))) + ').</div>';
    if (sel.lead && S.crew[sel.lead].fatigue > 70) h += '<div class="small" style="margin-top:6px;color:var(--warn)">Vik: "' + E.CREW[sel.lead].name + ' should be in bed."</div>';
    if (S.expeds.length >= E.bayCap(S)) h += '<div class="small muted" style="margin-top:6px">The launch rail is busy.</div>';
    if (!E.riskUnknown(S, sel.dest)) h += '<div class="small muted" style="margin-top:6px">Sent by hand, ' + E.beatTimes(sel.dest, selLen()).length + ' calls come in on the way. Good ones add to the haul; skipping costs nothing.</div>';
    h += '<button class="btn go" data-act="launch" data-can="launch">Launch</button>';
    return h + autorow + crew;
  }

  // ---------- v0.3.14: Logbook (ship's log with the hole's notes between, the Faculty, the other log) ----------
  var logSec = 'log';
  function pThread() {
    var n = S.words.thread, all = E.words.THREAD;
    if (!n) return '';
    var h = '<div class="card thread"><b>The other log</b> <span class="tag">' + n + ' of ' + all.length + '</span>';
    for (var i = 0; i < n; i++) h += '<div class="log"><small class="muted">Part ' + (i + 1) + '</small><br>' + esc(all[i]) + '</div>';
    return h + (n < all.length ? '<div class="muted small" style="margin-top:6px">The rest turns up on the radio.</div>' : '') + '</div>';
  }
  function logEntry(cls, head, text, extra) { return '<div class="entry ' + cls + '"><small>' + head + '</small><p>' + esc(nice(text)) + '</p>' + (extra || '') + '</div>'; }
  function pShip() {
    var all = S.log.map(function (d) { return { d: d, ship: true }; });
    S.diary.forEach(function (d, i) { if (d.who !== 'faculty') all.push({ d: d, n: i + 1 }); });
    all.sort(function (a, b) { return b.d.t - a.d.t || (b.d.q || 0) - (a.d.q || 0) || (b.n || 0) - (a.n || 0); });
    var h = S.log.length ? '' : '<div class="muted small" style="margin:2px">The ship\u2019s log starts with the next thing that happens. The hole\u2019s older notes are below.</div>';
    var lim = isWide() ? 8 : 20, total = all.length;
    if (!logAll) all = all.slice(0, lim);
    var more = total > lim ? '<button type="button" class="btn alt" data-act="logall" aria-expanded="' + logAll + '">' + (logAll ? 'Show less' : 'Open all ' + total) + '</button>' : '';
    return h + all.map(function (x) {
      var d = x.d, when = 'station time ' + fmtTime(d.t);
      if (!x.ship) return logEntry('hole', 'The hole \u00b7 entry ' + x.n + ' \u00b7 ' + when, d.text);
      var say = d.say && E.CREW[d.say[0]];
      return logEntry('ship', 'Ship\u2019s log \u00b7 ' + when, d.text, say ? '<div class="say"><b><span class="dot" style="background:' + say.color + '"></span>' + say.name + '</b> ' + esc(nice(d.say[1])) + '</div>' : '');
    }).join('') + more;
  }
  function pFaculty() {
    return S.diary.filter(function (d) { return d.who === 'faculty'; }).reverse().map(function (d) { return logEntry('fac', 'The Faculty \u00b7 station time ' + fmtTime(d.t), d.text); }).join('');
  }
  function pOldLogs() {
    return S.meta.logs.slice().reverse().map(function (a) {
      return '<h2>Run ' + a.run + '</h2>' + a.log.slice().reverse().map(function (d) { return logEntry('ship', 'Ship\u2019s log \u00b7 station time ' + fmtTime(d.t), d.text); }).join('');
    }).join('');
  }
  // Sections only show up once they hold something (no spoilers).
  function pLogbook() {
    var secs = [['log', 'Log']];
    if (S.diary.some(function (d) { return d.who === 'faculty'; })) secs.push(['fac', 'Faculty']);
    if (S.words.thread) secs.push(['other', 'The other log']);
    if (S.meta.logs.length) secs.push(['old', 'Before the fall']);
    if (S.dive.n || E.bookCount(S).have) secs.push(['book', 'Discoveries']);
    var cur = secs.some(function (q) { return q[0] === logSec; }) ? logSec : 'log';
    var h = secs.length > 1 ? '<div class="chips logtabs">' + secs.map(function (q) { return '<button class="pick mini' + (cur === q[0] ? ' on' : '') + '" data-act="logsec" data-id="' + q[0] + '" aria-pressed="' + (cur === q[0]) + '">' + q[1] + '</button>'; }).join('') + '</div>' : '';
    return h + (cur === 'fac' ? pFaculty() : cur === 'other' ? pThread() : cur === 'old' ? pOldLogs() : cur === 'book' ? pBook() : pShip());
  }

  function volRow(id, label, v) {
    return '<div class="row"><span class="muted small">' + label + '</span><b class="small" id="' + id + 'val">' + v + '%</b></div>' +
      '<span class="slide vol"><input type="range" id="' + id + '" min="0" max="100" step="5" value="' + v + '" data-f="' + id + '" aria-label="' + label + '"></span>';
  }

  function pMore() {
    var h = '<button type="button" class="btn alt" data-act="gearbtn" style="margin:0 0 10px">Done</button><div class="card"><b>Event Horizon</b> <span class="muted">v' + E.GAME_VERSION + '</span><div class="muted small">Saves automatically on this device. Works offline once loaded.</div>' +
      '<div class="muted small" style="margin-top:6px">Station time ' + fmtTime(S.clock) + ' \u00b7 ' + S.rescues + ' rescues \u00b7 ' + S.ev.count + ' events \u00b7 ' + S.cats.pets + ' cat pets</div></div>';
    h += '<h2>Settings</h2><div class="card">' +
      '<div class="small"><b>Theme</b> <span class="muted">this device only</span></div><div class="chips" style="margin-bottom:12px">' +
      [['dark', 'Dark'], ['light', 'Light']].map(function (q) { return '<button class="pick mini' + (themePref() === q[0] ? ' on' : '') + '" data-act="settheme" data-id="' + q[0] + '" aria-pressed="' + (themePref() === q[0]) + '">' + q[1] + '</button>'; }).join('') + '</div>' +
      '<div class="row" style="margin-bottom:12px"><div><b>Station hum</b><div class="muted small">A quiet ambient sound. Off by default, this device only.</div></div>' +
      '<button class="pick mini' + (window.EHHum.pref() ? ' on' : '') + '" data-act="sethum" aria-pressed="' + window.EHHum.pref() + '">' + (window.EHHum.pref() ? 'On' : 'Off') + '</button></div>' +
      volRow('humvol', 'Hum volume', window.EHHum.vol()) +
      '<div class="row" style="margin-top:12px"><div><b>Tune-in notes</b><div class="muted small">A tone for each colour. This device only.</div></div>' +
      '<button class="pick mini' + (soundOn() ? ' on' : '') + '" data-act="dgsound" aria-pressed="' + soundOn() + '">' + (soundOn() ? 'On' : 'Off') + '</button></div>' +
      volRow('dgvol', 'Note volume', dgVol()) + '<div style="margin-bottom:12px"></div>' +
      (fsCan() ? '<div class="row" style="margin-bottom:12px"><div><b>Full screen</b><div class="muted small">Hides the status and navigation bars. After you reopen the app, your first tap brings it back. This device only.</div></div>' +
      '<button class="pick mini' + (fsPref() ? ' on' : '') + '" data-act="setfull" aria-pressed="' + fsPref() + '">' + (fsPref() ? 'On' : 'Off') + '</button></div>' : '') +
      '<div class="row" style="margin-bottom:12px"><div><b>Mute in the background</b><div class="muted small">No hum or notes while another window or app is in front. A stream capturing game audio goes quiet too. This device only.</div></div>' +
      '<button class="pick mini' + (window.EHHum.muteBg() ? ' on' : '') + '" data-act="setmute" aria-pressed="' + window.EHHum.muteBg() + '">' + (window.EHHum.muteBg() ? 'On' : 'Off') + '</button></div>' +
      '<div class="row" style="margin-bottom:12px"><div><b>Tutorial tips</b><div class="muted small">Vik explains things as they come up.</div></div>' +
      '<button class="pick mini' + (S.set.tut ? ' on' : '') + '" data-act="settut" aria-pressed="' + S.set.tut + '">' + (S.set.tut ? 'On' : 'Off') + '</button></div>' +
      '<div class="row"><div><b>Haptic tick</b><div class="muted small">A tiny buzz on a buy.' + (navigator.vibrate ? '' : ' This device does not support it.') + '</div></div>' +
      '<button class="pick mini' + (S.set.haptics ? ' on' : '') + '" data-act="sethaptics" aria-pressed="' + S.set.haptics + '">' + (S.set.haptics ? 'On' : 'Off') + '</button></div>' +
      '<div class="small" style="margin-top:12px"><b>Hold speed</b> <span class="muted">how fast holding a button repeats</span></div><div class="chips">' +
      [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']].map(function (q) { return '<button class="pick mini' + (S.set.hold === q[0] ? ' on' : '') + '" data-act="sethold" data-id="' + q[0] + '" aria-pressed="' + (S.set.hold === q[0]) + '">' + q[1] + '</button>'; }).join('') + '</div>' +
      '<div class="row" style="margin-top:12px"><div><b>Reduced scene</b><div class="muted small">A calm picture once a second. Saves battery.</div></div>' +
      '<button class="pick mini' + (S.set.lite ? ' on' : '') + '" data-act="setlite" aria-pressed="' + S.set.lite + '">' + (S.set.lite ? 'On' : 'Off') + '</button></div>' +
      '<div class="small" style="margin-top:12px"><b>Background scene</b> <span class="muted">when this window is open but not the one you are using (a hidden tab always pauses). Full keeps a stream capture moving. This device only.</span></div><div class="chips">' +
      [['full', 'Full'], ['slow', 'Slow'], ['pause', 'Pause']].map(function (q) { return '<button class="pick mini' + (bgPref() === q[0] ? ' on' : '') + '" data-act="setbg" data-id="' + q[0] + '" aria-pressed="' + (bgPref() === q[0]) + '">' + q[1] + '</button>'; }).join('') + '</div>' +
      '<div class="small" style="margin-top:12px"><b>Frame rate</b> <span class="muted">this device only</span></div><div class="row">' +
      FPS.map(function (q) { return '<button class="pick mini' + (fpsPref() === q[0] ? ' on' : '') + '" data-act="setfps" data-id="' + q[0] + '" aria-pressed="' + (fpsPref() === q[0]) + '">' + q[1] + '</button>'; }).join('') + '</div>' +
      '<div class="muted small">Applies while you play; it still slows down when idle. Your screen sets the ceiling. Higher uses more battery.</div>' +
      bridgeCard() +
      (isWide() ? '<div class="small" style="margin-top:12px"><b>Screen size</b> <span class="muted">this device only</span> <b id="uival" style="float:right">' + Math.round(uiPref() * 100) + '%</b></div>' +
        '<input type="range" id="uiscale" min="70" max="140" step="5" value="' + Math.round(uiPref() * 100) + '" aria-label="Screen size"><div class="row"><span class="muted small">smaller &larr; 100% = auto &rarr; bigger</span><button class="pick mini" data-act="uireset">Reset</button></div>' : '') +
      '<div class="small" style="margin-top:12px"><b>Repeat trip reserve</b> <span class="muted">never spends below ' + mk(costStr(E.autoReserve(S))) + '</span></div><div class="chips">' +
      [['low', 'Low'], ['safe', 'Safe'], ['high', 'High']].map(function (q) { return '<button class="pick mini' + (S.auto.reserve === q[0] ? ' on' : '') + '" data-act="setres" data-id="' + q[0] + '" aria-pressed="' + (S.auto.reserve === q[0]) + '">' + q[1] + '</button>'; }).join('') + '</div>' +
      '<div class="small" style="margin-top:12px"><b>Number format</b> <span class="muted">12.3M or 1.23e7</span></div><div class="chips">' +
      [['short', 'Short'], ['sci', 'Scientific']].map(function (q) { return '<button class="pick mini' + (S.set.fmt === q[0] ? ' on' : '') + '" data-act="setfmt" data-id="' + q[0] + '" aria-pressed="' + (S.set.fmt === q[0]) + '">' + q[1] + '</button>'; }).join('') + '</div></div>';
    h += '<button class="btn" data-act="help">How to play</button><button class="btn alt" data-act="tutreplay">Show all tips again</button>';
    h += '<button class="btn" data-act="stats">Stats (screenshot-friendly)</button>';
    h += '<button class="btn alt" data-act="savenow">Save now</button>';
    h += '<div id="sec-sync">' + syncCard() + '</div>';
    h += '<button class="btn alt" data-act="export">Export save (copy to keep a backup)</button>';
    if (exportText) h += '<textarea id="exp" readonly>' + esc(exportText) + '</textarea><button class="btn alt" data-act="copy">Copy to clipboard</button>';
    h += '<textarea id="imp" placeholder="Paste a save string here to import it"></textarea><button class="btn alt" data-act="import">Import pasted save</button>';
    h += '<button class="btn alt" data-act="restorebak">Restore the automatic backup (10 min old at most)</button>';
    h += '<button class="btn alt" data-act="reset">' + (resetArm > Date.now() ? 'Tap again to erase everything' : 'Reset game') + '</button>';
    return h;
  }

  function affordText(a) {       // "While you were away" also says what you can afford now
    if (!a) return '';
    var o = [];
    a.mods.forEach(function (m) { var b = E.BUILDINGS[m.id]; o.push(m.n === 1 ? 'a ' + b.name : 'up to ' + m.n + ' ' + b.name + 's'); });
    if (a.upgrades) o.push(a.upgrades + ' Faculty upgrade' + (a.upgrades > 1 ? 's' : ''));
    if (a.orbit) o.push('a closer orbit');
    if (a.experiments) o.push(a.experiments + ' experiment' + (a.experiments > 1 ? 's' : ''));
    if (a.ring) o.push('the next ring');
    if (a.tunes) o.push(a.tunes + ' tune-up' + (a.tunes > 1 ? 's' : ''));
    a.problems.forEach(function (n) { o.push(n); });
    if (a.workshop) o.push('a Workshop level');
    return o.length ? '\n\nYou can now afford: ' + o.join(', ') + '.' : '';
  }
  function modalHtml() {
    var m = null;
    if (awayReport) {
      var r = awayReport;
      m = { title: 'Welcome back', body: 'You were away ' + fmtTime(r.elapsed) + (r.capped ? ' (progress is capped at ' + fmtTime(E.OFFLINE_CAP) + ')' : '') + '.\n\nWhile you were gone: +' + fmt(r.energy) + ' energy, +' + fmt(r.research) + ' research, +' + fmt(r.supplies) + ' supplies' + (r.exotic > 0 ? ', +' + fmt(r.exotic) + ' Strangelets' : '') + (r.scrap > 0 ? ', +' + fmt(r.scrap) + ' scrap' : '') + (r.lens > 0 ? ', +' + fmt(r.lens) + ' lens glass' : '') + '.' + (r.events > 0 ? '\n\n' + r.events + ' thing' + (r.events > 1 ? 's' : '') + ' happened. Next screens tell you.' : '') + affordText(r.afford) };
    } else if (S.queue.length) m = S.queue[0];
    else if (evOpen && S.ev.pending) {
      var d = E.EVENTS[S.ev.pending.id], cs = E.eventChoices(S);
      return '<div class="veil"><div class="modal" role="dialog" aria-modal="true"><h3>' + esc(d.title) + '</h3><p>' + esc(d.body(S)) + '</p>' +
        cs.map(function (q) {
          return '<button class="btn choice" data-act="evpick" data-id="' + q.id + '" data-can="ev:' + q.id + '"><b>' + esc(q.label) + '</b><br><span class="small muted">' + mk((q.scaled ? 'Costs ' + costStr(q.cost) + '. ' : '') + q.desc) + (q.why && !q.can ? ' \u00b7 ' + esc(q.why) : '') + '</span></button>';
        }).join('') + '<button class="btn alt" data-act="evclose">Decide later</button></div></div>';
    }
    if (!m) return '';
    return '<div class="veil"><div class="modal" role="dialog" aria-modal="true"><h3>' + esc(m.title) + '</h3><p>' + esc(nice(m.body)) + '</p><button class="btn go" data-act="ok" autofocus>OK</button></div></div>';
  }

  function sigNow() {
    return [homeKey(), tipNow() ? tipNow().id : '', S.set.tut, S.auto.on, S.auto.why, S.auto.reserve, S.auto.relay.on, S.auto.relay.why, S.auto.relay.order.join(), S.auto.plans.map(function (p) { return p ? planText(p) : ''; }).join('|'), E.bayCap(S), tab, isWide(), S.queue.length, !!awayReport, Object.keys(S.upg).length, S.bld.collector, S.bld.lab, S.bld.farm, S.orbit, S.bayBuilt, !!S.flags.signal,
      S.expeds.map(function (e) { return e.id + ':' + E.beatOpen(S, e) + (e.beats ? e.beats.filter(function (b) { return b.done; }).length : ''); }).join(), E.beatQueue(S).id + '+' + E.beatQueue(S).more, dg ? dg.sid + ':' + dg.idx : '', soundOn(),
      S.strand.map(function (t) { return t.id + ':' + t.logs.length + ':' + t.logs.filter(function (l) { return l.decoded; }).length + ':' + (t.rescue ? 1 : 0); }).join(),
      bridgeN(), bridgePref(), holeLeft(), screenW() >= 1500, E.CREW_IDS.map(function (id) { return S.crew[id].status + (S.crew[id].bond || '') + S.crew[id].trips; }).join(),
      S.diary.length, S.logSeq, logSec, dvOpen, dvEnd, JSON.stringify(S.dive.cur), S.dive.n, S.dive.last, E.diveOpen(S), E.diveWait(S) > 0, sel.diver, E.CREW_IDS.map(function (id) { return S.crew[id].fatigue > E.DIVE.tired; }).join(), E.bookCount(S).have, S.words.thread, (E.words.chatter(S, E.CREW_IDS) || { key: '' }).key, S.breach, sel.dest, sel.len, E.DEST_IDS.map(function (d) { return S.mast[d]; }).join(), sel.lead, E.GEAR_IDS.map(function (g) { return sel[g] ? 1 : 0; }).join(''), sel.raw,
      stView, S.ws.lv.scoop, S.ws.lv.lens, S.ws.lv.core, S.ws.parts.length, S.ws.offer ? S.ws.offer.line : '', E.wsOpen(S), E.wsLineOpen(S, 'lens'), E.wsLineOpen(S, 'core'), S.oc.sys, S.oc.push, JSON.stringify(sel.resc), S.relics.length, exportText.length, resetArm > Date.now(),
      E.destUnlocked(S, 'ring'), E.destUnlocked(S, 'skirt'),
      S.ev.pending ? S.ev.pending.id + S.ev.pending.at : '', evOpen, S.xp.active.map(function (a) { return a.id; }).join(), Object.keys(S.xp.done).length, JSON.stringify(S.xp.lv), S.sig.cur ? S.sig.cur.n : '', !!S.flags.xpIntro,
      !!S.flags.deep, S.obs.rings, S.obs.lv.reduce(function (a, b) { return a + b; }, 0), S.op.active ? S.op.active.id : '', S.op.streak || 0, E.opSolvedCount(S), S.op.frontier, JSON.stringify([S.meta.runs, S.meta.bank, S.meta.shop, S.meta.keep, S.meta.pick, S.meta.signal, S.meta.chal, S.meta.pickRun, S.meta.rerolls, S.meta.lead, !!fallAnim]), E.fallWhy(S), showAllRings, S.set.qty, S.set.fmt, S.set.hold, S.set.haptics, S.set.lite, bgPref(), window.EHHum.pref(), window.EHHum.muteBg(), fsPref(), S.set.fold.solved, S.set.fold.tuned, JSON.stringify(S.pin), syShow, !!(sy && sy.cfg()), !!(sy && sy.other()), S.con.night, S.con.alert, coverAt > 0, conHelp, icom ? icom.text : '', swMsg, JSON.stringify(S.pw), JSON.stringify(S.post), S.al.cur ? S.al.cur.sys + S.al.cur.exp : ''].join('|');
  }

  // v0.3.5: on a wide window (PC) the tabs show side by side in three columns; narrow screens keep the single column + bottom nav.
  var mq = window.matchMedia ? window.matchMedia('(min-width: 1000px)') : null;
  function isWide() { return !!(mq && mq.matches); }
  function sec(id, title, body) { return '<div id="sec-' + id + '">' + (title ? '<h2>' + title + '</h2>' : '') + body + '</div>'; }
  function pSettings() { return tab === 'stats' ? pStats() : tab === 'help' ? pHelp() : pMore(); }
  function colBuild() { return sec('station', '', pStation()); }
  function colGear() { return sec('gear', 'Gear', pGear()); }
  function colTrips() { return sec('trips', S.flags.signal ? '' : 'Trips', pTrips()); }
  function colFound() { return (S.flags.deep ? sec('deep', 'Deep', pDeep()) : '') + sec('diary', 'Logbook', pLogbook()); }
  // One wide screen: build on the left, what is ready and what you discover under the hole, what you send on the right.
  function wideCols() {
    return [colBuild() + colGear(), pStrip() + colFound(), inSettings() ? pSettings() : colTrips()];
  }
  // Setting card, shown once there is a second screen or the window is wide enough to use.
  function bridgeCard() {
    if (!isWide() || !(window.screen.isExtended || bridgeAuto() || bridgePref() !== 'auto')) return '';
    function pick(act, id, label, on) { return '<button class="pick mini' + (on ? ' on' : '') + '" data-act="' + act + '" data-id="' + id + '" aria-pressed="' + on + '">' + label + '</button>'; }
    var v = bridgePref(), n = bridgeN();
    return '<div class="small" style="margin-top:12px"><b>The Bridge</b> <span class="muted">the game stretched across your screens. This device only.</span></div><div class="chips">' +
      [['auto', 'Auto'], ['2', '2 screens'], ['3', '3 screens'], ['0', 'Off']].map(function (q) { return pick('setbridge', q[0], q[1], v === q[0]); }).join('') + '</div>' +
      (n === 2 ? '<div class="small" style="margin-top:8px">The hole is on the</div><div class="chips">' + pick('setbside', 'l', 'Left screen', holeLeft()) + pick('setbside', 'r', 'Right screen', !holeLeft()) + '</div>' : '') +
      (n ? '' : '<div class="muted small" style="margin-top:6px">To stretch: F11 only fills one screen. Run the Stretch Bridge file on your PC (2 or 3 screens), or un-maximize the window and drag its edges across them.</div>');
  }
  // Bridge columns: what you build on the left (Station, Gear), what you send and discover on the right (Trips, Deep and Log).
  function bridgeCols() {
    return { eng: [colBuild(), colGear()], scope: pStrip(), comms: [inSettings() ? pSettings() : colTrips(), colFound()] };
  }
  // The columns stay in the page between redraws, so their scroll position does too.
  function setCols(col, title, parts) {
    var hv = col.getElementsByClassName('half');
    if (hv.length !== parts.length) {
      col.innerHTML = '<h2 class="sta">' + title + '</h2>' + parts.map(function () { return '<div class="half"></div>'; }).join('');
      col.style.setProperty('--n', parts.length); hv = col.getElementsByClassName('half');
    }
    for (var i = 0; i < parts.length; i++) hv[i].innerHTML = parts[i];
  }
  function keepFields() {            // typed text in the sync / import boxes survives a re-render
    var kept = {}, f = document.querySelectorAll('input[id], textarea[id]'), i;
    for (i = 0; i < f.length; i++) kept[f[i].id] = { v: f[i].value, focus: document.activeElement === f[i], a: f[i].selectionStart, b: f[i].selectionEnd };
    return kept;
  }
  function restoreFields(kept) {
    for (var id in kept) {
      var e = document.getElementById(id);
      if (!e || e.readOnly || id === 'exp') continue;
      if (e.value !== kept[id].v) e.value = kept[id].v;
      if (kept[id].focus) { try { e.focus(); e.setSelectionRange(kept[id].a, kept[id].b); } catch (x) {} }
    }
  }
  function render() {
    var kept = keepFields(), ae = document.activeElement, fk = ae && ae.getAttribute && ae.getAttribute('data-f');
    renderNav();
    var wide = isWide();
    document.body.classList.toggle('wide', wide);
    var bn = wide ? bridgeN() : 0, br = bn > 0, turned = bn !== brLast;
    brLast = bn;
    document.body.classList.toggle('bridge', br);
    document.body.classList.toggle('bridge2', bn === 2);
    document.body.classList.toggle('holeleft', bn === 2 && holeLeft());
    if (turned) applyUi();
    var p = $('panel');
    if (br) {
      p.innerHTML = '';
      var bc = bridgeCols();
      setCols($('colL'), 'Engineering', bc.eng); $('colM').innerHTML = bc.scope; setCols($('colR'), 'Comms', bc.comms);
    } else if (wide) {
      p.innerHTML = '';
      var c = wideCols();
      $('colL').innerHTML = c[0]; $('colM').innerHTML = c[1]; $('colR').innerHTML = c[2];
    } else {
      $('colL').innerHTML = ''; $('colM').innerHTML = ''; $('colR').innerHTML = '';
    }
    var html = wide ? '' : tab === 'home' ? pHome() : tab === 'station' ? pStation() : tab === 'gear' ? pGear() : tab === 'trips' ? pTrips() : tab === 'deep' ? pDeep() : tab === 'diary' ? pLogbook() : tab === 'stats' ? pStats() : tab === 'help' ? pHelp() : pMore();
    if (!wide) p.innerHTML = html;
    if (!S.ev.pending) evOpen = false;
    $('evbar').innerHTML = S.ev.pending ? '<button class="evbtn" data-act="evopen"><span aria-hidden="true">\ud83d\udce1</span><b>' + esc(E.EVENTS[S.ev.pending.id].title) + '</b><small data-bind="evleft"></small><i>Tap to look</i></button>' : '';
    var sf = $('signalfx'), sy0 = sf ? sf.scrollTop : 0;
    renderDive();
    $('modal-root').innerHTML = modalHtml() || signalHtml();
    if ((sf = $('signalfx'))) sf.scrollTop = sy0;
    drawnN = -1;
    restoreFields(kept);
    if (turned && scene) scene.resize();
    renderTip();
    if (fk) { var fe = document.querySelector('[data-f="' + fk + '"]'); if (fe) fe.focus({ preventScroll: true }); }
    refresh();
    lastSig = sigNow();
  }

  // ---------- actions ----------
  var BUYS = ['reroll', 'signal', 'echo', 'wsbuy', 'wspick', 'buy', 'upg', 'orbit', 'orbitset', 'bay', 'ring', 'micro', 'opstart', 'xpstart', 'tuneall', 'next', 'launch', 'fire', 'rescue', 'gbuild', 'gslot', 'gtrack', 'dvstart'];
  function syncLite() { if (scene && appliedLite !== S.set.lite) { appliedLite = S.set.lite; scene.setLite(appliedLite); } }
  function act(a, el) {
    var id = el.getAttribute('data-id'), r;
    switch (a) {
      case 'tab': dgClose(); tab = id; window.scrollTo(0, 0); exportText = ''; syShow = false; break;
      case 'gearbtn': dgClose(); if (inSettings()) tab = backTab; else { backTab = tab; tab = 'more'; } window.scrollTo(0, 0); exportText = ''; syShow = false; break;
      case 'go': goTo(id); return;
      case 'dish':
        if (!sy || !sy.cfg()) { if (!inSettings()) backTab = tab; goTo('more'); var sc = $('sec-sync'); if (sc) sc.scrollIntoView({ block: 'start' }); return; }
        sy.sync('manual').then(function (x) { if (x.kind !== 'pushed') syncMsg(x); else refresh(); }, function () { toast('Sync hit an error.'); });
        refresh(); return;
      case 'planopen': planOpen = !planOpen; break;
      case 'logall': logAll = !logAll; break;
      case 'xpinfo': xpOpen = xpOpen === id ? '' : id; break;
      case 'pw': r = E.movePower(S, id, +el.getAttribute('data-d')); buzz(); break;
      case 'pweven': r = E.evenPower(S); break;
      case 'echo': r = E.buyEcho(S, id); break;
      case 'keeppart': r = E.pickKeep(S, +id); break;
      case 'keepperk': r = E.pickCarry(S, id); break;
      case 'post': r = E.postLead(S, id, el.getAttribute('data-who')); buzz(); break;
      case 'answer': r = E.answerAlert(S); buzz(); break;
      case 'algo': goAlert(); return;
      case 'setfull': fsSet(!fsPref()); break;
      case 'setmute': window.EHHum.setMuteBg(!window.EHHum.muteBg()); break;
      case 'buy': r = E.buyQty(S, id, S.set.qty); break;
      case 'upg': r = E.buyUpgrade(S, id); break;
      case 'orbit': r = E.orbitCloser(S); sel.orbit = null; break;
      case 'back': r = E.orbitBack(S); sel.orbit = null; break;
      case 'bay': r = E.buildBay(S); break;
      case 'gbuild': r = E.buildGear(S, id); buzz(); break;
      case 'gtrack': r = E.setTrack(S, id); break;
      case 'gslot': r = E.toggleSlot(S, id); break;
      case 'hullkit': r = E.useHullKit(S); break;
      case 'dest': sel.dest = id; break;
      case 'len': sel.len = +id; break;
      case 'lead': sel.lead = id; break;
      case 'signal': r = E.pickSignal(S, id, chalOn); chalOn = false; clearGear(); break;
      case 'plain': r = E.pickSignal(S, null, chalOn); chalOn = false; break;
      case 'sigchal': chalOn = !chalOn; break;
      case 'reroll': r = E.rerollSignal(S); chalOn = false; break;
      case 'dropchal': if (dropArm > Date.now()) { r = E.dropChallenge(S); dropArm = 0; } else { dropArm = Date.now() + 4000; setTimeout(function () { lastSig = ''; }, 4100); } break;
      case 'gear': sel[id] = !sel[id]; if (sel[id] && E.KIT_IDS.indexOf(id) >= 0) sel.raw = false; break;
      case 'raw': sel.raw = !sel.raw; if (sel.raw) E.KIT_IDS.forEach(function (k) { sel[k] = false; }); break;
      case 'launch': r = E.launch(S, sel.dest, sel.lead, gearSel(), undefined, false, selLen()); if (r.ok) clearGear(); break;
      case 'auto': r = E.setAuto(S, !S.auto.on); break;
      case 'relay': r = E.setRelay(S, !S.auto.relay.on); break;
      case 'relup': r = E.moveRelay(S, id, -1); break;
      case 'reldown': r = E.moveRelay(S, id, 1); break;
      case 'setres': r = E.setReserve(S, id); break;
      case 'stview': stView = id; window.scrollTo(0, 0); break;
      case 'wsbuy': r = E.wsBuy(S, id); if (r.ok) wsArm = Date.now() + 700; break;
      case 'wspick': r = E.wsPick(S, +id); break;
      case 'ocsys': sel.oc = id; break;
      case 'vent': r = E.vent(S); break;
      case 'sw': r = E.setSwitch(S, id, !S.con[id]); buzz(); break;
      case 'ping': r = E.ping(S); buzz(); break;
      case 'diallock': r = E.dialLock(S, dialV); dialWas = false; buzz(); break;
      case 'cover':
        coverAt = coverAt > Date.now() ? 0 : Date.now() + 6000; buzz(); clearTimeout(coverT);
        if (coverAt) coverT = setTimeout(function () { coverAt = 0; render(); }, 6100);
        break;
      case 'fire':
        if (!(coverAt > Date.now())) return;
        r = E.launchAll(S); coverAt = 0; clearTimeout(coverT); if (r.ok) S.con.used = true;
        swMsg = r.msg; clearTimeout(swT); swT = setTimeout(function () { swMsg = ''; }, 8000); break;      // the next tick redraws, never under a finger
      case 'intercom': icom = E.advise(S); S.con.used = true; buzz(); break;
      case 'icgo':
        var to = icom && icom.go; icom = null; if (to) { goTo(to); return; } break;
      case 'catbtn': r = { msg: CAT[catN++ % CAT.length] }; buzz(); break;
      case 'conhelp': conHelp = !conHelp; break;
      case 'orbitset': r = E.orbitTo(S, orbitAim()); if (r.ok) sel.orbit = null; break;
      case 'rescuer': sel.resc[id] = el.getAttribute('data-who'); break;
      case 'rescue': r = E.startRescue(S, +id, sel.resc[id], el.getAttribute('data-m')); break;
      case 'decode': r = E.decode(S, +id, +el.getAttribute('data-i')); break;
      case 'cats': r = E.petCats(S); break;
      case 'xpstart': r = E.startExperiment(S, id); break;
      case 'siglisten': r = E.sigListen(S); break;
      case 'ring': r = E.buildRing(S); break;
      case 'micro': r = E.buyMicro(S, +id); break;
      case 'opstart': r = E.startProblem(S, id); break;
      case 'qty': S.set.qty = id; break;
      case 'pin': r = E.setPin(S, el.getAttribute('data-k'), el.getAttribute('data-k') === 'micro' ? +id : id); break;
      case 'tuneall': r = E.tuneAll(S, false); r = r.n ? { ok: true, msg: 'Tuned ' + r.n + ' time' + (r.n > 1 ? 's' : '') + '.' } : { ok: false, msg: 'Nothing to tune yet.' }; tuneCache.t = 0; break;
      case 'fold': S.set.fold[id] = !S.set.fold[id]; break;
      case 'sethaptics': S.set.haptics = !S.set.haptics; if (S.set.haptics) buzz(); break;
      case 'sethold': S.set.hold = id; break;
      case 'setlite': S.set.lite = !S.set.lite; break;
      case 'setbg': try { localStorage.setItem(BGKEY, id); } catch (e) {} if (scene) scene.setBg(bgPref()); break;
      case 'setfmt': S.set.fmt = id; break;
      case 'settheme': try { localStorage.setItem(THKEY, id); } catch (e) {} applyTheme(); break;
      case 'setfps': try { localStorage.setItem(FPSKEY, id); } catch (e) {} if (scene) scene.setFps(fpsPref()); break;
      case 'setbridge': store(BRKEY, id); applyUi(); break;
      case 'setbside': store(SIDEKEY, id); break;
      case 'uireset': try { localStorage.removeItem(UIKEY); } catch (e) {} if ($('uiscale')) $('uiscale').value = 100; applyUi(); break;
      case 'allrings': showAllRings = !showAllRings; break;
      case 'stats': tab = 'stats'; window.scrollTo(0, 0); break;
      case 'help': tab = 'help'; window.scrollTo(0, 0); if (isWide()) ($('colR').querySelector('.half') || $('colR')).scrollTop = 0; break;
      case 'tutok': S.tut.seen[id] = true; break;
      case 'tutoff': S.set.tut = false; r = { msg: 'Tips off. Turn them back on in More.' }; break;
      case 'sethum': window.EHHum.set(!window.EHHum.pref()); break;
      case 'settut': S.set.tut = !S.set.tut; break;
      case 'tutreplay': S.tut.seen = {}; S.set.tut = true; r = { msg: 'Tips are on again.' }; break;
      case 'next':
        var nx = nextUp();
        if (nx) r = nx.kind === 'ring' ? E.buildRing(S) : nx.kind === 'micro' ? E.buyMicro(S, nx.id) : E.startProblem(S, nx.id);
        nextCache = null; break;
      case 'beat':
        var bc = el.getAttribute('data-c'), bi = +el.getAttribute('data-i');
        if (!beatArm(id + ':' + bi)) return;
        r = E.beatPick(S, +id, bi, /^\d$/.test(bc) ? +bc : bc); break;
      case 'beattune': if (!beatArm(id + ':' + el.getAttribute('data-i'))) return; dgOpen('b', +id, +el.getAttribute('data-i')); break;
      case 'dgopen': dgOpen(+id, +el.getAttribute('data-i')); break;
      case 'dgpad': dgTap(+el.getAttribute('data-pad')); return;
      case 'dgreplay': if (dg) dgShow(200); return;
      case 'dgsound': try { localStorage.setItem(DGKEY, soundOn() ? '0' : '1'); } catch (e) {} beep(1); break;
      case 'dgclose': dgClose(); break;
      case 'evopen': evOpen = true; evArm = Date.now() + 900; break;
      case 'evclose': evOpen = false; break;
      case 'evpick': r = E.chooseEvent(S, id); evOpen = false; break;
      case 'logsec': logSec = id; break;
      case 'dvlead': sel.diver = id; break;
      case 'dvstart': r = E.diveStart(S, sel.diver); if (r.ok) { r.msg = ''; openDive(); } break;
      case 'dvopen': openDive(); break;
      case 'dvclose': closeDive(); break;
      case 'dvgo': r = E.diveEnter(S, +id); break;
      case 'dvpick': r = E.diveChoose(S, id); diveDone(r); break;
      case 'dvspecial': r = E.diveSpecial(S); diveDone(r); break;
      case 'dvdeep': r = E.diveDeeper(S); break;
      case 'dvbank': r = E.diveBank(S); diveDone(r); break;
      case 'ok': if (awayReport) awayReport = null; else S.queue.shift(); break;
      case 'sycreate': syLock(sy.setup($('syurl') && $('syurl').value), 'setup'); return;
      case 'sylink': syLock(sy.link($('sylink') && $('sylink').value), 'link'); return;
      case 'sysync': syLock(sy.sync('manual'), 'manual'); return;
      case 'sycode': syShow = !syShow; break;
      case 'sycopy':
        try { navigator.clipboard.writeText(sy.linkString()).then(function () { toast('Link code copied.'); }, function () { var t = $('sycodeout'); if (t) t.select(); toast('Select and copy the code.'); }); } catch (e) { var t2 = $('sycodeout'); if (t2) t2.select(); }
        return;
      case 'syswap': if (!sy.swap()) toast('Nothing to swap to.'); return;
      case 'syunlink': sy.unlink(); syShow = false; toast('Unlinked. Your save on this device is untouched.'); break;
      case 'savenow': save(true); toast('Saved.'); break;
      case 'export': exportText = E.exportSave(S); break;
      case 'copy':
        try { navigator.clipboard.writeText(exportText).then(function () { toast('Copied.'); }, function () { var t = $('exp'); t.select(); toast('Select and copy the text.'); }); } catch (e) { var t = $('exp'); if (t) t.select(); }
        return;
      case 'import':
        var ta = $('imp'), ns = ta && ta.value ? E.importSave(ta.value) : null;
        if (!ns) { toast('That save string did not work.'); return; }
        S = ns; S.wall = Date.now(); setRun(); save(true); toast('Save imported.'); break;
      case 'restorebak':
        try { var b = localStorage.getItem(BAK), bs = b ? E.deserialize(b) : null; if (!bs) { toast('No backup yet.'); return; } S = bs; S.wall = Date.now(); setRun(); save(true); toast('Backup restored.'); } catch (e) { toast('No backup yet.'); return; }
        break;
      case 'reset':
        if (resetArm > Date.now()) { try { localStorage.setItem(BAK, E.serialize(S)); } catch (e) {} S = E.newState(); S.wall = Date.now(); S.created = S.wall; resetArm = 0; tab = 'home'; backTab = 'home'; setRun(); save(true); toast('Game reset. (Old save kept as a backup.)'); }
        else { resetArm = Date.now() + 4000; setTimeout(function () { if (resetArm && resetArm <= Date.now()) { resetArm = 0; lastSig = ''; } }, 4200); }
        break;
    }
    if (r && r.ok && BUYS.indexOf(a) >= 0) buzz();
    if (r && r.msg) toast(r.msg);
    syncLite();
    rdCache.t = 0;
    lastDiary = S.diary[S.diary.length - 1];
    nextCache = null;
    save(true);
    render();
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el || el.disabled) return;
    if (el.hasAttribute('data-hold') && ev.detail !== 0) return;      // a pointer press already did its buy on pointerdown; only keyboard clicks (detail 0) come through here
    act(el.getAttribute('data-act'), el);
  });

  // ---------- press and hold to buy (Build, Tune, modules) ----------
  // The first buy happens on pointerdown, then it repeats: slow at first, then faster. It stops on release/cancel, when the next one is
  // not affordable, or when the finger leaves the button. The panel is not re-rendered while holding, so the pressed button stays put.
  var HOLD_MUL = { slow: 1.6, normal: 1, fast: 0.6 };
  function holdStep(h) {
    var key = h.el.getAttribute('data-can');
    if (!can(key)) return false;
    var id = h.el.getAttribute('data-id'), r = h.a === 'buy' ? E.buyQty(S, id, S.set.qty) : E.buyMicro(S, +id);
    if (!r || !r.ok) return false;
    buzz(); nextCache = null; rdCache.t = 0; tuneCache.t = 0; h.last = Date.now(); h.n++;
    refresh();
    return true;
  }
  function holdInside(h) {
    if (!h.el.isConnected) return false;
    var b = h.el.getBoundingClientRect();
    return h.x >= b.left && h.x <= b.right && h.y >= b.top && h.y <= b.bottom;
  }
  function holdNext(h) {
    var m = HOLD_MUL[S.set.hold] || 1, wait = h.n <= 1 ? 460 * m : Math.max(70, 250 * Math.pow(0.88, h.n - 2)) * m;
    h.timer = setTimeout(function () {
      if (hold !== h) return;
      if (!holdInside(h) || Date.now() - h.last < 40 || !holdStep(h)) { stopHold(); return; }
      holdNext(h);
    }, wait);
  }
  function stopHold() {
    var h = hold; if (!h) return;
    hold = null; clearTimeout(h.timer);
    nextCache = null; lastDiary = S.diary[S.diary.length - 1];
    save(true); render();
  }
  document.addEventListener('pointerdown', function (ev) {
    if (ev.button > 0) return;
    var el = ev.target.closest ? ev.target.closest('[data-hold]') : null;
    if (!el || el.disabled) return;
    if (hold && hold.pid === ev.pointerId) return;
    if (hold) stopHold();
    var h = { a: el.getAttribute('data-act'), el: el, pid: ev.pointerId, x: ev.clientX, y: ev.clientY, n: 0, last: 0, timer: 0 };
    press(ev, function () {
      if (!holdStep(h)) { toast(h.a === 'buy' ? 'Not enough energy.' : 'Not enough resources.'); return; }
      hold = h; holdNext(h);
    });
  });
  ['pointerup', 'pointercancel'].forEach(function (n) { document.addEventListener(n, function (ev) { if (hold && (ev.pointerId === hold.pid || ev.pointerId === undefined)) stopHold(); }, true); });
  document.addEventListener('pointermove', function (ev) {
    if (!hold || ev.pointerId !== hold.pid) return;
    hold.x = ev.clientX; hold.y = ev.clientY;
    if (!holdInside(hold)) stopHold();
  }, true);
  window.addEventListener('blur', stopHold);
  document.addEventListener('contextmenu', function (ev) { if (ev.target.closest && ev.target.closest('[data-hold]')) ev.preventDefault(); });   // no context menu from a long press
  document.addEventListener('selectstart', function (ev) { if (ev.target && ev.target.closest && ev.target.closest('[data-hold]')) ev.preventDefault(); });

  // ---------- v0.3.6: milestone flashes ----------
  // A ring built, a problem solved, a rescue done, the Deep opening or a new destination: a short banner plus a soft glow around the scene.
  // Fades by itself, no tap, no popup. Reduced motion / calm scene: no glow, just a plain quiet line for a few seconds.
  var mile = null, flashT = 0, GLOW = { ring: 'rgba(207,233,255,.5)', problem: 'rgba(139,123,255,.55)', rescue: 'rgba(95,211,154,.5)', unlock: 'rgba(255,157,61,.55)' };
  var RGLOW = { all: 'rgba(207,233,255,.5)', energy: 'rgba(255,179,71,.55)', research: 'rgba(139,123,255,.55)', supplies: 'rgba(95,211,154,.5)' };
  var rmq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function milePlain() { return !!((rmq && rmq.matches) || (S.set && S.set.lite)); }
  function mileSnap() {
    var d = {}; E.DEST_IDS.forEach(function (id) { d[id] = !!E.destUnlocked(S, id); });
    var sv = []; for (var id in S.op.solved) if (S.op.solved[id]) sv.push(id);
    return { S: S, rings: S.obs.rings, solved: sv, front: S.op.frontier, rescues: S.rescues, deep: !!S.flags.deep, dests: d };
  }
  function flash(kind, text, rk) {
    var f = $('flash'), g = $('glow'); if (!f || !g) return;
    var plain = milePlain();
    clearTimeout(flashT);
    f.className = ''; g.className = ''; void f.offsetWidth;          // restart the fade if one is still showing
    f.textContent = text; f.style.setProperty('--fc', kind === 'ring' ? (RGLOW[rk] || GLOW.ring).replace(/,\.\d+\)/, ',1)') : GLOW[kind].replace(/,\.\d+\)/, ',1)'));
    g.style.setProperty('--gc', kind === 'ring' ? (RGLOW[rk] || GLOW.ring) : GLOW[kind]);
    if (plain) { f.className = 'plain'; f.style.opacity = '.85'; flashT = setTimeout(function () { f.className = ''; f.style.opacity = ''; f.textContent = ''; }, 4200); return; }
    f.style.opacity = ''; f.className = 'go'; g.className = 'go';
    flashT = setTimeout(function () { f.className = ''; g.className = ''; f.textContent = ''; }, 3800);
  }
  function milestones() {
    var cur = mileSnap(), old = mile; mile = cur;
    if (!old || old.S !== S || awayReport) return;                                    // first look, a replaced save (import, sync, reset) or time away: stay quiet
    if (cur.rings < old.rings || cur.rescues < old.rescues) return;
    var out = [], i, id;
    if (cur.rings > old.rings) out.push({ k: 'ring', t: 'Ring ' + cur.rings + ' built', rk: E.ringKind(cur.rings - 1) });
    for (i = 0; i < cur.solved.length; i++) if (old.solved.indexOf(cur.solved[i]) < 0) out.push({ k: 'problem', t: 'Solved: ' + (E.OP[cur.solved[i]] ? E.OP[cur.solved[i]].name : 'an open problem') });
    if (cur.front > old.front) out.push({ k: 'problem', t: 'A new question answered' });
    if (cur.rescues > old.rescues) out.push({ k: 'rescue', t: 'Rescue done. They are home.' });
    if (cur.deep && !old.deep) out.push({ k: 'unlock', t: 'New tier open: the Deep' });
    for (id in cur.dests) if (cur.dests[id] && !old.dests[id]) out.push({ k: 'unlock', t: 'New destination: ' + E.DESTS[id].name });
    if (out.length) { var o = out[out.length - 1]; flash(o.k, out.length > 1 ? out[0].t + ' \u00b7 ' + o.t : o.t, o.rk); }
  }

  document.addEventListener('input', function (ev) {
    if (ev.target && ev.target.id === 'uiscale') { try { localStorage.setItem(UIKEY, String(+ev.target.value / 100)); } catch (e) {} applyUi(); }
    var id = ev.target && ev.target.id;
    if (id !== 'humvol' && id !== 'dgvol') return;
    if (id === 'humvol') window.EHHum.setVol(+ev.target.value);
    else { try { localStorage.setItem(DGVKEY, ev.target.value); } catch (e) {} }
    $(id + 'val').textContent = ev.target.value + '%';
  });
  document.addEventListener('change', function (ev) { if (ev.target && ev.target.id === 'dgvol') beep(1); });    // hear the new note volume
  document.addEventListener('pointerdown', function (ev) { if (ev.target && /^(uiscale|humvol|dgvol)$/.test(ev.target.id)) uiDrag = true; }, true);
  window.addEventListener('pointerup', function () { uiDrag = false; });
  window.addEventListener('pointercancel', function () { uiDrag = false; });
  window.addEventListener('resize', applyUi);

  // v0.4.2.2: full screen is a setting (this device only). Browsers only allow it from a tap, so after reopening the app or coming back to it,
  // the next tap puts it back. Swiping out is respected until then.
  var fsDone = false;
  function fsCan() { return !!document.documentElement.requestFullscreen; }
  function fsPref() { try { return localStorage.getItem(FSKEY) === '1'; } catch (e) { return false; } }
  function fsEnter() {
    if (!fsCan() || document.fullscreenElement) { fsDone = true; return; }
    var p = document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    if (p && p.then) p.then(function () { fsDone = true; }, function () {});
  }
  function fsSet(on) {
    try { localStorage.setItem(FSKEY, on ? '1' : '0'); } catch (e) {}
    if (on) fsEnter(); else if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
  }
  document.addEventListener('click', function (ev) {
    if (fsDone || !fsPref() || (ev.target.closest && ev.target.closest('[data-act="setfull"]'))) return;
    fsEnter();
  }, true);
  document.addEventListener('visibilitychange', function () { if (document.hidden) fsDone = false; });

  // ---------- v0.4.0: hold to fall in ----------
  var fallHold = null, FALL_HOLD = 1600, fallAnim = null;
  function fallStop() { if (!fallHold) return; clearTimeout(fallHold.t); fallHold.el.classList.remove('holding'); fallHold = null; }
  function fallStart(el) {
    if (fallHold || fallAnim) return;
    el.classList.add('holding');
    fallHold = { el: el, t: setTimeout(function () { fallStop(); doFall(); }, FALL_HOLD) };
  }
  function fallEl(ev) { return ev.target && ev.target.closest ? ev.target.closest('[data-fall]') : null; }
  document.addEventListener('pointerdown', function (ev) { var el = fallEl(ev); if (el && ev.button === 0) fallStart(el); });
  ['pointerup', 'pointercancel'].forEach(function (n) { window.addEventListener(n, fallStop); });
  document.addEventListener('pointerout', function (ev) { if (fallHold && fallEl(ev) === fallHold.el && !fallHold.el.contains(ev.relatedTarget)) fallStop(); });
  document.addEventListener('keydown', function (ev) { var el = fallEl(ev); if (el && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); if (!ev.repeat) fallStart(el); } });
  document.addEventListener('keyup', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') fallStop(); });
  document.addEventListener('contextmenu', function (ev) { if (fallEl(ev)) ev.preventDefault(); });
  // v0.4.1.1: hold to launch every free rail from Home or the ready strip (same as the Console switch, no accidental launches)
  var RAIL_HOLD = 900;
  function railStop() { if (!railHold) return; clearTimeout(railHold.t); railHold.el.classList.remove('holding'); railHold = null; }
  function railStart(el) {
    if (railHold) return;
    el.classList.add('holding');
    railHold = { el: el, t: setTimeout(function () {
      railStop();
      var r = E.launchAll(S); if (r.ok) { S.con.used = true; buzz(); save(true); }
      toast(r.msg); render();
    }, RAIL_HOLD) };
  }
  function railEl(ev) { return ev.target && ev.target.closest ? ev.target.closest('[data-rails]') : null; }
  document.addEventListener('pointerdown', function (ev) { var el = railEl(ev); if (el && ev.button === 0 && !tap.dead) railStart(el); });
  ['pointerup', 'pointercancel', 'blur'].forEach(function (n) { window.addEventListener(n, railStop); });
  document.addEventListener('pointermove', function (ev) { if (railHold && ev.pointerType !== 'mouse' && tap.dead) railStop(); });
  document.addEventListener('pointerout', function (ev) { if (railHold && railEl(ev) === railHold.el && !railHold.el.contains(ev.relatedTarget)) railStop(); });
  document.addEventListener('keydown', function (ev) { var el = railEl(ev); if (el && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); if (!ev.repeat) railStart(el); } });
  document.addEventListener('keyup', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') railStop(); });
  document.addEventListener('contextmenu', function (ev) { if (railEl(ev)) ev.preventDefault(); });
  function doFall() {
    var r = E.fallIn(S);
    if (!r.ok) { toast(r.msg); return; }
    try { localStorage.setItem(PREFALL, E.serialize(S)); } catch (e) {}      // a local copy of the run you just left
    stopHold(); dgClose();
    S = r.state; sel.resc = {}; sel.orbit = null; awayReport = null; evOpen = false; nextCache = null; lastSig = ''; tuneCache.t = 0; rdCache.t = 0;
    lastDiary = S.diary[S.diary.length - 1];
    try { localStorage.setItem(BAK, E.serialize(S)); lastBak = Date.now(); } catch (e) {}      // "Restore backup" must not undo a fall by accident
    setRun(); save(true); syncLite(); buzz();
    playFall(r.echoes);
    render();
    if (sy && sy.cfg()) sy.sync('fall').then(function (x) { if (x.kind === 'refused') syncMsg(x); });
  }
  // About 8 s in the scene window: the station stretches and reddens, it goes dark, a new signal arrives. Tap to skip.
  function playFall(echoes) {
    var st = $('stage'); if (!st) return;
    window.scrollTo(0, 0);
    var box = document.createElement('div'), cv = document.createElement('canvas'), txt = document.createElement('div');
    box.id = 'fallfx'; box.setAttribute('role', 'status'); box.appendChild(cv); box.appendChild(txt); st.appendChild(box);
    var still = S.set.lite || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    var LINES = [[0, 'The station lets go.'], [3600, ''], [5200, 'A new signal. It is your own.'], [6600, echoes + ' Echoes. Build again.']];
    var w = st.clientWidth || 360, h = st.clientHeight || 220, k = window.devicePixelRatio || 1, c = cv.getContext('2d'), t0 = performance.now(), raf = 0;
    cv.width = w * k; cv.height = h * k;
    function end() { cancelAnimationFrame(raf); clearTimeout(fallAnim); fallAnim = null; box.remove(); lastSig = ''; render(); }
    box.addEventListener('click', function (ev) { ev.stopPropagation(); end(); });
    fallAnim = setTimeout(end, still ? 5000 : 8200);
    if (still) { box.className = 'still'; txt.textContent = 'You fell in. A new signal arrived: your own. ' + echoes + ' Echoes. Tap to continue.'; return; }
    function frame(now) {
      var t = now - t0, i, line = '';
      for (i = 0; i < LINES.length; i++) if (t >= LINES[i][0]) line = LINES[i][1];
      if (txt.textContent !== line) txt.textContent = line;
      c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#05030c'; c.fillRect(0, 0, w, h);
      var cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.13, p = Math.min(1, t / 3600), dark = Math.max(0, Math.min(1, (t - 3000) / 900));
      if (dark < 1) {
        c.globalAlpha = 1 - dark;
        var glow = c.createRadialGradient(cx, cy, R, cx, cy, R * 2.6); glow.addColorStop(0, 'rgba(255,170,80,.9)'); glow.addColorStop(1, 'rgba(255,90,60,0)');
        c.fillStyle = glow; c.beginPath(); c.arc(cx, cy, R * 2.6, 0, 7); c.fill();
        c.fillStyle = '#000'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill();
        // the station: slides in toward the hole, drawn long and thin, turning red
        var q = p * p, d = (w * 0.38) * (1 - q) + R * q, sx = 1 + q * 7, sy = 1 - q * 0.8;
        c.save(); c.translate(cx + d, cy); c.scale(sx * (1 - q * 0.6), sy);
        c.fillStyle = 'rgb(' + Math.round(190 + 65 * q) + ',' + Math.round(215 - 170 * q) + ',' + Math.round(245 - 210 * q) + ')';
        c.fillRect(-9, -5, 18, 10); c.fillRect(-20, -2, 9, 4); c.fillRect(11, -2, 9, 4); c.fillRect(-2, -12, 4, 7);
        c.restore(); c.globalAlpha = 1;
      }
      if (t > 4600) for (i = 0; i < 4; i++) {
        var a = ((t - 4600) / 1500 - i * 0.28); if (a <= 0 || a >= 1) continue;
        c.strokeStyle = 'rgba(150,220,255,' + (1 - a).toFixed(3) + ')'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, a * Math.min(w, h) * 0.55, 0, 7); c.stroke();
      }
      if (t > 4600) { c.fillStyle = '#cfe9ff'; c.beginPath(); c.arc(cx, cy, 3 + Math.sin(t / 120), 0, 7); c.fill(); }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  }

  // v0.3.13.1: alerts come more often while you are actually playing
  var lastTouch = 0;
  function activity() { var n = Date.now(); if (S && n - lastTouch > 5000) { lastTouch = n; E.touch(S); } }
  ['pointerdown', 'keydown', 'wheel', 'pointermove'].forEach(function (n) { document.addEventListener(n, activity, { passive: true, capture: true }); });

  // ---------- main loop ----------
  function tick() {
    var now = Date.now(), el = (now - S.wall) / 1000;
    if (el < 0) { S.wall = now; el = 0; }
    if (el >= 30) {
      var rep = E.catchUp(S, now);
      if (rep.elapsed >= 30) awayReport = rep;
    } else { E.advance(S, el); S.wall = now; }
    var pend = S.ev.pending ? S.ev.pending.id + S.ev.pending.at : '';
    if (pend && pend !== lastPend && !dvOpen) toast('Something is drifting in. Tap the banner.');
    if (!dvOpen) lastPend = pend;      // the dive page covers the banner, so say it on the way out
    var ld = S.diary[S.diary.length - 1];     // quiet toast for a diary note that arrived on its own (a finished problem); never a popup
    if (ld !== lastDiary) { if (ld && ld.n && !awayReport) toast(ld.who === 'faculty' ? ld.text.split('. ')[0] + '.' : ld.text.length > 90 ? ld.text.slice(0, 88) + '\u2026' : ld.text); lastDiary = ld; }
    if (wasAuto && !S.auto.on && S.auto.why) toast('Repeat trip stopped.');
    if (wasRelay && !S.auto.relay.on && S.auto.relay.why) toast('Crew relay stopped.');
    wasAuto = S.auto.on; wasRelay = S.auto.relay.on;
    milestones();
    window.EHHum.weather(E.words.weather(S));
    sampleHist(false);
    save(false);
    if (sy && !document.hidden && sy.due()) sy.sync('auto').then(function (r) { if (r.kind === 'kept' || r.kind === 'refused') syncMsg(r); });
    if (!hold && !pressWait && !uiDrag && !grab && !fallHold && !railHold && sigNow() !== lastSig) render(); else refresh();
  }

  // v0.3.7.1: scene zoom buttons (the wheel, drag and pinch live in scene.js). Static DOM inside #stage, so a re-render never touches them.
  function zoomBar() {
    var st = $('stage'), bar = document.createElement('div');
    bar.id = 'zbar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Scene zoom');
    bar.innerHTML = [['wide', 'Wide'], ['hole', 'Hole'], ['station', 'Station'], ['track', 'Track station'], ['reset', 'Reset']].map(function (b) {
      return '<button type="button" data-zv="' + b[0] + '" aria-pressed="false">' + b[1] + '</button>'; }).join('');
    st.appendChild(bar);
    function sync(v) {
      var bs = bar.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++) {
        var k = bs[i].getAttribute('data-zv'), on = k === 'track' ? !!v.track : (k === 'wide' || k === 'hole' || k === 'station') ? v.preset === k : false;
        bs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      st.classList.toggle('zoomed', v.z > 1.001);
    }
    scene.onView = sync;
    bar.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button[data-zv]') : null; if (!b) return;
      var k = b.getAttribute('data-zv');
      if (k === 'track') scene.setTrack(!scene.view().track); else if (k === 'reset') scene.reset(); else scene.preset(k);
    });
    sync(scene.view());
  }

  // ---------- boot ----------
  function boot() {
    S = loadSave();
    var fresh = !S;
    if (fresh) { S = E.newState(); S.created = Date.now(); S.wall = Date.now(); }
    $('ver').textContent = 'v' + E.GAME_VERSION; applyUi();
    renderRes();
    scene = window.EHScene.create($('scene'), { state: function () { return S; }, E: E,
      // Bridge: the scene is drawn on a smaller logical canvas and scaled up, so the hole fills the middle monitor
      scale: function (h) { return document.body.classList.contains('bridge') ? Math.max(1, Math.min(4, h / 260)) : 1; },
      onView: function (v) { if (scene && scene.onView) scene.onView(v); },
      onCat: function () { var r = E.petCats(S); toast(r.msg); save(true); if (tab === 'station' || isWide()) render(); } });
    syncLite(); applyTheme(); scene.setBg(bgPref()); scene.setFps(fpsPref()); zoomBar();
    var now = Date.now(), el = (now - (S.wall || now)) / 1000;
    if (el >= 30) { var rep = E.catchUp(S, now); if (rep.elapsed >= 30) awayReport = rep; }
    S.wall = now;
    lastDiary = S.diary[S.diary.length - 1];
    mile = mileSnap();
    try {
      if (window.EHSync && window.crypto && window.crypto.subtle && window.fetch) {
        sy = window.EHSync.create({ E: E, now: Date.now, crypto: window.crypto, defaultUrl: SYNC_DEFAULT_URL, fetch: function (u, o) { return window.fetch(u, o); },
          store: { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, del: function (k) { try { localStorage.removeItem(k); } catch (e) {} } },
          getState: function () { return S; }, adopt: adoptCloud });
      }
    } catch (e) { sy = null; }
    sampleHist(true);
    render();
    save(true);
    if (sy && sy.cfg()) sy.sync('open').then(function (r) { if (r.kind === 'kept' || r.kind === 'refused') syncMsg(r); });
    if (mq) { var onMq = function () { stopHold(); lastSig = ''; applyUi(); render(); };
      if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
      // moving the window between one, two and three screens, or past the width where a third Engineering column fits
      var brT = 0; window.addEventListener('resize', function () { clearTimeout(brT); brT = setTimeout(function () { if (isWide() && (bridgeN() || brLast)) onMq(); }, 200); }); }
    var intro = document.getElementById('intro'); if (intro) setTimeout(function () { if (intro.parentNode) intro.parentNode.removeChild(intro); }, 2600);
    setInterval(tick, 250);
    scene.start();
    window.EHHum.init();
    document.addEventListener('visibilitychange', function () {
    if (document.hidden) { stopHold(); save(true); if (sy && sy.cfg() && Date.now() - syLastHide > 30000) { syLastHide = Date.now(); sy.sync('hide'); } } else tick();
  });
  window.addEventListener('online', function () { if (sy && sy.cfg()) sy.sync('online'); });
    window.addEventListener('pagehide', function () { save(true); });
    try { if (history.state && history.state.dv) history.replaceState(null, ''); } catch (e) {}
    window.addEventListener('popstate', function () { if (dvPop) { dvPop = false; return; } if (dvOpen) { dvOpen = false; dvEnd = ''; render(); } });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && dvOpen && !$('modal-root').firstChild) { closeDive(); render(); } });
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (nw) nw.addEventListener('statechange', function () { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Update ready. Reload to get it.'); });
        });
      }).catch(function () {});
    }
    window.__EH = { get sy() { return sy; }, get S() { return S; }, E: E, get sel() { return sel; }, get scene() { return scene; }, openEvent: function () { evOpen = true; evArm = Date.now() + 900; render(); } };   // handy for debugging/tests
  }
  boot();
})();
