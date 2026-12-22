// v0.3.8.4b: one repeat plan per launch rail.
const E = require('../engine.js');
let fails = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; };
const rng = () => 0.99;
const run = (s, sec) => E.advance(s, sec, rng);
function fresh(two = true) {
  const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.ev.need = 1e9; if (two) s.upg.bay2 = true;
  s.trips.debris = 2; s.trips.ring = 2;
  Object.assign(s.res, { energy: 1e5, supplies: 1e5, exotic: 500, research: 1000 }); return s;
}
const out = s => s.expeds.map(e => e.rail + ':' + e.lead).sort().join();
const plans = s => s.auto.plans.map(p => p ? p.lead + '>' + p.dest : '-').join();
function home(s) { s.expeds.forEach(e => e.end = s.clock); run(s, 1); s.queue = []; }
function double() { const s = fresh(); E.launch(s, 'debris', 'pip', {}); E.launch(s, 'ring', 'flux', { rations: true }); return s; }

let s = double();
ck('each rail keeps its own plan', plans(s) === 'pip>debris,flux>ring' && out(s) === '0:pip,1:flux' && s.auto.plans[1].gear.rations === true, plans(s));
home(s); E.setAuto(s, true); run(s, 1);
ck('both repeat, on their own rails', out(s) === '0:pip,1:flux' && s.expeds.every(e => e.auto), out(s));
s.expeds.find(e => e.rail === 1).end = s.clock; run(s, 2);
ck('one rail comes home and goes again without the other', out(s) === '0:pip,1:flux' && s.crew.flux.trips === 2 && s.crew.pip.trips === 1, s.crew);
home(s); s.expeds = []; s.crew.pip.status = s.crew.flux.status = 'ready'; s.crew.pip.fatigue = 95; s.crew.flux.fatigue = 0; run(s, 1);
ck('a tired lead waits, the other rail goes', s.auto.on && out(s) === '1:flux', out(s));
let n = 0; while (!s.expeds.some(e => e.lead === 'pip') && n < 3000) { run(s, 1); n++; }
ck('the rested lead returns to rail 1', s.expeds.some(e => e.rail === 0 && e.lead === 'pip'), out(s));

// resources short: rail 1 gets them, then the reserve stops the toggle
s = double(); home(s); s.crew.pip.fatigue = s.crew.flux.fatigue = 0;
const c0 = E.launchCost(s, 'debris', 'pip').supplies, keep = E.autoReserve(s).supplies;
s.res.supplies = keep + c0 + 1; E.setAuto(s, true); ck('turns on while rail 1 can still go', s.auto.on);
run(s, 1); ck('rail 1 first, then stops on the reserve', out(s) === '0:pip' && !s.auto.on && s.auto.why === 'res:supplies', { o: out(s), a: s.auto });
s = double(); home(s); s.hull = 40; E.setAuto(s, true); run(s, 2); ck('low hull stops both', !s.auto.on && s.auto.why === 'hull' && !s.expeds.length);
s = double(); home(s); E.setAuto(s, true); s.wall = 1000; E.catchUp(s, 1000 + 3600e3, rng); ck('nothing launches while closed', !s.expeds.length);

// hand launches
s = double(); home(s); E.launch(s, 'debris', 'flux', {});
ck('hand launch goes to the rail that already has that lead', plans(s) === 'pip>debris,flux>debris', plans(s));
home(s); E.launch(s, 'debris', 'vik', {});
ck('a new lead on full plans replaces rail 1', plans(s) === 'vik>debris,flux>debris', plans(s));
s = fresh(); E.launch(s, 'debris', 'pip', {}); home(s); E.launch(s, 'ring', 'flux', {});
ck('a new lead fills an empty rail first', plans(s) === 'pip>debris,flux>ring', plans(s));
s = double(); home(s); s.expeds = []; E.launch(s, 'debris', 'vik', {}); E.launch(s, 'debris', 'flux', {}); home(s); E.launch(s, 'ring', 'vik', {});
ck('no lead is saved on two rails', new Set(s.auto.plans.filter(Boolean).map(p => p.lead)).size === s.auto.plans.filter(Boolean).length, plans(s));
s = fresh(false); E.launch(s, 'debris', 'pip', {}); home(s); E.launch(s, 'ring', 'flux', {});
ck('one rail keeps one plan', plans(s) === 'flux>ring', plans(s));
s = fresh(); s.trips.debris = 1; s.trips.ring = 1; s.auto.plans = [{ dest: 'skirt', lead: 'pip', gear: {} }, { dest: 'debris', lead: 'flux', gear: {} }];
E.setAuto(s, true); run(s, 2); ck('first Skirt still by hand, rail 2 carries on', out(s) === '1:flux' && s.auto.on, out(s));

// older saves
s = double(); const old = JSON.parse(E.serialize(s)); old.auto = { on: true, plan: old.auto.plans[1], reserve: 'high', why: '', last: '' }; old.expeds.forEach(e => delete e.rail);
let m = E.migrate(old);
ck('v0.3.8.4 plan becomes rail 1, settings kept', plans(m) === 'flux>ring' && m.auto.on && m.auto.reserve === 'high', m.auto);
ck('trips in flight get rails, the planned one on rail 1', out(m) === '0:flux,1:pip', out(m));
m = E.deserialize(E.serialize(double())); ck('two plans survive save/load', plans(m) === 'pip>debris,flux>ring' && out(m) === '0:pip,1:flux' && m.v === 5);
const junk = JSON.parse(E.serialize(double())); junk.auto = { on: true, plans: [null, { dest: 'x', lead: 'pip' }, { dest: 'debris', lead: 'pip' }] };
m = E.migrate(junk); ck('junk and extra rails end up off', !m.auto.on && !E.hasPlan(m), m.auto);
console.log('FAILS', fails); process.exit(fails ? 1 : 0);
