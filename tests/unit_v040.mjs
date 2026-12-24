// v0.4.0 Echoes: falling in (old and fresh saves), the shop, the new experiments, and cloud sync never bringing back the run you left. Run: node tests/unit_v040.mjs
import worker from '../cloud/worker.js';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const E = require('../engine.js'), SY = require('../sync.js'), T = require('../tutorial.js');
let fails = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; };
const rng = () => 0.99;
const big = s => { Object.assign(s.res, { energy: 1e12, research: 1e12, supplies: 1e9, exotic: 1e6, scrap: 250, lens: 100 }); return s; };
function late() {
  const s = big(E.newState()); s.flags.deep = s.flags.signal = s.flags.xpIntro = true; s.bayBuilt = true; s.clock = 5000; s.trips = { debris: 9, ring: 5, skirt: 2 }; s.mast.ring = 40;
  s.bld = { collector: 60, lab: 20, farm: 30 }; s.upg = { bay2: true, sails: true }; s.orbit = E.ORBITS.length - 1; s.obs = { rings: 5, lv: [8, 3, 0, 0, 0] };
  s.ws.lv = { scoop: 14, lens: 10, core: 8 }; s.ws.parts = [{ k: 'coil', v: 6 }, { k: 'burner', v: 13, c: -4 }, { k: 'vats', v: 7 }];
  s.op.solved = { nohair: true, area: true, page: true }; s.relics = ['old_radio']; s.crew.pip.bond = 'vik'; s.crew.pip.trips = 7; s.cats.pets = 12; s.words.thread = 2; s.set.fmt = 'sci';
  s.diary.push({ t: 1, text: 'kept note', q: ++s.logSeq }); s.log.push({ t: 2, text: 'old log line', q: ++s.logSeq });
  return s;
}

// falling
let s = late();
ck('not before ring 5', !E.fallIn(Object.assign(late(), { obs: { rings: 4, lv: [] } })).ok);
const out = late(); out.crew.flux.status = 'away';
ck('not while someone is out', E.fallWhy(out) === 'Everyone has to be home first.');
const gain = E.echoGain(s);
ck('echoes: 5 rings + 6 problems + 3 workshop + 3 materials', gain.total === 17, gain);
const before = E.serialize(s), r = E.fallIn(s), n = r.state;
ck('the old state is not touched', E.serialize(s) === before);
ck('after a fall the first five rings cost half, later rings full price', Number(E.ringCost(0, n).research) === Number(E.ringCost(0, s).research) / 2 && Number(E.ringCost(4, n).exotic) === Math.ceil(Number(E.ringCost(4, s).exotic) / 2) && String(E.ringCost(5, n).research) === String(E.ringCost(5, s).research), [String(E.ringCost(0, n).research), String(E.ringCost(0, s).research)]);
ck('reset: resources, modules, rings, workshop, orbit, problems, upgrades, experiments', r.ok && n.res.research === 0 && n.total.energy === 0 && n.bld.collector === 0 && n.obs.rings === 0 && n.ws.lv.scoop === 0 && n.ws.parts.length === 0 && n.orbit === 0 && E.opSolvedCount(n) === 0 && !n.upg.sails && !n.upg.bay2 && !Object.keys(n.xp.done).length);
ck('kept: relics, mastery, bonds, places, diary, other log, stats, cats, settings, deep', n.relics[0] === 'old_radio' && n.mast.ring === 40 && n.crew.pip.bond === 'vik' && n.crew.pip.trips === 7 && E.destUnlocked(n, 'skirt') && n.diary.some(d => d.text === 'kept note') && n.words.thread === 2 && n.cats.pets === 12 && n.set.fmt === 'sci' && n.flags.deep && n.clock === 5000);
ck('echoes banked, run 1, old ship log archived', n.meta.runs === 1 && n.meta.bank === 17 && n.meta.logs.length === 1 && n.meta.logs[0].log.some(d => d.text === 'old log line') && n.log.length === 1);
ck('survives save and load, export and import', E.serialize(E.deserialize(E.serialize(n)).meta) === E.serialize(n.meta) && E.importSave(E.exportSave(n)).meta.bank === 17);
ck('no tutorial restart after a fall', !['welcome', 'collector'].includes(T.current(n, E)?.id));

