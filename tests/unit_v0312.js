// v0.3.12 "Away Team": trip cards
const E = require('../engine.js'), W = E.words;
let fails = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; };
const mk = () => { const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.flags.firstStrand = true; s.trips.debris = 2; s.trips.ring = 2; s.upg.bay2 = true; Object.assign(s.res, { energy: 1e6, supplies: 1e6 }); s.bld.farm = 20; return s; };
const go = (s, d, lead) => { E.launch(s, d, lead || 'pip', {}); return s.expeds[s.expeds.length - 1]; };
let s = mk(), e = go(s, 'skirt');
ck('cards per destination', e.beats.length === 4 && go(mk(), 'debris').beats.length === 2 && go(mk(), 'ring').beats.length === 3);
ck('all inside the trip', e.beats.every(b => b.at > e.start && b.at < e.end));
ck('nothing open at launch', E.beatOpen(s, e) === -1 && !E.beatPick(s, e.id, 0, 'push').ok);
const types = new Set(); for (let i = 0; i < 40; i++) { const t = mk(); t.nextId = i + 1; go(t, 'ring').beats.forEach(b => types.add(b.type)); }
ck('all four types turn up', types.size === 4, [...types]);
ck('debris has no radio card', (() => { for (let i = 0; i < 60; i++) { const t = mk(); t.nextId = i + 1; if (go(t, 'debris').beats.some(b => b.type === 'radio')) return false; } return true; })());
ck('one lightest lane', Array.from({ length: 500 }, (_, i) => E.beatLanes(i * 7919 >>> 0)).every(p => { const v = p.lanes.map(l => l[0] + l[1] + l[2]); return v.filter(x => x === v[p.best]).length === 1 && v[p.best] === Math.min(...v); }));
const texts = []; let t = mk(); for (let i = 0; i < 20; i++) { t.nextId = i + 1; t.expeds = []; t.crew.pip.status = 'ready'; go(t, 'ring').beats.forEach(b => texts.push(b.text)); }
ck('text rarely repeats', new Set(texts).size >= texts.length - 2, [texts.length, new Set(texts).size]);
// repeat trips and the scripted first Skirt get none
s = mk(); E.launch(s, 'debris', 'pip', {}, 0, true); ck('repeat trip: no cards', !s.expeds[0].beats);
s = mk(); s.flags.firstStrand = false; ck('first Skirt: no cards', !go(s, 'skirt').beats);
// answering
const play = (type, pick, prep) => { for (let i = 1; i < 400; i++) { const s = mk(); s.nextId = i; const e = go(s, 'ring'); const k = e.beats.findIndex(b => b.type === type && (!prep || prep(b))); if (k < 0) continue; s.clock = e.beats[k].at; const h = s.hull, sup = s.res.supplies; const r = E.beatPick(s, e.id, k, pick(e.beats[k], e, k)); return { s, e, b: e.beats[k], k, r, lost: h - s.hull, spent: sup - s.res.supplies }; } };
let p = play('push', () => 'push', b => b.good); ck('push on good signs pays', p.r.ok && p.b.d === 0.05 && !p.lost);
p = play('push', () => 'push', b => !b.good); ck('push on bad signs costs hull, not haul', p.b.d === 0 && p.lost === 4);
p = play('push', () => 'back', b => !b.good); ck('turning back from bad signs pays', p.b.d === 0.05);
ck('no second answer', !E.beatPick(p.s, p.e.id, p.k, 'back').ok);
p = play('spend', () => 'spend'); ck('spend: costs supplies, sure bonus', p.b.d === 0.05 && p.spent > 0);
const won = [0, 0]; for (let i = 1; i < 300; i++) { const s = mk(); s.nextId = i; const e = go(s, 'ring'); e.beats.forEach((b, k) => { if (b.type === 'spend') { s.clock = b.at; E.beatPick(s, e.id, k, 'risk'); won[b.d > 0 ? 0 : 1]++; } }); }
ck('risk wins about 60%', Math.abs(won[0] / (won[0] + won[1]) - 0.6) < 0.08, won);
p = play('path', b => b.best); ck('right lane pays', p.b.d === 0.05 && !p.lost);
p = play('path', b => (b.best + 1) % 3); ck('wrong lane costs hull', p.lost === 4);
p = play('radio', () => [9, 9, 9]); ck('wrong tune: no penalty, try again', !p.r.ok && !p.b.done && !p.lost);
ck('right tune pays', E.beatPick(p.s, p.e.id, p.k, E.beatSeq(p.e, p.k)).ok && p.b.d === 0.05);
// hull floor
p = play('path', b => { return (b.best + 1) % 3; }); p.b.done = false; p.s.hull = 27; E.beatPick(p.s, p.e.id, p.k, (p.b.best + 1) % 3); ck('hull never below 25', p.s.hull === 25, p.s.hull);
p.b.done = false; p.s.hull = 10; E.beatPick(p.s, p.e.id, p.k, (p.b.best + 1) % 3); ck('already under 25: left alone', p.s.hull === 10);
// pay: same dice, with and without the bonus
const run = (d) => { const s = mk(); s.bld.lab = 60; const e = go(s, 'ring'); if (d) e.beats.forEach(b => { b.done = true; b.d = d; }); E.advance(s, 61, () => 0.99); return s.res.research; };
ck('bonus scales the haul', run(0.05) > run(0) && run(-0.05) < run(0), [run(-0.05), run(0), run(0.05)]);
ck('ignored cards are base pay', (() => { const a = mk(), b = mk(); go(a, 'ring'); delete go(b, 'ring').beats; E.advance(a, 61, () => 0.99); E.advance(b, 61, () => 0.99); return JSON.stringify(a.res) === JSON.stringify(b.res); })());
s = mk(); go(s, 'ring'); ck('save round trip keeps cards', E.deserialize(E.serialize(s)).expeds[0].beats.length === 3);
s.expeds[0].beats = [{ junk: 1 }]; const r = E.deserialize(E.serialize(s)); ck('junk cards dropped, trip kept', r.expeds.length === 1 && !r.expeds[0].beats);
console.log('FAILS', fails); process.exit(fails ? 1 : 0);
