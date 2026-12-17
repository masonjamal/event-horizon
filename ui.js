/* Event Horizon - UI. Renders panels, wires taps, saves progress. */
(function () {
  'use strict';
  var E = window.EH;
  var KEY = 'eh_save_v1', BAK = 'eh_save_v1_bak', BAD = 'eh_save_v1_corrupt';

  var S, tab = 'station', awayReport = null, lastSig = '', lastSave = 0, lastBak = 0, exportText = '', resetArm = 0;
  var evOpen = false, evArm = 0, lastPend = '', scene = null;
  var sel = { dest: 'debris', lead: null, tether: false, shield: false, resc: {} };
  var $ = function (id) { return document.getElementById(id); };

  // ---------- util ----------
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) {
    if (!isFinite(n)) return '0';
    var a = Math.abs(n);
    if (a < 1000) return a < 10 ? (Math.round(n * 10) / 10).toString() : Math.floor(n).toString();
    var u = ['K', 'M', 'B', 'T', 'Qa', 'Qi'], i = -1;
    while (Math.abs(n) >= 1000 && i < u.length - 1) { n /= 1000; i++; }
    return n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) + u[i];
  }
  function fmtRate(n) { return n < 10 ? n.toFixed(2) : fmt(n); }
  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return sec + 's';
    var m = Math.floor(sec / 60), s = sec % 60;
    if (m < 60) return m + 'm ' + (s < 10 ? '0' : '') + s + 's';
    var h = Math.floor(m / 60); return h + 'h ' + (m % 60) + 'm';
  }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function costStr(c) {
    var out = [];
    for (var k in c) out.push(fmt(Math.ceil(c[k])) + ' ' + k);
    return out.join(' + ');
  }
  function toast(msg) {
    if (!msg) return;
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('show'); }, 2200);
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
  function save(force) {
    var now = Date.now();
    if (!force && now - lastSave < 4000) return;
    lastSave = now; S.wall = S.wall || now;
    try {
      var cur = localStorage.getItem(KEY);
      if (cur && now - lastBak > 10 * 60 * 1000) { localStorage.setItem(BAK, cur); lastBak = now; }
      localStorage.setItem(KEY, E.serialize(S));
    } catch (e) {}
  }

  // ---------- bindings (live text/bars/enabled state, no re-render) ----------
  function can(key) {
    var p = key.split(':');
    switch (p[0]) {
      case 'b': return S.res.energy >= E.buildingCost(S, p[1]);
      case 'u': return E.canPay(S, E.UPGRADES[p[1]].cost);
      case 'orbit': var c = E.orbitCost(S); return !!c && E.canPay(S, c);
      case 'bay': return E.canPay(S, { energy: 100, supplies: 10 });
      case 'launch': return !!sel.lead && E.crewHome(S, sel.lead) && E.destUnlocked(S, sel.dest) && S.expeds.length < E.bayCap(S) &&
        E.canPay(S, E.addCost(E.launchCost(S, sel.dest, sel.lead), E.gearCost(gearSel())));
      case 'resc': var r = sel.resc[p[1]]; return !!r && E.crewHome(S, r) && E.canPay(S, E.RESCUE[p[2]].cost);
      case 'dec': return S.res.research >= E.decodeCost(S);
      case 'xp': return E.xpCanStart(S, p[1]).ok;
      case 'ev':      // choice buttons wake up a moment after the event opens, so a fast scoop tap can not land on one
        if (Date.now() < evArm) return false;
        var cs = E.eventChoices(S);
        for (var q = 0; q < cs.length; q++) if (cs[q].id === p[1]) return cs[q].can;
        return false;
    }
    return true;
  }
  function gearSel() { return { tether: sel.tether, shield: sel.shield }; }
  function riskText(r) { return pct(r) + ' risk'; }
  function bindText(key) {
    var p = key.split(':'), r = E.rates(S), i;
    switch (p[0]) {
      case 'energy': return fmt(S.res.energy);
      case 'research': return fmt(S.res.research);
      case 'supplies': return fmt(S.res.supplies);
      case 'exotic': return fmt(S.res.exotic);
      case 'rate': return r[p[1]] > 0 ? '+' + fmtRate(r[p[1]]) + '/s' : '\u00a0';
      case 'brate': var b = E.BUILDINGS[p[1]]; S.bld[p[1]]++; var r2 = E.rates(S); S.bld[p[1]]--; return b.res + ' +' + fmtRate(r2[b.res] - r[b.res]) + '/s each';
      case 'r': return r.radius + ' Rs';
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
        var d = E.DESTS[sel.dest];
        var unknown = E.riskUnknown(S, sel.dest);
        var rk = unknown ? 'risk ?? (Horizon cannot model it)' : riskText(E.tripRisk(S, sel.dest, sel.lead, gearSel()));
        return 'Cost ' + costStr(E.addCost(E.launchCost(S, sel.dest, sel.lead), E.gearCost(gearSel()))) + ' \u00b7 ' + fmtTime(d.dur) + ' \u00b7 ' + rk;
      case 'xpt': var xa = E.xpRunning(S, p[1]); return xa ? fmtTime(xa.end - S.clock) + ' left' : '';
      case 'evleft': return S.ev.pending ? fmtTime(S.ev.pending.exp - S.clock) + ' left' : '';
      case 'catch': return '';
    }
    return '';
  }
  function barVal(key) {
    var p = key.split(':'), i;
    switch (p[0]) {
      case 'hull': return S.hull / 100;
      case 'fat': return S.crew[p[1]].fatigue / 100;
      case 'exp': for (i = 0; i < S.expeds.length; i++) { var e = S.expeds[i]; if (e.id == p[1]) return (S.clock - e.start) / (e.end - e.start); } return 0;
      case 'resc': var st = E.findStrand(S, +p[1]); return st && st.rescue ? (S.clock - st.rescue.start) / (st.rescue.end - st.rescue.start) : 0;
      case 'xp': var xa = E.xpRunning(S, p[1]); return xa ? E.xpProgress(S, xa) : 0;
    }
    return 0;
  }
  function refresh() {
    var i, n;
    n = document.querySelectorAll('[data-bind]');
    for (i = 0; i < n.length; i++) { var t = bindText(n[i].getAttribute('data-bind')); if (n[i].textContent !== t) n[i].textContent = t; }
    n = document.querySelectorAll('[data-bar]');
    for (i = 0; i < n.length; i++) {
      var v = Math.max(0, Math.min(1, barVal(n[i].getAttribute('data-bar'))));
      n[i].style.width = (v * 100).toFixed(1) + '%';
      var p = n[i].parentNode;
      var k = n[i].getAttribute('data-bar').split(':')[0];
      if (k === 'hull') p.className = 'bar hull' + (S.hull < 30 ? ' low' : '');
      if (k === 'fat') p.className = 'bar' + (v > 0.6 ? ' fat' : '');
    }
    n = document.querySelectorAll('[data-can]');
    for (i = 0; i < n.length; i++) { var ok = can(n[i].getAttribute('data-can')); if (n[i].disabled === ok) n[i].disabled = !ok; }
  }

  // ---------- render ----------
  function chip(label, key) { return '<div class="chip"><small>' + label + '</small><b data-bind="' + key + '"></b><i data-bind="rate:' + key + '"></i></div>'; }
  function renderRes() { $('res').innerHTML = chip('Energy', 'energy') + chip('Research', 'research') + chip('Supplies', 'supplies') + chip('Exotic', 'exotic'); }

  var TABS = [['station', '\u25c9', 'Station'], ['orbit', '\u25ce', 'Orbit'], ['trips', '\u2197', 'Trips'], ['diary', '\u270e', 'Diary'], ['more', '\u22ef', 'More']];
  function renderNav() {
    $('nav').innerHTML = TABS.map(function (t) {
      var lock = t[0] === 'trips' && !S.flags.signal;
      var badge = t[0] === 'trips' && S.strand.length ? '<span class="badge"></span>' : '';
      return '<button data-act="tab" data-id="' + t[0] + '"' + (lock ? ' disabled' : '') + (tab === t[0] ? ' class="on"' : '') + '><b>' + t[1] + '</b>' + t[2] + badge + '</button>';
    }).join('');
  }

  function pStation() {
    var h = '<button class="scoop" data-act="scoop">Scoop plasma<span>+' + fmt(1 + S.bld.collector * 0.1) + ' energy per tap</span></button>';
    h += '<h2>Station modules</h2>';
    E.BUILDING_IDS.forEach(function (id) {
      var b = E.BUILDINGS[id];
      h += '<div class="card"><div class="row"><div><b>' + b.name + '</b> <span class="muted">\u00d7' + S.bld[id] + '</span><div class="muted small">' + b.desc + '</div></div>' +
        '<div class="right small muted" data-bind="brate:' + id + '"></div></div>' +
        '<button class="btn" data-act="buy" data-id="' + id + '" data-can="b:' + id + '">Build \u00b7 ' + fmt(E.buildingCost(S, id)) + ' energy</button></div>';
    });
    var ups = E.UPGRADE_IDS.filter(function (id) { return E.upgradeVisible(S, id); });
    h += '<h2>The Faculty</h2>';
    if (!ups.length) h += '<div class="card muted small">The Faculty is thinking. Build a couple of labs and new ideas will turn up.</div>';
    ups.forEach(function (id) {
      var u = E.UPGRADES[id];
      h += '<div class="card"><b>' + u.name + '</b><div class="small">' + u.fx + '</div><div class="muted small">' + u.blurb + '</div>' +
        '<button class="btn" data-act="upg" data-id="' + id + '" data-can="u:' + id + '">Research \u00b7 ' + costStr(u.cost) + '</button></div>';
    });
    var done = E.UPGRADE_IDS.filter(function (id) { return S.upg[id]; });
    if (done.length) h += '<div class="muted small" style="margin:4px 2px">Researched: ' + done.map(function (id) { return E.UPGRADES[id].name; }).join(', ') + '</div>';
    if (S.relics.length) h += '<div class="muted small" style="margin:6px 2px">Relics: ' + S.relics.map(function (id) { var r = E.RELICS.filter(function (x) { return x.id === id; })[0]; return r.name + ' (' + r.fx + ')'; }).join('; ') + '</div>';
    h += pExperiments();
    h += '<button class="btn alt" data-act="cats">\ud83d\udc08\u200d\u2b1b Nami &amp; Jinx</button>';
    return h;
  }

  function pExperiments() {
    if (!S.flags.xpIntro && !S.xp.active.length && !Object.keys(S.xp.done).length) return '';
    var h = '<h2>Faculty experiments</h2>', any = false;
    S.xp.active.forEach(function (a) {
      var x = E.XP[a.id]; any = true;
      h += '<div class="card"><div class="row"><div><b>' + x.name + '</b><div class="muted small">Running. It keeps going while the app is closed.</div></div><div class="right small muted" data-bind="xpt:' + a.id + '"></div></div>' +
        '<div class="bar"><i data-bar="xp:' + a.id + '"></i></div><div class="muted small" style="margin-top:6px">Unlocks: ' + E.UPGRADES[x.unlock].name + '</div></div>';
    });
    E.XP_IDS.filter(function (id) { return E.xpVisible(S, id); }).forEach(function (id) {
      var x = E.XP[id]; any = true;
      h += '<div class="card"><b>' + x.name + '</b><div class="muted small">' + x.blurb + '</div>' +
        '<div class="small" style="margin-top:4px">Takes ' + fmtTime(E.xpDuration(S, id)) + ' \u00b7 unlocks <b>' + E.UPGRADES[x.unlock].name + '</b></div>' +
        '<button class="btn" data-act="xpstart" data-id="' + id + '" data-can="xp:' + id + '">Start \u00b7 ' + costStr(x.cost) + '</button></div>';
    });
    var done = E.XP_IDS.filter(function (id) { return S.xp.done[id]; });
    if (!any && !done.length) h += '<div class="card muted small">Nothing to test yet.</div>';
    if (S.xp.active.length >= E.xpCap(S)) h += '<div class="muted small" style="margin:4px 2px">The Faculty can run ' + E.xpCap(S) + ' experiment' + (E.xpCap(S) > 1 ? 's' : '') + ' at a time' + (E.xpCap(S) < 2 ? ' (10 labs make room for a second)' : '') + '.</div>';
    if (done.length) h += '<div class="muted small" style="margin:4px 2px">Finished: ' + done.map(function (id) { return E.XP[id].name; }).join(', ') + '</div>';
    return h;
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
      '<div class="ladder">' + E.ORBITS.map(function (r, i) { return '<i class="' + (i < S.orbit ? 'done' : i === S.orbit ? 'now' : '') + '" title="' + r + ' Rs"></i>'; }).join('') + '</div></div>';
    h += '<div class="muted small" style="margin:4px 2px">Closer orbits run the station deeper in the hole\'s time well: more of the outside universe arrives per station-second. Yield is dilation cubed. The tides get harsher too.</div>';
    h += c ? '<button class="btn go" data-act="orbit" data-can="orbit">Move closer to ' + E.ORBITS[S.orbit + 1] + ' Rs \u00b7 ' + costStr(c) + '</button>' : '<div class="card muted">You are as close as this station can go.</div>';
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

  function pTrips() {
    var h = '';
    if (!S.flags.signal) return '<div class="card muted">Nothing out there yet. Keep researching.</div>';
    if (!S.bayBuilt) {
      return '<div class="card"><b>Launch Bay</b><div class="muted small">A rail and a hangar so crew can go and look at the signal. Cost: 100 energy + 10 supplies.</div>' +
        '<button class="btn go" data-act="bay" data-can="bay">Build Launch Bay</button></div>';
    }
    // stranded first, they matter
    S.strand.forEach(function (st) {
      var n = E.CREW[st.crew].name;
      h += '<div class="card bad"><div class="row"><div><b>' + n + ' is stranded</b><div class="muted small">' + E.DESTS[st.dest].name + '</div></div></div>' +
        '<div class="small muted" style="margin-top:6px" data-bind="strt:' + st.id + '"></div>';
      st.logs.forEach(function (l, i) {
        h += '<div class="log' + (l.decoded ? '' : ' garb') + '">' + esc(l.decoded ? l.text : l.garbled);
        if (!l.decoded) h += '<br><button class="btn slim alt" data-act="decode" data-id="' + st.id + '" data-i="' + i + '" data-can="dec">Decode \u00b7 ' + E.decodeCost(S) + ' research</button>';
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
          h += '<button class="btn" data-act="rescue" data-id="' + st.id + '" data-m="' + m + '" data-can="resc:' + st.id + ':' + m + '">' + rm.name + ' \u00b7 ' + costStr(rm.cost) + ' \u00b7 ' + fmtTime(rm.dur) +
            '<br><span class="small muted">' + rm.desc + ' <span data-bind="rescrisk:' + st.id + ':' + m + '"></span></span></button>';
        });
      }
      h += '</div>';
    });
    // active expeditions
    if (S.expeds.length) {
      h += '<h2>Out now</h2>';
      S.expeds.forEach(function (e) {
        h += '<div class="card"><div class="row"><div><b>' + E.CREW[e.lead].name + '</b> \u2192 ' + E.DESTS[e.dest].name + '</div><div class="small muted" data-bind="expt:' + e.id + '"></div></div><div class="bar"><i data-bar="exp:' + e.id + '"></i></div></div>';
      });
    }
    // planner
    h += '<h2>Plan an expedition</h2><div class="card">';
    h += '<div class="small muted">Destination</div><div class="chips">';
    E.DEST_IDS.forEach(function (id) {
      var d = E.DESTS[id], un = E.destUnlocked(S, id);
      h += '<button class="pick' + (sel.dest === id ? ' on' : '') + '" data-act="dest" data-id="' + id + '"' + (un ? '' : ' disabled') + '>' + d.name + '<small>' + (un ? d.desc : 'Locked') + '</small></button>';
    });
    h += '</div>';
    var home = E.CREW_IDS.filter(function (id) { return E.crewHome(S, id); });
    if (!sel.lead || home.indexOf(sel.lead) < 0) sel.lead = home[0] || null;
    h += '<div class="small muted" style="margin-top:12px">Lead</div><div class="chips">' + E.CREW_IDS.map(function (id) {
      var ok = home.indexOf(id) >= 0;
      return '<button class="pick' + (sel.lead === id ? ' on' : '') + '" data-act="lead" data-id="' + id + '"' + (ok ? '' : ' disabled') + '><span class="dot" style="background:' + E.CREW[id].color + '"></span>' + E.CREW[id].name + '<small>' + (ok ? Math.round(S.crew[id].fatigue) + '% tired' : S.crew[id].status) + '</small></button>';
    }).join('') + '</div>';
    h += '<div class="small muted" style="margin-top:12px">Gear</div><div class="chips">' +
      '<button class="pick' + (sel.tether ? ' on' : '') + '" data-act="gear" data-id="tether">' + E.GEAR.tether.name + '<small>' + costStr(E.GEAR.tether.cost) + ' \u00b7 -10% risk</small></button>' +
      '<button class="pick' + (sel.shield ? ' on' : '') + '" data-act="gear" data-id="shield">' + E.GEAR.shield.name + '<small>' + costStr(E.GEAR.shield.cost) + ' \u00b7 -8% risk</small></button></div>';
    h += '<div class="small" style="margin-top:12px" data-bind="trip"></div>';
    if (sel.lead && S.crew[sel.lead].fatigue > 70) h += '<div class="small" style="margin-top:6px;color:var(--warn)">Vik: "' + E.CREW[sel.lead].name + ' should be in bed."</div>';
    if (S.expeds.length >= E.bayCap(S)) h += '<div class="small muted" style="margin-top:6px">The launch rail is busy.</div>';
    h += '<button class="btn go" data-act="launch" data-can="launch">Launch</button></div>';
    h += '<h2>Crew</h2>' + E.CREW_IDS.map(crewCard).join('');
    return h;
  }

  function pDiary() {
    var h = '<div class="muted small" style="margin:2px">The hole keeps notes. It is not trying to be helpful.</div>';
    if (!S.diary.length) return h;
    for (var i = S.diary.length - 1; i >= 0; i--) {
      var d = S.diary[i];
      h += '<div class="entry"><small>Entry ' + (i + 1) + ' \u00b7 station time ' + fmtTime(d.t) + '</small><p>' + esc(d.text) + '</p></div>';
    }
    return h;
  }

  function pMore() {
    var h = '<div class="card"><b>Event Horizon</b> <span class="muted">v' + E.GAME_VERSION + '</span><div class="muted small">Saves automatically on this device. Works offline once loaded.</div>' +
      '<div class="muted small" style="margin-top:6px">Station time ' + fmtTime(S.clock) + ' \u00b7 ' + S.rescues + ' rescues \u00b7 ' + S.ev.count + ' events \u00b7 ' + S.cats.pets + ' cat pets</div></div>';
    h += '<button class="btn" data-act="savenow">Save now</button>';
    h += '<button class="btn alt" data-act="export">Export save (copy to keep a backup)</button>';
    if (exportText) h += '<textarea id="exp" readonly>' + esc(exportText) + '</textarea><button class="btn alt" data-act="copy">Copy to clipboard</button>';
    h += '<textarea id="imp" placeholder="Paste a save string here to import it"></textarea><button class="btn alt" data-act="import">Import pasted save</button>';
    h += '<button class="btn alt" data-act="restorebak">Restore the automatic backup (10 min old at most)</button>';
    h += '<button class="btn alt" data-act="reset">' + (resetArm > Date.now() ? 'Tap again to erase everything' : 'Reset game') + '</button>';
    return h;
  }

  function modalHtml() {
    var m = null;
    if (awayReport) {
      var r = awayReport;
      m = { title: 'Welcome back', body: 'You were away ' + fmtTime(r.elapsed) + (r.capped ? ' (progress is capped at ' + fmtTime(E.OFFLINE_CAP) + ')' : '') + '.\n\nWhile you were gone: +' + fmt(r.energy) + ' energy, +' + fmt(r.research) + ' research, +' + fmt(r.supplies) + ' supplies' + (r.exotic > 0 ? ', +' + fmt(r.exotic) + ' exotic' : '') + '.' + (r.events > 0 ? '\n\n' + r.events + ' thing' + (r.events > 1 ? 's' : '') + ' happened. Next screens tell you.' : '') };
    } else if (S.queue.length) m = S.queue[0];
    else if (evOpen && S.ev.pending) {
      var d = E.EVENTS[S.ev.pending.id], cs = E.eventChoices(S);
      return '<div class="veil"><div class="modal" role="dialog" aria-modal="true"><h3>' + esc(d.title) + '</h3><p>' + esc(d.body(S)) + '</p>' +
        cs.map(function (q) {
          return '<button class="btn choice" data-act="evpick" data-id="' + q.id + '" data-can="ev:' + q.id + '"><b>' + esc(q.label) + '</b><br><span class="small muted">' + esc(q.desc) + (q.why && !q.can ? ' \u00b7 ' + esc(q.why) : '') + '</span></button>';
        }).join('') + '<button class="btn alt" data-act="evclose">Decide later</button></div></div>';
    }
    if (!m) return '';
    return '<div class="veil"><div class="modal" role="dialog" aria-modal="true"><h3>' + esc(m.title) + '</h3><p>' + esc(m.body) + '</p><button class="btn go" data-act="ok" autofocus>OK</button></div></div>';
  }

  function sigNow() {
    return [tab, S.queue.length, !!awayReport, Object.keys(S.upg).length, S.bld.collector, S.bld.lab, S.bld.farm, S.orbit, S.bayBuilt, !!S.flags.signal,
      S.expeds.map(function (e) { return e.id; }).join(),
      S.strand.map(function (t) { return t.id + ':' + t.logs.length + ':' + t.logs.filter(function (l) { return l.decoded; }).length + ':' + (t.rescue ? 1 : 0); }).join(),
      E.CREW_IDS.map(function (id) { return S.crew[id].status + (S.crew[id].bond || '') + S.crew[id].trips; }).join(),
      S.diary.length, S.breach, sel.dest, sel.lead, sel.tether, sel.shield, JSON.stringify(sel.resc), S.relics.length, exportText.length, resetArm > Date.now(),
      E.destUnlocked(S, 'ring'), E.destUnlocked(S, 'skirt'),
      S.ev.pending ? S.ev.pending.id + S.ev.pending.at : '', evOpen, S.xp.active.map(function (a) { return a.id; }).join(), Object.keys(S.xp.done).length, !!S.flags.xpIntro].join('|');
  }

  function render() {
    renderNav();
    var p = $('panel');
    var keepScroll = p.scrollTop;
    var html = tab === 'station' ? pStation() : tab === 'orbit' ? pOrbit() : tab === 'trips' ? pTrips() : tab === 'diary' ? pDiary() : pMore();
    p.innerHTML = html;
    if (!S.ev.pending) evOpen = false;
    $('evbar').innerHTML = S.ev.pending ? '<button class="evbtn" data-act="evopen"><span aria-hidden="true">\ud83d\udce1</span><b>' + esc(E.EVENTS[S.ev.pending.id].title) + '</b><small data-bind="evleft"></small><i>Tap to look</i></button>' : '';
    $('modal-root').innerHTML = modalHtml();
    refresh();
    lastSig = sigNow();
  }

  // ---------- actions ----------
  function act(a, el) {
    var id = el.getAttribute('data-id'), r;
    switch (a) {
      case 'tab': tab = id; window.scrollTo(0, 0); exportText = ''; break;
      case 'scoop': E.scoop(S); refresh(); return;
      case 'buy': r = E.buy(S, id); break;
      case 'upg': r = E.buyUpgrade(S, id); break;
      case 'orbit': r = E.orbitCloser(S); break;
      case 'back': r = E.orbitBack(S); break;
      case 'bay': r = E.buildBay(S); break;
      case 'dest': sel.dest = id; break;
      case 'lead': sel.lead = id; break;
      case 'gear': sel[id] = !sel[id]; break;
      case 'launch': r = E.launch(S, sel.dest, sel.lead, gearSel()); if (r.ok) { sel.tether = false; sel.shield = false; } break;
      case 'rescuer': sel.resc[id] = el.getAttribute('data-who'); break;
      case 'rescue': r = E.startRescue(S, +id, sel.resc[id], el.getAttribute('data-m')); break;
      case 'decode': r = E.decode(S, +id, +el.getAttribute('data-i')); break;
      case 'cats': r = E.petCats(S); break;
      case 'xpstart': r = E.startExperiment(S, id); break;
      case 'evopen': evOpen = true; evArm = Date.now() + 900; break;
      case 'evclose': evOpen = false; break;
      case 'evpick': r = E.chooseEvent(S, id); evOpen = false; break;
      case 'ok': if (awayReport) awayReport = null; else S.queue.shift(); break;
      case 'savenow': save(true); toast('Saved.'); break;
      case 'export': exportText = E.exportSave(S); break;
      case 'copy':
        try { navigator.clipboard.writeText(exportText).then(function () { toast('Copied.'); }, function () { var t = $('exp'); t.select(); toast('Select and copy the text.'); }); } catch (e) { var t = $('exp'); if (t) t.select(); }
        return;
      case 'import':
        var ta = $('imp'), ns = ta && ta.value ? E.importSave(ta.value) : null;
        if (!ns) { toast('That save string did not work.'); return; }
        S = ns; S.wall = Date.now(); save(true); toast('Save imported.'); break;
      case 'restorebak':
        try { var b = localStorage.getItem(BAK), bs = b ? E.deserialize(b) : null; if (!bs) { toast('No backup yet.'); return; } S = bs; S.wall = Date.now(); save(true); toast('Backup restored.'); } catch (e) { toast('No backup yet.'); return; }
        break;
      case 'reset':
        if (resetArm > Date.now()) { try { localStorage.setItem(BAK, E.serialize(S)); } catch (e) {} S = E.newState(); S.wall = Date.now(); S.created = S.wall; resetArm = 0; tab = 'station'; save(true); toast('Game reset. (Old save kept as a backup.)'); }
        else { resetArm = Date.now() + 4000; setTimeout(function () { if (resetArm && resetArm <= Date.now()) { resetArm = 0; lastSig = ''; } }, 4200); }
        break;
    }
    if (r && r.msg) toast(r.msg);
    save(true);
    render();
  }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if (!el || el.disabled) return;
    act(el.getAttribute('data-act'), el);
  });

  // ---------- main loop ----------
  function tick() {
    var now = Date.now(), el = (now - S.wall) / 1000;
    if (el < 0) { S.wall = now; el = 0; }
    if (el >= 30) {
      var rep = E.catchUp(S, now);
      if (rep.elapsed >= 30) awayReport = rep;
    } else { E.advance(S, el); S.wall = now; }
    var pend = S.ev.pending ? S.ev.pending.id + S.ev.pending.at : '';
    if (pend && pend !== lastPend) toast('Something is drifting in. Tap the banner.');
    lastPend = pend;
    save(false);
    if (sigNow() !== lastSig) render(); else refresh();
  }

  // ---------- boot ----------
  function boot() {
    S = loadSave();
    var fresh = !S;
    if (fresh) { S = E.newState(); S.created = Date.now(); S.wall = Date.now(); }
    $('ver').textContent = 'v' + E.GAME_VERSION;
    renderRes();
    scene = window.EHScene.create($('scene'), { state: function () { return S; }, E: E,
      onCat: function () { var r = E.petCats(S); toast(r.msg); save(true); if (tab === 'station') render(); } });
    var now = Date.now(), el = (now - (S.wall || now)) / 1000;
    if (el >= 30) { var rep = E.catchUp(S, now); if (rep.elapsed >= 30) awayReport = rep; }
    S.wall = now;
    render();
    save(true);
    setInterval(tick, 250);
    scene.start();
    document.addEventListener('visibilitychange', function () { if (document.hidden) save(true); else tick(); });
    window.addEventListener('pagehide', function () { save(true); });
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (nw) nw.addEventListener('statechange', function () { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('Update ready. Reload to get it.'); });
        });
      }).catch(function () {});
    }
    window.__EH = { get S() { return S; }, E: E, get sel() { return sel; }, get scene() { return scene; }, openEvent: function () { evOpen = true; evArm = Date.now() + 900; render(); } };   // handy for debugging/tests
  }
  boot();
})();