// shop
let b = E.deserialize(E.serialize(n)); b.meta.bank = 200;
const rate = () => { const q = E.deserialize(E.serialize(b)); q.bld.collector = 10; return E.rates(q).energy; };
const e0 = rate(); E.buyEcho(b, 'out'); ck('+10% output, price rises', Math.abs(rate() / e0 - 1.1) < 1e-9 && E.echoCost(b, 'out') === 5);
E.buyEcho(b, 'mods'); ck('crates give 10 modules at once', b.bld.collector === 10 && b.bld.lab === 10);
E.buyEcho(b, 'rail'); ck('second rail', E.bayCap(b) === 2 && E.echoCost(b, 'rail') === null && !E.buyEcho(b, 'rail').ok);
b.res.research = 1e6; b.bld.lab = 10; const d0 = E.xpDuration(b, 'shadow'); E.buyEcho(b, 'fast'); ck('experiments 25% faster', Math.abs(E.xpDuration(b, 'shadow') / d0 - 0.75) < 0.01);
E.buyEcho(b, 'part'); E.buyEcho(b, 'perk');
ck('no echoes, no sale', !E.buyEcho(Object.assign(E.deserialize(E.serialize(n)), { meta: { ...n.meta, bank: 2 } }), 'out').ok);
ck('nothing to buy before the first fall', !E.buyEcho(E.newState(), 'out').ok);
b.obs.rings = 5; b.ws.parts = [{ k: 'coil', v: 6 }, { k: 'burner', v: 13, c: -4 }]; b.op.solved = { nohair: true, area: true };
E.pickCarry(b, 'area');
const n2 = E.fallIn(b).state;
ck('second fall stacks: run 2, shop kept, modules and rail there from the start', n2.meta.runs === 2 && n2.meta.shop.out === 1 && n2.bld.farm === 10 && n2.upg.bay2 && n2.meta.bank > b.meta.bank && n2.meta.logs.length === 2);
ck('kept the strongest part and the chosen answer', n2.ws.parts.length === 1 && n2.ws.parts[0].k === 'burner' && n2.meta.carry === 'area' && E.perk(n2, 'hullStress') === -0.15 && E.opSolvedCount(n2) === 0);
n2.op.solved.area = true; ck('solving the kept one again does not double it', E.perk(n2, 'hullStress') === -0.15);
const junk = E.migrate({ v: 6, meta: { runs: -3, bank: 'x', shop: { out: 1e9, mods: 50, zzz: 1 }, carry: 'nope', keep: -1, logs: [null, { log: 'x' }] } });
ck('junk meta is repaired', junk.meta.runs === 0 && junk.meta.bank === 0 && junk.meta.shop.mods === 3 && junk.meta.carry === null && junk.meta.logs.length === 0);

// new experiments
let x = late(); x.xp.done = {}; x.bld.lab = 20;
ck('new experiments visible when earned', ['resonance', 'lattice', 'stable'].every(id => E.xpVisible(x, id)) && !E.xpVisible(E.newState(), 'resonance'));
const ring0 = E.ringMults(x).energy, ws0 = E.wsCost(x, 'scoop').supplies, g0 = E.echoGain(x).total;
['resonance', 'lattice', 'stable'].forEach(id => { big(x); ck('run ' + id, E.startExperiment(x, id).ok); E.advance(x, E.xpDuration(x, id) + 2, rng); ck(id + ' done once only', x.xp.done[id] && !E.xpVisible(x, id) && !E.xpCanStart(x, id).ok); });
ck('rings +15%', Math.abs((E.ringMults(x).energy - 1) / (ring0 - 1) - 1.15) < 1e-9);
ck('workshop supplies cheaper', E.wsCost(x, 'scoop').supplies < ws0);
x.res.scrap = 250; x.res.lens = 100; ck('+15% echoes', E.echoGain(x).edge === Math.round(g0 * 0.15) && E.echoGain(x).total > g0);

