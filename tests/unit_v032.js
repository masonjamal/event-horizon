// v0.3.2 logic: trip reward ranges shown on the plan card must match what resolveExpedition really pays. Run: node tests/unit_v032.js
const E = require('../engine.js');
let fails = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== undefined ? ' ' + x : '')); if (!c) fails++; };
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rng = mulberry(77);
function run(setup, dest, lead, n) {      // returns observed {sup,exo,res} min/max over n successful trips
  const o = { sup: [1e9, -1], exo: [1e9, -1], res: [1e9, -1], fails: 0 };
  for (let i = 0; i < n; i++) {
    const s = E.newState(); setup(s); s.flags.signal = true; s.flags.firstStrand = true; s.bayBuilt = true;
    const b = { sup: s.total.supplies, exo: s.total.exotic, res: s.total.research };
    const e = { id: 1, dest, lead, start: 0, end: 1, tether: true, shield: true };
    s.expeds.push(e); s.res.energy = 1e6; s.res.supplies = 1e4; s.res.exotic = 100;
    s.crew[lead].status = 'away';
    const fx = s.total.exotic;
    s.clock = 1; E.advance(s, 1, rng);
    if (s.crew[lead].status !== 'ready') { o.fails++; continue; }
    const g = { sup: s.total.supplies - b.sup, exo: s.total.exotic - b.exo, res: s.total.research - b.res };
    for (const k of ['sup', 'exo', 'res']) { o[k][0] = Math.min(o[k][0], g[k]); o[k][1] = Math.max(o[k][1], g[k]); }
  }
  return o;
}
for (const dest of ['debris', 'ring', 'skirt']) for (const lead of ['pip', 'flux', 'vik', 'rook']) {
  const s0 = E.newState(), L = E.tripLoot(s0, dest, lead);
  const o = run(() => {}, dest, lead, 400);
  const inR = (v, a) => !a || (v[1] < 0) || (v[0] >= a[0] && v[1] <= a[1]);
  ck(dest + ' / ' + lead + ': paid supplies stay inside the shown range and reach both ends', o.sup[0] === L.sup[0] && o.sup[1] === L.sup[1], JSON.stringify([o.sup, L.sup]));
  ck(dest + ' / ' + lead + ': exotic inside range', !L.exo ? o.exo[1] <= 0 : (o.exo[0] >= L.exo.min && o.exo[1] <= L.exo.max && o.exo[1] === L.exo.max), JSON.stringify([o.exo, L.exo]));
  ck(dest + ' / ' + lead + ': research inside range', L.res ? o.res[0] >= L.res[0] && o.res[1] <= L.res[1] : o.res[1] <= 0, JSON.stringify([o.res, L.res]));
}
// scaling: perks and upgrades show up
const sA = E.newState(), sB = E.newState(); sB.upg.skirtmap = true; sB.op.solved.censor = true; sB.op.solved.naked = true;
const a = E.tripLoot(sA, 'skirt', 'pip'), b = E.tripLoot(sB, 'skirt', 'pip');
ck('Skirt Charts and Cosmic Censorship raise the shown exotic range', b.exo.max > a.exo.max && b.exo.min > a.exo.min, JSON.stringify([a.exo, b.exo]));
ck('modifiers are listed (Pip, Skirt Charts, exotic perk)', a.mods.length === 1 && b.mods.length === 3, JSON.stringify([a.mods, b.mods]));
const withMap = run(s => { s.upg.skirtmap = true; s.op.solved.censor = true; }, 'skirt', 'pip', 400), Lm = (() => { const s = E.newState(); s.upg.skirtmap = true; s.op.solved.censor = true; return E.tripLoot(s, 'skirt', 'pip'); })();
ck('with upgrades the real payouts still stay inside the range', withMap.exo[0] >= Lm.exo.min && withMap.exo[1] <= Lm.exo.max, JSON.stringify([withMap.exo, Lm.exo]));
ck('no lead (nobody home) still gives a range', E.tripLoot(E.newState(), 'debris', null).sup[0] === 8);
ck('debris exotic is a 25% chance, ring and skirt are guaranteed', E.tripLoot(E.newState(), 'debris', 'vik').exo.chance === 0.25 && E.tripLoot(E.newState(), 'ring', 'vik').exo.chance === 1 && E.tripLoot(E.newState(), 'ring', 'vik').exo.min === 2);
console.log(fails ? '\nFAILS ' + fails : '\nall v0.3.2 unit tests pass'); process.exit(fails ? 1 : 0);
