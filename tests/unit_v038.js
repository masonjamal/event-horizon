// v0.3.8: trip materials, Workshop (levels, parts, softcaps), run kits, Overclock, Strangelets names, schema v6. Run: node tests/unit_v038.js
const E = require('../engine.js'); const fs = require('fs'), path = require('path'); let bad = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); if (!c) bad++; };
const near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const rich = () => { const s = E.newState(); s.bayBuilt = true; s.flags.firstStrand = true; s.trips.debris = 1; s.trips.ring = 1; for (const k in s.res) s.res[k] = 1e12; s.bld = { collector: 30, lab: 30, farm: 30 }; return s; };

// materials
for (const dest of E.DEST_IDS) for (const lead of E.CREW_IDS) for (const probes of [false, true]) {
  const rng = mulberry(3), seen = { scrap: [1e9, 0], lens: [1e9, 0], exo: [1e9, 0] }; let want;
  for (let n = 0; n < 500; n++) {
    const s = rich(); s.trips.skirt = 1; want = E.tripLoot(s, dest, lead, { probes });
    E.launch(s, dest, lead, { probes }); const b = Object.assign({}, s.res), t = s.trips[dest]; s.bld = { collector: 0, lab: 0, farm: 0 };
    E.advance(s, 100, () => { const v = rng(); return Math.max(v, 0.9); });   // never fails
    for (const [k, key] of [['scrap', 'scrap'], ['lens', 'lens'], ['exo', 'exotic']]) { const g = s.res[key] - b[key]; if (s.trips[dest] === t + 1) { seen[k][0] = Math.min(seen[k][0], g); seen[k][1] = Math.max(seen[k][1], g); } }
  }
  for (const k of ['scrap', 'lens']) {
    const w = want[k];
    ck(`${dest}/${lead}${probes ? '/probes' : ''}: ${k} stays inside the shown range`, w ? seen[k][0] >= w[0] && seen[k][1] <= w[1] : seen[k][1] === 0, [w, seen[k]]);
  }
}
ck('only Debris gives scrap, only the Photon Ring gives lens glass', E.DESTS.debris.lootScrap && E.DESTS.ring.lootLens && !E.DESTS.skirt.lootScrap && !E.DESTS.skirt.lootLens);

// workshop
let s = E.newState();
ck('closed on a fresh station', !E.wsOpen(s) && !E.wsBuy(s, 'scoop').ok && !E.ocStart(s, 'energy').ok);
s = rich(); const r0 = E.rates(s), c0 = E.wsCost(s, 'scoop'), have = s.res.scrap;
ck('cost is a material plus supplies (2 min of output, never under the old price)', c0.scrap === 12 && c0.supplies === Math.max(300, Math.ceil(E.output(s, 'supplies') * 120)) && E.wsCost(E.newState(), 'scoop').supplies === 300 && E.wsCost(s, 'lens').lens === 8 && E.wsCost(s, 'core').exotic === 30, c0);
ck('buy pays and offers 3 different parts', E.wsBuy(s, 'scoop', mulberry(1)).ok && s.res.scrap === have - 12 && s.ws.offer.list.length === 3 && new Set(s.ws.offer.list.map(p => p.k)).size === 3);
ck('a choice must be made before the next level', !E.wsBuy(s, 'lens').ok);
ck('energy line +3% per level', near(E.rates(s).energy / r0.energy, 1.03));
let clean = true; const rr = mulberry(9);
for (let i = 0; i < 400; i++) { const t = rich(); E.wsBuy(t, 'scoop', rr); if (!t.ws.offer.list.some(p => !E.PARTS[p.k].cStat)) clean = false; }
ck('every offer has at least one part with no catch', clean);
ck('pick fits the part and clears the offer', E.wsPick(s, 1).ok && s.ws.parts.length === 1 && s.ws.offer === null && !E.wsPick(s, 0).ok);
const m = rich(); m.ws.parts = [{ k: 'mirror', v: 9, c: 4 }]; const mr = E.rates(m), br = E.rates(rich());
ck('a catch part: +9% research and +4% hull stress', near(mr.research / br.research, 1.09) && near(mr.drain / br.drain, 1.04));
m.ws.parts = [{ k: 'prism', v: 5 }, { k: 'prism', v: 5 }, { k: 'prism', v: 5 }];
ck('3 optics parts give a set bonus', near(E.partFx(m).add.research, 0.19));
m.ws.parts = Array.from({ length: 500 }, () => ({ k: 'burner', v: 13, c: -4 }));
const fx = E.partFx(m);
ck('parts are softcapped and catches are bounded', fx.add.energy < 9 && fx.bad.supplies === -0.5 && Object.values(E.rates(m)).every(isFinite), fx);
m.ws.parts = []; m.ws.lv.scoop = 2000; ck('line bonus softcapped, numbers finite', E.wsBonus(m, 'scoop') < 0.05 * 2000 / 5 && Object.values(E.wsCost(m, 'scoop')).every(isFinite) && isFinite(E.rates(m).energy));
const dr = rich(); dr.ws.parts = []; ck('tune all dry run leaves materials alone', E.tuneAll(dr, true).n === 0 && dr.res.scrap === 1e12);

