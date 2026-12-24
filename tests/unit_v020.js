// v0.2.0 logic: save migration, Faculty experiments, random events. Run: node tests/unit_v020.js
const E = require('../engine.js'); const fs = require('fs'); const path = require('path');
let fails = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== undefined ? ' ' + x : '')); if (!c) fails++; };
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const finiteOK = s => Object.values(s.res).every(v => isFinite(v) && v >= 0) && isFinite(s.hull) && s.hull >= 0 && s.hull <= 100;
const clean = s => { s.queue.length = 0; return s; };

// ---------- save compatibility (a real v0.1.0 save made by the v0.1.0 engine) ----------
const raw = fs.readFileSync(path.join(__dirname, 'fixtures', 'save-v0.1.0.json'), 'utf8');
const old = JSON.parse(raw);
const m = E.deserialize(raw);
ck('v0.1.0 save loads', !!m);
ck('old resources, buildings, upgrades kept', m.res.exotic === old.res.exotic && Math.abs(m.res.research - old.res.research) < 1e-9 && m.bld.collector === old.bld.collector && m.bld.lab === old.bld.lab && Object.keys(old.upg).every(k => m.upg[k]));
ck('old orbit, hull, relics, rescues, trips kept', m.orbit === old.orbit && m.hull === old.hull && m.relics.length === old.relics.length && m.rescues === old.rescues && m.trips.skirt === old.trips.skirt);
ck('old diary kept (a quiet update note is added after it)', old.diary.every((d, i) => m.diary[i].text === d.text) && m.diary.length === old.diary.length + 1);
const withQ = E.deserialize(JSON.stringify(Object.assign({}, old, { queue: [{ id: 'q1', title: 'unread', body: 'b' }] })));
ck('unread messages kept, and no popup is queued for the update', withQ.queue.length === 1 && withQ.queue[0].id === 'q1');
ck('old stranding with rescue in progress kept', m.strand.length === old.strand.length && !!m.strand[0].rescue && m.strand[0].rescue.end === old.strand[0].rescue.end);
ck('old crew statuses kept', E.CREW_IDS.every(id => m.crew[id].status === old.crew[id].status && m.crew[id].bond === old.crew[id].bond));
ck('new sections added with safe defaults', m.v === E.VERSION && m.gv === E.GAME_VERSION && m.ev.pending === null && m.ev.live === 0 && m.ev.need === 900 && m.xp.active.length === 0 && Object.keys(m.xp.done).length === 0);
const upd = s => s.diary.filter(d => /updated to /.test(d.text)).length;
ck('update note written once, never repeated', upd(m) === 1 && upd(E.deserialize(E.serialize(m))) === 1);
const m2 = E.deserialize(raw); m2.wall = old.wall; E.catchUp(m2, old.wall + 3 * 3600 * 1000, mulberry(3));
ck('migrated save plays 3h offline cleanly', finiteOK(m2) && m2.strand.length <= 2);
ck('no random event fired while "away" for 3h', m2.ev.count === 0 && m2.ev.pending === null);
ck('experiment intro shows up for a save with 3+ labs', m2.queue.some(q => q.id === 'xp_intro') || m2.flags.xpIntro);
ck('export/import of migrated save', E.importSave(E.exportSave(m)).bld.farm === old.bld.farm);
// damaged new sections get repaired, not crashed on
const dmg = E.deserialize(JSON.stringify(Object.assign({}, old, { ev: 'junk', xp: { active: [{ id: 'bogus', start: 0, end: 5 }, { id: 'spin', start: 0, end: 1e12 }, { id: 'spin', start: 0, end: 9 }], done: { bogus: true, shadow: true } } })));
ck('junk ev/xp repaired', dmg && dmg.ev.need === 900 && dmg.xp.active.length === 1 && dmg.xp.active[0].end <= 480 && dmg.xp.done.shadow && !dmg.xp.done.bogus);
const bad = E.deserialize(JSON.stringify(Object.assign({}, old, { ev: { pending: { id: 'nope', at: 1, exp: 2 }, live: -5, need: 'x', picks: [{ e: 'x', c: 'y' }, { e: 'wreck', c: 'leave' }] } })));
ck('unknown pending event dropped, picks filtered', bad.ev.pending === null && bad.ev.live === 0 && bad.ev.need === 900 && bad.ev.picks.length === 1);

