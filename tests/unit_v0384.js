// v0.3.8.4: Repeat last trip.
const E = require('../engine.js');
let fails = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; };
const rng = () => 0.99;   // never fails a trip
function fresh() {
  const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.ev.need = 1e9;
  Object.assign(s.res, { energy: 5000, supplies: 2000, exotic: 50, research: 100 }); return s;
}
const run = (s, sec) => E.advance(s, sec, rng);
let s = fresh();
ck('off by default, no plan', s.auto.on === false && s.auto.plans.length === 0);
ck('cannot turn on before any trip', !E.setAuto(s, true).ok && !s.auto.on);
E.launch(s, 'debris', 'pip', { rations: true });
ck('launch records the plan', s.auto.plans[0].dest === 'debris' && s.auto.plans[0].lead === 'pip' && s.auto.plans[0].gear.rations === true);
run(s, 40); ck('off: nothing relaunches', s.expeds.length === 0);
s.queue = []; s.crew.pip.fatigue = 0; const d0 = s.diary.length;
E.setAuto(s, true); run(s, 1); ck('on: relaunches the same plan', s.expeds.length === 1 && s.expeds[0].auto && s.expeds[0].rations && s.expeds[0].lead === 'pip');
const before = s.res.scrap, trips = s.crew.pip.trips; run(s, 26);
ck('repeat trip pays, comes home quietly and goes again', s.res.scrap > before && s.crew.pip.trips === trips + 1 && !s.queue.some(q => /is back/.test(q.title)) && /Pip:/.test(s.auto.last) && s.expeds.length === 1);
ck('no diary line per repeat', s.diary.slice(d0).every(x => !/came back/.test(x.text)));
s.crew.pip.fatigue = 95; s.expeds[0].end = s.clock; run(s, 2); ck('waits while the lead is too tired, stays on', s.auto.on && s.expeds.length === 0 && E.autoCheck(s).wait === 'tired', s.auto);
let n = 0; while (!s.expeds.length && n < 2000) { run(s, 1); n++; }
ck('goes again by itself once rested', s.auto.on && s.expeds.length === 1 && s.expeds[0].auto, n);
console.log('rest from 95 took', n, 's');
s = fresh(); E.launch(s, 'debris', 'pip', {}); run(s, 30); s.hull = 40; s.res.supplies = 0; E.setAuto(s, true);
ck('low hull stops it', !s.auto.on && s.auto.why === 'hull' && s.expeds.length === 0, s.auto);
for (const k of ['supplies', 'energy']) {
  s = fresh(); E.launch(s, 'debris', 'pip', {}); run(s, 30); s.res[k] = E.autoReserve(s)[k]; E.setAuto(s, true);
  ck(k + ' reserve stops it and spends nothing', !s.auto.on && s.auto.why === 'res:' + k && s.expeds.length === 0, s.auto);
}
s = fresh(); E.launch(s, 'debris', 'pip', { shield: true }); run(s, 30); s.res.exotic = 5; E.setAuto(s, true);
ck('Strangelet reserve stops it', s.auto.why === 'res:exotic' && s.res.exotic === 5);
s = fresh(); E.launch(s, 'debris', 'pip', {}); run(s, 30); s.res.exotic = 0; E.setAuto(s, true); run(s, 1);
ck('an unused resource never blocks', s.expeds.length === 1);
s = fresh(); E.launch(s, 'debris', 'pip', {}); run(s, 30); E.setAuto(s, true);
s.strand.push({ id: 9, crew: 'vik', since: s.clock, dest: 'skirt', logs: [], nextRadio: 1e12, rescue: null, radioN: 0 }); s.crew.vik.status = 'stranded';
run(s, 10); ck('pauses while anyone is stranded, stays on', s.auto.on && s.expeds.length === 0);
s.strand = []; s.crew.vik.status = 'ready'; run(s, 1); ck('resumes after', s.expeds.length === 1);
s = fresh(); s.auto.plans[0] = { dest: 'skirt', lead: 'pip', gear: {} }; s.trips.debris = 1; s.trips.ring = 1; E.setAuto(s, true); run(s, 10);
ck('never auto-launches the first Skirt trip', s.expeds.length === 0 && s.auto.on);
s = fresh(); E.launch(s, 'debris', 'pip', {}); run(s, 30); E.setAuto(s, true);
s.wall = 1000; E.catchUp(s, 1000 + 3600e3, rng); ck('nothing launches while the game is closed', s.expeds.length === 0 && s.auto.on);
const rt = E.deserialize(E.serialize(s)); ck('survives save/load', rt.auto.on && rt.auto.plans[0].lead === 'pip' && rt.v === 5);
const junk = JSON.parse(E.serialize(s)); junk.auto = { on: true, plan: { dest: 'nowhere', lead: 'pip' }, reserve: 'zzz' };
const j = E.migrate(junk); ck('junk ends up off', !j.auto.on && !j.auto.plans.some(Boolean) && j.auto.reserve === 'safe');
const old = JSON.parse(E.serialize(s)); delete old.auto; ck('older save loads with it off', E.migrate(old).auto.on === false);
console.log('FAILS', fails); process.exit(fails ? 1 : 0);
