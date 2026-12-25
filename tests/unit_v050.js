// v0.5.0 Autopilot: the crew relay
const E = require('../engine.js');
let bad = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x === undefined ? '' : JSON.stringify(x)))); if (!c) bad++; };
const never = () => 0.999;      // trips never fail
function st() {
  const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.flags.firstStrand = true; s.flags.firstLaunch = true; s.ev.need = 1e9;
  s.sal.built.pring = true; s.sal.built.pskirt = true; Object.assign(s.res, { supplies: 1e5, research: 1e5, energy: 1e6, exotic: 500 });
  Object.assign(s.trips, { debris: 5, ring: 5, skirt: 1 });
  s.auto.plans = [{ dest: 'debris', lead: 'pip', gear: {}, len: 0 }];
  return s;
}
const run = (s, sec, rng) => E.advance(s, sec, rng || never);
ck('schema 10, version 0.5.0.1', E.newState().v === 10 && E.GAME_VERSION === '0.5.0.1');
ck('relay is off by default', !E.newState().auto.relay.on);
{ const s = st(); run(s, 120); ck('nothing sends with both off', s.expeds.length === 0 && s.log.length === 0); }
{ // order and rotation
  const s = st(); ['flux', 'pip'].forEach(() => 0); E.moveRelay(s, 'vik', -1); E.moveRelay(s, 'vik', -1);
  ck('order can be set', s.auto.relay.order.join() === 'vik,pip,flux,rook', s.auto.relay.order);
  E.setRelay(s, true); const sent = [];
  for (let t = 0; t < 2000 && sent.length < 6; t++) { run(s, 0.25); const e = s.expeds[0]; if (e && sent[sent.length - 1]?.id !== e.id) sent.push({ id: e.id, lead: e.lead, rb: e.rb, relay: e.relay }); }
  ck('leads take turns in that order', sent.slice(0, 4).map(x => x.lead).join() === 'vik,pip,flux,rook' && sent[4].lead === 'vik', sent.map(x => x.lead));
  ck('Vik handoff tires the next less', sent[1].rb.tire === 0.8);
  ck('first slot +3%, Pip handoff +3%, last slot rests', sent[0].rb.h === 0.03 && sent[2].rb.h === 0.03 && sent[3].rb.rest === 10);
  ck('saved plan is left alone', s.auto.plans[0].lead === 'pip' && s.auto.plans.length === 1);
  const roll = s.log.filter(d => d.roll);
  ck('log rolls up per lead and place', roll.length === 4 && roll.some(d => /^Relay: Vik, .* \u00d72, \+/.test(d.text)), s.log.map(d => d.text));
  ck('no popups', s.queue.length === 0, s.queue);
  E.setRelay(s, false); run(s, 600); ck('off switch: nothing more goes out', s.expeds.length === 0);
}
{ // skips
  const s = st(); s.crew.pip.fatigue = 90; s.crew.flux.status = 'away'; E.diveStart(s, 'vik'); E.setRelay(s, true); run(s, 0.25);
  ck('resting, out and diving leads are skipped', s.expeds[0] && s.expeds[0].lead === 'rook', s.expeds);
  ck('diving lead is left diving', s.dive.cur.lead === 'vik' && E.relaySkip(s, 'vik') === 'diving');
}
{ const s = st(); s.crew.pip.status = 'stranded'; s.strand.push({ id: 1, crew: 'pip', dest: 'skirt', since: 0, nextRadio: 1e9, logs: [], radioN: 0 }); E.setRelay(s, true); run(s, 0.25);
  ck('a stranding does not stall the relay', s.expeds.length === 1 && s.expeds[0].lead !== 'pip'); }
{ const s = st(); E.CREW_IDS.forEach(id => s.crew[id].fatigue = 100); E.setRelay(s, true); run(s, 0.25);
  ck('everyone resting: waits, stays on', !s.expeds.length && s.auto.relay.on); run(s, 200); ck('then carries on by itself', s.log.some(d => d.roll)); }
{ const s = st(); E.setRelay(s, true); s.hull = 40; run(s, 0.25); ck('low hull switches it off', !s.auto.relay.on && s.auto.relay.why === 'hull'); }
{ const s = st(); s.res.energy = 1; E.setRelay(s, true); run(s, 0.25); ck('reserve switches it off', !s.auto.relay.on && /^res:/.test(s.auto.relay.why), s.auto.relay.why); }
{ const s = st(); s.hull = 70; s.res.kits = 0; const before = JSON.stringify([s.bld, s.upg, s.strand]); E.setRelay(s, true); run(s, 300);
  ck('it buys, repairs and rescues nothing', JSON.stringify([s.bld, s.upg, s.strand]) === before); }
{ const s = st(); E.setRelay(s, true); E.setAuto(s, true); ck('Repeat on turns relay off', s.auto.on && !s.auto.relay.on); E.setRelay(s, true); ck('relay on turns Repeat off', !s.auto.on && s.auto.relay.on); }
{ const s = st(); E.setRelay(s, true); E.advance(s, 3600, never, { offline: true }); ck('nothing launches while the game is closed', !s.expeds.length && !s.log.length); }
{ // a failed unwatched trip: logged, never a popup, relay goes on
  const s = st(); E.setRelay(s, true); run(s, 0.25); run(s, 40, () => 0); 
  ck('failed relay trip strands quietly', s.strand.length >= 1 && s.queue.length === 0 && s.log.some(d => d.roll && d.roll.bad), s.queue);
  ck('and another lead goes', s.expeds.length === 1);
}
{ // Repeat is logged the same way
  const s = st(); E.setAuto(s, true); run(s, 200); ck('Repeat trips show in the log', s.log.some(d => /^Repeat: Pip/.test(d.text))); }
{ // by hand still pays more than the best relay bonus
  let ok = true, seen = [];
  for (const dest of ['debris', 'ring', 'skirt']) {
    let hand = 0, relay = 0, plain = 0;
    for (let i = 0; i < 300; i++) {
      for (const mode of ['hand', 'relay']) {
        const s = st(); s.nextId = i + 1; let n = i; const rng = () => 0.999 - 0 * n;
        if (mode === 'hand') { E.launch(s, dest, 'pip', {}); const e = s.expeds[0]; s.clock = e.end - 0.01; e.beats.forEach((b, k) => E.beatPick(s, e.id, k, b.type === 'radio' ? E.beatSeq(e, k) : E.beatRight(b))); }
        else { E.launch(s, dest, 'pip', {}, 0, true, 0, { h: E.RELAY.haulCap, tire: 1, risk: 0, energy: 1, rest: 0 }); }
        const was = s.res.supplies; let a = i * 7 + 3; run(s, s.expeds[0].end - s.clock + 1, () => { a = (a * 16807) % 2147483647; const v = a / 2147483647; return v < 0.5 ? v + 0.45 : v; });
        if (mode === 'hand') hand += s.res.supplies - was; else relay += s.res.supplies - was;
      }
    }
    seen.push([dest, Math.round(hand), Math.round(relay)]); if (!(hand > relay)) ok = false;
  }
  ck('a played trip brings more than a top-bonus relay trip', ok, seen);
  ck('haul bonus never passes 5%', E.CREW_IDS.every(p => E.CREW_IDS.every(l => { const s = st(); s.auto.relay.prev = p; s.crew[l].bond = p; return E.relayBonus(s, l).h <= 0.05; })));
}
{ // saves
  const old = st(); old.v = 9; delete old.auto.relay; old.auto.on = true;
  const s = E.deserialize(JSON.stringify(old));
  ck('a v0.4.2 save loads with relay off and keeps everything', s.v === 10 && !s.auto.relay.on && s.auto.on && s.res.supplies === 1e5 && s.auto.relay.order.join() === E.CREW_IDS.join());
  const a = st(); E.moveRelay(a, 'rook', -1); E.setRelay(a, true); run(a, 0.25);
  const b = E.deserialize(E.serialize(a));
  ck('relay state survives a reload', b.auto.relay.on && b.auto.relay.order.join() === a.auto.relay.order.join() && b.auto.relay.prev === a.auto.relay.prev && b.expeds[0].rb.h === a.expeds[0].rb.h);
  const j = st(); j.auto.relay = { on: 'yes', order: ['nope', 'vik', 'vik'], i: 99 }; const k = E.deserialize(JSON.stringify(j));
  ck('junk is repaired to off', !k.auto.relay.on && k.auto.relay.order.join() === 'vik,pip,flux,rook' && k.auto.relay.i === 0);
}
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
