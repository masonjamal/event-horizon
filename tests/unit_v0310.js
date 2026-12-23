// v0.3.10 "Signs of Life" part one: generated radio logs, the mystery thread, the hole reacting, crew chatter
const E = require('../engine.js'), W = E.words;
let fails = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; };
function mk() {
  const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.flags.firstStrand = true; s.set.tut = true;
  Object.assign(s.res, { energy: 1e7, research: 1e7, supplies: 1e7, exotic: 500 }); return s;
}
function strand(s, dest, lead, extra) {
  s.crew[lead].status = 'stranded';
  const st = Object.assign({ id: s.nextId++, crew: lead, since: s.clock, dest: dest, logs: [], nextRadio: s.clock, rescue: null, radioN: 0 }, extra || {});
  s.strand.push(st); return st;
}
let s = mk(), st = strand(s, 'ring', 'vik');
E.advance(s, 170);
ck('stranding sends 8 logs', st.logs.length === 8, st.logs.length);
ck('no repeats within a stranding', new Set(st.logs.map(l => l.text)).size === 8);
ck('destination shows up', W.PLACE.ring.some(t => st.logs[0].text.includes(t)), st.logs[0].text);
ck('lead speaks', W.OPEN.vik.some(t => st.logs[0].text.startsWith(t)), st.logs[0].text);
ck('second log carries the thread', st.logs[1].th === 0 && st.logs[1].text === W.THREAD[0]);
s = mk(); s.hull = 30; s.orbit = 13; const a = strand(s, 'skirt', 'pip', { raw: true }); E.advance(s, 170);
const all = a.logs.map(l => l.text).join(' | ');
ck('low hull is mentioned', W.HULL.bad.some(t => all.includes(t)), all);
ck('deep orbit is mentioned', W.DEEP.close.some(t => all.includes(t)), all);
ck('raw run is mentioned', /no kits|raw run|ration|charts\. i am|probe|travelling light/.test(all), all);
// lots of strandings stay varied
s = mk(); const seen = [];
for (let i = 0; i < 12; i++) { const x = strand(s, ['debris', 'ring', 'skirt'][i % 3], E.CREW_IDS[i % 4]); E.advance(s, 170); seen.push(...x.logs.filter(l => l.th === undefined).map(l => l.text)); s.strand = []; }
ck('12 strandings: over 95% of logs are unique', new Set(seen).size / seen.length > 0.95, new Set(seen).size + '/' + seen.length);
// thread: only advances when heard, in order
s = mk(); st = strand(s, 'ring', 'flux'); E.advance(s, 60);
ck('unheard part does not advance', s.words.thread === 0);
let r = E.decode(s, st.id, 1);
ck('auto decode files part 1 once', r.ok && s.words.thread === 1 && /part 1/.test(r.msg) && s.diary.some(d => d.who === 'faculty' && /part 1 of 12/.test(d.text)), r);
s.strand = []; const b = strand(s, 'ring', 'rook'); E.advance(s, 60);
ck('next stranding carries part 2', b.logs[1].th === 1);
r = E.decodePlay(s, b.id, 1, E.decodeSeq(s, b.id, 1));
ck('tune in files part 2', r.ok && s.words.thread === 2, r);
// signals, including dial lock
s = mk(); let got = [];
for (let i = 0; i < 40; i++) { s.sig.cur = null; s.sig.listen = 0; E.sigListen(s); const c = s.sig.cur; got.push(c.text);
  if (c.th !== undefined) { const lock = E.dialLock(s, E.dialSpot(c.n)); if (!lock.ok) ck('dial lock', false, lock); } }
ck('signals carry all 12 parts', s.words.thread === 12, s.words.thread);
ck('signals are varied', new Set(got).size >= 36, new Set(got).size);
s.sig.cur = null; s.sig.listen = 0; E.sigListen(s); ck('finished thread stops being sent', s.sig.cur.th === undefined);
// save round trip, old save, junk
s = mk(); s.words.thread = 1; s.sig.cur = null; E.sigListen(s); s.words.thread = 0; s.sig.cur.th = 0;
let m = E.deserialize(E.serialize(s));
ck('thread part survives a reload', m.sig.cur.th === 0);
const old = JSON.parse(E.serialize(mk())); delete old.words; m = E.migrate(old);
ck('older save gets fresh words', m.words.thread === 0 && Array.isArray(m.words.recent));
old.words = { thread: 999, rawRow: -4, recent: 'x', n: 'y' }; m = E.migrate(old);
ck('junk repaired', m.words.thread === 12 && m.words.rawRow === 0 && m.words.recent.length === 0 && m.words.n === 0, m.words);
// time away
const away = h => { const x = mk(); x.wall = 1000; const n = x.diary.length; E.catchUp(x, 1000 + h * 3600 * 1000); return x.diary.slice(n).map(d => d.text).filter(t => !/station arrived|faculty|pattern/i.test(t)); };
const isAway = l => l.some(t => /you |gone|absence|days|long time|quiet stretch|back at last/i.test(t));
ck('one hour away: nothing said', !isAway(away(1)), away(1));
ck('3 h, 10 h and 3 days each get a line', isAway(away(3)) && isAway(away(10)) && isAway(away(72)), [away(3), away(10), away(72)]);
// raw runs in a row
s = mk(); const lines = [];
const go = raw => { s.expeds = []; E.CREW_IDS.forEach(c => s.crew[c].status = 'ready'); const n = s.diary.length; E.launch(s, 'debris', 'pip', raw ? { raw: true } : { probes: true }); lines.push(s.diary.slice(n).filter(d => !/first launch/.test(d.text)).length); };
for (let i = 0; i < 13; i++) go(true);
ck('diary speaks at 3, 5, 8, 13', lines.map((v, i) => v ? i + 1 : 0).filter(Boolean).join() === '3,5,8,13', lines);
go(false); ck('ending a long streak gets a line', lines[13] === 1 && s.words.rawRow === 0, lines);
s = mk(); s.words.rawRow = 2; E.launch(s, 'debris', 'pip', { raw: true }, undefined, true);
ck('repeat trips do not count', s.words.rawRow === 2);
// chatter
s = mk(); ck('no bond, no chatter', W.chatter(s, E.CREW_IDS) === null);
s.crew.pip.bond = 'vik'; let c = W.chatter(s, E.CREW_IDS);
ck('bonded and both home: they talk', c && c.pair.join() === 'pip,vik' && c.lines.length >= 3, c);
const k1 = c.key; s.clock += W.CHAT_EVERY; ck('talk changes over time', W.chatter(s, E.CREW_IDS).key !== k1);
s.crew.vik.status = 'away'; ck('one out: quiet', W.chatter(s, E.CREW_IDS) === null);
ck('all six pairs have lines', Object.keys(W.PAIRS).length === 6);
const dice = []; const run = () => { const x = mk(); let q = 1; const rng = () => (q = (q * 48271) % 2147483647) / 2147483647; strand(x, 'ring', 'vik'); E.advance(x, 300, rng); return rng(); };
ck('words do not use the game dice', run() === run());
console.log('FAILS', fails);
