// v0.3.13.1 The Bridge part 2: power knobs, station posts, alerts. node tests/unit_v03131.js
const E = require('../engine.js');
let fails = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x === undefined ? '' : JSON.stringify(x)))); if (!c) fails++; };
const rng = () => 0.5;
function open() { const s = E.newState(); s.bld = { collector: 20, lab: 10, farm: 8 }; s.trips.debris = 1; s.res.supplies = 500; return s; }
const near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

let s = E.newState();
ck('locked before the Console', !E.movePower(s, 'research', 1).ok && !E.postLead(s, 'energy', 'pip').ok);
s = open(); const base = E.rates(s), out = E.output(s, 'research');
ck('a new station is even and changes nothing', E.STATION_IDS.every(k => s.pw[k] === 2 && E.stationMult(s, k) === 1));
E.movePower(s, 'research', 1); E.movePower(s, 'research', 1);
ck('two cells to Labs: +20%, taken from the others', near(E.rates(s).research, base.research * 1.2) && s.pw.energy + s.pw.supplies === 2 && s.pw.energy === 1 && s.pw.supplies === 1, s.pw);
ck('full station refuses', !E.movePower(s, 'research', 1).ok && s.pw.research === 4);
ck('prices and trip pay ignore the knobs', near(E.output(s, 'research'), out));
for (let i = 0; i < 40; i++) E.movePower(s, E.STATION_IDS[i % 3], i % 2 ? 1 : -1);
ck('always 6 cells, each 0 to 4', s.pw.energy + s.pw.research + s.pw.supplies === 6 && E.STATION_IDS.every(k => s.pw[k] >= 0 && s.pw[k] <= 4), s.pw);
E.evenPower(s); ck('even split', E.STATION_IDS.every(k => s.pw[k] === 2));

E.postLead(s, 'research', 'flux');
ck('posted lead adds 5%', near(E.rates(s).research, base.research * 1.05) && near(E.output(s, 'research'), out));
E.postLead(s, 'energy', 'flux'); ck('one lead, one post', s.post.energy === 'flux' && s.post.research === null);
s.crew.flux.status = 'out'; ck('away = empty, post kept', !E.posted(s, 'energy') && s.post.energy === 'flux' && near(E.rates(s).energy, base.energy));
ck('cannot post someone who is out', !E.postLead(s, 'supplies', 'flux').ok || s.post.supplies !== 'flux');
s.crew.flux.status = 'ready'; ck('back home = on post again', E.posted(s, 'energy'));
E.postLead(s, 'energy', 'flux'); ck('tap again takes them off', s.post.energy === null);

// alerts
s = open(); E.touch(s); let first = 0;
for (let t = 0; t < 900 && !first; t++) { E.touch(s); E.advance(s, 1, rng); if (s.al.cur) first = t; }
ck('first alert after 6 to 10 min of play', first >= 359 && first <= 600, first);
const sys = s.al.cur.sys, had = s.res[sys], pay = E.alertPay(s);
ck('answer pays about a minute of that station', E.answerAlert(s).ok && s.al.cur === null && s.res[sys] >= had + pay - 1e-6 && pay >= Math.min(10, E.output(s, sys) * 60));
ck('cannot answer twice', !E.answerAlert(s).ok);
s = open(); let n = 0, maxLive = 0, prev = null;
for (let t = 0; t < 86400 * 3; t += 1) { E.advance(s, 1, rng); if (s.al.cur && s.al.cur !== prev) { n++; prev = s.al.cur; } }
ck('left open and idle for 3 days: at most 2 a day', n >= 2 && n <= 6, n);
s = open(); for (let t = 0; t < 700; t++) { E.touch(s); E.advance(s, 1, rng); if (s.al.cur) break; }
const before = JSON.stringify(s.res), hull = s.hull; s.al.hot = 0; E.advance(s, 181, rng);
ck('ignored alert times out, nothing lost, nothing stacked', s.al.cur === null && s.hull >= hull - 5 && s.res.research >= JSON.parse(before).research);
s = open(); E.touch(s); for (let i = 0; i < 40; i++) { E.advance(s, 3600, rng, { offline: true }); }
ck('no alerts while away', s.al.cur === null && s.al.n === 0);

// set and forget while away
s = open(); E.movePower(s, 'research', 1); E.postLead(s, 'research', 'pip'); const a = open();
E.advance(s, 3600, rng, { offline: true }); E.advance(a, 3600, rng, { offline: true });
ck('power and posts count while away', s.total.research > a.total.research * 1.14 && s.total.research < a.total.research * 1.17, s.total.research / a.total.research);

// saves
const old = open(); delete old.pw; delete old.post; delete old.al;
const m = E.deserialize(E.serialize(old));
ck('older save: even power, no posts, no alert', m.pw.research === 2 && m.post.energy === null && m.al.cur === null);
const j = open(); j.pw = { energy: 4, research: 4, supplies: 4 }; j.post = { energy: 'pip', research: 'pip', supplies: 'zz' }; j.al = { cur: { sys: 'x', exp: 1e18 } };
const r = E.deserialize(E.serialize(j));
ck('junk repaired', r.pw.energy === 2 && r.post.energy === 'pip' && r.post.research === null && r.post.supplies === null && r.al.cur === null, [r.pw, r.post, r.al]);
process.exit(fails ? 1 : 0);
