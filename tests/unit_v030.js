// v0.3.0 logic: schema v3 migration (real v0.2.0 save), Ring Observatory, Open Problems, big numbers. Run: node tests/unit_v030.js
const E = require('../engine.js'); const fs = require('fs'); const path = require('path');
let fails = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== undefined ? ' ' + x : '')); if (!c) fails++; };
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const finiteOK = s => Object.values(s.res).every(v => isFinite(v) && v >= 0) && Object.values(s.total).every(v => isFinite(v)) && isFinite(s.hull) && s.hull >= 0 && s.hull <= 100;
const deepState = () => { const s = E.newState(); s.flags.deep = true; return s; };
const rich = s => { Object.assign(s.res, { energy: 1e15, research: 1e15, supplies: 1e6, exotic: 1e6 }); return s; };

// ---------- a real v0.2.0 save (written by the v0.2.0 engine, see tests/fixtures) ----------
const raw = fs.readFileSync(path.join(__dirname, 'fixtures', 'save-v0.2.0.json'), 'utf8');
const old = JSON.parse(raw);
ck('fixture really is a v0.2.0 save', old.v === 2 && old.gv === '0.2.0' && !old.obs && !old.op && old.ev.count > 0);
const m = E.deserialize(raw);
ck('v0.2.0 save loads as schema v5', !!m && m.v === 6 && m.gv === E.GAME_VERSION);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const had = (n, o) => Object.keys(o).every(k => same(n[k], o[k]));   // v5 adds scrap and lens glass next to the old keys
ck('resources, totals, buildings, upgrades kept', had(m.res, old.res) && had(m.total, old.total) && m.res.scrap === 0 && m.total.lens === 0 && same(m.bld, old.bld) && same(m.upg, old.upg));
ck('orbit, hull, relics, rescues, trips, crew, cats, meta kept', m.orbit === old.orbit && m.hull === old.hull && same(m.relics, old.relics) && m.rescues === old.rescues && same(m.trips, old.trips) && same(m.crew, old.crew) && same(m.cats, old.cats) && m.meta.runs === 0 && m.meta.bank === 0);
ck('events (tally, picks, count) and finished experiments kept', same(m.ev.tally, old.ev.tally) && same(m.ev.picks, old.ev.picks) && m.ev.count === old.ev.count && same(m.xp.done, old.xp.done));
ck('old diary kept (the full 250-line diary drops only its oldest line), plus one quiet update note', (old.diary.length >= 250 ? old.diary.slice(1) : old.diary).every((d, i) => m.diary[i].text === d.text) && m.diary.filter(d => /updated to 0\.3\.0/.test(d.text)).length === 1);
ck('no popup queued for the update', m.queue.length === old.queue.length);
ck('new sections start empty and valid', m.obs.rings === 0 && m.obs.lv.length === 0 && same(m.op, { solved: {}, active: null, frontier: 0 }));
ck('update note not repeated after save/load', E.deserialize(E.serialize(m)).diary.filter(d => /updated to 0\.3\.0/.test(d.text)).length === 1);
ck('save has exactly the expected top-level fields (only obs, op, pin, ws, oc, auto, set, sig, con, words and the ship log are new)', same(Object.keys(E.newState()).sort(), Object.keys(old).concat(['obs', 'op', 'pin', 'ws', 'oc', 'auto', 'set', 'sig', 'tut', 'con', 'words', 'mast', 'pw', 'post', 'al', 'log', 'logN', 'logSeq']).sort()), Object.keys(E.newState()).filter(k => !(k in old)).join());
const half = E.deserialize(raw); half.wall = old.wall; E.catchUp(half, old.wall + 3 * 3600 * 1000, mulberry(5));
ck('migrated save plays 3 h away cleanly, no event fires while away', finiteOK(half) && half.ev.pending === null && half.ev.count === old.ev.count);
ck('Deep tab unlocks on its own for this save, with one quiet diary note', half.flags.deep === true && half.diary.filter(d => d.n && /found a Deep tab/.test(d.text)).length === 1);
ck('export/import round trip keeps schema', E.importSave(E.exportSave(m)).v === 6 && E.importSave(E.exportSave(m)).bld.farm === old.bld.farm);
const m1 = E.deserialize(fs.readFileSync(path.join(__dirname, 'fixtures', 'save-v0.1.0.json'), 'utf8'));
ck('a v0.1.0 save still loads (two versions behind)', m1 && m1.v === 6 && m1.obs.rings === 0 && m1.xp.active.length === 0);

