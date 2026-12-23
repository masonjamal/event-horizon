// v0.3.9.3c: Console add-ons.
var E = require('../engine.js'), T = require('../tutorial.js');
var fails = 0; function ck(n, c) { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; }
function rich() { var s = E.newState(); s.trips.debris = 2; s.ev.need = 1e12; s.bayBuilt = true; s.bld = { collector: 20, lab: 10, farm: 10 }; Object.assign(s.res, { energy: 1e9, research: 1e9, supplies: 1e9 }); return s; }
var s = E.newState(); ck('locked before the Workshop', !E.handRepair(s, 1).ok && !E.vent(s).ok && !E.ping(s).ok);
s = rich(); s.hull = 0; s.breach = true; var sup = s.res.supplies, each = E.repairCost(s);
E.handRepair(s, 10); ck('repair adds hull and costs supplies', s.hull === 10 && Math.abs(sup - s.res.supplies - 10 * each) < 1e-6 && s.breach);
E.handRepair(s, 25); ck('breach seals at 30', !s.breach && s.hull === 35);
E.handRepair(s, 999); ck('stops at 100', s.hull === 100 && !E.handRepair(s, 1).ok);
s = rich(); s.hull = 10; s.res.supplies = E.repairCost(s) * 2; E.handRepair(s, 50); ck('only repairs what supplies cover', Math.abs(s.hull - 12) < 1e-6 && s.res.supplies < 1e-6);
s = rich(); E.ocStart(s, 'energy'); E.advance(s, 600, () => 0.5); var t = rich(); E.ocStart(t, 'energy'); E.advance(t, 600, () => 0.5);
E.vent(s); E.advance(s, 140, () => 0.5); E.advance(t, 140, () => 0.5); ck('vent cools 3x, then closes', s.oc.heat === 0 && !s.oc.vent && t.oc.heat > 60);
s = rich(); E.ocStart(s, 'energy'); E.advance(s, 60, () => 0.5); E.vent(s); ck('vent stops a running overclock', !s.oc.sys && s.oc.vent && !s.breach);
s = rich(); var en = E.rates(s).energy, rs = E.rates(s).research; E.setSwitch(s, 'night', true);
ck('night lights: energy -4%, research same', Math.abs(E.rates(s).energy / en - 0.96) < 1e-9 && E.rates(s).research === rs);
s.crew.pip.fatigue = 90; E.advance(s, 20, () => 0.5); ck('night lights: rest 1.25x', Math.abs(s.crew.pip.fatigue - 80) < 0.01);
s = rich(); var r0 = E.tripRisk(s, 'skirt', 'pip', {}), l0 = E.tripLoot(s, 'skirt', 'pip', {}); E.setSwitch(s, 'alert', true);
ck('red alert: -4 risk, less loot', Math.abs(r0 - E.tripRisk(s, 'skirt', 'pip', {}) - 0.04) < 1e-9 && E.tripLoot(s, 'skirt', 'pip', {}).sup[1] < l0.sup[1]);
E.launch(s, 'debris', 'pip', {}); E.setSwitch(s, 'alert', false); ck('alert is locked in at launch', s.expeds[0].alert === true);
s = rich(); var sc = s.res.scrap; E.ping(s, () => 0.9); ck('ping finds 1-2 scrap', s.res.scrap - sc >= 1 && s.res.scrap - sc <= 2);
ck('ping has a 15 min cooldown', !E.ping(s).ok); E.advance(s, 900, () => 0.5); s.sig.cur = null; E.ping(s, () => 0.1); ck('ping can find a signal', !!s.sig.cur);
var f = E.dialSpot(s.sig.cur.n), res = s.res.research, off = (f + 30) % 100; ck('dial off station', !E.dialLock(s, off).ok && E.dialStrength(s, f) === 1);
ck('dial locks near the spot, pays, no streak', E.dialLock(s, f + 2).ok && !s.sig.cur && s.res.research > res && !s.op.streak);
ck('all signal spots are on the dial', Array.from({ length: 300 }, (_, i) => E.dialSpot(i)).every(x => x >= 0 && x <= 100));
s = rich(); s.breach = true; ck('intercom: breach first', /breach/i.test(E.advise(s).text)); s.breach = false; s.hull = 40; ck('intercom: low hull', /Hull/.test(E.advise(s).text));
s = rich(); var before = E.serialize(s); E.advise(s); ck('intercom changes nothing', E.serialize(s) === before);
ck('intercom always answers', !!E.advise(E.newState()).text);
s = rich(); E.setSwitch(s, 'night', true); var m = E.deserialize(E.serialize(s)); ck('switches survive a save', m.con.night === true && m.con.used === true);
var o = JSON.parse(E.serialize(rich())); delete o.con; delete o.oc.vent; m = E.migrate(o); ck('older save: all off', !m.con.night && !m.con.alert && m.con.ping === 0 && !m.oc.vent);
o.con = { night: 'yes', ping: 'x' }; m = E.migrate(o); ck('junk repaired', m.con.night === false && m.con.ping === 0);
s = rich(); s.tut.seen = {}; T.TIPS.forEach(x => { if (x.id !== 'console2') s.tut.seen[x.id] = true; }); ck('tutorial tip shows, then goes once used', T.current(s, E).id === 'console2' && (E.setSwitch(s, 'night', true), T.current(s, E) === null));
process.exit(fails ? 1 : 0);