// ---------- Faculty experiments ----------
let x = E.newState(); x.res.research = 5000; x.res.supplies = 500; x.res.exotic = 20;
ck('spin experiment locked until 3 labs', !E.xpCanStart(x, 'spin').ok);
x.bld.lab = 3; clean(x);
ck('spin experiment available with 3 labs', E.xpVisible(x, 'spin') && E.xpCanStart(x, 'spin').ok);
const before = x.res.research; let r = E.startExperiment(x, 'spin');
ck('start pays cost and queues a timer', r.ok && Math.abs(before - x.res.research - 120) < 1e-9 && x.xp.active.length === 1);
const dur3 = x.xp.active[0].end - x.xp.active[0].start;
ck('cannot start twice or a second one at once', !E.startExperiment(x, 'spin').ok && !E.xpCanStart(x, 'shadow').ok);
const y = E.newState(); y.bld.lab = 12; y.res.research = 999; E.startExperiment(y, 'spin');
ck('more labs make experiments faster', y.xp.active[0].end - y.xp.active[0].start < dur3, [dur3, y.xp.active[0].end - y.xp.active[0].start]);
x.res.research = 0; ck('cannot start without resources', !E.xpCanStart(x, 'hawk').ok);
E.advance(x, dur3 - 5, mulberry(1)); ck('not finished early', x.xp.active.length === 1 && !x.xp.done.spin && !E.upgradeVisible(x, 'ergo'));
E.advance(x, 10, mulberry(1));
ck('finishes on time: result, unlock, diary', x.xp.done.spin && x.xp.active.length === 0 && E.upgradeVisible(x, 'ergo') && x.queue.some(q => q.id === 'xp_spin') && x.diary.some(d => /how fast i spin/.test(d.text)));
ck('finished experiment comes back as level 2 (v0.3.9.1), dearer than the first run', E.xpVisible(x, 'spin') && E.xpTier(x, 'spin') === 2 && E.xpCost(x, 'spin').research > E.XP.spin.cost.research);
// runs while the app is closed
let c = E.newState(); c.bld.lab = 4; c.res.research = 400; c.wall = 1e12; E.startExperiment(c, 'spin');
const saved = E.serialize(c);                       // app closed here
const back = E.deserialize(saved); const rep = E.catchUp(back, 1e12 + 2 * 3600 * 1000, mulberry(2));   // reopened 2h later
ck('experiment completes while app is closed', back.xp.done.spin && back.xp.active.length === 0 && rep.events >= 1 && E.upgradeVisible(back, 'ergo'));
const half = E.deserialize(saved); half.wall = 1e12; E.catchUp(half, 1e12 + 60 * 1000, mulberry(2));
ck('still running after a short absence, progress kept', half.xp.active.length === 1 && E.xpProgress(half, half.xp.active[0]) > 0.05 && E.xpProgress(half, half.xp.active[0]) < 1);
// each experiment unlocks its upgrade and the upgrade works
const need = { spin: s => { s.bld.lab = 3; }, shadow: s => { s.trips.ring = 1; }, hawk: s => { s.upg.hawking = true; }, tidal: s => { s.orbit = 5; }, pulse: s => { s.flags.firstRescue = true; } };
const eff = { ergo: s => E.rates(s).energy, ringrelay: s => E.rates(s).research, greenhouse: s => E.rates(s).supplies };
E.XP_IDS.filter(i => !E.XP[i].once).forEach(id => {
  const s = E.newState(); s.bld.collector = 5; s.bld.lab = 5; s.bld.farm = 5; need[id](s); Object.assign(s.res, { research: 1e5, supplies: 1e4, exotic: 100 });
  const u = E.XP[id].unlock; const had0 = E.upgradeVisible(s, u);
  const st = E.startExperiment(s, id); E.advance(s, E.xpDuration(s, id) + 2, mulberry(5));
  ck('experiment ' + id + ' unlocks ' + u, st.ok && !had0 && s.xp.done[id] && E.upgradeVisible(s, u));
  const e0 = eff[u] ? eff[u](s) : 0; const rep0 = E.rates(s), risk0 = E.tripRisk(s, 'skirt', 'rook', {});
  const bu = E.buyUpgrade(s, u); ck('  upgrade ' + u + ' buyable', bu.ok);
  if (eff[u]) { const ratio = eff[u](s) / e0; ck('  ' + u + ' multiplies its output', ratio > 1.7 && ratio < 2.1, ratio.toFixed(3)); }
  if (u === 'cryo') { const r1 = E.rates(s); ck('  cryo: stress x0.75, repair x1.5', Math.abs(r1.drain / rep0.drain - 0.75) < 1e-9 && Math.abs(r1.repair / rep0.repair - 1.5) < 1e-9); }
  if (u === 'skirtmap') ck('  skirtmap: skirt risk -8%', Math.abs(risk0 - E.tripRisk(s, 'skirt', 'rook', {}) - 0.08) < 1e-9);
});
// skirtmap exotic bonus
const sm = E.newState(); sm.bayBuilt = true; sm.flags.firstStrand = true; sm.upg.skirtmap = true; sm.trips.debris = 1; sm.trips.ring = 1; Object.assign(sm.res, { energy: 999, supplies: 999 });
const sn = E.newState(); Object.assign(sn, JSON.parse(JSON.stringify(sm))); delete sn.upg.skirtmap;
[sm, sn].forEach(s => { E.launch(s, 'skirt', 'rook', {}); E.advance(s, 95, () => 0.99); });
ck('skirt charts raise exotic loot', sm.total.exotic > sn.total.exotic, [sm.total.exotic, sn.total.exotic]);