// old saves fall in too
for (const f of ['save-v0.1.0.json', 'save-v0.2.0.json', 'save-v0.3.0.json']) {
  const o = E.deserialize(fs.readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8'));
  o.obs.rings = Math.max(o.obs.rings, 5); o.expeds = []; o.strand = []; E.CREW_IDS.forEach(id => { o.crew[id].status = 'ready'; });
  const q = E.fallIn(o); if (q.ok) E.advance(q.state, 3600, rng);
  ck('old save ' + f + ' loads, falls and runs', q.ok && q.state.meta.runs === 1 && q.state.meta.bank >= 5 && E.deserialize(E.serialize(q.state)).meta.runs === 1);
}

// cloud sync: two devices, real worker
function makeCloud() {
  const kv = new Map(), env = { EH_SAVES: { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
  return { fetch: async (url, o = {}) => worker.fetch(new Request(url, { method: o.method || 'GET', headers: o.headers, body: o.body }), env) };
}
function device(cloud, state) {
  const ls = {}, d = { S: state };
  d.sy = SY.create({ E, now: () => Date.now(), crypto: webcrypto, fetch: (u, o) => cloud.fetch(u, o), defaultUrl: 'https://eh.example.workers.dev',
    store: { get: k => ls[k] ?? null, set: (k, v) => { ls[k] = v; }, del: k => { delete ls[k]; } }, getState: () => d.S, adopt: ns => { d.S = ns; } });
  return d;
}
const rich = () => { const q = late(); q.total.energy = 1e15; return q; };
async function pair() { const c = makeCloud(), pc = device(c, rich()), ph = device(c, rich()); await pc.sy.setup(); await ph.sy.link(pc.sy.linkString()); return { c, pc, ph }; }
let p = await pair();
p.pc.S = E.fallIn(p.pc.S).state; await p.pc.sy.sync('fall');
let res = await p.ph.sy.sync('open');
ck('stale device adopts the new run although it has far more progress', res.kind === 'adopted' && p.ph.S.meta.runs === 1 && p.ph.S.total.energy === 0);
ck('Swap does not offer the run from before the fall', p.ph.sy.other() === null && !p.ph.sy.swap() && p.pc.sy.other() === null);
p = await pair();
p.ph.S.total.energy = 5e15; await p.ph.sy.sync('manual');            // the other device pushes the old run after your last sync
p.pc.S = E.fallIn(p.pc.S).state; res = await p.pc.sy.sync('fall');
ck('fallen device keeps its run over a richer old one in the cloud', res.kind === 'kept' && p.pc.S.meta.runs === 1 && p.pc.sy.other() === null);
res = await p.ph.sy.sync('auto');
ck('and the other device then gets the new run', res.kind === 'adopted' && p.ph.S.meta.runs === 1);
p.pc.S.total.energy = 10; p.ph.S.total.energy = 500; await p.ph.sy.sync('manual'); res = await p.pc.sy.sync('manual');
ck('within the same run, more progress still wins', res.kind === 'adopted' && p.pc.S.total.energy === 500);
p = await pair(); p.ph.S.total.energy = 5e15; await p.ph.sy.sync('manual');
const racing = p.pc.sy.sync('auto'); p.pc.S = E.fallIn(p.pc.S).state; await racing;
ck('falling while a sync is in flight does not get undone', p.pc.S.meta.runs === 1);
const old = JSON.parse(E.serialize(p.pc.S)).v; ck('new saves carry the current schema, so a not-yet-updated app refuses them', old === E.VERSION && old >= 6);
console.log(fails ? '\nFAILS ' + fails : '\nall v0.4.0 unit tests pass'); process.exit(fails ? 1 : 0);
