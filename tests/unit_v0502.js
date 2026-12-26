// v0.5.0.2: a v0.5.0.1 save loads safely, saved run lengths survive, the dive summary names floors and hull.
// The old save in fixtures/ was written by the v0.5.0.1 engine, in the middle of a dive, with a long run saved on the rail.
const fs = require('fs'), path = require('path');
const E = require('../engine.js');
let bad = 0; const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + (x === undefined ? '' : JSON.stringify(x)))); if (!c) bad++; };
const raw = fs.readFileSync(path.join(__dirname, 'fixtures', 'dive-v0.5.0.1.json'), 'utf8');
const was = JSON.parse(raw), s = E.deserialize(raw);
ck('old save loads', !!s);
ck('saved run length kept', s.auto.plans[0].len === 2, s.auto.plans[0]);
ck('dive kept', JSON.stringify(s.dive.cur) === JSON.stringify(was.dive.cur));
ck('resources, crew and log kept', s.res.research === was.res.research && s.crew.rook.status === 'away' && s.log.length === was.log.length);
ck('same schema, so sync with the older copy still works', s.v === was.v);
s.auto.plans[0].len = 9; ck('junk length becomes short', E.deserialize(E.serialize(s)).auto.plans[0].len === 0);
let n = 0; const d = E.deserialize(raw);
while (d.dive.cur && n++ < 40) {
  const r = d.dive.cur;
  if (r.phase === 'map') E.diveEnter(d, E.diveReach(d)[0]);
  else if (r.phase === 'node') E.diveChoose(d, E.diveChoices(d).filter(c => c.can)[0].id);
  else if (r.floor < 1) E.diveDeeper(d);
  else E.diveBank(d);
}
ck('summary: steps, deep floor, hull', /6 steps \+ finale \+ 1 deep, hull \d+\.$/.test(d.dive.last), d.dive.last);
ck('summary goes in the log', d.log.some(e => e.text === d.dive.last));
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