// ---------- random events: data rules ----------
E.EVENT_IDS.forEach(id => {
  const d = E.EVENTS[id];
  const free = d.choices.filter(ch => Object.keys(ch.cost).length === 0 && !ch.needs);
  ck('event ' + id + ' has a free, always-available choice', free.length >= 1);
  ck('event ' + id + ' has unique choice ids, 2+ choices', new Set(d.choices.map(ch => ch.id)).size === d.choices.length && d.choices.length >= 2);
  ck('event ' + id + ' reacts in the diary and every tag has callback lines', d.choices.every(ch => E.TALLY_LINES[ch.tag] && E.TALLY_LINES[ch.tag][3] && E.TALLY_LINES[ch.tag][6]) && typeof d.expire === 'string');
});

// ---------- random events: when they fire ----------
function live(seed, secs, mutate) { const s = E.newState(); if (mutate) mutate(s); E.advance(s, secs, mulberry(seed)); return s; }
let f = live(1, 800); ck('no event in the first ~15 min of play', !f.ev.pending && f.ev.count === 0);
f = live(1, 1000); ck('first event appears after ~15 min of live play', !!f.ev.pending && f.ev.count === 1 && f.clock >= 900);
ck('pending event never interrupts: queue untouched, resources untouched', f.queue.every(q => !/^ev_/.test(q.id)));
[['stranded', s => { s.strand.push({ id: 99, crew: 'pip', since: 0, dest: 'skirt', logs: [], nextRadio: 1e9, rescue: null, radioN: 0 }); s.crew.pip.status = 'stranded'; }],
 ['breach', s => { s.hull = 5; s.breach = true; }], ['low hull', s => { s.hull = 35; }], ['unread message', s => { s.queue.push({ id: 'x', title: 'x', body: 'x' }); }]
].forEach(([n, fn]) => { const s = E.newState(); fn(s); s.clock = 700; s.ev.live = 5000; s.ev.need = 900; E.step(s, 1, mulberry(1), true); ck('no event while ' + n, !s.ev.pending && s.ev.count === 0); });
// away: never fires, never builds up
const a = E.newState(); a.wall = 5e11; a.clock = 700; a.ev.live = 0; const rA = E.catchUp(a, 5e11 + 12 * 3600 * 1000, mulberry(9));
ck('12h away: no event fired or stored', a.ev.count === 0 && !a.ev.pending && a.ev.live === 0 && rA.used === 43200);
const a2 = E.newState(); a2.wall = 5e11; a2.clock = 700; a2.ev.live = 899; E.catchUp(a2, 5e11 + 3600 * 1000, mulberry(9)); ck('time away does not count toward the next event', a2.ev.live === 899 && !a2.ev.pending);
const a3 = E.newState(); a3.clock = 700; a3.ev.live = 899; E.advance(a3, 30, mulberry(9)); ck('...but live play does', a3.ev.count === 1);
// a pending event drifts away on its own, with no penalty, also while away
const p = live(2, 1000); const snapRes = JSON.stringify(p.res), hull = p.hull, crewSnap = JSON.stringify(p.crew); const pid = p.ev.pending.id;
E.advance(p, 700, mulberry(2), { offline: true });
ck('unanswered event expires without penalty', !p.ev.pending && p.ev.missed === 1 && Math.abs(p.hull - hull) < 0.1 && p.diary.some(d => d.text === E.EVENTS[pid].expire));
ck('...resources and crew unchanged by expiry', JSON.stringify(p.crew).replace(/"fatigue":[\d.]+/g, '') === crewSnap.replace(/"fatigue":[\d.]+/g, '') && Object.keys(p.res).every(k => p.res[k] >= JSON.parse(snapRes)[k] - 1e-6));
// rarity
function simEvents(answer, hours, seed) {
  const s = E.newState(), rng = mulberry(seed), fires = []; Object.assign(s.bld, { collector: 6, lab: 2 });
  let prev = null;
  for (let t = 0; t < hours * 3600; t++) {
    E.advance(s, 1, rng);
    if (s.ev.pending && s.ev.pending.at !== prev) { prev = s.ev.pending.at; fires.push(s.clock); }
    if (s.ev.pending && answer) { const ch = E.eventChoices(s).filter(q => q.free)[0]; E.chooseEvent(s, ch.id, rng); }
    s.queue.length = 0; s.res.energy = Math.min(s.res.energy, 1e6);
  }
  return fires;
}
const answered = simEvents(true, 6, 11), ignored = simEvents(false, 6, 12);
const gaps = fs => fs.slice(1).map((v, i) => v - fs[i]);
ck('rare: answered events are 15+ min apart (6h run)', gaps(answered).every(g => g >= 900) && answered.length <= 6 * 3600 / 900 && answered.length >= 3, answered.length + ' events, min gap ' + Math.min(...gaps(answered)));
ck('rare: ignored events are 25+ min apart (6h run)', gaps(ignored).every(g => g >= 1500) && ignored.length >= 3, ignored.length + ' events, min gap ' + Math.min(...gaps(ignored)));
ck('first event never before 15 min', answered[0] >= 900 && ignored[0] >= 900);

