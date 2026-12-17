/* Event Horizon - engine (pure logic, no DOM). Runs in browser and Node tests.
 * All time is "station clock" seconds stored in state.clock, so offline catch-up
 * and tests are deterministic: advance(state, seconds, rng). */
(function (root) {
  'use strict';

  var VERSION = 2;                  // save schema (storage key stays eh_save_v1; migrate() upgrades old saves)
  var GAME_VERSION = '0.2.0';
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
    skirtmap:  { name: 'Skirt Charts',             cost: { research: 3000, exotic: 12 }, req: 'xp:pulse',  fx: 'The Skirt: risk -8%, exotic loot x1.5.', blurb: 'A map of the pulse, drawn by people who were not there.' }
  };
  var UPGRADE_IDS = ['sails', 'lens', 'farmvault', 'shield', 'hawking', 'nano', 'gyro', 'penrose', 'bay2', 'ergo', 'ringrelay', 'cryo', 'greenhouse', 'skirtmap'];

  // Orbit radii in Schwarzschild radii. Index 0 = start, higher = closer.
  var ORBITS = [30, 24, 19, 15, 12, 10, 8, 6.5, 5, 4, 3.2, 2.6, 2.1, 1.7];

  var DESTS = {
    debris: { name: 'Debris Field',      desc: 'Old wreckage circling at a safe distance.', dur: 25, risk: 0.05, cost: { supplies: 5,  energy: 20  }, lootSupplies: [8, 14],  lootExotic: [0, 1, 0.25], lootResearch: [0, 0],   unlock: 'bay' },
    ring:   { name: 'Photon Ring Survey', desc: 'Skim where light itself orbits the hole.',   dur: 60, risk: 0.15, cost: { supplies: 12, energy: 60  }, lootSupplies: [10, 16], lootExotic: [2, 3, 1],    lootResearch: [15, 25], unlock: 'debris1' },
    skirt:  { name: 'The Skirt',          desc: 'The edge of the event horizon. Something is signaling.', dur: 90, risk: 0.30, cost: { supplies: 20, energy: 120 }, lootSupplies: [5, 10],  lootExotic: [5, 8, 1],    lootResearch: [40, 70], unlock: 'ring1' }
  };
  var DEST_IDS = ['debris', 'ring', 'skirt'];

  var GEAR = {
    tether: { name: 'Tether line',  cost: { supplies: 10 }, risk: -0.10, desc: 'A line back to the station. -10% risk.' },
    shield: { name: 'Rad shielding', cost: { exotic: 1 },   risk: -0.08, desc: 'Exotic-matter plating. -8% risk.' }
  };

  var RESCUE = {
    tether: { name: 'Tether Haul',  dur: 60, risk: 0.05, cost: { supplies: 12 },              desc: 'Slow and steady. Lowest risk.' },
    probe:  { name: 'Rescue Probe', dur: 30, risk: 0.15, cost: { supplies: 8, exotic: 2 },    desc: 'A fast probe on a tow cable.' },
    dive:   { name: 'Dive',         dur: 15, risk: 0.40, cost: { energy: 80 },                desc: 'Bold and quick. If it fails, the rescuer is stranded too.' }
  };
  var RESCUE_IDS = ['tether', 'probe', 'dive'];

  var DRIFT_AFTER = 1200;           // stranded crew drift free after this many seconds, no relic
  var RADIO_EVERY = 20;
  var RADIO_POOL = [
    'can... see the ring... from inside. very... bright. anchor is... at the second arc.',
    '...clock running... slow? my watch says... minutes. how long... out there?',
    'signal is... red. everything is... red. tether works... if you come... from the arc side.',
    '...not hurt. suit holding. the probe... would need... a clean line to me.',
    'tell the... cats... i am fine. the dive... is bold. do not... if you can wait.',
    '...hear it... the hole... humming. low. steady. like a... ship engine.'
  ];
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
  };
  var XP_IDS = ['spin', 'shadow', 'hawk', 'tidal', 'pulse'];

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
        { id: 'salvage', label: 'Send Pip to salvage it', desc: 'Costs 6 supplies. Pip comes back tired. It might bite back.', cost: { supplies: 6 }, tag: 'take', needs: crewReady('pip'),
          run: function (s, rng) {
            tire(s, 'pip', 12);
            if (rng() < 0.7) {
              var g = grant(s, { supplies: rint(rng, 14, 22), exotic: rng() < 0.5 ? 1 : 2, research: 12 });
              return { title: 'Wreck: salvaged', text: 'Pip cut into the wreck and came back with the reactor core still warm. ' + g + '.', diary: 'you took a dead ship apart and kept the pieces. it was already falling. i was not offended.' };
            }
            var lost = hit(s, 10), g2 = grant(s, { supplies: 6 });
            return { title: 'Wreck: it bit back', text: 'The wreck was rigged with something old and angry. Pip is fine, and furious. ' + g2 + (lost ? '. Hull -' + lost + '%.' : '.'), diary: 'the wreck bit back. i enjoyed that more than i should say. pip did not.' };
          } },
        { id: 'scan', label: 'Scan it from here', desc: 'Costs 15 energy. Safe. A few readings for the Faculty.', cost: { energy: 15 }, tag: 'study',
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
        { id: 'shields', label: 'Spin up the shields', desc: 'Costs 25 energy. No damage.', cost: { energy: 25 }, tag: 'careful',
          run: function (s, rng) { return { title: 'Swarm: shielded', text: 'The shields hummed and the grit pinged off like hail on a tin roof. No damage.', diary: 'you spent power to keep a few grains off the hull. the grains were not grateful. grains rarely are.' }; } },
        { id: 'brace', label: 'Have Vik brace the hull', desc: 'Costs 8 supplies. Usually fine.', cost: { supplies: 8 }, tag: 'help', needs: crewReady('vik'),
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
        { id: 'trade', label: 'Trade 2 exotic', desc: 'Costs 2 exotic. You get supplies and a tank of energy.', cost: { exotic: 2 }, tag: 'take',
          run: function (s, rng) {
            var g = grant(s, { supplies: 40, energy: sc(s, 'energy', 300, 200) });
            return { title: 'Trader: deal', text: 'The drone weighed the exotic matter for a long time and paid fairly. ' + g + '.', diary: 'you traded with a ghost and came out ahead. i have been trading with ghosts for a long time. nobody has come out ahead.' };
          } },
        { id: 'haggle', label: 'Haggle (1 exotic)', desc: 'Costs 1 exotic. Might pay off big. Might not.', cost: { exotic: 1 }, tag: 'bold',
          run: function (s, rng) {
            if (rng() < 0.45) { var g = grant(s, { exotic: 3, supplies: 20 }); return { title: 'Trader: haggled', text: 'The drone, confused, paid triple. ' + g + '.', diary: 'you haggled with a machine that does not know what money is. it paid triple. i am a little proud.' }; }
            return { title: 'Trader: no deal', text: 'The drone did not understand the offer and kept the exotic. Nobody is hurt.', diary: 'you haggled and lost. the drone drifted off with your exotic and a very clear conscience.' };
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
        { id: 'listen', label: 'Listen closely', desc: 'Costs 10 research. Learn what you can.', cost: { research: 10 }, tag: 'study',
          run: function (s, rng) {
            var g = grant(s, { research: sc(s, 'research', 150, 60) });
            return { title: 'Voice: logged', text: 'The voice never asked for anything. The Faculty logged every syllable. ' + g + '.', diary: 'you listened. it asked nothing. i find that more unsettling than a demand.' };
          } },
        { id: 'answer', label: 'Answer it', desc: 'Costs 20 energy. Might get an answer back.', cost: { energy: 20 }, tag: 'bold',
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

  // ---------- helpers ----------
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function defaultRng() { return Math.random(); }
  function rint(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }
  function has(s, id) { return !!s.upg[id]; }

  function newState() {
    var crew = {};
    CREW_IDS.forEach(function (id) { crew[id] = { status: 'ready', fatigue: 0, trips: 0, bond: null, lines: 0 }; });
    return {
      v: VERSION, gv: GAME_VERSION,
      clock: 0, wall: 0, created: 0,
      res: { energy: 10, research: 0, supplies: 0, exotic: 0 },
      total: { energy: 0, research: 0, supplies: 0, exotic: 0 },
      bld: { collector: 0, lab: 0, farm: 0 },
      upg: {}, relics: [],
      orbit: 0, hull: 100, breach: false,
      bayBuilt: false,
      crew: crew,
      expeds: [],          // {id, dest, lead, start, end, tether, shield}
      strand: [],          // {id, crew, since, dest, logs:[{text,garbled,decoded,at}], nextRadio, rescue:null}
      trips: { debris: 0, ring: 0, skirt: 0 },
      rescues: 0, nextId: 1,
      flags: {}, queue: [], diary: [],
      cats: { pets: 0 },
      meta: { runs: 0, echoes: [] },    // hooks for prestige (Nix) and echoes later
      ev: { live: 0, need: EVENT_FIRST_NEED, pending: null, last: null, count: 0, missed: 0, tally: {}, picks: [] },   // random events
      xp: { active: [], done: {} }      // Faculty experiments
    };
  }

  // ---------- diary (the hole's voice) ----------
  function diary(s, text) {
    s.diary.push({ t: s.clock, text: text });
    if (s.diary.length > 250) s.diary.splice(0, s.diary.length - 250);
  }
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
  function bayCap(s) { return has(s, 'bay2') ? 2 : 1; }

  function rates(s) {
    var y = yieldMult(s);
    var pen = s.breach ? 0.3 : 1;
    var em = (has(s, 'sails') ? 1.5 : 1) * (has(s, 'hawking') ? 2 : 1) * (has(s, 'penrose') ? 2 : 1) * (has(s, 'ergo') ? 1.75 : 1) * relicMult(s, 'energy');
    var rm = (has(s, 'lens') ? 1.5 : 1) * (has(s, 'ringrelay') ? 2 : 1) * relicMult(s, 'research');
    var sm = (has(s, 'farmvault') ? 2 : 1) * (has(s, 'greenhouse') ? 2 : 1) * relicMult(s, 'supplies');
    var vikHome = crewHome(s, 'vik');
    var drain = stress(radius(s)) * (has(s, 'shield') ? 0.5 : 1) * (has(s, 'cryo') ? 0.75 : 1);
    var repair = (0.05 + (vikHome ? 0.03 : 0)) * (has(s, 'nano') ? 2 : 1) * (has(s, 'cryo') ? 1.5 : 1);
    return {
      energy: s.bld.collector * BUILDINGS.collector.rate * em * y * pen,
      research: s.bld.lab * BUILDINGS.lab.rate * rm * y * pen,
      supplies: s.bld.farm * BUILDINGS.farm.rate * sm * y * pen,
      yield: y, dil: dilation(radius(s)), drain: drain, repair: repair, radius: radius(s)
    };
  }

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
    if (u === 'debris1') return s.bayBuilt && s.trips.debris >= 1;
    if (u === 'ring1') return s.bayBuilt && s.trips.ring >= 1;
    return false;
  }

  // ---------- expedition math ----------
  function launchCost(s, dest, lead) {
    var d = DESTS[dest], c = {};
    for (var k in d.cost) c[k] = d.cost[k];
    if (lead && c.energy) c.energy = Math.ceil(c.energy * CREW[lead].energyCost);
    return c;
  }
  function gearCost(gear) {
    var c = {};
    if (gear && gear.tether) for (var k in GEAR.tether.cost) c[k] = (c[k] || 0) + GEAR.tether.cost[k];
    if (gear && gear.shield) for (var k2 in GEAR.shield.cost) c[k2] = (c[k2] || 0) + GEAR.shield.cost[k2];
    return c;
  }
  function addCost(a, b) { var c = {}, k; for (k in a) c[k] = a[k]; for (k in b) c[k] = (c[k] || 0) + b[k]; return c; }

  function crewRisk(s, id) {      // personal risk modifier (skill, fatigue, bond, traits)
    var c = s.crew[id], m = CREW[id].risk;
    m -= Math.min(0.08, c.trips * 0.004);
    m += c.fatigue * 0.0015;
    if (c.bond) m -= 0.05;
    m += relicRisk(s);
    return m;
  }
  function tripRisk(s, dest, lead, gear) {
    var r = DESTS[dest].risk + crewRisk(s, lead);
    if (dest === 'skirt' && has(s, 'skirtmap')) r -= 0.08;
    if (gear && gear.tether) r += GEAR.tether.risk;
    if (gear && gear.shield) r += GEAR.shield.risk;
    return clamp(r, 0.02, 0.85);
  }
  function riskUnknown(s, dest) { return dest === 'skirt' && !s.flags.firstStrand; }

  function rescueRisk(s, strandId, rescuer, method) {
    var st = findStrand(s, strandId);
    var r = RESCUE[method].risk + crewRisk(s, rescuer);
    r -= Math.min(0.18, (st ? st.logs.filter(function (l) { return l.decoded; }).length : 0) * 0.06);
    return clamp(r, 0.02, 0.85);
  }
  function findStrand(s, id) { for (var i = 0; i < s.strand.length; i++) if (s.strand[i].id === id) return s.strand[i]; return null; }
  function decodeCost(s) { return 5; }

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
  function buildBay(s) {
    var cost = { energy: 100, supplies: 10 };
    if (!s.flags.signal) return no('No reason to build one yet.');
    if (s.bayBuilt) return no('Already built.');
    if (!canPay(s, cost)) return no('Not enough resources.');
    pay(s, cost); s.bayBuilt = true;
    diary(s, 'a door opened on the station. i have never been looked at on purpose before.');
    return ok('Launch Bay built.');
  }
  function activeCount(s) { return s.expeds.length; }

  function launch(s, dest, lead, gear) {
    gear = gear || {};
    var d = DESTS[dest];
    if (!d || !s.bayBuilt) return no('No launch bay.');
    if (!destUnlocked(s, dest)) return no('Destination locked.');
    if (!CREW[lead] || !crewHome(s, lead)) return no('That crew member is not available.');
    if (activeCount(s) >= bayCap(s)) return no('Launch rail is busy.');
    var cost = addCost(launchCost(s, dest, lead), gearCost(gear));
    if (!canPay(s, cost)) return no('Not enough resources.');
    pay(s, cost);
    s.crew[lead].status = 'away';
    s.expeds.push({ id: s.nextId++, dest: dest, lead: lead, start: s.clock, end: s.clock + d.dur, tether: !!gear.tether, shield: !!gear.shield });
    if (!s.flags.firstLaunch) { s.flags.firstLaunch = true; diary(s, 'first launch. ' + CREW[lead].name + ' went out. i watched. i always watch.'); }
    return ok(CREW[lead].name + ' launched to ' + d.name + '.');
  }

  function resolveExpedition(s, e, rng) {
    var d = DESTS[e.dest], c = s.crew[e.lead], name = CREW[e.lead].name;
    c.trips++; c.fatigue = clamp(c.fatigue + 22, 0, 100);
    var gear = { tether: e.tether, shield: e.shield };
    var forced = riskUnknown(s, e.dest);
    var risk = tripRisk(s, e.dest, e.lead, gear);
    var fail = forced || rng() < risk;
    var loot = CREW[e.lead].loot;
    var mult = fail ? 0.35 : 1;
    var sup = Math.round(rint(rng, d.lootSupplies[0], d.lootSupplies[1]) * loot * mult);
    var exo = 0;
    if (d.lootExotic[1] > 0) {
      var chance = d.lootExotic[2];
      if (chance >= 1 || rng() < chance) exo = Math.round(rint(rng, d.lootExotic[0], d.lootExotic[1]) * loot * (fail ? 0.35 : 1));
      if (!fail && exo === 0 && chance >= 1) exo = d.lootExotic[0];
    }
    if (e.dest === 'skirt' && has(s, 'skirtmap') && exo) exo = Math.round(exo * 1.5);
    var res = d.lootResearch[1] > 0 ? Math.round(rint(rng, d.lootResearch[0], d.lootResearch[1]) * mult) : 0;
    gain(s, 'supplies', sup); if (exo) gain(s, 'exotic', exo); if (res) gain(s, 'research', res);
    var parts = [];
    if (sup) parts.push('+' + sup + ' supplies');
    if (exo) parts.push('+' + exo + ' exotic');
    if (res) parts.push('+' + res + ' research');
    var summary = parts.join(', ') || 'nothing';

    if (!fail) {
      s.trips[e.dest]++;
      c.status = 'ready';
      event(s, 'ret_' + e.id, name + ' is back', d.name + ' done. ' + summary + '.');
      diary(s, name + ' came back from the ' + d.name.toLowerCase() + '. ' + (e.dest === 'debris' ? 'you are all very gentle with the small things.' : 'closer than before. i noticed.'));
      if (e.dest === 'debris' && s.trips.debris === 1) {
        event(s, 'photon_ring', 'The Faculty: new target', 'Debris recovered. The Photon Ring Survey is now open: more exotic matter, and real data.');
      }
      if (e.dest === 'ring' && s.trips.ring === 1) {
        s.flags.skirtSignal = true;
        event(s, 'skirt_signal', 'The Faculty: a signal at the Skirt', 'The ring data has a repeating pulse coming from the very edge of the horizon. Horizon cannot model what is out there. The Skirt is now open. Rook says: "Noting for the record that I said be careful."');
        diary(s, 'someone is knocking on me from the inside. i did not know that was possible.');
      }
    } else {
      var firstTime = !s.flags.firstStrand;
      s.trips[e.dest]++;
      strandCrew(s, e.lead, e.dest, rng);
      if (firstTime) {
        s.flags.firstStrand = true;
        event(s, 'first_strand', name + ' is stranded', 'The Skirt grabbed them. Their signal is red and slow: minutes for them, hours for us. You can send a rescue from the Expeditions tab. Decode the radio logs to lower the rescue risk. If nobody can reach them, they will drift free on their own, much later.');
        diary(s, 'i held ' + name + ' for a moment. i did not mean anything by it. you are making that face. i can feel it.');
      } else {
        event(s, 'strand_' + e.id, name + ' is stranded', d.name + ' went wrong. ' + summary + ' recovered. Send a rescue.');
        diary(s, name + ' got caught again. you keep sending them to me. i keep catching them. we are in a pattern.');
      }
    }
  }

  function strandCrew(s, id, dest, rng) {
    s.crew[id].status = 'stranded';
    s.strand.push({ id: s.nextId++, crew: id, since: s.clock, dest: dest, logs: [], nextRadio: s.clock + 8, rescue: null, radioN: 0 });
  }

  function garble(text, seed) {
    var out = '', x = seed >>> 0 || 7;
    for (var i = 0; i < text.length; i++) {
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      var ch = text[i], r = (x >>> 8) % 100;
      if (ch === ' ') out += ' ';
      else if (r < 22) out += '▒';
      else if (r < 34) out += '.';
      else if (r < 40) out += ch + ch;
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
    if (!canPay(s, m.cost)) return no('Not enough resources.');
    pay(s, m.cost);
    s.crew[rescuer].status = 'away';
    st.rescue = { rescuer: rescuer, method: method, start: s.clock, end: s.clock + m.dur, risk: rescueRisk(s, strandId, rescuer, method) };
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
      event(s, 'rescued_' + st.id, name + ' is home', rname + ' brought ' + name + ' back. For them: ~' + theirs + ' min. For us: ~' + ours + ' min.\n\n' + RETURN_LINES[st.crew] + '\n\nThey carried back a relic: ' + relic.name + ' (' + relic.fx + ')\nBond: ' + name + ' and ' + rname + ' now trust each other (-5% risk for ' + name + ').');
      diary(s, 'you got ' + name + ' back. ' + rname + ' went in after them. i have decided that is a thing i will remember.');
      if (!s.flags.firstRescue) { s.flags.firstRescue = true; diary(s, 'first rescue. i have kept almost nothing before. i kept this.'); }
      return true;
    }
    // failure
    if (r.method === 'dive') {
      s.crew[r.rescuer].status = 'stranded';
      s.strand.push({ id: s.nextId++, crew: r.rescuer, since: s.clock, dest: 'skirt', logs: [], nextRadio: s.clock + 8, rescue: null, radioN: 0 });
      event(s, 'dive_fail_' + st.id, rname + ' is stranded too', 'The dive failed. ' + rname + ' is now out there with ' + name + '. Someone else will have to go.');
      diary(s, 'two of them now. i am not trying to collect them. it only looks that way.');
    } else {
      s.crew[r.rescuer].status = 'ready';
      s.crew[r.rescuer].fatigue = clamp(s.crew[r.rescuer].fatigue + 15, 0, 100);
      event(s, 'resc_fail_' + st.id, 'Rescue failed', rname + ' made it back, shaken. ' + name + ' is still out there. Try again (decoded logs lower the risk).');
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
    return ok('Decoded.');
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
    ['energy', 'research', 'supplies', 'exotic'].forEach(function (k) { if (g[k] > 0) { gain(s, k, g[k]); parts.push('+' + g[k] + ' ' + k); } });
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
  function eventChoices(s) {
    var p = s.ev.pending, d = p && EVENTS[p.id];
    if (!d) return [];
    return d.choices.map(function (c) {
      var why = c.needs ? c.needs(s) : null, afford = canPay(s, c.cost);
      return { id: c.id, label: c.label, desc: c.desc, cost: c.cost, tag: c.tag, free: !Object.keys(c.cost).length && !c.needs,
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
    if (!canPay(s, c.cost)) return no('Not enough resources.');
    pay(s, c.cost);
    var out = c.run(s, rng);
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
    }
    return false;
  }
  function xpVisible(s, id) { return !s.xp.done[id] && !xpRunning(s, id) && xpReqMet(s, id); }
  function xpCap(s) { return 1 + (s.bld.lab >= 10 ? 1 : 0); }
  function xpDuration(s, id) { return Math.max(60, Math.round(XP[id].dur / (1 + 0.04 * Math.min(12, s.bld.lab)))); }
  function xpCanStart(s, id) {
    var x = XP[id];
    if (!x) return no('Unknown experiment.');
    if (s.xp.done[id]) return no('Already finished.');
    if (xpRunning(s, id)) return no('Already running.');
    if (!xpReqMet(s, id)) return no('Not available yet.');
    if (s.xp.active.length >= xpCap(s)) return no('The Faculty is already busy.');
    if (!canPay(s, x.cost)) return no('Not enough resources.');
    return ok();
  }
  function startExperiment(s, id) {
    var c = xpCanStart(s, id);
    if (!c.ok) return c;
    pay(s, XP[id].cost);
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
      s.xp.done[a.id] = true;
      event(s, 'xp_' + a.id, 'The Faculty: ' + x.name, x.result + '\n\nNew idea on the Faculty board: ' + UPGRADES[x.unlock].name + '.');
      diary(s, x.diary);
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
    var seen = {};
    s.xp.active = (Array.isArray(s.xp.active) ? s.xp.active : []).filter(function (a) {
      if (!a || !XP[a.id] || done[a.id] || seen[a.id] || !isFinite(a.start) || !isFinite(a.end)) return false;
      seen[a.id] = true; a.end = Math.min(a.end, a.start + XP[a.id].dur); return true;
    });
    if (o && o.gv && o.gv !== GAME_VERSION && s.clock > 30) {
      var id = 'whatsnew_' + GAME_VERSION;
      if (!s.queue.some(function (q) { return q && q.id === id; })) {
        s.queue.push({ id: id, title: 'Event Horizon v' + GAME_VERSION, body: 'Your save is untouched. New in this version:\n\n\u2022 The scene is alive: bent light over the hole, a brighter side of the disk, station modules, probe trails and tethers, stranded crew that redden, sparks, and the cats in a window.\n\n\u2022 Rare events with a choice. They only appear while you are playing and never punish you for being away.\n\n\u2022 Faculty experiments: timed projects that keep running while the app is closed and unlock bigger upgrades.' });
      }
    }
  }

  // ---------- simulation ----------
  function step(s, h, rng, live) {
    s.clock += h;
    var r = rates(s);
    gain(s, 'energy', r.energy * h);
    gain(s, 'research', r.research * h);
    gain(s, 'supplies', r.supplies * h);

    // hull
    s.hull -= r.drain * h;
    if (s.hull < 100 && s.res.supplies > 0) {
      var rep = Math.min(100 - s.hull, r.repair * h, s.res.supplies / 0.4);
      if (rep > 0) { s.hull += rep; s.res.supplies -= rep * 0.4; }
    }
    if (s.hull <= 0) {
      s.hull = 0;
      if (!s.breach) {
        s.breach = true;
        event(s, 'breach_' + s.nextId++, 'Hull breach', 'The hull gave out. Production is down to 30% until repairs reach 30 hull. Supplies fix it; back off the orbit to slow the tides.');
        diary(s, 'you flew too close and the station complained. it will mend. most things do.');
      }
    } else if (s.breach && s.hull >= 30) { s.breach = false; diary(s, 'the breach is sealed. the station breathes again.'); }
    if (s.hull > 100) s.hull = 100;

    // fatigue
    for (var i = 0; i < CREW_IDS.length; i++) {
      var c = s.crew[CREW_IDS[i]];
      if (c.status === 'ready' && c.fatigue > 0) c.fatigue = Math.max(0, c.fatigue - h * 0.4 * (CREW_IDS[i] === 'vik' ? 1.3 : 1));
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
        var text = RADIO_POOL[(st.radioN + st.id) % RADIO_POOL.length];
        st.logs.push({ text: text, garbled: garble(text, st.id * 131 + st.radioN * 17), decoded: false, at: s.clock });
        st.radioN++; st.nextRadio = s.clock + RADIO_EVERY;
      }
      if (!st.rescue && s.clock - st.since >= DRIFT_AFTER) {
        removeStrand(s, st);
        s.crew[st.crew].status = 'ready'; s.crew[st.crew].fatigue = 30;
        event(s, 'drift_' + st.id, CREW[st.crew].name + ' drifted home', 'No rescue came in time. ' + CREW[st.crew].name + ' floated out of the shadow on their own, tired, with no relic. ' + RETURN_LINES[st.crew]);
        diary(s, 'i let ' + CREW[st.crew].name + ' go. i was not asked to. it was not generosity.');
      }
    }
    xpTick(s);
    eventTick(s, h, rng, live !== false);
    triggers(s);
  }

  function triggers(s) {
    if (!s.flags.intro) { s.flags.intro = true; diary(s, 'a station arrived. i noticed. i notice everything that falls toward me; this one is falling slowly, on purpose.'); }
    if (!s.flags.signal && s.total.research >= 60) {
      s.flags.signal = true;
      event(s, 'signal', 'The Faculty: a signal', 'The labs found something in the noise: a repeating pattern from outside the disk. Someone, or something, is out there. You can build a Launch Bay (100 energy, 10 supplies) and send crew to look.');
      diary(s, 'you found the pattern. i hid nothing. it was just very far away.');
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
    s.v = VERSION; s.gv = GAME_VERSION;
    CREW_IDS.forEach(function (id) { if (!s.crew[id]) s.crew[id] = { status: 'ready', fatigue: 0, trips: 0, bond: null, lines: 0 }; });
    if (!Array.isArray(s.queue)) s.queue = [];
    if (!Array.isArray(s.diary)) s.diary = [];
    if (!Array.isArray(s.expeds)) s.expeds = [];
    if (!Array.isArray(s.strand)) s.strand = [];
    if (!Array.isArray(s.relics)) s.relics = [];
    if (s.orbit < 0 || s.orbit >= ORBITS.length) s.orbit = 0;
    migrateV2(s, o);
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
    s.wall = nowMs;
    return { elapsed: elapsed, used: used, capped: elapsed > OFFLINE_CAP,
      energy: s.total.energy - before.energy, research: s.total.research - before.research,
      supplies: s.total.supplies - before.supplies, exotic: s.total.exotic - before.exotic,
      events: s.queue.length - before.qlen };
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
    VERSION: VERSION, GAME_VERSION: GAME_VERSION, OFFLINE_CAP: OFFLINE_CAP, DILATION_RATIO: DILATION_RATIO,
    CREW: CREW, CREW_IDS: CREW_IDS, BUILDINGS: BUILDINGS, BUILDING_IDS: BUILDING_IDS, UPGRADES: UPGRADES, UPGRADE_IDS: UPGRADE_IDS,
    ORBITS: ORBITS, DESTS: DESTS, DEST_IDS: DEST_IDS, GEAR: GEAR, RESCUE: RESCUE, RESCUE_IDS: RESCUE_IDS, RELICS: RELICS, DRIFT_AFTER: DRIFT_AFTER,
    newState: newState, advance: advance, step: step, rates: rates, dilation: dilation, stress: stress, yieldMult: yieldMult, radius: radius,
    buildingCost: buildingCost, orbitCost: orbitCost, canPay: canPay, upgradeVisible: upgradeVisible, upgradeReqMet: upgradeReqMet,
    destUnlocked: destUnlocked, launchCost: launchCost, gearCost: gearCost, addCost: addCost, tripRisk: tripRisk, riskUnknown: riskUnknown,
    rescueRisk: rescueRisk, findStrand: findStrand, decodeCost: decodeCost, crewRisk: crewRisk, bayCap: bayCap, crewHome: crewHome,
    scoop: scoop, buy: buy, buyUpgrade: buyUpgrade, orbitCloser: orbitCloser, orbitBack: orbitBack, buildBay: buildBay,
    launch: launch, startRescue: startRescue, decode: decode, petCats: petCats,
    serialize: serialize, deserialize: deserialize, migrate: migrate, catchUp: catchUp, exportSave: exportSave, importSave: importSave,
    diary: diary,
    XP: XP, XP_IDS: XP_IDS, EVENTS: EVENTS, EVENT_IDS: EVENT_IDS, EVENT_GAP: EVENT_GAP, EVENT_EXPIRE: EVENT_EXPIRE, HULL_FLOOR: HULL_FLOOR, TALLY_LINES: TALLY_LINES,
    eventChoices: eventChoices, chooseEvent: chooseEvent, fireEvent: fireEvent,
    startExperiment: startExperiment, xpCanStart: xpCanStart, xpVisible: xpVisible, xpRunning: xpRunning, xpDuration: xpDuration, xpCap: xpCap, xpProgress: xpProgress
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.EH = API;
})(typeof self !== 'undefined' ? self : this);
