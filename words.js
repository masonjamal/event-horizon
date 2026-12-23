/* Event Horizon - words (v0.3.10 "Signs of Life"): radio logs built from templates, a continuing mystery thread,
 * the hole's reactions and crew chatter. Offline, no live AI, no DOM. Lines are picked from a counter in the save,
 * never from the game's dice, so words can not change what happens. */
(function (root) {
  'use strict';

  // ---------- picking without repeats ----------
  var RECENT_MAX = 90;
  function hash(n) { var x = (Math.imul(n + 1, 2654435761) ^ 0x5bd1e995) >>> 0; x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0; return (x ^ (x >>> 13)) >>> 0; }
  // Take a line from list that has not been used lately (the recent list is shared, so it covers every pool).
  function pick(s, key, list) {
    var w = s.words, h = hash(w.n++);
    var by = list.map(function (x, k) { return { k: k, at: w.recent.lastIndexOf(key + k) }; });
    var free = by.filter(function (x) { return x.at < 0; });
    if (!free.length) free = by.sort(function (p, q) { return p.at - q.at; }).slice(0, Math.ceil(list.length / 2));      // all used lately: any of the older half
    var best = free[h % free.length].k;
    w.recent.push(key + best);
    if (w.recent.length > RECENT_MAX) w.recent.splice(0, w.recent.length - RECENT_MAX);
    return list[best];
  }

  // ---------- v0.3.11 space weather: disk flares and tidal swells. Read from the station clock (no dice, nothing saved), looks and words only. ----------
  var WX_EVERY = 420, WX_LEN = 75;     // one spell somewhere in every 7 minutes of station time
  function weather(s) {
    if (s.ev && s.ev.pending && s.ev.pending.id === 'flare') return { kind: 'flare', p: 0.5, k: 1 };     // the flare event is the same flare
    var slot = Math.floor(s.clock / WX_EVERY), from = slot * WX_EVERY + 30 + hash(slot * 7 + 3) % (WX_EVERY - WX_LEN - 60), p = (s.clock - from) / WX_LEN;
    if (!(p >= 0 && p <= 1)) return null;
    return { kind: hash(slot) & 1 ? 'flare' : 'swell', p: p, k: Math.min(1, p * 6, (1 - p) * 4) };
  }
  var WXLINE = {
    flare: ['the disk just flared. everything is white for a second.', 'flare on the disk. my visor went gold.', 'the disk is throwing light. wait. wait. ok.', 'big flare. static all over this channel.', 'the disk lit up like a welding arc.', 'flare. if i sound crispy, that is why.'],
    swell: ['tidal swell. my voice is going long and short.', 'the tide is coming through. everything leans toward the hole.', 'a swell just rolled past. my coffee climbed the cup.', 'tides are up. holding the rail.', 'space just stretched a bit. did you feel that?', 'swell passing. the hull creaks, then forgets it did.']
  };

  // ---------- stranded radio logs ----------
  var OPEN = {
    pip:  ['pip here.', 'it is pip. mostly.', 'hey. hey! pip.', 'salvage log, pip.', 'pip, reporting a small problem.', 'you still there? pip.', 'pip again. miss me?'],
    flux: ['flux here.', 'flux. power at... enough.', 'this is flux. low draw.', 'flux, on backup cell.', 'signal check. flux.', 'flux. still conducting.', 'status: flux.'],
    vik:  ['vik here.', 'vik. do not fuss.', 'it is vik. i am fine-ish.', 'repair log, vik.', 'vik. awake, sadly.', 'vik calling. keep it short.', 'still vik.'],
    rook: ['rook, for the record.', 'rook reporting.', 'safety log, rook.', 'rook. remaining calm.', 'entry by rook.', 'rook here. as warned.', 'rook, continuing the record.']
  };
  var PLACE = {
    debris: ['caught in the wreck field... a hull plate keeps... circling me.', 'hiding inside a dead ship. it has... better seats than ours.', 'the debris is slow here. a wrench went past... twice.', 'snagged on an old antenna. it is still... warm.', 'there is a door floating by. just... the door.', 'something in this wreck is still counting down. it is at... a lot.'],
    ring:   ['i can see the back of my own helmet... going round the ring.', 'the ring is very bright. the light here is... second hand.', 'my flashlight beam came back. from behind.', 'stars are smeared into one... long line.', 'saw our station three times over. waved at... all of them.', 'photons keep lapping me. show offs.'],
    skirt:  ['at the skirt. everything is... red and very slow.', 'the edge is right there. it does not look like... an edge.', 'my own voice arrives late. i keep... interrupting myself.', 'the dark below takes up... most of the sky.', 'something tugs at my boots harder than... at my head.', 'you look so fast from here. all blue and... hurrying.']
  };
  var SELF = {
    pip:  ['found a shiny thing. not letting... go of it.', 'on the bright side... great loot down here.', 'i have named a bolt. the bolt is... gerald.', 'do not tell rook how i got here.', 'bag is full. legs are... also in the bag, sort of.', 'i was only going to take one more.'],
    flux: ['rerouting suit heat through... my left glove.', 'battery math says... fine. do not check it.', 'the field lines here are... gorgeous. terrible.', 'i could power the whole station off this. if i had... a very long cable.', 'turning the radio down to save... what.', 'charge holding. mood... discharging.'],
    vik:  ['patched the suit with tape. good tape.', 'caught myself napping. do not... write that down.', 'if the hull log looks bad, leave it. i will... do it right.', 'knee joint is loose. mine or the suit... unclear.', 'fixed a beacon out here for... no one. felt good.', 'somebody make sure the others... go to bed.'],
    rook: ['i followed procedure. procedure did not... follow me.', 'tether inspected. tether... absent.', 'recommend nobody repeats this. especially... me.', 'oxygen audited twice. numbers... acceptable.', 'i have written a complaint about the gravity.', 'staying still, as advised by... myself.']
  };
  var RAWLINE = ['no kits this time. i noticed around... the second minute.', 'raw run, they said. light and quick, they... said.', 'i would trade a great deal for... one ration.', 'no charts. i am navigating by... vibes.', 'next time pack a probe. or... two.', 'travelling light. very light. nothing but... me and regret.'];
  var KITLINE = ['rations are holding. the cheese one is... last.', 'kit is still strapped on. small mercies.', 'checked the pack. most of it is... where i left it.', 'the charts were right up to... the last page.', 'glad we packed. ask me again... in an hour.'];
  var HULL = {
    bad:  ['your hull alarm is bleeding into my channel. fix... that first.', 'the station sounds... cracked from here. patch it.', 'i can hear the plates groaning. do not move closer.', 'your signal keeps breaking. is the hull... all right?'],
    worn: ['station sounds a bit creaky today.', 'your carrier wave has a rattle. check the... seams.', 'someone should look at the hull when... there is a minute.', 'tides are chewing on you too, i think.'],
    good: ['your signal is clean. hull must be... holding.', 'station sounds solid from here. nice work.', 'i can hear the pumps humming. that helps.', 'you are steady. stay that way, one of us... should be.']
  };
  var DEEP = {
    far:   ['you are orbiting so far out. almost... relaxing to look at.', 'from here the station is a small calm dot... far up.', 'good, you kept your distance. keep it.'],
    mid:   ['your clock and mine are arguing... politely.', 'the station sits halfway down the well. i can... just about find it.', 'your messages arrive a little stretched.'],
    close: ['you are orbiting close. we are nearly... neighbours.', 'you moved in deep. your voice hardly... drags at all.', 'careful. from here your station looks like it is... on the edge too.']
  };
  var HINT = ['if you come, come from the arc side.', 'a tether would reach... if the line holds.', 'a probe needs a clean line. this one is... nearly clean.', 'the dive is quick. do not try it if... you can wait.', 'decode these. the positions are... in them.', 'worst case i drift out on my own. it is... a long worst case.'];
  var CLOSE = {
    pip:  ['pip out.', 'save me a snack.', 'bring a bigger bag.', 'no rush. some rush.', 'love the view, hate the view.', 'tell the cats i said hi.'],
    flux: ['flux out.', 'conserving. bye.', 'leave the lights on.', 'see you on the next cycle.', 'do not unplug anything.', 'over and under.'],
    vik:  ['vik out.', 'go drink some water.', 'do not stay up for me.', 'leave my tools alone.', 'back when i am back.', 'keep the kettle off.'],
    rook: ['end entry.', 'please acknowledge.', 'rook out.', 'do be careful.', 'i will expect a debrief.', 'no further hazards to report. some.']
  };

  // ---------- the mystery thread: "the other log". Heard in order; a part only counts once it is tuned in or decoded. ----------
  var THREAD = [
    'another voice, reading a log: "entry one. we arrived today. the hole noticed." it has our call sign.',
    '"entry nine. second lab is up. two cats on the warm panel. neither one is helping."',
    '"entry forty. no launch bay yet. so why does the manifest list someone coming back?"',
    'the timestamp on this signal is later than our station clock. the faculty checked it twice.',
    '"if you can hear this: the rings work. build them slower than we did. we got excited."',
    '"we leave a light on at the second arc. it is not a distress beacon. it is so you know which way is us."',
    'the voice reads a crew roster. four names we know. then a fifth, and static sits right on it.',
    '"rook would like it noted that rook told us to be careful." our rook has not said that yet today.',
    'the faculty mapped the source. it is not outside the disk. it is our own orbit, one turn further in.',
    '"we never fell. i need you to hear that. nobody fell. we went in on purpose."',
    '"there is a chair kept by the radio, for whoever is on the other end. that is you."',
    '"last page of this book. when your rings are lit, listen again." the channel stays open.'
  ];
  function threadOpen(s) { return s.words.thread < THREAD.length; }

  function hullBand(s) { return s.hull < 50 || s.breach ? 'bad' : s.hull < 85 ? 'worn' : 'good'; }
  function deepBand(s) { return s.orbit >= 10 ? 'close' : s.orbit >= 5 ? 'mid' : 'far'; }

  // One log for a stranding. radioN = how many this stranding has sent, so each one looks at something new.
  var FOCUS = ['place', 'thread', 'kit', 'hull', 'hint', 'self', 'deep', 'place'];
  function radioLog(s, st) {
    var who = st.crew, i = st.radioN % FOCUS.length, f = FOCUS[i];
    if (f === 'thread') {
      if (threadOpen(s)) return { text: THREAD[s.words.thread], th: s.words.thread };
      f = 'self';
    }
    var mid = f === 'place' ? pick(s, 'p' + st.dest, PLACE[st.dest] || PLACE.skirt)
      : f === 'kit' ? (st.raw ? pick(s, 'raw', RAWLINE) : pick(s, 'kit', st.kits ? KITLINE : SELF[who]))
      : f === 'hull' ? pick(s, 'h' + hullBand(s), HULL[hullBand(s)])
      : f === 'deep' ? pick(s, 'd' + deepBand(s), DEEP[deepBand(s)])
      : f === 'hint' ? pick(s, 'hint', HINT)
      : pick(s, 's' + who, SELF[who]);
    var wx = weather(s);
    if (wx) mid = pick(s, 'x' + wx.kind, WXLINE[wx.kind]) + ' ' + mid;
    var out = { text: pick(s, 'o' + who, OPEN[who]) + ' ' + mid + ' ' + pick(s, 'c' + who, CLOSE[who]) };
    if (wx) out.wx = wx.kind;
    return out;
  }

  // ---------- passing signals ----------
  var SIG_A = {
    debris: ['An old beacon in the wreckage.', 'A scrap of crew radio from some other station.', 'Something metal, ticking as it turns.', 'A cargo pod with its speaker still on.', 'A repair drone, half a repair drone.', 'A wake-up alarm from a bunk nobody is in.', 'A docking computer asking for a ship.'],
    ring:   ['Your own call sign, one orbit old.', 'A clean tone from the photon ring.', 'Two copies of one pulse, a breath apart.', 'Light that has been round the hole and back.', 'A faint countdown, arriving twice.', 'An echo of something this station has not said yet.', 'A thin whistle that bends as it goes past.'],
    skirt:  ['Slow, red, patient.', 'Knocking from the edge.', 'A voice stretched very long.', 'A hum lower than the antenna should hear.', 'Three notes, hours apart.', 'A carrier wave with nothing on it, then something.', 'Breathing, or a pump. Hopefully a pump.']
  };
  var SIG_B = {
    debris: ['It is still counting and has reached a very large number.', 'It says "...left the kettle on..." and stops.', 'The Faculty says thermal stress. Pip says Morse.', 'It lists a lunch order. Twelve soups.', 'It plays four bars of a song and apologises.', 'It wants to know if the shift is over.', 'Vik says she has fixed one of those. It was rude then too.'],
    ring:   ['It went all the way around to find you.', 'The Faculty asks for quiet and does not get it.', 'One copy took the long way.', 'Flux says the frequency matches our own coffee machine.', 'Rook would like to know who authorised it.', 'It is slightly bluer than when it left.', 'The second copy has one extra click in it.'],
    skirt:  ['It repeats the station name with one letter different.', 'Horizon says it cannot be knocking.', 'It takes a minute to say "hello".', 'The cats both turn to face the speaker.', 'The Faculty writes it down and underlines it twice.', 'It stops exactly when someone leans in.', 'Nobody volunteers to answer.']
  };
  var SIG_TAIL = {
    hullbad: ['It is hard to hear over the hull alarm.', 'The cracked plating buzzes along with it.'],
    close:   ['This close in, it arrives loud and nearly on time.', 'We are so deep that it sounds like next door.'],
    far:     ['Out this far it is thin and late.', 'You catch only the tail of it from way out here.']
  };
  var SIG_WX = {
    flare: ['A disk flare washes half of it out.', 'The flare adds a hiss like frying.', 'It arrives riding the flare, far too loud.', 'Light from the flare gets here in the middle of it.'],
    swell: ['A tidal swell stretches the last word.', 'The swell bends the pitch down, then up.', 'The tide pulls it apart and puts it back.', 'It wobbles as the swell goes under the station.']
  };
  function sigLog(s, src, n) {
    if (n % 3 === 1 && threadOpen(s)) return { text: THREAD[s.words.thread], th: s.words.thread };
    var t = pick(s, 'A' + src, SIG_A[src]) + ' ' + pick(s, 'B' + src, SIG_B[src]);
    var k = hullBand(s) === 'bad' ? 'hullbad' : deepBand(s) === 'close' ? 'close' : deepBand(s) === 'far' ? 'far' : null;
    var wx = weather(s);
    if (wx) return { text: t + ' ' + pick(s, 'S' + wx.kind, SIG_WX[wx.kind]), wx: wx.kind };
    if (k && n % 2 === 0) t += ' ' + pick(s, 't' + k, SIG_TAIL[k]);
    return { text: t };
  }

  // Returns the part number (1-based) if this log moved the thread on, else 0.
  function hear(s, log) {
    if (!log || log.th !== s.words.thread || !threadOpen(s)) return 0;
    return ++s.words.thread;
  }

  // ---------- the hole reacts ----------
  var AWAY = {
    short: ['you stepped out for a while. the station hummed to itself. i listened.', 'gone a few hours. nothing fell in that i did not expect.', 'you were away. the cats took your chair. i watched them do it.', 'a quiet stretch without you. the lamps stayed on. so did i.', 'you came back. people who leave do not always. i keep count.'],
    long:  ['you were gone most of a day. i turned a great many times. you missed all of them.', 'a long absence. the station kept your place. i kept the station.', 'for you it was sleep, or work. for me it was the same moment as yesterday, only longer.', 'you were away a long time. i practised not minding.', 'back at last. your collectors never asked where you were. i wondered.'],
    days:  ['days. the station stopped working after a while and simply waited. i know how that is.', 'you were gone so long the cats began reporting to me.', 'i had started to think of this as my station. you may have it back.', 'a very long time, by your clocks. welcome back. i mean it, which is new.']
  };
  var RAWROW = {
    3:  ['three trips with empty pockets. you are either confident or in a hurry.', 'no kits, three times running. i am paying closer attention now.'],
    5:  ['five raw runs in a row. rook has started a file. i have had one for a while.', 'five times you have sent them to me with nothing. i take it as a compliment. rook does not.'],
    8:  ['eight. at this point the rations are just decoration.', 'eight raw runs. the crew pack their own snacks now and say nothing about it.'],
    more: ['still no kits. i no longer think this is an accident.', 'another long raw streak. luck is not a thing i make. i only watch it run out.', 'you keep rolling the dice at my edge. i do not own the dice. i wish i did.']
  };
  var RAWBREAK = ['you packed them a lunch this time. i saw. it was nice.', 'kits again. rook exhaled so hard the hull gauge moved.', 'the raw streak is over. someone checked the straps twice.'];
  var RAWCAUGHT = ['{n} went out with nothing and i caught them. i did not even have to try.', 'no kits, and now no {n}. i am only holding them. you should still hurry.', '{n} travelled light. light is exactly what i am good at bending.'];
  function awayLine(s, sec) {
    if (!(sec >= 7200)) return '';
    var k = sec >= 172800 ? 'days' : sec >= 28800 ? 'long' : 'short';
    return pick(s, 'w' + k, AWAY[k]);
  }
  // Called for hand launches. Counts raw runs in a row; returns a diary line at 3, 5, 8 and every 5 after, or when a long streak ends.
  function rawLine(s, raw) {
    var w = s.words;
    if (!raw) { var was = w.rawRow; w.rawRow = 0; return was >= 3 ? pick(s, 'rb', RAWBREAK) : ''; }
    var n = ++w.rawRow;
    var k = n === 3 || n === 5 || n === 8 ? n : n > 8 && (n - 8) % 5 === 0 ? 'more' : 0;
    return k ? pick(s, 'r' + k, RAWROW[k]) : '';
  }
  function caughtLine(s, name) { return pick(s, 'rc', RAWCAUGHT).replace(/\{n\}/g, name); }

  // ---------- crew chatter: bonded pairs, both home ----------
  var PAIRS = {
    'flux+pip': [
      [['pip', 'I brought you a battery.'], ['flux', 'This is a tin of beans.'], ['pip', 'Beans are power.']],
      [['flux', 'Who plugged a lava lamp into the core bus?'], ['pip', 'Morale did.'], ['flux', '...Morale can stay.']],
      [['pip', 'If I find a second reactor, can we keep it?'], ['flux', 'No.'], ['pip', 'What if it follows me home?']],
      [['flux', 'You still owe me a fuse.'], ['pip', 'I pulled you out of the dark.'], ['flux', 'Two fuses, then we are even.']],
      [['pip', 'Teach me the breaker panel.'], ['flux', 'Rule one: not with a crowbar.'], ['pip', 'Is there a rule two?']]],
    'pip+vik': [
      [['vik', 'Put the salvage down and sit.'], ['pip', 'It is only a small engine.'], ['vik', 'Then it can sit too.']],
      [['pip', 'You came all the way out for me.'], ['vik', 'You had my good wrench.'], ['pip', 'Sure. The wrench.']],
      [['vik', 'Did you sleep?'], ['pip', 'I closed one eye at a time.'], ['vik', 'Bed. Both eyes.']],
      [['pip', 'I fixed the hatch!'], ['vik', 'It opens both ways now.'], ['pip', 'Bonus way.']],
      [['vik', 'That is not where the sealant goes.'], ['pip', 'It is where it went.'], ['vik', 'Hold still. It is in your hair.']]],
    'pip+rook': [
      [['rook', 'Checklist before you touch that.'], ['pip', 'I touched it already.'], ['rook', 'Checklist after, then.']],
      [['pip', 'You called me reckless in your report.'], ['rook', 'I also called you irreplaceable.'], ['pip', '...Page number?']],
      [['rook', 'What is in the bag?'], ['pip', 'Opportunity.'], ['rook', 'It is ticking.']],
      [['pip', 'Snack? Recovered from a wreck.'], ['rook', 'How old?'], ['pip', 'Vintage.']],
      [['rook', 'I have drafted nine rules for you.'], ['pip', 'Is rule one "be amazing"?'], ['rook', 'Rule one is "clip on".']]],
    'flux+vik': [
      [['vik', 'You have been awake since the last orbit.'], ['flux', 'The grid is unbalanced.'], ['vik', 'So are you. Lie down.']],
      [['flux', 'I gave your workbench its own circuit.'], ['vik', 'That is the nicest thing anyone has done.'], ['flux', 'It kept tripping mine.']],
      [['vik', 'Hold this pipe.'], ['flux', 'It is live.'], ['vik', 'Then hold it carefully.']],
      [['flux', 'The humming out there. Did you hear it too?'], ['vik', 'I heard it.'], ['flux', 'Okay. Good. Tea?']],
      [['vik', 'One more cable and you are finished for today.'], ['flux', 'Define one.'], ['vik', 'Less than this.']]],
    'flux+rook': [
      [['rook', 'That breaker is labelled "probably".'], ['flux', 'It is a very honest label.'], ['rook', 'Relabel it.']],
      [['flux', 'I can get ten percent more out of the core.'], ['rook', 'Can you get it back in?'], ['flux', '...Seven percent.']],
      [['rook', 'Your tether line was excellent.'], ['flux', 'You checked it.'], ['rook', 'Four times. That is praise.']],
      [['flux', 'Cards later?'], ['rook', 'Only if you stop counting them.'], ['flux', 'I count everything. It is relaxing.']],
      [['rook', 'I logged the flicker in bay two.'], ['flux', 'That is the cats on the switch.'], ['rook', 'Then I logged the cats.']]],
    'rook+vik': [
      [['rook', 'You signed off the hull without a second check.'], ['vik', 'You are the second check.'], ['rook', '...Acceptable.']],
      [['vik', 'Sit down. You have been standing watch all shift.'], ['rook', 'Somebody must.'], ['vik', 'Watch from the chair.']],
      [['rook', 'I made tea at the recommended temperature.'], ['vik', 'To the degree?'], ['rook', 'To the tenth.']],
      [['vik', 'Admit it, you liked the rescue.'], ['rook', 'I liked the ending.'], ['vik', 'Close enough.']],
      [['rook', 'The others are still up.'], ['vik', 'Not for long.'], ['rook', 'I will dim the lights.']]]
  };
  var AROUND = {
    bad:   [['rook', 'Hull first. Gossip after.'], ['vik', 'Nobody relax until that hull is patched.']],
    close: [['flux', 'We are deep. Even the kettle sounds slow from outside.'], ['pip', 'Look how big it is today.']],
    raw:   [['rook', 'About these trips with no kits. I have remarks.'], ['pip', 'No kits means more room for loot, right? Right?']],
    thread: [['flux', 'Did you hear that other log? It had our call sign.'], ['vik', 'That voice on the radio knew about the cats.']]
  };
  function pairKey(a, b) { return a < b ? a + '+' + b : b + '+' + a; }
  function pairs(s, ids) {
    var out = [], seen = {};
    ids.forEach(function (id) {
      var b = s.crew[id].bond;
      if (!b || b === id || !s.crew[b] || s.crew[id].status !== 'ready' || s.crew[b].status !== 'ready') return;
      var k = pairKey(id, b);
      if (PAIRS[k] && !seen[k]) { seen[k] = 1; out.push(k); }
    });
    return out;
  }
  var CHAT_EVERY = 240;      // station seconds per exchange
  // What is being said right now (or null). Reads the save and changes nothing, so it can be drawn at any time.
  function chatter(s, ids) {
    var p = pairs(s, ids);
    if (!p.length) return null;
    var t = Math.floor(s.clock / CHAT_EVERY), k = p[t % p.length], list = PAIRS[k];
    var lines = list[Math.floor(t / p.length) % list.length].slice();
    var ctx = hullBand(s) === 'bad' ? 'bad' : s.words.rawRow >= 3 ? 'raw' : t % 4 === 1 && s.words.thread > 0 ? 'thread' : t % 4 === 3 && deepBand(s) === 'close' ? 'close' : null;
    if (ctx) {
      var names = k.split('+'), extra = AROUND[ctx].filter(function (l) { return names.indexOf(l[0]) >= 0; });
      if (extra.length) lines.push(extra[t % extra.length]);
    }
    return { key: k + ':' + t + ':' + (ctx || ''), pair: k.split('+'), lines: lines };
  }

  // ---------- v0.3.12 Away Team: trip cards, built from a place line + a situation + (sometimes) a lead's aside ----------
  var BEAT_AT = {
    debris: ['Grit on the visor.', 'Deep in the wreck field.', 'A torn hull blocks half the view.', 'Loose bolts ping off the ship.', 'Rust flakes drift past the lamp.', 'Inside a gutted cargo bay.', 'A dead tug rolls slowly overhead.', 'Cables everywhere, all of them cold.'],
    ring:   ['Clean white light on every side.', 'On the bright lane of the ring.', 'The stars are drawn into thin lines.', 'Your own running lights arrive from behind.', 'Everything is sharp and glassy here.', 'Riding the ring at full glare.', 'The light goes round and comes back.', 'Not a shadow anywhere.'],
    skirt:  ['Red dark, very slow.', 'Close to the edge now.', 'The lamp reaches about two metres.', 'Below is nothing at all.', 'The radio drops to a murmur.', 'Something tugs at the boots.', 'The clock on the dash crawls.', 'No stars on the downhill side.']
  };
  var BEAT_GOOD = {      // push on: the signs are steady
    debris: ['Ahead the wreckage has settled and nothing is turning.', 'A wide gap is holding open and the plates are still.', 'The scrap cloud ahead is thinning out.', 'A cargo hold ahead, hatch open, frame solid.', 'The tumbling hull has drifted well clear.'],
    ring:   ['The light ahead is even and the readings are flat.', 'The lane is steady and the flicker has stopped.', 'The glare is easing and the instruments agree.', 'A calm stretch: every gauge sits still.', 'The pulse from ahead is slow and regular.'],
    skirt:  ['The pull has eased and the needle is steady.', 'The dark ahead is quiet and the hull has stopped creaking.', 'The tide reading is falling.', 'A still pocket ahead, and the tether hangs slack.', 'The signal ahead is clear and getting clearer.']
  };
  var BEAT_BAD = {       // push on: something is wrong
    debris: ['Ahead the wreckage is spinning faster and hitting itself.', 'The gap is closing as a big plate swings in.', 'Something large is grinding toward the lane.', 'The hold ahead is buckling, frame cracked.', 'A fresh cloud of shards is spreading this way.'],
    ring:   ['The light ahead is strobing and the readings jump.', 'A flare is building along the lane.', 'The instruments disagree with each other, badly.', 'The glare is climbing and the visor is complaining.', 'The pulse ahead is speeding up.'],
    skirt:  ['The pull is rising and the needle will not settle.', 'The hull creaks louder with every metre.', 'The tide reading is climbing.', 'The tether is drawing tight on its own.', 'The signal ahead is breaking apart.']
  };
  var BEAT_OTHER = {
    spend:  { debris: ['A jammed crate looks full. Open it with fresh cutters, or yank it.', 'The haul net is fraying. Patch it, or hope.', 'A sealed locker. Proper tools, or a boot.', 'A fuel cell hisses on a good pile. Cap it, or grab fast.'],
              ring: ['The sample jar is fogging. Use a clean one, or keep going.', 'A collector vane is loose. Fix it, or let it flap.', 'The filter is nearly full. Swap it, or push it.', 'A bright knot of matter drifts by. Scoop it carefully, or lunge.'],
              skirt: ['The tether reel is sticking. Grease it, or force it.', 'The lamp is dying over something good. New cell, or work blind.', 'Frost on the seals. Treat them, or carry on.', 'A slow, heavy cache. Winch it properly, or haul by hand.'] },
    radio:  { debris: ['An old transmitter is still looping a cargo list.'], ring: ['A transmission has been circling the ring. Tune it.', 'A beacon pulses in colours. It might mark a cache.', 'Your own channel returns with extra notes on it.', 'Someone\u2019s survey log is still going round out here.'],
              skirt: ['A very slow voice is reading coordinates. Tune it.', 'Something taps a pattern from below.', 'A red carrier wave, spelling something out.', 'An old crew log, stretched long. It may say where they stored things.'] },
    path:   { debris: ['Three lanes through the heavy wreck cores. Take the lightest pull.', 'The big hulks have their own gravity. Pick the gentlest way through.', 'Plot a route between the wreck masses.'],
              ring: ['Knots of mass along the ring. Take the lane with the least pull.', 'The wells bend the light three ways. Pick the weakest.', 'Thread between the wells.'],
              skirt: ['Three ways down, each past deep wells. Take the lightest.', 'The wells are steep here. Pick the lane that pulls least.', 'Choose a line between the gravity wells.'] }
  };
  var BEAT_SAY = ['', '', 'Pip would go.', 'Rook is taking notes.', 'Vik says mind your gloves.', 'Flux is watching the charge.', 'Your call.', 'No rush. Some rush.'];
  function beatText(s, dest, type, good) {
    var mid = type === 'push' ? pick(s, 'b' + (good ? 'g' : 'b') + dest, (good ? BEAT_GOOD : BEAT_BAD)[dest]) : pick(s, 'b' + type + dest, BEAT_OTHER[type][dest]);
    var say = pick(s, 'bsay', BEAT_SAY);
    return pick(s, 'ba' + dest, BEAT_AT[dest]) + ' ' + mid + (say ? ' ' + say : '');
  }

  function fresh() { return { n: 0, recent: [], thread: 0, rawRow: 0 }; }
  function repair(w) {
    var f = fresh();
    if (!w || typeof w !== 'object' || Array.isArray(w)) return f;
    function int(v, max) { return v > 0 && isFinite(v) ? Math.min(Math.floor(v), max) : 0; }
    f.n = int(w.n, 1e12); f.thread = int(w.thread, THREAD.length); f.rawRow = int(w.rawRow, 1e9);
    if (Array.isArray(w.recent)) f.recent = w.recent.filter(function (x) { return typeof x === 'string'; }).slice(-RECENT_MAX);
    return f;
  }

  var API = { fresh: fresh, repair: repair, radioLog: radioLog, sigLog: sigLog, hear: hear, THREAD: THREAD, awayLine: awayLine, rawLine: rawLine, caughtLine: caughtLine,
    beatText: beatText, BEAT_GOOD: BEAT_GOOD, BEAT_BAD: BEAT_BAD, chatter: chatter, PAIRS: PAIRS, CHAT_EVERY: CHAT_EVERY, weather: weather, WX_EVERY: WX_EVERY, WX_LEN: WX_LEN, WXLINE: WXLINE, SIG_WX: SIG_WX, OPEN: OPEN, PLACE: PLACE, SELF: SELF, HULL: HULL, DEEP: DEEP, SIG_A: SIG_A };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.EHWords = API;
})(typeof self !== 'undefined' ? self : this);
