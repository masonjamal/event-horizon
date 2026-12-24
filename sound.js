/* Event Horizon - station hum (v0.3.11). A few soft low tones made in the browser, no audio files.
 * Off by default, chosen per device (localStorage, never the save). Silent while the tab is hidden. */
(function (root) {
  'use strict';
  var KEY = 'eh_hum_v1', VKEY = 'eh_hum_vol_v1', LEVEL = 0.05, DEF = 30;   // DEF% = the loudness before v0.3.12.2
  // [frequency Hz, loudness]. The upper two are there because phone speakers can't play the low ones.
  var TONES = [[55, 0.5], [82.4, 0.32], [110.4, 0.22], [165.2, 0.09]];
  var MKEY = 'eh_mute_bg_v1';      // v0.3.13.1: mute while the window is not the one in front. This device only.
  var away = false;
  var ctx = null, master = null, hi = null, wx = null, stopT = 0, waiting = false;
  function pref() { try { return root.localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function muteBg() { try { return root.localStorage.getItem(MKEY) === '1'; } catch (e) { return false; } }
  function muted() { return muteBg() && (away || document.hidden); }
  function setMuteBg(on) { try { root.localStorage.setItem(MKEY, on ? '1' : '0'); } catch (e) {} if (muted()) stop(true); else play(); }
  function vol() { try { var v = root.localStorage.getItem(VKEY), n = +v; return v === null || !isFinite(n) ? DEF : Math.max(0, Math.min(100, n)); } catch (e) { return DEF; } }
  // Squared, so the slider feels even to the ear. 100% is about 11x the old level and still below clipping.
  function gain() { var k = vol() / DEF; return Math.max(0.0001, LEVEL * k * k); }
  function setVol(v) {
    try { root.localStorage.setItem(VKEY, String(v)); } catch (e) {}
    if (ctx && pref() && !document.hidden && !muted()) { try { fade(gain(), 0.2); } catch (e) {} }
  }
  function build() {
    var AC = root.AudioContext || root.webkitAudioContext; if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.0001; master.connect(ctx.destination);
    var breathe = ctx.createGain(); breathe.gain.value = 1; breathe.connect(master);
    hi = ctx.createGain(); hi.gain.value = 1; hi.connect(breathe);
    TONES.forEach(function (t, i) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = t[0]; g.gain.value = t[1];
      o.connect(g); g.connect(i < 2 ? breathe : hi); o.start();
    });
    var lfo = ctx.createOscillator(), depth = ctx.createGain();      // a slow swell in loudness
    lfo.frequency.value = 0.07; depth.gain.value = 0.18; lfo.connect(depth); depth.connect(breathe.gain); lfo.start();
    return true;
  }
  function fade(to, secs) { var t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(to, t, secs / 3); }
  function play() {
    if (!pref() || document.hidden || muted()) return;
    try {
      if (!ctx && !build()) return;
      clearTimeout(stopT);
      if (ctx.state === 'suspended') ctx.resume();
      fade(gain(), 1.5);
    } catch (e) {}
  }
  function stop(now) {
    if (!ctx) return;
    try {
      clearTimeout(stopT);
      if (now) { ctx.suspend(); return; }
      fade(0.0001, 0.4); stopT = setTimeout(function () { ctx.suspend(); }, 600);
    } catch (e) {}
  }
  // Browsers only allow sound after a tap or key, so a remembered "on" waits for the first one.
  function arm() {
    if (waiting) return; waiting = true;
    var go = function () { waiting = false; document.removeEventListener('pointerup', go, true); document.removeEventListener('keydown', go, true); play(); };
    document.addEventListener('pointerup', go, true); document.addEventListener('keydown', go, true);
  }
  function set(on) {
    try { root.localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
    if (on) play(); else stop(false);
  }
  // Space weather brightens the hum a little.
  function weather(w) {
    var k = w ? w.kind : null;
    if (!ctx || k === wx) return;
    wx = k;
    try { hi.gain.setTargetAtTime(k === 'flare' ? 1.9 : k === 'swell' ? 1.5 : 1, ctx.currentTime, 2); } catch (e) {}
  }
  function init() {
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(true); else if (pref()) { play(); arm(); } });
    root.addEventListener('blur', function () { away = true; if (muteBg()) stop(true); });
    root.addEventListener('focus', function () { away = false; if (muteBg() && pref()) { play(); arm(); } });
    if (pref()) arm();
  }
  root.EHHum = { muteBg: muteBg, muted: muted, setMuteBg: setMuteBg, pref: pref, set: set, vol: vol, setVol: setVol, init: init, weather: weather, get state() { return ctx ? ctx.state : 'none'; }, get level() { return master ? master.gain.value : 0; } };
})(window);
