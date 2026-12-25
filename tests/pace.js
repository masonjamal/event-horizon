// Multi-day pacing model: a casual player (two live sessions a day, the rest of the time away, offline capped at 12 h per absence).
// Run: node tests/pace.js [days] [sessionMinutes] [policy]   policy: saver | mixed | eager
const EH = require('../engine.js');
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const DAYS = +(process.argv[2] || 30), SCALE = +(process.argv[3] || 1), POLICY = process.argv[4] || 'mixed';
const rng = mulberry(+(process.env.SEED || 7)); let s = EH.newState();
if (process.env.TUNE) Object.assign(EH.LONG, JSON.parse(process.env.TUNE));
if (process.env.ECHO) for (const [k, v] of Object.entries(JSON.parse(process.env.ECHO))) Object.assign(EH.ECHO[k], v);
if (process.env.KNOWN) EH.FALL.known = +process.env.KNOWN;
const WORKSHOP = process.env.WS !== '0';      // WS=0 gives the old bot (no Workshop, no Overclock)
const SESSIONS = [15 * 60 * SCALE, 45 * 60 * SCALE];            // live seconds per session
const GAPS = [8 * 3600, 15 * 3600];                              // away seconds (the second one is capped at 12 h)
const CHOICE = ['nohair', 'area', 'censor', 'bekenstein', 'thermo', 'weak', 'paradox', 'holo', 'erepr'];
const milestones = {}; const mark = (k) => { if (milestones[k] === undefined) milestones[k] = s.clock / 86400; };

