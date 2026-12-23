// v0.3.8.1: one scaling helper (minutes of current output), rescue cost and haul, run kits, hull repair kit, trip pay. Run: node tests/unit_v0381.js
const E = require('../engine.js'); let bad = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); if (!c) bad++; };
const rich = () => { const s = E.newState(); s.bayBuilt = true; s.flags.firstStrand = true; s.trips.debris = 1; s.trips.ring = 1; for (const k in s.res) s.res[k] = 1e12; s.bld = { collector: 76, lab: 70, farm: 67 }; s.orbit = 13; return s; };
const poor = E.newState(), s = rich(), out = r => E.output(s, r), min = (r, m) => Math.ceil(out(r) * m * 60);

ck('a fresh station pays the old prices', E.rescueCost(poor, 'tether').supplies === 12 && E.rescueCost(poor, 'probe').supplies === 8 && E.rescueCost(poor, 'probe').exotic === 2 && E.rescueCost(poor, 'dive').energy === 80 && E.wsCost(poor, 'scoop').supplies === 300 && E.ocCost(poor).supplies === 150 && E.kitCost(poor, 'rations').supplies === 40);
ck('rescue costs are minutes of output', E.rescueCost(s, 'tether').supplies === min('supplies', 1) && E.rescueCost(s, 'dive').energy === min('energy', 2) && E.rescueCost(s, 'probe').exotic === 2, E.rescueCost(s, 'dive'));
ck('Overclock and kits: same prices as v0.3.8 with a whole hull', E.ocCost(s).supplies === min('supplies', 3) && E.kitCost(s, 'probes').supplies === min('supplies', 0.75));
const before = [E.ocCost(s).supplies, E.rescueCost(s, 'dive').energy, E.kitCost(s, 'charts').supplies, E.payScale(s, 'skirt').research];
const t = rich(); t.breach = true; t.oc.sys = 'energy';
ck('a breach or an overclock never moves a price or a payout', Math.abs(E.ocCost(t).supplies - before[0]) <= 1 && E.kitCost(t, 'charts').supplies === before[2] && Math.abs(E.payScale(t, 'skirt').research / before[3] - 1) < 1e-9, [E.ocCost(t).supplies, before[0]]);
ck('ring and Open Problem costs are untouched', E.ringCost(0).research === 16000000 && E.opCost(s, 'nohair').research === E.opCost(poor, 'nohair').research);

// trip pay
ck('fresh station: trips pay the old amounts', E.tripLoot(poor, 'skirt', 'vik').res.join() === '40,70' && E.tripLoot(poor, 'debris', 'vik').sup.join() === '8,14');
const s0 = rich(); s0.orbit = 0; const L = E.tripLoot(s0, 'skirt', 'vik'), mid = (L.res[0] + L.res[1]) / 2;
ck('Skirt research averages 1.25 min of output', Math.abs(mid / (E.output(s0, 'research') * 75) - 1) < 0.01, [mid, E.output(s0, 'research')]);
ck('materials and Strangelets do not scale with income', E.tripLoot(s0, 'debris', 'vik').scrap.join() === E.tripLoot(poor, 'debris', 'vik').scrap.join() && L.exo.max === E.tripLoot(poor, 'skirt', 'vik').exo.max);
const u = rich(); E.launch(u, 'skirt', 'vik'); const locked = u.expeds[0].pay.research; u.orbit = 0; u.bld.lab = 1;
const r0 = u.res.research; E.advance(u, 91, () => 0.99); ck('pay is locked in at launch', u.res.research - r0 >= Math.round(40 * locked) , [u.res.research - r0, locked]);
const old = rich(); E.launch(old, 'ring', 'vik'); delete old.expeds[0].pay; E.advance(old, 61, () => 0.99); ck('a trip already out in an old save still resolves', old.expeds.length === 0);

// rescue haul
const v = rich(); v.bld = { collector: 76, lab: 70, farm: 67 };
v.crew.pip.status = 'stranded'; v.strand.push({ id: 9, crew: 'pip', since: 0, dest: 'skirt', logs: [], nextRadio: 1e9, rescue: null, radioN: 0 });
for (const k in v.res) v.res[k] = 1e9; const c = E.rescueCost(v, 'tether'), h = E.rescueHaul(v, 'tether'), sup = v.res.supplies, en = v.res.energy;
ck('rescue starts and charges the scaled price', E.startRescue(v, 9, 'vik', 'tether').ok && sup - v.res.supplies === c.supplies);
v.bld = { collector: 76, lab: 70, farm: 0 }; E.advance(v, 61, () => 0.99);
ck('success brings back a haul', v.strand.length === 0 && v.res.energy - en >= h.energy && v.queue.some(q => /Salvaged on the way home: \+/.test(q.body || q.text)), v.queue);
ck('a haul never includes supplies and its research is under what a failed Skirt trip loses', !('supplies' in h) && ['tether', 'probe', 'dive'].every(m => E.rescueHaul(s, m).research < 0.65 * out('research') * 75));

// hull repair kit
const w = rich(); ck('not offered on a healthy hull', !E.useHullKit(w).ok);
w.hull = 0; w.breach = true; const price = E.hullKitCost(w).supplies, had = w.res.supplies;
ck('kit costs 2 min of full supply output, even while breached', Math.abs(price - Math.ceil(E.output(rich(), 'supplies') * 120)) <= 1, price);
ck('one press: most of the hull back, breach cleared', E.useHullKit(w).ok && w.hull === 75 && !w.breach && had - w.res.supplies === price);
w.hull = 50; w.res.supplies = 0; ck('needs the supplies', !E.useHullKit(w).ok && w.hull === 50);
ck('floor price on a fresh station', E.hullKitCost(E.newState()).supplies === 60);
process.exit(bad ? 1 : 0);