// kits
const k = rich();
ck('kit price follows Hydroponics, with a floor', E.kitCost(k, 'rations').supplies === Math.ceil(E.rates(k).supplies * 20) && E.kitCost(E.newState(), 'rations').supplies === 40);
ck('charts lower risk 6%, rake adds 2%', near(E.tripRisk(k, 'ring', 'flux', {}) - E.tripRisk(k, 'ring', 'flux', { charts: true }), 0.06));
const before = k.res.supplies, price = E.gearCost({ rations: true }, k).supplies + E.DESTS.debris.cost.supplies;
E.launch(k, 'debris', 'flux', { rations: true }); ck('kits are paid at launch', near(before - k.res.supplies, price));
E.advance(k, 25, () => 0.99); ck('rations: less tired on return', k.crew.flux.fatigue <= 10, k.crew.flux.fatigue);

// overclock
let o = rich(); const base = E.rates(o).research, cost = E.ocCost(o).supplies, sup = o.res.supplies;
ck('start burns supplies', E.ocStart(o, 'research').ok && near(sup - o.res.supplies, cost) && near(E.rates(o).research / base, 1.5));
ck('price does not change while boosting', E.ocCost(o).supplies === cost && !E.ocStart(o, 'energy').ok);
E.advance(o, 599, () => 0.5); ck('still on just before 10 min', o.oc.sys === 'research');
E.advance(o, 3, () => 0.5); ck('stops by itself at 100, no damage', o.oc.sys === null && o.oc.heat > 98 && !o.breach && o.hull === 100);
ck('cooldown blocks a restart', !E.ocStart(o, 'energy').ok);
E.advance(o, 420, () => 0.5); ck('cools to zero and can start again', o.oc.heat === 0 && E.ocStart(o, 'energy').ok);
E.ocPush(o); E.advance(o, 700, () => 0.5); ck('pushing: x2 past 100 and hull stress rises', o.oc.sys === 'energy' && o.oc.heat > 100 && E.rates(o).drain > 0.1);
E.advance(o, 300, () => 0.5); ck('at 150 the hull breaches, overclock off', o.breach && !o.oc.sys && o.queue.some(q => q.title === 'Hull breach'));
ck('nobody is harmed', E.CREW_IDS.every(c => o.crew[c].status === 'ready'));
E.advance(o, 900, () => 0.5); ck('supplies patch it', !o.breach);
let off = rich(); E.ocStart(off, 'supplies'); E.ocPush(off); E.advance(off, 3600, () => 0.5, { offline: true });
ck('never pushes while the app is closed', !off.breach && !off.oc.sys);
let st = rich(); E.ocStart(st, 'energy'); E.ocPush(st); E.advance(st, 650, () => 0.5); E.ocPush(st); ck('un-arming past 100 stops it', !st.oc.sys);

// names and saves
ck('exotic is shown as Strangelets, key unchanged', E.resName('exotic', 2) === 'Strangelets' && E.resName('exotic', 1) === 'Strangelet' && 'exotic' in E.newState().res);
const words = JSON.stringify([E.UPGRADES, E.GEAR, Object.values(E.OP).map(x => x.perk), E.EVENTS.trader.choices.map(c => [c.label, c.desc])]).replace(/"(exotic|lootExotic)":/g, '');
ck('no "exotic" left in shown text', !/exotic/i.test(words), words.match(/.{30}exotic.{10}/i));
const old = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'save-v0.3.0.json'), 'utf8'));
const g = E.migrate(old);
ck('old save loads as v6 with empty workshop', g.v === 6 && g.ws.parts.length === 0 && g.res.scrap === 0 && g.oc.sys === null && g.res.exotic === old.res.exotic);
const v4 = E.newState(); v4.v = 4; v4.gv = '0.3.7.1'; v4.clock = 500; delete v4.ws; delete v4.oc; delete v4.res.scrap; delete v4.res.lens;
const g4 = E.migrate(JSON.parse(JSON.stringify(v4)));
ck('v0.3.7.1 save: one quiet note, no popup', g4.diary.filter(d => /0\.3\.8/.test(d.text)).length === 1 && g4.queue.length === 0 && g4.res.lens === 0);
const junk = E.migrate({ v: 5, ws: { lv: { scoop: -4, lens: 'x' }, parts: [null, { k: 'nope' }, { k: 'mirror', v: 9 }, { k: 'prism', v: 5 }], offer: { line: 'zz', list: 3 } }, oc: { sys: 'hull', heat: 1e9 }, res: { scrap: -1 } });
ck('junk is repaired', junk.ws.lv.scoop === 0 && junk.ws.lv.lens === 0 && junk.ws.parts.length === 1 && junk.ws.offer === null && junk.oc.sys === null && junk.oc.heat === 150 && junk.res.scrap === 0, junk.ws);
const w = rich(); E.wsBuy(w, 'lens', mulberry(4)); const back = E.deserialize(E.serialize(w));
ck('a waiting offer survives reload (no reroll)', JSON.stringify(back.ws) === JSON.stringify(w.ws));
process.exit(bad ? 1 : 0);
