# Event Horizon

A research-station idle game at the edge of a black hole. Installable phone app (PWA): works offline, saves progress on the device.

Part of Static & Smoke. Made for Mason.

## Play / install
Open the Pages link for this repo on your phone, then use the browser menu: **Add to Home Screen** (Chrome on Android: "Install app"). After the first load it runs offline.

Saves live in the browser on that device (upgrading never touches them). **Settings (gear) > Export save** gives you a backup string; **Import** restores it.

## What's in it (v0.3.9)
- Station idle loop: Collectors, Labs, Hydroponics, Faculty research
- Orbit distance: closer = more yield from time dilation, harsher tides
- Expeditions with Pip, Flux, Vik and Rook, fatigue and gear
- First stranding at The Skirt, with a rescue (tether, probe or dive), garbled radio logs and a drift-home fallback
- The Logbook (ship's log, the hole's notes, the Faculty, the other log), and two cats who do nothing
- A living scene: light bent over the top of the hole, a brighter side of the disk, station modules that appear as you build them, probe trails and tether lines, stranded crew dots that redden and slow down, hull-breach sparks, and the cats in a window (tap it)
- Random events with a choice (drifting wreck, micrometeoroid swarm, disk flare, lost trader, a voice on the Skirt channel). Rare, only while you are playing, never a soft-lock. The hole's diary reacts to what you pick
- Faculty experiments: timed projects (measure the hole's spin, image the shadow, ...) that keep running while the app is closed and unlock bigger upgrades
- **Deep tab (v0.3.0, the long game).** Ring Observatory: endless ring tiers that cost research and exotic matter, each drawn around the hole, each a permanent bonus with a diary line, each tunable 8 times for small cheap wins. Open Problems: a branching tree of Faculty puzzles where some answers close others (a build choice), each with a perk and a Faculty line, plus endless "new questions" after five solved. A "Next up" button always points at the closest thing to buy.
- **Quality of life (v0.3.1).** Hold Build, Tune or a module button to keep buying (slow at first, then faster; stops on release, when you can not afford the next one, or if your finger slides off; Ring and Open Problem starts stay single tap). Buy x1 / x10 / Max for modules. "Tune all affordable" on the Deep tab (cheapest first, tune-ups only). Pin a goal with the star on a ring, tune-up or problem and Next up shows its ETA and progress. A quiet ready dot on the Deep tab. A haptic tick on a buy. Collapsible Solved and Tuned sections. "While you were away" also lists what you can now afford. Settings in More: haptics, hold speed, reduced scene, number format.
- **Stats page** (gear > Stats): time played, rings built, problems solved, rescues, expeditions, events answered. Read-only, built from existing state.

## Signals (v0.4.1)
After a fall you pick one of three twists (each with a catch) and optionally a challenge that pays more Echoes. One free reroll. A save that fell before v0.4.1 gets one late twist pick.

## Echoes (v0.4.0)
From ring 5, hold the button on the Deep tab to fall in: start the run over, keep mastery, bonds, relics, places and the diary, and spend Echoes on upgrades that last. Your first five rings cost half on later runs, and cloud sync always keeps the later run.

## Kits and raw run (v0.3.9.3d)
Three kit toggles on the trip card. Raw run packs none: +15% risk, and a stranding's first cleared radio log pays twice a listen-in in research.

## Frame rate
Settings (gear) > Frame rate (60 / 120 / 165 / Max), per device, applies while in use.

## Tutorial (v0.3.9.3)
Vik's tips show one at a time as things come up (`tutorial.js`). On for new players, off for saves from before it. Settings (gear) has the toggle, plus How to play and Show all tips again. A new feature should add its own tip there.

## Updating
Push to `main`. Pages rebuilds in about a minute. Bump `CACHE` in `sw.js` and `GAME_VERSION` in `engine.js` each release so the phone picks the update up (it shows "Update ready, reload"). Saves are never touched by updates; if the save format changes, extend `migrate()` in `engine.js`.

## Layout
- `engine.js` pure game logic (no DOM), `scene.js` the canvas animation, `ui.js` screens, `style.css`, `sw.js` offline worker, `manifest.webmanifest`
- `tests/unit.js`, `tests/unit_v020.js`, `tests/unit_v030.js` and `tests/unit_v031.js` engine checks (`for f in unit unit_v020 unit_v030 unit_v031 unit_v032; do node tests/$f.js; done; node tests/unit_v033.mjs`), `tests/browser_test.py` and `tests/browser_v031.py` phone-size browser runs (real touch holds via CDP; `python3 tests/browser_v031.py`), `tests/pace.js` multi-day pacing model (`node tests/pace.js 90 1 mixed check`), `tests/fixtures/save-v0.3.0.json` (a real v0.3.0 save), `tests/fixtures/save-v0.1.0.json` and `save-v0.2.0.json` real old saves (the second was written by the v0.2.0 engine) used to prove old saves load, `tests/sim.js` pacing bot, `tests/browser_test.py` phone-size browser run (`python3 tests/browser_test.py`, needs Playwright + Chromium; `CHROME=/path` to pick a browser; screenshots land in `tests/shots/`)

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

## Rules for hold-to-buy (v0.3.1)
- The first buy happens on pointerdown, then it repeats (about 0.46 s wait, then 250 ms easing to 70 ms; Slow x1.6, Fast x0.6). The panel is not re-rendered while holding, so the pressed button stays put. The click that follows a pointer press is ignored (only keyboard clicks buy on click), so a tap is never a double-spend.
- Stops on release, cancel, window blur, hidden tab, when `can()` fails (not affordable, ring fully tuned), or when the pointer leaves the button's box. Long-press context menu and text selection are blocked on hold buttons.
- x10 is all-or-nothing; Max buys as many as energy allows. Both apply to modules only.
- Saves: schema v4 adds `pin` (`null`, `{k:'ring'}`, `{k:'micro',id}` or `{k:'op',id}`) and `set` (haptics, hold, lite, fmt, qty, fold). `migrate()` fills and repairs both; a pin that is no longer doable is dropped.

## Cloud sync (v0.3.3)
One save across phone and PC. Optional, off until you set it up in Settings (gear) > Cloud sync. Export/Import still works as before.
- Server: `cloud/worker.js`, a Cloudflare Worker plus one KV namespace (setup steps in `cloud/README.md`). Free plan is plenty.
- Client: `sync.js` (plain logic, all dependencies injected, tested in node). Your sync code is made on the device; only a SHA-256 hash of it reaches the Worker. The **link code** (Worker address plus sync code) is copied to the other device once.
- When: on open, at most every 5 minutes while playing (one KV write each), when the app is hidden, when back online, and on Sync now.
- Conflicts: the device with more total produced (energy + research + supplies + exotic, spending never lowers it) wins; ties go to more station time. The losing save is kept on that device and Settings shows "Swap to the other save" (swap again to go back). The cloud also keeps the save before the latest push (`GET /v1/save?prev=1`).
- Safety: a cloud save from a newer game version is never overwritten by an older app; junk saves go through migrate(); the sync code never lives in the game save or in exports; failures are quiet (the uplink dish turns amber, retries later).
- Tests: `tests/unit_v033.mjs` (Worker with in-memory KV + two simulated devices), `tests/browser_v033.py` (phone and desktop contexts against `tests/dev_worker.mjs`, the real Worker code).

## Version history

- **0.4.2.2** Full screen is a toggle in settings (this device only, off by default), replacing the automatic sideways one. Backup of the previous version: branch `backup-v0.4.2.1`.
- **0.4.2.1** The Descent readability: the dive climbs bottom to top, one set of choices at a time, readable in both themes. Backup of the previous version: branch `backup-v0.4.2`.
- **0.4.2** The Descent: once The Skirt is open, one lead dives a short branching map from the Trips tab (wreck, puzzle, hazard, trader, discovery, a campfire mid-way, a finale, then up to three deeper floors). Own hull bar, Tide Frames soften tides, loot banks from a bag, wreck salvage comes from the trip stock, 8 h cooldown, discovery book in the Log. Logic in `dive.js`. Save schema 9. Tests: `tests/unit_v042.js`, `tests/browser_v042.py`. Backup of the previous version: branch `backup-v0.4.1.2`.
- **0.4.1.2** Salvage: trips bring home Plating, Optics and Cores (each site restocks 1 per 20 min, holds 8). Parts build destination passages, kits, Tide Frames and station gear on the Gear tab, with a next-unlock tracker. Without Frames the hull holds to 5 Rs (I 3.2, II 2.1, III 1.7); away, the station backs out at 25%. A fall drops parts and gear, blueprints make rebuilding half price. The Scoop button is gone; every run starts with one Collector. Save schema 8: a current run keeps its open places, kits and depth. Tests: `tests/unit_v0412.js`, `tests/browser_v0412.py`. Backup of the previous version: branch `backup-v0.4.1.1`.
- **0.4.1.1** Clear Deck (HUD layout only, no new features or balance changes, save unchanged): phone tabs Home / Station / Trips / Gear / Deep / Log; settings, sync, stats and How to play behind the header gear; small uplink dish syncs now; wide screens show build on the left, send and discover on the right. Tests: `tests/browser_v0411.py`. Backup of the previous version: branch `backup-v0.4.1`.
- **0.3.12.2** volume sliders for the Station hum (much louder at the top) and the tune-in notes in More > Settings, this device only; the Diary tab is now "The hole's diary". Tests: `tests/browser_v03122.py`. Backup of the previous version: branch `backup-v0.3.12.1`.
- **0.3.11** Signs of Life part two: ships fly out gold and come home green, with a ring on launch and docking; more cat moods; disk flares and tidal swells (looks and radio lines only, read from the station clock, no save schema change); a quiet Station hum in More, off by default, this device only (`sound.js`). Tests: `tests/unit_v0311.js`, `tests/browser_v0311.py`. Backup of the previous version: branch `backup-v0.3.10`.
- **0.3.9.4** light theme ("dawn"): More > Settings > Theme, Dark (default) or Light, stored per device (`eh_theme_v1`). Scene gets a lavender-to-peach sky; the hole stays black. No save schema change.
- **0.3.10** "Signs of Life" part one: `words.js` builds radio logs from templates (destination, lead, hull, orbit depth, raw run), a 12-part mystery thread ("the other log", kept on the Diary tab), the hole reacts to time away and raw runs in a row, and bonded leads chat on the Station tab. Offline, no save schema change.
- **0.3.9.3e** hotfix: fewer accidental taps on touch screens (a touch that moves or scrolls does nothing; hold buttons wait a moment, quick taps act on release; sliders and the lever move only from the handle), and the Console launch switch sends every free rail at once with its saved trip, lead and kits, naming any it skips. No schema bump. Backup: branch `backup-v0.3.9.3d`.
- **0.3.9.3c** Console add-ons: hold to repair, launch switch with a safety cover, radio tuning dial, vent valve, intercom, night lights, red alert, sonar ping, a cat button, S Pen pressure and hover help. No schema bump (`con`, `oc.vent` added). Backup: branch `backup-v0.3.9.3b`.
- **0.3.9.2** launch rail ladder: rail 3 and up after the Second Launch Rail (research x10 and Strangelets x3 per rung), capped at half the leads plus one (3 rails with 4 leads). Repeat last trip covers every rail. No schema change. Backup of the previous version: branch `backup-v0.3.9.1`.
- **0.3.9.1 "Open Channel"** finished Faculty experiments can be run again at higher levels (dearer, longer, a small softcapped bonus on top of the upgrade), and signals on demand: a Radio card on Trips where one signal turns up every 15-25 min, or press Listen in (10 min cooldown). Tuning in pays 0.3 min of research (less than a trip) and counts for the tune-in streak. A ripple reaches the station when one comes in (soft glow with reduced motion). No schema bump (`xp.lv`, `sig` added). Backup: branch `backup-v0.3.9`.
- **0.3.9 "Hands On"** the Console (Station > Console on phone, left column on PC): a scoop crank (hold or turn; a full charge makes the next overclock up to 50% longer before it stops at 100), an Overclock lever Off / On / Push with a heat dial (replaces the old Overclock card), and an orbit slider with a hull-stress needle (preview only until you press the button; moving in costs the same as single steps, moving out is free). Mouse, touch, pen and keyboard; still dials under reduced motion. No schema bump (`oc.charge`, `oc.bank` added). Backup: branch `backup-v0.3.8.4b`.
- **0.3.3** cloud sync (Cloudflare Worker + KV), link codes, conflict rule with Swap, More > Cloud sync card. No save schema change (sync settings live outside the game save). Backup of the previous version: branch `backup-v0.3.2`.
- **0.3.4** the Cloud sync address field is prefilled with the project Worker, so a new device only needs the link code (or just Create). Backup of the previous version: branch `backup-v0.3.3`.
- **0.3.8** the Workshop: Debris trips bring Scrap, Photon Ring trips bring Lens glass; three endless softcapped lines (Scoop Array, Lens Works, Strange Core) cost a material plus supplies, and each level lets you pick 1 of 3 rolled parts (some with a catch, tags give set bonuses). Run kits (Rations, Probe swarm, Star charts) bought with supplies. Overclock: burn supplies for a 10 min boost, heat meter, optional push past the limit that can breach the hull. Exotic is now shown as **Strangelets** (internal key still `exotic`). Save schema v5 (`res.scrap`, `res.lens`, `ws`, `oc`). Backup of the previous version: branch `backup-v0.3.7.1`.
- **0.3.8.4** resource icons on the top chips and cost lines, a Repeat last trip toggle (off by default; waits while the lead rests, stops on a low hull or reserve) and a tune-in streak readout. Backup: branch `backup-v0.3.8.3`.
  - **0.3.8.4b** hotfix: Repeat last trip saves one plan per launch rail, so double trips both repeat (rail 1 first). Older saves keep their plan as rail 1. Backup: branch `backup-v0.3.8.4`.
- **0.3.8.3** tune-in streaks: clean tune-ins in a row cut time off the running Open Problem (2% of its length per streak step, up to 10% a log and 25% a problem). A miss resets the streak. Backup: branch `backup-v0.3.8.2b`.
- **0.3.8.2b** the lost trader pays supplies that grow with your output (old amounts are the floor). Backup: branch `backup-v0.3.8.2`.
- **0.3.8.2** radio logs: **Tune in** and tap back a 3 to 5 colour sequence (free, retry any time), or auto-decode for half a minute of research. Optional sound, off by default. Backup: branch `backup-v0.3.8.1b`.
- **0.3.8.1b** pop-up event costs (wreck, swarm, voice) follow minutes of current output, old prices as floor; the wreck salvage payout scales with its price. Strangelet trades stay flat. Backup: branch `backup-v0.3.8.1`.
- **0.3.8.1** one scaling pass: rescue prices, run kits, Overclock, Workshop supplies and trip pay follow "minutes of current output" (old prices are the floor); a successful rescue now salvages energy and research; new hull repair kit (supplies, one press, +75% hull). Backup: branch `backup-v0.3.8`.
- **0.3.7.1** scene zoom: mouse wheel zoom + drag pan on PC, pinch + drag on phone, buttons Wide / Hole / Station / Track station / Reset under the scene (More is untouched). Zoom is remembered per device in localStorage (`eh_scene_view_v1`), not in the save. New More > Settings > **Background scene** Full / Slow / Pause (default Full; `eh_scene_bg_v1`) for when the window is open but not focused; a hidden tab always pauses. No save schema change. Backup of the previous version: branch `backup-v0.3.7`.
- **0.3.7** economy fix: retroactive module milestones (each module type doubles its output at 25 / 50 / 100 owned, then every 100: 200, 300...; Collectors, Labs and Hydroponics all get them, computed from the owned count so no save change). Each module card shows its bonus and the next threshold. Ring cost re-tuned (`RING.rBase` 1.6e7, `g1` 1.57) and Open Problem cost growth (`OPC.g1` 1.33, `g2` 1.12); `tests/pace.js` ring 1 check now day 2.5 to 7. Backup of the previous version: branch `backup-v0.3.6.2`.
- **0.3.6.2** the Faculty card no longer says "build a couple of labs" once you have bought upgrades; it says nothing new is on the board and what brings new ideas. Text only. Backup of the previous version: branch `backup-v0.3.6.1`.
- **0.3.6.1** Screen size slider: More > Settings (PC layout only) scales the whole layout from 70% to 140% of the automatic density (the 2K zoom stays the 100% setting). Stored on this device only (not in the save), capped so three columns always fit, Reset returns to auto. No save change. Backup of the previous version: branch `backup-v0.3.6`.
- **0.3.6** milestone flashes and scene overlays: when a ring is built, a problem is solved, a rescue is done, or a new destination or the Deep unlocks, a short banner and a soft glow show on the scene and fade by themselves (no tap, no popup; reduced motion or the calm-scene setting turns it into a plain quiet line). On the wide layout only: orbit radius rings with small labels, a time-dilation readout by the station, and a thin trajectory line for each trip out. No save change. Backup of the previous version: branch `backup-v0.3.5`.
- **0.3.5** widescreen PC layout: on a window 1000 px or wider the game shows three columns (Station + Orbit | scene, Telemetry, Deep, Diary | Trips, Crew, More) with no bottom nav, and switches back to the phone layout when narrow. Denser on big monitors (zoomed out at 1700 px and 2200 px wide). New Telemetry card on the wide layout (production sparklines, hull / orbit / time-dilation gauges, station clock; history is in memory only). A short intro animation on open (never blocks taps, off for reduced motion, `?nointro` skips it). No save change. Backup of the previous version: branch `backup-v0.3.4`.
- **0.3.2** trip rewards shown up front: the plan card lists the expected supplies, exotic and research for the chosen destination and lead (ranges, with the exotic chance on Debris), what scales it (crew loot bonus, Skirt Charts, exotic perks) and what a failed trip pays (about 35%). Each destination chip shows its range too. New `E.tripLoot()`, `tests/unit_v032.js` checks the shown ranges against 400 real trips per destination and lead. No save change (still schema v4). Backup of the previous version: branch `backup-v0.3.1`.
- **0.3.1** quality of life: press-and-hold buying, buy x1/x10/Max, Tune all affordable, pinned goal, quiet ready dot, haptic tick, collapsible sections, away note lists what you can afford, settings in More. Schema v4 (`pin`, `set`), real v0.3.0 save fixture, `tests/unit_v031.js`, `tests/browser_v031.py`. No new game content, pacing unchanged. Backup of the previous version: branch `backup-v0.3.0`.
- **0.3.0** the long game: Deep tab with the Ring Observatory (endless tiers, scene rings, micro-upgrades) and Open Problems (branching, exclusive choices, perks, Faculty lines, endless frontier), Next up button, stats page, schema v3 (`obs`, `op`, `flags.deep`), quiet update note instead of a popup, `tests/pace.js`, real v0.2.0 save fixture. Backup of the previous version: branch `backup-v0.2.0`.
- **0.2.0** living scene (bent light, Doppler disk, station modules, probe trails and tethers, reddening stranded dots, sparks, cats in a window), random events with choices and diary reactions, Faculty experiments with five new bigger upgrades, `migrate()` extended (schema v2, storage key unchanged), service worker now installs with `cache: 'reload'` so an update can never mix old and new files.
- **0.1.0** first build: station loop, orbit, diary, expeditions, first stranding and rescue, offline and saves.

## Roadmap
- **v0.4.0** prestige with Nix and Echoes (TON 618 ending), see the prestige notes above.
- **v0.5.0** automation and Coach "one more play".
- **Later** a short active "Dive" expedition, more destinations, events and experiments.
- **0.3.14.1** a phone on its side (installed app) goes full screen on the first tap, so the camera cutout side is no longer a black bar. Upright is unchanged. No save change. Tests: `tests/browser_v03141.py`. Backup of the previous version: branch `backup-v0.3.14`.
- **0.3.14** Logbook: the Diary tab is now one Logbook. A short ship's log (hand-sent trips, returns, strandings, rescues, rings, hull) with an occasional crew line, the hole's notes in between in its own colour, and separate Faculty and "other log" sections. Older diary entries are kept. No save schema change. Tests: `tests/unit_v0314.js`, `tests/browser_v0314.py`. Backup of the previous version: branch `backup-v0.3.13.2`.
- **0.3.13 "The Bridge" part 1** a layout for the window stretched over 3 screens (Engineering | the window | Comms) or 2 (the window on one, Engineering and Comms on the other, third screen free); More > Settings > The Bridge picks Auto / 2 / 3 / Off and which side the hole is on. `tools/Stretch Bridge.cmd` stretches the window on Windows, as a normal window or full screen. No save change. Backup of the previous version: branch `backup-v0.3.12.3`.
- **0.5.0** Autopilot: the crew relay (off by default). Leads take turns on each rail's saved trip in an order you set, with small order bonuses on relay trips. Repeat and relay trips are logged as one running line per lead and place; unwatched trips never pop up. Save schema 10. Tests: `tests/unit_v050.js`, `tests/browser_v050.py`; `RELAY=1 node tests/pace.js` paces it. Backup of the previous version: branch `backup-v0.4.2.2`.
