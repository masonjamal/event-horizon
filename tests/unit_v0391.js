// v0.3.9.1 Open Channel: Faculty repeat levels and signals on demand.
const E = require('../engine.js');
let fails = 0; const ck = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; };
const rng = () => 0.5;
const rich = () => { const s = E.newState(); s.bayBuilt = true; s.flags.xpIntro = true; s.ev.need = 1e12; s.trips.debris = 2; s.trips.ring = 2; s.bld = { collector: 20, lab: 10, farm: 10 }; Object.assign(s.res, { energy: 1e12, research: 1e12, supplies: 1e12, exotic: 1e6 }); return s; };
const run = (s, id) => { const r = E.startExperiment(s, id); if (r.ok) E.advance(s, E.xpDuration(s, id) + 2, rng); return r.ok; };

let s = rich(); ck('first run unchanged: listed price, no level', E.xpCost(s, 'spin') === E.XP.spin.cost && run(s, 'spin') && s.xp.done.spin && E.xpLv(s, 'spin') === 0 && E.xpBonus(s, 'spin') === 0);
const queued = s.queue.length, e0 = E.rates(s).energy, d1 = E.xpBaseDur(s, 'spin'), c1 = E.xpCost(s, 'spin').research;
ck('repeat is offered, costs more and takes longer', E.xpVisible(s, 'spin') && d1 > E.XP.spin.dur && c1 > E.XP.spin.cost.research);
ck('repeat finishes as level 2, quietly (no popup)', run(s, 'spin') && E.xpLv(s, 'spin') === 1 && s.queue.length === queued && /level 2/.test(s.diary[s.diary.length - 1].text));
ck('repeat adds a small energy bonus', E.rates(s).energy > e0 * 1.05 && E.rates(s).energy < e0 * 1.06);
ck('next level costs and takes more again', E.xpCost(s, 'spin').research > c1 && E.xpBaseDur(s, 'spin') > d1);
for (const id of E.XP_IDS.filter(i => !E.XP[i].once)) { let last = 0, step = 1e9, soft = true; for (let n = 1; n <= 200; n++) { const b = E.xpBonusAt(id, n), d = b - last; if (!(d > 0 && d < step && b < E.XPL[id].cap)) soft = false; step = d; last = b; } ck(id + ' bonus is softcapped', soft); }
s.xp.done.spin = true; s.xp.lv.spin = 500; ck('high level: finite price, at most a day', isFinite(E.xpCost(s, 'spin').research) && E.xpBaseDur(s, 'spin') === 86400);
s = rich(); run(s, 'hawk'); const dr = E.rates(s).drain; s.xp.lv.hawk = 4; ck('Hawking repeats cut hull stress', E.rates(s).drain < dr || dr === 0);
s = rich(); s.xp.done.pulse = true; const a = E.tripLoot(s, 'skirt', 'rook', {}); s.xp.lv.pulse = 8; const b = E.tripLoot(s, 'skirt', 'rook', {});
ck('pulse repeats raise Skirt research, shown on the card', b.res[0] > a.res[0] && b.mods.some(m => /Skirt research/.test(m)));
s = rich(); run(s, 'spin'); E.startExperiment(s, 'spin'); const end = s.xp.active[0].end, m = E.deserialize(E.serialize(s));
ck('a running repeat survives a save with its full length', m.xp.active.length === 1 && m.xp.active[0].end === end);
const old = JSON.parse(E.serialize(rich())); delete old.xp.lv; delete old.sig; old.xp.done = { spin: true }; const u = E.migrate(old);
ck('v0.3.9 save: finished experiments start at level 1, radio empty', E.xpLv(u, 'spin') === 0 && u.xp.done.spin && u.sig.cur === null && u.sig.n === 0);
const junk = JSON.parse(E.serialize(rich())); junk.xp.lv = { spin: 'x', hawk: -4, nope: 3 }; junk.sig = { cur: { src: 'moon' }, next: 'soon', listen: 1e18, n: -2 }; const j = E.migrate(junk);
ck('junk repaired', Object.keys(j.xp.lv).length === 0 && j.sig.cur === null && j.sig.next === 0 && j.sig.listen <= j.clock + E.SIG.cool && j.sig.n === 0);

s = E.newState(); ck('no radio before the Launch Bay', !E.sigListen(s).ok); E.advance(s, 3000, rng); ck('no signals before the bay', !s.sig.cur);
s = rich(); E.advance(s, E.SIG.every[1] + 5, rng); ck('a signal turns up on its own', !!s.sig.cur);
const first = s.sig.cur.n; E.advance(s, 20000, rng); ck('only one waits, they never stack', s.sig.cur.n === first && s.sig.n === 1);
const tune = (s) => E.decodePlay(s, 0, s.sig.cur.n, E.decodeSeq(s, 0, s.sig.cur.n));
let r0 = s.res.research; const pay = E.sigPay(s); ck('tuning in pays and builds the streak', tune(s).ok && s.res.research === r0 + pay && s.op.streak === 1 && !s.sig.cur);
const ring = E.tripLoot(s, 'ring', 'rook', {}); ck('pays less than a trip', pay < ring.res[0]);
ck('listen in pulls one early', E.sigListen(s).ok && !!s.sig.cur);
tune(s); ck('then a cooldown', !E.sigListen(s).ok); E.advance(s, E.SIG.cool + 1, rng); ck('ready again after the cooldown', E.sigListen(s).ok);
r0 = s.res.research; const n = s.sig.cur.n; ck('wrong tap: static, streak reset, signal kept', !E.decodePlay(s, 0, n, [9]).ok && s.op.streak === 0 && !!s.sig.cur && s.res.research === r0);
ck('retry still pays but no streak', tune(s).ok && s.res.research > r0 && s.op.streak === 0);
ck('cannot be paid twice', !E.decodePlay(s, 0, n, E.decodeSeq(s, 0, n)).ok);
s = rich(); E.sigListen(s); ck('waiting signal survives a save', E.deserialize(E.serialize(s)).sig.cur.n === s.sig.cur.n);
console.log(fails ? 'FAILS ' + fails : 'FAILS: none'); process.exit(fails ? 1 : 0);
