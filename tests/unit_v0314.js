// v0.3.14 Logbook: ship's log entries, ordering against the hole's notes, crew lines, caps, old saves. Usage: node tests/unit_v0314.js
var E = require('../engine.js'), fails = 0;
function ck(n, c, x) { console.log((c ? 'PASS ' : 'FAIL ') + n + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fails++; }
var rng = function () { return 0.99; };      // never strands
function fresh() { var s = E.newState(); s.bayBuilt = true; s.flags.signal = true; s.ev.need = 1e9; Object.assign(s.res, { energy: 1e7, supplies: 1e6, research: 1e8, exotic: 1e4 }); return s; }
var s = fresh();
E.launch(s, 'debris', 'pip', {});
ck('hand launch logged, short and dry', s.log.length === 1 && s.log[0].text === 'Pip out to the Debris Field.', s.log);
ck('first entry carries a line from the lead', s.log[0].say && s.log[0].say[0] === 'pip', s.log[0]);
var note = s.diary[s.diary.length - 1];
ck('the ship entry sits before the hole note on the same event', note.q > s.log[0].q && note.t === s.log[0].t);
E.advance(s, 3600, rng);
ck('return logged with the haul', s.log.some(function (d) { return /^Pip back from the Debris Field\. \+/.test(d.text); }), s.log);
ck('new destination logged', s.log.some(function (d) { return d.text === 'Photon Ring open for trips.'; }), s.log);
var n = s.log.length;
s.auto.on = true; E.advance(s, 900, rng);
ck('repeat trips roll up into one running line (v0.5.0)', s.log.slice(n).filter(function (d) { return d.roll; }).length === 1 && !!s.auto.last, s.log.slice(n));
s = fresh(); s.flags.deep = true; E.buildRing(s);
ck('ring logged', s.log.length === 1 && / Ring built\. Ring count: 1\.$/.test(s.log[0].text), s.log);
// strand and rescue
s = fresh(); s.flags.skirtSignal = true; s.trips.ring = 1; E.launch(s, 'skirt', 'vik', {}); E.advance(s, 600, rng);
ck('stranding logged, the stranded one is silent', s.strand.length === 1 && s.log.some(function (d) { return /^Vik stranded at the Skirt\./.test(d.text) && (!d.say || d.say[0] !== 'vik'); }), s.log);
E.startRescue(s, s.strand[0].id, 'rook', 'tether'); E.advance(s, 900, rng);
var texts = s.log.map(function (d) { return d.text; });
ck('rescue sent and home logged', texts.indexOf('Rook out after Vik.') >= 0 && texts.some(function (t) { return /^Rook brought Vik home\. Relic logged: /.test(t); }), texts);
for (var i = 0; i < 400; i++) { s.hull = 40; s.breach = true; E.advance(s, 1, rng); }
ck('log capped at 250', s.log.length === 250, s.log.length);
ck('crew line about one in four', Math.abs(s.log.filter(function (d) { return d.say; }).length - 62) <= 2);
var r = E.deserialize(E.serialize(s));
ck('log survives save and load', JSON.stringify(r.log) === JSON.stringify(s.log) && r.logSeq === s.logSeq && r.logN === s.logN);
var old = E.newState(); delete old.log; delete old.logN; delete old.logSeq; old.diary = [{ t: 5, text: 'old note' }];
var m = E.deserialize(E.serialize(old));
ck('an older save keeps its diary and starts an empty log', m.log.length === 0 && m.diary.some(function (d) { return d.text === 'old note'; }));
var bad = E.newState(); bad.log = [null, { t: 1 }, { t: 2, text: 'ok', say: ['nobody', 'x'] }]; bad.logSeq = 'junk';
var b = E.deserialize(E.serialize(bad));
ck('junk repaired', b.log.length === 1 && !b.log[0].say && b.logSeq === 0, b.log);
ck('version', E.GAME_VERSION === '0.4.0');
console.log('FAILS ' + fails); process.exit(fails ? 1 : 0);
