# Event Horizon

A research-station idle game at the edge of a black hole. Installable phone app (PWA): works offline, saves progress on the device.

Part of Static & Smoke. Made for Mason.

## Play / install
Open the Pages link for this repo on your phone, then use the browser menu: **Add to Home Screen** (Chrome on Android: "Install app"). After the first load it runs offline.

Saves live in the browser on that device. **More > Export save** gives you a backup string; **Import** restores it.

## What's in it (v0.1.0)
- Station idle loop: Collectors, Labs, Hydroponics, Faculty research
- Orbit distance: closer = more yield from time dilation, harsher tides
- Expeditions with Pip, Flux, Vik and Rook, fatigue and gear
- First stranding at The Skirt, with a rescue (tether, probe or dive), garbled radio logs and a drift-home fallback
- The hole's diary, and two cats who do nothing

## Updating
Push to `main`. Pages rebuilds in about a minute. Bump `CACHE` in `sw.js` and `GAME_VERSION` in `engine.js` each release so the phone picks the update up (it shows "Update ready, reload"). Saves are never touched by updates; if the save format changes, extend `migrate()` in `engine.js`.

## Layout
- `engine.js` pure game logic (no DOM), `ui.js` screens, `style.css`, `sw.js` offline worker, `manifest.webmanifest`
- `tests/unit.js` engine checks (`node tests/unit.js`), `tests/sim.js` pacing bot, `tests/browser_test.py` phone-size browser run (needs Playwright + Chrome; edit its paths)

## Version history
- **0.1.0** first build: station loop, orbit, diary, expeditions, first stranding and rescue, offline and saves.

## Next
Prestige (Nix, TON 618 ending), Echoes, Coach "one more play", automation, more destinations, an endgame sink for spare research and exotic.
