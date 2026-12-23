// v0.3.9: the Console. Crank charge, longer overclock runs, orbit slider pricing.
const E = require('../engine.js');
let fails = 0; const ck = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; };
const rich = () => { const s = E.newState(); s.trips.debris = 2; s.ev.need = 1e12; s.bld = { collector: 20, lab: 10, farm: 10 }; Object.assign(s.res, { energy: 1e9, research: 1e9, supplies: 1e9 }); return s; };
let s = E.newState(); ck('crank locked before the Workshop opens', !E.crank(s, 0.5).ok && s.oc.charge === 0);
s = rich(); const before = JSON.stringify(s.res); E.crank(s, 0.4); E.crank(s, 9); ck('charge caps at 1 and makes no resources', s.oc.charge === 1 && JSON.stringify(s.res) === before);
E.ocStart(s, 'energy'); ck('starting uses the charge', s.oc.charge === 0 && s.oc.bank === 1 && Math.abs(E.ocLeft(s) - 900) < 1);
E.advance(s, 890, () => 0.5); ck('full charge: still running near 15 min', s.oc.sys === 'energy' && s.oc.heat < 100);
E.advance(s, 15, () => 0.5); ck('then stops at 100, no damage, bank cleared', !s.oc.sys && s.oc.bank === 0 && !s.breach && s.hull === 100);
s = rich(); E.ocStart(s, 'energy'); ck('no charge: 10 minutes as before', Math.abs(E.ocLeft(s) - 600) < 1);
s = rich(); E.crank(s, 0.5); ck('charge and bank survive a save', E.deserialize(E.serialize(s)).oc.charge === 0.5);
ck('junk charge repaired', (() => { const o = JSON.parse(E.serialize(rich())); o.oc.charge = 'lots'; o.oc.bank = 50; const m = E.migrate(o); return m.oc.charge === 0 && m.oc.bank === 1; })());
s = rich(); const p = E.orbitPath(s, 3), t = rich(); let en = 0, re = 0; for (let i = 0; i < 3; i++) { const c = E.orbitCost(t); en += c.energy; re += c.research; E.orbitCloser(t); }
ck('slider price equals three single steps', p.energy === en && p.research === re && s.orbit === 0);
E.orbitTo(s, 3); ck('moving in pays exactly that', s.orbit === 3 && s.res.energy === 1e9 - en && s.res.research === 1e9 - re);
const r0 = JSON.stringify(s.res); E.orbitTo(s, 1); ck('moving out is free', s.orbit === 1 && JSON.stringify(s.res) === r0);
s = rich(); s.res.energy = E.orbitCost(s).energy; ck('cannot afford the whole move: nothing spent, no move', !E.orbitTo(s, 3).ok && s.orbit === 0 && s.res.energy === E.orbitCost(s).energy);
ck('bad targets refused', !E.orbitTo(s, 99).ok && !E.orbitTo(s, -1).ok && !E.orbitTo(s, 1.5).ok && !E.orbitTo(s, 0).ok);
ck('preview does not move the station', E.ratesAt(s, 6).yield > E.rates(s).yield && s.orbit === 0);
console.log(fails ? 'FAILS ' + fails : 'FAILS: none'); process.exit(fails ? 1 : 0);