// ---------- random events: choices ----------
let w = E.newState(); w.res.supplies = 50; w.res.energy = 100; w.clock = 1000; E.fireEvent(w, 'wreck'); clean(w);
const sup0 = w.res.supplies; const ch = E.chooseEvent(w, 'salvage', () => 0.1);
ck('salvage: pays, rewards, diary reacts, outcome queued', ch.ok && w.res.supplies > sup0 - 6 && w.res.exotic >= 1 && !w.ev.pending && w.queue.length === 1 && w.diary.some(d => /took a dead ship apart/.test(d.text)));
ck('next event is scheduled 15-30 min of live play away', w.ev.need >= 900 && w.ev.need <= 1800 && w.ev.live === 0);
let w2 = E.newState(); w2.clock = 1000; E.fireEvent(w2, 'wreck'); w2.res.supplies = 3; const snap = JSON.stringify(w2);
ck('cannot choose what you cannot afford (state untouched)', !E.chooseEvent(w2, 'salvage', () => 0.1).ok && JSON.stringify(w2) === snap);
let w3 = E.newState(); w3.clock = 1000; w3.res.supplies = 50; E.fireEvent(w3, 'wreck'); w3.crew.pip.status = 'away';
ck('crew choices are disabled when the crew member is out', !E.eventChoices(w3).filter(q => q.id === 'salvage')[0].can && !E.chooseEvent(w3, 'salvage', () => 0.1).ok);
ck('free choice still works then', E.chooseEvent(w3, 'leave', () => 0.1).ok && w3.diary.some(d => /let the wreck go by/.test(d.text)));
ck('no pending event: choosing is refused', !E.chooseEvent(E.newState(), 'leave').ok);
ck('bad choice id refused', (() => { const q = E.newState(); q.clock = 1000; E.fireEvent(q, 'wreck'); return !E.chooseEvent(q, 'nope').ok && !!q.ev.pending; })());
// the diary tracks your style
let t = E.newState(); t.clock = 1000; ['wreck', 'flare', 'trader'].forEach(id => { E.fireEvent(t, id); E.chooseEvent(t, E.EVENTS[id].choices.filter(q => q.tag === 'leave' || q.id === 'shutters').pop().id, () => 0.5); t.ev.pending = null; });
ck('diary comments on a pattern after 3 similar picks', t.ev.tally.leave === 2 || t.ev.tally.leave === 3);
let t2 = E.newState(); t2.clock = 1000; for (let i = 0; i < 3; i++) { E.fireEvent(t2, 'wreck'); E.chooseEvent(t2, 'leave', () => 0.5); }
ck('...three lets-it-go picks trigger the callback line', t2.diary.some(d => d.text === E.TALLY_LINES.leave[3]));
let t3 = E.newState(); t3.clock = 1000; t3.total.exotic = 5; t3.res.supplies = 50; E.fireEvent(t3, 'wreck'); E.chooseEvent(t3, 'salvage', () => 0.1); E.fireEvent(t3, 'trader');
ck('later events remember what you did', /match the wreck Pip took apart/.test(E.EVENTS.trader.body(t3)));
let t4 = E.newState(); t4.clock = 1000; t4.total.exotic = 5; E.fireEvent(t4, 'wreck'); E.chooseEvent(t4, 'leave', () => 0.5);
ck('...and not when you did something else', !/match the wreck/.test(E.EVENTS.trader.body(t4)));

