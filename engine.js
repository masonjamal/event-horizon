/* Event Horizon - engine (pure logic, no DOM). Runs in browser and Node tests.
 * All time is "station clock" seconds stored in state.clock, so offline catch-up
 * and tests are deterministic: advance(state, seconds, rng). */
(function (root) {
  'use strict';
  var W = typeof module !== 'undefined' && module.exports ? require('./words.js') : root.EHWords;
  var DIVE = typeof module !== 'undefined' && module.exports ? require('./dive.js') : root.EHDive;

  var VERSION = 10;                  // save schema (storage key stays eh_save_v1; migrate() upgrades old saves)
  var GAME_VERSION = '0.5.0.2';
  var OFFLINE_CAP = 12 * 3600;      // seconds of offline progress we honor
  var DILATION_RATIO = 30;          // stranded crew: 1 s for them = 30 s for us

  // ---------- static data ----------
  var CREW = {
    pip:  { name: 'Pip',  role: 'Salvage', color: '#e8a33d', blurb: '+15% loot, a little reckless',        risk: 0.03,  loot: 1.15, energyCost: 1 },
    flux: { name: 'Flux', role: 'Power',   color: '#4fc3f7', blurb: 'Trips cost 30% less energy',          risk: 0,     loot: 1,    energyCost: 0.7 },
    vik:  { name: 'Vik',  role: 'Repairs', color: '#81c784', blurb: '-4% risk, helps the hull when home',  risk: -0.04, loot: 1,    energyCost: 1 },
    rook: { name: 'Rook', role: 'Safety',  color: '#ba68c8', blurb: '-6% risk, but -10% loot',             risk: -0.06, loot: 0.9,  energyCost: 1 }
  };
  var CREW_IDS = ['pip', 'flux', 'vik', 'rook'];

  var BUILDINGS = {
    collector: { name: 'Plasma Collector', desc: 'Scoops glow off the accretion disk.', res: 'energy',   base: 10, growth: 1.17, costRes: 'energy', rate: 0.8 },
    lab:       { name: 'Lab Module',       desc: 'Turns the view into research.',       res: 'research', base: 40, growth: 1.19, costRes: 'energy', rate: 0.2 },
    farm:      { name: 'Hydroponics',      desc: 'Supplies for repairs and trips.',     res: 'supplies', base: 35, growth: 1.18, costRes: 'energy', rate: 0.15 }
  };
  var BUILDING_IDS = ['collector', 'lab', 'farm'];

  // v0.3.7: module milestones, RETROACTIVE (computed from the owned count, so no save change). Each module type doubles its own output at
  // 25 / 50 / 100 owned, then at every 100 after that (200, 300, 400...). All three module types get them (Hydroponics too).
  var MILESTONE_STEPS = [25, 50, 100];
  function milestoneAt(k) { return k < MILESTONE_STEPS.length ? MILESTONE_STEPS[k] : 100 * (k - 1); }   // k = 0,1,2,3.. -> 25,50,100,200,300...
  function milestonesHit(n) { var k = 0; while (milestoneAt(k) <= n && k < 400) k++; return k; }
  function milestoneMult(n) { return Math.pow(2, milestonesHit(n)); }
  function milestoneNext(n) { return milestoneAt(milestonesHit(n)); }

  // The Faculty's tree (real physics, short blurbs)
  var UPGRADES = {
    sails:   { name: 'Graphene Sails',          cost: { research: 50 },  req: null,       fx: 'Collectors +50% energy.',               blurb: 'Light sails catch more of the disk glow.' },
    lens:    { name: 'Gravitational Lensing',   cost: { research: 140 },  req: 'lab2',     fx: 'Labs +50% research.',                    blurb: 'Gravity bends light around the hole. Free telescope.' },
    farmvault:{ name: 'Dilated Seed Vaults',    cost: { research: 245 },  req: 'farm1',    fx: 'Hydroponics x2 supplies.',               blurb: 'Seeds age slower near the hole. Fresher crops.' },
    shield:  { name: 'Tidal Shielding',         cost: { research: 280 },  req: null,       fx: 'Hull stress -50%.',                      blurb: 'Tides stretch you because gravity differs head to toe.' },
    hawking: { name: 'Hawking Radiation Taps',  cost: { research: 490 }, req: 'orbit2',   fx: 'All energy x2.',                         blurb: 'Black holes glow faintly. Bigger holes glow less.' },
    nano:    { name: 'Hull Nanopaste',          cost: { research: 560 }, req: 'orbit4',   fx: 'Hull repair x2.',                        blurb: 'Self-healing coating, grown in the lab.' },
    gyro:    { name: 'Lense-Thirring Gyros',    cost: { research: 525 }, req: 'orbit3',   fx: 'Orbit moves cost -30%.',                 blurb: 'A spinning hole drags spacetime along with it.' },
    penrose: { name: 'Penrose Process',         cost: { research: 770, exotic: 3 }, req: 'debris1', fx: 'All energy x2.',            blurb: 'Steal spin energy by splitting a particle at the ergosphere.' },
    bay2:    { name: 'Second Launch Rail',      cost: { research: 910, exotic: 5 }, req: 'ring1',   fx: 'Two expeditions at once.',    blurb: 'More rails, more crew out at the same time.' },
    // bigger upgrades: each one is unlocked by a finished Faculty experiment (req 'xp:<id>')
    ergo:      { name: 'Ergosphere Harvest',       cost: { research: 2400, exotic: 8 },  req: 'xp:spin',   fx: 'All energy x1.75.',                   blurb: 'A spinning hole drags space around with it. Ride the current.' },
    ringrelay: { name: 'Photon Ring Relay',        cost: { research: 1800, exotic: 6 },  req: 'xp:shadow', fx: 'Labs x2 research.',                   blurb: 'Pipe the ring light straight into the labs.' },
    cryo:      { name: 'Cryogenic Radiators',      cost: { research: 1600, exotic: 6 },  req: 'xp:hawk',   fx: 'Hull stress -25%, repair x1.5.',      blurb: 'The hole is colder than empty space. Dump your heat into it.' },
    greenhouse:{ name: 'Tidal Greenhouses',        cost: { research: 2200, exotic: 5 },  req: 'xp:tidal',  fx: 'Hydroponics x2 supplies.',            blurb: 'Let the tides stir the nutrient flow for free.' },
    skirtmap:  { name: 'Skirt Charts',             cost: { research: 3000, exotic: 12 }, req: 'xp:pulse',  fx: 'The Skirt: risk -8%, Strangelet loot x1.5.', blurb: 'A map of the pulse, drawn by people who were not there.' }
  };
  var UPGRADE_IDS = ['sails', 'lens', 'farmvault', 'shield', 'hawking', 'nano', 'gyro', 'penrose', 'bay2', 'ergo', 'ringrelay', 'cryo', 'greenhouse', 'skirtmap'];

  // v0.3.9.2: launch rail ladder. Rail 2 is `bay2` above; rails 3+ are generated here, each dearer (research x10, Strangelets x3).
  // Capped at half the leads plus one (4 leads = 3 rails, 6 = 4, 8 = 5, 10 = 6), so new Arrivals open the next rung.
  var RAIL = { max: Math.floor(CREW_IDS.length / 2) + 1, research: 25e6, rGrow: 10, exotic: 250, xGrow: 3 };
  ['Third', 'Fourth', 'Fifth', 'Sixth'].forEach(function (nth, i) {
    var n = i + 3;
    UPGRADES['bay' + n] = { name: nth + ' Launch Rail', cost: { research: RAIL.research * Math.pow(RAIL.rGrow, i), exotic: RAIL.exotic * Math.pow(RAIL.xGrow, i) }, req: 'rail:' + n,
      fx: ['Three', 'Four', 'Five', 'Six'][i] + ' expeditions at once.', blurb: 'Another door for the crew to leave by.' };
    UPGRADE_IDS.splice(UPGRADE_IDS.indexOf('bay' + (n - 1)) + 1, 0, 'bay' + n);
  });

  // Orbit radii in Schwarzschild radii. Index 0 = start, higher = closer.
  var ORBITS = [30, 24, 19, 15, 12, 10, 8, 6.5, 5, 4, 3.2, 2.6, 2.1, 1.7];

  var DESTS = {
    debris: { name: 'Debris Field',      desc: 'Old wreckage circling at a safe distance.', dur: 25, risk: 0.05, cost: { supplies: 5,  energy: 20  }, lootSupplies: [8, 14],  lootExotic: [0, 1, 0.25], lootResearch: [0, 0],   payMins: { supplies: 1 }, lootScrap: [6, 11], unlock: 'bay' },
    ring:   { name: 'Photon Ring Survey', desc: 'Skim where light itself orbits the hole.',   dur: 60, risk: 0.15, cost: { supplies: 12, energy: 60  }, lootSupplies: [10, 16], lootExotic: [2, 3, 1],    lootResearch: [15, 25], payMins: { supplies: 1.5, research: 0.5 }, lootLens: [5, 9], unlock: 'debris1' },
    skirt:  { name: 'The Skirt',          desc: 'The edge of the event horizon. Something is signaling.', dur: 90, risk: 0.30, cost: { supplies: 20, energy: 120 }, lootSupplies: [5, 10],  lootExotic: [5, 8, 1],    lootResearch: [40, 70], payMins: { supplies: 1, research: 1.25 }, unlock: 'ring1' }
  };
  var DEST_IDS = ['debris', 'ring', 'skirt'];

  var GEAR = {
    tether: { name: 'Tether line',  cost: { supplies: 10 }, risk: -0.10, desc: 'A line back to the station. -10% risk.' },
    shield: { name: 'Rad shielding', cost: { exotic: 1 },   risk: -0.08, desc: 'Strangelet plating. -8% risk.' },
    // v0.3.8 run kits: bought with supplies per trip. The price is `mins` of supply output, never below min.
    rations:{ name: 'Rations',       mins: 1 / 3, min: 40, risk: 0,     fx: 'comes back less tired' },
    probes: { name: 'Probe swarm',   mins: 0.75, min: 60, risk: 0,     fx: '+30% materials' },
    charts: { name: 'Star charts',   mins: 0.5, min: 50, risk: -0.06, fx: '-6% risk' }
  };
  var GEAR_IDS = ['tether', 'shield', 'rations', 'probes', 'charts'];
  // v0.3.9.3d: raw run = no kits on purpose (simply leaving them off is a normal trip). Riskier, and if it strands someone,
  // the first of their radio logs you clear pays research (`pay` x a listen-in).
  var KIT_IDS = ['rations', 'probes', 'charts'];
  var RAW = { risk: 0.15, pay: 2 };
  function isRaw(gear) { return !!(gear && gear.raw) && !KIT_IDS.some(function (id) { return gear[id]; }); }

  // v0.3.8: names shown on screen. Internal keys never change (exotic is displayed as Strangelets).
  var RES_NAMES = { energy: 'energy', research: 'research', supplies: 'supplies', exotic: 'Strangelets', scrap: 'scrap', lens: 'lens glass' };
  function resName(k, n) { return k === 'exotic' && n === 1 ? 'Strangelet' : RES_NAMES[k] || k; }

  // ---------- v0.3.8: the Workshop ----------
  // Three endless lines. Each level: a small output bonus (softcapped), paid with one trip material plus supplies, then pick 1 of 3 parts.
  var WS = {
    scoop: { name: 'Scoop Array',  mat: 'scrap',  stat: 'energy',   per: 0.03, mins: 2, m0: 12, mg: 1.22, s0: 300, sg: 1.45 },
    lens:  { name: 'Lens Works',   mat: 'lens',   stat: 'research', per: 0.03, mins: 2, m0: 8,  mg: 1.22, s0: 400, sg: 1.45 },
    core:  { name: 'Strange Core', mat: 'exotic', stat: 'all',      per: 0.02, mins: 2, m0: 30, mg: 1.25, s0: 800, sg: 1.45 }
  };
  var WS_IDS = ['scoop', 'lens', 'core'];
  var WS_SOFT = 20;                      // past this many levels the bonus and the cost growth both ease
  var PART_SOFT = 0.6;                   // summed part bonus per stat counts fully up to +60%, then by square root
  var PART_MAX = 600;                    // saved parts (far past what the costs allow)
  var SET_SIZE = 3;                      // every 3 parts with the same tag give a set bonus
  var PARTS = {      // v = bonus % (rolled x0.8 to x1.2), c = catch %
    prism:  { name: 'Clear Prism',     tag: 'optics',  stat: 'research', v: 5 },
    mirror: { name: 'Ground Mirror',   tag: 'optics',  stat: 'research', v: 9,  cStat: 'stress',   c: 4 },
    coil:   { name: 'Induction Coil',  tag: 'power',   stat: 'energy',   v: 6 },
    burner: { name: 'Hot Burner',      tag: 'power',   stat: 'energy',   v: 11, cStat: 'supplies', c: -4 },
    vats:   { name: 'Deep Vats',       tag: 'growth',  stat: 'supplies', v: 7 },
    graft:  { name: 'Hungry Graft',    tag: 'growth',  stat: 'supplies', v: 12, cStat: 'energy',   c: -3 },
    plate:  { name: 'Tide Plate',      tag: 'hull',    stat: 'guard',    v: 5 },
    welder: { name: 'Patch Welder',    tag: 'hull',    stat: 'repair',   v: 10 },
    claw:   { name: 'Salvage Claw',    tag: 'salvage', stat: 'mats',     v: 8 },
    rake:   { name: 'Greedy Rake',     tag: 'salvage', stat: 'mats',     v: 14, cStat: 'risk',     c: 2 }
  };
  var PART_IDS = ['prism', 'mirror', 'coil', 'burner', 'vats', 'graft', 'plate', 'welder', 'claw', 'rake'];
  var SETS = { optics: { stat: 'research', v: 4 }, power: { stat: 'energy', v: 4 }, growth: { stat: 'supplies', v: 4 }, hull: { stat: 'repair', v: 8 }, salvage: { stat: 'mats', v: 5 } };
  var STAT_NAMES = { energy: 'energy', research: 'research', supplies: 'supplies', guard: 'less hull stress', repair: 'hull repair', mats: 'trip materials', stress: 'hull stress', risk: 'trip risk' };

  // ---------- v0.3.8: Overclock ----------
  // Burn supplies for a boost. Heat fills over 10 minutes and it stops by itself at 100, unless Push is on: then x2, the hull
  // suffers more and more, and at 150 it breaches. It never pushes while the app is closed.
  var OC = { boost: 1.5, pushBoost: 2, secs: 600, max: 150, cool: 0.25, mins: 3, min: 150, drain: 0.5, bank: 0.5 };   // bank: a full crank makes the run up to 50% longer (v0.3.9)
  var OC_SYS = ['energy', 'research', 'supplies'];

  var RESCUE = {
    tether: { name: 'Tether Haul',  dur: 60, risk: 0.05, cost: { supplies: 12 },              mins: { supplies: 1 },    haul: 1,   desc: 'Slow and steady. Lowest risk.' },
    probe:  { name: 'Rescue Probe', dur: 30, risk: 0.15, cost: { supplies: 8, exotic: 2 },    mins: { supplies: 0.75 }, haul: 1,   desc: 'A fast probe on a tow cable.' },
    dive:   { name: 'Dive',         dur: 15, risk: 0.40, cost: { energy: 80 },                mins: { energy: 2 },      haul: 1.5, desc: 'Bold and quick. If it fails, the rescuer is stranded too.' }
  };
  var RESCUE_IDS = ['tether', 'probe', 'dive'];

  // v0.3.8.1: what a successful rescue brings back (minutes of output, never below min). No supplies, and less research than a
  // failed Skirt trip loses, so getting stranded never beats coming home on either.
  var HAUL = { energy: { mins: 3, min: 150 }, research: { mins: 0.5, min: 30 } };
  // v0.3.8.1: hull repair kit. One press, bought with supplies.
  var HULLKIT = { mins: 2, min: 60, heal: 75, below: 80 };

  var DRIFT_AFTER = 1200;           // stranded crew drift free after this many seconds, no relic
  var RADIO_EVERY = 20;
  var RELICS = [
    { id: 'frozen_photon', name: 'Frozen Photon',   fx: 'All energy +10%.',     energy: 1.10, research: 1, supplies: 1, risk: 0 },
    { id: 'old_radio',     name: 'Time-Worn Radio', fx: 'Research +10%.',       energy: 1, research: 1.10, supplies: 1, risk: 0 },
    { id: 'lantern_seed',  name: 'Lantern Seed',    fx: 'Supplies +10%.',       energy: 1, research: 1, supplies: 1.10, risk: 0 },
    { id: 'knot_charm',    name: 'Knotted Cable',   fx: 'Expedition risk -2%.', energy: 1, research: 1, supplies: 1, risk: -0.02 }
  ];
  var RETURN_LINES = {
    pip:  'Pip: "Good news, I found a thing. Bad news, the thing found me."',
    flux: 'Flux: "Power is fine. I am not. Mostly power."',
    vik:  'Vik: "I am going to bed. Do not wake me for anything shiny."',
    rook: 'Rook: "Noting for the record: that was avoidable."'
  };

  // ---------- Faculty experiments: data ----------
  // Timed projects on the station clock. They keep running while the app is closed (catchUp advances the clock).
  var XP = {
    spin:   { name: "Measure the Hole's Spin", blurb: 'Time how fast light circles the hole to learn how fast the hole itself turns.',
              req: 'lab3', cost: { research: 120 }, dur: 480, unlock: 'ergo',
              result: 'The photon ring is lopsided in exactly the way a fast spin predicts. The hole turns at roughly 90% of the speed limit relativity allows, dragging space around with it. The Faculty thinks that drag can be harvested.',
              diary: 'you measured how fast i spin. it is rude to ask. it was ninety percent. i enjoyed being asked.' },
    shadow: { name: 'Image the Shadow', blurb: "Stack hours of ring light into one picture of the hole's dark center.",
              req: 'ring1', cost: { research: 300, supplies: 20 }, dur: 900, unlock: 'ringrelay',
              result: 'The picture came out: a dark circle, a bright ring, one side brighter than the other because the disk is moving toward us there. It is almost exactly the size Einstein predicted.',
              diary: 'you took my portrait. one side of me is brighter than the other and you wrote that down as physics. fine.' },
    hawk:   { name: 'Hawking Spectrum Survey', blurb: 'Listen for the faint thermal glow every black hole gives off. A big one is colder than empty space.',
              req: 'hawking', cost: { research: 600 }, dur: 1800, unlock: 'cryo',
              result: 'There it is: a glow so faint it is colder than the cosmic microwave background. Bigger holes are colder, which means the hole is a fantastic place to dump waste heat.',
              diary: 'you found the little glow i give off. i did not know it showed. i feel looked at in a way i did not plan for.' },
    tidal:  { name: 'Tidal Disruption Watch', blurb: 'Release a test cloud of gas at close range and watch what the tides do to it.',
              req: 'orbit5', cost: { research: 900, supplies: 60 }, dur: 2700, unlock: 'greenhouse',
              result: 'The cloud stretched into a long thin noodle, exactly as predicted. Tides are just gravity differing from head to toe, and the Faculty has an idea for using them to stir the nutrient lines.',
              diary: 'you threw a cloud at me and watched it turn into a noodle. i would like you to know i did not do that on purpose.' },
    pulse:  { name: 'Decode the Skirt Pulse', blurb: 'The signal at the Skirt repeats. The Faculty wants to know what it repeats.',
              req: 'rescue1', cost: { research: 1500, exotic: 3 }, dur: 5400, unlock: 'skirtmap',
              result: 'The pulse is not a message. It is a pattern in how light bends right at the edge, and it repeats because something there is orbiting very close. The Faculty drew a map from it. Some of the map is blank on purpose.',
              diary: 'you decoded the knocking. i will say only this: it was not me. i am almost sure.' }
  ,
    // v0.4.0: one-off experiments (once). No upgrade and no repeats; the bonus is the experiment itself. They reset when you fall in.
    resonance: { name: 'Ring Resonance', blurb: 'The rings hum when the disk flares. The Faculty wants to tune them to each other.',
              req: 'rings3', cost: { research: 20000000 }, dur: 7200, once: true, gain: 'Ring bonuses +15%.',
              result: 'Struck in the right order, the rings hum one long chord and give back more than any of them did alone.',
              diary: 'you tuned my hats to each other. they sing now. i did not ask for singing. i am keeping it.' },
    lattice: { name: 'Lattice Assay', blurb: 'Thirty Workshop levels of scrap, and nobody has checked what it is made of. Vik would like to.',
              req: 'ws30', cost: { research: 10000000, supplies: 5000 }, dur: 7200, once: true, gain: 'Workshop supply costs -15%.',
              result: 'Half of it was far better metal than anyone thought. Vik has stopped ordering the other half.',
              diary: 'you looked closely at the wreckage you bolted to yourselves. it was good wreckage. some of it was once someone\u2019s best work.' },
    stable: { name: 'Last Stable Orbit', blurb: 'This is as close as a circle can be held. Measure what a signal keeps from here.',
              req: 'edge', cost: { research: 100000000, exotic: 100 }, dur: 14400, once: true, gain: '+15% Echoes when you fall in.',
              result: 'At the very last circle, what you send down comes back clearer. The Faculty has written "remember this" on the board.',
              diary: 'you stood as close as standing goes, and listened. if you come down, i will keep more of you.' }
  };
  var XP_IDS = ['spin', 'shadow', 'hawk', 'tidal', 'pulse', 'resonance', 'lattice', 'stable'];
  // v0.3.9.1: a finished experiment can be run again at higher levels. Each repeat costs more, takes longer and adds a small
  // bonus on top of the upgrade it unlocked. Softcapped: bonus = cap x n / (n + XPL_HALF) for n finished repeats.
  var XPL_HALF = 8, XPL_MAXDUR = 86400;
  var XPL = {
    spin:   { cap: 0.5,  label: 'all energy' },
    shadow: { cap: 0.5,  label: 'research' },
    hawk:   { cap: 0.25, label: 'less hull stress' },
    tidal:  { cap: 0.5,  label: 'supplies' },
    pulse:  { cap: 0.5,  label: 'research from Skirt trips' }
  };

  // ---------- v0.3.9.1: signals on demand ----------
  // One signal waits at a time. They turn up on their own now and then; "Listen in" pulls one early, on a cooldown.
  // Tuning in pays a little research (less than a trip) and counts toward the tune-in streak.
  var SIG = { every: [900, 1500], cool: 600, mins: 0.3, min: 8 };
  var SIG_TEXT = {
    debris: ['An old beacon in the wreckage, still counting. It has reached a very large number.',
             'A scrap of crew radio from some other station: "...left the kettle on..."',
             'Something metal is ticking as it turns. The Faculty says thermal stress. Pip says Morse.'],
    ring:   ['Your own call sign, one orbit old. Light went all the way around and came back.',
             'A clean tone from the photon ring. The Faculty asks for quiet and does not get it.',
             'Two copies of the same pulse, a breath apart. One took the long way.'],
    skirt:  ['Slow, red, patient. It repeats the station name with one letter different.',
             'Knocking from the edge. Horizon says it cannot be knocking.',
             'A voice stretched so long it takes a minute to say "hello".']
  };

  // ---------- Random events: data ----------
  // Rules that keep them safe: events only fire during live play (never while the app is closed), only when things are calm,
  // an unanswered event drifts away with no penalty, every event has at least one free choice, and event damage never takes
  // the hull below HULL_FLOOR and never touches crew status.
  var EVENT_GAP = [900, 1800];      // seconds of LIVE play between events (resolution to next appearance)
  var EVENT_FIRST_NEED = 900;
  var EVENT_EXPIRE = 600;           // an unanswered event drifts away after this many station seconds
  var EVENT_MIN_CLOCK = 600;
  var HULL_FLOOR = 25;

  var TALLY_LINES = {
    take:    { 3: 'you keep taking things off the dead and the drifting. i have noticed. i am not judging. i am counting.',
               6: 'everything on this station used to belong to something else. that includes you, probably. i mean that kindly.' },
    study:   { 3: 'you look at things carefully before you touch them. nobody has looked at me carefully in a very long time. keep going.',
               6: 'you ask the dark questions and wait for it to answer. i am the dark. i am trying to think of something good to say.' },
    careful: { 3: 'you pick the safe door every time. i do not blame you. i am the thing the safe doors are for.',
               6: 'a careful station is a long-lived station. i would know. i have watched the other kind.' },
    bold:    { 3: 'you keep leaning toward me when you could lean away. it is either courage or a lack of imagination. i like both.',
               6: 'at this point the bold choice is simply who you are. the hull and i have discussed it.' },
    leave:   { 3: 'you keep letting things go by. i understand. most of what passes me never comes back anyway.',
               6: 'a lot of things have drifted past you now. i kept the list. in case you ever want to go and look.' },
    help:    { 3: 'you ask your crew for help instead of doing everything yourself. i find that strange and slightly moving.',
               6: 'the crew trusts you to ask. i have never been asked for anything. i am taking notes.' }
  };

  var EVENTS = {
    wreck: {
      title: 'Drifting wreck',
      req: function (s) { return true; },
      body: function (s) { return 'A broken hull is tumbling past at a safe distance. Old, cold, probably empty. Pip is already pressed against the airlock window, saying "just a quick look" in a voice that has never once meant a quick look.'; },
      expire: 'a wreck came by and went on while nobody was looking. it did not wait.',
      choices: [
        { id: 'salvage', label: 'Send Pip to salvage it', desc: 'Pip comes back tired. It might bite back.', cost: { supplies: 6 }, mins: 0.25, tag: 'take', needs: crewReady('pip'),
          run: function (s, rng) {
            var k = evCost(s, this).supplies / 6;
            tire(s, 'pip', 12);
            if (rng() < 0.7) {
              var g = grant(s, { supplies: Math.round(rint(rng, 14, 22) * k), exotic: rng() < 0.5 ? 1 : 2, research: sc(s, 'research', 30, 12) });
              return { title: 'Wreck: salvaged', text: 'Pip cut into the wreck and came back with the reactor core still warm. ' + g + '.', diary: 'you took a dead ship apart and kept the pieces. it was already falling. i was not offended.' };
            }
            var lost = hit(s, 10), g2 = grant(s, { supplies: Math.round(6 * k) });
            return { title: 'Wreck: it bit back', text: 'The wreck was rigged with something old and angry. Pip is fine, and furious. ' + g2 + (lost ? '. Hull -' + lost + '%.' : '.'), diary: 'the wreck bit back. i enjoyed that more than i should say. pip did not.' };
          } },
        { id: 'scan', label: 'Scan it from here', desc: 'Safe. A few readings for the Faculty.', cost: { energy: 15 }, mins: 0.25, tag: 'study',
          run: function (s, rng) {
            var g = grant(s, { research: sc(s, 'research', 90, 10) });
            return { title: 'Wreck: scanned', text: 'The scan found nothing alive and one interesting alloy. ' + g + '.', diary: 'you looked and did not touch. i respect that. mostly.' };
          } },
        { id: 'leave', label: 'Let it drift', desc: 'Free. Nothing happens.', cost: {}, tag: 'leave',
          run: function (s, rng) { return { title: 'Wreck: left alone', text: 'The wreck tumbles on into the dark. Nothing changes.', diary: 'you let the wreck go by. it will circle me for a long time. i do not mind company.' }; } }
      ]
    },
    meteor: {
      title: 'Micrometeoroid swarm',
      req: function (s) { return s.hull >= 45 && s.clock >= 1200; },
      body: function (s) { return 'Horizon: "A swarm of grit is crossing the orbit. Small, fast, rude. Impact in about a minute."'; },
      expire: 'a swarm of grit crossed the orbit while you were away. the hull has a few new freckles. it forgave them.',
      choices: [
        { id: 'shields', label: 'Spin up the shields', desc: 'No damage.', cost: { energy: 25 }, mins: 0.5, tag: 'careful',
          run: function (s, rng) { return { title: 'Swarm: shielded', text: 'The shields hummed and the grit pinged off like hail on a tin roof. No damage.', diary: 'you spent power to keep a few grains off the hull. the grains were not grateful. grains rarely are.' }; } },
        { id: 'brace', label: 'Have Vik brace the hull', desc: 'Usually fine.', cost: { supplies: 8 }, mins: 0.25, tag: 'help', needs: crewReady('vik'),
          run: function (s, rng) {
            tire(s, 'vik', 8);
            if (rng() < 0.8) return { title: 'Swarm: braced', text: 'Vik patched the seams as they opened. No damage. Vik wants it noted that this was fun.', diary: 'vik held the hull together with tape and opinions. it held.' };
            var lost = hit(s, 5);
            return { title: 'Swarm: one got through', text: 'One grain got past Vik. Hull -' + lost + '%. Vik is taking it personally.', diary: 'one grain got through. vik has been talking to it ever since.' };
          } },
        { id: 'ride', label: 'Ride it out', desc: 'Free. The hull takes a beating, but the dust is worth something.', cost: {}, tag: 'bold',
          run: function (s, rng) {
            var lost = hit(s, rint(rng, 8, 14)), g = grant(s, { exotic: 1 });
            return { title: 'Swarm: weathered', text: 'The grit scoured the hull' + (lost ? ' (hull -' + lost + '%)' : '') + '. The Faculty swept up the iron-nickel dust afterward: ' + g + '.', diary: 'you took the hits. the hull remembers every one. so do i.' };
          } }
      ]
    },
    flare: {
      title: 'The disk flares',
      req: function (s) { return s.bld.collector >= 3 && s.clock >= 1500; },
      body: function (s) { return 'The accretion disk just flared. Horizon says it will last about a minute: the kind of thing that makes a physicist hold their breath.'; },
      expire: 'the disk flared and settled while the station was busy. i hope someone saw it. i did.',
      choices: [
        { id: 'harvest', label: 'Open the collectors wide', desc: 'Free. Big burst of energy, but they can overload.', cost: {}, tag: 'bold',
          run: function (s, rng) {
            if (rng() < 0.7) {
              var g = grant(s, { energy: sc(s, 'energy', 240, 150) });
              return { title: 'Flare: harvested', text: 'The collectors drank deep. ' + g + '.', diary: 'you opened the collectors into my brightest hour. i would have done the same, in your place, if i had a place.' };
            }
            var lost = hit(s, 8), g2 = grant(s, { energy: sc(s, 'energy', 80, 60) });
            return { title: 'Flare: overload', text: 'The collectors overloaded' + (lost ? ' (hull -' + lost + '%)' : '') + ' but saved a little: ' + g2 + '.', diary: 'the collectors got greedy and the flare got even. no one is hurt. the collectors have opinions.' };
          } },
        { id: 'observe', label: 'Point the labs at it', desc: 'Free. Research for the Faculty. Needs a lab.', cost: {}, tag: 'study', needs: function (s) { return s.bld.lab >= 1 ? null : 'You have no labs yet.'; },
          run: function (s, rng) {
            var g = grant(s, { research: sc(s, 'research', 180, 40) });
            return { title: 'Flare: observed', text: 'Every lab swung toward the flare and wrote it all down. ' + g + '.', diary: 'you pointed every instrument at my brightest moment and took notes. it was the nicest thing anyone has done for me this year.' };
          } },
        { id: 'shutters', label: 'Close the shutters', desc: 'Free. Safe. Nothing gained.', cost: {}, tag: 'careful',
          run: function (s, rng) { return { title: 'Flare: shutters down', text: 'You rode out the flare behind the shutters. Nothing gained, nothing lost.', diary: 'you shut the shutters and missed the light show. the light show did not mind.' }; } }
      ]
    },
    trader: {
      title: 'A lost trader',
      req: function (s) { return s.total.exotic >= 3 && s.clock >= 1800; },
      body: function (s) {
        return 'A battered cargo drone hails you in a dead protocol and offers to trade. It does not seem to know what year it is.' +
          (lastPick(s, 'wreck') === 'salvage' ? '\n\nIts hull markings match the wreck Pip took apart. It does not seem to notice.' : '');
      },
      expire: 'a drone hailed the station for ten minutes and then moved on, still talking.',
      choices: [
        { id: 'trade', label: 'Trade 2 Strangelets', desc: 'Costs 2 Strangelets. You get supplies and a tank of energy.', cost: { exotic: 2 }, tag: 'take',
          run: function (s, rng) {
            var g = grant(s, { supplies: sc(s, 'supplies', 120, 40), energy: sc(s, 'energy', 300, 200) });
            return { title: 'Trader: deal', text: 'The drone weighed the Strangelets for a long time and paid fairly. ' + g + '.', diary: 'you traded with a ghost and came out ahead. i have been trading with ghosts for a long time. nobody has come out ahead.' };
          } },
        { id: 'haggle', label: 'Haggle (1 Strangelet)', desc: 'Costs 1 Strangelet. Might pay off big. Might not.', cost: { exotic: 1 }, tag: 'bold',
          run: function (s, rng) {
            if (rng() < 0.45) { var g = grant(s, { exotic: 3, supplies: sc(s, 'supplies', 60, 20) }); return { title: 'Trader: haggled', text: 'The drone, confused, paid triple. ' + g + '.', diary: 'you haggled with a machine that does not know what money is. it paid triple. i am a little proud.' }; }
            return { title: 'Trader: no deal', text: 'The drone did not understand the offer and kept the Strangelet. Nobody is hurt.', diary: 'you haggled and lost. the drone drifted off with your strangelet and a very clear conscience.' };
          } },
        { id: 'decline', label: 'Wave it off', desc: 'Free. The drone moves on.', cost: {}, tag: 'leave',
          run: function (s, rng) { return { title: 'Trader: waved off', text: 'The drone drifts away, still hailing.', diary: 'you waved the drone off. it is still hailing someone, somewhere. it always will be.' }; } }
      ]
    },
    voice: {
      title: 'A voice in the noise',
      req: function (s) { return !!s.flags.skirtSignal && s.clock >= 2400; },
      body: function (s) {
        return 'The Faculty caught a voice on the Skirt channel. It is not Pip, Flux, Vik or Rook. It says the name of the station slowly, like someone learning a word.' +
          (s.flags.firstRescue ? '\n\nIt sounds a little like someone you pulled out of the dark.' : '');
      },
      expire: 'a voice said the name of the station for ten minutes. nobody answered. it stopped, politely.',
      choices: [
        { id: 'listen', label: 'Listen closely', desc: 'Learn what you can.', cost: { research: 10 }, mins: 0.5, tag: 'study',
          run: function (s, rng) {
            var g = grant(s, { research: sc(s, 'research', 150, 60) });
            return { title: 'Voice: logged', text: 'The voice never asked for anything. The Faculty logged every syllable. ' + g + '.', diary: 'you listened. it asked nothing. i find that more unsettling than a demand.' };
          } },
        { id: 'answer', label: 'Answer it', desc: 'Might get an answer back.', cost: { energy: 20 }, mins: 0.5, tag: 'bold',
          run: function (s, rng) {
            if (rng() < 0.5) { var g = grant(s, { exotic: 2 }); return { title: 'Voice: it answered', text: 'Something answered, politely, and left a gift in the signal: ' + g + '.', diary: 'you answered something you could not see. i would have been polite too. it was polite back.' }; }
            return { title: 'Voice: static', text: 'Static, then a long, polite silence.', diary: 'you answered and got static. the static has been very quiet since. i think it is thinking.' };
          } },
        { id: 'mute', label: 'Mute the channel', desc: 'Free. Safe.', cost: {}, tag: 'careful',
          run: function (s, rng) { return { title: 'Voice: muted', text: 'The channel goes quiet. The Faculty writes "muted" in the log.', diary: 'you muted it. it did not seem to mind. that is the part i keep thinking about.' }; } }
      ]
    }
  };
  var EVENT_IDS = ['wreck', 'meteor', 'flare', 'trader', 'voice'];

  // ---------- v0.4.1.2 Salvage: parts from trips build gear and open places; Tide Frames let the hull hold deeper ----------
  var SPARE = { plating: { name: 'Plating', dest: 'debris' }, optics: { name: 'Optics', dest: 'ring' }, cores: { name: 'Cores', dest: 'skirt' } };
  var SPARE_IDS = ['plating', 'optics', 'cores'];
  var SAL = { restock: 1200, stock: 8, take: [2, 3, 4, 6], repeat: 1, slotRings: [0, 2, 5] };   // stock per site refills 1 part per `restock` seconds, whatever the crew size
  var BUILD = {      // order = what the tracker points at when you have not picked
    pring:  { name: 'Photon Ring passage', kind: 'pass', dest: 'ring',  cost: { plating: 6 },  fx: 'Opens the Photon Ring Survey.' },
    probes: { name: 'Probe swarm',         kind: 'kit',  cost: { plating: 4 },                 fx: 'Unlocks the kit: +30% materials.' },
    black:  { name: 'Black Box',           kind: 'slot', cost: { plating: 6 },                 fx: 'Failed trips keep 70% of the haul. Successful trips pay 10% less.' },
    charts: { name: 'Star charts',         kind: 'kit',  cost: { optics: 5 },                  fx: 'Unlocks the kit: -6% risk.' },
    pskirt: { name: 'Skirt passage',       kind: 'pass', dest: 'skirt', cost: { optics: 10 },  fx: 'Opens The Skirt.' },
    frame1: { name: 'Tide Frame I',        kind: 'frame', lv: 1, cost: { plating: 10, optics: 8 }, fx: 'Hull holds down to 3.2 Rs.' },
    cargo:  { name: 'Cargo Sled',          kind: 'slot', cost: { plating: 8, optics: 4 },      fx: '+30% materials. Trips are 25% longer.' },
    shield: { name: 'Rad shielding',       kind: 'kit',  cost: { cores: 6 },                   fx: 'Unlocks the gear: -8% risk.' },
    sling:  { name: 'Slingshot Booster',   kind: 'slot', cost: { optics: 8, cores: 4 },        fx: 'Trips are 20% shorter. +8% risk.' },
    frame2: { name: 'Tide Frame II',       kind: 'frame', lv: 2, cost: { optics: 20, cores: 12 },  fx: 'Hull holds down to 2.1 Rs.' },
    bottle: { name: 'Strangelet Bottle',   kind: 'slot', cost: { cores: 10 },                  fx: '+40% Strangelets. -25% supplies.' },
    frame3: { name: 'Tide Frame III',      kind: 'frame', lv: 3, cost: { cores: 40 },          fx: 'Hull holds down to 1.7 Rs.' }
  };
  var BUILD_IDS = ['pring', 'probes', 'black', 'charts', 'pskirt', 'frame1', 'cargo', 'shield', 'sling', 'frame2', 'bottle', 'frame3'];
  var HULL = { hold: [8, 10, 12, 13], mins: [30, 10, 4], backAt: 25, idle: 180 };   // orbit step each Frame level holds; minutes a full hull lasts 1 / 2 / 3 levels past it
  function newSal() { return { parts: { plating: 0, optics: 0, cores: 0 }, stock: { debris: SAL.stock, ring: SAL.stock, skirt: SAL.stock }, built: {}, bp: {}, gear: [], track: null, keep: 0 }; }
  function built(s, id) { return !!s.sal.built[id]; }
  function needsBuild(s, gearId) { return !!BUILD[gearId] && !built(s, gearId); }
  function allowGear(s, gear) {      // drops kits and gear this run has not built (or the No Kits challenge bans)
    var out = {}, k;
    for (k in gear) if (!(needsBuild(s, k) || (kitsBanned(s) && KIT_IDS.indexOf(k) >= 0))) out[k] = gear[k];
    return out;
  }
  function slotCount(s) { return SAL.slotRings.filter(function (n) { return s.obs.rings >= n; }).length; }
  function slotList(s, gear) { return gear && gear.sl !== undefined ? gear.sl : s.sal.gear; }      // a trip out keeps the gear it left with
  function slotOn(s, gear, id) { return slotList(s, gear).indexOf(id) >= 0; }
  function slotDur(s) { return (slotOn(s, null, 'cargo') ? 1.25 : 1) * (slotOn(s, null, 'sling') ? 0.8 : 1); }
  function buildCost(s, id) {
    var c = {}, k;
    for (k in BUILD[id].cost) c[k] = s.sal.bp[id] ? Math.ceil(BUILD[id].cost[k] / 2) : BUILD[id].cost[k];
    return c;
  }
  function buildCan(s, id) {
    var b = BUILD[id], k, c;
    if (!b) return no('No such thing.');
    if (built(s, id)) return no('Already built.');
    if (!s.bayBuilt) return no('Build the Launch Bay first.');
    if (b.lv > 1 && !built(s, 'frame' + (b.lv - 1))) return no('Build the Frame before it first.');
    c = buildCost(s, id);
    for (k in c) if (s.sal.parts[k] < c[k]) return no('Not enough ' + SPARE[k].name + '.');
    return ok();
  }
  function buildGear(s, id) {
    var can = buildCan(s, id), k, c;
    if (!can.ok) return can;
    c = buildCost(s, id);
    for (k in c) s.sal.parts[k] -= c[k];
    s.sal.built[id] = true; s.sal.bp[id] = true;
    if (BUILD[id].kind === 'slot' && s.sal.gear.length < slotCount(s)) s.sal.gear.push(id);
    if (s.sal.track === id) s.sal.track = null;
    slog(s, 'ring', BUILD[id].name + ' built from salvage.');
    if (!s.flags.firstSalvage) { s.flags.firstSalvage = true; diary(s, 'you made something out of what fell near me. i was going to keep that. it is fine.'); }
    return ok(BUILD[id].name + ' built.');
  }
  function toggleSlot(s, id) {
    var b = BUILD[id], g = s.sal.gear, i = g.indexOf(id);
    if (!b || b.kind !== 'slot' || !built(s, id)) return no('Not built.');
    if (i >= 0) { g.splice(i, 1); return ok(b.name + ' taken off.'); }
    if (g.length >= slotCount(s)) {
      if (slotCount(s) > 1) return no('Every slot is full. Take something off first.');
      g.length = 0;
    }
    g.push(id);
    return ok(b.name + ' fitted.');
  }
  function trackTarget(s) {
    if (BUILD[s.sal.track] && !built(s, s.sal.track)) return s.sal.track;
    for (var i = 0; i < BUILD_IDS.length; i++) if (!built(s, BUILD_IDS[i])) return BUILD_IDS[i];
    return null;
  }
  function setTrack(s, id) { if (!BUILD[id] || built(s, id)) return no('Nothing to track.'); s.sal.track = id; return ok('Tracking ' + BUILD[id].name + '.'); }
  function spareOf(dest) { for (var i = 0; i < SPARE_IDS.length; i++) if (SPARE[SPARE_IDS[i]].dest === dest) return SPARE_IDS[i]; return null; }
  function salWant(s, dest, len, fail, repeat) {      // how many parts a trip would take, before looking at the stock
    var n = repeat ? SAL.repeat : SAL.take[len || 0];
    return fail ? Math.floor(n * (slotOn(s, null, 'black') ? 0.7 : 0.35)) : n;
  }
  function salTick(s, h) { DEST_IDS.forEach(function (d) { s.sal.stock[d] = Math.min(SAL.stock, s.sal.stock[d] + h / SAL.restock); }); }
  // Tide Frames: past the depth the hull is built for, the tides beat any repair.
  function frameLv(s) { return built(s, 'frame3') ? 3 : built(s, 'frame2') ? 2 : built(s, 'frame1') ? 1 : 0; }
  function depthBand(i) { for (var b = 0; b < 3; b++) if (i <= HULL.hold[b]) return b; return 3; }
  function overLv(s, i) { if (i === undefined) i = s.orbit; return i <= s.sal.keep ? 0 : Math.max(0, depthBand(i) - frameLv(s)); }
  function holdIndex(s) { return Math.max(HULL.hold[frameLv(s)], s.sal.keep); }
  function tideDrain(s) { var n = overLv(s); return n ? 100 / (HULL.mins[n - 1] * 60) : 0; }
  function forecast(s, i) {      // what the hull would do at orbit step i: {holds} or {secs until it fails}
    var r = ratesAt(s, i), net = r.drain - r.repair;
    return net <= 1e-9 ? { holds: true, over: overLv(s, i) } : { holds: false, over: overLv(s, i), secs: s.hull / net };
  }
  function unlockText(id) { var u = UPGRADES[id]; return 'Unlocks ' + u.name + ': ' + u.fx.replace(/\.$/, ''); }
  function migrateSal(s, o) {
    if (!(s.bld.collector >= 1)) s.bld.collector = 1;      // the Scoop button is gone: every station has one Collector
    if (!o.sal) {      // a save from before Salvage: this run keeps everything it had open, and its depth
      s.sal = newSal();
      if (s.bayBuilt) s.sal.built = { probes: true, charts: true, shield: true };
      if (s.bayBuilt && s.trips.debris >= 1) s.sal.built.pring = true;
      if (s.bayBuilt && s.trips.ring >= 1) s.sal.built.pskirt = true;
      s.sal.keep = s.orbit;
      if (s.clock > 30) diary(s, 'the station learned to salvage. everything you had open is still open. it is on the gear tab.', true);
      return;
    }
    var v = s.sal && typeof s.sal === 'object' ? s.sal : {}, out = newSal();
    function num(x, hi) { x = Number(x); return x > 0 && isFinite(x) ? Math.min(x, hi) : 0; }
    SPARE_IDS.forEach(function (k) { out.parts[k] = Math.floor(num(v.parts && v.parts[k], 1e6)); });
    DEST_IDS.forEach(function (d) { out.stock[d] = v.stock && isFinite(v.stock[d]) ? num(v.stock[d], SAL.stock) : SAL.stock; });
    BUILD_IDS.forEach(function (id) { if (v.built && v.built[id] === true) out.built[id] = true; if (v.bp && v.bp[id] === true) out.bp[id] = true; });
    (Array.isArray(v.gear) ? v.gear : []).forEach(function (id) { if (BUILD[id] && BUILD[id].kind === 'slot' && out.built[id] && out.gear.indexOf(id) < 0 && out.gear.length < SAL.slotRings.length) out.gear.push(id); });
    out.track = BUILD[v.track] ? v.track : null;
    out.keep = Math.floor(num(v.keep, ORBITS.length - 1));
    s.sal = out;
  }

  // ---------- helpers ----------
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function defaultRng() { return Math.random(); }
  function rint(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }
  function has(s, id) { return !!s.upg[id]; }

  function defaultSettings() { return { haptics: true, hold: 'normal', lite: false, fmt: 'short', qty: '1', tut: true, fold: { solved: false, tuned: false } }; }
  function newState() {
    var crew = {};
    CREW_IDS.forEach(function (id) { crew[id] = { status: 'ready', fatigue: 0, trips: 0, bond: null, lines: 0 }; });
    return {
      v: VERSION, gv: GAME_VERSION,
      clock: 0, wall: 0, created: 0,
      res: { energy: 10, research: 0, supplies: 0, exotic: 0, scrap: 0, lens: 0 },
      total: { energy: 0, research: 0, supplies: 0, exotic: 0, scrap: 0, lens: 0 },
      bld: { collector: 1, lab: 0, farm: 0 },
      dive: { cur: null, next: 0, n: 0, last: '' }, book: {},      // v0.4.2 the dive and the discovery book
      sal: newSal(),      // v0.4.1.2 parts, gear, passages, Tide Frames
      upg: {}, relics: [],
      orbit: 0, hull: 100, breach: false,
      bayBuilt: false,
      crew: crew,
      expeds: [],          // {id, dest, lead, start, end, tether, shield}
      strand: [],          // {id, crew, since, dest, logs:[{text,garbled,decoded,at}], nextRadio, rescue:null}
      trips: { debris: 0, ring: 0, skirt: 0 },
      mast: { debris: 0, ring: 0, skirt: 0 },      // v0.3.12.1 mastery points per destination; kept through prestige
      rescues: 0, nextId: 1,
      flags: {}, queue: [], diary: [], log: [], logN: 0, logSeq: 0,   // v0.3.14: ship's log; logSeq keeps log and diary in order
      cats: { pets: 0 },
      meta: newMeta(),   // v0.4.0 Echoes: everything about falling in
      ev: { live: 0, need: EVENT_FIRST_NEED, pending: null, last: null, count: 0, missed: 0, tally: {}, picks: [] },   // random events
      xp: { active: [], done: {}, lv: {} },     // Faculty experiments (lv = v0.3.9.1 repeat levels finished)
      sig: { cur: null, next: 0, listen: 0, n: 0 },   // v0.3.9.1 signals on demand
      obs: { rings: 0, lv: [] },        // Ring Observatory: tiers built, micro level of each
      op: { solved: {}, active: null, frontier: 0 },  // Open Problems
      pin: null,                        // v0.3.1: pinned goal {k:'ring'} | {k:'micro',id:ringIndex} | {k:'op',id:problemId}
      ws: { lv: { scoop: 0, lens: 0, core: 0 }, parts: [], offer: null },   // v0.3.8 Workshop: levels, picked parts [{k,v,c}], waiting choice
      oc: { sys: null, heat: 0, push: false, charge: 0, bank: 0, vent: false },                             // v0.3.8 Overclock (sys = what is boosted, null = off)
      con: { night: false, alert: false, ping: 0, used: false },   // v0.3.9.3c Console switches (ping = station clock when the sonar is ready)
      auto: { on: false, plans: [], reserve: 'safe', why: '', last: '', relay: { on: false, order: CREW_IDS.slice(), i: 0, prev: null, why: '' } },   // v0.3.8.4 Repeat last trip (b: one plan per launch rail)
      tut: { seen: {} },                // tutorial tips already dismissed
      pw: { energy: 2, research: 2, supplies: 2 },        // v0.3.13.2 power cells
      post: { energy: null, research: null, supplies: null },   // v0.3.13.2 who is posted where
      al: { cur: null, act: 0, hot: 0, idle: 0, n: 0 },   // v0.3.13.2 alerts
      words: W.fresh(),                 // v0.3.10: line picker memory, mystery thread progress, raw runs in a row
      set: defaultSettings()            // v0.3.1: haptics, hold speed, lite scene, number format, buy quantity, folded sections
    };
  }

  // ---------- diary (the hole's voice) ----------
  function diary(s, text, note, who) {      // note = worth a quiet toast (a ring, a solved problem); who = 'faculty' for the Faculty's own lines
    var d = { t: s.clock, text: text, q: ++s.logSeq };
    if (note) d.n = 1;
    if (who) d.who = who;
    s.diary.push(d);
    if (s.diary.length > 250) s.diary.splice(0, s.diary.length - 250);
  }
  // ---------- v0.3.14: ship's log (short and dry; the hole's notes sit between these in the Logbook) ----------
  // who = the lead an entry is about. Every fourth entry gets a crew member's line; picked by count, never by the game's dice.
  var SAY_EVERY = 4;
  function slog(s, kind, text, who) {
    var d = { t: s.clock, text: text, q: ++s.logSeq };
    if (s.logN++ % SAY_EVERY === 0) {
      var away = kind === 'strand';      // someone stranded does not comment on it
      var from = who && !away && kind !== 'rescue' ? who : null;
      if (!from) { var home = CREW_IDS.filter(function (id) { return id !== who && s.crew[id].status === 'ready'; }); if (home.length) from = home[s.logN % home.length]; }
      if (from) { var list = SAYS[kind][from]; d.say = [from, list[Math.floor(s.logN / SAY_EVERY) % list.length]]; }
    }
    s.log.push(d);
    if (s.log.length > 250) s.log.splice(0, s.log.length - 250);
  }
  var SAYS = {
    out:    { pip: ['Back with something shiny.', 'I packed a snack. One.'], flux: ['Charge is good. Going.', 'Keep the lights on for me.'], vik: ['Gloves on. Straps checked.', 'Do not touch my bench.'], rook: ['Departure noted. By me.', 'Checklist complete. Twice.'] },
    back:   { pip: ['Told you. Shiny.', 'Nothing followed me. Probably.'], flux: ['Back. Battery at a polite level.', 'All systems mostly where I left them.'], vik: ['Home. Where is the kettle?', 'Ship needs a wipe. So do I.'], rook: ['Returned on my own terms.', 'No incidents worth a second page.'] },
    strand: { pip: ['Hang on out there. I know a shortcut.', 'They owe me a snack. Go get them.'], flux: ['I still have their signal. Faint.', 'Saving power for the rescue.'], vik: ['Nobody sleeps until they are back.', 'Get me a tether.'], rook: ['I did say be careful.', 'Opening a rescue file.'] },
    rescue: { pip: ['Fast as I can. Faster.', 'Nobody gets left.'], flux: ['Line is out. Watching the load.', 'Bringing them in gently.'], vik: ['Hold the kettle. Both cups.', 'I have the good wrench.'], rook: ['By the book this time.', 'Proceeding with all due caution.'] },
    ring:   { pip: ['Can we hang a lamp on it?', 'Biggest thing I never salvaged.'], flux: ['It hums. I like it.', 'Load is balanced. Lovely.'], vik: ['It will need upkeep. Everything does.', 'Good welds. I looked.'], rook: ['Inspected. Grudgingly impressed.', 'Please nobody lean on it.'] },
    hull:   { pip: ['That noise was not me.', 'Tape. I have tape.'], flux: ['Rerouting around the loud part.', 'Gauges are being dramatic.'], vik: ['Patch first. Talk after.', 'Who did this to my hull?'], rook: ['Entered under "preventable".', 'Everyone away from that seam.'] }
  };
  function destName(id) { var n = DESTS[id].name; return /^The /.test(n) ? 'the ' + n.slice(4) : 'the ' + n; }
  function breachSealed(s) { s.breach = false; slog(s, 'hull', 'Hull breach sealed.'); diary(s, 'the breach is sealed. the station breathes again.'); }
  function event(s, id, title, body) { s.queue.push({ id: id, title: title, body: body }); }

  // ---------- derived numbers ----------
  function dilation(r) { return 1 / Math.sqrt(1 - 1 / r); }
  function stress(r) { return Math.pow(4 / r, 3) / 100; }       // hull points/sec at radius r
  function radius(s) { return ORBITS[s.orbit]; }
  function yieldMult(s) { return Math.pow(dilation(radius(s)), 3); }

  function relicMult(s, key) {
    var m = 1;
    s.relics.forEach(function (id) { RELICS.forEach(function (r) { if (r.id === id) m *= r[key]; }); });
    return m;
  }
  function relicRisk(s) {
    var m = 0;
    s.relics.forEach(function (id) { RELICS.forEach(function (r) { if (r.id === id) m += r.risk; }); });
    return m;
  }
  function crewHome(s, id) { return s.crew[id].status === 'ready'; }
  function bayCap(s) { var n = 1; while (has(s, 'bay' + (n + 1))) n++; return n; }      // rails are bought in order

  function softSum(x) { return x <= PART_SOFT ? x : PART_SOFT * Math.sqrt(x / PART_SOFT); }
  function partFx(s) {       // summed bonuses (fractions, softcapped), summed catches, tag counts
    var add = { energy: 0, research: 0, supplies: 0, guard: 0, repair: 0, mats: 0 }, bad = { energy: 0, supplies: 0, stress: 0, risk: 0 }, tags = {}, i, p, d, t;
    for (i = 0; i < s.ws.parts.length; i++) {
      p = s.ws.parts[i]; d = PARTS[p.k]; if (!d) continue;
      add[d.stat] += p.v / 100; tags[d.tag] = (tags[d.tag] || 0) + 1;
      if (d.cStat) bad[d.cStat] += p.c / 100;
    }
    for (t in tags) if (SETS[t]) add[SETS[t].stat] += Math.floor(tags[t] / SET_SIZE) * SETS[t].v / 100;
    for (i in add) add[i] = softSum(add[i]);
    bad.energy = Math.max(-0.5, bad.energy); bad.supplies = Math.max(-0.5, bad.supplies);
    bad.stress = Math.min(1, bad.stress); bad.risk = Math.min(0.15, bad.risk);
    return { add: add, bad: bad, tags: tags };
  }
  function wsEff(L) { return L <= WS_SOFT ? L : WS_SOFT * Math.pow(L / WS_SOFT, 0.6); }
  function wsBonus(s, line) { return WS[line].per * wsEff(s.ws.lv[line] || 0); }
  function ocMult(s, sys) { return s.oc.sys === sys ? (s.oc.heat > 100 ? OC.pushBoost : OC.boost) : 1; }

  // v0.3.13.2 The Bridge part 2: three stations. Power = 6 cells split between them (2 each = normal, +-10% per cell, even trade).
  // A lead posted to a station adds a little while they are home. Neither one moves prices or trip pay (see output()).
  var PW = { even: 2, max: 4, step: 0.1 };
  var POST = { bonus: 0.05 };
  var STATION_IDS = ['energy', 'research', 'supplies'];
  var STATIONS = { energy: { name: 'Reactor', feeds: 'Collectors' }, research: { name: 'Labs', feeds: 'Lab Modules' }, supplies: { name: 'Garden', feeds: 'Hydroponics' } };
  function pwMult(s, k) { return wsOpen(s) ? 1 + (s.pw[k] - PW.even) * PW.step : 1; }
  function posted(s, k) { var id = s.post[k]; return !!id && wsOpen(s) && crewHome(s, id); }      // staffed right now
  function stationMult(s, k) { return pwMult(s, k) * (posted(s, k) ? 1 + POST.bonus : 1); }
  function movePower(s, k, dir) {
    if (!wsOpen(s)) return no('Not available yet.');
    if (STATION_IDS.indexOf(k) < 0) return no('No such station.');
    var up = dir > 0, others = STATION_IDS.filter(function (o) { return o !== k; });
    if (up ? s.pw[k] >= PW.max : s.pw[k] <= 0) return no(up ? STATIONS[k].name + ' is at full power.' : STATIONS[k].name + ' has no power left to give.');
    // power comes from whichever other station has the most, and goes to whichever has the least
    others.sort(function (a, b) { return up ? s.pw[b] - s.pw[a] : s.pw[a] - s.pw[b]; });
    var o = others[0];
    s.pw[k] += up ? 1 : -1; s.pw[o] += up ? -1 : 1; s.flags.firstPower = true;
    return ok();
  }
  function evenPower(s) { STATION_IDS.forEach(function (k) { s.pw[k] = PW.even; }); return ok('Power split evenly.'); }
  function postLead(s, k, id) {      // the same lead again takes them off the post
    if (!wsOpen(s)) return no('Not available yet.');
    if (STATION_IDS.indexOf(k) < 0 || !CREW[id]) return no('No such post.');
    if (s.post[k] === id) { s.post[k] = null; return ok(CREW[id].name + ' is off the ' + STATIONS[k].name + '.'); }
    if (!crewHome(s, id)) return no(CREW[id].name + ' is not home.');
    STATION_IDS.forEach(function (o) { if (s.post[o] === id) s.post[o] = null; });
    s.post[k] = id; s.flags.firstPost = true;
    return ok(CREW[id].name + ' is posted to the ' + STATIONS[k].name + '.');
  }

  // Alerts: one at a time, never while away, no penalty for missing one. Often while you play (every 6-10 min of it),
  // about once or twice a day while the game just sits open. Own counters, so no other dice rolls shift.
  var ALERT = { every: [360, 600], hold: 180, idleEvery: [43200, 72000], idleHold: 1200, active: 300, mins: 1, floor: 10 };
  var ALERT_TEXT = { energy: ['Coolant spike', 'Loose plasma line', 'Scoop out of line'], research: ['Sample jam', 'Sensor drift', 'Cold store warning'], supplies: ['Water line leak', 'Grow lamp flicker', 'Seed tray stuck'] };
  function touch(s) { s.al.hot = s.clock + ALERT.active; }      // the UI calls this when the player does something
  function spread(n, r) { return r[0] + (n * 7919 + 311) % (r[1] - r[0]); }
  function raiseAlert(s, hold) {
    var n = s.al.n++, sys = STATION_IDS[(n + Math.floor(n / 3)) % 3];
    s.al.cur = { sys: sys, text: ALERT_TEXT[sys][n % 3], exp: s.clock + hold };
    s.al.act = 0; s.al.idle = s.clock + spread(n + 1, ALERT.idleEvery);
  }
  function alertTick(s, h, live) {
    if (s.al.cur && s.clock >= s.al.cur.exp) s.al.cur = null;
    if (!live || !wsOpen(s) || s.al.cur) return;
    if (s.clock < s.al.hot) { s.al.act += h; if (s.al.act >= spread(s.al.n, ALERT.every)) raiseAlert(s, ALERT.hold); }
    else if (!s.al.idle) s.al.idle = s.clock + spread(s.al.n, ALERT.idleEvery);
    else if (s.clock >= s.al.idle) raiseAlert(s, ALERT.idleHold);
  }
  function alertPay(s) { return s.al.cur ? minutesOf(s, s.al.cur.sys, ALERT.mins, ALERT.floor) : 0; }
  function answerAlert(s) {
    var c = s.al.cur; if (!c || s.clock >= c.exp) return no('That alert has passed.');
    var p = alertPay(s); gain(s, c.sys, p); s.al.cur = null;
    return ok('Fixed: ' + c.text.toLowerCase() + '. +' + (p >= 1e6 ? p.toExponential(2) : Math.round(p)) + ' ' + c.sys + '.');
  }
  function migrateStations(s) {      // v0.3.13.2: new fields, no schema bump; junk is repaired
    var w = s.pw || {}, sum = 0, good = true, seen = {};
    STATION_IDS.forEach(function (k) { var v = w[k]; if (!(v >= 0 && v <= PW.max && v % 1 === 0)) good = false; else sum += v; });
    if (!good || sum !== PW.even * 3) s.pw = { energy: PW.even, research: PW.even, supplies: PW.even };
    var q = s.post || {}, post = {};
    STATION_IDS.forEach(function (k) { var id = CREW_IDS.indexOf(q[k]) >= 0 && !seen[q[k]] ? q[k] : null; if (id) seen[id] = true; post[k] = id; });
    s.post = post;
    var a = s.al && typeof s.al === 'object' ? s.al : {}, c = a.cur;
    function num(v) { return v > 0 && isFinite(v) ? v : 0; }
    s.al = { cur: c && STATION_IDS.indexOf(c.sys) >= 0 && num(c.exp) ? { sys: c.sys, text: String(c.text || ALERT_TEXT[c.sys][0]), exp: Math.min(c.exp, s.clock + ALERT.idleHold) } : null,
      act: num(a.act), hot: Math.min(num(a.hot), s.clock + ALERT.active), idle: num(a.idle), n: Math.floor(num(a.n)) };
  }

  function rates(s) {
    var y = yieldMult(s);
    var pen = s.breach ? 0.3 : 1;
    var rg = ringMults(s), pa = (1 + perk(s, 'all')) * (1 + ECHO.out.per * (s.meta.shop.out || 0));
    var em = (has(s, 'sails') ? 1.5 : 1) * (has(s, 'hawking') ? 2 : 1) * (has(s, 'penrose') ? 2 : 1) * (has(s, 'ergo') ? 1.75 : 1) * (1 + xpBonus(s, 'spin')) * relicMult(s, 'energy') * rg.energy * (1 + perk(s, 'energy')) * pa;
    var rm = (has(s, 'lens') ? 1.5 : 1) * (has(s, 'ringrelay') ? 2 : 1) * (1 + xpBonus(s, 'shadow')) * relicMult(s, 'research') * rg.research * (1 + perk(s, 'research')) * pa;
    var sm = (has(s, 'farmvault') ? 2 : 1) * (has(s, 'greenhouse') ? 2 : 1) * (1 + xpBonus(s, 'tidal')) * relicMult(s, 'supplies') * rg.supplies * (1 + perk(s, 'supplies')) * pa;
    var pf = partFx(s), all = 1 + wsBonus(s, 'core');
    em *= (1 + wsBonus(s, 'scoop')) * all * (1 + pf.add.energy) * (1 + pf.bad.energy) * ocMult(s, 'energy') * (s.con.night ? 1 - CON.nightEnergy : 1);
    rm *= (1 + wsBonus(s, 'lens')) * all * (1 + pf.add.research) * ocMult(s, 'research');
    sm *= all * (1 + pf.add.supplies) * (1 + pf.bad.supplies) * ocMult(s, 'supplies');
    em *= sigMul(s, 'energy'); rm *= sigMul(s, 'research'); sm *= sigMul(s, 'supplies');
    em *= stationMult(s, 'energy'); rm *= stationMult(s, 'research'); sm *= stationMult(s, 'supplies');
    var vikHome = crewHome(s, 'vik');
    var drain = stress(radius(s)) * (has(s, 'shield') ? 0.5 : 1) * (has(s, 'cryo') ? 0.75 : 1) * (1 - xpBonus(s, 'hawk')) * (1 + perk(s, 'hullStress')) * (1 - Math.min(0.5, pf.add.guard)) * (1 + pf.bad.stress) * sigStress(s);
    var tide = tideDrain(s); if (tide) drain = tide;      // past the Frame's rating the tides replace ordinary stress
    if (s.oc.sys && s.oc.heat > 100) drain += OC.drain * (s.oc.heat - 100) / (OC.max - 100);      // pushing past the limit
    var repair = (0.05 + (vikHome ? 0.03 : 0)) * (has(s, 'nano') ? 2 : 1) * (has(s, 'cryo') ? 1.5 : 1) * (1 + perk(s, 'repair')) * (1 + pf.add.repair);
    if (tide) repair = 0;      // past what the hull is built for, only your own hands buy time
    return {
      energy: s.bld.collector * milestoneMult(s.bld.collector) * BUILDINGS.collector.rate * em * y * pen,
      research: s.bld.lab * milestoneMult(s.bld.lab) * BUILDINGS.lab.rate * rm * y * pen,
      supplies: s.bld.farm * milestoneMult(s.bld.farm) * BUILDINGS.farm.rate * sm * y * pen,
      yield: y, dil: dilation(radius(s)), drain: drain, repair: repair, radius: radius(s)
    };
  }

  // per-module output right now (milestones included), for the card
  function moduleRate(s, id) {
    var b = BUILDINGS[id], n = s.bld[id], r;
    if (n > 0) return rates(s)[b.res] / n;
    s.bld[id] = 1; r = rates(s)[b.res]; s.bld[id] = 0; return r;
  }
  // v0.3.8.1: THE scaling helper. "N minutes of current output" of energy, research or supplies, never below floor.
  // An overclock or a breach never moves it, so neither can be used to buy cheap or cash in big.
  function output(s, res) { return rates(s)[res] / ocMult(s, res) / stationMult(s, res) / (s.breach ? 0.3 : 1); }
  function minutesOf(s, res, mins, floor) { return big(Math.ceil(Math.max(floor || 0, output(s, res) * mins * 60))); }

  function buildingCost(s, id) {
    var b = BUILDINGS[id];
    return Math.ceil(b.base * Math.pow(b.growth, s.bld[id]));
  }
  function orbitCost(s) {
    if (s.orbit >= ORBITS.length - 1) return null;
    var f = has(s, 'gyro') ? 0.7 : 1;
    return { energy: Math.ceil(300 * Math.pow(2.4, s.orbit) * f), research: Math.ceil(20 * Math.pow(1.9, s.orbit) * f) };
  }
  function canPay(s, cost) {
    for (var k in cost) if (s.res[k] + 1e-9 < cost[k]) return false;
    return true;
  }
  function pay(s, cost) { for (var k in cost) s.res[k] -= cost[k]; }
  function gain(s, k, v) { s.res[k] += v; s.total[k] += v; }

  function upgradeReqMet(s, u) {
    var r = u.req;
    if (!r) return true;
    if (r === 'lab2') return s.bld.lab >= 2;
    if (r === 'farm1') return s.bld.farm >= 1;
    if (r.indexOf('rail:') === 0) { var n = +r.slice(5); return n <= RAIL.max && has(s, 'bay' + (n - 1)); }
    if (r.indexOf('orbit') === 0) return s.orbit >= parseInt(r.slice(5), 10);
    if (r === 'debris1') return s.trips.debris >= 1;
    if (r === 'ring1') return s.trips.ring >= 1;
    if (r.indexOf('xp:') === 0) return !!(s.xp && s.xp.done[r.slice(3)]);
    return !!s.flags[r];
  }
  function upgradeVisible(s, id) { return !has(s, id) && upgradeReqMet(s, UPGRADES[id]); }

  function destUnlocked(s, id) {
    var u = DESTS[id].unlock;
    if (u === 'bay') return s.bayBuilt;
    if (u === 'debris1') return s.bayBuilt && built(s, 'pring');      // v0.4.1.2: places open by building a passage
    if (u === 'ring1') return s.bayBuilt && built(s, 'pskirt');
    return false;
  }

  // ---------- expedition math ----------
  function launchCost(s, dest, lead) {
    var d = DESTS[dest], c = {};
    for (var k in d.cost) c[k] = d.cost[k];
    if (lead && c.energy) c.energy = Math.ceil(c.energy * CREW[lead].energyCost);
    return c;
  }
  function kitCost(s, id) {
    var g = GEAR[id];
    return g.cost ? g.cost : { supplies: minutesOf(s, 'supplies', g.mins, g.min) };
  }
  function gearCost(gear, s) {
    var c = {};
    GEAR_IDS.forEach(function (id) {
      if (!gear || !gear[id]) return;
      var one = GEAR[id].cost || (s ? kitCost(s, id) : { supplies: GEAR[id].min });
      for (var k in one) c[k] = (c[k] || 0) + one[k];
    });
    return c;
  }
  function matMult(s, gear) { return (1 + partFx(s).add.mats) * (gear && gear.probes ? 1.3 : 1) * (slotOn(s, gear, 'cargo') ? 1.3 : 1); }
  function addCost(a, b) { var c = {}, k; for (k in a) c[k] = a[k]; for (k in b) c[k] = (c[k] || 0) + b[k]; return c; }

  // Trip pay grows with income: the flat roll is multiplied so its average equals payMins of output (never below 1x).
  function payScale(s, dest) {
    var d = DESTS[dest], k = { supplies: 1, research: 1 };
    ['supplies', 'research'].forEach(function (r) {
      var range = r === 'supplies' ? d.lootSupplies : d.lootResearch, mid = (range[0] + range[1]) / 2;
      if (mid > 0 && d.payMins[r]) k[r] = Math.max(1, big(output(s, r) * d.payMins[r] * 60) / mid);
    });
    return k;
  }
  function crewRisk(s, id) {      // personal risk modifier (skill, fatigue, bond, traits)
    var c = s.crew[id], m = CREW[id].risk;
    m -= Math.min(0.08, c.trips * 0.004);
    m += c.fatigue * 0.0015;
    if (c.bond) m -= 0.05;
    m += relicRisk(s);
    return m;
  }
  function tripRisk(s, dest, lead, gear, len, extra) {      // extra = locked in at launch
    var r = DESTS[dest].risk + crewRisk(s, lead);
    if (dest === 'skirt' && has(s, 'skirtmap')) r -= 0.08;
    r += perk(s, 'risk') + partFx(s).bad.risk + sigRisk(s);
    r += extra === undefined ? tripExtra(s, dest, len) : extra;
    GEAR_IDS.forEach(function (id) { if (gear && gear[id]) r += GEAR[id].risk; });
    if (alertFor(s, gear)) r -= CON.alertRisk;
    if (slotOn(s, gear, 'sling')) r += 0.08;
    r = clamp(r, 0.02, 0.85);
    return isRaw(gear) ? Math.min(0.85, r + RAW.risk) : r;      // added after the floor, so a veteran crew still feels it
  }
  function riskUnknown(s, dest) { return dest === 'skirt' && !s.flags.firstStrand; }

  function rescueRisk(s, strandId, rescuer, method) {
    var st = findStrand(s, strandId);
    var r = RESCUE[method].risk + crewRisk(s, rescuer);
    r -= Math.min(0.18, (st ? st.logs.filter(function (l) { return l.decoded; }).length : 0) * 0.06);
    return clamp(r, 0.02, 0.85);
  }
  function rescueCost(s, method) {
    var m = RESCUE[method], c = {}, k;
    for (k in m.cost) c[k] = m.mins[k] ? minutesOf(s, k, m.mins[k], m.cost[k]) : m.cost[k];
    return c;
  }
  function rescueHaul(s, method) {
    var h = {}, k;
    for (k in HAUL) h[k] = minutesOf(s, k, HAUL[k].mins * RESCUE[method].haul, HAUL[k].min * RESCUE[method].haul);
    return h;
  }
  function hullKitCost(s) { return { supplies: minutesOf(s, 'supplies', HULLKIT.mins, HULLKIT.min) }; }
  function hullKitCan(s) {
    if (s.hull >= HULLKIT.below && !s.breach) return no('The hull is fine.');
    if (!canPay(s, hullKitCost(s))) return no('Not enough supplies.');
    return ok();
  }
  function useHullKit(s) {
    var c = hullKitCan(s);
    if (!c.ok) return c;
    pay(s, hullKitCost(s));
    s.hull = Math.min(100, s.hull + HULLKIT.heal);
    if (s.breach && s.hull >= 30) breachSealed(s);
    return ok('Hull patched to ' + Math.round(s.hull) + '%.');
  }
  function findStrand(s, id) { for (var i = 0; i < s.strand.length; i++) if (s.strand[i].id === id) return s.strand[i]; return null; }
  // v0.3.8.2: a radio log is cleared by tapping back a colour sequence (free), or auto-decoded for research.
  var DECODE = { pads: 4, mins: 0.5, min: 5 };
  // v0.3.8.3: clean tune-ins in a row cut time off the running Open Problem: streak x step of its full length, capped per problem.
  var STREAK = { step: 0.02, top: 5, cap: 0.25 };
  function streakCut(s) {
    var a = s.op.active, n = Math.min(s.op.streak || 0, STREAK.top);
    if (!a || !n) return 0;
    var done = a.cut || 0, full = a.end - a.start + done;
    var cut = Math.min(full * STREAK.step * n, full * STREAK.cap - done, a.end - s.clock);
    if (!(cut > 0)) return 0;
    a.end -= cut; a.cut = done + cut;
    return cut;
  }
  function decodeCost(s) { return minutesOf(s, 'research', DECODE.mins, DECODE.min); }
  function decodeSeq(s, strandId, idx) {      // same log, same sequence, so a retry is the same tune; later logs are longer
    var len = !strandId ? 3 + idx % 3 : idx < 2 ? 3 : idx < 5 ? 4 : 5, out = [], x = (strandId * 7919 + idx * 104729 + 12345) >>> 0;   // strandId 0 = a passing signal
    while (out.length < len) {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      out.push((x >>> 16) % DECODE.pads);
    }
    return out;
  }
  function hearThread(s, log) {      // v0.3.10: a tuned-in thread part is filed, once, in order
    var n = W.hear(s, log);
    if (!n) return '';
    diary(s, 'The other log, part ' + n + ' of ' + W.THREAD.length + ' filed. ' + (n === W.THREAD.length ? 'We have all of it, and no explanation yet.' : n === 1 ? 'We do not know who is reading it.' : 'We are keeping them in order.'), true, 'faculty');
    return ' The other log: part ' + n + '.';
  }
  function rawPay(s) { return RAW.pay * sigPay(s); }
  function rawLogPay(s, st) {      // once per stranding, so getting stranded on purpose never turns into a farm
    if (!st || !st.raw || st.rawPaid) return '';
    var n = rawPay(s); st.rawPaid = true; gain(s, 'research', n);
    return ' Raw run log: +' + n + ' research.';
  }
  function decodePlay(s, strandId, idx, taps) {
    var st = strandId ? findStrand(s, strandId) : null;
    var log = strandId ? st && st.logs[idx] : s.sig.cur && s.sig.cur.n === idx ? s.sig.cur : null;
    if (!log) return no('No such log.');
    if (log.decoded) return no('Already decoded.');
    if (String(taps) !== String(decodeSeq(s, strandId, idx))) { log.missed = true; s.op.streak = 0; return no('Static. Try again.'); }
    log.decoded = true;
    var paid = '';
    if (!strandId) {
      var pay_ = sigPay(s);
      gain(s, 'research', pay_); paid = ' +' + pay_ + ' research.';
      s.sig.cur = null;
    } else paid = rawLogPay(s, st);
    paid += hearThread(s, log);
    if (log.missed) return ok('Signal clear.' + paid);
    s.op.streak = (s.op.streak || 0) + 1;
    var cut = streakCut(s), mins = Math.round(cut / 60);
    return ok('Signal clear.' + paid + ' Streak ' + s.op.streak + (cut ? '. The Faculty gains ' + (mins >= 1 ? mins + ' min' : Math.round(cut) + 's') + '.' : '.'));
  }

  function sigOpen(s) { return !!s.bayBuilt; }
  function sigPay(s) { return minutesOf(s, 'research', SIG.mins, SIG.min); }
  function sigArrive(s) {
    var from = DEST_IDS.filter(function (id) { return destUnlocked(s, id); }), n = s.sig.n;
    var src = from[(n * 5 + 1) % from.length] || 'debris';
    var made = W.sigLog(s, src, n);
    s.sig.cur = { n: n, src: src, text: made.text };
    if (made.th !== undefined) s.sig.cur.th = made.th;
    if (made.wx) s.sig.cur.wx = made.wx;
    s.sig.n = n + 1;
  }
  function sigListen(s) {
    if (!sigOpen(s)) return no('No antenna yet.');
    if (s.sig.cur) return no('A signal is already waiting.');
    if (s.clock < s.sig.listen) return no('The antenna is still settling.');
    sigArrive(s); s.sig.listen = s.clock + SIG.cool; s.sig.next = 0;
    return ok('Signal found. Tune in.');
  }
  function sigTick(s) {       // one waits at a time, so time away never stacks them up. Its own spacing, so it never shifts other dice rolls.
    if (!sigOpen(s) || s.sig.cur) return;
    if (!s.sig.next) { s.sig.next = s.clock + SIG.every[0] + (s.sig.n * 7919 + 137) % (SIG.every[1] - SIG.every[0]); return; }
    if (s.clock >= s.sig.next) { sigArrive(s); s.sig.next = 0; }
  }
  function migrateSig(s) {      // v0.3.9.1: new field, no schema bump; junk is repaired
    var g = s.sig && typeof s.sig === 'object' && !Array.isArray(s.sig) ? s.sig : {};
    function num(v) { return v > 0 && isFinite(v) ? v : 0; }
    var c = g.cur, n = Math.floor(num(g.n));
    if (!c || typeof c !== 'object' || !SIG_TEXT[c.src] || !(c.n >= 0 && c.n % 1 === 0)) c = null;
    else {
      var th = c.th;
      c = { n: c.n, src: c.src, text: String(c.text || SIG_TEXT[c.src][0]), missed: c.missed === true };
      if (th >= 0 && th % 1 === 0) c.th = th;
      if (g.cur.wx === 'flare' || g.cur.wx === 'swell') c.wx = g.cur.wx;
    }
    s.sig = { cur: c, next: num(g.next), listen: Math.min(num(g.listen), s.clock + SIG.cool), n: n };
  }

  // ---------- actions ----------
  function ok(msg) { return { ok: true, msg: msg || '' }; }
  function no(msg) { return { ok: false, msg: msg }; }

  function scoop(s) {
    var v = 1 + s.bld.collector * 0.1;
    gain(s, 'energy', v);
    return ok();
  }
  function buy(s, id) {
    var b = BUILDINGS[id]; if (!b) return no('Unknown module.');
    var c = buildingCost(s, id);
    if (s.res.energy < c) return no('Not enough energy.');
    s.res.energy -= c; s.bld[id]++;
    return ok();
  }
  // v0.3.1: buy x1 / x10 / Max for modules. x10 is all-or-nothing (predictable); Max buys as many as energy allows.
  function buildingCostN(s, id, n) {
    var b = BUILDINGS[id], c = s.bld[id], t = 0;
    for (var i = 0; i < n; i++) t += Math.ceil(b.base * Math.pow(b.growth, c + i));
    return t;
  }
  function maxBuyable(s, id) {
    var b = BUILDINGS[id], c = s.bld[id], e = s.res.energy, n = 0;
    while (n < 5000) { var k = Math.ceil(b.base * Math.pow(b.growth, c + n)); if (!(e + 1e-9 >= k)) break; e -= k; n++; }
    return n;
  }
  function qtyOf(s, id, qty) { return qty === '10' ? 10 : qty === 'max' ? maxBuyable(s, id) : 1; }
  function buyQty(s, id, qty) {
    var b = BUILDINGS[id]; if (!b) return no('Unknown module.');
    var n = qtyOf(s, id, qty);
    if (n < 1) return no('Not enough energy.');
    var c = buildingCostN(s, id, n);
    if (s.res.energy < c) return no('Not enough energy.');
    s.res.energy -= c; s.bld[id] += n;
    return ok(n > 1 ? b.name + ' \u00d7' + n + ' built.' : '');
  }
  function buyUpgrade(s, id) {
    var u = UPGRADES[id];
    if (!u || has(s, id)) return no('Already researched.');
    if (!upgradeReqMet(s, u)) return no('Not available yet.');
    if (!canPay(s, u.cost)) return no('Not enough resources.');
    pay(s, u.cost); s.upg[id] = true;
    if (id === 'penrose') diary(s, 'you split a particle at my edge and kept half of me. i did not mind. i found it flattering.');
    if (id === 'shield') diary(s, 'you wrapped the station in tidal shielding. i stretch things. it is not personal.');
    return ok(u.name + ' researched.');
  }
  function orbitCloser(s) {
    var c = orbitCost(s);
    if (!c) return no('You cannot go closer.');
    if (!canPay(s, c)) return no('Not enough resources.');
    pay(s, c); s.orbit++;
    if (s.orbit === 1) diary(s, 'the station moved closer. everything moves closer, eventually.');
    if (s.orbit === 5) diary(s, 'halfway in. you are brave or you are bad at math. both are fine.');
    if (s.orbit === ORBITS.length - 1) diary(s, 'you are very close now. i can hear your hull ticking.');
    return ok('Orbit: ' + ORBITS[s.orbit] + ' Rs');
  }
  function orbitBack(s) {
    if (s.orbit <= 0) return no('Already at the safe orbit.');
    s.orbit--;
    return ok('Backed off to ' + ORBITS[s.orbit] + ' Rs');
  }
  // v0.3.9 Console orbit slider: total price to move in to a step (moving out is free), and the station's numbers there.
  function orbitPath(s, to) {
    var here = s.orbit, sum = { energy: 0, research: 0 };
    for (; s.orbit < to && s.orbit < ORBITS.length - 1; s.orbit++) { var c = orbitCost(s); sum.energy += c.energy; sum.research += c.research; }
    s.orbit = here; return sum;
  }
  function ratesAt(s, i) { var here = s.orbit; s.orbit = i; var r = rates(s); s.orbit = here; return r; }
  function orbitTo(s, to) {
    if (!(to >= 0 && to < ORBITS.length) || to !== Math.floor(to)) return no('No such orbit.');
    if (to === s.orbit) return no('Already there.');
    if (to < s.orbit) { s.orbit = to; return ok('Backed off to ' + ORBITS[to] + ' Rs'); }
    if (!canPay(s, orbitPath(s, to))) return no('Not enough resources.');
    var r; while (s.orbit < to) { r = orbitCloser(s); if (!r.ok) return r; }
    return r;
  }
  function buildBay(s) {
    var cost = { energy: 100, supplies: 10 };
    if (!s.flags.signal) return no('No reason to build one yet.');
    if (s.bayBuilt) return no('Already built.');
    if (!canPay(s, cost)) return no('Not enough resources.');
    pay(s, cost); s.bayBuilt = true;
    slog(s, 'out', 'Launch Bay built.');
    diary(s, 'a door opened on the station. i have never been looked at on purpose before.');
    return ok('Launch Bay built.');
  }
  function activeCount(s) { return s.expeds.length; }
  function railBusy(s, i) { return s.expeds.some(function (e) { return e.rail === i; }); }
  // A hand launch takes the free rail that already repeats this lead, else a free rail with no plan, else the first free one.
  function pickRail(s, lead) {
    var free = [], i;
    for (i = 0; i < bayCap(s); i++) if (!railBusy(s, i)) free.push(i);
    var same = free.filter(function (r) { var p = s.auto.plans[r]; return p && p.lead === lead; })[0];
    var empty = free.filter(function (r) { return !s.auto.plans[r]; })[0];
    return same !== undefined ? same : empty !== undefined ? empty : free[0];
  }

  // ---------- v0.3.12.1: destination mastery (longer runs) and orbit time (closer orbit = shorter trips) ----------
  // Run lengths 0-3. A longer run pays its length in rested short trips (`cycle`: a short trip plus the lead's rest), times `eff`, so supplies and
  // materials beat repeating short ones per minute. Research and Strangelets take only a `res` share of that, so rings keep their pace. Repeat is length 0. A shorter trip up close pays for the time it takes (and tires that much less), so current output is not counted twice.
  var LONG = { cycle: { debris: 55, ring: 60, skirt: 90 }, res: [1, 0.7, 0.7, 0.7], need: [0, 25, 100, 300], pts: [1, 2, 4, 8], eff: [1, 1.1, 1.2, 1.3], cost: [1, 2, 4, 8], risk: [0, 0.02, 0.04, 0.06], tire: [22, 30, 40, 55], tireRations: [10, 14, 18, 25],
    dur: { debris: [25, 90, 300, 1200], ring: [60, 90, 300, 1200], skirt: [90, 180, 360, 1200] },
    cut: 0.03, minTime: 0.6, skirtRisk: 0.004, radioSlow: 0.06, noise: 1.5, deepAt: 8, deepHull: 2 };
  function destLevel(s, dest) { var n = 0; while (n < 3 && (s.mast[dest] || 0) >= LONG.need[n + 1]) n++; return n; }
  function orbitTime(orbit) { return Math.max(LONG.minTime, 1 - LONG.cut * orbit); }
  function tripDur(s, dest, len) { return Math.round(LONG.dur[dest][len || 0] * orbitTime(s.orbit) * slotDur(s)); }
  function payK(s, dest, len) { return (len ? LONG.dur[dest][len] / LONG.cycle[dest] * LONG.eff[len] : 1) * orbitTime(s.orbit); }
  function resShare(len) { return LONG.res[len || 0]; }
  function tripExtra(s, dest, len) { return LONG.risk[len || 0] + (dest === 'skirt' ? LONG.skirtRisk * s.orbit : 0); }
  function tripCost(s, dest, lead, gear, len) {
    var c = addCost(launchCost(s, dest, lead), gearCost(gear, s)), m = LONG.cost[len || 0], k;
    if (m !== 1) for (k in c) c[k] = Math.ceil(c[k] * m);
    return c;
  }
  function addMastery(s, dest, len) {
    var was = destLevel(s, dest);
    s.mast[dest] = (s.mast[dest] || 0) + LONG.pts[len || 0];
    var now = destLevel(s, dest);
    if (now > was) diary(s, DESTS[dest].name + ' mastery ' + now + '. A longer run is open.', true, 'faculty');
  }

  // ---------- v0.3.12 Away Team: event cards along a hand-sent trip ----------
  // Never popups and never required: an unanswered card does nothing. A right pick adds to that trip's haul, a bad one can cost a little haul
  // or some hull (never below HULL_FLOOR). Which cards a trip gets comes from the trip's id, not the dice, so a reload can not reroll them.
  var BEAT = { at: { debris: [0.16, 0.5], ring: [0.14, 0.4, 0.66], skirt: [0.12, 0.33, 0.54, 0.74] }, long: { debris: [4, 5, 7], ring: [4, 5, 7], skirt: [5, 6, 8] }, types: { debris: ['push', 'spend', 'path'], ring: ['push', 'spend', 'radio', 'path'], skirt: ['push', 'spend', 'radio', 'path'] },
    bonus: 0.05, riskWin: 0.08, riskLoss: 0.05, odds: 0.6, hull: 4, spendMins: 0.05, spendMin: 3, lo: 0.8, hi: 1.3 };
  function mix(n) { var x = (Math.imul(n + 1, 2654435761) ^ 0x2f6e2b1) >>> 0; x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0; return (x ^ (x >>> 13)) >>> 0; }
  function beatLanes(seed) {      // three lanes of three wells (size 0-3); exactly one lane has the lightest pull
    var x = seed, lanes, sums, min;
    do {
      lanes = [0, 1, 2].map(function () { return [0, 1, 2].map(function () { x = mix(x); return x % 4; }); });
      sums = lanes.map(function (l) { return l[0] + l[1] + l[2]; }); min = Math.min(sums[0], sums[1], sums[2]);
    } while (sums.filter(function (v) { return v === min; }).length > 1);
    return { lanes: lanes, best: sums.indexOf(min) };
  }
  function beatTimes(dest, len) {
    if (!len) return BEAT.at[dest];
    var n = BEAT.long[dest][len - 1], out = [];
    for (var i = 0; i < n; i++) out.push(0.08 + 0.76 * i / (n - 1));
    return out;
  }
  function makeBeats(s, e) {
    var pool = BEAT.types[e.dest], first = mix(e.id) % pool.length;
    return beatTimes(e.dest, e.len).map(function (f, i) {
      var seed = mix(e.id * 97 + i * 13 + DEST_IDS.indexOf(e.dest)), b = { at: e.start + Math.round((e.end - e.start) * f), type: pool[(first + i) % pool.length], seed: seed };
      if (b.type === 'push') b.good = !(mix(seed) & 1);
      if (b.type === 'path') { var p = beatLanes(seed); b.lanes = p.lanes; b.best = p.best; }
      b.text = W.beatText(s, e.dest, b.type, b.good);
      return b;
    });
  }
  function findExped(s, id) { for (var i = 0; i < s.expeds.length; i++) if (s.expeds[i].id === id) return s.expeds[i]; return null; }
  function beatOpen(s, e) {      // the card waiting on this trip (its index), or -1
    var b = e && e.beats;
    for (var i = 0; b && i < b.length; i++) if (!b[i].done && s.clock >= b[i].at) return i;
    return -1;
  }
  function beatsWaiting(s) { return s.expeds.some(function (e) { return beatOpen(s, e) >= 0; }); }
  function beatQueue(s) {      // v0.3.12.3: one card at a time across all rails. { id: the trip whose open card has waited longest, more: other cards due }
    var front = null, at = 0, due = 0;
    s.expeds.forEach(function (e) {
      var i = beatOpen(s, e); if (i < 0) return;
      e.beats.forEach(function (b) { if (!b.done && s.clock >= b.at) due++; });
      if (front === null || e.beats[i].at < at || (e.beats[i].at === at && e.id < front)) { front = e.id; at = e.beats[i].at; }
    });
    return { id: front, more: Math.max(0, due - 1) };
  }
  function beatSeq(e, i) { return decodeSeq(null, e.beats[i].seed % 100000 + 1, e.dest === 'skirt' ? 2 : 0); }
  function beatCost(s) { return { supplies: minutesOf(s, 'supplies', BEAT.spendMins, BEAT.spendMin) }; }
  function beatMult(e) { var m = 1; (e.beats || []).forEach(function (b) { if (b.done && isFinite(b.d)) m += b.d; }); return clamp(m, BEAT.lo, BEAT.hi); }
  function beatRight(b) { return b.type === 'push' ? (b.good ? 'push' : 'back') : b.type === 'spend' ? 'spend' : b.type === 'path' ? b.best : null; }
  function beatHull(e) { return BEAT.hull + ((e.orb || 0) >= LONG.deepAt ? LONG.deepHull : 0); }
  function beatPick(s, expId, i, choice) {
    var e = findExped(s, expId), b = e && e.beats && e.beats[i];
    if (!b || b.done || s.clock < b.at) return no('That moment has passed.');
    var d = 0, out = '', lost = 0;
    if (b.type === 'push') {
      if (choice !== 'push' && choice !== 'back') return no('');
      if (choice === 'back') { d = b.good ? 0 : BEAT.bonus; out = b.good ? 'Turned back. It was clear, as it happens.' : 'Good call turning back.'; }
      else if (b.good) { d = BEAT.bonus; out = 'Pushed on, and it paid.'; }
      else { lost = beatHull(e); out = 'That was a bad stretch.'; }
    } else if (b.type === 'spend') {
      if (choice === 'spend') {
        var cost = beatCost(s);
        if (!canPay(s, cost)) return no('Not enough supplies.');
        pay(s, cost); d = BEAT.bonus; out = 'Done properly.';
      } else if (choice === 'risk') {
        var won = mix(b.seed + 7) % 100 < BEAT.odds * 100;
        d = won ? BEAT.riskWin : -BEAT.riskLoss; out = won ? 'The gamble paid.' : 'The gamble did not pay. Some of the haul is gone.';
      } else return no('');
    } else if (b.type === 'path') {
      if (choice !== 0 && choice !== 1 && choice !== 2) return no('');
      if (choice === b.best) { d = BEAT.bonus; out = 'Clean run between the wells.'; }
      else { lost = beatHull(e); out = 'The wells grabbed on the way through.'; }
    } else {
      if (String(choice) !== String(beatSeq(e, i))) return no('Static. Try again.');
      d = BEAT.bonus; out = 'Signal clear. The log points to more salvage.';
    }
    var was = s.hull;
    s.flags.firstBeat = true;
    if (lost) { hit(s, lost); lost = Math.round(was - s.hull); }
    b.done = true; b.d = d; b.pick = choice === 'spend' || choice === 'risk' || choice === 'push' || choice === 'back' ? choice : 1;
    b.out = out + (d ? ' Haul ' + (d > 0 ? '+' : '') + Math.round(d * 100) + '%.' : '') + (lost ? ' Hull -' + lost + '%.' : '');
    return ok(b.out);
  }

  function launch(s, dest, lead, gear, rail, byRepeat, len, rb) {      // rail is only passed by a repeat trip or the launch switch; rb = relay bonus
    gear = gear || {};
    if (byRepeat && noRepeat(s)) return no('No Kits: no Repeat this run.');
    gear = allowGear(s, gear);
    var d = DESTS[dest];
    if (!d || !s.bayBuilt) return no('No launch bay.');
    if (!destUnlocked(s, dest)) return no('Destination locked.');
    if (!CREW[lead] || !crewHome(s, lead)) return no('That crew member is not available.');
    if (leadBlock(s, lead)) return no(leadBlock(s, lead));
    if (activeCount(s) >= bayCap(s)) return no('Launch rail is busy.');
    var want = len > 0 ? Math.min(3, len | 0) : 0;      // the saved plan keeps this; a repeat trip itself is always short
    if (!byRepeat && want > destLevel(s, dest)) return no('More mastery needed for that run.');
    var run = byRepeat || riskUnknown(s, dest) ? 0 : want;
    var cost = tripCost(s, dest, lead, gear, run);
    if (rb) cost = relayCost(cost, rb);
    if (!canPay(s, cost)) return no('Not enough resources.');
    var scale = payScale(s, dest);      // locked in at launch, so the card shows what you get
    if (rail === undefined) rail = pickRail(s, lead);
    pay(s, cost);
    s.crew[lead].status = 'away';
    if (chalAt(s, 'onelead')) s.meta.lead = lead;
    s.expeds.push({ id: s.nextId++, rail: rail, dest: dest, lead: lead, start: s.clock, end: s.clock + tripDur(s, dest, run), len: run, K: payK(s, dest, run), xr: tripExtra(s, dest, run), orb: s.orbit, tether: !!gear.tether, shield: !!gear.shield, rations: !!gear.rations, probes: !!gear.probes, charts: !!gear.charts, alert: s.con.alert, raw: isRaw(gear), sl: s.sal.gear.slice(), pay: scale });
    if (!byRepeat && !riskUnknown(s, dest)) { var out = s.expeds[s.expeds.length - 1]; out.beats = makeBeats(s, out); }      // repeat trips stay base pay
    if (rb) {      // a relay trip borrows the rail's plan, so the saved plan stays as it is
      var ex = s.expeds[s.expeds.length - 1]; ex.xr += rb.risk; ex.rb = { h: rb.h, tire: rb.tire, rest: rb.rest };
      return ok(CREW[lead].name + ' launched to ' + d.name + '.');
    }
    var plan = { dest: dest, lead: lead, gear: {}, len: want };      // what Repeat last trip will relaunch on this rail
    GEAR_IDS.forEach(function (id) { if (gear[id]) plan.gear[id] = true; });
    if (isRaw(gear)) { plan.gear.raw = true; s.flags.firstRaw = true; }
    var plans = s.auto.plans;
    while (plans.length <= rail) plans.push(null);
    plans.forEach(function (p, i) { if (p && p.lead === lead) plans[i] = null; });      // one lead repeats on one rail only
    plans[rail] = plan;
    if (!byRepeat) slog(s, 'out', CREW[lead].name + ' out to ' + destName(dest) + (isRaw(gear) ? '. No kits.' : '.'), lead);      // repeat trips stay out of the log
    if (!byRepeat) { var said = W.rawLine(s, isRaw(gear)); if (said) diary(s, said); }      // only what he sends by hand counts
    if (!s.flags.firstLaunch) { s.flags.firstLaunch = true; diary(s, 'first launch. ' + CREW[lead].name + ' went out. i watched. i always watch.'); }
    return ok(CREW[lead].name + ' launched to ' + d.name + '.');
  }

  // ---------- v0.3.9.3e: the launch switch sends every free rail at once, each with its own saved trip, lead and kits ----------
  // A hand launch, so Repeat's reserve, hull and tired limits do not apply. railRows says what each free rail would do without doing it.
  function railRows(s) {
    var rows = [], left = {}, k, i;
    if (!s.bayBuilt) return rows;
    for (k in s.res) left[k] = s.res[k];
    for (i = 0; i < bayCap(s); i++) {
      if (railBusy(s, i)) continue;
      var p = s.auto.plans[i] || null, why = '', cost = null;
      if (rows.filter(function (r) { return r.ok; }).length >= bayCap(s) - activeCount(s)) break;
      if (!p) why = 'no saved trip yet';
      else if (!crewHome(s, p.lead)) why = CREW[p.lead].name + (s.crew[p.lead].status === 'stranded' ? ' is stranded' : ' is not home');
      else if (leadBlock(s, p.lead)) why = 'One Lead: not this run\u2019s lead';
      else if (!destUnlocked(s, p.dest)) why = DESTS[p.dest].name + ' is locked';
      else if ((p.len || 0) > destLevel(s, p.dest)) why = 'needs more mastery';
      else {
        var pg = allowGear(s, p.gear);
        cost = tripCost(s, p.dest, p.lead, pg, p.len);
        var short = Object.keys(cost).filter(function (c) { return cost[c] > 0 && !(left[c] >= cost[c]); });
        if (short.length) why = 'not enough ' + short.map(function (c) { return c === 'exotic' ? 'Strangelets' : c === 'lens' ? 'Lens glass' : c === 'scrap' ? 'Scrap' : c; }).join(' or ');
        else for (k in cost) left[k] -= cost[k];
      }
      rows.push({ rail: i, plan: p, ok: !why, why: why });
    }
    return rows;
  }
  function launchAll(s) {
    if (!s.bayBuilt) return no('No launch bay.');
    if (!hasPlan(s)) return no('Launch a trip from Trips once first.');
    if (noRepeat(s)) return no('No Kits: no Repeat this run.');
    if (noRepeat(s)) return no('No Kits: no Repeat this run.');
    var rows = railRows(s), sent = [], skipped = [];
    if (!rows.length) return no('Every launch rail is busy.');
    rows.forEach(function (w) {
      var why = w.why;
      if (w.ok) {
        var r = launch(s, w.plan.dest, w.plan.lead, w.plan.gear, w.rail, false, w.plan.len);
        if (r.ok) { sent.push(CREW[w.plan.lead].name); return; }
        why = r.msg;
      }
      skipped.push('Rail ' + (w.rail + 1) + ': ' + why);
    });
    var msg = (sent.length ? 'Launched ' + sent.join(', ') + '.' : 'Nothing launched.') + (skipped.length ? ' Skipped. ' + skipped.join('. ') + '.' : '');
    return { ok: sent.length > 0, msg: msg, sent: sent, skipped: skipped };
  }

  // ---------- v0.3.8.4: Repeat last trip ----------
  // Off by default. Each launch rail relaunches its own last plan while the game is open, rail 1 first. A rail waits while its lead rests. The whole
  // toggle SWITCHES OFF on a low hull or a cost that would dip under the reserve; it only WAITS while the lead is out, the rail is busy or anyone
  // is stranded. Trips pay the same base result.
  var AUTO = { hull: 60, tired: 70, supplies: { mins: 2, min: 60 }, energy: { mins: 2, min: 200 }, exotic: 5, mult: { low: 0.5, safe: 1, high: 3 } };
  function autoReserve(s) {
    var m = AUTO.mult[s.auto.reserve] || 1;
    return { supplies: Math.ceil(minutesOf(s, 'supplies', AUTO.supplies.mins, AUTO.supplies.min) * m),
             energy: Math.ceil(minutesOf(s, 'energy', AUTO.energy.mins, AUTO.energy.min) * m),
             exotic: Math.ceil(AUTO.exotic * m) };
  }
  function autoCheck(s, rail) {      // {wait: code} = try again later, {stop: code} = switch off, {} = launch now
    var p = s.auto.plans[rail || 0];
    if (!p) return { wait: 'noplan' };
    if (s.strand.length) return { wait: 'stranded' };
    if (!crewHome(s, p.lead)) return { wait: 'out' };
    if (activeCount(s) >= bayCap(s) || railBusy(s, rail || 0)) return { wait: 'rail' };
    if (!s.bayBuilt || !destUnlocked(s, p.dest)) return { wait: 'locked' };
    if (riskUnknown(s, p.dest)) return { wait: 'first' };        // the first Skirt trip is always sent by hand
    if (s.breach || s.hull < AUTO.hull) return { stop: 'hull' };
    var cost = addCost(launchCost(s, p.dest, p.lead), gearCost(allowGear(s, p.gear), s)), keep = autoReserve(s);
    for (var k in cost) if (cost[k] > 0 && s.res[k] - cost[k] < (keep[k] || 0)) return { stop: 'res:' + k };
    if (s.crew[p.lead].fatigue > AUTO.tired) return { wait: 'tired' };    // rests, then carries on by itself
    return {};
  }
  function autoTick(s, live) {
    var a = s.auto;
    if (!live) return;                                           // never launches while the game is closed
    if (a.relay.on) return relayTick(s);
    if (!a.on) return;
    if (noRepeat(s)) { a.on = false; a.why = 'No Kits: no Repeat this run.'; return; }
    for (var i = 0; i < bayCap(s); i++) {                        // in rail order, so rail 1 gets first call on resources
      var p = a.plans[i];
      if (!p) continue;
      var c = autoCheck(s, i);
      if (c.stop) { a.on = false; a.why = c.stop; return; }
      if (c.wait) continue;
      if (launch(s, p.dest, p.lead, p.gear, i, true, p.len).ok) s.expeds[s.expeds.length - 1].auto = true;
    }
  }
  function hasPlan(s) { return s.auto.plans.some(Boolean); }
  function setAuto(s, on) {
    if (on && !hasPlan(s)) return no('Launch a trip once first.');
    if (on && noRepeat(s)) return no('No Kits: no Repeat this run.');
    s.auto.on = !!on; s.auto.why = '';
    if (on) relayOff(s);
    for (var i = 0; on && i < bayCap(s); i++) {      // refuse at once only if the first rail ready to act would have to stop
      if (!s.auto.plans[i]) continue;
      var c = autoCheck(s, i);
      if (c.wait) continue;
      if (c.stop) { s.auto.on = false; s.auto.why = c.stop; }
      break;
    }
    return ok();
  }
  // ---------- v0.5.0: the crew relay ----------
  // Off by default, and never on together with Repeat. Each free rail keeps its saved destination and kits and takes the next lead in the set order.
  // A lead who is out, diving, stranded, rescuing, locked out or too tired is skipped. The order gives small bonuses, on relay trips only.
  var RELAY = { haul: 0.03, haulCap: 0.05, tire: 0.8, risk: 0.03, energy: 0.85, rest: 10 };
  function relayOff(s) { s.auto.relay.on = false; s.auto.relay.prev = null; s.auto.relay.why = ''; }
  function bonded(s, a, b) { return s.crew[a].bond === b || s.crew[b].bond === a; }
  function relayBonus(s, lead) {      // what this lead would get if the relay sent them next
    var r = s.auto.relay, prev = r.prev !== lead ? r.prev : null, b = { h: 0, tire: 1, risk: 0, energy: 1, rest: 0, why: [] };
    if (prev === 'vik') { b.tire = RELAY.tire; b.why.push('tires 20% less'); }
    if (prev === 'rook') { b.risk = -RELAY.risk; b.why.push('-3% risk'); }
    if (prev === 'flux') { b.energy = RELAY.energy; b.why.push('15% less energy'); }
    if (prev === 'pip') { b.h += RELAY.haul; b.why.push('Pip handoff'); }
    if (prev && bonded(s, prev, lead)) { b.h += RELAY.haul; b.why.push('bonded'); }
    if (lead === r.order[0]) { b.h += RELAY.haul; b.why.push('first slot'); }
    if (lead === r.order[r.order.length - 1]) { b.rest = RELAY.rest; b.why.push('extra rest'); }
    b.h = Math.min(RELAY.haulCap, b.h);
    if (b.h) b.why.unshift('+' + Math.round(b.h * 100) + '% supplies and materials');
    return b;
  }
  function relayCost(cost, b) { if (cost.energy && b.energy !== 1) cost.energy = Math.ceil(cost.energy * b.energy); return cost; }
  function relaySkip(s, id) {      // '' = can go now
    var c = s.crew[id];
    if (c.status !== 'ready') return c.status === 'stranded' ? 'stranded' : s.dive.cur && s.dive.cur.lead === id ? 'diving' : 'out';
    if (leadBlock(s, id)) return 'locked';
    return c.fatigue > AUTO.tired ? 'resting' : '';
  }
  function relayNext(s) {
    var r = s.auto.relay, n = r.order.length;
    for (var k = 0; k < n; k++) { var at = (r.i + k) % n; if (!relaySkip(s, r.order[at])) return { lead: r.order[at], at: at }; }
    return null;
  }
  function relayCheck(s, rail) {      // like autoCheck; a go also says who and with what bonus
    var p = s.auto.plans[rail || 0];
    if (!p) return { wait: 'noplan' };
    if (activeCount(s) >= bayCap(s) || railBusy(s, rail || 0)) return { wait: 'rail' };
    if (!s.bayBuilt || !destUnlocked(s, p.dest)) return { wait: 'locked' };
    if (riskUnknown(s, p.dest)) return { wait: 'first' };
    if (s.breach || s.hull < AUTO.hull) return { stop: 'hull' };
    var next = relayNext(s);
    if (!next) return { wait: 'nobody' };
    var b = relayBonus(s, next.lead), cost = relayCost(addCost(launchCost(s, p.dest, next.lead), gearCost(allowGear(s, p.gear), s)), b), keep = autoReserve(s);
    for (var k in cost) if (cost[k] > 0 && s.res[k] - cost[k] < (keep[k] || 0)) return { stop: 'res:' + k };
    return { lead: next.lead, at: next.at, bonus: b, plan: p };
  }
  function relayTick(s) {
    var r = s.auto.relay;
    if (noRepeat(s)) { r.on = false; r.why = 'No Kits: no Repeat this run.'; return; }
    for (var i = 0; i < bayCap(s); i++) {
      var c = relayCheck(s, i);
      if (c.stop) { r.on = false; r.prev = null; r.why = c.stop; return; }
      if (c.wait) continue;
      if (!launch(s, c.plan.dest, c.lead, c.plan.gear, i, true, c.plan.len, c.bonus).ok) continue;
      var e = s.expeds[s.expeds.length - 1]; e.auto = true; e.relay = true;
      r.prev = c.lead; r.i = (c.at + 1) % r.order.length;
    }
  }
  function setRelay(s, on) {
    var r = s.auto.relay;
    if (!on) { relayOff(s); return ok(); }
    if (!hasPlan(s)) return no('Launch a trip once first.');
    if (noRepeat(s)) return no('No Kits: no Repeat this run.');
    s.auto.on = false; s.auto.why = ''; r.on = true; r.why = ''; r.i = 0; r.prev = null;
    for (var i = 0; i < bayCap(s); i++) {
      var c = relayCheck(s, i);
      if (c.wait) continue;
      if (c.stop) { r.on = false; r.why = c.stop; }
      break;
    }
    return ok();
  }
  function moveRelay(s, id, by) {
    var r = s.auto.relay, a = r.order.indexOf(id), b = a + by;
    if (a < 0 || b < 0 || b >= r.order.length) return no('');
    r.order[a] = r.order[b]; r.order[b] = id; r.i = 0; r.prev = null;
    return ok();
  }

  // Trips nobody sent by hand are logged as one running line per lead and place, so the log shows what ran without flooding.
  function autoLog(s, e, got, failed) {
    var key = (e.relay ? 'r' : 'p') + '|' + e.lead + '|' + e.dest, at = -1, i;
    for (i = s.log.length - 1; i >= 0 && s.log[i].roll; i--) if (s.log[i].roll.k === key) { at = i; break; }
    var d = at >= 0 ? s.log.splice(at, 1)[0] : { roll: { k: key, n: 0, bad: 0, got: {} } }, r = d.roll;
    r.n++; if (failed) r.bad++;
    for (var k in got) if (got[k] > 0) r.got[k] = (r.got[k] || 0) + got[k];
    var haul = Object.keys(r.got).map(function (k) { return '+' + Math.round(r.got[k]) + ' ' + k; }).join(', ');
    d.text = (e.relay ? 'Relay: ' : 'Repeat: ') + CREW[e.lead].name + ', ' + destName(e.dest) + ' \u00d7' + r.n + (haul ? ', ' + haul : ', nothing') + (r.bad ? ', ' + r.bad + ' went wrong' : '') + '.';
    d.t = s.clock; d.q = ++s.logSeq;
    s.log.push(d);
    if (s.log.length > 250) s.log.splice(0, s.log.length - 250);
  }
  function setReserve(s, id) { if (AUTO.mult[id]) s.auto.reserve = id; return ok(); }

  function resolveExpedition(s, e, rng) {
    var d = DESTS[e.dest], c = s.crew[e.lead], name = CREW[e.lead].name;
    var len = e.len || 0, K = e.K > 0 ? e.K : 1;
    var rb = e.rb || { h: 0, tire: 1, rest: 0 };
    c.trips++; c.fatigue = clamp(c.fatigue + (e.rations ? LONG.tireRations : LONG.tire)[len] * orbitTime(e.orb || 0) * sigTire(s) * rb.tire, 0, 100);
    if (rb.rest) c.fatigue = Math.max(0, c.fatigue - rb.rest);
    var gear = { tether: e.tether, shield: e.shield, rations: e.rations, probes: e.probes, charts: e.charts, alert: !!e.alert, raw: !!e.raw, sl: e.sl || [] };
    var forced = riskUnknown(s, e.dest);
    var risk = tripRisk(s, e.dest, e.lead, gear, len, e.xr || 0);
    var fail = forced || rng() < risk;
    var loot = CREW[e.lead].loot * (e.alert ? 1 - CON.alertLoot : 1) * sigHaul(s, 'loot');
    var box = gear.sl.indexOf('black') >= 0, bottle = gear.sl.indexOf('bottle') >= 0;
    var mult = fail ? (box ? 0.7 : 0.35) : (box ? 0.9 : 1);
    var k = e.pay || payScale(s, e.dest);
    var sup = Math.round(rint(rng, d.lootSupplies[0], d.lootSupplies[1]) * k.supplies * loot * mult * K * (bottle ? 0.75 : 1));
    var exo = 0;
    if (d.lootExotic[1] > 0) {
      var chance = d.lootExotic[2];
      if (chance >= 1 || rng() < chance) exo = Math.round(rint(rng, d.lootExotic[0], d.lootExotic[1]) * loot * mult);
      if (!fail && exo === 0 && chance >= 1) exo = d.lootExotic[0];
    }
    if (e.dest === 'skirt' && has(s, 'skirtmap') && exo) exo = Math.round(exo * 1.5);
    if (exo && perk(s, 'lootExotic')) exo = Math.max(exo, Math.round(exo * (1 + perk(s, 'lootExotic'))));
    if (K !== 1 && d.lootExotic[1] > 0) {      // a long (or shortened) run pays Strangelets for its length, not one roll
      if (d.lootExotic[2] >= 1) exo = exo ? Math.max(1, Math.round(exo * K * resShare(len))) : 0;
      else exo = Math.floor(K * resShare(len) * d.lootExotic[2] * d.lootExotic[1] * loot * mult + (mix(e.id) % 100) / 100);
    }
    if (exo) exo = Math.round(exo * sigHaul(s, 'exotic') * (bottle ? 1.4 : 1));
    var mm = matMult(s, gear);
    if (exo && mm > 1) exo = Math.round(exo * mm);
    var scr = d.lootScrap ? Math.round(rint(rng, d.lootScrap[0], d.lootScrap[1]) * loot * mult * mm * K) : 0;
    var lns = d.lootLens ? Math.round(rint(rng, d.lootLens[0], d.lootLens[1]) * loot * mult * mm * K) : 0;
    var res = d.lootResearch[1] > 0 ? Math.round(rint(rng, d.lootResearch[0], d.lootResearch[1]) * k.research * mult * K * resShare(len) * (e.dest === 'skirt' ? 1 + xpBonus(s, 'pulse') : 1) * sigHaul(s, 'loot')) : 0;
    var bm = beatMult(e);
    if (bm !== 1) { sup = Math.round(sup * bm); exo = exo ? Math.max(1, Math.round(exo * bm)) : 0; scr = Math.round(scr * bm); lns = Math.round(lns * bm); res = Math.round(res * bm); }
    if (rb.h) { sup = Math.round(sup * (1 + rb.h)); scr = Math.round(scr * (1 + rb.h)); lns = Math.round(lns * (1 + rb.h)); }
    gain(s, 'supplies', sup); if (exo) gain(s, 'exotic', exo); if (res) gain(s, 'research', res);
    if (scr) gain(s, 'scrap', scr); if (lns) gain(s, 'lens', lns);
    var spare = spareOf(e.dest), want = e.auto ? SAL.repeat : SAL.take[len];
    if (fail) want = Math.floor(want * (box ? 0.7 : 0.35));
    var got = Math.min(want, Math.floor(s.sal.stock[e.dest] + 1e-9));
    s.sal.stock[e.dest] = Math.max(0, s.sal.stock[e.dest] - got); s.sal.parts[spare] += got;
    var parts = [];
    if (got) parts.push('+' + got + ' ' + SPARE[spare].name);
    if (sup) parts.push('+' + sup + ' supplies');
    if (exo) parts.push('+' + exo + ' ' + resName('exotic', exo));
    if (scr) parts.push('+' + scr + ' scrap');
    if (lns) parts.push('+' + lns + ' lens glass');
    if (res) parts.push('+' + res + ' research');
    var summary = (parts.join(', ') || 'nothing') + (bm !== 1 ? ' (on the way: ' + (bm > 1 ? '+' : '') + Math.round((bm - 1) * 100) + '%)' : '');

    if (e.auto) {
      var hauled = { supplies: sup, Strangelets: exo, scrap: scr, 'lens glass': lns, research: res }; hauled[SPARE[spare].name] = got;
      autoLog(s, e, hauled, fail);
    }

    if (!fail) {
      s.trips[e.dest]++;
      addMastery(s, e.dest, len);
      c.status = 'ready';
      if (e.auto) { if (!e.relay) s.auto.last = name + ': ' + summary + '.'; }      // repeat trips come home quietly: no pop-up, no diary line
      else event(s, 'ret_' + e.id, name + ' is back', d.name + ' done. ' + summary + '.');
      if (!e.auto) slog(s, 'back', name + ' back from ' + destName(e.dest) + '. ' + summary + '.', e.lead);
      if (!e.auto) diary(s, name + ' came back from ' + (/^The /.test(d.name) ? '' : 'the ') + d.name.toLowerCase() + '. ' + (e.dest === 'debris' ? 'you are all very gentle with the small things.' : 'closer than before. i noticed.'));
      if (e.dest === 'debris' && s.trips.debris === 1) {
        slog(s, 'out', 'Photon Ring passage can be built.');
        if (!e.auto) event(s, 'photon_ring', 'The Faculty: new target', 'Debris recovered, and Plating with it. Build the Photon Ring passage on the Gear tab to open the Survey: more Strangelets, and real data.');
      }
      if (e.dest === 'ring' && s.trips.ring === 1) {
        s.flags.skirtSignal = true;
        slog(s, 'out', 'Signal at the horizon logged.');
        if (!e.auto) event(s, 'skirt_signal', 'The Faculty: a signal at the Skirt', 'The ring data has a repeating pulse coming from the very edge of the horizon. Horizon cannot model what is out there. A Skirt passage, built from Optics, will get us there. Rook says: "Noting for the record that I said be careful."');
        diary(s, 'someone is knocking on me from the inside. i did not know that was possible.');
      }
    } else {
      var firstTime = !s.flags.firstStrand;
      s.trips[e.dest]++;
      strandCrew(s, e.lead, e.dest, rng);
      s.strand[s.strand.length - 1].deep = e.orb || 0;
      s.strand[s.strand.length - 1].nextRadio = s.clock + 8 * (1 + LONG.radioSlow * (e.orb || 0));
      if (e.raw) s.strand[s.strand.length - 1].raw = true;
      if (e.rations || e.probes || e.charts) s.strand[s.strand.length - 1].kits = true;
      slog(s, 'strand', name + ' stranded at ' + destName(e.dest) + '. Recovered: ' + summary + '.', e.lead);
      if (firstTime) {
        s.flags.firstStrand = true;
        event(s, 'first_strand', name + ' is stranded', 'The Skirt grabbed them. Their signal is red and slow: minutes for them, hours for us. You can send a rescue from the Trips tab. Decode the radio logs to lower the rescue risk. If nobody can reach them, they will drift free on their own, much later.');
        diary(s, 'i held ' + name + ' for a moment. i did not mean anything by it. you are making that face. i can feel it.');
      } else {
        if (e.auto) s.strand[s.strand.length - 1].quiet = true;      // v0.5.0: an unwatched trip never pops up
        else event(s, 'strand_' + e.id, name + ' is stranded', d.name + ' went wrong. ' + summary + ' recovered. Send a rescue.');
        diary(s, e.raw ? W.caughtLine(s, name) : name + ' got caught again. you keep sending them to me. i keep catching them. we are in a pattern.');
      }
    }
  }

  // v0.3.1+: what a trip pays, as ranges, mirroring resolveExpedition (so the plan card can show how rewards scale).
  // mods lists the multipliers that apply right now, for display.
  function tripLoot(s, dest, lead, gear, len) {
    var d = DESTS[dest], own = lead && CREW[lead] ? CREW[lead].loot : 1, loot = own * (alertFor(s, gear) ? 1 - CON.alertLoot : 1) * sigHaul(s, 'loot'), mods = [], pe = perk(s, 'lootExotic');
    var skirtMap = dest === 'skirt' && has(s, 'skirtmap'), mm = matMult(s, gear), k = payScale(s, dest), K = payK(s, dest, len);
    var pm = dest === 'skirt' ? 1 + xpBonus(s, 'pulse') : 1, rs = pm * sigHaul(s, 'loot');
    var pays = slotOn(s, gear, 'black') ? 0.9 : 1, bottle = slotOn(s, gear, 'bottle');
    function matOf(r) { return r ? [Math.round(r[0] * loot * mm * K * pays), Math.round(r[1] * loot * mm * K * pays)] : null; }
    function exoOf(x) {
      var v = Math.round(x * loot * pays);
      if (v && skirtMap) v = Math.round(v * 1.5);
      if (v && pe) v = Math.max(v, Math.round(v * (1 + pe)));
      if (v) v = Math.round(v * sigHaul(s, 'exotic') * (bottle ? 1.4 : 1));
      if (v && mm > 1) v = Math.round(v * mm);
      return v;
    }
    var out = {
      sup: [Math.round(d.lootSupplies[0] * k.supplies * loot * K * pays * (bottle ? 0.75 : 1)), Math.round(d.lootSupplies[1] * k.supplies * loot * K * pays * (bottle ? 0.75 : 1))],
      exo: null, res: d.lootResearch[1] > 0 ? [Math.round(d.lootResearch[0] * k.research * rs * K * resShare(len) * pays), Math.round(d.lootResearch[1] * k.research * rs * K * resShare(len) * pays)] : null, fail: slotOn(s, gear, 'black') ? 0.7 : 0.35,
      spare: spareOf(dest), take: salWant(s, dest, len, false, false), mods: mods, scrap: matOf(d.lootScrap), lens: matOf(d.lootLens)
    };
    if (d.lootExotic[1] > 0) {
      var ch = d.lootExotic[2], lo = exoOf(d.lootExotic[0]), hi = exoOf(d.lootExotic[1]);
      if (ch >= 1) lo = Math.max(lo, d.lootExotic[0]);
      out.exo = { min: ch >= 1 ? lo : 0, max: hi, chance: Math.min(1, ch) };
      if (K !== 1) {
        if (ch >= 1) out.exo = { min: Math.max(1, Math.round(lo * K * resShare(len))), max: Math.max(1, Math.round(hi * K * resShare(len))), chance: 1 };
        else { var av = K * resShare(len) * ch * d.lootExotic[1] * loot * sigHaul(s, 'exotic') * pays * (bottle ? 1.4 : 1); out.exo = { min: Math.floor(av), max: Math.ceil(av), chance: Math.floor(av) ? 1 : av }; }
      }
    }
    if (lead && own !== 1) mods.push(CREW[lead].name + ' \u00d7' + own + ' loot');
    if (twist(s) && (sigMul(s, 'loot') > 1 || sigMul(s, 'exotic') > 1)) mods.push(twist(s).name);
    if (chalAt(s, 'onelead')) mods.push('One Lead');
    if (alertFor(s, gear)) mods.push('Red alert -' + Math.round(CON.alertLoot * 100) + '% loot');
    if (skirtMap) mods.push('Skirt Charts \u00d71.5 Strangelets');
    if (pm > 1) mods.push('Skirt research +' + pctText(pm - 1));
    if (pe) mods.push('Strangelet loot +' + Math.round(pe * 100) + '%');
    if (len) mods.push('Long run: supplies and materials +' + Math.round((LONG.eff[len] - 1) * 100) + '% per minute, research and Strangelets count ' + Math.round(LONG.res[len] * 100) + '%');
    if (s.orbit) mods.push('Close orbit: ' + Math.round((1 - orbitTime(s.orbit)) * 100) + '% shorter, pay to match');
    if (mm > 1) mods.push('Materials +' + Math.round((mm - 1) * 100) + '%');
    return out;
  }

  function strandCrew(s, id, dest, rng) {
    s.crew[id].status = 'stranded';
    s.strand.push({ id: s.nextId++, crew: id, since: s.clock, dest: dest, logs: [], nextRadio: s.clock + 8, rescue: null, radioN: 0 });
  }

  function garble(text, seed, noise) {      // noise: extra static from a close orbit
    var n = noise || 0;
    var out = '', x = seed >>> 0 || 7;
    for (var i = 0; i < text.length; i++) {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      var ch = text[i], r = (x >>> 8) % 100;
      if (ch === ' ') out += ' ';
      else if (r < 22 + n) out += '▒';
      else if (r < 34 + n) out += '.';
      else if (r < 40 + n) out += ch + ch;
      else out += ch;
    }
    return out;
  }

  function startRescue(s, strandId, rescuer, method) {
    var st = findStrand(s, strandId), m = RESCUE[method];
    if (!st) return no('Nobody to rescue.');
    if (st.rescue) return no('A rescue is already underway.');
    if (!m) return no('Unknown method.');
    if (!CREW[rescuer] || !crewHome(s, rescuer)) return no('That crew member is not available.');
    var cost = rescueCost(s, method);
    if (!canPay(s, cost)) return no('Not enough resources.');
    pay(s, cost);
    s.crew[rescuer].status = 'away';
    st.rescue = { rescuer: rescuer, method: method, start: s.clock, end: s.clock + m.dur, risk: rescueRisk(s, strandId, rescuer, method) };
    slog(s, 'rescue', CREW[rescuer].name + ' out after ' + CREW[st.crew].name + '.', rescuer);
    return ok(CREW[rescuer].name + ' is going after ' + CREW[st.crew].name + '.');
  }

  function resolveRescue(s, st, rng) {
    var r = st.rescue, name = CREW[st.crew].name, rname = CREW[r.rescuer].name;
    s.crew[r.rescuer].fatigue = clamp(s.crew[r.rescuer].fatigue + 25, 0, 100);
    st.rescue = null;
    if (rng() >= r.risk) {
      removeStrand(s, st);
      var relic = RELICS[s.rescues % RELICS.length];
      s.rescues++;
      if (s.relics.indexOf(relic.id) < 0) s.relics.push(relic.id);
      s.crew[st.crew].status = 'ready'; s.crew[r.rescuer].status = 'ready';
      s.crew[st.crew].bond = r.rescuer;
      s.crew[st.crew].fatigue = Math.min(s.crew[st.crew].fatigue, 40);
      var theirs = Math.max(1, Math.round((s.clock - st.since) / DILATION_RATIO / 60));
      var ours = Math.max(1, Math.round((s.clock - st.since) / 60));
      var haul = grant(s, rescueHaul(s, r.method));
      event(s, 'rescued_' + st.id, name + ' is home', rname + ' brought ' + name + ' back. For them: ~' + theirs + ' min. For us: ~' + ours + ' min.\n\n' + RETURN_LINES[st.crew] + '\n\nSalvaged on the way home: ' + haul + '.\n\nThey carried back a relic: ' + relic.name + ' (' + relic.fx + ')\nBond: ' + name + ' and ' + rname + ' now trust each other (-5% risk for ' + name + ').');
      slog(s, 'back', rname + ' brought ' + name + ' home. Relic logged: ' + relic.name + '.', st.crew);
      diary(s, 'you got ' + name + ' back. ' + rname + ' went in after them. i have decided that is a thing i will remember.');
      if (!s.flags.firstRescue) { s.flags.firstRescue = true; diary(s, 'first rescue. i have kept almost nothing before. i kept this.'); }
      return true;
    }
    // failure
    if (r.method === 'dive') {
      s.crew[r.rescuer].status = 'stranded';
      s.strand.push({ id: s.nextId++, crew: r.rescuer, since: s.clock, dest: 'skirt', logs: [], nextRadio: s.clock + 8, rescue: null, radioN: 0 });
      event(s, 'dive_fail_' + st.id, rname + ' is stranded too', 'The dive failed. ' + rname + ' is now out there with ' + name + '. Someone else will have to go.');
      slog(s, 'strand', 'Dive for ' + name + ' failed. ' + rname + ' stranded too.', r.rescuer);
      diary(s, 'two of them now. i am not trying to collect them. it only looks that way.');
    } else {
      s.crew[r.rescuer].status = 'ready';
      s.crew[r.rescuer].fatigue = clamp(s.crew[r.rescuer].fatigue + 15, 0, 100);
      event(s, 'resc_fail_' + st.id, 'Rescue failed', rname + ' made it back, shaken. ' + name + ' is still out there. Try again (decoded logs lower the risk).');
      slog(s, 'strand', 'Rescue of ' + name + ' failed. ' + rname + ' returned.', st.crew);
      diary(s, 'the line went slack. i did not do it. i would like that noted.');
    }
    return false;
  }
  function removeStrand(s, st) { s.strand.splice(s.strand.indexOf(st), 1); }

  function decode(s, strandId, idx) {
    var st = findStrand(s, strandId);
    if (!st || !st.logs[idx]) return no('No such log.');
    if (st.logs[idx].decoded) return no('Already decoded.');
    var cost = { research: decodeCost(s) };
    if (!canPay(s, cost)) return no('Not enough research.');
    pay(s, cost); st.logs[idx].decoded = true;
    return ok('Decoded.' + rawLogPay(s, st) + hearThread(s, st.logs[idx]));
  }

  var CAT_LINES = [
    'Nami sat on the research console. Research unchanged.',
    'Jinx knocked a cup off the console. There was no gravity. It stayed. She looks smug.',
    'Nami and Jinx are asleep on the warmest panel. This does nothing for the station.',
    'Jinx stared at the black hole for a long time. The black hole blinked first.',
    'Both cats on the console. No effect. Wonderful.'
  ];
  function petCats(s, rng) {
    s.cats.pets++;
    var line = CAT_LINES[(s.cats.pets - 1) % CAT_LINES.length];
    if (s.cats.pets === 1) diary(s, 'two small creatures live on the station. they are not useful. i am fond of them. i am not telling them.');
    return ok(line);
  }

  // ---------- event + experiment logic ----------
  function crewReady(id) { return function (s) { return crewHome(s, id) ? null : CREW[id].name + ' is not at home.'; }; }
  function lastPick(s, evId) { for (var i = s.ev.picks.length - 1; i >= 0; i--) if (s.ev.picks[i].e === evId) return s.ev.picks[i].c; return null; }
  function tire(s, id, n) { if (s.crew[id] && s.crew[id].status === 'ready') s.crew[id].fatigue = clamp(s.crew[id].fatigue + n, 0, 100); }
  function sc(s, key, secs, min) { return Math.max(min, Math.round(rates(s)[key] * secs)); }
  function grant(s, g) {
    var parts = [];
    ['energy', 'research', 'supplies', 'exotic'].forEach(function (k) { if (g[k] > 0) { gain(s, k, g[k]); parts.push('+' + g[k] + ' ' + resName(k, g[k])); } });
    return parts.join(', ');
  }
  function hit(s, n) {      // event damage: never below HULL_FLOOR, so an event can not cause a breach by itself
    var before = s.hull;
    if (s.hull > HULL_FLOOR) s.hull = Math.max(HULL_FLOOR, s.hull - n);
    return Math.round(before - s.hull);
  }
  function nextNeed(rng) { return rint(rng, EVENT_GAP[0], EVENT_GAP[1]); }
  function tally(s, tag) {
    s.ev.tally[tag] = (s.ev.tally[tag] || 0) + 1;
    var line = TALLY_LINES[tag] && TALLY_LINES[tag][s.ev.tally[tag]];
    if (line) diary(s, line);
  }
  function eventCalm(s) { return !s.strand.length && !s.breach && s.hull >= 40 && !s.queue.length; }
  function eventEligible(s) {
    var out = EVENT_IDS.filter(function (id) { return EVENTS[id].req(s) && id !== s.ev.last; });
    if (!out.length) out = EVENT_IDS.filter(function (id) { return EVENTS[id].req(s); });
    return out;
  }
  function fireEvent(s, id) {
    if (!EVENTS[id] || s.ev.pending) return false;
    s.ev.pending = { id: id, at: s.clock, exp: s.clock + EVENT_EXPIRE };
    s.ev.last = id; s.ev.count++; s.ev.live = 0;
    return true;
  }
  function eventTick(s, h, rng, live) {
    var ev = s.ev;
    if (ev.pending) {                       // an unanswered event drifts away on the station clock (so also while you are away), no penalty
      if (s.clock >= ev.pending.exp) {
        var d = EVENTS[ev.pending.id];
        if (d) diary(s, d.expire);
        ev.pending = null; ev.missed++; ev.live = 0; ev.need = nextNeed(rng);
      }
      return;
    }
    if (!live) return;                      // never build up or fire events while the app is closed
    ev.live += h;
    if (ev.live < ev.need || s.clock < EVENT_MIN_CLOCK || !eventCalm(s)) return;
    var ids = eventEligible(s);
    if (!ids.length) { ev.need = ev.live + 120; return; }
    fireEvent(s, ids[Math.floor(rng() * ids.length) % ids.length]);
  }
  // v0.3.8.1b: paid choices cost N minutes of current output, never under the old price. Strangelet trades have no `mins` and stay flat.
  function evCost(s, c) {
    if (!c.mins) return c.cost;
    var out = {}; for (var res in c.cost) out[res] = minutesOf(s, res, c.mins, c.cost[res]);
    return out;
  }
  function eventChoices(s) {
    var p = s.ev.pending, d = p && EVENTS[p.id];
    if (!d) return [];
    return d.choices.map(function (c) {
      var why = c.needs ? c.needs(s) : null, cost = evCost(s, c), afford = canPay(s, cost);
      return { id: c.id, label: c.label, desc: c.desc, cost: cost, scaled: !!c.mins, tag: c.tag, free: !Object.keys(c.cost).length && !c.needs,
               can: !why && afford, why: why || (afford ? '' : 'Not enough resources.') };
    });
  }
  function chooseEvent(s, choiceId, rng) {
    rng = rng || defaultRng;
    var p = s.ev.pending, d = p && EVENTS[p.id];
    if (!d) return no('Nothing to decide.');
    var c = null; d.choices.forEach(function (x) { if (x.id === choiceId) c = x; });
    if (!c) return no('Unknown choice.');
    var why = c.needs ? c.needs(s) : null;
    if (why) return no(why);
    var cost = evCost(s, c);
    if (!canPay(s, cost)) return no('Not enough resources.');
    var out = (pay(s, cost), c.run(s, rng));
    s.ev.pending = null; s.ev.live = 0; s.ev.need = nextNeed(rng);
    s.ev.picks.push({ e: p.id, c: c.id }); if (s.ev.picks.length > 40) s.ev.picks.splice(0, s.ev.picks.length - 40);
    event(s, 'ev_' + p.id + '_' + (s.nextId++), out.title, out.text);
    diary(s, out.diary);
    tally(s, c.tag);
    sanitize(s);
    return ok(out.title);
  }

  // Faculty experiments
  function xpRunning(s, id) { for (var i = 0; i < s.xp.active.length; i++) if (s.xp.active[i].id === id) return s.xp.active[i]; return null; }
  function xpReqMet(s, id) {
    switch (XP[id].req) {
      case 'lab3': return s.bld.lab >= 3;
      case 'ring1': return s.trips.ring >= 1;
      case 'hawking': return has(s, 'hawking');
      case 'orbit5': return s.orbit >= 5;
      case 'rescue1': return !!s.flags.firstRescue;
      case 'rings3': return s.obs.rings >= 3;
      case 'ws30': return s.ws.lv.scoop + s.ws.lv.lens + s.ws.lv.core >= 30;
      case 'edge': return s.orbit >= ORBITS.length - 1 && s.obs.rings >= FALL.rings;
    }
    return false;
  }
  function pctText(v) { return (Math.round(v * 1000) / 10) + '%'; }
  function xpLv(s, id) { return (s.xp.lv && s.xp.lv[id]) || 0; }
  function xpBonusAt(id, n) { return XPL[id].cap * n / (n + XPL_HALF); }
  function xpBonus(s, id) { return xpBonusAt(id, xpLv(s, id)); }
  // the level the next (or running) run would reach: 1 = first time
  function xpTier(s, id) { return s.xp.done[id] ? xpLv(s, id) + 2 : 1; }
  function xpCost(s, id) {
    var base = XP[id].cost, t = xpTier(s, id) - 1;
    if (!t) return base;
    var c = { research: big(Math.max(base.research * Math.pow(2, t), minutesOf(s, 'research', 2 + t))) };
    if (base.supplies) c.supplies = big(Math.max(base.supplies * Math.pow(2, t), minutesOf(s, 'supplies', 1)));
    if (base.exotic) c.exotic = base.exotic + 2 * t;
    return c;
  }
  function xpBaseDur(s, id) {
    var t = xpTier(s, id) - 1;
    return t ? Math.min(XPL_MAXDUR, Math.round(XP[id].dur * 2 * Math.pow(1.5, t - 1))) : XP[id].dur;
  }
  function xpVisible(s, id) { return !xpRunning(s, id) && !(XP[id].once && s.xp.done[id]) && (!!s.xp.done[id] || xpReqMet(s, id)); }
  function xpCap(s) { return 1 + (s.bld.lab >= 10 ? 1 : 0); }
  function xpDuration(s, id) { return Math.max(60, Math.round(xpBaseDur(s, id) / (1 + 0.04 * Math.min(12, s.bld.lab) + perk(s, 'timers')) * (s.meta.shop.fast ? 1 - ECHO.fast.cut : 1)));  }
  function xpCanStart(s, id) {
    var x = XP[id];
    if (!x) return no('Unknown experiment.');
    if (xpRunning(s, id)) return no('Already running.');
    if (x.once && s.xp.done[id]) return no('Already done.');
    if (!s.xp.done[id] && !xpReqMet(s, id)) return no('Not available yet.');
    if (s.xp.active.length >= xpCap(s)) return no('The Faculty is already busy.');
    if (!canPay(s, xpCost(s, id))) return no('Not enough resources.');
    return ok();
  }
  function startExperiment(s, id) {
    var c = xpCanStart(s, id);
    if (!c.ok) return c;
    pay(s, xpCost(s, id));
    s.xp.active.push({ id: id, start: s.clock, end: s.clock + xpDuration(s, id) });
    if (!s.flags.firstExperiment) { s.flags.firstExperiment = true; diary(s, 'the faculty has started running experiments on me. they call it science. i call it being looked at, patiently, for hours.'); }
    return ok(XP[id].name + ' started.');
  }
  function xpProgress(s, a) { return clamp((s.clock - a.start) / Math.max(1, a.end - a.start), 0, 1); }
  function xpTick(s) {
    for (var i = s.xp.active.length - 1; i >= 0; i--) {
      var a = s.xp.active[i];
      if (s.clock < a.end) continue;
      s.xp.active.splice(i, 1);
      var x = XP[a.id];
      if (s.xp.done[a.id]) {        // a repeat: a quiet note, nothing to click
        s.xp.lv[a.id] = xpLv(s, a.id) + 1;
        diary(s, 'The Faculty ran ' + x.name + ' again, to level ' + (s.xp.lv[a.id] + 1) + '. +' + pctText(xpBonus(s, a.id)) + ' ' + XPL[a.id].label + ' from repeats.', true, 'faculty');
        continue;
      }
      s.xp.done[a.id] = true;
      event(s, 'xp_' + a.id, 'The Faculty: ' + x.name, x.result + (x.unlock ? '\n\nNew idea on the Faculty board. ' + unlockText(x.unlock) + '.' : '\n\n' + x.gain));
      diary(s, x.diary);
    }
  }

  // ---------- v0.3.0: the long game ----------
  // Big numbers: every cost is clamped to BIG so nothing ever becomes Infinity. Ring costs grow x1.5 per tier up to tier 18, then x1.22
  // (a softcap on the growth, so it never becomes a wall). Tier 150 is ~1e18 research, tier 1000 is ~1e80: weeks of play stay far below 1e308.
  // PRESTIGE NOTE: when Echoes arrive, plan for log-space (or a Decimal type) past ~1e250, and decide what resets (rings, micro levels)
  // and what is kept (Open Problems perks, as in a roguelike). Hooks live in state.meta only.
  var BIG = 1e300;
  function big(x) { return x > BIG ? BIG : x; }

  var RING = {
    kinds: ['all', 'energy', 'research', 'supplies'],     // tier i has kind kinds[i % 4]; each kind feeds every resource, its own the most
    weights: { all: { energy: 0.6, research: 0.6, supplies: 0.6 }, energy: { energy: 1, research: 0.35, supplies: 0.15 },
               research: { energy: 0.35, research: 1, supplies: 0.15 }, supplies: { energy: 0.15, research: 0.5, supplies: 1 } },
    rBase: 1.6e7, xBase: 400, g1: 1.57, g2: 1.2, soft: 18, xg1: 1.3, xg2: 1.1,
    power: 0.7,                                           // bonus per ring point (before perks)
    capPts: 6, capExp: 0.6,                               // softcap: points above capPts count by (p/cap)^0.6
    microStep: 0.05, microMax: 8, microBase: 0.02, microGrow: 1.3, microEnergy: 25
  };
  var RING_NAMES = {
    all:      ['Prism', 'Quiet', 'Halo', 'Crown'],
    energy:   ['Mirror', 'Spin', 'Cold', 'Lantern'],
    research: ['Lens', 'Echo', 'Ledger', 'Clock'],
    supplies: ['Greenhouse', 'Pantry', 'Orchard', 'Larder']
  };
  var RING_LINES = [
    'a ring now circles me. it is thin, and it is yours. i have never been given a hat before.',
    'a second ring, outside the first. you are building a target. i am flattered, in a geometric way.',
    'three rings. the faculty keeps measuring them. the rings do not care, which is a good quality in a ring.',
    'the fourth ring shines a little. i can tell the difference between your light and mine now.',
    'five. i have been counted before, but never decorated.',
    'the rings hum when the disk flares. i pretend i am not listening.',
    'six rings and i look like something that was planned. i was not planned. i am enjoying the lie.',
    'seven rings. the cats sit in the window and stare at them. the cats are as unhelpful as ever. it is nice.'
  ];
  var RING_LINES_MORE = [
    'another ring, further out. the quiet between me and the newest one is getting long.',
    'you added a ring. the older ones shifted a little to make room. nobody asked them to. they did.',
    'a new ring. i have stopped counting them. the faculty has not.',
    'the rings catch the last of my light and give it back as something useful. that is a trade i would sign.'
  ];

  function ringKind(i) { return RING.kinds[i % 4]; }
  function ringName(i) { var k = ringKind(i), idx = Math.floor(i / 4); return (RING_NAMES[k][idx] || ('Outer ' + (i + 1))) + ' Ring'; }
  function ringLine(i) { return i < RING_LINES.length ? RING_LINES[i] : RING_LINES_MORE[(i - RING_LINES.length) % RING_LINES_MORE.length]; }
  function ringCost(i, s) {      // s: after a fall, the first rings are cheaper (you have built them before)
    var k = s && s.meta && s.meta.runs && i < FALL.rings ? FALL.known : 1;
    var a = Math.min(i, RING.soft), b = Math.max(0, i - RING.soft);
    return { research: big(Math.ceil(k * RING.rBase * Math.pow(RING.g1, a) * Math.pow(RING.g2, b))),
             exotic: big(Math.ceil(k * RING.xBase * Math.pow(RING.xg1, a) * Math.pow(RING.xg2, b))) };
  }
  function softPts(x) { var C = RING.capPts; return x <= C ? x : C * Math.pow(x / C, RING.capExp); }
  function ringPoints(s) {
    var p = { energy: 0, research: 0, supplies: 0 }, n = s.obs.rings;
    for (var i = 0; i < n; i++) {
      var st = 1 + RING.microStep * (s.obs.lv[i] || 0), w = RING.weights[RING.kinds[i % 4]];
      p.energy += st * w.energy; p.research += st * w.research; p.supplies += st * w.supplies;
    }
    return p;
  }
  function ringPower(s) { return RING.power * (1 + perk(s, 'ringPower')) * (s.xp.done.resonance ? 1.15 : 1); }
  function ringMults(s) {
    var p = ringPoints(s), pw = ringPower(s);
    return { energy: 1 + pw * softPts(p.energy), research: 1 + pw * softPts(p.research), supplies: 1 + pw * softPts(p.supplies) };
  }
  function microMax(s) { return RING.microMax + perk(s, 'microMax'); }
  function microCost(s, i) {
    var L = s.obs.lv[i] || 0, rc = ringCost(i, s), m = Math.max(0.2, 1 + perk(s, 'microCost'));
    var r = big(Math.ceil(rc.research * RING.microBase * Math.pow(RING.microGrow, L) * m));
    return { research: r, energy: big(Math.ceil(r * RING.microEnergy)) };
  }
  function deepOpen(s) { return !!s.flags.deep; }
  function buildRing(s) {
    if (!deepOpen(s)) return no('Not available yet.');
    var i = s.obs.rings, c = ringCost(i, s);
    if (!canPay(s, c)) return no('Not enough resources.');
    pay(s, c); s.obs.rings++; s.obs.lv[i] = 0;
    if (s.pin && s.pin.k === 'ring') s.pin = null;
    slog(s, 'ring', ringName(i) + ' built. Ring count: ' + s.obs.rings + '.');
    diary(s, ringLine(i), true);
    return ok(ringName(i) + ' built.');
  }
  function buyMicro(s, i) {
    if (!deepOpen(s) || i < 0 || i >= s.obs.rings || i !== Math.floor(i)) return no('No such ring.');
    var L = s.obs.lv[i] || 0;
    if (L >= microMax(s)) return no('This ring is fully tuned.');
    var c = microCost(s, i);
    if (!canPay(s, c)) return no('Not enough resources.');
    pay(s, c); s.obs.lv[i] = L + 1;
    if (s.pin && s.pin.k === 'micro' && s.pin.id === i) s.pin = null;
    return ok(ringName(i) + ' tuned (' + (L + 1) + '/' + microMax(s) + ').');
  }

  // ---------- v0.3.1 quality of life: tune all, pin a goal, ready checks ----------
  // Tune every ring up as far as resources allow, cheapest first (tune-ups only; never rings, problems or modules).
  // dry = count only, nothing is spent.
  function tuneAll(s, dry) {
    if (!deepOpen(s)) return { n: 0 };
    var t = dry ? Object.create(s) : s, n = s.obs.rings, mm = microMax(s), cost = [], i, count = 0;
    if (dry) { t.res = { energy: s.res.energy, research: s.res.research, supplies: s.res.supplies, exotic: s.res.exotic, scrap: s.res.scrap, lens: s.res.lens }; t.obs = { rings: n, lv: s.obs.lv.slice() }; }
    for (i = 0; i < n; i++) cost[i] = (t.obs.lv[i] || 0) < mm ? microCost(t, i) : null;
    while (count < 4000) {
      var best = -1;
      for (i = 0; i < n; i++) if (cost[i] && canPay(t, cost[i]) && (best < 0 || cost[i].research < cost[best].research)) best = i;
      if (best < 0) break;
      pay(t, cost[best]); t.obs.lv[best] = (t.obs.lv[best] || 0) + 1; count++;
      if (!dry && t.pin && t.pin.k === 'micro' && t.pin.id === best) t.pin = null;
      cost[best] = t.obs.lv[best] < mm ? microCost(t, best) : null;
    }
    return { n: count };
  }
  function deepReady(s) {     // something on the Deep tab is affordable right now (drives the quiet dot)
    if (!deepOpen(s)) return false;
    if (canPay(s, ringCost(s.obs.rings, s))) return true;
    var mm = microMax(s), i;
    for (i = 0; i < s.obs.rings; i++) if ((s.obs.lv[i] || 0) < mm && canPay(s, microCost(s, i))) return true;
    if (!s.op.active) { var ids = OP_IDS.concat(['frontier']); for (i = 0; i < ids.length; i++) if (opCanStart(s, ids[i]).ok) return true; }
    return false;
  }
  // The pinned goal, or null (and cleared) if it is no longer a thing you can still do.
  function pinGoal(s) {
    var p = s.pin; if (!p) return null;
    var good = false;
    if (deepOpen(s)) {
      if (p.k === 'ring') good = true;
      else if (p.k === 'micro') good = p.id >= 0 && p.id < s.obs.rings && (s.obs.lv[p.id] || 0) < microMax(s);
      else if (p.k === 'op') good = (p.id === 'frontier' || !!OP[p.id]) && opStatus(s, p.id) === 'open';
    }
    if (!good) { s.pin = null; return null; }
    return p;
  }
  function setPin(s, k, id) {     // tap to pin, tap the same one again to unpin
    if (!deepOpen(s)) return no('Not available yet.');
    var cur = s.pin;
    if (cur && cur.k === k && (k === 'ring' || cur.id === id)) { s.pin = null; return ok('Unpinned.'); }
    var p = k === 'ring' ? { k: 'ring' } : { k: k, id: id };
    s.pin = p;
    if (!pinGoal(s)) return no('Can not pin that.');
    return ok('Pinned.');
  }
  // Everything you can afford right now (for the "while you were away" note).
  function affordNow(s) {
    var o = { mods: [], upgrades: 0, orbit: false, experiments: 0, ring: false, tunes: 0, problems: [], workshop: 0 }, i;
    WS_IDS.forEach(function (id) { if (wsCanBuy(s, id).ok) o.workshop++; });
    BUILDING_IDS.forEach(function (id) { var n = maxBuyable(s, id); if (n > 0) o.mods.push({ id: id, n: n }); });
    UPGRADE_IDS.forEach(function (id) { if (upgradeVisible(s, id) && canPay(s, UPGRADES[id].cost)) o.upgrades++; });
    var oc = orbitCost(s); o.orbit = !!oc && canPay(s, oc);
    XP_IDS.forEach(function (id) { if (xpVisible(s, id) && xpCanStart(s, id).ok) o.experiments++; });
    if (deepOpen(s)) {
      o.ring = canPay(s, ringCost(s.obs.rings, s));
      o.tunes = tuneAll(s, true).n;
      OP_IDS.concat(['frontier']).forEach(function (id) { if (opCanStart(s, id).ok) o.problems.push(id === 'frontier' ? 'A new question' : OP[id].name); });
    }
    return o;
  }

  // Open Problems: a branching tree of Faculty puzzles. fx are permanent perks. excl = choosing this closes those (a build choice).
  // req = all of these must be solved; any = at least one of these. Timers run on the station clock (so also while the app is closed).
  var OPC = { g1: 1.33, g2: 1.12, soft: 6 };       // cost multiplier per problem already solved, then softer
  var OP = {
    nohair:   { name: 'The No-Hair Theorem', req: [], any: null, excl: [], cost: { research: 2000000 }, dur: 7200, fx: { ringPower: 0.12 }, perk: 'Rings 12% stronger.',
      blurb: 'Whatever falls in, the hole keeps only its mass, spin and charge. Where does everything else go?',
      line: 'Mass, spin, charge. Three numbers. We checked from nine angles. The hole is the most boring thing in the universe, and also the most complete.' },
    area:     { name: 'The Area Theorem', req: [], any: null, excl: [], cost: { research: 2000000 }, dur: 7200, fx: { hullStress: -0.15 }, perk: 'Hull stress -15%.',
      blurb: 'A horizon can grow but never shrink, like a bank balance that cannot be spent.',
      line: 'The area never shrinks. That is why it behaves like entropy. We have decided to find this reassuring.' },
    censor:   { name: 'Cosmic Censorship', req: [], any: null, excl: [], cost: { research: 2000000, exotic: 4 }, dur: 9000, fx: { lootExotic: 0.2 }, perk: 'Strangelet loot +20%.',
      blurb: 'Does every singularity hide behind a horizon? Penrose guessed yes. Nobody has proved it.',
      line: 'Nobody has proved it, and nobody has seen a counterexample. We have written "probably" in the margin in pen.' },
    bekenstein: { name: 'The Bekenstein Bound', req: ['nohair'], any: null, excl: ['page'], cost: { research: 10000000, exotic: 15 }, dur: 28800, fx: { microCost: -0.25 }, perk: 'Micro-upgrades 25% cheaper. Closes The Page Curve.',
      blurb: 'A region of space can hold only so much information, set by its surface and not its volume.',
      line: 'The most you can store in a box depends on the box\'s skin. Pip tried to prove it wrong with a very large box. Pip lost.' },
    page:     { name: 'The Page Curve', req: ['nohair'], any: null, excl: ['bekenstein'], cost: { research: 10000000, exotic: 15 }, dur: 28800, fx: { timers: 0.3 }, perk: 'Experiments and problems run 30% faster. Closes The Bekenstein Bound.',
      blurb: 'If a hole evaporates, the radiation should carry the information out. Page found when the books balance.',
      line: 'Halfway through the hole\'s life, the radiation starts to carry information. Halfway. We have been rereading that word all week.' },
    thermo:   { name: 'Black Hole Thermodynamics', req: ['area'], any: null, excl: ['kerr'], cost: { research: 10000000, exotic: 12 }, dur: 28800, fx: { repair: 0.5 }, perk: 'Hull repair +50%. Closes Kerr\'s Ergosphere.',
      blurb: 'Horizon area acts like entropy. Surface gravity acts like temperature. This should not work, and does.',
      line: 'The four laws of black hole mechanics are the four laws of thermodynamics wearing a different hat. Vik says she respects a good hat.' },
    kerr:     { name: 'Kerr\'s Ergosphere', req: ['area'], any: null, excl: ['thermo'], cost: { research: 10000000, exotic: 12 }, dur: 28800, fx: { energy: 0.3 }, perk: 'Energy +30%. Closes Black Hole Thermodynamics.',
      blurb: 'A spinning hole drags space around it so hard that standing still becomes impossible.',
      line: 'Inside the ergosphere nothing can stand still. Flux has been told. Flux is lying down anyway.' },
    weak:     { name: 'Weak Censorship', req: ['censor'], any: null, excl: ['naked'], cost: { research: 10000000, exotic: 20 }, dur: 28800, fx: { risk: -0.04 }, perk: 'Expedition risk -4%. Closes Naked Singularities.',
      blurb: 'Singularities may exist, but only ever behind a horizon, where they cannot hurt your science.',
      line: 'Whatever the singularity is, it stays behind a door. Rook has asked that the door stay shut. We have agreed.' },
    naked:    { name: 'Naked Singularities', req: ['censor'], any: null, excl: ['weak'], cost: { research: 10000000, exotic: 20 }, dur: 28800, fx: { lootExotic: 0.3, risk: 0.03 }, perk: 'Strangelet loot +30%, expedition risk +3%. Closes Weak Censorship.',
      blurb: 'What if the singularity were bare? Light from it would reach us, and so would the questions.',
      line: 'If one exists, you could watch physics break in real time. Pip has asked for the first row.' },
    paradox:  { name: 'The Information Paradox', req: [], any: ['bekenstein', 'page'], excl: [], cost: { research: 50000000, exotic: 60 }, dur: 72000, fx: { research: 0.25 }, perk: 'Research +25%.',
      blurb: 'Information cannot be destroyed, but Hawking radiation looks random. One of these has to give.',
      line: 'Something has to give, and we are not yet sure what. The hole has been very quiet about it. We take that as a good sign, or a very bad one.' },
    holo:     { name: 'The Holographic Principle', req: ['paradox'], any: null, excl: ['firewall'], cost: { research: 160000000, exotic: 150 }, dur: 129600, fx: { microMax: 2 }, perk: 'Every ring gets 2 more micro levels. Closes The Firewall Paradox.',
      blurb: 'Everything inside the hole might be written on its surface, like a 3D scene stored on a flat sheet.',
      line: 'A volume described by its boundary. The Faculty keeps staring at the station window and asking what is written on it.' },
    firewall: { name: 'The Firewall Paradox', req: ['paradox'], any: null, excl: ['holo'], cost: { research: 160000000, exotic: 150 }, dur: 129600, fx: { all: 0.15 }, perk: 'All production +15%. Closes The Holographic Principle.',
      blurb: 'If information escapes, the horizon might be a wall of fire instead of empty space. Which is a rude surprise.',
      line: 'There may be a wall of fire at the horizon after all. Nobody has been to check. Rook has said "no" in four languages.' },
    erepr:    { name: 'ER = EPR', req: [], any: ['holo', 'firewall'], excl: [], cost: { research: 600000000, exotic: 300 }, dur: 259200, fx: { ringPower: 0.2 }, perk: 'Rings 20% stronger.',
      blurb: 'Two entangled particles might be connected by a tiny wormhole. Or the other way around.',
      line: 'Two things far apart might be one thing seen from two sides. The Faculty has stopped using the word "far".' }
  };
  var OP_IDS = ['nohair', 'area', 'censor', 'bekenstein', 'page', 'thermo', 'kerr', 'weak', 'naked', 'paradox', 'holo', 'firewall', 'erepr'];
  // After five problems are solved the Faculty keeps asking new questions, forever. Each answer makes rings a little stronger (softcapped).
  var FRONTIER = { base: { research: 50000000, exotic: 60 }, g1: 1.3, g2: 1.1, soft: 12, dur: 28800, need: 5, per: 0.03, cap: 10,
    lines: ['Faculty: "A new question. It is smaller than the old ones, and somehow worse."',
            'Faculty: "We solved it. The answer made three more questions. Flux calls this progress. Flux is correct."',
            'Faculty: "The hole does not mind being studied. It does mind being understood. We are being careful."',
            'Faculty: "Another answer, another door. The Faculty has stopped being surprised by doors."'] };

  function perk(s, key) {
    var t = 0, id, n;
    for (id in OP) if ((s.op.solved[id] || s.meta.carry === id) && OP[id].fx[key]) t += OP[id].fx[key];      // carry = the one answer kept through a fall
    n = s.op.frontier;
    if (key === 'ringPower' && n > 0) t += FRONTIER.per * (n <= FRONTIER.cap ? n : FRONTIER.cap * Math.pow(n / FRONTIER.cap, 0.5));
    return t;
  }
  function opSolvedCount(s) { var n = 0; for (var id in OP) if (s.op.solved[id]) n++; return n; }
  function opCostMult(s) { var n = opSolvedCount(s) + s.op.frontier; return Math.pow(OPC.g1, Math.min(n, OPC.soft)) * Math.pow(OPC.g2, Math.max(0, n - OPC.soft)); }
  function frontierBase(s) { var k = s.op.frontier, m = Math.pow(FRONTIER.g1, Math.min(k, FRONTIER.soft)) * Math.pow(FRONTIER.g2, Math.max(0, k - FRONTIER.soft)); return { research: FRONTIER.base.research * m, exotic: FRONTIER.base.exotic * m }; }
  function opCost(s, id) {
    var base = id === 'frontier' ? frontierBase(s) : OP[id].cost, m = id === 'frontier' ? 1 : opCostMult(s), c = {};
    for (var k in base) c[k] = big(Math.ceil(base[k] * m));
    return c;
  }
  function opDuration(s, id) {
    var d = id === 'frontier' ? FRONTIER.dur : OP[id].dur;
    return Math.max(120, Math.round(d / (1 + 0.03 * Math.min(12, s.bld.lab) + perk(s, 'timers'))));
  }
  function opClosedBy(s, id) {
    for (var x in OP) if (s.op.solved[x] && (OP[x].excl.indexOf(id) >= 0 || OP[id].excl.indexOf(x) >= 0)) return x;
    return null;
  }
  function opReqMet(s, id) {
    var o = OP[id], i, any = !o.any;
    for (i = 0; i < o.req.length; i++) if (!s.op.solved[o.req[i]]) return false;
    if (o.any) for (i = 0; i < o.any.length; i++) if (s.op.solved[o.any[i]]) any = true;
    return any;
  }
  function opStatus(s, id) {
    if (id === 'frontier') return s.op.active && s.op.active.id === 'frontier' ? 'active' : opSolvedCount(s) >= FRONTIER.need ? 'open' : 'locked';
    if (s.op.solved[id]) return 'solved';
    if (s.op.active && s.op.active.id === id) return 'active';
    if (opClosedBy(s, id)) return 'closed';
    return opReqMet(s, id) ? 'open' : 'locked';
  }
  function opCanStart(s, id) {
    if (!deepOpen(s)) return no('Not available yet.');
    if (id !== 'frontier' && !OP[id]) return no('Unknown problem.');
    var st = opStatus(s, id);
    if (st === 'solved') return no('Already solved.');
    if (st === 'active') return no('Already running.');
    if (st === 'closed') return no('You chose the other path.');
    if (st === 'locked') return no('Not available yet.');
    if (s.op.active) return no('The Faculty is already on a problem.');
    if (!canPay(s, opCost(s, id))) return no('Not enough resources.');
    return ok();
  }
  function startProblem(s, id) {
    var c = opCanStart(s, id);
    if (!c.ok) return c;
    pay(s, opCost(s, id));
    if (s.pin && s.pin.k === 'op' && s.pin.id === id) s.pin = null;
    s.op.active = { id: id, start: s.clock, end: s.clock + opDuration(s, id) };
    return ok((id === 'frontier' ? 'A new question' : OP[id].name) + ' started.');
  }
  function opProgress(s) { var a = s.op.active; return a ? clamp((s.clock - a.start) / Math.max(1, a.end - a.start), 0, 1) : 0; }
  function opTick(s) {
    var a = s.op.active;
    if (!a || s.clock < a.end) return;
    s.op.active = null;
    if (a.id === 'frontier') { s.op.frontier++; diary(s, FRONTIER.lines[(s.op.frontier - 1) % FRONTIER.lines.length], true); return; }
    s.op.solved[a.id] = true;
    diary(s, 'The Faculty solved ' + OP[a.id].name + '. ' + OP[a.id].line, true, 'faculty');
  }

  // ---------- v0.4.0 Echoes: fall in, start over, come back stronger ----------
  // A fall keeps what you learned and who you know (mastery, bonds, relics, places, the hole's diary, the other log, stats, settings)
  // and resets what you built. meta.runs counts falls; cloud sync puts the higher number first, so an old save never comes back over a new one.
  var FALL = { rings: 5, perRing: 1, perProblem: 2, wsPer: 10, matPer: 100, matMax: 3, edge: 0.15, logs: 3, known: 0.5 };
  var ECHO = {
    out:  { name: 'Louder Signal',     text: '+10% all output. Buy as often as you like.', base: 3, step: 2, max: 99, per: 0.1 },
    mods: { name: 'Packed Crates',     text: 'Every run starts with 10 of each module (20, then 30).', base: 3, step: 2, max: 3, per: 10 },
    fast: { name: 'Practiced Faculty', text: 'Experiments run 25% faster.', base: 4, step: 0, max: 1, cut: 0.25 },
    rail: { name: 'Second Rail',       text: 'Every run starts with the second launch rail.', base: 6, step: 0, max: 1 },
    part: { name: 'Lucky Bolt',        text: 'Keep one Workshop part when you fall in.', base: 6, step: 0, max: 1 },
    perk: { name: 'Remembered Answer', text: 'Keep one solved Open Problem\u2019s bonus when you fall in.', base: 8, step: 0, max: 1 }
  };
  var ECHO_IDS = ['out', 'mods', 'fast', 'rail', 'part', 'perk'];
  function newMeta() { return { runs: 0, bank: 0, earned: 0, shop: {}, keep: null, pick: null, carry: null, logs: [],
    signal: null, chal: null, ladder: {}, pickRun: 0, rerolls: 0, late: false, free: {}, lead: null }; }
  // ---------- v0.4.1: a signal per run. One twist (good with a catch), plus an optional challenge for more Echoes. ----------
  // mults are applied where the number is read (rates, tripRisk, loot, fatigue, Workshop price).
  var TWIST = {
    close:   { name: 'Close Orbit',    good: 'Start 3 orbit steps in.',                  bad: '+50% hull stress.',                     fx: { stress: 1.5 }, orbit: 3 },
    head:    { name: 'Head Start',     good: '5 free levels in every Workshop line.',     bad: 'Workshop levels cost 15% more.',        fx: { wscost: 1.15 }, ws: 5 },
    reactor: { name: 'Hot Reactor',    good: '+50% energy.',                             bad: '-15% research.',                        fx: { energy: 1.5, research: 0.85 } },
    archive: { name: 'Quiet Archive',  good: '+35% research.',                           bad: '-25% supplies.',                        fx: { research: 1.35, supplies: 0.75 } },
    lockers: { name: 'Heavy Lockers',  good: 'Trips bring back 30% more.',               bad: 'Leads tire 50% faster on trips.',       fx: { loot: 1.3, tire: 1.5 } },
    tide:    { name: 'Strange Tide',   good: '+60% Strangelets from trips.',             bad: '+10% trip risk.',                       fx: { exotic: 1.6, risk: 0.1 } }
  };
  var TWIST_IDS = ['close', 'head', 'reactor', 'archive', 'lockers', 'tide'];
  var CHAL = {       // each level keeps the rules of the one below it
    nokits: { name: 'No Kits',     rules: ['No rations, probes or charts.', 'No kits, and no Repeat last trip.', 'No kits, no Repeat, +10% trip risk.'] },
    tides:  { name: 'Heavy Tides', rules: ['Double hull stress.', 'Triple hull stress.', 'Four times hull stress.'] },
    onelead:{ name: 'One Lead',    rules: ['Only the first lead you send goes on trips, but tires much slower and hauls 60% more. Anyone can rescue.', 'One lead: tires a bit slower and hauls 40% more.', 'One lead: tires almost as usual and hauls 20% more.'] }
  };
  var CHAL_IDS = ['nokits', 'tides', 'onelead'], CHAL_PAY = 0.5, CHAL_MAX = 3;
  function freeLevels(s) { var f = s.meta.free || {}; return (f.scoop || 0) + (f.lens || 0) + (f.core || 0); }
  function twist(s) { return s.meta && TWIST[s.meta.signal] || null; }
  function chalAt(s, id) { var c = s.meta && s.meta.chal; return c && c.id === id ? c.level : 0; }
  function sigMul(s, k) { var t = twist(s); return t && t.fx[k] !== undefined ? t.fx[k] : 1; }
  function sigRisk(s) { var t = twist(s); return (t && t.fx.risk || 0) + (chalAt(s, 'nokits') >= 3 ? 0.1 : 0); }
  function sigStress(s) { var n = chalAt(s, 'tides'); return sigMul(s, 'stress') * (n ? 1 + n : 1); }
  function sigTire(s) { var n = chalAt(s, 'onelead'); return sigMul(s, 'tire') * (n === 1 ? 0.5 : n === 2 ? 0.65 : n === 3 ? 0.8 : 1); }
  function sigHaul(s, k) { var n = chalAt(s, 'onelead'); return sigMul(s, k) * (n === 1 ? 1.6 : n === 2 ? 1.4 : n === 3 ? 1.2 : 1); }
  function leadBlock(s, lead) {      // '' = this lead may go out
    return chalAt(s, 'onelead') && s.meta.lead && s.meta.lead !== lead ? 'One Lead: only ' + CREW[s.meta.lead].name + ' goes out this run.' : '';
  }
  function noRepeat(s) { return chalAt(s, 'nokits') >= 2; }
  function kitsBanned(s) { return chalAt(s, 'nokits') > 0; }
  function signalPending(s) { return s.meta.runs > 0 && s.meta.pickRun !== s.meta.runs; }
  function hashRng(seed) { var x = seed >>> 0; return function () { x = (x + 0x6D2B79F5) >>> 0; var t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function twistSet(s, r) {      // seeded by the run, so reloading (or the other device) shows the same cards
    var rng = hashRng((s.meta.runs * 7919 + (r >> 1) * 104729 + (Number(s.created) || 0) % 100000) >>> 0), pool = TWIST_IDS.slice(), i, j, t;
    for (i = pool.length - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    return r % 2 ? pool.slice(3, 6) : pool.slice(0, 3);
  }
  function rerollCost(s) { return s.meta.rerolls; }      // first one free, then 1, 2, 3...
  function signalOffer(s) {
    var r = s.meta.rerolls, id = CHAL_IDS[(s.meta.runs - 1 + r) % CHAL_IDS.length], won = s.meta.ladder[id] || 0, late = !!s.meta.late;
    var list = twistSet(s, r);
    if (r && r % 2 === 0 && list.slice().sort().join() === twistSet(s, r - 1).sort().join()) list = TWIST_IDS.filter(function (k) { return list.indexOf(k) < 0; });
    return { twists: list, late: late, cost: rerollCost(s), challenge: late ? null : { id: id, level: Math.min(CHAL_MAX, won + 1), won: won } };
  }
  function rerollSignal(s) {
    if (!signalPending(s)) return no('Nothing to reroll.');
    var c = rerollCost(s);
    if (s.meta.bank < c) return no('Not enough Echoes.');
    s.meta.bank -= c; s.meta.rerolls++;
    return ok();
  }
  function pickSignal(s, id, takeChal) {      // id null = a plain run
    if (!signalPending(s)) return no('No signal waiting.');
    var o = signalOffer(s);
    if (id && o.twists.indexOf(id) < 0) return no('That signal is gone.');
    s.meta.signal = id || null; s.meta.pickRun = s.meta.runs; s.meta.lead = null; s.meta.free = {};
    s.meta.chal = takeChal && o.challenge ? { id: o.challenge.id, level: o.challenge.level } : null;
    var t = twist(s);
    if (t && t.orbit) s.orbit = Math.max(s.orbit, t.orbit);
    if (t && t.ws) ['scoop', 'lens', 'core'].forEach(function (k) { var add = Math.max(0, t.ws - (s.ws.lv[k] || 0)); s.ws.lv[k] += add; s.meta.free[k] = add; });
    s.meta.late = false;
    if (noRepeat(s) && s.auto.on) { s.auto.on = false; s.auto.why = 'No Kits: no Repeat this run.'; }
    var said = (t ? t.name : 'Plain run') + (s.meta.chal ? ' + ' + CHAL[s.meta.chal.id].name + ' ' + s.meta.chal.level : '');
    slog(s, 'ring', 'Signal tuned: ' + said + '.');
    return ok('Tuned: ' + said + '.');
  }
  function dropChallenge(s) {
    var c = s.meta.chal;
    if (!c) return no('No challenge running.');
    s.meta.chal = null; s.meta.lead = null;
    slog(s, 'ring', CHAL[c.id].name + ' challenge dropped.');
    return ok(CHAL[c.id].name + ' dropped. No bonus Echoes this run.');
  }
  function echoCost(s, id) { var e = ECHO[id], n = s.meta.shop[id] || 0; return n >= e.max ? null : e.base + e.step * n; }
  function applyShop(s) {        // the parts of the shop that are things you have (the rest are read where they apply)
    var sh = s.meta.shop;
    if (sh.mods) BUILDING_IDS.forEach(function (id) { s.bld[id] = Math.max(s.bld[id], ECHO.mods.per * sh.mods); });
    if (sh.rail) s.upg.bay2 = true;
  }
  function buyEcho(s, id) {
    if (!ECHO[id] || !s.meta.runs) return no('Not available yet.');
    var c = echoCost(s, id);
    if (c === null) return no('Already yours.');
    if (s.meta.bank < c) return no('Not enough Echoes.');
    s.meta.bank -= c; s.meta.shop[id] = (s.meta.shop[id] || 0) + 1;
    applyShop(s);
    return ok(ECHO[id].name + ' bought.');
  }
  function fallShows(s) { return s.meta.runs > 0 || s.obs.rings >= FALL.rings; }
  function fallWhy(s) {          // '' = you can fall now
    if (s.obs.rings < FALL.rings) return 'Build ring ' + FALL.rings + ' first.';
    // v0.4.2: a diving lead does not block the fall, the unfinished dive just ends
    if (s.expeds.length || s.strand.length || CREW_IDS.some(function (id) { return !crewHome(s, id) && !(s.dive.cur && s.dive.cur.lead === id); })) return  'Everyone has to be home first.';
    return '';
  }
  function echoGain(s) {
    var g = { rings: s.obs.rings * FALL.perRing, problems: (opSolvedCount(s) + s.op.frontier) * FALL.perProblem,
              workshop: Math.max(0, Math.floor((s.ws.lv.scoop + s.ws.lv.lens + s.ws.lv.core - freeLevels(s)) / FALL.wsPer)),
              materials: Math.min(FALL.matMax, Math.floor((s.res.scrap + s.res.lens) / FALL.matPer)) };
    var base = g.rings + g.problems + g.workshop + g.materials;
    g.edge = s.xp.done.stable ? Math.round(base * FALL.edge) : 0;
    g.chal = s.meta.chal ? Math.round((base + g.edge) * CHAL_PAY * s.meta.chal.level) : 0;
    g.total = base + g.edge + g.chal;
    return g;
  }
  function keptPart(s) {         // the chosen part, or the strongest one
    var p = s.ws.parts, i = s.meta.keep, best = 0, k;
    if (!p.length) return -1;
    if (i !== null && p[i]) return i;
    for (k = 1; k < p.length; k++) if (p[k].v >= p[best].v) best = k;
    return best;
  }
  function carryOptions(s) { return OP_IDS.filter(function (id) { return s.op.solved[id] || s.meta.carry === id; }); }
  function carryPick(s) {
    var o = carryOptions(s);
    return o.indexOf(s.meta.pick) >= 0 ? s.meta.pick : o.indexOf(s.meta.carry) >= 0 ? s.meta.carry : o[0] || null;
  }
  function pickKeep(s, i) { if (!s.ws.parts[i]) return no('No such part.'); s.meta.keep = i; return ok(); }
  function pickCarry(s, id) { if (carryOptions(s).indexOf(id) < 0) return no('Not solved.'); s.meta.pick = id; return ok(); }
  // Returns a NEW state; the old one is not touched.
  function fallIn(old) {
    var why = fallWhy(old);
    if (why) return no(why);
    var s = JSON.parse(JSON.stringify(old)), n = newState(), m = s.meta, gainE = echoGain(s).total, i;
    ['clock', 'wall', 'created', 'rescues', 'nextId', 'logSeq', 'logN', 'relics', 'mast', 'trips', 'flags', 'diary', 'words', 'cats', 'set', 'tut', 'bayBuilt', 'book'].forEach(function (k) { n[k] = s[k]; });
    CREW_IDS.forEach(function (id) { var c = s.crew[id]; n.crew[id] = { status: 'ready', fatigue: 0, trips: c.trips, bond: c.bond, lines: c.lines }; });
    ['count', 'missed', 'tally', 'picks', 'last'].forEach(function (k) { n.ev[k] = s.ev[k]; });
    if (s.op.streak) n.op.streak = s.op.streak;
    n.sig.n = s.sig.n; n.dive.n = s.dive.n; n.con.used = s.con.used; n.auto.reserve = s.auto.reserve; n.auto.relay.order = s.auto.relay.order.slice();
    var part = m.shop.part ? keptPart(s) : -1, carry = m.shop.perk ? carryPick(s) : null;
    if (part >= 0) n.ws.parts = [s.ws.parts[part]];
    n.meta = { runs: m.runs + 1, bank: m.bank + gainE, earned: m.earned + gainE, shop: m.shop, keep: null, pick: null, carry: carry,
      logs: m.logs.concat(s.log.length ? [{ run: m.runs + 1, log: s.log }] : []).slice(-FALL.logs),
      signal: null, chal: null, ladder: m.ladder || {}, pickRun: 0, rerolls: 0, late: false, free: {}, lead: null };
    if (m.chal) n.meta.ladder[m.chal.id] = Math.max(n.meta.ladder[m.chal.id] || 0, m.chal.level);
    n.sal.bp = s.sal.bp;      // blueprints are knowledge; parts, gear and passages are gone
    applyShop(n);
    ['welcome', 'collector', 'lab', 'farm', 'faculty', 'orbit', 'signal'].forEach(function (id) { n.tut.seen[id] = true; });      // you know the start
    i = n.meta.runs;
    slog(n, 'ring', 'The station came back. Fall ' + i + '. ' + gainE + ' Echoes kept.');
    diary(n, i === 1 ? 'you fell in. all the way. i have never given anything back before. i gave you back.' : 'you fell again. you knew the way. i kept the parts that were you.', true);
    return { ok: true, msg: '', state: n, echoes: gainE };
  }
  function migrateMeta(s) {
    var m = s.meta && typeof s.meta === 'object' ? s.meta : {}, out = newMeta();
    function num(v) { return v > 0 && isFinite(v) ? Math.floor(v) : 0; }
    out.runs = num(m.runs); out.bank = num(m.bank); out.earned = num(m.earned);
    ECHO_IDS.forEach(function (id) { var v = Math.min(ECHO[id].max, num(m.shop && m.shop[id])); if (v) out.shop[id] = v; });
    out.keep = m.keep >= 0 && m.keep % 1 === 0 ? m.keep : null;
    out.pick = OP[m.pick] ? m.pick : null; out.carry = OP[m.carry] ? m.carry : null;
    out.logs = (Array.isArray(m.logs) ? m.logs : []).filter(function (x) { return x && Array.isArray(x.log); }).slice(-FALL.logs).map(function (x) {
      return { run: num(x.run), log: x.log.filter(function (d) { return d && typeof d.text === 'string' && isFinite(d.t); }).slice(-250) };
    });
    out.signal = TWIST[m.signal] ? m.signal : null;
    out.chal = m.chal && CHAL[m.chal.id] && m.chal.level >= 1 && m.chal.level <= CHAL_MAX && m.chal.level % 1 === 0 ? { id: m.chal.id, level: m.chal.level } : null;
    CHAL_IDS.forEach(function (id) { var v = Math.min(CHAL_MAX, num(m.ladder && m.ladder[id])); if (v) out.ladder[id] = v; });
    out.pickRun = num(m.pickRun); out.rerolls = num(m.rerolls); ['scoop', 'lens', 'core'].forEach(function (k) { var v = num(m.free && m.free[k]); if (v) out.free[k] = v; }); out.late = m.late === true; out.lead = CREW[m.lead] ? m.lead : null;
    s.meta = out;
  }

  // ---------- v0.3.8: Workshop actions ----------
  function wsOpen(s) { return s.trips.debris >= 1 || s.trips.ring >= 1 || s.ws.lv.scoop + s.ws.lv.lens + s.ws.lv.core > 0; }
  function wsLineOpen(s, line) { return line === 'scoop' ? wsOpen(s) : line === 'lens' ? s.trips.debris >= 1 || s.ws.lv.lens > 0 : s.trips.ring >= 1 || s.ws.lv.core > 0; }
  function wsCost(s, line) {
    var w = WS[line], L = Math.max(0, (s.ws.lv[line] || 0) - (s.meta && s.meta.free && s.meta.free[line] || 0)), a = Math.min(L, WS_SOFT), b = Math.max(0, L - WS_SOFT), c = {};
    c[w.mat] = big(Math.ceil(w.m0 * Math.pow(w.mg, a) * Math.pow(1.12, b)));
    c.supplies = minutesOf(s, 'supplies', w.mins, big(Math.ceil(w.s0 * Math.pow(w.sg, a) * Math.pow(1.2, b))));
    if (s.xp.done.lattice) c.supplies = Math.ceil(c.supplies * 0.85);
    if (sigMul(s, 'wscost') > 1) { c[w.mat] = big(Math.ceil(c[w.mat] * sigMul(s, 'wscost'))); c.supplies = big(Math.ceil(c.supplies * sigMul(s, 'wscost'))); }
    return c;
  }
  function rollOffer(rng) {       // 3 different parts, at least one with no catch
    var pool = PART_IDS.slice(), ids = [], i;
    var clean = pool.filter(function (k) { return !PARTS[k].cStat; });
    ids.push(clean[Math.floor(rng() * clean.length) % clean.length]);
    pool.splice(pool.indexOf(ids[0]), 1);
    while (ids.length < 3) { i = Math.floor(rng() * pool.length) % pool.length; ids.push(pool.splice(i, 1)[0]); }
    var at = Math.floor(rng() * 3) % 3, t = ids[0]; ids[0] = ids[at]; ids[at] = t;
    return ids.map(function (k) {
      var d = PARTS[k], roll = 0.8 + rng() * 0.4, o = { k: k, v: Math.max(1, Math.round(d.v * roll)) };
      if (d.cStat) o.c = d.c;
      return o;
    });
  }
  function wsCanBuy(s, line) {
    if (!WS[line] || !wsLineOpen(s, line)) return no('Not available yet.');
    if (s.ws.offer) return no('Pick a part first.');
    if (!canPay(s, wsCost(s, line))) return no('Not enough resources.');
    return ok();
  }
  function wsBuy(s, line, rng) {
    var c = wsCanBuy(s, line);
    if (!c.ok) return c;
    pay(s, wsCost(s, line));
    s.ws.lv[line] = (s.ws.lv[line] || 0) + 1;
    s.ws.offer = { line: line, list: rollOffer(rng || defaultRng) };
    if (!s.flags.firstWorkshop) { s.flags.firstWorkshop = true; diary(s, 'you have opened a workshop and started bolting other people\'s wreckage to your own walls. i approve of recycling. i invented it.'); }
    return ok(WS[line].name + ' level ' + s.ws.lv[line] + '. Pick a part.');
  }
  function wsPick(s, i) {
    var o = s.ws.offer;
    if (!o || !o.list[i]) return no('Nothing to pick.');
    s.ws.parts.push(o.list[i]); if (s.ws.parts.length > PART_MAX) s.ws.parts.shift();
    s.ws.offer = null;
    return ok(PARTS[o.list[i].k].name + ' fitted.');
  }
  function partText(p) {
    var d = PARTS[p.k];
    return '+' + p.v + '% ' + STAT_NAMES[d.stat] + (d.cStat ? ', ' + (p.c > 0 ? '+' : '') + p.c + '% ' + STAT_NAMES[d.cStat] : '');
  }

  // ---------- v0.3.8: Overclock ----------
  function ocCost(s) { return { supplies: minutesOf(s, 'supplies', OC.mins, OC.min) }; }
  function ocCanStart(s, sys) {
    if (!wsOpen(s)) return no('Not available yet.');
    if (OC_SYS.indexOf(sys) < 0) return no('Unknown system.');
    if (s.oc.sys) return no('Already overclocking.');
    if (s.oc.heat > 0) return no('Still cooling down.');
    if (s.breach) return no('Patch the hull first.');
    if (!canPay(s, ocCost(s))) return no('Not enough supplies.');
    return ok();
  }
  function ocStart(s, sys) {
    var c = ocCanStart(s, sys);
    if (!c.ok) return c;
    pay(s, ocCost(s));
    s.oc.sys = sys; s.oc.push = false; s.oc.vent = false;
    s.oc.bank = s.oc.charge; s.oc.charge = 0;
    if (!s.flags.firstOverclock) { s.flags.firstOverclock = true; diary(s, 'something on the station is running much hotter than it was built to. i know the feeling.'); }
    return ok('Overclocking ' + sys + '.');
  }
  function ocStop(s) { if (!s.oc.sys) return no('Nothing is overclocked.'); s.oc.sys = null; s.oc.push = false; s.oc.bank = 0; return ok('Overclock off. Cooling.'); }
  function ocPush(s) {
    if (!s.oc.sys) return no('Nothing is overclocked.');
    s.oc.push = !s.oc.push;
    if (!s.oc.push && s.oc.heat >= 100) { s.oc.sys = null; s.oc.bank = 0; return ok('Overclock off. Cooling.'); }
    return ok(s.oc.push ? 'Push armed: past 100 heat it keeps going, x2, and the hull pays.' : 'Push off: it stops at 100 heat.');
  }
  // v0.3.9 Console: the scoop crank stores charge for the next overclock run. It makes no resources.
  function crank(s, amt) {
    if (!wsOpen(s)) return no('Not available yet.');
    if (!(amt > 0)) return no('');
    s.oc.charge = Math.min(1, s.oc.charge + amt);
    return ok();
  }
  function ocLeft(s) { return Math.max(0, 100 - s.oc.heat) / 100 * OC.secs * (1 + OC.bank * s.oc.bank); }   // seconds until a run stops by itself
  function breachNow(s, why) {
    if (s.breach) return;
    s.hull = 0; s.breach = true;
    event(s, 'breach_' + s.nextId++, 'Hull breach', why + ' Production is down to 30% until repairs reach 30 hull. Nobody is hurt. Supplies fix it.');
    slog(s, 'hull', 'Hull breach: overclock pushed too far. Output at 30%.');
    diary(s, 'you pushed it until something gave. it was the hull. it usually is.');
  }
  function ocTick(s, h, live) {
    var o = s.oc;
    if (!o.sys) { if (o.heat > 0) o.heat = Math.max(0, o.heat - OC.cool * (o.vent ? CON.vent : 1) * h); if (!(o.heat > 0)) o.vent = false; return; }
    if (!live) o.push = false;                        // never push while the app is closed
    if (s.breach) { o.sys = null; o.push = false; o.bank = 0; return; }
    o.heat += h * 100 / (OC.secs * (o.heat < 100 ? 1 + OC.bank * o.bank : 1));
    if (!o.push && o.heat >= 100 - 1e-6) { o.heat = 100; o.sys = null; o.bank = 0; }
    else if (o.heat >= OC.max - 1e-6) { o.heat = OC.max; o.sys = null; o.push = false; o.bank = 0; breachNow(s, 'The overclock ran too hot and the hull split.'); }
  }

  // ---------- v0.3.9.3c: Console add-ons. All numbers are small on purpose: nice to use, never a chore. ----------
  // repair: hull per second held, each point costs this many minutes of supplies output (a little dearer than the repair kit).
  var CON = { repair: 4, repairMins: 1 / 30, repairMin: 1, vent: 3, nightRest: 1.25, nightEnergy: 0.04, alertRisk: 0.04, alertLoot: 0.08,
    ping: 900, pingScrap: [1, 2], pingSignal: 0.5, dialLock: 3 };
  function alertFor(s, gear) { return gear && gear.alert !== undefined ? !!gear.alert : !!s.con.alert; }
  function repairCost(s) { return minutesOf(s, 'supplies', CON.repairMins, CON.repairMin); }     // supplies per hull point
  function handRepair(s, pts) {
    if (!wsOpen(s)) return no('Not available yet.');
    if (s.hull >= 100) return no('The hull is fine.');
    var each = repairCost(s), n = Math.min(pts, 100 - s.hull, s.res.supplies / each);
    if (!(n > 1e-6)) return no('Not enough supplies.');
    s.res.supplies = Math.max(0, s.res.supplies - n * each); s.hull = Math.min(100, s.hull + n); s.con.used = true;
    if (s.breach && s.hull >= 30) breachSealed(s);
    return ok();
  }
  function vent(s) {
    if (!wsOpen(s)) return no('Not available yet.');
    if (!s.oc.sys && !(s.oc.heat > 0)) return no('Nothing to vent.');
    if (s.oc.sys) { s.oc.sys = null; s.oc.push = false; s.oc.bank = 0; }
    s.oc.vent = s.oc.heat > 0; s.con.used = true;
    return ok('Venting. Cooling ' + CON.vent + ' times faster.');
  }
  function setSwitch(s, id, on) {
    if (id !== 'night' && id !== 'alert') return no('No such switch.');
    s.con[id] = !!on; s.con.used = true;
    return ok(id === 'night' ? (on ? 'Night lights on. The crew rests faster.' : 'Night lights off.') : (on ? 'Red alert. Safer trips, a bit less loot.' : 'Red alert off.'));
  }
  function ping(s, rng) {
    rng = rng || defaultRng;
    if (!wsOpen(s)) return no('Not available yet.');
    if (s.clock < s.con.ping) return no('The sonar is recharging.');
    s.con.ping = s.clock + CON.ping; s.con.used = true;
    if (sigOpen(s) && !s.sig.cur && rng() < CON.pingSignal) { sigArrive(s); s.sig.next = 0; return ok('Ping! Something answered: a signal.'); }
    var n = rint(rng, CON.pingScrap[0], CON.pingScrap[1]); gain(s, 'scrap', n);
    return ok('Ping! Found ' + n + ' scrap.');
  }
  // The tuning dial: an easy way to read a passing signal. Same research, but only the colour game builds a streak.
  function dialSpot(n) { return 8 + (n * 37 + 13) % 85; }
  function dialStrength(s, v) { return s.sig.cur ? Math.max(0, 1 - Math.abs(v - dialSpot(s.sig.cur.n)) / 25) : 0; }
  function dialLocked(s, v) { return !!s.sig.cur && Math.abs(v - dialSpot(s.sig.cur.n)) <= CON.dialLock; }
  function dialLock(s, v) {
    if (!s.sig.cur) return no('Only static out there.');
    if (!dialLocked(s, v)) return no('Not tuned yet.');
    var p = sigPay(s), heard = hearThread(s, s.sig.cur); gain(s, 'research', p); s.sig.cur = null; s.con.used = true;
    return ok('Locked on. +' + p + ' research.' + heard);
  }
  // The intercom: the most useful next move, most urgent first. go = the tab it lives on.
  function advise(s) {
    function a(who, text, go) { return { who: who, text: text, go: go }; }
    var i, id;
    if (s.breach) return a('Vik', 'Hull is breached. Hold Repair, or use the patch kit.', 'orbit');
    if (overLv(s)) return a('Vik', 'The tides are beating the hull at this depth. Back off, or build a Tide Frame.', 'con');
    if (s.al.cur) return a('Vik', 'Alert at the ' + STATIONS[s.al.cur.sys].name + '. Answer it on its station.', 'con');
    for (i = 0; i < s.strand.length; i++) if (!s.strand[i].rescue) return a('Rook', CREW[s.strand[i].crew].name + ' is stranded. Send a rescue.', 'trips');
    if (s.ev.pending) return a('Vik', 'Something is drifting in. Tap the banner.', null);
    if (s.hull < 60) return a('Vik', 'Hull is at ' + Math.round(s.hull) + '%. Hold Repair, or back off a step.', 'con');
    if (s.ws.offer) return a('Flux', 'A Workshop part is waiting. Pick one.', 'ws');
    if (s.sig.cur) return a('Nix', 'A signal is waiting. Tune it in.', 'trips');
    if (s.bld.farm > 0 || s.bld.lab > 0) {      // v0.4.1.2: something actually wrong
      if ((s.res.supplies < DESTS.debris.cost.supplies || (s.hull < 100 && s.res.supplies < 1)) && s.res.energy >= buildingCost(s, 'farm') && rates(s).supplies < 1) return a('Vik', 'Supplies are running out. Build Hydroponics.', 'mods');
    }
    for (i = 0; i < BUILD_IDS.length; i++) if (buildCan(s, BUILD_IDS[i]).ok) return a('Pip', 'Enough salvage for ' + BUILD[BUILD_IDS[i]].name + '. Build it in Gear.', 'gear');
    for (i = 0; i < WS_IDS.length; i++) if (wsCanBuy(s, WS_IDS[i]).ok) return a('Flux', 'You can level up the ' + WS[WS_IDS[i]].name + ' in the Workshop.', 'ws');
    if (s.flags.deep && canPay(s, ringCost(s.obs.rings, s))) return a('Faculty', 'The next ring is affordable.', 'deep');
    if (s.flags.deep && !s.op.active) { var ids = OP_IDS.concat(['frontier']); for (i = 0; i < ids.length; i++) if (opCanStart(s, ids[i]).ok) return a('Faculty', 'The Faculty is free. Start an Open Problem.', 'deep'); }
    for (i = 0; i < UPGRADE_IDS.length; i++) { id = UPGRADE_IDS[i]; if (upgradeVisible(s, id) && canPay(s, UPGRADES[id].cost)) return a('Faculty', 'You can buy ' + UPGRADES[id].name + '.', 'mods'); }
    for (i = 0; i < XP_IDS.length; i++) if (xpCanStart(s, XP_IDS[i]).ok) return a('Faculty', 'An experiment can start: ' + XP[XP_IDS[i]].name + '.', 'mods');
    if (!s.bayBuilt && s.flags.signal && canPay(s, { energy: 100, supplies: 10 })) return a('Pip', 'Build the Launch Bay.', 'trips');
    if (s.bayBuilt && s.expeds.length < bayCap(s)) for (i = 0; i < CREW_IDS.length; i++) {
      id = CREW_IDS[i];
      if (crewHome(s, id) && s.crew[id].fatigue <= AUTO.tired && canPay(s, launchCost(s, 'debris', id))) return a('Pip', 'A rail is free and ' + CREW[id].name + ' is rested. Send a trip.', 'trips');
    }
    var best = null, cost = Infinity;
    BUILDING_IDS.forEach(function (b) { var c = buildingCost(s, b); if (s.bld[b] < 5 && c <= s.res.energy && c < cost) { cost = c; best = b; } });
    if (best) return a('Vik', 'Build a ' + BUILDINGS[best].name + '.', 'mods');
    return a('Vik', 'All good. Let it run for a bit.', null);
  }
  function migrateCon(s) {
    var c = s.con && typeof s.con === 'object' && !Array.isArray(s.con) ? s.con : {}, p = Number(c.ping);
    s.con = { night: c.night === true, alert: c.alert === true, ping: p > 0 && isFinite(p) ? Math.min(p, s.clock + CON.ping) : 0, used: c.used === true };
  }

  // v0.3.7.1 -> v0.3.8 save upgrade (schema v5): materials, Workshop and Overclock. Missing fields come from newState(); junk is repaired.
  function migrateV5(s, o) {
    var w = s.ws && typeof s.ws === 'object' && !Array.isArray(s.ws) ? s.ws : {}, lv = w.lv && typeof w.lv === 'object' ? w.lv : {};
    function int(x, hi) { x = Math.floor(Number(x)); return isFinite(x) && x > 0 ? Math.min(x, hi) : 0; }
    function good(p) { return !!p && !!PARTS[p.k] && isFinite(p.v) && (!PARTS[p.k].cStat || isFinite(p.c)); }
    var parts = (Array.isArray(w.parts) ? w.parts : []).filter(good).slice(-PART_MAX);
    var off = w.offer && WS[w.offer.line] && Array.isArray(w.offer.list) ? w.offer.list.filter(good) : [];
    s.ws = { lv: { scoop: int(lv.scoop, 2000), lens: int(lv.lens, 2000), core: int(lv.core, 2000) }, parts: parts, offer: off.length ? { line: w.offer.line, list: off } : null };
    var c = s.oc && typeof s.oc === 'object' ? s.oc : {}, heat = Number(c.heat);
    var unit = function (v) { v = Number(v); return isFinite(v) && v > 0 ? Math.min(v, 1) : 0; };
    s.oc = { sys: OC_SYS.indexOf(c.sys) >= 0 ? c.sys : null, heat: isFinite(heat) && heat > 0 ? Math.min(heat, OC.max) : 0, push: c.push === true, charge: unit(c.charge), bank: unit(c.bank), vent: c.vent === true && heat > 0 };
    ['res', 'total'].forEach(function (g) { ['scrap', 'lens'].forEach(function (k) { if (!isFinite(s[g][k]) || s[g][k] < 0) s[g][k] = 0; }); });
    if (o && o.gv && o.v === 4 && s.clock > 30 && !s.flags['whatsnew_0.3.8']) {
      s.flags['whatsnew_0.3.8'] = true;
      diary(s, 'the station has been updated to 0.3.8. there is a workshop now, trips bring back scrap and lens glass, and the exotic stuff is called strangelets. nothing you had was touched.', true);
    }
  }

  // v0.2.0 -> v0.3.0 save upgrade: add the Ring Observatory and Open Problems, repair anything odd, and leave one quiet note (no popup).
  function migrateV3(s, o) {
    var nd = newState();
    if (!s.obs || typeof s.obs !== 'object' || Array.isArray(s.obs)) s.obs = nd.obs;
    var n = Math.floor(Number(s.obs.rings));
    s.obs.rings = isFinite(n) && n > 0 ? Math.min(n, 5000) : 0;
    var lv = Array.isArray(s.obs.lv) ? s.obs.lv : [];
    s.obs.lv = [];
    for (var i = 0; i < s.obs.rings; i++) { var l = Math.floor(Number(lv[i])); s.obs.lv.push(isFinite(l) && l > 0 ? Math.min(l, 50) : 0); }
    if (!s.op || typeof s.op !== 'object' || Array.isArray(s.op)) s.op = nd.op;
    var solved = {};
    if (s.op.solved && typeof s.op.solved === 'object') for (var k in s.op.solved) if (OP[k] && s.op.solved[k]) solved[k] = true;
    for (var id in solved) { var bad = false; for (var x in solved) if (x !== id && OP[id].excl.indexOf(x) >= 0) bad = true; if (bad) delete solved[id]; }   // a save can not hold both sides of a choice
    s.op.solved = solved;
    var f = Math.floor(Number(s.op.frontier)); s.op.frontier = isFinite(f) && f > 0 ? Math.min(f, 5000) : 0;
    var a = s.op.active;
    if (!a || typeof a !== 'object' || (a.id !== 'frontier' && (!OP[a.id] || solved[a.id])) || !isFinite(a.start) || !isFinite(a.end)) s.op.active = null;
    else { a.end = Math.min(a.end, a.start + (a.id === 'frontier' ? FRONTIER.dur : OP[a.id].dur)); if (!(a.cut > 0 && isFinite(a.cut))) delete a.cut; }
    if (o && o.gv && (o.v || 0) < 3 && s.clock > 30 && !s.flags['whatsnew_0.3.0']) {
      s.flags['whatsnew_0.3.0'] = true;
      diary(s, 'the station has been updated to 0.3.0. there is a Deep tab now: rings to build around me, and problems for the Faculty. nothing you had was touched.', true);
    }
  }

  // v0.3.0 -> v0.3.1 save upgrade (schema v4): pin and settings. Missing fields come from newState(); junk is repaired.
  function migrateV4(s, o) {
    var d = defaultSettings(), set = s.set;
    if (!set || typeof set !== 'object' || Array.isArray(set)) set = {};
    var fold = set.fold && typeof set.fold === 'object' && !Array.isArray(set.fold) ? set.fold : {};
    s.set = {
      haptics: typeof set.haptics === 'boolean' ? set.haptics : d.haptics,
      hold: ['slow', 'normal', 'fast'].indexOf(set.hold) >= 0 ? set.hold : d.hold,
      lite: typeof set.lite === 'boolean' ? set.lite : d.lite,
      fmt: set.fmt === 'sci' ? 'sci' : 'short',
      qty: ['1', '10', 'max'].indexOf(set.qty) >= 0 ? set.qty : d.qty,
      tut: typeof set.tut === 'boolean' ? set.tut : d.tut,
      fold: { solved: fold.solved === true, tuned: fold.tuned === true }
    };
    var p = s.pin, good = null;
    if (p && typeof p === 'object') {
      if (p.k === 'ring') good = { k: 'ring' };
      else if (p.k === 'micro' && isFinite(p.id)) good = { k: 'micro', id: Math.floor(p.id) };
      else if (p.k === 'op' && typeof p.id === 'string') good = { k: 'op', id: p.id };
    }
    s.pin = good; pinGoal(s);
    if (o && o.gv && o.v === 3 && s.clock > 30 && !s.flags['whatsnew_0.3.1']) {
      s.flags['whatsnew_0.3.1'] = true;
      diary(s, 'the station has been updated to 0.3.1. hold a button and it keeps buying. there are settings in More. nothing you had was touched.', true);
    }
  }

  // v0.1.0 -> v0.2.0 save upgrade: fill the new sections, drop anything invalid, welcome the player once.
  function migrateV2(s, o) {
    var nd = newState();
    if (!s.flags || typeof s.flags !== 'object') s.flags = {};
    if (!s.ev || typeof s.ev !== 'object' || Array.isArray(s.ev)) s.ev = nd.ev;
    var ev = s.ev;
    if (!isFinite(ev.live) || ev.live < 0) ev.live = 0;
    if (!isFinite(ev.need) || ev.need < 60) ev.need = EVENT_FIRST_NEED;
    if (!ev.tally || typeof ev.tally !== 'object' || Array.isArray(ev.tally)) ev.tally = {};
    if (!Array.isArray(ev.picks)) ev.picks = [];
    ev.picks = ev.picks.filter(function (x) { return x && EVENTS[x.e]; }).slice(-40);
    if (!isFinite(ev.count)) ev.count = 0;
    if (!isFinite(ev.missed)) ev.missed = 0;
    if (!ev.pending || !EVENTS[ev.pending.id] || !isFinite(ev.pending.exp) || !isFinite(ev.pending.at)) ev.pending = null;
    if (!s.xp || typeof s.xp !== 'object' || Array.isArray(s.xp)) s.xp = nd.xp;
    var done = {};
    if (s.xp.done && typeof s.xp.done === 'object') for (var k in s.xp.done) if (XP[k] && s.xp.done[k]) done[k] = true;
    s.xp.done = done;
    var lv = {}, ol = s.xp.lv && typeof s.xp.lv === 'object' ? s.xp.lv : {};
    XP_IDS.forEach(function (id) { if (done[id] && ol[id] >= 1 && isFinite(ol[id])) lv[id] = Math.min(999, Math.floor(ol[id])); });
    s.xp.lv = lv;
    var seen = {};
    s.xp.active = (Array.isArray(s.xp.active) ? s.xp.active : []).filter(function (a) {
      if (!a || !XP[a.id] || seen[a.id] || !isFinite(a.start) || !isFinite(a.end)) return false;
      seen[a.id] = true; a.end = Math.min(a.end, a.start + xpBaseDur(s, a.id)); return true;
    });
  }

  function migrateAuto(s) {      // v0.3.8.4: new field, no schema bump; junk is repaired, anything odd ends up off
    var a = s.auto && typeof s.auto === 'object' && !Array.isArray(s.auto) ? s.auto : {};
    function clean(p) {
      if (!p || typeof p !== 'object' || !DESTS[p.dest] || !CREW[p.lead]) return null;
      var plan = { dest: p.dest, lead: p.lead, gear: {}, len: p.len >= 0 && p.len <= 3 && p.len % 1 === 0 ? p.len : 0 };
      GEAR_IDS.forEach(function (id) { if (p.gear && p.gear[id] === true) plan.gear[id] = true; });
      if (isRaw(p.gear)) plan.gear.raw = true;
      return plan;
    }
    var cap = bayCap(s), seen = {};
    var plans = (Array.isArray(a.plans) && a.plans.length ? a.plans : [a.plan]).slice(0, cap).map(function (p) {      // a.plan = v0.3.8.4, kept as rail 1
      var q = clean(p);
      if (!q || seen[q.lead]) return null;
      seen[q.lead] = true; return q;
    });
    s.auto = { on: a.on === true && plans.some(Boolean), plans: plans, reserve: AUTO.mult[a.reserve] ? a.reserve : 'safe', why: typeof a.why === 'string' ? a.why : '', last: typeof a.last === 'string' ? a.last : '' };
    var rl = a.relay && typeof a.relay === 'object' ? a.relay : {}, order = [];      // v0.5.0
    (Array.isArray(rl.order) ? rl.order : []).concat(CREW_IDS).forEach(function (id) { if (CREW[id] && CREW_IDS.indexOf(id) >= 0 && order.indexOf(id) < 0) order.push(id); });
    var ron = rl.on === true && !s.auto.on && plans.some(Boolean);
    s.auto.relay = { on: ron, order: order, i: rl.i >= 0 && rl.i < order.length && rl.i % 1 === 0 ? rl.i : 0, prev: ron && CREW[rl.prev] ? rl.prev : null, why: typeof rl.why === 'string' ? rl.why : '' };
    s.expeds.forEach(function (e) {
      var b = e.rb;
      if (b && !(b.h >= 0 && b.h <= RELAY.haulCap && b.tire > 0 && b.tire <= 1 && b.rest >= 0 && b.rest <= RELAY.rest)) delete e.rb;
    });
    // trips already out from an older save get a rail; the one matching a saved plan takes that plan's rail
    var used = {}, loose = [];
    s.expeds.forEach(function (e) { if (e.rail >= 0 && e.rail < cap && e.rail % 1 === 0 && !used[e.rail]) used[e.rail] = true; else { delete e.rail; loose.push(e); } });
    loose.forEach(function (e) { plans.forEach(function (p, i) { if (e.rail === undefined && p && p.lead === e.lead && !used[i]) { e.rail = i; used[i] = true; } }); });
    loose.forEach(function (e) { for (var i = 0; e.rail === undefined; i++) if (!used[i]) { e.rail = i; used[i] = true; } });
  }

  // ---------- simulation ----------
  function step(s, h, rng, live) {
    s.clock += h;
    var r = rates(s);
    ocTick(s, h, live !== false);
    gain(s, 'energy', r.energy * h);
    gain(s, 'research', r.research * h);
    gain(s, 'supplies', r.supplies * h);

    salTick(s, h);
    // hull. Away (app closed, or nobody has touched it for a while), the station backs itself out before a breach.
    var away = live === false || s.clock >= s.al.hot - ALERT.active + HULL.idle;
    if (away && overLv(s) && s.hull - r.drain * h <= HULL.backAt) {
      s.hull = Math.max(Math.min(s.hull, HULL.backAt), s.hull - r.drain * h); s.orbit = holdIndex(s);
      slog(s, 'hull', 'Tides past the hull rating. The station backed out to ' + ORBITS[s.orbit] + ' Rs.');
      diary(s, 'you were not looking and i was pulling hard. the station backed itself out. sensible of it.', true);
    } else s.hull -= r.drain * h;
    if (s.hull < 100 && s.res.supplies > 0) {
      var rep = Math.min(100 - s.hull, r.repair * h, s.res.supplies / 0.4);
      if (rep > 0) { s.hull += rep; s.res.supplies -= rep * 0.4; }
    }
    if (s.hull <= 0) {
      s.hull = 0;
      if (!s.breach) {
        s.breach = true;
        event(s, 'breach_' + s.nextId++, 'Hull breach', 'The hull gave out. Production is down to 30% until repairs reach 30 hull. Supplies fix it; back off the orbit to slow the tides.');
        slog(s, 'hull', 'Hull breach: tidal stress. Output at 30%.');
        diary(s, 'you flew too close and the station complained. it will mend. most things do.');
      }
    } else if (s.breach && s.hull >= 30) breachSealed(s);
    if (s.hull > 100) s.hull = 100;

    // fatigue
    for (var i = 0; i < CREW_IDS.length; i++) {
      var c = s.crew[CREW_IDS[i]];
      if (c.status === 'ready' && c.fatigue > 0) c.fatigue = Math.max(0, c.fatigue - h * 0.4 * (CREW_IDS[i] === 'vik' ? 1.3 : 1) * (s.con.night ? CON.nightRest : 1));
    }

    // expeditions
    for (var j = s.expeds.length - 1; j >= 0; j--) {
      var e = s.expeds[j];
      if (s.clock >= e.end) { s.expeds.splice(j, 1); resolveExpedition(s, e, rng); }
    }
    // rescues, radio, drift
    for (var k = s.strand.length - 1; k >= 0; k--) {
      var st = s.strand[k];
      if (!st) continue;
      if (st.rescue && s.clock >= st.rescue.end) { resolveRescue(s, st, rng); continue; }
      if (!findStrand(s, st.id)) continue;
      if (s.clock >= st.nextRadio && st.logs.length < 8) {
        var made = W.radioLog(s, st), log = { text: made.text, garbled: garble(made.text, st.id * 131 + st.radioN * 17, LONG.noise * (st.deep || 0)), decoded: false, at: s.clock };
        if (made.th !== undefined) log.th = made.th;
        if (made.wx) log.wx = made.wx;
        st.logs.push(log);
        st.radioN++; st.nextRadio = s.clock + RADIO_EVERY * (1 + LONG.radioSlow * (st.deep || 0));
      }
      if (!st.rescue && s.clock - st.since >= DRIFT_AFTER) {
        removeStrand(s, st);
        s.crew[st.crew].status = 'ready'; s.crew[st.crew].fatigue = 30;
        if (!st.quiet) event(s, 'drift_' + st.id, CREW[st.crew].name + ' drifted home', 'No rescue came in time. ' + CREW[st.crew].name + ' floated out of the shadow on their own, tired, with no relic. ' + RETURN_LINES[st.crew]);
        slog(s, 'back', CREW[st.crew].name + ' drifted home without a rescue.', st.crew);
        diary(s, 'i let ' + CREW[st.crew].name + ' go. i was not asked to. it was not generosity.');
      }
    }
    autoTick(s, live !== false);
    xpTick(s);
    opTick(s);
    sigTick(s);
    eventTick(s, h, rng, live !== false);
    alertTick(s, h, live !== false);
    triggers(s);
  }

  function triggers(s) {
    if (!s.flags.intro) { s.flags.intro = true; diary(s, 'a station arrived. i noticed. i notice everything that falls toward me; this one is falling slowly, on purpose.'); }
    if (!s.flags.signal && s.total.research >= 60) {
      s.flags.signal = true;
      event(s, 'signal', 'The Faculty: a signal', 'The labs found something in the noise: a repeating pattern from outside the disk. Someone, or something, is out there. You can build a Launch Bay (100 energy, 10 supplies) and send crew to look.');
      diary(s, 'you found the pattern. i hid nothing. it was just very far away.');
    }
    if (!s.flags.deep && s.total.research >= 4000 && s.total.exotic >= 5) {
      s.flags.deep = true;
      diary(s, 'the faculty has found a Deep tab. it has rings to build around me and problems to argue about. i have not been consulted on either.', true);
    }
    if (!s.flags.xpIntro && xpVisible(s, 'spin')) {
      s.flags.xpIntro = true;
      event(s, 'xp_intro', 'The Faculty: experiments', 'With a few labs running, the Faculty can now run timed experiments. They take real time, they keep running while the app is closed, and each one unlocks a bigger upgrade. Find them on the Station tab.');
      diary(s, 'the faculty has a clipboard now. i am the clipboard\'s whole subject.');
    }
  }

  // opts.offline: time spent with the app closed. Experiments and the clock run, random events do not.
  function advance(s, seconds, rng, opts) {
    rng = rng || defaultRng;
    var live = !(opts && opts.offline);
    var left = Math.max(0, seconds);
    while (left > 1e-9) {
      var h = Math.min(left, left > 20 ? 1 : 0.25);
      step(s, h, rng, live); left -= h;
    }
    sanitize(s);
  }

  function sanitize(s) {
    for (var k in s.res) { if (!isFinite(s.res[k]) || s.res[k] < 0) s.res[k] = Math.max(0, isFinite(s.res[k]) ? s.res[k] : 0); }
    if (!isFinite(s.hull)) s.hull = 100;
  }

  // ---------- save / load ----------
  function serialize(s) { return JSON.stringify(s); }
  function migrate(o) {
    var base = newState();
    if (!o || typeof o !== 'object') return base;
    var s = base;
    function merge(dst, src) {
      for (var k in src) {
        if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object' && !Array.isArray(dst[k])) merge(dst[k], src[k]);
        else dst[k] = src[k];
      }
    }
    merge(s, o);
    if (!s.tut || typeof s.tut !== 'object' || !s.tut.seen || typeof s.tut.seen !== 'object') s.tut = { seen: {} };
    s.v = VERSION; s.gv = GAME_VERSION;
    s.words = W.repair(s.words);
    CREW_IDS.forEach(function (id) { if (!s.crew[id]) s.crew[id] = { status: 'ready', fatigue: 0, trips: 0, bond: null, lines: 0 }; });
    if (!Array.isArray(s.queue)) s.queue = [];
    if (!Array.isArray(s.diary)) s.diary = [];
    s.log = (Array.isArray(s.log) ? s.log : []).filter(function (d) { return d && typeof d.text === 'string' && isFinite(d.t); }).slice(-250);
    s.log.forEach(function (d) { if (d.roll && !(typeof d.roll.k === 'string' && d.roll.n > 0 && d.roll.got && typeof d.roll.got === 'object')) delete d.roll; });
    s.log.forEach(function (d) { if (d.say && !(Array.isArray(d.say) && CREW[d.say[0]] && typeof d.say[1] === 'string')) delete d.say; });
    s.logN = s.logN > 0 && isFinite(s.logN) ? Math.floor(s.logN) : 0;
    s.logSeq = s.logSeq > 0 && isFinite(s.logSeq) ? Math.floor(s.logSeq) : 0;
    if (!Array.isArray(s.expeds)) s.expeds = [];
    if (!Array.isArray(s.strand)) s.strand = [];
    if (!Array.isArray(s.relics)) s.relics = [];
    if (!(s.op.streak > 0 && isFinite(s.op.streak))) delete s.op.streak; else s.op.streak = Math.floor(s.op.streak);
    if (s.orbit < 0 || s.orbit >= ORBITS.length) s.orbit = 0;
    migrateV2(s, o);
    migrateV3(s, o);
    migrateV4(s, o);
    if (!(o.set && typeof o.set.tut === 'boolean') && s.set) s.set.tut = false;   // a save from before the tutorial: already knows the game
    migrateV5(s, o);
    migrateAuto(s);
    migrateSig(s);
    migrateCon(s);
    migrateStations(s);
    migrateMeta(s);
    migrateSal(s, o);
    API.diveMigrate(s);
    if (!(o.v >= 7) && signalPending(s)) {      // already fallen before v0.4.1: this run gets one late twist pick (no challenge)
      s.meta.late = true;
      diary(s, 'a second signal is coming through, late, for this run. it is waiting on the deep tab.', true);
    }
    var om = o.mast && typeof o.mast === 'object' ? o.mast : null, mast = {};
    DEST_IDS.forEach(function (id) {      // v0.3.12.1: an older save is credited its past trips, up to the first level
      var v = Math.floor(Number(om ? om[id] : Math.min(LONG.need[1], (s.trips && s.trips[id]) || 0)));
      mast[id] = v > 0 && isFinite(v) ? v : 0;
    });
    s.mast = mast;
    s.expeds.forEach(function (e) {
      if (e.len !== undefined && !(e.len >= 0 && e.len <= 3 && e.len % 1 === 0)) e.len = 0;
      if (e.K !== undefined && !(e.K > 0 && isFinite(e.K))) delete e.K;
    });
    s.auto.plans.forEach(function (p) { if (p && !(p.len >= 0 && p.len <= 3 && p.len % 1 === 0)) p.len = 0; });
    s.expeds.forEach(function (e) {      // v0.3.12: junk beat cards are dropped, the trip itself is kept
      if (e.beats !== undefined && !(Array.isArray(e.beats) && e.beats.every(function (b) { return b && BEAT.types.ring.indexOf(b.type) >= 0 && isFinite(b.at) && (b.type !== 'path' || Array.isArray(b.lanes)); }))) delete e.beats;
    });
    sanitize(s);
    return s;
  }
  function deserialize(str) {
    try { return migrate(JSON.parse(str)); } catch (e) { return null; }
  }
  // Offline catch-up: wall = ms timestamp of last save. Returns report.
  function catchUp(s, nowMs, rng) {
    var elapsed = s.wall ? Math.max(0, (nowMs - s.wall) / 1000) : 0;
    var used = Math.min(elapsed, OFFLINE_CAP);
    var before = { energy: s.total.energy, research: s.total.research, supplies: s.total.supplies, exotic: s.total.exotic, qlen: s.queue.length };
    if (used > 1) advance(s, used, rng, { offline: true });
    var missed = W.awayLine(s, elapsed);
    if (missed) diary(s, missed);
    s.wall = nowMs;
    return { elapsed: elapsed, used: used, capped: elapsed > OFFLINE_CAP,
      energy: s.total.energy - before.energy, research: s.total.research - before.research,
      supplies: s.total.supplies - before.supplies, exotic: s.total.exotic - before.exotic,
      events: s.queue.length - before.qlen, afford: affordNow(s) };
  }
  function exportSave(s) { return btoaSafe(serialize(s)); }
  function importSave(str) {
    try { return migrate(JSON.parse(atobSafe(str.trim()))); } catch (e) { return null; }
  }
  function btoaSafe(t) {
    if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(t)));
    return Buffer.from(t, 'utf8').toString('base64');
  }
  function atobSafe(b) {
    if (typeof atob === 'function') return decodeURIComponent(escape(atob(b)));
    return Buffer.from(b, 'base64').toString('utf8');
  }

  var API = {
    TWIST: TWIST, TWIST_IDS: TWIST_IDS, CHAL: CHAL, CHAL_IDS: CHAL_IDS, CHAL_PAY: CHAL_PAY, signalPending: signalPending, signalOffer: signalOffer, rerollSignal: rerollSignal, pickSignal: pickSignal, dropChallenge: dropChallenge, leadBlock: leadBlock, kitsBanned: kitsBanned, noRepeat: noRepeat,
    FALL: FALL, ECHO: ECHO, ECHO_IDS: ECHO_IDS, echoCost: echoCost, buyEcho: buyEcho, fallShows: fallShows, fallWhy: fallWhy, echoGain: echoGain, fallIn: fallIn, keptPart: keptPart, carryOptions: carryOptions, carryPick: carryPick, pickKeep: pickKeep, pickCarry: pickCarry, ringPower: ringPower,
    PW: PW, POST: POST, STATIONS: STATIONS, STATION_IDS: STATION_IDS, ALERT: ALERT, pwMult: pwMult, posted: posted, stationMult: stationMult, movePower: movePower, evenPower: evenPower, postLead: postLead, touch: touch, alertPay: alertPay, answerAlert: answerAlert,
    BEAT: BEAT, beatOpen: beatOpen, beatsWaiting: beatsWaiting, beatQueue: beatQueue, beatSeq: beatSeq, beatCost: beatCost, beatMult: beatMult, beatRight: beatRight, beatPick: beatPick, findExped: findExped, beatLanes: beatLanes,
    LONG: LONG, destLevel: destLevel, orbitTime: orbitTime, tripDur: tripDur, payK: payK, tripExtra: tripExtra, tripCost: tripCost, beatTimes: beatTimes,
    CON: CON, repairCost: repairCost, handRepair: handRepair, vent: vent, setSwitch: setSwitch, ping: ping, dialSpot: dialSpot, dialStrength: dialStrength, dialLocked: dialLocked, dialLock: dialLock, advise: advise,
    VERSION: VERSION, GAME_VERSION: GAME_VERSION, OFFLINE_CAP: OFFLINE_CAP, DILATION_RATIO: DILATION_RATIO,
    CREW: CREW, CREW_IDS: CREW_IDS, BUILDINGS: BUILDINGS, BUILDING_IDS: BUILDING_IDS, UPGRADES: UPGRADES, UPGRADE_IDS: UPGRADE_IDS,
    ORBITS: ORBITS, DESTS: DESTS, DEST_IDS: DEST_IDS, GEAR: GEAR, RESCUE: RESCUE, HAUL: HAUL, HULLKIT: HULLKIT, output: output, minutesOf: minutesOf, payScale: payScale, rescueCost: rescueCost, rescueHaul: rescueHaul, hullKitCost: hullKitCost, hullKitCan: hullKitCan, useHullKit: useHullKit, RESCUE_IDS: RESCUE_IDS, RELICS: RELICS, DRIFT_AFTER: DRIFT_AFTER,
    newState: newState, advance: advance, step: step, rates: rates, dilation: dilation, stress: stress, yieldMult: yieldMult, radius: radius,
    buildingCost: buildingCost, milestoneMult: milestoneMult, milestoneNext: milestoneNext, milestonesHit: milestonesHit, moduleRate: moduleRate, orbitCost: orbitCost, canPay: canPay, upgradeVisible: upgradeVisible, upgradeReqMet: upgradeReqMet,
    KIT_IDS: KIT_IDS, RAW: RAW, isRaw: isRaw, rawPay: rawPay,
    destUnlocked: destUnlocked, launchCost: launchCost, gearCost: gearCost, addCost: addCost, tripRisk: tripRisk, riskUnknown: riskUnknown,
    rescueRisk: rescueRisk, findStrand: findStrand, decodeCost: decodeCost, crewRisk: crewRisk, bayCap: bayCap, RAIL: RAIL, crewHome: crewHome,
    tripLoot: tripLoot, scoop: scoop, buy: buy, buyUpgrade: buyUpgrade, orbitCloser: orbitCloser, orbitBack: orbitBack, buildBay: buildBay,
    launch: launch, launchAll: launchAll, railRows: railRows, AUTO: AUTO, autoCheck: autoCheck, autoReserve: autoReserve, setAuto: setAuto, hasPlan: hasPlan, setReserve: setReserve, RELAY: RELAY, setRelay: setRelay, moveRelay: moveRelay, relayCheck: relayCheck, relayBonus: relayBonus, relaySkip: relaySkip, startRescue: startRescue, decode: decode, decodeSeq: decodeSeq, decodePlay: decodePlay, DECODE: DECODE, STREAK: STREAK, petCats: petCats,
    serialize: serialize, deserialize: deserialize, migrate: migrate, catchUp: catchUp, exportSave: exportSave, importSave: importSave,
    diary: diary, words: W,
    SPARE: SPARE, SPARE_IDS: SPARE_IDS, SAL: SAL, BUILD: BUILD, BUILD_IDS: BUILD_IDS, HULL: HULL, newSal: newSal, built: built, needsBuild: needsBuild, allowGear: allowGear, slotCount: slotCount, slotDur: slotDur,
    buildCost: buildCost, buildCan: buildCan, buildGear: buildGear, toggleSlot: toggleSlot, trackTarget: trackTarget, setTrack: setTrack, spareOf: spareOf,
    frameLv: frameLv, overLv: overLv, holdIndex: holdIndex, forecast: forecast, unlockText: unlockText,
    WS: WS, WS_IDS: WS_IDS, PARTS: PARTS, PART_IDS: PART_IDS, SETS: SETS, SET_SIZE: SET_SIZE, OC: OC, OC_SYS: OC_SYS, GEAR_IDS: GEAR_IDS, resName: resName, STAT_NAMES: STAT_NAMES,
    partFx: partFx, partText: partText, wsOpen: wsOpen, wsLineOpen: wsLineOpen, wsCost: wsCost, wsBonus: wsBonus, wsCanBuy: wsCanBuy, wsBuy: wsBuy, wsPick: wsPick,
    ocCost: ocCost, ocCanStart: ocCanStart, ocStart: ocStart, ocStop: ocStop, ocPush: ocPush, crank: crank, ocLeft: ocLeft, orbitPath: orbitPath, ratesAt: ratesAt, orbitTo: orbitTo, kitCost: kitCost, matMult: matMult,
    XP: XP, XP_IDS: XP_IDS, EVENTS: EVENTS, EVENT_IDS: EVENT_IDS, EVENT_GAP: EVENT_GAP, EVENT_EXPIRE: EVENT_EXPIRE, HULL_FLOOR: HULL_FLOOR, TALLY_LINES: TALLY_LINES,
    eventChoices: eventChoices, chooseEvent: chooseEvent, fireEvent: fireEvent,
    RING: RING, OP: OP, OP_IDS: OP_IDS, FRONTIER: FRONTIER, BIG: BIG,
    ringKind: ringKind, ringName: ringName, ringCost: ringCost, ringPoints: ringPoints, ringMults: ringMults, softPts: softPts, microMax: microMax, microCost: microCost,
    deepOpen: deepOpen, buildRing: buildRing, buyMicro: buyMicro,
    buyQty: buyQty, buildingCostN: buildingCostN, maxBuyable: maxBuyable, qtyOf: qtyOf, tuneAll: tuneAll, deepReady: deepReady, pinGoal: pinGoal, setPin: setPin, affordNow: affordNow, defaultSettings: defaultSettings,
    perk: perk, opCost: opCost, opDuration: opDuration, opStatus: opStatus, opClosedBy: opClosedBy, opCanStart: opCanStart, startProblem: startProblem, opProgress: opProgress, opSolvedCount: opSolvedCount,
    startExperiment: startExperiment, SIG: SIG, sigOpen: sigOpen, sigPay: sigPay, sigListen: sigListen, XPL: XPL, xpLv: xpLv, xpTier: xpTier, xpCost: xpCost, xpBonus: xpBonus, xpBonusAt: xpBonusAt, xpBaseDur: xpBaseDur, xpCanStart: xpCanStart, xpVisible: xpVisible, xpRunning: xpRunning, xpDuration: xpDuration, xpCap: xpCap, xpProgress: xpProgress
  };
  DIVE(API, { ok: ok, no: no, mix: mix, slog: slog });
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.EH = API;
})(typeof self !== 'undefined' ? self : this);
