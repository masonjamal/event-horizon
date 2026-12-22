const E = require('../engine.js');
let fails = 0; const ck = (n, v) => { console.log((v ? 'PASS ' : 'FAIL ') + n); if (!v) fails++; };
const full = E.newState() && 3600; function state(n) { const s = E.newState(); s.clock = 3000; s.crew.pip.status = 'stranded';
  s.strand.push({ id: 9, crew: 'pip', since: 3000, dest: 'skirt', logs: Array.from({ length: n }, () => ({ text: 't', garbled: 'g', decoded: false, at: 0 })), nextRadio: 1e9, rescue: null, radioN: n });
  s.op.active = { id: 'nohair', start: 3000, end: 3000 + full }; return s; }
const win = (s, i) => E.decodePlay(s, 9, i, E.decodeSeq(s, 9, i));
let s = state(8);
win(s, 0); ck('first clean: 2%', s.op.streak === 1 && s.op.active.end === (3000 + full) - full * 0.02);
win(s, 1); ck('second clean: 4% more', s.op.streak === 2 && s.op.active.end === (3000 + full) - full * 0.06);
for (let i = 2; i < 8; i++) win(s, i);
ck('capped at 25% per problem', s.op.streak === 8 && s.op.active.end === (3000 + full) - full * 0.25);
s = state(3); win(s, 0); E.decodePlay(s, 9, 1, [9]); ck('miss resets the streak', s.op.streak === 0);
const e = s.op.active.end; win(s, 1); ck('a missed log adds nothing', s.op.streak === 0 && s.op.active.end === e);
win(s, 2); ck('next clean starts over', s.op.streak === 1 && s.op.active.end === e - full * 0.02);
s = state(2); s.res.research = 100; s.op.streak = 3; E.decode(s, 9, 0); ck('auto neither adds nor resets', s.op.streak === 3 && s.op.active.end === (3000 + full));
s = state(1); s.op.active = null; ck('no problem running: streak still counts', win(s, 0).ok && s.op.streak === 1);
s = state(2); win(s, 0); const r = E.deserialize(JSON.stringify(s)); ck('survives save and load', r.op.streak === 1 && r.op.active.end === s.op.active.end && r.op.active.cut === full * 0.02);
ck('old saves have no streak', E.deserialize(JSON.stringify(E.newState())).op.streak === undefined);
process.exit(fails ? 1 : 0);
