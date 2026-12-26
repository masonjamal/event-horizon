/* Event Horizon - tutorial: Vik's tips (one at a time, only when they matter) and the How to play page.
 * Pure data and logic (no DOM). Tips read the save and never change it; ui.js records what was dismissed in state.tut.seen. */
(function (root) {
  'use strict';
  // Order = priority: urgent things first, then the order a new player meets them.
  // when = the tip is relevant now. done = the player already did it, so do not say it.
  var TIPS = [
    { id: 'breach', title: 'Hull breach', when: function (s) { return s.breach; },
      text: 'Production is at 30% until the hull is back to 30. Supplies repair it on their own. Patch the hull under Station, then Controls, or back off a step.' },
    { id: 'alert', title: 'An alert', when: function (s) { return !!s.al.cur; },
      text: 'A station needs a hand, Command. Press the orange button on that station (on the Station tab under Controls, or Engineering on a wide screen) for a small bonus. Miss it and nothing happens.' },
    { id: 'stranded', title: 'Someone is stranded', when: function (s) { return s.strand.length > 0; },
      text: 'Go to Trips and send a rescuer. Tune in the radio logs first: it lowers the risk. Nobody is lost for good, they drift home eventually.' },
    { id: 'tides', title: 'Past the rating', when: function (s, E) { return E.overLv(s) > 0; },
      text: 'At this depth the tides beat every repair. Back off, or build a Tide Frame on the Gear tab. Holding Repair only buys time.' },
    { id: 'salvage', title: 'Salvage', when: function (s) { return s.sal.parts.plating + s.sal.parts.optics + s.sal.parts.cores > 0; }, done: function (s) { return !!s.flags.firstSalvage; },
      text: 'Trips bring parts home: Plating, Optics and Cores. Spend them on the Gear tab to open places, unlock kits, fit station gear and hold the hull deeper. Track picks what you are saving for.' },
    { id: 'dive', title: 'The Descent', when: function (s, E) { return E.diveOpen(s); }, done: function (s) { return s.dive.n > 0; },
      text: 'The Skirt is open, so there is a way down. Pick a lead on the Trips tab and dive. Take your time, the dive waits. Nobody dies down there.' },
    { id: 'deck', title: 'New layout', when: function (s) { return !!s.flags.signal; },
      text: 'Home shows only what is ready. Orbit is under Station, Controls. The Workshop is in Gear. Settings, stats and How to play are behind the gear at the top, next to the uplink dish (tap it to sync).' },
    { id: 'fall', title: 'All the way down', when: function (s) { return s.obs.rings >= 5 && !s.meta.runs; },
      text: 'Five rings is enough to fall in on purpose. The Deep tab shows what you keep, what resets and how many Echoes you would get. No rush: waiting earns more.' },
    { id: 'runsignal', title: 'A signal per run', when: function (s) { return !!(s.meta.signal || s.meta.chal); },
      text: 'Your signal is on the Deep tab. The twist lasts until you fall again. A challenge pays extra Echoes if you reach ring 5 and fall, and you can drop it any time.' },
    { id: 'welcome', title: 'Welcome aboard', when: function () { return true; }, done: function (s) { return s.bld.collector > 1 || s.bld.lab > 0; },
      text: 'I\'m Vik. This station sits next to a black hole and you keep it growing. You start with one Plasma Collector. It makes energy on its own.' },
    { id: 'collector', title: 'Let it work for you', when: function (s) { return s.total.energy >= 10; }, done: function (s) { return s.bld.collector > 1; },
      text: 'Build more Plasma Collectors. They keep going while the app is closed (up to 12 hours).' },
    { id: 'lab', title: 'Research', when: function (s) { return s.bld.collector >= 3; }, done: function (s) { return s.bld.lab > 0; },
      text: 'Build a Lab Module. Research unlocks upgrades, and new parts of the game. Hold any Build button to keep buying.' },
    { id: 'farm', title: 'Supplies', when: function (s) { return s.bld.lab >= 1; }, done: function (s) { return s.bld.farm > 0; },
      text: 'Build Hydroponics. Supplies repair the hull and pay for trips, so do not skip it.' },
    { id: 'faculty', title: 'The Faculty', when: function (s, E) { return s.bld.lab >= 1 && E.UPGRADE_IDS.some(function (u) { return E.upgradeVisible(s, u); }); }, done: function (s) { return Object.keys(s.upg).length > 0; },
      text: 'They have ideas. Upgrades sit under The Faculty on the Station tab and are paid with research. They last for good.' },
    { id: 'orbit', title: 'How close?', when: function (s) { return s.bld.lab >= 2; }, done: function (s) { return s.orbit > 0; },
      text: 'On the Station tab, under Controls, you can move closer to the hole. Everything produces more, but the tides wear the hull. Backing off is always free.' },
    { id: 'hull', title: 'Watch the hull', when: function (s) { return s.hull < 80; },
      text: 'Repairs use supplies. If the hull keeps dropping, build Hydroponics or back off a step. There is a patch button under Station, then Controls.' },
    { id: 'signal', title: 'A signal', when: function (s) { return !!s.flags.signal; }, done: function (s) { return s.bayBuilt; },
      text: 'Something is out there. Open the Trips tab and build the Launch Bay.' },
    { id: 'trip', title: 'First trip', when: function (s) { return s.bayBuilt; }, done: function (s) { return !!s.flags.firstLaunch; },
      text: 'Pick a destination and a crew lead, then Launch. The card shows the risk and the reward before you commit. Tired crew are riskier, so rotate them.' },
    { id: 'beats', title: 'Calls from the field', when: function (s, E) { return E.beatsWaiting(s); }, done: function (s) { return !!s.flags.firstBeat; },
      text: 'On Trips, a card shows up while someone is out. A right call adds to the haul, a bad one can cost a little. Ignore it and nothing happens. Repeat trips have none.' },
    { id: 'mastery', title: 'Longer runs', when: function (s, E) { return E.DEST_IDS.some(function (d) { return E.destLevel(s, d) > 0; }); },
      text: 'Runs build mastery for each place. It opens longer runs on Trips: more calls on the way and better pay per minute. Repeat stays short. A closer orbit also makes trips quicker.' },
    { id: 'raw', title: 'Kits and raw runs', when: function (s) { return !!s.flags.firstLaunch && s.trips.debris + s.trips.ring + s.trips.skirt >= 2; }, done: function (s) { return !!s.flags.firstRaw; },
      text: 'On Trips, tap the kit icons to pack rations, and probes or charts once built. Raw run packs none: riskier, but a stranded lead\'s first radio log then pays research.' },
    { id: 'thread', title: 'Another station?', when: function (s) { return s.words.thread > 0; },
      text: 'Some radio messages are parts of someone else\'s log. Each one you tune in is kept in the Logbook under The other log, in order.' },
    { id: 'logbook', title: 'Logbook', when: function (s) { return s.log.length > 2; },
      text: 'The Logbook keeps the ship\'s log, with the hole\'s notes in between. The Faculty has its own section there.' },
    { id: 'chatter', title: 'Off duty', when: function (s, E) { return !!E.words.chatter(s, E.CREW_IDS); },
      text: 'When two leads who bonded in a rescue are both home, you can listen in on them on the Station tab.' },
    { id: 'weather', title: 'Space weather', when: function (s, E) { return !!E.words.weather(s); },
      text: 'Disk flares and tidal swells roll through now and then. They change the view and the radio chatter, nothing else. For a quiet station hum, turn on Station hum in Settings (the gear, top right). Volume sliders are there too.' },
    { id: 'event', title: 'Something drifting in', when: function (s) { return !!s.ev.pending; },
      text: 'Tap the banner to look. There is always a free choice, and ignoring it costs nothing.' },
    { id: 'workshop', title: 'Workshop open', when: function (s, E) { return E.wsOpen(s); }, done: function (s) { return !!s.flags.firstWorkshop; },
      text: 'Scrap and Lens glass buy Workshop levels (Gear tab). Each level lets you pick one of three parts. Three with the same tag give a set bonus.' },
    { id: 'posts', title: 'Man the stations', when: function (s, E) { return E.wsOpen(s); }, done: function (s) { return !!s.flags.firstPost; },
      text: 'Post a lead who is home to the Reactor, Labs or Garden for +5% there. They keep the post: it goes dark while they are out and lights again when they are back.' },
    { id: 'power', title: 'Power knobs', when: function (s, E) { return E.wsOpen(s); }, done: function (s) { return !!s.flags.firstPower; },
      text: 'Each station has a power knob. Plus gives it 10% more and takes it from another. Change it whenever you like; it holds while you are away.' },
    { id: 'console2', title: 'New Console controls', when: function (s, E) { return E.wsOpen(s); }, done: function (s) { return !!s.con.used; },
      text: 'On the Console (Station, then Controls): hold to repair, flip the cover and launch every free rail at once, turn the radio dial, ask the intercom, and more. Tap "What do these do?" there, or hover with your pen.' },
    { id: 'experiment', title: 'Experiments', when: function (s) { return !!s.flags.xpIntro; }, done: function (s) { return !!s.flags.firstExperiment; },
      text: 'On the Station tab, under Modules. They take real time, run while the app is closed, and each unlocks a bigger upgrade.' },
    { id: 'repeat', title: 'Skip the clicking', when: function (s) { return !!s.flags.firstLaunch && s.trips.debris + s.trips.ring + s.trips.skirt >= 3; }, done: function (s) { return s.auto.on || s.auto.relay.on; },
      text: 'Repeat last trip (on Trips) sends the same crew again for you. Crew relay, under it, has the leads take turns in your order.' },
    { id: 'bridge', title: 'The Bridge', when: function () { return typeof document !== 'undefined' && document.body.classList.contains('bridge'); },
      text: 'Command, you have the Bridge: Engineering, the window and Comms each get their own space. Change it in Settings, the gear at the top.' },
    { id: 'deep', title: 'The Deep', when: function (s) { return !!s.flags.deep; }, done: function (s) { return s.obs.rings > 0; },
      text: 'The long game. Rings give permanent bonuses. Open Problems give perks, and some choices close others. Next up points at the closest buy.' }
  ];

  function current(s, E) {
    if (!s || !s.set || !s.set.tut) return null;
    var seen = (s.tut && s.tut.seen) || {};
    for (var i = 0; i < TIPS.length; i++) {
      var t = TIPS[i];
      if (seen[t.id] || (t.done && t.done(s, E)) || !t.when(s, E)) continue;
      return t;
    }
    return null;
  }

  // How to play: basics always, later systems only once found (no spoilers).
  function guide(s, E) {
    var g = [
      ['The goal', 'You are Command, back at home base. Keep your station growing at the edge of the black hole, and find out what is out there. There is no way to lose your save by playing.'],
      ['Finding things', 'Home shows only what is ready. Station has modules, the Faculty and experiments, with power, Console and orbit under Controls. Trips, Gear (salvage and the Workshop), Deep and Log have their own tabs. The gear at the top opens settings, cloud sync, stats and this page. The dish beside it syncs now and turns amber if a sync has not got through. On a wide screen it is all in view at once.'],
      ['Energy, research, supplies', 'Energy builds modules (Plasma Collectors make it). Labs make research, which pays for Faculty upgrades. Hydroponics makes supplies, which repair the hull. Modules get big jumps at 25, 50 and 100 of a kind.'],
      ['Orbit and hull', 'Closer orbits produce more and wear the hull faster. With no Tide Frame the hull holds to 5 Rs; Frame I reaches 3.2, II 2.1 and III 1.7. Past that a full hull lasts about 30, 10 or 4 minutes (1, 2 or 3 levels past) and only your own hands slow it. If you are away, the station backs out at 25%. The orbit panel shows a forecast before you move. Trips get quicker up close, but radio is slower and the Skirt is riskier. Repairs use supplies. At zero hull, production drops to 30% until repairs reach 30. Backing off is free.'],
      ['Away time', 'The station keeps working while the app is closed, up to 12 hours. Random events only happen while you are playing. Disk flares and tidal swells are only weather, and Station hum (in Settings) is off until you turn it on.']
    ];
    if (s.flags.signal) g.push(['Trips and crew', 'Build the Launch Bay, then send a lead on an expedition. Each crew member has a different strength. Gear and kits lower risk or raise the haul. Strangelets come from trips and events, not from modules. Ships fly out gold and come home green.']);
    if (s.flags.firstLaunch) g.push(['Repeat and crew relay', 'Both are under the planner on Trips, only while the game is open, and only one can be on. Repeat sends the same lead again. Crew relay is off until you switch it on: each rail keeps its place and kits, and the leads take turns in the order you set, skipping anyone out, diving, stranded or resting. The order gives small bonuses, shown beside each name. A low hull or your reserve switches it off. It only pays for the trips it sends. Trips you play by hand still pay more.']);
    if (s.bayBuilt) g.push(['Salvage and gear', 'Good trips bring parts: Plating from the Debris Field, Optics from the Photon Ring, Cores from the Skirt. Each site restocks 1 part every 20 minutes and holds 8, even while you are away. A hand-sent trip takes up to 2, Repeat and relay take 1, longer runs take more. On the Gear tab parts build passages to new places, kits, Tide Frames and station gear. Station slots: one to start, more at rings 2 and 5. A fall loses parts and gear, but blueprints make rebuilding half price.']);
    if (s.dive.n || E.diveOpen(s)) g.push(['The Descent', 'Once The Skirt is open, one lead can dive from the Trips tab: six steps, a campfire in the middle, then a finale. The dive has its own page; Back leaves it running. Loot rides in a bag until it is banked, and wreck salvage comes out of the same stock the trips use. The dive has its own hull: at zero the line pulls them home with half. Tide Frames soften the tides. After the finale you can bank and leave or go deeper for up to three floors. No rail needed. The dive waits for you, and the line cools for 8 hours between dives. The Discoveries page in the Log fills as you find things.']);
    if (s.strand.length || s.flags.firstStrand) g.push(['Rescues', 'A stranded crew member needs a rescuer. Tuning in their radio logs lowers the risk. If nobody goes, they drift home in the end.']);
    if (E.sigOpen(s)) g.push(['Radio and the diary', 'Radio messages change with where the crew are, the hull and how close you orbit. Parts of a longer story are kept in the Logbook once tuned in. The hole also notes how you play.']);
    if (s.log.length) g.push(['Logbook', 'The ship\u2019s log lists who went out, who came back, rescues, rings and hull trouble, with the hole\u2019s notes in between. Repeat and relay trips show as one running line per lead and place. The Faculty and the other log have their own sections once there is something in them.']);
    if (E.wsOpen(s)) g.push(['Stations, power and alerts', 'Six power cells are split between the Reactor, Labs and Garden: each cell above or below two is 10% more or less output. A posted lead adds 5% while home. Neither changes prices or trip pay. Alerts show up mostly while you play; answering pays about a minute of that station, and missing one costs nothing.']);
    if (E.wsOpen(s)) g.push(['Workshop and Console', 'Salvage buys Workshop levels and parts. The Console can push one system harder for a while. It also has switches for repairs, radio and crew comfort, and a launch switch that sends every free rail on its last trip.']);
    if (s.flags.xpIntro) g.push(['Experiments', 'Timed projects on the Station tab, one line each (tap a name for more). Each unlocks a bigger upgrade.']);
    if (s.obs.rings >= 5 || s.meta.runs) g.push(['Falling in', 'From ring 5, hold the button on the Deep tab to start over with Echoes. Kept: blueprints, mastery, bonds, relics, places, the hole\u2019s diary, the other log, stats and settings. Reset: parts, built gear and passages, resources, modules, rings, Workshop, orbit, experiments and Open Problems. After a fall your first five rings cost half. Everyone has to be home. Cloud sync always keeps the later run.']);
    if (s.meta.runs) g.push(['Signals', 'After a fall you choose a signal: one of three twists, each with a catch, and an optional challenge for more Echoes. One reroll is free; more cost 1, 2, 3 Echoes. A plain run is fine too. Clearing a challenge unlocks a harder level of it that pays more.']);
    if (s.flags.deep) g.push(['The Deep', 'Rings and Open Problems stay until you choose to fall in. Pin one with the star to see how long until you can afford it.']);
    return g;
  }

  var API = { TIPS: TIPS, current: current, guide: guide };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.EHTut = API;
})(typeof self !== 'undefined' ? self : this);