// ---------- damaged new sections are repaired, never crash ----------
const dmg = E.deserialize(JSON.stringify(Object.assign({}, old, { obs: { rings: 'x', lv: 'no' }, op: { solved: { bekenstein: true, page: true, bogus: true, nohair: true }, active: { id: 'bogus', start: 1, end: 2 }, frontier: -4 } })));
ck('junk obs repaired', dmg.obs.rings === 0 && dmg.obs.lv.length === 0);
ck('junk op repaired: unknown dropped, both sides of a choice can not coexist', !dmg.op.solved.bogus && dmg.op.solved.nohair && !(dmg.op.solved.bekenstein && dmg.op.solved.page) && dmg.op.active === null && dmg.op.frontier === 0);
const dmg2 = E.deserialize(JSON.stringify(Object.assign({}, old, { obs: { rings: 4, lv: [3, -2, 'z', 9999] }, op: 'junk' })));
ck('ring levels sanitized, ring count kept', dmg2.obs.rings === 4 && dmg2.obs.lv.length === 4 && dmg2.obs.lv[0] === 3 && dmg2.obs.lv[1] === 0 && dmg2.obs.lv[2] === 0 && dmg2.obs.lv[3] <= 50 && dmg2.op.active === null);
const dmg3 = E.deserialize(JSON.stringify(Object.assign({}, old, { op: { solved: {}, active: { id: 'erepr', start: 0, end: 1e15 }, frontier: 0 } })));
ck('absurd timer end is clamped to the problem duration', dmg3.op.active && dmg3.op.active.end <= E.OP.erepr.dur);

