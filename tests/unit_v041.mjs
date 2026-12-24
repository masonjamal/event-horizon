// v0.4.1 signals: twists, challenges, rerolls, the late pick for an already-fallen save, and sync keeping the later run. Run: node tests/unit_v041.mjs
import worker from '../cloud/worker.js';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../engine.js');
let fails = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; };
const copy = s => E.deserialize(E.serialize(s));
const rich = s => { Object.assign(s.res, { energy: 1e12, research: 1e12, supplies: 1e9, exotic: 1e6, scrap: 250, lens: 100 }); return s; };
function late() {
  const s = rich(E.newState()); s.flags.deep = s.flags.signal = true; s.bayBuilt = true; s.clock = 5000; s.trips = { debris: 9, ring: 5, skirt: 2 }; s.mast.ring = 40;
  s.bld = { collector: 60, lab: 20, farm: 30 }; s.orbit = 2; s.obs = { rings: 5, lv: [8, 3, 0, 0, 0] }; s.ws.lv = { scoop: 14, lens: 10, core: 8 };
  return s;
}
const fell = () => rich(E.fallIn(late()).state);
const withTwist = (id, base) => { const s = base || fell(); for (let r = 0; r < 4; r++) { s.meta.rerolls = r; if (E.signalOffer(s).twists.includes(id)) { E.pickSignal(s, id); return s; } } throw new Error('never offered ' + id); };

// offers
let n = fell();
let o = E.signalOffer(n);
ck('a fall leaves a signal waiting: 3 twists + 1 challenge', E.signalPending(n) && o.twists.length === 3 && new Set(o.twists).size === 3 && o.challenge.level === 1 && !o.late);
ck('reload shows the same cards', E.signalOffer(copy(n)).twists.join() === o.twists.join());
E.rerollSignal(n); const o1 = E.signalOffer(n);
ck('first reroll is free and shows the other three', n.meta.bank === fell().meta.bank && o1.twists.every(t => !o.twists.includes(t)) && o1.cost === 1);
E.rerollSignal(n); const b2 = n.meta.bank; E.rerollSignal(n);
ck('then 1, 2 Echoes', fell().meta.bank - b2 === 1 && b2 - n.meta.bank === 2, [b2, n.meta.bank]);
n.meta.bank = 0; ck('no Echoes, no reroll', !E.rerollSignal(n).ok);
ck('cannot pick a card that is not shown', !E.pickSignal(n, 'bogus').ok);

// every twist does what it says
const plain = fell(); E.pickSignal(plain, null);
ck('plain run: nothing pending, no twist', !E.signalPending(plain) && !plain.meta.signal);
const R = s => { const q = copy(s); q.bld = { collector: 10, lab: 10, farm: 10 }; q.orbit = 0; return E.rates(q); };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const P = R(plain);
ck('hot reactor: +50% energy, -15% research', near(R(withTwist('reactor')).energy / P.energy, 1.5) && near(R(withTwist('reactor')).research / P.research, 0.85));
ck('quiet archive: +35% research, -25% supplies', near(R(withTwist('archive')).research / P.research, 1.35) && near(R(withTwist('archive')).supplies / P.supplies, 0.75));
const cl = withTwist('close'); ck('close orbit: starts 3 steps in', cl.orbit === 3 && plain.orbit === 0);
const hd = withTwist('head'); ck('head start: lines at 5, not counted as Echoes', hd.ws.lv.scoop === 5 && hd.ws.lv.core === 5 && E.echoGain(hd).workshop === 0 && E.echoGain(hd).total === 0 + E.echoGain(plain).total);
const same = copy(hd); same.meta.signal = null;
ck('head start: levels cost 15% more', near(Number(E.wsCost(hd, 'scoop').supplies) / Number(E.wsCost(same, 'scoop').supplies), 1.15) || Math.abs(Number(E.wsCost(hd, 'scoop').supplies) / Number(E.wsCost(same, 'scoop').supplies) - 1.15) < 0.02);
const risk = (s, d) => E.tripRisk(s, d, 'vik', {}, 0);
ck('strange tide: +10% risk', near(risk(withTwist('tide'), 'ring') - risk(plain, 'ring'), 0.1), [risk(withTwist('tide'), 'ring'), risk(plain, 'ring')]);
const trip = (s, d = 'debris', lead = 'vik', gear = {}) => { s.bayBuilt = true; s.trips = { debris: 9, ring: 5, skirt: 2 }; const r = E.launch(s, d, lead, gear); return { r, e: s.expeds[s.expeds.length - 1] }; };
const home = s => { E.advance(s, s.expeds[0].end - s.clock + 1, () => 0.99); return s; };
const haul = s => { s.res.research = 0; s.total.research = 0; trip(s); return home(s); };
const hp = haul(copy(plain)), hl = haul(withTwist('lockers'));
const lt = s => JSON.stringify(E.tripLoot(s, 'debris', 'vik', {}, 0));
ck('heavy lockers: bigger haul, lead 50% more tired', lt(withTwist('lockers')) !== lt(plain) && !hl.expeds.length && hl.crew.vik.fatigue > hp.crew.vik.fatigue, [hp.res.research, hl.res.research, hp.crew.vik.fatigue, hl.crew.vik.fatigue]);