// ---------- fuzz: no event outcome can hurt the save ----------
let n = 0, bad2 = [];
const rngF = mulberry(77);
for (let i = 0; i < 1500; i++) {
  const s = E.newState();
  s.clock = 1000 + Math.floor(rngF() * 5000); s.hull = 1 + rngF() * 99; s.orbit = Math.floor(rngF() * 14);
  Object.assign(s.bld, { collector: Math.floor(rngF() * 30), lab: Math.floor(rngF() * 10), farm: Math.floor(rngF() * 5) });
  ['energy', 'research', 'supplies', 'exotic'].forEach(k => { s.res[k] = rngF() < 0.3 ? 0 : Math.floor(rngF() * 500); s.total[k] = s.res[k]; });
  E.CREW_IDS.forEach(id => { s.crew[id].status = rngF() < 0.25 ? 'away' : 'ready'; s.crew[id].fatigue = Math.floor(rngF() * 100); });
  s.flags.skirtSignal = rngF() < 0.5; s.flags.firstRescue = rngF() < 0.3;
  const id = E.EVENT_IDS[Math.floor(rngF() * 5)];
  E.fireEvent(s, id); clean(s);
  const choices = E.eventChoices(s);
  if (!choices.some(q => q.can)) { bad2.push('no enabled choice ' + id); continue; }
  const pick = choices[Math.floor(rngF() * choices.length)], hull0 = s.hull, status0 = E.CREW_IDS.map(k => s.crew[k].status).join();
  const res = E.chooseEvent(s, pick.id, mulberry(i));
  if (pick.can !== res.ok) bad2.push('can mismatch ' + id + ':' + pick.id);
  if (!res.ok) { continue; }
  n++;
  if (!finiteOK(s)) bad2.push('bad numbers ' + id + ':' + pick.id);
  if (s.hull < Math.min(hull0, E.HULL_FLOOR) - 1e-9 || s.hull > hull0 + 1e-9) bad2.push('hull ' + id + ':' + pick.id + ' ' + hull0 + '->' + s.hull);
  if (s.breach) bad2.push('event caused breach');
  if (E.CREW_IDS.map(k => s.crew[k].status).join() !== status0) bad2.push('crew status changed');
  if (E.CREW_IDS.some(k => s.crew[k].fatigue < 0 || s.crew[k].fatigue > 100)) bad2.push('fatigue range');
  if (s.ev.pending || s.queue.length !== 1 || s.ev.need < 900 || s.ev.need > 1800) bad2.push('bookkeeping ' + id);
  const e0 = s.res.energy; E.scoop(s); if (!(s.res.energy > e0)) bad2.push('scoop dead');
}
ck('fuzz: 1500 random states, every outcome keeps the game healthy', bad2.length === 0 && n > 800, n + ' outcomes ' + bad2.slice(0, 3).join(' | '));
// whole-game soak: events + experiments over many hours, answering randomly, nothing breaks
const sk = E.newState(), rs = mulberry(1234);
for (let hh = 0; hh < 5 * 3600; hh++) {
  if (hh < 200) E.scoop(sk);
  for (let g = 0; g < 3; g++) { if (!E.buy(sk, 'collector').ok) break; }
  if (hh % 50 === 0) { E.buy(sk, 'lab'); E.buy(sk, 'farm'); E.XP_IDS.forEach(id => E.startExperiment(sk, id)); E.UPGRADE_IDS.forEach(id => { if (E.upgradeVisible(sk, id)) E.buyUpgrade(sk, id); }); }
  E.advance(sk, 1, rs);
  if (sk.ev.pending && hh % 7 === 0) { const cs = E.eventChoices(sk).filter(q => q.can); E.chooseEvent(sk, cs[Math.floor(rs() * cs.length)].id, rs); }
  sk.queue.length = 0;
}
ck('5h soak with events and experiments stays healthy', finiteOK(sk) && sk.ev.count >= 5 && sk.xp.done.spin, sk.ev.count + ' events, ' + Object.keys(sk.xp.done).join());
ck('soak state still round-trips', E.deserialize(E.serialize(sk)).ev.count === sk.ev.count);
console.log(fails ? '\nFAILS ' + fails : '\nall v0.2.0 unit tests pass'); process.exit(fails ? 1 : 0);
