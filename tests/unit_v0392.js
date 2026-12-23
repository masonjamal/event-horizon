// v0.3.9.2: launch rail ladder.
const E = require('../engine.js');
let bad = 0; const ck = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) bad++; };
const rng = () => 0.99;
function fresh() {
  const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.flags.firstStrand = true; s.trips.debris = 2; s.trips.ring = 2; s.ev.need = 1e9;
  s.bld = { collector: 40, lab: 30, farm: 30 }; Object.assign(s.res, { energy: 1e9, research: 1e12, supplies: 1e8, exotic: 1e5 }); return s;
}
ck('4 leads cap the ladder at 3 rails', E.RAIL.max === 3);
let s = fresh();
ck('rail 3 hidden before rail 2', !E.upgradeVisible(s, 'bay3') && !E.buyUpgrade(s, 'bay3').ok);
ck('rail 2', E.buyUpgrade(s, 'bay2').ok && E.bayCap(s) === 2 && E.upgradeVisible(s, 'bay3'));
const before = Object.assign({}, s.res);
ck('rail 3', E.buyUpgrade(s, 'bay3').ok && E.bayCap(s) === 3);
ck('rail 3 price paid', before.research - s.res.research === 25e6 && before.exotic - s.res.exotic === 250);
ck('price grows', E.UPGRADES.bay4.cost.research === 25e7 && E.UPGRADES.bay4.cost.exotic === 750 && E.UPGRADES.bay6.cost.research === 25e9);
ck('rail 4 closed with 4 leads', !E.upgradeVisible(s, 'bay4') && !E.buyUpgrade(s, 'bay4').ok);
let p = fresh(); p.upg.bay2 = true; p.res.research = 100; ck('cannot buy without the research', !E.buyUpgrade(p, 'bay3').ok && E.bayCap(p) === 2);
['pip', 'flux', 'vik'].forEach(l => ck('hand launch ' + l, E.launch(s, 'debris', l, {}).ok));
ck('fourth launch refused', !E.launch(s, 'debris', 'rook', {}).ok);
ck('three rails, one plan each', s.expeds.map(e => e.rail).join() === '0,1,2' && s.auto.plans.map(q => q.lead).join() === 'pip,flux,vik');
ck('repeat on', E.setAuto(s, true).ok && s.auto.on);
for (let t = 0; t < 26; t++) E.advance(s, 1, rng);
s.queue.length = 0;
ck('all three relaunch by themselves', s.expeds.length === 3 && s.expeds.every(e => e.auto) && s.expeds.map(e => e.rail).sort().join() === '0,1,2');
// fatigue: a lead over the line rests while the other rails carry on
for (let t = 0; t < 900; t++) { E.advance(s, 1, rng); s.queue.length = 0; if (E.CREW_IDS.some(c => s.crew[c].fatigue > 92.5)) break; }
ck('fatigue stays under 93 on repeat', E.CREW_IDS.every(c => s.crew[c].fatigue <= 92.5) && s.auto.on);
const m = E.migrate(JSON.parse(JSON.stringify(s)));
ck('save round trip keeps 3 rails, plans and trips', !!m && E.bayCap(m) === 3 && m.auto.plans.length === 3 && m.auto.on && m.expeds.length === s.expeds.length);
s.hull = 10; for (let t = 0; t < 120 && s.auto.on; t++) { E.advance(s, 1, rng); s.hull = 10; s.queue.length = 0; }
ck('low hull switches repeat off', !s.auto.on && s.auto.why === 'hull');
process.exit(bad ? 1 : 0);