// challenges
const chal = (id, level) => { const s = fell(); E.pickSignal(s, null); s.meta.chal = { id, level }; return s; };
let k = chal('nokits', 1); k.res.supplies = 1e9;
let t = trip(k, 'debris', 'vik', { rations: true });
ck('no kits: kits stripped', t.r.ok && !t.e.rations, [t.r.msg, t.e]);
k = chal('nokits', 2); trip(k); ck('no kits II: no repeat', !E.setAuto(k, true).ok && !E.launchAll(k).ok);
ck('no kits III: +10% risk', near(risk(chal('nokits', 3), 'ring') - risk(chal('nokits', 2), 'ring'), 0.1));
let l = chal('onelead', 1); trip(l, 'debris', 'vik'); home(l);
ck('one lead: only the first lead', !E.launch(l, 'debris', 'pip', {}).ok && E.launch(l, 'debris', 'vik', {}).ok);
ck('dropping it frees the others and drops the bonus', E.dropChallenge(l).ok && !E.leadBlock(l, 'pip') && E.echoGain(l).chal === 0);
ck('heavy tides: more hull drain', (() => { const a = chal('tides', 1), b = chal('tides', 2); a.orbit = b.orbit = 6; const p2 = copy(plain); p2.orbit = 6; return E.rates(a).drain > E.rates(p2).drain && E.rates(b).drain > E.rates(a).drain; })(), 0);

// bonus and ladder
let w = chal('tides', 1); w.obs = { rings: 5, lv: [0, 0, 0, 0, 0] }; const g = E.echoGain(w);
ck('challenge pays +50%', g.chal === Math.round((g.total - g.chal) * 0.5) && g.chal > 0, g);
let w2 = E.fallIn(w).state;
ck('cleared: ladder records it, new run is clean', w2.meta.ladder.tides === 1 && !w2.meta.chal && !w2.meta.signal && w2.meta.rerolls === 0 && E.signalPending(w2));
let seen = null; for (let r = 0; r < 3; r++) { w2.meta.rerolls = r; const c = E.signalOffer(w2).challenge; if (c.id === 'tides') seen = c; }
ck('next tides offer is level II', seen && seen.level === 2, seen);
w2.meta.ladder = { tides: 3 }; for (let r = 0; r < 3; r++) { w2.meta.rerolls = r; const c = E.signalOffer(w2).challenge; if (c.id === 'tides') ck('ladder stops at III', c.level === 3); }

// an already-fallen v0.4.0 save
const old = JSON.parse(E.serialize(fell())); old.v = 6; old.gv = '0.4.0'; ['signal', 'chal', 'ladder', 'pickRun', 'rerolls', 'late', 'free', 'lead'].forEach(x => delete old.meta[x]);
old.orbit = 2; old.res.research = 12345;
let m = E.deserialize(JSON.stringify(old));
ck('old fallen save loads with everything', m && m.v === 7 && m.meta.runs === 1 && m.meta.bank === old.meta.bank && m.res.research === 12345 && m.orbit === 2);
ck('and gets one late pick, twists only', E.signalPending(m) && m.meta.late && E.signalOffer(m).challenge === null);
m = copy(m); ck('still waiting after another save and load', E.signalPending(m) && m.meta.late);
ck('a late Head Start never lowers lines you built', (() => { const s = copy(m); s.ws.lv = { scoop: 9, lens: 2, core: 0 }; for (let r = 0; r < 4; r++) { s.meta.rerolls = r; if (E.signalOffer(s).twists.includes('head')) break; } E.pickSignal(s, 'head'); return s.ws.lv.scoop === 9 && s.ws.lv.lens === 5 && s.meta.free.lens === 3 && s.meta.free.core === 5 && !s.meta.free.scoop; })());
E.pickSignal(m, E.signalOffer(m).twists[0]); ck('once only', !E.signalPending(copy(m)) && copy(m).meta.signal);
const fresh = JSON.parse(E.serialize(late())); fresh.v = 6; const f = E.deserialize(JSON.stringify(fresh));
ck('a save that never fell is untouched', f && !E.signalPending(f) && f.res.research === late().res.research);
const junk = JSON.parse(E.serialize(fell())); junk.meta.signal = 'zzz'; junk.meta.chal = { id: 'tides', level: 99 }; junk.meta.ladder = { tides: 'x', nokits: 50 };
const j = E.deserialize(JSON.stringify(junk)); ck('junk signal data is cleaned', !j.meta.signal && !j.meta.chal && !j.meta.ladder.tides && j.meta.ladder.nokits === 3);

console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
