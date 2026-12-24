// v0.3.1 logic: schema v5 migration (real v0.3.0 save), buy x1/x10/Max, tune all, pin, ready check, settings repair, away afford list. Run: node tests/unit_v031.js
const E = require('../engine.js'); const fs = require('fs'); const path = require('path');
let fails = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== undefined ? ' ' + x : '')); if (!c) fails++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const deepState = () => { const s = E.newState(); s.flags.deep = true; return s; };

// ---------- a real v0.3.0 save (written by the v0.3.0 engine, see tests/fixtures) ----------
const raw = fs.readFileSync(path.join(__dirname, 'fixtures', 'save-v0.3.0.json'), 'utf8');
const old = JSON.parse(raw);
ck('fixture really is a v0.3.0 save', old.v === 3 && old.gv === '0.3.0' && !old.set && !('pin' in old) && old.obs.rings === 5 && old.op.active && old.op.solved.nohair);
const m = E.deserialize(raw);
ck('v0.3.0 save loads as schema v5, game 0.3.14', !!m && m.v === 5 && m.gv === E.GAME_VERSION && E.VERSION === 5 && E.GAME_VERSION === '0.3.14.1');
const oldSet = () => Object.assign(E.defaultSettings(), { tut: false });   // saves from before the tutorial start with it off
const had = (n, o) => Object.keys(o).every(k => same(n[k], o[k]));   // v5 adds scrap and lens glass next to the old keys
ck('resources, totals, buildings, orbit, hull kept', had(m.res, old.res) && had(m.total, old.total) && m.res.scrap === 0 && m.total.lens === 0 && same(m.bld, old.bld) && m.orbit === old.orbit && m.hull === old.hull);
ck('rings, tune levels, solved problems and the running problem kept', m.obs.rings === 5 && same(m.obs.lv, old.obs.lv) && same(m.op, old.op) && same(m.crew, old.crew) && same(m.cats, old.cats) && same(m.ev, old.ev));
ck('new fields start at defaults: no pin, haptics on, normal hold, full scene, short numbers, x1', m.pin === null && same(m.set, oldSet()) && m.set.haptics && m.set.hold === 'normal' && !m.set.lite && m.set.fmt === 'short' && m.set.qty === '1');
ck('save has exactly the expected top-level fields (only pin, ws, oc, auto, set, sig, con, words and the ship log are new)', same(Object.keys(E.newState()).sort(), Object.keys(old).concat(['pin', 'ws', 'oc', 'auto', 'set', 'sig', 'tut', 'con', 'words', 'mast', 'pw', 'post', 'al', 'log', 'logN', 'logSeq']).sort()));
ck('one quiet update note, not the old 0.3.0 text, no popup', m.diary.filter(d => /updated to 0\.3\.1/.test(d.text)).length === 1 && !m.diary.some(d => /updated to 0\.3\.0/.test(d.text)) && m.queue.length === old.queue.length);
ck('update note not repeated after save/load', E.deserialize(E.serialize(m)).diary.filter(d => /updated to 0\.3\.1/.test(d.text)).length === 1);
ck('a v0.3.1 save does not get a note on a plain reload', E.deserialize(E.serialize(E.deserialize(E.serialize(m)))).diary.length === m.diary.length);
const away = E.deserialize(raw); away.wall = old.wall; const rep = E.catchUp(away, old.wall + 3 * 3600 * 1000, mulberry(9));
ck('v0.3.0 save plays 3 h away, running problem finishes, report has an afford list', away.op.solved.area === true && rep.afford && Array.isArray(rep.afford.mods) && isFinite(away.res.energy));
ck('export/import round trip keeps schema and settings', (() => { const q = E.deserialize(raw); q.set.qty = '10'; q.set.fmt = 'sci'; const b = E.importSave(E.exportSave(q)); return b.v === 5 && b.set.qty === '10' && b.set.fmt === 'sci'; })());
ck('older saves (v0.1.0, v0.2.0) still load as v5', ['save-v0.1.0.json', 'save-v0.2.0.json'].every(f => { const q = E.deserialize(fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8')); return q && q.v === 5 && q.pin === null && q.set.haptics === true; }));

// ---------- junk in the new fields is repaired, never crashes ----------
const j1 = E.deserialize(JSON.stringify(Object.assign({}, old, { set: { haptics: 'yes', hold: 'turbo', lite: 3, fmt: 'hex', qty: '99', fold: 'x' }, pin: { k: 'nope', id: 4 } })));
ck('junk settings fall back to defaults', same(j1.set, oldSet()) && j1.pin === null);
const j2 = E.deserialize(JSON.stringify(Object.assign({}, old, { set: 'junk', pin: 'junk' })));
ck('non-object set and pin repaired', same(j2.set, oldSet()) && j2.pin === null);
const j3 = E.deserialize(JSON.stringify(Object.assign({}, old, { set: { haptics: false, hold: 'fast', lite: true, fmt: 'sci', qty: 'max', fold: { solved: true, tuned: true } }, pin: { k: 'micro', id: 2 } })));
ck('valid settings and pin kept', j3.set.haptics === false && j3.set.hold === 'fast' && j3.set.lite === true && j3.set.fmt === 'sci' && j3.set.qty === 'max' && j3.set.fold.solved && j3.set.fold.tuned && same(j3.pin, { k: 'micro', id: 2 }));
const j4 = E.deserialize(JSON.stringify(Object.assign({}, old, { pin: { k: 'micro', id: 99 } })));
const j5 = E.deserialize(JSON.stringify(Object.assign({}, old, { pin: { k: 'op', id: 'nohair' } })));
const j6 = E.deserialize(JSON.stringify(Object.assign({}, old, { pin: { k: 'micro', id: 0 } })));
ck('a pin on a ring that does not exist, or a problem already solved, or a ring already fully tuned, is dropped', j4.pin === null && j5.pin === null && j6.pin === null);

// ---------- buy x1 / x10 / Max ----------
let s = E.newState(); s.res.energy = 1e6;
let c1 = E.buildingCost(s, 'collector'), r;
ck('x1 buys one', (r = E.buyQty(s, 'collector', '1')).ok && s.bld.collector === 1 && s.res.energy === 1e6 - c1);
const before = s.res.energy, exp10 = E.buildingCostN(s, 'collector', 10);
ck('x10 buys exactly ten and charges the summed cost', E.buyQty(s, 'collector', '10').ok && s.bld.collector === 11 && Math.abs(before - s.res.energy - exp10) < 1e-6);
ck('buildingCostN matches buying one by one', (() => { const a = E.newState(), b = E.newState(); a.res.energy = b.res.energy = 1e9; E.buyQty(a, 'lab', '10'); for (let i = 0; i < 10; i++) E.buy(b, 'lab'); return a.bld.lab === 10 && a.res.energy === b.res.energy; })());
ck('Max buys as many as energy allows and not one more', (() => { const a = E.newState(); a.res.energy = 5000; const n = E.maxBuyable(a, 'farm'); const ok = E.buyQty(a, 'farm', 'max').ok; return ok && a.bld.farm === n && n > 1 && a.res.energy >= 0 && a.res.energy < E.buildingCost(a, 'farm'); })());
ck('x10 is all-or-nothing', (() => { const a = E.newState(); a.res.energy = E.buildingCost(a, 'collector') * 3; const r = E.buyQty(a, 'collector', '10'); return !r.ok && a.bld.collector === 0 && a.res.energy === E.buildingCost(a, 'collector') * 3; })());
ck('Max with no energy fails cleanly', (() => { const a = E.newState(); a.res.energy = 0; const r = E.buyQty(a, 'collector', 'max'); return !r.ok && a.bld.collector === 0; })());
ck('no negative energy ever (500 random buys)', (() => { const a = E.newState(), rg = mulberry(3); a.res.energy = 1e5; for (let i = 0; i < 500; i++) { E.buyQty(a, E.BUILDING_IDS[Math.floor(rg() * 3)], ['1', '10', 'max'][Math.floor(rg() * 3)]); E.advance(a, rg() * 30, rg); if (a.res.energy < 0) return false; } return true; })());

// ---------- tune all affordable ----------
s = deepState(); Object.assign(s.res, { energy: 1e15, research: 1e15, supplies: 1e6, exotic: 1e6 });
for (let i = 0; i < 6; i++) E.buildRing(s);
const rich = Object.assign({}, s.res), ringsB = s.obs.rings, bldB = JSON.stringify(s.bld), opB = JSON.stringify(s.op);
const cnt = E.tuneAll(s, true).n;
ck('dry run changes nothing', same(s.res, rich) && s.obs.lv.every(l => l === 0) && cnt === 6 * E.microMax(s));
const tr = E.tuneAll(s, false);
ck('tune all spends and tunes everything it can afford', tr.n === cnt && s.obs.lv.every(l => l === E.microMax(s)) && s.res.research < rich.research);
ck('tune-ups only: no rings, modules or problems touched', s.obs.rings === ringsB && JSON.stringify(s.bld) === bldB && JSON.stringify(s.op) === opB && s.res.exotic === rich.exotic);
ck('nothing left to tune: returns 0', E.tuneAll(s, false).n === 0);
s = deepState(); for (let i = 0; i < 4; i++) s.obs.lv.push(0); s.obs.rings = 4;
const mc = [0, 1, 2, 3].map(i => E.microCost(s, i));
s.res.research = mc[0].research + mc[1].research; s.res.energy = 1e12;     // enough for the two cheapest first tune-ups
const t2 = E.tuneAll(s, false);
ck('cheapest first: tune-ups come from the cheapest rings, never the dearest while a cheaper one is affordable', t2.n >= 2 && s.obs.lv[0] >= 1 && s.obs.lv[3] === 0 && s.obs.lv[2] === 0, JSON.stringify(s.obs.lv));
ck('never overspends', Object.values(s.res).every(v => v >= 0));
ck('tune all on a locked Deep tab does nothing', E.tuneAll(E.newState(), false).n === 0);
ck('200 rings: dry run and real run are quick and agree', (() => { const a = deepState(); a.obs.rings = 200; for (let i = 0; i < 200; i++) a.obs.lv.push(0); Object.assign(a.res, { research: 1e40, energy: 1e40 }); const t0 = Date.now(); const d = E.tuneAll(a, true).n; const r = E.tuneAll(a, false).n; return d === r && r === 200 * E.microMax(a) && Date.now() - t0 < 1500; })());
ck('tune all clears a pin on a ring it tuned out', (() => { const a = deepState(); a.obs.rings = 1; a.obs.lv = [E.microMax(a) - 1]; a.res.research = 1e12; a.res.energy = 1e12; a.pin = { k: 'micro', id: 0 }; E.tuneAll(a, false); return a.pin === null; })());

// ---------- pin a goal ----------
s = deepState(); Object.assign(s.res, { energy: 1e15, research: 1e15, exotic: 1e6 });
ck('pin the next ring', E.setPin(s, 'ring').ok && same(s.pin, { k: 'ring' }) && E.pinGoal(s));
ck('tapping the same pin again unpins', E.setPin(s, 'ring').ok && s.pin === null);
E.setPin(s, 'ring'); E.buildRing(s);
ck('building the pinned ring clears the pin', s.pin === null);
ck('pin a ring tune-up, buying it clears the pin', E.setPin(s, 'micro', 0).ok && same(s.pin, { k: 'micro', id: 0 }) && (E.buyMicro(s, 0), s.pin === null));
ck('pin a problem; starting it clears the pin', E.setPin(s, 'op', 'nohair').ok && same(s.pin, { k: 'op', id: 'nohair' }) && (E.startProblem(s, 'nohair'), s.pin === null));
ck('can not pin a locked problem, a missing ring, or a solved/closed one', !E.setPin(s, 'op', 'paradox').ok && s.pin === null && !E.setPin(s, 'micro', 50).ok && s.pin === null);
ck('re-pinning a different goal replaces the old pin', E.setPin(s, 'ring').ok && E.setPin(s, 'micro', 0).ok && same(s.pin, { k: 'micro', id: 0 }));
ck('pins do nothing before the Deep tab opens', !E.setPin(E.newState(), 'ring').ok);
ck('a pin that stops being valid is cleared by pinGoal', (() => { const a = deepState(); a.obs.rings = 1; a.obs.lv = [0]; a.pin = { k: 'micro', id: 0 }; a.obs.lv[0] = E.microMax(a); return E.pinGoal(a) === null && a.pin === null; })());

// ---------- ready dot ----------
ck('deepReady false when nothing is affordable', !E.deepReady(deepState()));
ck('deepReady false before the Deep tab opens', !E.deepReady(E.newState()));
ck('deepReady true with a ring affordable', (() => { const a = deepState(); Object.assign(a.res, { research: 1e12, exotic: 1e5 }); return E.deepReady(a); })());
ck('deepReady true with only a tune-up affordable', (() => { const a = deepState(); a.obs.rings = 1; a.obs.lv = [0]; const c = E.microCost(a, 0); a.res.research = c.research; a.res.energy = c.energy; return E.deepReady(a) && !E.canPay(a, E.ringCost(1)); })());
ck('deepReady true with an open problem affordable, false when one is already running', (() => { const a = deepState(); Object.assign(a.res, { research: 1e12, exotic: 1e5 }); a.obs.rings = 0; const c = E.opCost(a, 'nohair'); a.res = { energy: 0, research: c.research, supplies: 0, exotic: c.exotic || 0 }; const yes = E.deepReady(a); a.op.active = { id: 'area', start: 0, end: 99 }; return yes && !E.deepReady(a); })());

// ---------- what you can afford (away note) ----------
const af0 = E.affordNow(E.newState());
ck('a fresh station affords one Collector and nothing else', af0.mods.length === 1 && af0.mods[0].id === 'collector' && af0.upgrades === 0 && !af0.ring && af0.tunes === 0 && af0.problems.length === 0);
ck('empty pockets: nothing to afford', (() => { const a = E.newState(); a.res.energy = 0; const f = E.affordNow(a); return f.mods.length === 0 && !f.orbit; })());
ck('rich station lists a ring, tune-ups and problems', (() => { const a = deepState(); Object.assign(a.res, { energy: 1e15, research: 1e15, supplies: 1e6, exotic: 1e6 }); a.obs.rings = 2; a.obs.lv = [0, 0]; const f = E.affordNow(a); return f.ring && f.tunes > 0 && f.problems.length > 0 && f.mods.length === 3; })());

console.log(fails ? '\nFAILS ' + fails : '\nall v0.3.1 unit tests pass'); process.exit(fails ? 1 : 0);
