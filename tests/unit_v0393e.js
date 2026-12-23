// v0.3.9.3e: one flip of the launch switch sends every free rail
const E = require('../engine.js');
let fails = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; };
function mk() {
  const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.flags.firstStrand = true; s.upg.bay2 = true; s.upg.bay3 = true;
  Object.assign(s.res, { energy: 1e6, research: 1e6, supplies: 1e6, exotic: 100 }); return s;
}
let s = mk(); ck('three rails', E.bayCap(s) === 3, E.bayCap(s));
ck('no plan yet says so', !E.launchAll(s).ok && /once first/.test(E.launchAll(s).msg));
E.launch(s, 'debris', 'pip', { probes: true }); E.launch(s, 'debris', 'flux', { raw: true }); E.launch(s, 'debris', 'vik', {});
const home = () => { s.expeds = []; E.CREW_IDS.forEach(c => s.crew[c].status = 'ready'); };
home(); let r = E.launchAll(s);
ck('all three go', r.ok && r.sent.length === 3 && s.expeds.length === 3, r);
ck('saved kits and leads', s.expeds[0].lead === 'pip' && s.expeds[0].probes && s.expeds[1].raw && !s.expeds[2].probes && !s.expeds[2].raw, s.expeds);
ck('each on its own rail', s.expeds.map(e => e.rail).join() === '0,1,2');
ck('all busy', !E.launchAll(s).ok && /busy/.test(E.launchAll(s).msg));
home(); s.crew.flux.status = 'away'; r = E.launchAll(s);
ck('away lead skipped with why', r.sent.length === 2 && /Rail 2: Flux is not home/.test(r.msg), r.msg);
home(); s.auto.plans[2] = null; r = E.launchAll(s); ck('empty rail says why', /Rail 3: no saved trip yet/.test(r.msg) && r.sent.length === 2, r.msg);
s = mk(); E.launch(s, 'debris', 'pip', {}); E.launch(s, 'debris', 'flux', {}); home();
const c = E.launchCost(s, 'debris', 'pip'); s.res.supplies = c.supplies || 0; s.res.energy = c.energy || 0;
const rows = E.railRows(s), before = s.expeds.length; r = E.launchAll(s);
ck('money for one: second skipped', r.sent.length === 1 && /Rail 2: not enough/.test(r.msg), r.msg);
ck('preview matched', rows.filter(w => w.ok).length === 1 && before === 0, rows);
ck('never negative', Object.values(s.res).every(v => v >= 0), s.res);
s = mk(); E.launch(s, 'debris', 'pip', {}); home(); s.hull = 30; s.crew.pip.fatigue = 90; ck('hand launch limits only', E.launchAll(s).sent.length === 1);
console.log('FAILS', fails); process.exit(fails ? 1 : 0);