// ---------- Ring Observatory ----------
let s = deepState();
ck('rings locked until the Deep tab unlocks', !E.buildRing(E.newState()).ok && !E.buyMicro(E.newState(), 0).ok);
let prevR = 0, prevX = 0, mono = true, fin = true;
for (let i = 0; i < 5000; i++) { const c = E.ringCost(i); if (c.research < prevR || c.exotic < prevX) mono = false; if (!isFinite(c.research) || !isFinite(c.exotic) || c.research > E.BIG || c.exotic > E.BIG) fin = false; prevR = c.research; prevX = c.exotic; }
ck('ring costs only go up and stay finite and clamped through tier 5000', mono && fin, E.ringCost(5000).research.toExponential(2));
ck('ring growth eases after the softcap tier (not a wall)', E.ringCost(25).research / E.ringCost(24).research < E.ringCost(5).research / E.ringCost(4).research);
ck('weeks of play stay far under the number limit: tier 200 is below 1e40', E.ringCost(200).research < 1e40, E.ringCost(200).research.toExponential(2));
ck('first ring needs research and exotic', E.ringCost(0).research > 0 && E.ringCost(0).exotic > 0);
ck('cannot build without the resources', !E.buildRing(s).ok && s.obs.rings === 0);
rich(s); const before = { r: s.res.research, x: s.res.exotic }, c0 = E.ringCost(0);
let r0 = E.buildRing(s);
ck('building pays both costs and adds the ring', r0.ok && s.obs.rings === 1 && Math.abs(before.r - s.res.research - c0.research) < 1 && before.x - s.res.exotic === c0.exotic && s.obs.lv.length === 1);
ck('each ring gets a diary line, flagged for a quiet toast', s.diary.length > 0 && s.diary[s.diary.length - 1].n === 1 && /ring/.test(s.diary[s.diary.length - 1].text));
const names = new Set(), lines = new Set(); for (let i = 0; i < 40; i++) { names.add(E.ringName(i)); }
ck('ring names are distinct for 40 tiers', names.size === 40, names.size);
ck('kinds cycle through all four', new Set([0, 1, 2, 3].map(E.ringKind)).size === 4 && E.ringKind(4) === E.ringKind(0));
ck('first ring helps everything a little (research, so the sink feeds itself)', (() => { const z = deepState(); const b = E.ringMults(z); rich(z); E.buildRing(z); const a = E.ringMults(z); return a.energy > b.energy && a.research > b.research && a.supplies > b.supplies; })());
const rb = E.rates(Object.assign(E.newState(), { bld: { collector: 5, lab: 5, farm: 5 } })), z2 = E.newState(); z2.bld = { collector: 5, lab: 5, farm: 5 }; z2.flags.deep = true; rich(z2); E.buildRing(z2);
ck('a ring raises real production permanently', E.rates(z2).research > rb.research && E.rates(z2).energy > rb.energy);
ck('ring bonus survives save and load', E.rates(E.deserialize(E.serialize(z2))).research === E.rates(z2).research);
// micro upgrades
const mc0 = E.microCost(s, 0);
ck('micro-upgrade is much cheaper than the next ring', mc0.research < E.ringCost(1).research * 0.1 && mc0.energy > 0, [mc0.research, E.ringCost(1).research]);
let L = 0, lastC = 0, up = true; while (E.buyMicro(s, 0).ok) { L++; const c = E.microCost(s, 0); if (c.research < lastC) up = false; lastC = c.research; if (L > 100) break; }
ck('a ring has a fixed number of micro levels and they get dearer', L === E.microMax(s) && s.obs.lv[0] === L && up, L);
ck('fully tuned ring refuses more', !E.buyMicro(s, 0).ok && !E.buyMicro(s, 7).ok && !E.buyMicro(s, -1).ok && !E.buyMicro(s, 0.5).ok);
const t1 = deepState(); rich(t1); E.buildRing(t1); const m_a = E.ringMults(t1).research; E.buyMicro(t1, 0); const m_b = E.ringMults(t1).research;
ck('each tune-up raises the bonus a little', m_b > m_a && m_b - m_a < 0.2, [m_a, m_b]);
const poor = deepState(); poor.obs.rings = 1; poor.obs.lv = [0]; ck('cannot tune without resources', !E.buyMicro(poor, 0).ok && poor.obs.lv[0] === 0);
// softcap
ck('softcap: points over the cap count less than linear, never go down', E.softPts(3) === 3 && E.softPts(12) < 12 && E.softPts(12) > E.softPts(6) && E.softPts(100) > E.softPts(50));
const big = deepState(); big.obs.rings = 400; big.obs.lv = new Array(400).fill(8);
ck('400 fully tuned rings: bonuses finite, bounded by softcap', Object.values(E.ringMults(big)).every(v => isFinite(v) && v > 1 && v < 200), JSON.stringify(E.ringMults(big)));
const bigR = E.rates(Object.assign(big, { bld: { collector: 30, lab: 20, farm: 10 } }));
ck('rates finite with 400 rings', isFinite(bigR.energy) && isFinite(bigR.research) && isFinite(bigR.supplies));

