/* v0.4.1.2 Salvage */
const E = require('../engine.js'); const fs = require('fs');
let bad = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); if (!c) bad++; };
const rng = () => 0.99, lose = () => 0;
function st() { const s = E.newState(); s.bayBuilt = true; s.flags.signal = s.flags.firstStrand = true; s.ev.need = 1e9; Object.assign(s.res, { energy: 1e6, supplies: 1e6, research: 1e6 }); return s; }
let s = E.newState();
ck('a new run starts with one Plasma Collector', s.bld.collector === 1 && E.newState().v === 8);
s = st();
ck('ring and skirt closed, no kits', !E.destUnlocked(s, 'ring') && !E.destUnlocked(s, 'skirt') && E.needsBuild(s, 'probes') && !E.needsBuild(s, 'rations') && !E.needsBuild(s, 'tether'));
ck('unbuilt kits are dropped at launch', E.launch(s, 'debris', 'pip', { probes: true, rations: true }).ok && !s.expeds[0].probes && s.expeds[0].rations);
E.advance(s, 30, rng);
ck('a hand trip brings 2 Plating', s.sal.parts.plating === 2, s.sal.parts);
s.sal.stock.debris = 0.5; E.launch(s, 'debris', 'vik', {}); E.advance(s, 30, rng);
ck('an empty site gives nothing', s.sal.parts.plating === 2);
E.advance(s, 3 * 3600, rng, { offline: true });
ck('stock refills offline and caps at 8', s.sal.stock.debris === 8, s.sal.stock);
E.launch(s, 'debris', 'flux', {}); s.expeds[0].auto = true; E.advance(s, 30, rng);
ck('a repeat trip takes 1', s.sal.parts.plating === 3);
ck('cannot build without parts', !E.buildGear(s, 'pring').ok);
s.sal.parts.plating = 6; ck('passage opens the Photon Ring', E.buildGear(s, 'pring').ok && E.destUnlocked(s, 'ring') && s.sal.parts.plating === 0);
s.sal.parts.cores = 99; ck('Frames build in order', !E.buildGear(s, 'frame2').ok);
s.sal.parts.plating = 20; E.buildGear(s, 'black'); E.buildGear(s, 'probes');
ck('first slot gear fits itself', s.sal.gear.join() === 'black' && E.slotCount(s) === 1);
s.sal.parts.optics = 4; E.buildGear(s, 'cargo'); ck('one slot swaps', E.toggleSlot(s, 'cargo').ok && s.sal.gear.join() === 'cargo');
s.obs.rings = 5; ck('three slots at ring 5', E.slotCount(s) === 3);
const d0 = E.tripDur(s, 'debris', 0); s.sal.gear = []; ck('Cargo Sled lengthens trips', d0 > E.tripDur(s, 'debris', 0));
// black box on a failed trip keeps more
let a = st(); a.sal.built.black = true; a.sal.gear = ['black']; a.trips.debris = 1; E.launch(a, 'debris', 'pip', {}); a.sal.gear = []; E.advance(a, 30, lose);
ck('a trip out keeps its gear (Black Box: 1 part from a failed trip)', a.sal.parts.plating === 1, a.sal.parts);
// hull
let h = st(); h.bld.farm = 20; h.res.supplies = 1e6;
ck('5 Rs holds with no Frame', E.overLv(h, 8) === 0 && E.overLv(h, 9) === 1 && E.overLv(h, 11) === 2 && E.overLv(h, 13) === 3);
[[10, 30], [12, 10], [13, 4]].forEach(([o, min]) => { h.orbit = o; const r = E.rates(h); ck(min + ' minute hull at ' + E.ORBITS[o] + ' Rs', Math.abs(100 / r.drain / 60 - min) < 0.01 && r.repair === 0, r); });
h.sal.built.frame1 = true; ck('Frame I holds 3.2', E.overLv(h, 10) === 0);
h.sal.built = {}; h.orbit = 13; h.hull = 100; E.advance(h, 3600, rng, { offline: true });
ck('away: backs out at 25% instead of breaching', !h.breach && h.orbit === 8 && h.hull >= 25, [h.breach, h.orbit, h.hull]);
h.orbit = 13; h.hull = 20; E.touch(h); E.advance(h, 1, rng);
ck('watching: no back-out', h.orbit === 13);
E.advance(h, 1, rng, { offline: true }); ck('away under 25%: backs out at once', h.orbit === 8);
// fall
let f = st(); f.obs.rings = 5; f.sal.built = { pring: true, frame1: true }; f.sal.bp = { pring: true, frame1: true }; f.sal.parts.plating = 9; f.trips.debris = 4; f.trips.ring = 3; f.sal.keep = 12;
const n = E.fallIn(f).state;
ck('a fall closes the places and drops parts', !E.destUnlocked(n, 'ring') && !E.destUnlocked(n, 'skirt') && n.sal.parts.plating === 0 && !n.sal.built.frame1 && n.sal.keep === 0);
ck('blueprints stay: half price', n.sal.bp.pring && E.buildCost(n, 'pring').plating === 3);
ck('new run has a Collector', n.bld.collector >= 1);
// old saves
for (const file of fs.readdirSync(__dirname + '/fixtures')) {
  const o = JSON.parse(fs.readFileSync(__dirname + '/fixtures/' + file)), raw = o.save || o, m = E.migrate(raw);
  const was = (d) => d === 'debris' ? !!raw.bayBuilt : !!raw.bayBuilt && raw.trips[d === 'ring' ? 'debris' : 'ring'] >= 1;
  ck(file + ': open places, depth and kits kept', E.DEST_IDS.every(d => E.destUnlocked(m, d) === was(d)) && E.overLv(m) === 0 && m.orbit === (raw.orbit || 0) && (!raw.bayBuilt || !E.needsBuild(m, 'probes')), [m.orbit, m.sal]);
}
const cur = JSON.parse(E.serialize(st())); delete cur.sal; cur.v = 7; cur.orbit = 13; cur.bld.collector = 0; cur.trips = { debris: 9, ring: 9, skirt: 2 };
const m = E.migrate(cur);
ck('a deep current run keeps its depth', E.overLv(m) === 0 && E.destUnlocked(m, 'skirt') && m.bld.collector === 1);
ck('and keeps it through a reload', E.overLv(E.deserialize(E.serialize(m))) === 0 && E.deserialize(E.serialize(m)).sal.built.pskirt);
const junk = JSON.parse(E.serialize(st())); junk.sal = { parts: { plating: -4, optics: 'x' }, stock: { debris: 999 }, gear: ['nope', 'black'], built: 3 };
const j = E.migrate(junk);
ck('junk salvage data is cleaned', j.sal.parts.plating === 0 && j.sal.parts.optics === 0 && j.sal.stock.debris === 8 && j.sal.gear.length === 0);
ck('intercom stops at 5 of a module', (() => { const q = E.newState(); q.bld = { collector: 5, lab: 5, farm: 5 }; q.res.energy = 1e9; q.res.supplies = 100; return !/Build a/.test(E.advise(q).text); })());
ck('experiment unlocks say what they do', E.unlockText('greenhouse') === 'Unlocks Tidal Greenhouses: Hydroponics x2 supplies', E.unlockText('greenhouse'));
console.log(bad ? bad + ' FAILED' : 'ALL PASS'); process.exit(bad ? 1 : 0);
