const E = require('../engine.js');
let fails = 0; const ck = (n, v) => { console.log((v ? 'PASS ' : 'FAIL ') + n); if (!v) fails++; };
const PAID = { wreck: ['salvage', 'scan'], meteor: ['shields', 'brace'], voice: ['listen', 'answer'] };
function state(rich) { const s = E.newState(); s.clock = 3000; if (rich) { s.bld.collector = 100; s.bld.lab = 60; s.bld.farm = 60; s.res.energy = s.res.research = s.res.supplies = 1e12; } else { s.res.energy = s.res.research = s.res.supplies = 500; } return s; }
for (const id in PAID) for (const c of PAID[id]) {
  const base = E.EVENTS[id].choices.find(x => x.id === c).cost, key = Object.keys(base)[0];
  const p = state(false); E.fireEvent(p, id); const lo = E.eventChoices(p).find(x => x.id === c);
  const r = state(true); E.fireEvent(r, id); const hi = E.eventChoices(r).find(x => x.id === c);
  ck(c + ' floor kept', lo.cost[key] >= base[key]);
  ck(c + ' grows with income', hi.cost[key] > base[key] * 10);
  const b = r.res[key]; ck(c + ' charges the shown price', E.chooseEvent(r, c, () => 0.99).ok && (c === 'listen' || c === 'salvage' || r.res[key] <= b - hi.cost[key] + 1));
}
const w = state(true); E.fireEvent(w, 'wreck'); const cost = E.eventChoices(w).find(x => x.id === 'salvage').cost.supplies, b = w.res.supplies;
E.chooseEvent(w, 'salvage', () => 0.1); ck('salvage success still pays more than it costs', w.res.supplies - b > cost);
const t = state(true); t.res.exotic = 5; E.fireEvent(t, 'trader'); ck('Strangelet trade stays flat', E.eventChoices(t).find(x => x.id === 'trade').cost.exotic === 2);
for (const [c, rng, floor] of [['trade', () => 0.5, 40], ['haggle', () => 0.1, 20]]) {
  const lo = state(false); lo.res.exotic = 5; E.fireEvent(lo, 'trader'); const a = lo.res.supplies; E.chooseEvent(lo, c, rng); ck(c + ' keeps the old payout as floor', lo.res.supplies - a >= floor);
  const hi = state(true); hi.res.exotic = 5; E.fireEvent(hi, 'trader'); const b2 = hi.res.supplies; E.chooseEvent(hi, c, rng); ck(c + ' payout grows with income', hi.res.supplies - b2 > floor * 10);
}
process.exit(fails ? 1 : 0);
