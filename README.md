# Event Horizon

A research-station idle game at the edge of a black hole. Installable phone app (PWA): works offline, saves progress on the device.

Part of Static & Smoke. Made for Mason.

## Play / install
Open the Pages link for this repo on your phone, then use the browser menu: **Add to Home Screen** (Chrome on Android: "Install app"). After the first load it runs offline.

Saves live in the browser on that device (upgrading never touches them). **More > Export save** gives you a backup string; **Import** restores it.

## What's in it (v0.2.0)
- Station idle loop: Collectors, Labs, Hydroponics, Faculty research
- Orbit distance: closer = more yield from time dilation, harsher tides
- Expeditions with Pip, Flux, Vik and Rook, fatigue and gear
- First stranding at The Skirt, with a rescue (tether, probe or dive), garbled radio logs and a drift-home fallback
- The hole's diary, and two cats who do nothing
- A living scene: light bent over the top of the hole, a brighter side of the disk, station modules that appear as you build them, probe trails and tether lines, stranded crew dots that redden and slow down, hull-breach sparks, and the cats in a window (tap it)
- Random events with a choice (drifting wreck, micrometeoroid swarm, disk flare, lost trader, a voice on the Skirt channel). Rare, only while you are playing, never a soft-lock. The hole's diary reacts to what you pick
- Faculty experiments: timed projects (measure the hole's spin, image the shadow, ...) that keep running while the app is closed and unlock bigger upgrades

## Updating
Push to `main`. Pages rebuilds in about a minute. Bump `CACHE` in `sw.js` and `GAME_VERSION` in `engine.js` each release so the phone picks the update up (it shows "Update ready, reload"). Saves are never touched by updates; if the save format changes, extend `migrate()` in `engine.js`.

## Layout
- `engine.js` pure game logic (no DOM), `scene.js` the canvas animation, `ui.js` screens, `style.css`, `sw.js` offline worker, `manifest.webmanifest`
- `tests/unit.js` and `tests/unit_v020.js` engine checks (`node tests/unit.js && node tests/unit_v020.js`), `tests/fixtures/save-v0.1.0.json` a real v0.1.0 save used to prove old saves load, `tests/sim.js` pacing bot, `tests/browser_test.py` phone-size browser run (`python3 tests/browser_test.py`, needs Playwright + Chromium; `CHROME=/path` to pick a browser; screenshots land in `tests/shots/`)

## Rules for events and experiments
- Random events only count down and fire during live play. Time with the app closed never builds up an event, and a pending one drifts away (no penalty) on its own.
- Every event has a free choice. Event damage never takes the hull below 25% and never changes crew status, so nothing can soft-lock a save.
- Experiments run on the station clock, so offline catch-up finishes them (offline progress is capped at 12 h).
- Battery: the scene paints its heavy layer once, draws moving parts from a timer (24 fps, slower when idle, paused when hidden) and respects reduced motion (one calm picture per second).

## Version history
- **0.2.0** living scene (bent light, Doppler disk, station modules, probe trails and tethers, reddening stranded dots, sparks, cats in a window), random events with choices and diary reactions, Faculty experiments with five new bigger upgrades, `migrate()` extended (schema v2, storage key unchanged), service worker now installs with `cache: 'reload'` so an update can never mix old and new files.
- **0.1.0** first build: station loop, orbit, diary, expeditions, first stranding and rescue, offline and saves.

## Next
Prestige (Nix, TON 618 ending), Echoes, Coach "one more play", automation, more destinations, more events and experiments, a real endgame sink for spare research and exotic.
