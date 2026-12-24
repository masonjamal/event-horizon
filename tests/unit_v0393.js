// v0.3.9.3b: tutorial tips.
var E = require('../engine.js'), T = require('../tutorial.js'), fs = require('fs');
var fails = 0; function ck(n, c) { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; }
var s = E.newState();
ck('new player has tips on, welcome first', s.set.tut === true && T.current(s, E).id === 'welcome');
s.tut.seen.welcome = true;
ck('nothing until there is something to say', T.current(s, E) === null);
s.total.energy = 12; ck('collector tip', T.current(s, E).id === 'collector');
s.bld.collector = 3; ck('done tips skip to lab', T.current(s, E).id === 'lab');
s.strand.push({ id: 1 }); ck('stranded comes first', T.current(s, E).id === 'stranded'); s.strand = [];
s.set.tut = false; ck('off means silent', T.current(s, E) === null);
['0.1.0', '0.2.0', '0.3.0'].forEach(function (v) {
  var m = E.deserialize(fs.readFileSync(__dirname + '/fixtures/save-v' + v + '.json', 'utf8'));
  ck(v + ' save: tips off', m && m.set.tut === false && T.current(m, E) === null);
});
var old = E.newState(); delete old.set.tut; delete old.tut;
var m = E.deserialize(E.serialize(old)); ck('pre-tutorial save: off', m.set.tut === false && !!m.tut.seen);
var n = E.newState(); n.tut.seen.welcome = true; var r = E.deserialize(E.serialize(n));
ck('on and dismissed both survive reload', r.set.tut === true && r.tut.seen.welcome === true);
var full = E.newState(); full.log.push({ t: 0, text: 'x' }); Object.assign(full.flags, { signal: true, firstStrand: true, xpIntro: true, deep: true }); full.trips.debris = 1;
ck('guide hides later systems, then shows them', T.guide(E.newState(), E).length === 5 && T.guide(full, E).length === 12);
process.exit(fails ? 1 : 0);
