/* Event Horizon cloud sync: a tiny Cloudflare Worker + one KV namespace.
 * The app never sends your sync code. It sends a SHA-256 hash of it (X-EH-Key), and that hash is the only thing used as the storage key.
 *   GET  /v1/save            -> 200 { rev, at, v, score, save }   or 404 { empty: true }
 *   GET  /v1/save?prev=1     -> the save that was replaced by the latest push (a safety net), same shape
 *   PUT  /v1/save  { save, base, score, v }
 *        base = the rev the client last synced from (0 for a first push)
 *        -> 200 { rev, at }   when base matches (or nothing is stored yet and base is 0)
 *        -> 409 { rev, at, v, score, save }  when someone pushed in between (the client decides who wins, then pushes again with base = that rev)
 * One KV write per push (current + previous live in the same value). Free plan: 1000 writes a day, so the app pushes at most every 5 minutes.
 * Bindings needed: KV namespace bound as EH_SAVES. Optional variable ALLOW_ORIGIN (default *). */
var MAX_BYTES = 1500000;

function cors(env) {
  return {
    'Access-Control-Allow-Origin': (env && env.ALLOW_ORIGIN) || '*',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-EH-Key',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store'
  };
}
function json(env, status, obj) {
  var h = cors(env); h['Content-Type'] = 'application/json';
  return new Response(JSON.stringify(obj), { status: status, headers: h });
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
    var url = new URL(req.url);
    if (url.pathname !== '/v1/save') return json(env, 404, { error: 'not found' });
    if (!env || !env.EH_SAVES) return json(env, 500, { error: 'KV namespace EH_SAVES is not bound' });
    var key = (req.headers.get('X-EH-Key') || '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(key)) return json(env, 401, { error: 'bad key' });
    var kvKey = 's:' + key;
    var raw = await env.EH_SAVES.get(kvKey), rec = null;
    if (raw) { try { rec = JSON.parse(raw); } catch (e) { rec = null; } }

    if (req.method === 'GET') {
      if (!rec) return json(env, 404, { empty: true });
      if (url.searchParams.get('prev')) {
        if (!rec.prev) return json(env, 404, { empty: true });
        return json(env, 200, { rev: rec.prev.rev, at: rec.prev.at, v: rec.prev.v, score: rec.prev.score, save: rec.prev.save });
      }
      return json(env, 200, { rev: rec.rev, at: rec.at, v: rec.v, score: rec.score, save: rec.save });
    }

    if (req.method === 'PUT') {
      var text = await req.text();
      if (text.length > MAX_BYTES) return json(env, 413, { error: 'too big' });
      var body;
      try { body = JSON.parse(text); } catch (e) { return json(env, 400, { error: 'bad json' }); }
      if (!body || typeof body.save !== 'string' || !body.save.length || typeof body.base !== 'number' || body.base < 0) return json(env, 400, { error: 'bad body' });
      try { var chk = JSON.parse(body.save); if (!chk || typeof chk !== 'object' || typeof chk.v !== 'number') throw 0; } catch (e) { return json(env, 400, { error: 'not a save' }); }
      var curRev = rec ? rec.rev : 0;
      if (body.base !== curRev) return json(env, 409, { rev: rec.rev, at: rec.at, v: rec.v, score: rec.score, save: rec.save });
      var now = Date.now();
      var next = { rev: curRev + 1, at: now, v: typeof body.v === 'number' ? body.v : chk.v, score: typeof body.score === 'number' ? body.score : 0, save: body.save };
      if (rec) next.prev = { rev: rec.rev, at: rec.at, v: rec.v, score: rec.score, save: rec.save };
      await env.EH_SAVES.put(kvKey, JSON.stringify(next));
      return json(env, 200, { rev: next.rev, at: next.at });
    }
    return json(env, 405, { error: 'method not allowed' });
  }
};
