# Event Horizon

A research-station idle game at the edge of a black hole. Installable phone app (PWA): works offline, saves progress on the device.

Part of Static & Smoke. Made for Mason.

## Play / install
Open the Pages link for this repo on your phone, then use the browser menu: **Add to Home Screen** (Chrome on Android: "Install app"). After the first load it runs offline.

Saves live in the browser on that device (upgrading never touches them). **More > Export save** gives you a backup string; **Import** restores it.

## What's in it (v0.3.0)
- Station idle loop: Collectors, Labs, Hydroponics, Faculty research
- Orbit distance: closer = more yield from time dilation, harsher tides
- Expeditions with Pip, Flux, Vik and Rook, fatigue and gear
- First stranding at The Skirt, with a rescue (tether, probe or dive), garbled radio logs and a drift-home fallback
- The hole's diary, and two cats who do nothing
- A living scene: light bent over the top of the hole, a brighter side of the disk, station modules that appear as you build them, probe trails and tether lines, stranded crew dots that redden and slow down, hull-breach sparks, and the cats in a window (tap it)
- Random events with a choice (drifting wreck, micrometeoroid swarm, disk flare, lost trader, a voice on the Skirt channel). Rare, only while you are playing, never a soft-lock. The hole's diary reacts to what you pick
- Faculty experiments: timed projects (measure the hole's spin, image the shadow, ...) that keep running while the app is closed and unlock bigger upgrades
- **Deep tab (v0.3.0, the long game).** Ring Observatory: endless ring tiers that cost research and exotic matter, each drawn around the hole, each a permanent bonus with a diary line, each tunable 8 times for small cheap wins. Open Problems: a branching tree of Faculty puzzles where some answers close others (a build choice), each with a perk and a Faculty line, plus endless "new questions" after five solved. A "Next up" button always points at the closest thing to buy.
- **Stats page** (More > Stats): time played, rings built, problems solved, rescues, expeditions, events answered. Read-only, built from existing state.

## Updating
Push to `main`. Pages rebuilds in about a minute. Bump `CACHE` in `sw.js` and `GAME_VERSION` in `engine.js` each release so the phone picks the update up (it shows "Update ready, reload"). Saves are never touched by updates; if the save format changes, extend `migrate()` in `engine.js`.

## Layout
- `engine.js` pure game logic (no DOM), `scene.js` the canvas animation, `ui.js` screens, `style.css`, `sw.js` offline worker, `manifest.webmanifest`
- `tests/unit.js`, `tests/unit_v020.js` and `tests/unit_v030.js` engine checks (`for f in unit unit_v020 unit_v030; do node tests/$f.js; done`), `tests/pace.js` multi-day pacing model (`node tests/pace.js 90 1 mixed check`), `tests/fixtures/save-v0.1.0.json` and `save-v0.2.0.json` real old saves (the second was written by the v0.2.0 engine) used to prove old saves load, `tests/sim.js` pacing bot, `tests/browser_test.py` phone-size browser run (`python3 tests/browser_test.py`, needs Playwright + Chromium; `CHROME=/path` to pick a browser; screenshots land in `tests/shots/`)

## Rules for events and experiments
- Random events only count down and fire during live play. Time with the app closed never builds up an event, and a pending one drifts away (no penalty) on its own.
- Every event has a free choice. Event damage never takes the hull below 25% and never changes crew status, so nothing can soft-lock a save.
- Experiments run on the station clock, so offline catch-up finishes them (offline progress is capped at 12 h).
- Battery: the scene paints its heavy layer once, draws moving parts from a timer (24 fps, slower when idle, paused when hidden) and respects reduced motion (one calm picture per second).

## Rules for the long game (v0.3.0)
- No popups: rings, tune-ups and problems only toast quietly and write a diary line. The update note is a diary line too.
- Pacing target for a casual player (two sessions a day, offline capped at 12 h): first ring about day 4, ring 5 about day 16, ring 10 about day 48, and it never walls. Problems run on the station clock, so they finish while the app is closed. Re-tune from play with `node tests/pace.js` (constants: `RING`, `OPC`, `OP`, `FRONTIER` at the top of the v0.3.0 section of `engine.js`).
- Big numbers: every cost is clamped to 1e300. Ring cost growth eases from x1.38 to x1.2 after tier 18, bonus points are softcapped, problem cost growth eases after six answers. Tier 200 is about 1e30.
- Prestige notes (v0.4.0): decide what resets (rings, tune levels, resources) and what is kept (Open Problems perks, roguelike style, plus Echoes in `state.meta`). Past about 1e250 plan for log-space or a Decimal type. Perks are plain `fx` keys on `OP`, easy to carry across runs.

## Version history
- **0.3.0** the long game: Deep tab with the Ring Observatory (endless tiers, scene rings, micro-upgrades) and Open Problems (branching, exclusive choices, perks, Faculty lines, endless frontier), Next up button, stats page, schema v3 (`obs`, `op`, `flags.deep`), quiet update note instead of a popup, `tests/pace.js`, real v0.2.0 save fixture. Backup of the previous version: branch `backup-v0.2.0`.
- **0.2.0** living scene (bent light, Doppler disk, station modules, probe trails and tethers, reddening stranded dots, sparks, cats in a window), random events with choices and diary reactions, Faculty experiments with five new bigger upgrades, `migrate()` extended (schema v2, storage key unchanged), service worker now installs with `cache: 'reload'` so an update can never mix old and new files.
- **0.1.0** first build: station loop, orbit, diary, expeditions, first stranding and rescue, offline and saves.

## Roadmap
- **v0.4.0** prestige with Nix and Echoes (TON 618 ending), see the prestige notes above.
- **v0.5.0** automation and Coach "one more play".
- **Later** a short active "Dive" expedition, more destinations, events and experiments.
