// v0.3.7: retroactive milestone multipliers (computed from owned counts, no save change)
const EH = require('../engine.js'); let bad = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); if (!c) bad++; };
// thresholds
const M = EH.milestoneMult, N = EH.milestoneNext;
ck('x1 below 25', M(0) === 1 && M(24) === 1 && N(0) === 25 && N(24) === 25);
ck('x2 at 25, x4 at 50, x8 at 100', M(25) === 2 && M(49) === 2 && M(50) === 4 && M(99) === 4 && M(100) === 8);
ck('next thresholds 50, 100, 200', N(25) === 50 && N(50) === 100 && N(100) === 200);
ck('then every 100: 200 x16, 300 x32, 400 x64', M(199) === 8 && M(200) === 16 && N(200) === 300 && M(300) === 32 && M(400) === 64);
ck('huge counts stay finite', isFinite(M(5000)) && isFinite(N(5000)));
// retroactive: Mason's counts from the Station screenshot (76 / 70 / 67) with a plain state
const s = EH.newState(); s.bld.collector = 76; s.bld.lab = 70; s.bld.farm = 67;
const t = EH.newState(); t.bld.collector = 76; t.bld.lab = 70; t.bld.farm = 67;
const r = EH.rates(s), B = EH.BUILDINGS;
ck('collectors x4 (76 owned)', Math.abs(r.energy / (76 * B.collector.rate * r.yield) - 4) < 1e-9, r);
ck('labs x4 (70 owned)', Math.abs(r.research / (70 * B.lab.rate * r.yield) - 4) < 1e-9, r);
ck('hydroponics x4 (67 owned)', Math.abs(r.supplies / (67 * B.farm.rate * r.yield) - 4) < 1e-9, r);
// buying across a threshold doubles the whole type, other types untouched
const u = EH.newState(); u.bld.lab = 24; u.bld.collector = 10; const a = EH.rates(u); u.bld.lab = 25; const b = EH.rates(u);
ck('24 -> 25 labs: research x2 x25/24, energy unchanged', Math.abs(b.research / a.research - 2 * 25 / 24) < 1e-9 && b.energy === a.energy);
ck('per-module rate for the card includes the milestone', Math.abs(EH.moduleRate(u, 'lab') - b.research / 25) < 1e-12);
ck('per-module rate works with none owned', EH.moduleRate(EH.newState(), 'lab') > 0);
// no save change
const sv = JSON.parse(JSON.stringify(EH.newState()));
ck('save milestones add no save field (v5, no milestone field)', sv.v === 5 && !('ms' in sv) && !('milestones' in sv), Object.keys(sv));
ck('GAME_VERSION current', EH.GAME_VERSION === '0.3.9.3d');
process.exit(bad ? 1 : 0);
