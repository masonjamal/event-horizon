// v0.4.2 The Descent
const E = require('../engine.js');
let bad = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x === undefined ? '' : JSON.stringify(x)))); if (!c) bad++; };
function st() {
  const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.flags.firstStrand = true; s.ev.need = 1e9;
  s.sal.built.pskirt = true; s.res.supplies = 5000; s.res.research = 1e5;
  return s;
}
ck('schema 10, version 0.5.0.2', E.newState().v === 10 && E.GAME_VERSION === '0.5.0.2');
ck('dive opens with the Skirt', E.diveOpen(st()) && !E.diveOpen(E.newState()));
// play a whole dive with a policy: 'first' | 'greedy' | 'deep'
function play(s, lead, pol, fire) {
  const st0 = E.diveStart(s, lead); if (!st0.ok) throw new Error(st0.msg);
  let guard = 0, info = { fire: 0, steps: 0, floors: 0 };
  while (s.dive.cur && guard++ < 80) {
    const r = s.dive.cur;
    if (r.phase === 'map') { const opts = E.diveReach(s); if (!opts.length) throw new Error('dead end'); E.diveEnter(s, opts[guard % opts.length]); }
    else if (r.phase === 'node') {
      info.steps++; if (r.node === 'fire') info.fire++;
      const c = E.diveChoices(s).filter(x => x.can);
      const pick = r.node === 'fire' && fire ? c.find(x => x.id === fire) : c[0];
      const q = E.diveChoose(s, pick.id); if (!q.ok) throw new Error(q.msg);
    } else if (pol === 'deep' && r.floor < E.DIVE.floors) { E.diveDeeper(s); info.floors++; }
    else E.diveBank(s);
  }
  if (s.dive.cur) throw new Error('did not end');
  return info;
}
{ // every seed: reachable, one fire, ends, lead home, nothing negative
  let fires = true, ends = true, stock = true;
  for (let i = 0; i < 400; i++) {
    const s = st(); s.nextId = i + 1; const lead = E.CREW_IDS[i % 4];
    const stockWas = JSON.stringify(s.sal.stock), partsWas = E.SPARE_IDS.reduce((a, k) => a + s.sal.parts[k], 0), total = () => E.SPARE_IDS.reduce((a, k) => a + s.sal.stock[E.SPARE[k].dest] + s.sal.parts[k], 0), t0 = total();
    const info = play(s, lead, i % 2 ? 'deep' : 'first');
    if (info.fire !== 1) fires = false;
    if (s.crew[lead].status !== 'ready') ends = false;
    if (total() > t0 + 1e-6 || Object.values(s.sal.stock).some(v => v < -1e-9) || Object.values(s.res).some(v => !isFinite(v) || v < 0)) stock = false;
  }
  ck('400 dives: exactly one campfire on every path', fires);
  ck('400 dives: all end and the lead is home', ends);
  ck('400 dives: salvage only moves from stock to parts', stock);
}
{ const s = st(); for (const k in s.sal.stock) s.sal.stock[k] = 0; play(s, 'pip', 'deep'); ck('empty stock pays no parts', E.SPARE_IDS.every(k => s.sal.parts[k] === 0)); }
{ const a = st(), b = st(); E.diveStart(a, 'vik'); E.diveStart(b, 'vik'); ck('same save deals the same map (reload cannot reroll)', JSON.stringify(a.dive.cur.map) === JSON.stringify(b.dive.cur.map)); }
{ const s = st(); E.diveStart(s, 'flux'); ck('diving lead is away and cannot launch', s.crew.flux.status === 'away' && !E.launch(s, 'debris', 'flux', [], undefined, false, 0).ok);
  ck('one dive at a time', !E.diveStart(s, 'pip').ok); ck('rail stays free', s.expeds.length === 0); }
{ const s = st(); play(s, 'pip'); ck('8 h cooldown', !E.diveStart(s, 'vik').ok && E.diveWait(s) === 8 * 3600); s.clock += 8 * 3600; ck('then open again', E.diveStart(s, 'vik').ok); }
{ // campfire and Tide Frames
  const s = st(); E.diveStart(s, 'vik'); const r = s.dive.cur; r.step = 3; r.node = 'fire'; r.phase = 'node'; r.hull = 90; E.diveChoose(s, 'repair');
  ck('campfire repair never passes the cap', s.dive.cur.hull <= 100);
  const hit = n => { const q = st(); for (let i = 1; i <= n; i++) q.sal.built['frame' + i] = true; return E.diveTide(q, 20); };
  ck('Tide Frames soften every tide', hit(0) > hit(1) && hit(1) > hit(2) && hit(2) > hit(3), [hit(0), hit(1), hit(2), hit(3)]);
  const q = st(); E.diveStart(q, 'vik'); const d = q.dive.cur; d.step = 3; d.node = 'fire'; d.phase = 'node'; d.hull = 30; E.diveChoose(q, 'repair');
  ck('repair then tides still land', q.dive.cur.hull === 30 + E.DIVE.heal - E.diveTide(q, E.DIVE.tide), q.dive.cur.hull);
}
{ // hull gives out
  const s = st(); E.diveStart(s, 'pip'); const r = s.dive.cur; r.bag.scrap = 100; r.hull = 1; E.diveEnter(s, 0); E.diveChoose(s, E.diveChoices(s).find(c => c.can).id);
  ck('zero hull pulls home with half', !s.dive.cur && s.res.scrap >= 50 && s.res.scrap < 80 && s.crew.pip.status === 'ready', s.res.scrap);
  const q = st(); E.diveStart(q, 'pip'); const d = q.dive.cur; d.phase = 'deeper'; d.step = 6; d.bag.scrap = 100; d.safe = JSON.parse(JSON.stringify(d.bag)); E.diveDeeper(q); q.dive.cur.bag.scrap = 160; q.dive.cur.hull = 1;
  E.diveChoose(q, E.diveChoices(q)[1].id);
  ck('fail deeper: finale loot safe, half of deeper lost', !q.dive.cur && q.res.scrap >= 130 && q.res.scrap <= 140, q.res.scrap);
  ck('station hull untouched', q.hull === 100 && !q.breach);
}
{ // specials
  for (const [lead, type] of [['pip', 'wreck'], ['flux', 'hazard']]) {
    let done = false;
    for (let i = 0; i < 300 && !done; i++) {
      const s = st(); s.nextId = i + 1; E.diveStart(s, lead); const r = s.dive.cur;
      for (let k = 0; k < r.map[0].length; k++) if (E.diveInfo(r.map[0][k]).type === type) { E.diveEnter(s, k); const h = r.hull, bag = E.SPARE_IDS.reduce((a, p) => a + r.bag[p], 0);
        const ok = E.diveSpecial(s).ok, again = E.diveSpecial(s).ok; done = true;
        ck(lead + ' special works once', ok && !again && (lead === 'pip' ? E.SPARE_IDS.reduce((a, p) => a + r.bag[p], 0) === bag + 2 : r.step === 1 && r.hull < h)); break; }
    }
  }
  const s = st(); E.diveStart(s, 'vik'); ck('vik needs damage first', !E.diveSpecial(s).ok); s.dive.cur.hull = 90; E.diveSpecial(s); ck('vik patch capped', s.dive.cur.hull === 100);
  const q = st(); E.diveStart(q, 'rook'); ck('rook scouts two steps', E.diveSpecial(q).ok && E.diveSeen(q, 1) && E.diveSeen(q, 2) && !E.diveSeen(q, 4));
}
{ // listen: stories do not repeat until all heard
  const s = st(); for (let i = 0; i < 8; i++) { s.clock += 8 * 3600; s.res.supplies = 5000; s.crew.vik.fatigue = 0; play(s, 'vik', 'first', 'listen'); }
  ck('8 listens hear 8 different stories', E.DIVE_BOOK[5][2].every(e => s.book[e[0]]));
}
{ // saves
  const s = st(); E.diveStart(s, 'rook'); E.diveEnter(s, 0);
  const back = E.deserialize(E.serialize(s));
  ck('mid-dive save round trips', JSON.stringify(back.dive) === JSON.stringify(s.dive) && back.crew.rook.status === 'away');
  const old = JSON.parse(E.serialize(st())); old.v = 8; delete old.dive; delete old.book; old.res.energy = 12345;
  const m = E.deserialize(JSON.stringify(old));
  ck('a v0.4.1.2 save (no dive fields) loads', m && m.v === E.newState().v && m.res.energy === 12345 && !m.dive.cur && JSON.stringify(m.book) === '{}');
  const junk = JSON.parse(E.serialize(s)); junk.dive.cur.map = 'x'; const j = E.deserialize(JSON.stringify(junk));
  ck('a junk dive is dropped and the lead comes home', !j.dive.cur && j.crew.rook.status === 'ready');
  const j2 = JSON.parse(E.serialize(st())); j2.dive = 7; j2.book = { nope: 1, w_tug: 1 }; const k = E.deserialize(JSON.stringify(j2));
  ck('junk dive/book repaired', k.dive.n === 0 && JSON.stringify(k.book) === '{"w_tug":1}');
}
{ // fall
  const s = st(); s.obs.rings = 5; s.obs.lv = [0, 0, 0, 0, 0]; play(s, 'pip'); const had = Object.keys(s.book).length; E.diveStart(s, 'vik') ; s.dive.next = 0;
  s.clock += 8 * 3600; if (!s.dive.cur) E.diveStart(s, 'vik');
  ck('an unfinished dive does not block the fall', E.fallWhy(s) === '', E.fallWhy(s));
  const n = E.fallIn(s).state;
  ck('book survives the fall, dive ends, lead home', Object.keys(n.book).length >= had && !n.dive.cur && n.crew.vik.status === 'ready' && n.dive.n === s.dive.n);
}
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