let sessLen = 0;
// v0.4.2: the bot dives whenever it can. DIVE=1 (default) banks after the finale, DIVE=deep goes all the way down, DIVE=0 never dives.
const DIVE = process.env.DIVE || '1'; const dives = { n: 0, floors: 0, lost: 0 }; const drng = mulberry(99);      // its own dice, so diving does not shift the other rolls
function dive() {
  if (DIVE === '0') return;
  const lead = EH.CREW_IDS.find(c => EH.diveCan(s, c).ok && s.crew[c].fatigue < 40);
  const was = Object.assign({}, s.res), c0 = EH.diveCost(s).supplies; if (!lead || !EH.diveStart(s, lead).ok) return; was.supplies -= c0;
  mark('got dive'); dives.n++;
  for (let g = 0; s.dive.cur && g < 80; g++) {
    const r = s.dive.cur;
    if (r.phase === 'map') EH.diveEnter(s, EH.diveReach(s)[Math.floor(drng() * EH.diveReach(s).length)]);
    else if (r.phase === 'node') { const c = EH.diveChoices(s).filter(x => x.can); EH.diveChoose(s, c[r.node === 'fire' && r.hull < 60 ? 0 : Math.floor(drng() * (r.node === 'fire' ? c.length : Math.min(2, c.length)))].id); }
    else if (DIVE === 'deep' && r.floor < EH.DIVE.floors) { EH.diveDeeper(s); dives.floors++; }
    else EH.diveBank(s);
  }
  if (/half/.test(s.dive.last)) dives.lost++;
  for (const k of (process.env.ZERO || '').split(',').filter(Boolean)) { const got = s.res[k] - was[k]; s.res[k] = was[k]; s.total[k] -= got; }      // tuning aid: ZERO=research,exotic takes that loot away again
}
function botSecond(sec) {
  dive();
  if (process.env.ACT) active();   // v0.3.13.1: ACT=1 taps the screen, answers alerts and posts leads; ACT=2 also leans power to the Labs
  // v0.4.1.2: build salvage in tracker order; fit Cargo Sled, then Strangelet Bottle when a third slot opens
  for (const id of EH.BUILD_IDS) if (EH.buildCan(s, id).ok) { EH.buildGear(s, id); mark('got ' + id); }
  if (process.env.SLOTS) { s.sal.gear = process.env.SLOTS.split(',').filter(x => EH.built(s, x)).slice(0, EH.slotCount(s)); }
  for (let g = 0; g < 8; g++) {
    let pick = 'collector';
    if (s.bld.lab < Math.floor(s.bld.collector / 3) + 1 && s.bld.collector >= 3) pick = 'lab';
    if (s.bld.farm < Math.floor(s.bld.collector / 5) && s.bld.collector >= 5) pick = 'farm';
    if (!EH.buy(s, pick).ok && !EH.buy(s, 'collector').ok) break;
  }
  for (const id of EH.UPGRADE_IDS) if (EH.upgradeVisible(s, id) && EH.canPay(s, EH.UPGRADES[id].cost)) EH.buyUpgrade(s, id);
  for (const id of EH.XP_IDS) if (EH.xpCanStart(s, id).ok) EH.startExperiment(s, id);
  if (s.ev.pending) { const cs = EH.eventChoices(s).filter(c => c.can); const c = cs[Math.floor(rng() * cs.length)]; if (c) EH.chooseEvent(s, c.id, rng); }
  if (s.flags.signal && !s.bayBuilt) EH.buildBay(s);
  if (s.hull > 70 && process.env.ORBIT !== 'far' && s.orbit + 1 < EH.ORBITS.length && !EH.overLv(s, s.orbit + 1)) EH.orbitCloser(s);
  if (process.env.RELAY) relay();
  else if (s.bayBuilt && s.expeds.length < EH.bayCap(s)) {
    for (const d of destOrder()) {
      const leads = EH.CREW_IDS.filter(c => EH.crewHome(s, c) && !EH.leadBlock(s, c) && s.crew[c].fatigue < 40).sort((a, b) => EH.tripRisk(s, d, a, {}) - EH.tripRisk(s, d, b, {}));
      // v0.3.12.1: LEN=long sends the longest run mastery allows (LEN=away only as the session ends); ORBIT=far stays at the start orbit
      const lv = process.env.LEN === 'long' || (process.env.LEN === 'away' && sec > sessLen - 30) ? EH.destLevel(s, d) : 0;
      if (leads.length && EH.launch(s, d, leads[0], { tether: s.res.supplies > 60 }, undefined, false, lv).ok) break;
    }
  }
  for (const st of s.strand) if (!st.rescue) {
    for (let i = 0; i < st.logs.length; i++) if (!st.logs[i].decoded) EH.decode(s, st.id, i);
    const r = EH.CREW_IDS.filter(c => EH.crewHome(s, c));
    if (r.length) for (const m of ['tether', 'probe']) if (EH.startRescue(s, st.id, r[0], m).ok) break;
  }
  if (process.env.BEATS !== '0') for (const e of s.expeds) { const i = EH.beatOpen(s, e); if (i < 0) continue; const b = e.beats[i]; EH.beatPick(s, e.id, i, b.type === 'radio' ? EH.beatSeq(e, i) : EH.beatRight(b)); }   // v0.3.12: a perfect player (BEATS=0 ignores every card)
  workshop();
  deep();
}
// v0.5.0: RELAY=1 leaves all trips to the crew relay (the bot only picks each rail's place and sends the first Skirt trip by hand)
function relay() {
  if (!s.bayBuilt) return;
  const order = destOrder(); if (!order.length) return;
  for (let i = 0; i < EH.bayCap(s); i++) {
    const d = order[0], free = !s.expeds.some(e => e.rail === i);
    if (free && EH.tripLoot(s, d) && d === 'skirt' && !s.flags.firstStrand) { const l = EH.CREW_IDS.find(c => EH.crewHome(s, c)); if (l && EH.launch(s, d, l, {}, i).ok) continue; }
    s.auto.plans[i] = { dest: d, lead: EH.CREW_IDS[i], gear: { tether: s.res.supplies > 60 }, len: 0 };
  }
  s.auto.relay.on = true;
}
let alerts = 0, fellAt = 0;
function destOrder() {      // go where the tracked unlock's missing part drops, else the farthest open place
  const open = EH.DEST_IDS.filter(d => EH.destUnlocked(s, d)).reverse(), t = EH.trackTarget(s);
  if (!t) return open;
  const c = EH.buildCost(s, t), short = k => (c[k] || 0) - s.sal.parts[k];
  const want = EH.SPARE_IDS.filter(k => short(k) > 0).sort((a, b) => short(b) - short(a)).map(k => EH.SPARE[k].dest).filter(d => open.includes(d) && s.sal.stock[d] >= 1);
  return want.concat(open.filter(d => !want.includes(d)));
}
function active() {
  EH.touch(s); if (s.al.cur && EH.answerAlert(s).ok) alerts++;
  if (s.clock % 60 === 0) {
    for (const k of EH.STATION_IDS) if (!s.post[k]) { const c = EH.CREW_IDS.find(c => EH.crewHome(s, c) && !Object.values(s.post).includes(c)); if (c) EH.postLead(s, k, c); }
    if (process.env.ACT === '2') while (EH.movePower(s, 'research', 1).ok);
  }
}
// v0.3.8.1: the bot also levels the Workshop, fits the best part, overclocks (research once the Deep is open) and patches the hull.
function workshop() {
  if (!WORKSHOP) return;
  if (s.ws.offer) {
    const worth = p => (p.c ? 0 : 100) + p.v;      // clean parts first, then the biggest roll
    let best = 0; s.ws.offer.list.forEach((p, i) => { if (worth(p) > worth(s.ws.offer.list[best])) best = i; });
    EH.wsPick(s, best);
  }
  for (const id of ['lens', 'core', 'scoop']) if (EH.wsBuy(s, id, rng).ok) break;
  const C = process.env.CON; if (C) { if (C === '1' || C === 'night') EH.setSwitch(s, 'night', true); if ((C === '1' || C === 'vent') && !s.oc.sys && s.oc.heat > 0) EH.vent(s); if (C === '1' || C === 'ping') EH.ping(s, rng); }   // v0.3.9.3c add-ons (CON=1 all)
  if (!s.oc.sys && s.oc.heat <= 0) EH.ocStart(s, s.flags.deep ? 'research' : 'energy');
  if (EH.useHullKit && s.breach) EH.useHullKit(s);
}
function deep() {
  if (!EH.deepOpen(s)) return;
  if (EH.buildRing(s).ok) mark('ring' + s.obs.rings);
  if (!s.op.active) {
    for (const id of CHOICE) if (EH.opStatus(s, id) === 'open') { if (EH.startProblem(s, id).ok) mark('start ' + id); break; }
    if (!s.op.active && EH.opStatus(s, 'frontier') === 'open') EH.startProblem(s, 'frontier');
  }
  if (POLICY === 'saver') return;
  const nextR = EH.ringCost(s.obs.rings, s).research, lim = POLICY === 'eager' ? 1 : 0.08;
  let best = -1, bc = Infinity;
  for (let i = 0; i < s.obs.rings; i++) { if ((s.obs.lv[i] || 0) >= EH.microMax(s)) continue; const c = EH.microCost(s, i); if (c.research < bc) { bc = c.research; best = i; } }
  while (best >= 0 && bc <= nextR * lim && EH.buyMicro(s, best).ok) {
    best = -1; bc = Infinity;
    for (let i = 0; i < s.obs.rings; i++) { if ((s.obs.lv[i] || 0) >= EH.microMax(s)) continue; const c = EH.microCost(s, i); if (c.research < bc) { bc = c.research; best = i; } }
  }
}
const fmt = n => n >= 1e6 ? n.toExponential(2) : Math.round(n).toString();
console.log('policy', POLICY, 'sessions', SESSIONS.map(x => x / 60 + 'm').join('+'));
console.log('day  rings micro probs front  R/s       E/s      Xtot  R-stock    nextRing(R,X)   nextMicro(R)');
for (let day = 1; day <= DAYS; day++) {
  for (let k = 0; k < 2; k++) {
    sessLen = SESSIONS[k];
    for (let t = 0; t < SESSIONS[k]; t++) { botSecond(t); EH.advance(s, 1, rng); s.queue.length = 0; }
    EH.advance(s, Math.min(GAPS[k], 12 * 3600), rng, { offline: true }); s.queue.length = 0;
  }
  deep();
  if (process.env.FALL && !s.meta.runs && s.obs.rings >= 5 && !EH.fallWhy(s)) {      // v0.4.0: FALL=1 falls once at ring 5 and shops
    const g = EH.echoGain(s).total, first = milestones.ring5, at = s.clock / 86400; s = EH.fallIn(s).state; if (process.env.TWIST || process.env.CHAL) {      // v0.4.1: TWIST=<id> and/or CHAL=<id>[:level] for run two
      const tw = process.env.TWIST || null; for (let k = 0; tw && k < 6 && !EH.signalOffer(s).twists.includes(tw); k++) s.meta.rerolls++;
      const p = EH.pickSignal(s, tw, false); if (!p.ok) throw new Error(p.msg); s.meta.rerolls = 0;
      if (process.env.CHAL) { const [id, lv] = process.env.CHAL.split(':'); s.meta.chal = { id, level: +lv || 1 }; }
    }
    for (const id of ['mods', 'rail', 'out', 'fast', 'out', 'mods', 'perk', 'part', 'out', 'out']) EH.buyEcho(s, id);
    console.log('FELL', JSON.stringify({ day: +at.toFixed(2), ring5: +first.toFixed(2), echoes: g, shop: s.meta.shop, left: s.meta.bank }));
    for (const k in milestones) delete milestones[k]; fellAt = at;
  }
  if (day <= 14 || day % 5 === 0) {
    const r = EH.rates(s), nr = EH.ringCost(s.obs.rings, s); let nm = Infinity; for (let i = 0; i < s.obs.rings; i++) if ((s.obs.lv[i] || 0) < EH.microMax(s)) nm = Math.min(nm, EH.microCost(s, i).research);
    console.log(String(day).padStart(3), String(s.obs.rings).padStart(5), String(s.obs.lv.reduce((a, b) => a + b, 0)).padStart(5), String(EH.opSolvedCount(s)).padStart(5), String(s.op.frontier).padStart(5), fmt(r.research).padStart(8), fmt(r.energy).padStart(9), fmt(s.total.exotic).padStart(6), fmt(s.res.research).padStart(10), (fmt(nr.research) + ',' + nr.exotic).padStart(18), fmt(nm).padStart(10), ' X=' + fmt(s.res.exotic));
  }
}
if (process.env.ACT) console.log('alerts answered', alerts);
console.log('dives', JSON.stringify(dives), 'book', JSON.stringify(EH.bookCount(s)));
console.log(JSON.stringify(Object.fromEntries(Object.entries(milestones).map(([k, v]) => [k, +v.toFixed(2)]))));
if (fellAt && milestones.ring5) console.log('run two ring 5 after', (milestones.ring5 - fellAt).toFixed(2), 'days');
if (process.argv[5] === 'check') {      // node tests/pace.js 90 1 mixed check
  let bad = 0; const ck = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) bad++; };
  ck('first ring takes days (day 2.5 to 7; v0.3.7 milestone doublings make the first days faster)', milestones.ring1 >= 2.5 && milestones.ring1 <= 7);
  ck('ring 5 takes over a week (day 8 to 30; v0.3.8.1: the bot now uses the Workshop, which reaches it around day 9-10)', milestones.ring5 >= 8 && milestones.ring5 <= 30);
  ck('ring 10 is deep progress (after day 28; v0.3.9.2: a third rail brings it about a week sooner, 5-seed mean day 35.6 against 42.6)', milestones.ring10 > 28 || milestones.ring10 === undefined);
  ck('first Open Problem within the first two days', milestones['start nohair'] <= 2);
  ck('numbers stay finite', Object.values(s.res).every(isFinite));
  process.exit(bad ? 1 : 0);
}
