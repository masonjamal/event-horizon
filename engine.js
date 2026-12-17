/* Event Horizon - engine (pure logic, no DOM). Runs in browser and Node tests.
 * All time is "station clock" seconds stored in state.clock, so offline catch-up
 * and tests are deterministic: advance(state, seconds, rng). */
(function (root) {
  'use strict';

  var VERSION = 1;
  var GAME_VERSION = '0.1.0';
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
    bay2:    { name: 'Second Launch Rail',      cost: { research: 910, exotic: 5 }, req: 'ring1',   fx: 'Two expeditions at once.',    blurb: 'More rails, more crew out at the same time.' }
  };
  var UPGRADE_IDS = ['sails', 'lens', 'farmvault', 'shield', 'hawking', 'nano', 'gyro', 'penrose', 'bay2'];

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
      meta: { runs: 0, echoes: [] }     // hooks for prestige (Nix) and echoes later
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
    var em = (has(s, 'sails') ? 1.5 : 1) * (has(s, 'hawking') ? 2 : 1) * (has(s, 'penrose') ? 2 : 1) * relicMult(s, 'energy');
    var rm = (has(s, 'lens') ? 1.5 : 1) * relicMult(s, 'research');
    var sm = (has(s, 'farmvault') ? 2 : 1) * relicMult(s, 'supplies');
    var vikHome = crewHome(s, 'vik');
    var drain = stress(radius(s)) * (has(s, 'shield') ? 0.5 : 1);
    var repair = (0.05 + (vikHome ? 0.03 : 0)) * (has(s, 'nano') ? 2 : 1);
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

  // ---------- simulation ----------
  function step(s, h, rng) {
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
    triggers(s);
  }

  function triggers(s) {
    if (!s.flags.intro) { s.flags.intro = true; diary(s, 'a station arrived. i noticed. i notice everything that falls toward me; this one is falling slowly, on purpose.'); }
    if (!s.flags.signal && s.total.research >= 60) {
      s.flags.signal = true;
      event(s, 'signal', 'The Faculty: a signal', 'The labs found something in the noise: a repeating pattern from outside the disk. Someone, or something, is out there. You can build a Launch Bay (100 energy, 10 supplies) and send crew to look.');
      diary(s, 'you found the pattern. i hid nothing. it was just very far away.');
    }
  }

  function advance(s, seconds, rng) {
    rng = rng || defaultRng;
    var left = Math.max(0, seconds);
    while (left > 1e-9) {
      var h = Math.min(left, left > 20 ? 1 : 0.25);
      step(s, h, rng); left -= h;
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
    if (used > 1) advance(s, used, rng);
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
    diary: diary
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.EH = API;
})(typeof self !== 'undefined' ? self : this);
