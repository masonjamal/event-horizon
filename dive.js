/* Event Horizon v0.4.2 "The Descent": the dive map. One lead goes down a short branching path: written events, one campfire,
 * a finale, then an optional push deeper. Loot rides in a bag until it is banked. The dive has its own hull bar, so the station never
 * breaches from it. Everything random comes from the run's seed, so a reload cannot reroll. Nobody dies. */
(function (root) {
  'use strict';

  var D = {
    cooldown: 8 * 3600, mins: 3, min: 80, tired: 70, tire: 30, restTire: 10,
    tide: 4, deepTide: [16, 26, 38], frame: [1, 0.85, 0.7, 0.55],      // tide damage per step, per deeper floor, and what Tide Frames leave of it
    heal: 35, vik: 30, floors: 3, hazardOdds: 0.55, hazardHit: 18, round: 3
  };
  var BAG = ['plating', 'optics', 'cores', 'scrap', 'lens', 'research', 'exotic'];
  var TYPES = { wreck: 'Wreck', puzzle: 'Puzzle', hazard: 'Hazard', trader: 'Trader', find: 'Discovery', fire: 'Campfire', end: 'Finale' };
  var ICON = { wreck: '\u2692', puzzle: '?', hazard: '\u26a0', trader: '\u21c4', find: '\u2726', fire: '\u2668', end: '\u25c9' };

  // wreck: [id, title, text, part]
  var WRECK = [
    ['w_hauler', 'Split hauler', 'A cargo hauler, opened like a tin. Its manifest is still scrolling on one screen.', 'plating'],
    ['w_survey', 'Dead survey craft', 'Every lens still points at me. Nobody told it to stop looking.', 'optics'],
    ['w_heart', 'Reactor heart', 'Just the middle of a ship, still warm. The rest left without it.', 'cores'],
    ['w_tug', 'The patient tug', 'A tow ship with its line still out, holding nothing. It has waited a long time.', 'plating'],
    ['w_dome', 'Observatory dome', 'Half a dome, turning slowly. Someone taped a star chart to the inside.', 'optics'],
    ['w_pods', 'Sealed cell rack', 'A rack of power cells, all sealed, all labelled in careful handwriting.', 'cores'],
    ['w_ribs', 'Station ribs', 'The frame of a station like yours. The layout is very familiar.', 'plating'],
    ['w_mirror', 'Folded mirror', 'A mirror sail folded wrong. You can see the station in it, a little late.', 'optics'],
    ['w_twin', 'Two ships, one lock', 'Two ships still docked together. Whatever happened, they stayed.', 'cores'],
    ['w_locker', 'Drifting lockers', 'A row of crew lockers. One has a cat sticker on it.', 'plating']
  ];
  // puzzle: [id, title, question, [answers], right]
  var PUZZLE = [
    ['p_red', 'Stretched message', 'A call arrives redder than it was sent. What does that say about the sender?', ['Deeper in the well than you', 'Farther out than you', 'Running low on power'], 0],
    ['p_clock', 'Two clocks', 'Your beacon sits closer to me than you do. Read from your deck, its clock runs how?', ['Slower', 'Faster', 'The same'], 0],
    ['p_ring', 'The ring of light', 'Light can circle me at one radius. For a hole that does not spin, how far out is that?', ['1.5 Schwarzschild radii', '3 radii', 'Exactly at the horizon'], 0],
    ['p_disk', 'Lopsided disk', 'One side of the glowing disk is much brighter. Why?', ['That side is heavier', 'That side is coming toward you', 'It is closer to a star'], 1],
    ['p_orbit', 'Last safe circle', 'Inside which radius can nothing hold a stable circular orbit around a still hole?', ['1.5 radii', '2 radii', '3 radii'], 2],
    ['p_tide', 'Stretch test', 'Two holes, one small and one giant. Which pulls a probe apart harder at its horizon?', ['The giant one', 'The small one', 'Both the same'], 1],
    ['p_temp', 'Faint glow', 'Let a hole grow. Its Hawking glow gets what?', ['Hotter', 'Colder', 'Unchanged'], 1],
    ['p_area', 'Two become one', 'Two holes merge. The new horizon area compared with the two added together is what?', ['At least as large', 'Always smaller', 'Exactly half'], 0]
  ];
  // hazard: [id, title, text]
  var HAZARD = [
    ['h_shear', 'Shear lane', 'Two currents of hot gas sliding past each other, right across the path.'],
    ['h_swarm', 'Grit swarm', 'A cloud of fine grit moving far too fast to be polite.'],
    ['h_flare', 'Disk flare', 'Something under you brightens. You have a moment.'],
    ['h_well', 'Pocket well', 'A heavy fragment tugs sideways. The hull creaks about it.'],
    ['h_static', 'White static', 'Every instrument shouts at once. Forward is a guess.'],
    ['h_debris', 'Tumbling field', 'Plates and spars turning end over end, with narrow gaps between.'],
    ['h_jet', 'Jet edge', 'The skirt of a jet. Beautiful. Do not touch.'],
    ['h_echo', 'Your own wake', 'Light has come all the way around and the sensors see two of you.']
  ];
  // trader: [id, title, text]
  var TRADER = [
    ['t_old', 'The lost trader', '"You again? Or not yet. Never mind. I have things."'],
    ['t_bot', 'Vending drone', 'A drone with a price list in four dead languages and one live one.'],
    ['t_miner', 'Skirt miner', 'A miner who has not heard any news in a while. Possibly decades.'],
    ['t_swap', 'Swap buoy', 'A buoy with a drawer. A note says: take something, leave something.'],
    ['t_pair', 'The twins', 'Two voices on one channel, finishing each other\u2019s prices.'],
    ['t_archive', 'Archive barge', 'A barge full of records. The clerk trades only for good data.']
  ];
  // discovery: [id, title, text]
  var FIND = [
    ['f_crystal', 'Time crystal garden', 'Frost on a dead antenna, growing in a pattern that repeats when it should not.'],
    ['f_probe', 'The first probe', 'A very old probe, still counting. It is many thousands behind.'],
    ['f_lens', 'Double star', 'One star, seen twice, once around each side of me.'],
    ['f_song', 'Ringing metal', 'A plate that hums one low note whenever I flare.'],
    ['f_name', 'Scratched names', 'Names cut into a hull panel. There is room left at the bottom.'],
    ['f_seed', 'Frozen seed tray', 'A tray of seedlings, stopped mid-sprout. Hydroponics would like them.'],
    ['f_map', 'Hand-drawn chart', 'Someone drew my edge from memory. It is nearly right.'],
    ['f_clock', 'Wound clock', 'A wind-up clock, ticking slowly for you and fine for itself.']
  ];
  // campfire stories: [id, title, text]  (heard in order of what you have not heard yet)
  var STORY = [
    ['s_static', 'Why the fire', 'Nobody can have a fire out here, so it is a heater with an orange filter. Everyone agreed not to mention it.'],
    ['s_cats', 'Nami and Jinx', 'Both cats slept through the first stranding. Neither has apologised.'],
    ['s_first', 'The first launch', '"I watched the rail the whole time," someone says. "I did not blink. That is why it went fine."'],
    ['s_hole', 'What it wants', '"It talks to us. Do you think it gets lonely?" Nobody answers. The heater ticks.'],
    ['s_home', 'Home base', 'A letter from home base, mostly forms. At the bottom, by hand: come back when you can.'],
    ['s_old', 'The other station', '"There was one before this one. I keep finding our handwriting on things."'],
    ['s_sleep', 'Bed', 'Vik\u2019s rule, told for the ninth time: nobody solves anything after they should be asleep.'],
    ['s_deep', 'Further down', '"One day something in there is going to knock back." A long pause. "Politely, I hope."']
  ];
  // finale: [id, title, text]
  var END = [
    ['e_vault', 'The vault', 'A sealed store from the station before yours, stocked and labelled for whoever came next.'],
    ['e_eye', 'The still point', 'For a moment nothing pulls sideways. Everything that fell this way is parked here, waiting.'],
    ['e_array', 'The great array', 'A dish the size of a town, still listening. It hands you what it heard.'],
    ['e_garden', 'The green hull', 'A wreck gone completely to plants. Somebody\u2019s hydroponics won.']
  ];
  var DEEP = [['d_1', 'First floor down', 'The light behind you turns amber.'], ['d_2', 'Second floor down', 'Your calls home come back a tone lower.'], ['d_3', 'Third floor down', 'It is very quiet. I am very close. Hello.']];

  var LINES = {
    pip: { wreck: ['"Ooh. Ooh. Nobody\u2019s using that."', '"Dibs on the shiny bit."'], puzzle: ['"I\u2019m guessing with confidence."', '"Is it the one that sounds expensive?"'], hazard: ['"Fine. This is fine."', '"If I dent it, it was already dented."'], trader: ['"I can talk them down."', '"What if we just ask nicely?"'], find: ['"Can it come home?"', '"Putting that in my pocket, spiritually."'], fire: 'Pip turns over everything in the bag, naming each thing.' },
    flux: { wreck: ['"Still some charge in there."', '"Who wired this? Respectfully, why?"'], puzzle: ['"Give me a second. Okay, two."', '"I can work this from first principles."'], hazard: ['"Routing around it in my head."', '"The numbers say quickly."'], trader: ['"Their meter is off by a bit."', '"I want to see inside that drone."'], find: ['"That should not have power."', '"Logging it. Twice."'], fire: 'Flux fixes the heater, which was not broken.' },
    vik: { wreck: ['"Cut slow. Sharp edges."', '"Take what\u2019s sound and leave the rest."'], puzzle: ['"Read it again. All of it."', '"No rush. It\u2019s not going anywhere."'], hazard: ['"Suits sealed? Good."', '"We go when I say."'], trader: ['"Fair price or we walk."', '"Check the seals before you pay."'], find: ['"Huh. That\u2019s a nice one."', '"Look, don\u2019t lick."'], fire: 'Vik counts heads, then counts them again.' },
    rook: { wreck: ['"For the record, that looks unstable."', '"I\u2019ve found three ways this goes badly."'], puzzle: ['"Trap answer is the obvious one. Probably."', '"Check the assumptions."'], hazard: ['"Noting that I said be careful."', '"I saw this coming. Mostly."'], trader: ['"Who is auditing this person?"', '"Count the change."'], find: ['"Documented. Do not touch."', '"I\u2019ll allow it."'], fire: 'Rook writes the incident report early, to be safe.' }
  };
  var SPECIAL = {
    pip: { name: 'One more drawer', desc: 'At a wreck: 2 extra salvage.' },
    flux: { name: 'Reroute power', desc: 'At a hazard: skip it, no damage.' },
    vik: { name: 'Field patch', desc: 'Repair ' + D.vik + ' dive hull.' },
    rook: { name: 'Scout ahead', desc: 'Name the next two steps.' }
  };

  var POOL = { wreck: WRECK, puzzle: PUZZLE, hazard: HAZARD, trader: TRADER, find: FIND };
  var BOOK = [['wreck', 'Wrecks', WRECK], ['puzzle', 'Puzzles', PUZZLE], ['hazard', 'Hazards', HAZARD], ['trader', 'Traders', TRADER], ['find', 'Discoveries', FIND], ['fire', 'Campfire stories', STORY], ['end', 'Finales', END], ['deep', 'The deep', DEEP]];
  var ALL = {};
  BOOK.forEach(function (b) { b[2].forEach(function (e) { ALL[e[0]] = { type: b[0], e: e }; }); });

  function attach(E, K) {
    var ok = K.ok, no = K.no, mix = K.mix;
    function fresh() { return { cur: null, next: 0, n: 0, last: '' }; }
    function emptyBag() { var b = {}; BAG.forEach(function (k) { b[k] = 0; }); return b; }
    function open(s) { return !!s.bayBuilt && E.destUnlocked(s, 'skirt'); }
    function cost(s) { return { supplies: E.minutesOf(s, 'supplies', D.mins, D.min) }; }
    function wait(s) { return Math.max(0, s.dive.next - s.clock); }
    function can(s, lead) {
      if (!open(s)) return no('Open The Skirt first.');
      if (s.dive.cur) return no('A dive is already under way.');
      if (wait(s) > 0) return no('The dive line is still cooling.');
      if (lead !== undefined) {
        if (!E.CREW[lead] || !E.crewHome(s, lead)) return no('That crew member is not available.');
        if (E.leadBlock(s, lead)) return no(E.leadBlock(s, lead));
        if (s.crew[lead].fatigue > D.tired) return no(E.CREW[lead].name + ' is too tired to dive.');
      }
      if (!E.canPay(s, cost(s))) return no('Not enough supplies.');
      return ok();
    }
    // unseen events come first, so the book keeps filling
    function deal(s, type, seed, used) {
      var pool = POOL[type].filter(function (e) { return !used[e[0]]; });
      if (!pool.length) pool = POOL[type];
      var fresh_ = pool.filter(function (e) { return !s.book[e[0]]; });
      var from = fresh_.length ? fresh_ : pool, pick = from[mix(seed) % from.length];
      used[pick[0]] = true;
      return pick[0];
    }
    function makeMap(s, seed) {
      var used = {}, map = [], types = ['wreck', 'puzzle', 'hazard', 'trader', 'find'], x = seed;
      for (var t = 0; t < 6; t++) {
        if (t === 3) { map.push(['fire']); continue; }
        var wide = 2 + (mix(x = mix(x)) % 2), row = [], have = {};
        for (var i = 0; i < wide; i++) {
          var type = i === 0 && (t === 0 || t === 4) ? 'wreck' : types[mix(x = mix(x)) % types.length];      // two sure wrecks to steer for
          while (have[type]) type = types[(types.indexOf(type) + 1) % types.length];
          have[type] = true;
          row.push(deal(s, type, x = mix(x), used));
        }
        if (mix(x = mix(x)) % 2) row.reverse();
        map.push(row);
      }
      map.push([END.filter(function (e) { return !s.book[e[0]]; }).concat(END)[0][0]]);
      return map;
    }
    function start(s, lead) {
      var c = can(s, lead);
      if (!c.ok) return c;
      var price = cost(s), k, n = s.dive.n + 1, seed = mix(n * 7919 + s.nextId++);
      for (k in price) s.res[k] -= price[k];
      s.crew[lead].status = 'away';
      if (s.meta.chal && s.meta.chal.id === 'onelead') s.meta.lead = lead;
      s.dive.n = n; s.dive.next = s.clock + D.cooldown; s.dive.last = '';
      s.dive.cur = { lead: lead, seed: seed, map: makeMap(s, seed), step: 0, at: null, path: [], node: null, phase: 'map', hull: 100, bag: emptyBag(), safe: null, floor: 0, used: false, scout: 0, said: E.CREW[lead].name + ' clips on and drops.' };
      K.slog(s, 'out', E.CREW[lead].name + ' began a dive.', lead);
      if (!s.flags.firstDive) { s.flags.firstDive = true; E.diary(s, 'someone is coming down the long way. i will keep the path mostly where it is.'); }
      return ok(E.CREW[lead].name + ' is diving.');
    }
    // nodes are spread 0..1 across a row; you can step to any that is no more than half a row away
    function pos(row, i) { return row.length === 1 ? 0.5 : row.length === 2 ? 0.25 + i * 0.5 : i * 0.5; }
    function reach(s) {
      var r = s.dive.cur, out = [];
      if (!r || r.phase !== 'map') return out;
      var row = r.map[r.step], from = r.at;
      row.forEach(function (id, i) { if (from === null || Math.abs(pos(row, i) - from) <= 0.5) out.push(i); });
      return out;
    }
    function typeOf(id) { return id === 'fire' ? 'fire' : ALL[id].type; }
    function info(id) {
      if (id === 'fire') return { type: 'fire', title: 'The campfire', text: 'A warm spot lashed to a spar. Static & Smoke, such as it is.' };
      var a = ALL[id];
      return { type: a.type, title: a.e[1], text: a.e[2] };
    }
    function enter(s, i) {
      var r = s.dive.cur;
      if (!r || reach(s).indexOf(i) < 0) return no('You cannot get there from here.');
      r.at = pos(r.map[r.step], i); r.node = r.map[r.step][i]; r.phase = 'node'; r.path[r.step] = i; r.said = '';
      return ok();
    }
    function storyFor(s) { return STORY.filter(function (e) { return !s.book[e[0]]; }).concat([STORY[mix(s.dive.cur.seed) % STORY.length]])[0]; }
    function leadLine(s) {
      var r = s.dive.cur; if (!r || !r.node) return '';
      var t = r.floor ? 'hazard' : typeOf(r.node);
      if (t === 'fire') {
        var bond = s.crew[r.lead].bond, last = r.path.length ? info(r.map[r.step - 1][r.path[r.step - 1]]).title : '';
        return LINES[r.lead].fire + (last ? ' Still thinking about the ' + last.toLowerCase().replace(/^the /, '') + '.' : '') + (bond && E.CREW[bond] ? ' "' + E.CREW[bond].name + ' would have liked this," ' + E.CREW[r.lead].name + ' says.' : '');
      }
      var l = LINES[r.lead][t === 'end' ? 'find' : t];
      return l ? l[mix(r.seed + r.step + r.floor) % l.length] : '';
    }
    function mins(s, m, floor) { return E.minutesOf(s, 'research', m, floor); }
    function boost(r) { return 1 + 0.5 * r.floor; }
    function tideHit(s, n) { return Math.round(n * D.frame[E.frameLv(s)]); }
    // salvage comes out of the same stock the trips use
    function grab(s, part, want) {
      var dest = E.SPARE[part].dest, got = Math.min(want, Math.floor(s.sal.stock[dest] + 1e-9));
      s.sal.stock[dest] = Math.max(0, s.sal.stock[dest] - got); s.dive.cur.bag[part] += got;
      return got;
    }
    function add(s, k, v) { v = Math.round(v * boost(s.dive.cur)); s.dive.cur.bag[k] += v; return v; }
    function got(n, part) { return n ? '+' + n + ' ' + E.SPARE[part].name : 'no ' + E.SPARE[part].name + ' left in stock'; }
    function choices(s) {
      var r = s.dive.cur;
      if (!r || r.phase !== 'node') return [];
      var id = r.node, t = typeOf(id), a = id === 'fire' ? null : ALL[id].e;
      function ch(cid, label, desc, price) {
        var able = !price || E.canPay(s, price);
        return { id: cid, label: label, desc: desc + (price ? ' Costs ' + Object.keys(price).map(function (k) { return price[k] + ' ' + k; }).join(', ') + '.' : ''), can: able, price: price || null };
      }
      if (t === 'wreck') return [ch('strip', 'Strip it', 'Up to 3 ' + E.SPARE[a[3]].name + '. Some hull.'), ch('quick', 'Quick grab', '1 ' + E.SPARE[a[3]].name + ', clean.')];
      if (t === 'puzzle') return a[3].map(function (x, i) { return ch('a' + i, x, ''); });
      if (t === 'hazard') return [ch('push', 'Push through', 'Fast. Might cost hull, pays if it works.'), ch('round', 'Go around', 'No damage.', { supplies: E.minutesOf(s, 'supplies', D.round, 40) })];
      if (t === 'trader') return [ch('parts', 'Trade for salvage', '2 parts from stock.', { supplies: E.minutesOf(s, 'supplies', D.round, 40) }), ch('mats', 'Trade for materials', 'Scrap and lens glass.', { research: mins(s, 0.5, 20) }), ch('pass', 'Wave and move on', 'Nothing spent.')];
      if (t === 'find') return [ch('record', 'Record it', 'Research.'), ch('sample', 'Take a sample', 'Strangelets. A little hull.')];
      if (t === 'fire') return [ch('repair', 'Patch up', 'Repair ' + D.heal + ' dive hull.'), ch('rest', 'Shake it off', 'Come home far less tired.'), ch('listen', 'Listen', 'A story for the book.')];
      return [ch('take', 'Take the haul', 'Salvage, materials, research and Strangelets.')];
    }
    function hurt(s, n) { var r = s.dive.cur; r.hull = Math.max(0, r.hull - n); return n; }
    function bank(s, frac, why) {
      var r = s.dive.cur, out = [], k;
      for (k in r.bag) {
        var v = r.bag[k];
        if (frac < 1) v = r.safe ? r.safe[k] + Math.floor((v - r.safe[k]) * frac) : Math.floor(v * frac);
        if (!v) continue;
        if (E.SPARE[k]) { s.sal.parts[k] += v; out.push('+' + v + ' ' + E.SPARE[k].name); }
        else { s.res[k] += v; s.total[k] += v; out.push('+' + v + ' ' + (k === 'exotic' ? 'Strangelets' : k === 'lens' ? 'lens glass' : k)); }
      }
      var c = s.crew[r.lead], name = E.CREW[r.lead].name;
      c.status = 'ready'; c.fatigue = Math.min(100, c.fatigue + (r.rested ? D.restTire : D.tire));
      var steps = r.path.length;
      s.dive.last = why + ' ' + name + ' brought home ' + (out.join(', ') || 'a good story') + '. ' + (steps >= r.map.length ? (steps - 1) + ' steps + finale' : steps + (steps === 1 ? ' step' : ' steps')) + (r.floor ? ' + ' + r.floor + ' deep' : '') + ', hull ' + Math.round(r.hull) + '.';
      K.slog(s, 'back', s.dive.last, r.lead);
      s.dive.cur = null;
      return ok(s.dive.last);
    }
    // after a node: tide damage, then either home, the next row, or the choice to go deeper
    function after(s, said) {
      var r = s.dive.cur, hit = tideHit(s, r.floor ? D.deepTide[r.floor - 1] : D.tide);
      hurt(s, hit);
      r.said = said + ' Tides: -' + hit + ' hull.';
      r.node = null;
      if (r.hull <= 0) return bank(s, 0.5, r.safe ? 'The line hauled them up. Finale loot safe, half of the deeper loot kept.' : 'The hull gave and the line hauled them up with half the bag.');
      if (r.floor) r.phase = 'deeper';
      else if (r.step >= r.map.length - 1) { r.safe = JSON.parse(JSON.stringify(r.bag)); r.phase = 'deeper'; }
      else { r.step++; r.phase = 'map'; }
      return ok(r.said);
    }
    function choose(s, cid) {
      var r = s.dive.cur;
      if (!r || r.phase !== 'node') return no('Nothing to decide.');
      var list = choices(s), c = list.filter(function (x) { return x.id === cid; })[0];
      if (!c) return no('Not an option.');
      if (!c.can) return no('Not enough to do that.');
      if (c.price) for (var k in c.price) s.res[k] -= c.price[k];
      var id = r.node, t = typeOf(id), a = id === 'fire' ? null : ALL[id].e, roll = (mix(r.seed + 31 * r.step + 1009 * r.floor) % 1000) / 1000, said = '';
      if (id !== 'fire') s.book[id] = 1;
      if (t === 'wreck') {
        if (cid === 'strip') { var n = grab(s, a[3], 3), sc = add(s, a[3] === 'optics' ? 'lens' : 'scrap', 6); said = 'Stripped: ' + got(n, a[3]) + ', +' + sc + (a[3] === 'optics' ? ' lens glass' : ' scrap') + '. -' + hurt(s, tideHit(s, 6)) + ' hull.'; }
        else said = 'In and out: ' + got(grab(s, a[3], 1), a[3]) + '.';
      } else if (t === 'puzzle') {
        if (cid === 'a' + a[4]) said = 'Right. +' + add(s, 'research', mins(s, 0.75, 30)) + ' research, +' + add(s, 'lens', 4) + ' lens glass.';
        else said = 'Not that one. It was: ' + a[3][a[4]] + '. -' + hurt(s, tideHit(s, 10)) + ' hull.';
      } else if (t === 'hazard') {
        if (cid === 'round') said = 'The long way round. All quiet.';
        else if (roll < D.hazardOdds) said = 'Straight through, clean. +' + add(s, 'scrap', 8) + ' scrap, +' + add(s, 'exotic', 1) + ' Strangelets.';
        else said = 'That one hurt. -' + hurt(s, tideHit(s, D.hazardHit)) + ' hull.';
      } else if (t === 'trader') {
        if (cid === 'parts') { var part = E.SPARE_IDS[mix(r.seed + r.step) % 3]; said = 'Traded: ' + got(grab(s, part, 2), part) + '.'; }
        else if (cid === 'mats') said = 'Traded: +' + add(s, 'scrap', 7) + ' scrap, +' + add(s, 'lens', 5) + ' lens glass.';
        else said = 'You part on good terms.';
      } else if (t === 'find') {
        if (cid === 'record') said = 'Recorded. +' + add(s, 'research', mins(s, 1, 40)) + ' research.';
        else said = 'Sample bagged. +' + add(s, 'exotic', 2) + ' Strangelets. -' + hurt(s, tideHit(s, 6)) + ' hull.';
      } else if (t === 'fire') {
        if (cid === 'repair') { var was = r.hull; r.hull = Math.min(100, r.hull + D.heal); said = 'Patched: +' + (r.hull - was) + ' hull.'; }
        else if (cid === 'rest') { r.rested = true; said = E.CREW[r.lead].name + ' dozes by the glow.'; }
        else { var st = storyFor(s); s.book[st[0]] = 1; said = st[1] + ': ' + st[2] + ' +' + add(s, 'research', mins(s, 1, 20)) + ' research.'; }
      } else {
        var got3 = E.SPARE_IDS.map(function (p) { var n2 = grab(s, p, 2); return n2 ? '+' + n2 + ' ' + E.SPARE[p].name : ''; }).filter(Boolean);
        said = 'The haul: ' + got3.concat(['+' + add(s, 'research', mins(s, 1.5, 60)) + ' research', '+' + add(s, 'exotic', 3) + ' Strangelets', '+' + add(s, 'scrap', 12) + ' scrap', '+' + add(s, 'lens', 8) + ' lens glass']).join(', ') + '.';
      }
      return after(s, said);
    }
    // a deeper floor is one rich wreck or find under much harsher tides
    function deeper(s) {
      var r = s.dive.cur;
      if (!r || r.phase !== 'deeper') return no('Not from here.');
      if (r.floor >= D.floors) return no('This is as deep as the line goes.');
      r.floor++;
      var used = {}; r.map.forEach(function (row) { row.forEach(function (id) { used[id] = true; }); }); (r.below || []).forEach(function (id) { used[id] = true; });
      var id = deal(s, r.floor === 2 ? 'find' : 'wreck', r.seed + 131 * r.floor, used);
      (r.below = r.below || []).push(id);
      s.book[DEEP[r.floor - 1][0]] = 1;
      r.node = id; r.phase = 'node'; r.said = DEEP[r.floor - 1][2];
      return ok();
    }
    function home(s) {
      var r = s.dive.cur;
      if (!r || r.phase !== 'deeper') return no('Not from here.');
      return bank(s, 1, 'Banked.');
    }
    function specialCan(s) {
      var r = s.dive.cur;
      if (!r || r.used) return false;
      var t = r.node ? typeOf(r.node) : '';
      if (r.lead === 'pip') return r.phase === 'node' && t === 'wreck';
      if (r.lead === 'flux') return r.phase === 'node' && t === 'hazard';
      if (r.lead === 'vik') return r.hull < 100;
      return r.phase === 'map' && r.step < r.map.length - 2;
    }
    function special(s) {
      var r = s.dive.cur;
      if (!specialCan(s)) return no('Not here.');
      r.used = true;
      if (r.lead === 'pip') { var p = ALL[r.node].e[3]; r.said = 'One more drawer: ' + got(grab(s, p, 2), p) + '.'; }
      else if (r.lead === 'flux') { s.book[r.node] = 1; return after(s, 'Power rerouted. The hazard never notices you.'); }
      else if (r.lead === 'vik') { var was = r.hull; r.hull = Math.min(100, r.hull + D.vik); r.said = 'Field patch: +' + (r.hull - was) + ' hull.'; }
      else { r.scout = r.step + 2; r.said = 'Rook has the next two steps.'; }
      return ok(r.said);
    }
    // what the map may show: this row's kinds, the campfire and finale, and whatever Rook scouted
    function seen(s, t) { var r = s.dive.cur; return t <= r.step || t === 3 || t === r.map.length - 1 || t <= r.scout; }
    function bookCount(s) {
      var have = 0, all = 0;
      BOOK.forEach(function (b) { b[2].forEach(function (e) { all++; if (s.book[e[0]]) have++; }); });
      return { have: have, all: all };
    }
    function migrate(s) {      // new in schema 9: junk is dropped and the lead comes home
      var d = s.dive && typeof s.dive === 'object' ? s.dive : {}, out = fresh(), r = d.cur;
      function num(v) { return v > 0 && isFinite(v) ? v : 0; }
      out.n = Math.floor(num(d.n)); out.next = Math.min(num(d.next), s.clock + D.cooldown); out.last = typeof d.last === 'string' ? d.last : '';
      var book = {}, k;
      if (s.book && typeof s.book === 'object') for (k in s.book) if (ALL[k] && s.book[k]) book[k] = 1;
      s.book = book;
      var good = r && E.CREW[r.lead] && s.crew[r.lead].status === 'away' && Array.isArray(r.map) && r.map.length === 7 &&
        r.map.every(function (row) { return Array.isArray(row) && row.length && row.every(function (id) { return id === 'fire' || ALL[id]; }); }) &&
        r.step >= 0 && r.step < 7 && ['map', 'node', 'deeper'].indexOf(r.phase) >= 0 && (r.phase !== 'node' || r.node === 'fire' || ALL[r.node]) && Array.isArray(r.path) && r.bag;
      if (good) {
        out.cur = r;
        r.hull = Math.min(100, num(r.hull)) || 1; r.floor = Math.min(D.floors, Math.floor(num(r.floor)));
        BAG.forEach(function (b) { r.bag[b] = Math.floor(num(r.bag[b])); if (r.safe) r.safe[b] = Math.floor(num(r.safe[b])); });
      } else if (r && E.CREW[r.lead] && s.crew[r.lead].status === 'away' && !s.expeds.some(function (e) { return e.lead === r.lead; })) s.crew[r.lead].status = 'ready';
      s.dive = out;
    }

    E.DIVE = D; E.DIVE_TYPES = TYPES; E.DIVE_ICON = ICON; E.DIVE_BOOK = BOOK; E.DIVE_SPECIAL = SPECIAL; E.DIVE_BAG = BAG;
    E.diveFresh = fresh; E.diveOpen = open; E.diveCost = cost; E.diveWait = wait; E.diveCan = can; E.diveStart = start;
    E.diveReach = reach; E.diveEnter = enter; E.diveInfo = info; E.diveChoices = choices; E.diveChoose = choose; E.diveSpecial = special; E.diveSpecialCan = specialCan;
    E.diveDeeper = deeper; E.diveBank = home; E.diveSeen = seen; E.diveLine = leadLine; E.diveTide = tideHit; E.bookCount = bookCount; E.diveMigrate = migrate;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = attach;
  else root.EHDive = attach;
})(typeof self !== 'undefined' ? self : this);
