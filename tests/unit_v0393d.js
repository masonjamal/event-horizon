// v0.3.9.3d: kit toggles + raw run
const E = require('../engine.js');
let bad = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); if (!c) bad++; };
function st() { const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.flags.firstStrand = true; s.trips.debris = 2; s.trips.ring = 2; Object.assign(s.res, { energy: 1e5, research: 1e4, supplies: 1e4 }); return s; }
let s = st();
const base = E.tripRisk(s, 'debris', 'pip', {}), raw = E.tripRisk(s, 'debris', 'pip', { raw: true });
ck('plain trip with no kits is not raw', !E.isRaw({}), '');
ck('raw adds 15%', Math.abs(raw - base - 0.15) < 1e-9, [base, raw]);
s.crew.pip.trips = 100; s.crew.pip.bond = 'vik';
ck('still +15% above the floor for a veteran', Math.abs(E.tripRisk(s, 'debris', 'pip', { raw: true }) - 0.17) < 1e-9, E.tripRisk(s, 'debris', 'pip', { raw: true }));
ck('a kit cancels raw', !E.isRaw({ raw: true, probes: true }) && E.isRaw({ raw: true, tether: true }), '');
s = st(); E.launch(s, 'debris', 'pip', { raw: true });
ck('trip and plan remember raw', s.expeds[0].raw && s.auto.plans[0].gear.raw && s.flags.firstRaw, JSON.stringify(s.auto.plans));
let t = E.deserialize(JSON.stringify(s));
ck('raw survives save and load', t.expeds[0].raw && t.auto.plans[0].gear.raw, JSON.stringify(t.auto.plans));
function strand(gear) { const s = st(); E.launch(s, 'debris', 'pip', gear); for (let i = 0; i < 70; i++) E.advance(s, 1, () => 0); return s; }
s = strand({ raw: true }); ck('raw stranding is marked', s.strand[0] && s.strand[0].raw && s.strand[0].logs.length >= 2, JSON.stringify(s.strand));
const id = s.strand[0].id, listen = E.sigPay(s); let r0 = s.res.research, c = E.decodeCost(s);
E.decodePlay(s, id, 0, E.decodeSeq(s, id, 0)); const got = s.res.research - r0;
ck('tuned raw log pays more than listen-in', got >= 2 * listen - 1 && got > listen, [got, listen]);
r0 = s.res.research; E.decodePlay(s, id, 1, E.decodeSeq(s, id, 1)); ck('only once per stranding', s.res.research - r0 < 1, s.res.research - r0);
s = strand({ raw: true }); r0 = s.res.research; c = E.decodeCost(s); E.decode(s, s.strand[0].id, 0);
ck('auto decode also pays, net positive', s.res.research - r0 > 0, [s.res.research - r0, c]);
s = strand({}); r0 = s.res.research; E.decodePlay(s, s.strand[0].id, 0, E.decodeSeq(s, s.strand[0].id, 0));
ck('normal stranding log unchanged', !s.strand[0].raw && s.res.research - r0 < 1, s.res.research - r0);
for (let i = 0; i < 1300; i++) E.advance(s, 1, () => 0.99); ck('nobody dies', s.crew.pip.status === 'ready', s.crew.pip.status);
process.exit(bad ? 1 : 0);