// ---------- Open Problems: tree structure ----------
const ids = E.OP_IDS;
ck('every requirement points to a real problem', ids.every(i => E.OP[i].req.concat(E.OP[i].any || [], E.OP[i].excl).every(x => E.OP[x])));
ck('exclusions are mutual (a real choice)', ids.every(i => E.OP[i].excl.every(x => E.OP[x].excl.indexOf(i) >= 0)));
ck('the tree branches: at least 3 starting points and 4 exclusive pairs', ids.filter(i => !E.OP[i].req.length && !E.OP[i].any).length >= 3 && ids.filter(i => E.OP[i].excl.length).length >= 8);
ck('no requirement cycles (a topological order exists)', (() => { const done = new Set(); let prog = true; while (prog && done.size < ids.length) { prog = false; for (const i of ids) if (!done.has(i) && E.OP[i].req.concat(E.OP[i].any || []).every(x => done.has(x))) { done.add(i); prog = true; } } return done.size === ids.length; })());
ck('an exclusive branch can never be required by something it also blocks', ids.every(i => E.OP[i].req.every(x => E.OP[x].excl.indexOf(i) < 0)));
ck('every problem has a perk, a blurb and a Faculty line', ids.every(i => E.OP[i].perk && E.OP[i].blurb && E.OP[i].line && Object.keys(E.OP[i].fx).length));
ck('every perk key is one the game understands', ids.every(i => Object.keys(E.OP[i].fx).every(k => ['ringPower', 'hullStress', 'lootExotic', 'microCost', 'timers', 'repair', 'energy', 'research', 'supplies', 'all', 'risk', 'microMax'].indexOf(k) >= 0)));
// ---------- Open Problems: playing it ----------
let p = deepState(); rich(p);
ck('roots start open, the rest locked', E.opStatus(p, 'nohair') === 'open' && E.opStatus(p, 'bekenstein') === 'locked' && E.opStatus(p, 'paradox') === 'locked' && E.opStatus(p, 'frontier') === 'locked');
ck('locked problem cannot start', !E.startProblem(p, 'bekenstein').ok && !E.startProblem(p, 'nope').ok);
const rb0 = p.res.research, oc = E.opCost(p, 'nohair');
ck('starting pays and sets a timer', E.startProblem(p, 'nohair').ok && p.op.active.id === 'nohair' && Math.abs(rb0 - p.res.research - oc.research) < 1);
ck('only one at a time, no double start', !E.startProblem(p, 'area').ok && !E.startProblem(p, 'nohair').ok);
const dur = p.op.active.end - p.op.active.start;
E.advance(p, dur - 30, mulberry(1)); ck('not solved early', !p.op.solved.nohair && p.op.active);
E.advance(p, 40, mulberry(1));
ck('solved on time: perk on, diary line from the Faculty, quiet note, no popup', p.op.solved.nohair && !p.op.active && E.opStatus(p, 'nohair') === 'solved' && p.diary.some(d => d.who === 'faculty' && d.n === 1 && /No-Hair/.test(d.text)) && p.queue.length === 0);
ck('perk shows up', E.perk(p, 'ringPower') === 0.12);
let q = deepState(); rich(q); E.startProblem(q, 'nohair'); const sv = E.serialize(q); const back = E.deserialize(sv);
E.catchUp(Object.assign(back, { wall: 1e12 }), 1e12 + 5 * 3600 * 1000, mulberry(2));
ck('a problem finishes while the app is closed', back.op.solved.nohair && !back.op.active);
const short = E.deserialize(sv); E.catchUp(Object.assign(short, { wall: 1e12 }), 1e12 + 1800 * 1000, mulberry(2));
ck('still running after a short absence, progress kept', short.op.active && E.opProgress(short) > 0.1 && E.opProgress(short) < 1);
// exclusive choices
let x = deepState(); rich(x); x.op.solved.nohair = true;
ck('both sides open before choosing', E.opStatus(x, 'bekenstein') === 'open' && E.opStatus(x, 'page') === 'open');
E.startProblem(x, 'bekenstein'); E.advance(x, E.OP.bekenstein.dur, mulberry(1));
ck('choosing one closes the other for good', x.op.solved.bekenstein && E.opStatus(x, 'page') === 'closed' && !E.startProblem(x, 'page').ok && E.opClosedBy(x, 'page') === 'bekenstein');
ck('choice survives save and load', E.opStatus(E.deserialize(E.serialize(x)), 'page') === 'closed');
ck('"either of these" gate opens with one side', E.opStatus(x, 'paradox') === 'open');
const y = deepState(); y.op.solved.nohair = true; y.op.solved.page = true;
ck('the other side opens it too', E.opStatus(y, 'paradox') === 'open' && E.opStatus(y, 'bekenstein') === 'closed');
// costs scale with problems solved, softly
const c1 = E.opCost(deepState(), 'area'), sx = deepState(); sx.op.solved.nohair = true;
ck('each solved problem makes the rest dearer', E.opCost(sx, 'area').research > c1.research);
const many = deepState(); ['nohair', 'area', 'censor', 'bekenstein', 'thermo', 'weak', 'paradox', 'holo'].forEach(i => many.op.solved[i] = true); many.op.frontier = 400;
ck('cost growth eases after the softcap (never a wall), stays finite even after 400 frontier answers', isFinite(E.opCost(many, 'erepr').research) && E.opCost(many, 'erepr').research < E.BIG);
// frontier
let f = deepState(); rich(f); ['nohair', 'area', 'censor', 'bekenstein', 'thermo'].forEach(i => f.op.solved[i] = true);
ck('frontier opens after five solved', E.opStatus(f, 'frontier') === 'open');
const fc = E.opCost(f, 'frontier'), fr0 = E.ringMults(Object.assign(deepState(), { obs: { rings: 3, lv: [0, 0, 0] } })).research;
let steps = 0, lastCost = 0, growing = true;
for (let k = 0; k < 40; k++) { const c = E.opCost(f, 'frontier'); if (c.research < lastCost) growing = false; lastCost = c.research; if (!E.startProblem(f, 'frontier').ok) break; E.advance(f, E.FRONTIER.dur, mulberry(k)); steps++; f.res.research = 1e15; f.res.exotic = 1e6; }
ck('frontier can be repeated, each answer dearer, forever', steps === 40 && f.op.frontier === 40 && growing && !f.op.active, f.op.frontier);
const withF = deepState(); withF.obs = { rings: 3, lv: [0, 0, 0] }; withF.op.frontier = 10; const withF2 = deepState(); withF2.obs = { rings: 3, lv: [0, 0, 0] }; withF2.op.frontier = 1000;
ck('frontier makes rings a little stronger, softcapped', E.ringMults(withF).research > fr0 && E.perk(withF2, 'ringPower') < 0.03 * 1000 && E.perk(withF2, 'ringPower') > E.perk(withF, 'ringPower'), [E.perk(withF, 'ringPower'), E.perk(withF2, 'ringPower')]);
ck('frontier timer survives save/load and a problem saved mid-run', (() => { const g = deepState(); rich(g); ['nohair', 'area', 'censor', 'bekenstein', 'thermo'].forEach(i => g.op.solved[i] = true); E.startProblem(g, 'frontier'); const h = E.deserialize(E.serialize(g)); return h.op.active && h.op.active.id === 'frontier'; })());

