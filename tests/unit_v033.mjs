// v0.3.3: Cloudflare Worker (real code, in-memory KV) + sync client rules, with two simulated devices. Run: node tests/unit_v033.mjs
import worker from '../cloud/worker.js';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
const require = createRequire(import.meta.url);
const E = require('../engine.js'), SY = require('../sync.js');
let fails = 0;
const ck = (n, c, x) => { console.log((c ? 'PASS ' : 'FAIL ') + n + (x !== undefined ? ' ' + x : '')); if (!c) fails++; };
const URL0 = 'https://eh-sync.example.workers.dev';

function makeCloud() {
  const kv = new Map(), env = { EH_SAVES: { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
  const cloud = { kv, down: false, puts: 0, fetch: async (url, opt = {}) => {
    if (cloud.down) throw new TypeError('network down');
    if ((opt.method || 'GET') === 'PUT') cloud.puts++;
    const r = await worker.fetch(new Request(url, { method: opt.method || 'GET', headers: opt.headers, body: opt.body }), env);
    return r;
  } };
  return cloud;
}
function device(cloud, name, state) {
  const ls = {}, d = { name, S: state || E.newState(), adopted: [], ls };
  d.sy = SY.create({ E, now: () => d.t || Date.now(), crypto: webcrypto, fetch: (u, o) => cloud.fetch(u, o), defaultUrl: URL0,
    store: { get: k => ls[k] ?? null, set: (k, v) => { ls[k] = v; }, del: k => { delete ls[k]; } },
    getState: () => d.S, adopt: (ns, info) => { d.S = ns; d.adopted.push(info); } });
  return d;
}
const played = (mult, extra) => { const s = E.newState(); s.total.energy = 1000 * mult; s.total.research = 100 * mult; s.res.energy = 5; s.clock = 100 * mult; if (extra) extra(s); return s; };

// ---------- Worker ----------
const key = 'a'.repeat(64), save = JSON.stringify(played(1));
const c0 = makeCloud();
const call = (method, body, k = key, path = '/v1/save') => c0.fetch(URL0 + path, { method, headers: { 'X-EH-Key': k, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
let r = await call('GET'); ck('empty cloud: 404', r.status === 404 && (await r.json()).empty === true);
r = await call('GET', null, 'xyz'); ck('bad key rejected (401)', r.status === 401);
r = await call('GET', null, '', '/nope'); ck('unknown path is 404', r.status === 404);
r = await call('PUT', { save, base: 0, score: 5, v: 4 }); let j = await r.json(); ck('first push creates rev 1', r.status === 200 && j.rev === 1);
r = await call('GET'); j = await r.json(); ck('GET returns what was pushed', r.status === 200 && j.rev === 1 && j.save === save && j.score === 5 && j.v === 4);
r = await call('PUT', { save, base: 0, score: 5, v: 4 }); j = await r.json(); ck('stale base is a 409 that returns the cloud save', r.status === 409 && j.rev === 1 && j.save === save);
const save2 = JSON.stringify(played(2));
r = await call('PUT', { save: save2, base: 1, score: 9, v: 4 }); j = await r.json(); ck('correct base moves to rev 2', r.status === 200 && j.rev === 2);
r = await call('GET', null, key, '/v1/save?prev=1'); j = await r.json(); ck('the replaced save is kept as prev', r.status === 200 && j.save === save && j.rev === 1);
ck('exactly one KV key per player, one write per push', c0.kv.size === 1 && c0.puts === 3);
ck('the stored key is the hash, never a code', [...c0.kv.keys()][0] === 's:' + key);
r = await call('PUT', { save: 'not json', base: 2 }); ck('a non-save body is refused (400)', r.status === 400);
r = await call('PUT', { save: '{"hello":1}', base: 2 }); ck('JSON that is not a save is refused (400)', r.status === 400);
r = await c0.fetch(URL0 + '/v1/save', { method: 'PUT', headers: { 'X-EH-Key': key }, body: '{' }); ck('broken JSON is refused (400)', r.status === 400);
r = await call('PUT', { save: JSON.stringify({ v: 4, pad: 'x'.repeat(1600000) }), base: 2 }); ck('a huge body is refused (413)', r.status === 413);
r = await c0.fetch(URL0 + '/v1/save', { method: 'OPTIONS' }); ck('CORS preflight works', r.status === 204 && r.headers.get('Access-Control-Allow-Origin') === '*' && /X-EH-Key/.test(r.headers.get('Access-Control-Allow-Headers')));
r = await c0.fetch(URL0 + '/v1/save', { method: 'DELETE', headers: { 'X-EH-Key': key } }); ck('DELETE is not allowed (405)', r.status === 405);
r = await worker.fetch(new Request(URL0 + '/v1/save', { headers: { 'X-EH-Key': key } }), {}); ck('missing KV binding gives a clear 500', r.status === 500);
r = await call('GET', null, 'b'.repeat(64)); ck('another key sees nothing', r.status === 404);

// ---------- link codes ----------
const code = SY.newCode(a => webcrypto.getRandomValues(a));
ck('sync codes look right and differ', /^EH-[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/.test(code) && code !== SY.newCode(a => webcrypto.getRandomValues(a)));
const lk = SY.makeLink(URL0, code), pl = SY.parseLink(lk);
ck('link code round-trips (address and code)', pl && pl.url === URL0 && pl.code === code);
ck('junk link codes are refused', !SY.parseLink('hello') && !SY.parseLink('EHL1.@@@') && !SY.parseLink(SY.makeLink('http://evil.example.com', code)) && !SY.parseLink(SY.makeLink(URL0, 'EH-BAD')));
ck('only https (or localhost) addresses are accepted', SY.cleanUrl('https://a.b.workers.dev/') === 'https://a.b.workers.dev' && SY.cleanUrl('http://localhost:8787') === 'http://localhost:8787' && SY.cleanUrl('http://a.com') === '' && SY.cleanUrl('javascript:alert(1)') === '');
ck('a bad address does not set anything up', await (async () => { const d = device(makeCloud(), 'x'); const r = await d.sy.setup('nope'); return r.kind === 'badurl' && !d.sy.cfg(); })());

// ---------- two devices ----------
let cloud = makeCloud();
const phone = device(cloud, 'phone', played(3, s => { s.obs.rings = 2; s.obs.lv = [1, 0]; }));
let res = await phone.sy.setup(URL0);
ck('phone: set up creates the cloud save (rev 1)', res.ok && res.kind === 'pushed' && phone.sy.cfg().rev === 1 && cloud.kv.size === 1);
ck('the code is not in the cloud, only a hash', ![...cloud.kv.keys()].some(k => k.includes(phone.sy.cfg().code)) && ![...cloud.kv.values()].some(v => v.includes(phone.sy.cfg().code)));
const pc = device(cloud, 'pc', E.newState());
res = await pc.sy.link(phone.sy.linkString());
ck('pc: a fresh device linked to the code adopts the phone save', res.kind === 'adopted' && pc.S.obs.rings === 2 && pc.adopted.length === 1 && pc.sy.cfg().rev === 1);
ck('the empty pc save is kept as "other" so nothing is lost', (() => { const o = pc.sy.other(); return o && o.from === 'this device'; })());
// pc plays on, pushes; phone pulls it later
pc.S.total.energy += 5000; pc.S.obs.rings = 3; pc.S.obs.lv.push(0);
res = await pc.sy.sync('auto'); ck('pc pushes its progress (rev 2)', res.kind === 'pushed' && pc.sy.cfg().rev === 2);
res = await phone.sy.sync('open');
ck('phone opens later and takes the newer save', res.kind === 'adopted' && phone.S.obs.rings === 3 && phone.sy.cfg().rev === 2);
res = await phone.sy.sync('auto'); ck('then it just pushes (no conflict, no adopt)', res.kind === 'pushed' && phone.adopted.length === 1 && phone.sy.cfg().rev === 3);
// both play without syncing: more progress wins, loser is kept
phone.S.total.energy += 100; pc.S.total.energy += 900000;
res = await phone.sy.sync('hide'); ck('phone pushes a small change (rev 4)', res.kind === 'pushed');
res = await pc.sy.sync('auto');
ck('pc has far more progress: it wins and pushes over (kept)', res.kind === 'kept' && pc.adopted.length === 1 && pc.sy.other().from === 'cloud', JSON.stringify(res));
res = await phone.sy.sync('open');
ck('phone takes the winner and keeps its own as other', res.kind === 'adopted' && phone.S.total.energy === pc.S.total.energy && phone.sy.other().from === 'this device');
const before = phone.S.total.energy;
ck('swap goes to the other save and back again', phone.sy.swap() && phone.S.total.energy < before && phone.sy.swap() && phone.S.total.energy === before);
phone.S.total.energy += 1;
res = await phone.sy.sync('manual'); ck('after a swap the chosen save is what gets synced', res.ok && res.kind === 'pushed');
// score ties: more station time wins
cloud = makeCloud(); const a = device(cloud, 'a', played(1)), b = device(cloud, 'b', played(1));
await a.sy.setup(URL0); b.sy.link(a.sy.linkString()).then(() => {}); await new Promise(r => setTimeout(r, 30));
ck('equal progress and clock: nothing is thrown away or swapped', b.adopted.length <= 1);
// offline
cloud = makeCloud(); const o = device(cloud, 'o', played(2)); await o.sy.setup(URL0);
cloud.down = true; res = await o.sy.sync('auto');
ck('offline: quiet failure, state untouched, will retry', res.kind === 'offline' && o.sy.status().state === 'offline' && o.S.total.energy === 2000);
cloud.down = false; res = await o.sy.sync('online'); ck('back online: syncs', res.kind === 'pushed');
// newer game version in the cloud is never overwritten
const newer = JSON.stringify(Object.assign(played(9), { v: E.VERSION + 1 }));
const cloudN = makeCloud(); const old = device(cloudN, 'old', played(1)); await old.sy.setup(URL0);
await cloudN.fetch(URL0 + '/v1/save', { method: 'PUT', headers: { 'X-EH-Key': await SY.hashCode(old.sy.cfg().code, webcrypto.subtle) }, body: JSON.stringify({ save: newer, base: 1, score: 99999, v: E.VERSION + 1 }) });
res = await old.sy.sync('open'); ck('a newer-version cloud save is refused, not overwritten', res.kind === 'refused' && old.adopted.length === 0 && JSON.parse(await (await cloudN.fetch(URL0 + '/v1/save', { headers: { 'X-EH-Key': await SY.hashCode(old.sy.cfg().code, webcrypto.subtle) } })).text()).v === E.VERSION + 1);
// a corrupt cloud save does not crash and is replaced
const cloudC = makeCloud(); const cc = device(cloudC, 'cc', played(2)); await cc.sy.setup(URL0);
const kvk = [...cloudC.kv.keys()][0], rec = JSON.parse(cloudC.kv.get(kvk)); rec.save = '{"v":4,"obs":"junk","res":7}'; rec.score = 1e12; rec.rev = 2; cloudC.kv.set(kvk, JSON.stringify(rec));
res = await cc.sy.sync('open'); ck('a junk cloud save is repaired by migrate() and never crashes sync', ['adopted', 'kept'].includes(res.kind) && cc.sy.status().state === 'ok', JSON.stringify([res, cc.sy.status()]));
// wrong code = 404 empty -> pushes a brand new save, never reads someone else's
const stranger = device(cloud, 'stranger', E.newState()); await stranger.sy.link(SY.makeLink(URL0, 'EH-AAAAA-AAAAA-AAAAA-AAAAA'));
ck('a wrong code reaches an empty save and takes nothing from anyone', stranger.adopted.length === 0);
// throttling
cloud = makeCloud(); const th = device(cloud, 'th', played(1)); th.t = 1e12; await th.sy.setup(URL0);
ck('auto sync is due only every 5 minutes', !th.sy.due() && (th.t += 5 * 60 * 1000 - 1, !th.sy.due()) && (th.t += 2, th.sy.due()));
ck('unlinking forgets the code on this device only', (() => { th.sy.unlink(); return !th.sy.cfg() && cloud.kv.size === 1; })());
ck('sync with nothing linked does nothing', (await th.sy.sync('open')).kind === 'unlinked');
console.log(fails ? '\nFAILS ' + fails : '\nall v0.3.3 unit tests pass'); process.exit(fails ? 1 : 0);
