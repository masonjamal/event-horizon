// v0.3.12.1: destination mastery (longer runs) and orbit time
const E = require('../engine.js');
let fails = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; };
const mk = () => { const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.flags.firstStrand = true; s.trips.debris = 2; s.trips.ring = 2; s.upg.bay2 = true; Object.assign(s.res, { energy: 1e9, supplies: 1e9 }); s.bld = { collector: 40, lab: 30, farm: 30 }; return s; };
const go = (s, d, len, lead, gear) => E.launch(s, d, lead || 'pip', gear || {}, undefined, false, len);
const done = (s, rng) => { const e = s.expeds[0]; e.beats = undefined; E.advance(s, e.end - s.clock + 1, rng || (() => 0.99)); };
let s = mk();
ck('long runs start locked', E.destLevel(s, 'ring') === 0 && !go(s, 'ring', 1).ok);
for (let i = 0; i < 25; i++) { s.crew.pip.fatigue = 0; go(s, 'debris', 0); done(s); }
ck('25 runs unlock the first longer one', E.destLevel(s, 'debris') === 1 && E.destLevel(s, 'ring') === 0, s.mast);
ck('a note says so', s.diary.some(d => /Debris Field mastery 1/.test(d.text)));
s = mk(); s.mast.ring = 300; const base = E.tripCost(s, 'ring', 'pip', {}, 0), long = E.tripCost(s, 'ring', 'pip', {}, 3);
ck('long runs take longer, cost more, carry more calls', E.tripDur(s, 'ring', 3) === 1200 && long.supplies === base.supplies * 8 && go(s, 'ring', 3).ok && s.expeds[0].beats.length === 7);
ck('long run is longer and riskier', s.expeds[0].end - s.expeds[0].start === 1200 && E.tripRisk(s, 'ring', 'pip', {}, 3) > E.tripRisk(s, 'ring', 'pip', {}, 0));
// per minute
const perMin = (orbit, len, dest) => { let sup = 0, res = 0, exo = 0; for (let i = 0; i < 300; i++) { const t = mk(); t.mast = { debris: 300, ring: 300, skirt: 300 }; t.orbit = orbit; t.nextId = i + 1; go(t, dest, len, 'vik'); const e = t.expeds[0], a = Object.assign({}, t.res), dur = e.end - e.start, r = E.output(t, 'research'), su = E.output(t, 'supplies'); e.beats = undefined; E.advance(t, dur + 0.01, () => 0.99);
  res += (t.res.research - a.research - E.rates(t).research * dur) / r / dur; sup += (t.res.supplies - a.supplies - E.rates(t).supplies * dur) / su / dur; exo += (t.res.exotic - a.exotic) / dur; } return { sup: sup / 300, res: res / 300, exo: exo / 300 }; };
const q = perMin(0, 0, 'ring'), l = perMin(0, 3, 'ring');
ck('a 20 min run: supplies +30% per minute, research 0.7 of that', Math.abs(l.sup / q.sup - 1.3) < 0.12 && Math.abs(l.res / q.res - 0.91) < 0.1, [l.sup / q.sup, l.res / q.res]);
const c = perMin(13, 0, 'ring');
ck('close orbit: quicker trips', E.tripDur((() => { const t = mk(); t.orbit = 13; return t; })(), 'ring', 0) === 37);
ck('close orbit does not pay twice (per minute of output)', Math.abs(c.sup / q.sup - 1) < 0.1 && Math.abs(c.res / q.res - 1) < 0.1 && c.exo / q.exo < 1.15, [c.sup / q.sup, c.res / q.res, c.exo / q.exo]);
const dq = perMin(0, 0, 'debris'), dc = perMin(13, 0, 'debris');
ck('close orbit debris Strangelets per minute stay level (1 in 4 short trips gives 1)', Math.abs(dc.exo / (0.25 / 25) - 1) < 0.3, dc.exo);
s = mk(); const r0 = E.tripRisk(s, 'skirt', 'vik', {}), d0 = E.tripRisk(s, 'ring', 'vik', {}); s.orbit = 13;
ck('closer orbit raises Skirt risk only', Math.abs(E.tripRisk(s, 'skirt', 'vik', {}) - r0 - 0.052) < 1e-9 && E.tripRisk(s, 'ring', 'vik', {}) === d0);
// radio up close
const strand = (orbit) => { const t = mk(); t.orbit = orbit; go(t, 'skirt', 0, 'vik'); E.advance(t, t.expeds[0].end - t.clock + 0.01, () => 0); E.advance(t, 100, () => 0.99); const logs = t.strand[0].logs; return { n: logs.length, noise: logs.reduce((a, x) => a + (x.garbled.match(/▒/g) || []).length / x.text.length, 0) / logs.length }; };
const far = strand(0), near = strand(13);
ck('close orbit radio is slower and more garbled', near.n < far.n && near.noise > far.noise, [far, near]);
// repeat stays short, switch keeps the length
s = mk(); s.mast.debris = 300; go(s, 'debris', 2); done(s); E.setAuto(s, true); s.crew.pip.fatigue = 0; E.advance(s, 1, () => 0.99);
ck('repeat sends the short run', s.expeds.length === 1 && s.expeds[0].len === 0 && !s.expeds[0].beats && s.auto.plans[0].len === 2, s.expeds[0]);
s.auto.on = false; s.expeds = []; s.crew.pip.status = 'ready'; s.crew.pip.fatigue = 0; E.launchAll(s);
ck('the launch switch sends the saved length', s.expeds.length === 1 && s.expeds[0].len === 2);
// saves
const old = mk(); old.trips = { debris: 200, ring: 4, skirt: 0 }; const raw = JSON.parse(E.serialize(old)); delete raw.mast;
const m = E.migrate(raw);
ck('an older save is credited up to level 1', m.mast.debris === 25 && m.mast.ring === 4 && m.mast.skirt === 0, m.mast);
ck('mastery survives a round trip', E.deserialize(E.serialize(s)).mast.debris === s.mast.debris);
ck('a long run finishes while the app is closed', (() => { const t = mk(); t.mast.ring = 300; t.wall = 1000; go(t, 'ring', 3); E.catchUp(t, 1000 + 3600e3, () => 0.99); return t.expeds.length === 0 && t.mast.ring === 308; })());
ck('version', E.GAME_VERSION === '0.3.14.1');
console.log('FAILS', fails); process.exit(fails ? 1 : 0);