// ---------- every perk really changes something ----------
const base = () => { const s = deepState(); s.bld = { collector: 10, lab: 8, farm: 6 }; s.obs = { rings: 3, lv: [2, 2, 2] }; return s; };
const withPerk = id => { const s = base(); s.op.solved[id] = true; return s; };
const b0 = base(), rt0 = E.rates(b0);
ck('perk ringPower: rings stronger', E.ringMults(withPerk('nohair')).research > E.ringMults(b0).research && E.ringMults(withPerk('erepr')).research > E.ringMults(withPerk('nohair')).research);
ck('perk hullStress: less tidal stress', E.rates(withPerk('area')).drain < rt0.drain);
ck('perk lootExotic: more exotic from trips', (() => { const run = id => { const s = id ? withPerk(id) : base(); s.bayBuilt = true; s.trips.debris = 1; s.trips.ring = 1; s.flags.firstStrand = true; Object.assign(s.res, { energy: 1e5, supplies: 1e4 }); E.launch(s, 'ring', 'pip', {}); E.advance(s, 70, () => 0.9); return s.total.exotic; }; return run('censor') > run(null) && run('naked') >= run('censor'); })());
ck('perk microCost: cheaper tune-ups', E.microCost(withPerk('bekenstein'), 0).research < E.microCost(b0, 0).research);
ck('perk timers: experiments and problems faster', E.xpDuration(withPerk('page'), 'spin') < E.xpDuration(b0, 'spin') && E.opDuration(withPerk('page'), 'area') < E.opDuration(b0, 'area'));
ck('perk repair: faster hull repair', E.rates(withPerk('thermo')).repair > rt0.repair);
ck('perk energy: more energy', E.rates(withPerk('kerr')).energy > rt0.energy && E.rates(withPerk('kerr')).research === rt0.research);
ck('perk research: more research', E.rates(withPerk('paradox')).research > rt0.research);
ck('perk all: more of everything', (() => { const r = E.rates(withPerk('firewall')); return r.energy > rt0.energy && r.research > rt0.research && r.supplies > rt0.supplies; })());
ck('perk risk: safer trips (weak) and a trade-off (naked)', (() => { const a = withPerk('weak'), n = withPerk('naked'); a.bayBuilt = n.bayBuilt = true; return E.tripRisk(a, 'debris', 'pip', {}) < E.tripRisk(b0, 'debris', 'pip', {}) && E.tripRisk(n, 'debris', 'pip', {}) > E.tripRisk(b0, 'debris', 'pip', {}); })());
ck('perk microMax: more levels on every ring', E.microMax(withPerk('holo')) === E.microMax(b0) + 2);

