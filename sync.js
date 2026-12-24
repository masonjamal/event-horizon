/* Event Horizon cloud sync (client). Plain logic with everything injected, so it runs the same in the browser and in node tests.
 * Rules: the higher run number (falls) wins, then more total progress, the other save is kept on that device (one "Swap" away), a newer game version is never overwritten. */
(function (root) {
  'use strict';
  var LS = 'eh_sync_v1', OTHER = 'eh_sync_other_v1', MIN_GAP = 5 * 60 * 1000;

  function score(s) {                                   // "more progress" = more stuff produced over the whole game (spending never lowers it)
    var t = (s && s.total) || {}, x = 0;
    ['energy', 'research', 'supplies', 'exotic'].forEach(function (k) { x += +t[k] || 0; });
    return isFinite(x) ? x : 0;
  }
  function run(s) { var n = s && s.meta && +s.meta.runs; return n > 0 ? n : 0; }      // v0.4.0: times fallen in
  function b64(t) { return (typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(t))) : Buffer.from(t, 'utf8').toString('base64')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64(t) {
    t = t.replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '=';
    return typeof atob === 'function' ? decodeURIComponent(escape(atob(t))) : Buffer.from(t, 'base64').toString('utf8');
  }
  function makeLink(url, code) { return 'EHL1.' + b64(JSON.stringify({ u: url, c: code })); }
  function parseLink(str) {
    try {
      str = String(str || '').trim();
      if (str.indexOf('EHL1.') !== 0) return null;
      var o = JSON.parse(unb64(str.slice(5)));
      if (!o || typeof o.u !== 'string' || typeof o.c !== 'string' || !cleanUrl(o.u) || !/^EH-[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/.test(o.c)) return null;
      return { url: cleanUrl(o.u), code: o.c };
    } catch (e) { return null; }
  }
  function cleanUrl(u) {
    u = String(u || '').trim().replace(/\/+$/, '');
    return /^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u) ? u : '';
  }
  var ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';        // Crockford base32: no I L O U
  function newCode(getRandom) {
    var a = new Uint8Array(20); getRandom(a);
    var s = ''; for (var i = 0; i < 20; i++) s += ALPHA[a[i] & 31];
    return 'EH-' + s.slice(0, 5) + '-' + s.slice(5, 10) + '-' + s.slice(10, 15) + '-' + s.slice(15, 20);
  }
  async function hashCode(code, subtle) {
    var buf = await subtle.digest('SHA-256', new TextEncoder().encode('event-horizon:' + code));
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('');
  }

  // env: { E, store:{get,set,del}, fetch, now(), getState(), adopt(state, info), crypto, defaultUrl }
  function create(env) {
    var E = env.E, st = { state: 'idle', at: 0, msg: '' }, busy = false, lastTry = 0;
    function load() { try { var o = JSON.parse(env.store.get(LS) || 'null'); return o && o.code && o.url ? o : null; } catch (e) { return null; } }
    function put(c) { env.store.set(LS, JSON.stringify(c)); }
    function setSt(state, msg) { st = { state: state, at: env.now(), msg: msg || '' }; }
    function stash(stateStr, from, sc) { env.store.set(OTHER, JSON.stringify({ save: stateStr, from: from, at: env.now(), score: sc })); }

    async function call(cfg, method, body, query) {
      var key = await hashCode(cfg.code, env.crypto.subtle);
      var res = await env.fetch(cfg.url + '/v1/save' + (query || ''), { method: method, headers: { 'X-EH-Key': key, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, keepalive: !!body && body.save.length < 60000 });
      var data = null; try { data = await res.json(); } catch (e) {}
      return { status: res.status, data: data };
    }

    async function sync(reason) {
      var cfg = load();
      if (!cfg) return { ok: false, kind: 'unlinked' };
      if (busy) return { ok: false, kind: 'busy' };
      busy = true; lastTry = env.now(); setSt('syncing');
      try {
        var local = env.getState(), body = { save: E.serialize(local), base: cfg.rev || 0, score: score(local), v: E.VERSION };
        var r = await call(cfg, 'PUT', body);
        if (r.status === 200 && r.data) { cfg.rev = r.data.rev; cfg.at = env.now(); put(cfg); setSt('ok'); return { ok: true, kind: 'pushed', rev: cfg.rev }; }
        if (r.status === 409 && r.data) {
          var rm = r.data;
          if (rm.v > E.VERSION) { setSt('refused', 'The cloud save is from a newer game version. Update this device first.'); return { ok: false, kind: 'refused' }; }
          var rs = E.deserialize(rm.save), ls = score(local), rsc = rs ? score(rs) : -1;
          var cur = env.getState();      // may have changed while we waited (a fall)
          if (cur !== local) { local = cur; ls = score(local); body.save = E.serialize(local); }
          // A later run always beats an earlier one, however much the earlier one produced. Progress only decides within a run.
          var remoteWins = rs && (run(rs) !== run(local) ? run(rs) > run(local) : rsc > ls || (rsc === ls && (rs.clock || 0) > (local.clock || 0)));
          if (remoteWins) {
            stash(body.save, 'this device', ls);
            cfg.rev = rm.rev; cfg.at = env.now(); put(cfg); setSt('ok');
            env.adopt(rs, { kind: 'cloud', score: rsc, other: ls });
            return { ok: true, kind: 'adopted', rev: rm.rev };
          }
          stash(rm.save, 'cloud', rsc);
          var r2 = await call(cfg, 'PUT', { save: body.save, base: rm.rev, score: ls, v: E.VERSION });
          if (r2.status === 200 && r2.data) { cfg.rev = r2.data.rev; cfg.at = env.now(); put(cfg); setSt('ok'); return { ok: true, kind: 'kept', rev: cfg.rev, other: rsc }; }
          setSt('error', 'Could not finish the sync. It will retry.'); return { ok: false, kind: 'error' };
        }
        if (r.status === 401) { setSt('error', 'The sync code was not accepted.'); return { ok: false, kind: 'error' }; }
        setSt('error', 'Cloud sync answered with an error (' + r.status + '). It will retry.');
        return { ok: false, kind: 'error' };
      } catch (e) {
        setSt('offline', 'Offline. It will sync when it can.'); return { ok: false, kind: 'offline' };
      } finally { busy = false; }
    }

    return {
      cfg: load, status: function () { return st; }, busy: function () { return busy; },
      due: function () { return !!load() && !busy && env.now() - lastTry >= MIN_GAP; },
      setup: function (url) {
        url = cleanUrl(url || env.defaultUrl);
        if (!url) return Promise.resolve({ ok: false, kind: 'badurl' });
        put({ url: url, code: newCode(function (a) { env.crypto.getRandomValues(a); }), rev: 0, at: 0 });
        return sync('setup');
      },
      link: function (str) {
        var p = parseLink(str);
        if (!p) return Promise.resolve({ ok: false, kind: 'badlink' });
        put({ url: p.url, code: p.code, rev: 0, at: 0 });
        return sync('link');
      },
      linkString: function () { var c = load(); return c ? makeLink(c.url, c.code) : ''; },
      unlink: function () { env.store.del(LS); setSt('idle'); },
      other: function () {                              // never offers a save from before a fall you have since made
        try {
          var o = JSON.parse(env.store.get(OTHER) || 'null');
          if (o && run(JSON.parse(o.save)) < run(env.getState())) return null;
          return o;
        } catch (e) { return null; }
      },
      swap: function () {                                // take the other save; the current one becomes the "other" so it can be swapped back
        var o = this.other(); if (!o) return false;
        var ns = E.deserialize(o.save); if (!ns) return false;
        var cur = env.getState(); stash(E.serialize(cur), 'this device', score(cur));
        env.adopt(ns, { kind: 'swap', score: score(ns), other: score(cur) });
        return true;
      },
      sync: sync
    };
  }

  var api = { create: create, score: score, run: run, makeLink: makeLink, parseLink: parseLink, cleanUrl: cleanUrl, newCode: newCode, hashCode: hashCode, MIN_GAP: MIN_GAP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EHSync = api;
})(typeof window !== 'undefined' ? window : globalThis);
