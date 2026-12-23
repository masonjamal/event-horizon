// v0.3.11 "Signs of Life" part two: space weather and how the radio mentions it
const E = require('../engine.js'), W = E.words;
let fails = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; };
const s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.flags.firstStrand = true;
const seen = { flare: 0, swell: 0 }; let on = 0, spells = 0, was = null, longest = 0, run = 0, n = 420 * 200;
for (let t = 0; t < n; t++) { s.clock = t; const w = W.weather(s); if (w) { on++; seen[w.kind]++; run++; longest = Math.max(longest, run); if (!was) spells++; if (!(w.k >= 0 && w.k <= 1)) fails++; } else run = 0; was = w; }
ck('one spell per 7 minutes', spells === 200, spells);
ck('both kinds happen', seen.flare > 0 && seen.swell > 0, seen);
ck('a spell lasts about 75 s', longest >= 74 && longest <= 77, longest);
ck('weather is on under a fifth of the time', on / n < 0.2, on / n);
const at = (kind) => { for (let t = 0; ; t++) { s.clock = t; const w = W.weather(s); if (w && w.kind === kind && w.p > 0.2) return t; } };
const quiet = () => { for (let t = 1000; ; t++) { s.clock = t; if (!W.weather(s)) return t; } };
for (const kind of ['flare', 'swell']) {
  s.clock = at(kind); s.sig.cur = null; s.sig.listen = 0; s.sig.n = 2; E.sigListen(s);
  ck(kind + ': passing signal says so', s.sig.cur.wx === kind && W.SIG_WX[kind].some(l => s.sig.cur.text.includes(l)), s.sig.cur);
  const log = W.radioLog(s, { crew: 'vik', dest: 'ring', radioN: 0 });
  ck(kind + ': stranded log says so', log.wx === kind && W.WXLINE[kind].some(l => log.text.includes(l)), log);
  const th = W.radioLog(s, { crew: 'vik', dest: 'ring', radioN: 1 });
  ck(kind + ': the other log is left as written', th.th === 0 && th.text === W.THREAD[0] && !th.wx, th);
}
s.clock = quiet(); s.sig.cur = null; s.sig.listen = 0; s.sig.n = 2; E.sigListen(s);
ck('calm space: no mention', !s.sig.cur.wx && !W.radioLog(s, { crew: 'pip', dest: 'debris', radioN: 0 }).wx);
s.ev.pending = { id: 'flare', at: s.clock };
ck('the flare event shows as a flare', W.weather(s).kind === 'flare');
s.ev.pending = null;
ck('save round trip keeps the tag', (() => { s.clock = at('flare'); s.sig.cur = null; s.sig.listen = 0; s.sig.n = 2; E.sigListen(s); return E.deserialize(E.serialize(s)).sig.cur.wx === 'flare'; })());
ck('version', E.GAME_VERSION === '0.3.11');
console.log('FAILS', fails); process.exit(fails ? 1 : 0);