// ---------- long runs and big numbers ----------
const lg = E.deserialize(raw); lg.wall = old.wall; lg.flags.deep = true; rich(lg); lg.res.research = 1e13;
for (let i = 0; i < 20 && E.buildRing(lg).ok; i++) { }
for (let i = 0; i < lg.obs.rings; i++) while (E.buyMicro(lg, i).ok) { }
const rngL = mulberry(9); let t0 = lg.wall;
for (let d = 0; d < 200; d++) { t0 += 12 * 3600 * 1000; E.catchUp(lg, t0, rngL); lg.queue.length = 0; if (d % 10 === 0) { while (E.buildRing(lg).ok) { } lg.res.research = Math.min(lg.res.research * 1.0, 1e300); } }
ck('200 days of away-time on a rich save: everything finite', finiteOK(lg) && Object.values(lg.res).every(v => v < 1e100), Math.max.apply(null, Object.values(lg.res)).toExponential(2));
const huge = deepState(); huge.bld = { collector: 400, lab: 300, farm: 200 }; huge.obs.rings = 1000; huge.obs.lv = new Array(1000).fill(8); huge.orbit = 13;
Object.keys(huge.res).forEach(k => huge.res[k] = 1e250);
E.advance(huge, 3600, mulberry(3));
ck('even at absurd scale nothing turns into NaN or Infinity (sanitize holds)', finiteOK(huge));
E.advance(huge, 3600, mulberry(3)); ck('ring cost 1000 is finite and clamped', isFinite(E.ringCost(1000).research) && E.ringCost(1000).research <= E.BIG, E.ringCost(1000).research.toExponential(2));
// no save fields beyond counters: stats come from what already exists
const stt = E.deserialize(raw);
ck('stats sources already exist in state (time, rings, problems, rescues, trips, events)', typeof stt.clock === 'number' && stt.obs && stt.op && typeof stt.rescues === 'number' && stt.trips && typeof stt.ev.count === 'number' && typeof stt.ev.missed === 'number');

console.log(fails ? '\nFAILS ' + fails : '\nall v0.3.0 unit tests pass'); process.exit(fails ? 1 : 0);
