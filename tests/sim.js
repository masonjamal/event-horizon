// Greedy bot: plays the first 2 hours to check pacing (also runs Faculty experiments and answers random events).
const EH = require('../engine.js');
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const rng = mulberry(42);
const s = EH.newState();
const log = [];
const mark = (n) => log.push((s.clock/60).toFixed(1).padStart(6)+' min  '+n);
let lastQ = 0;
for (let sec = 0; sec < 3600*2; sec++) {
  // tap 3x/sec for first 4 minutes
  if (sec < 240) for (let i=0;i<3;i++) EH.scoop(s);
  // buy: cheapest-payback building
  for (let g=0; g<5; g++) {
    const opts = EH.BUILDING_IDS.map(id => [id, EH.buildingCost(s,id)]).filter(([id,c]) => s.res.energy >= c);
    if (!opts.length) break;
    // keep ratio: labs until 2x collectors/2, farms 1 per 4 collectors
    let pick = 'collector';
    if (s.bld.lab < Math.floor(s.bld.collector/3)+1 && s.bld.collector>=3) pick='lab';
    if (s.bld.farm < Math.floor(s.bld.collector/5) && s.bld.collector>=5) pick='farm';
    if (EH.buy(s,pick).ok) {} else if (!EH.buy(s,'collector').ok) break;
  }
  for (const id of EH.UPGRADE_IDS) if (EH.upgradeVisible(s,id) && EH.canPay(s,EH.UPGRADES[id].cost)) { EH.buyUpgrade(s,id); mark('upgrade '+id); }
  for (const id of EH.XP_IDS) if (EH.xpCanStart(s,id).ok && EH.startExperiment(s,id).ok) mark('experiment start '+id);
  if (s.ev.pending && sec % 5 === 0) { const cs = EH.eventChoices(s).filter(c=>c.can); const c = cs[Math.floor(rng()*cs.length)]; const ev = s.ev.pending.id; if (c && EH.chooseEvent(s,c.id,rng).ok) mark('RANDOM EVENT '+ev+' -> '+c.id); }
  if (s.flags.deep && !s.__deep) { s.__deep = 1; mark('Deep tab unlocked'); }
  if (s.flags.signal && !s.bayBuilt && EH.buildBay(s).ok) mark('bay built');
  // orbit when affordable and hull ok
  if (s.hull>70) { const before=s.orbit; if (EH.orbitCloser(s).ok) mark('orbit -> '+EH.ORBITS[s.orbit]+' Rs'); }
  // expeditions: best unlocked, lead = freshest ready
  if (s.bayBuilt && s.expeds.length < EH.bayCap(s)) {
    const dests = EH.DEST_IDS.filter(d=>EH.destUnlocked(s,d)).reverse();
    for (const d of dests) {
      const leads = EH.CREW_IDS.filter(c=>EH.crewHome(s,c)&&s.crew[c].fatigue<40).sort((a,b)=>EH.tripRisk(s,d,a,{})-EH.tripRisk(s,d,b,{}));
      if (!leads.length) continue;
      const gear = {tether: s.res.supplies>60};
      const r = EH.launch(s,d,leads[0],gear);
      if (r.ok) { mark('launch '+d+' lead '+leads[0]+' risk '+(EH.riskUnknown(s,d)?'??':EH.tripRisk(s,d,leads[0],gear).toFixed(2))); break; }
    }
  }
  // rescue
  for (const st of s.strand) if (!st.rescue) {
    for (let i=0;i<st.logs.length;i++) if(!st.logs[i].decoded && EH.decode(s,st.id,i).ok) mark('decode log');
    const rescuers = EH.CREW_IDS.filter(c=>EH.crewHome(s,c));
    if (rescuers.length) { for (const m of ['tether','probe']) { if (EH.startRescue(s,st.id,rescuers[0],m).ok) { mark('rescue '+EH.CREW[st.crew].name+' via '+m+' risk '+EH.rescueRisk(s,st.id,rescuers[0],m).toFixed(2)); break; } } }
  }
  const nb = s.diary.length;
  EH.advance(s,1,rng);
  while (s.queue.length) { const q=s.queue.shift(); mark('EVENT: '+q.title); }
  if (sec % 600 === 599) mark(`status E=${Math.round(s.res.energy)} R=${Math.round(s.res.research)} S=${Math.round(s.res.supplies)} X=${s.res.exotic} col=${s.bld.collector} lab=${s.bld.lab} farm=${s.bld.farm} orbit=${EH.ORBITS[s.orbit]} hull=${s.hull.toFixed(0)} xp=${Object.keys(s.xp.done).length} ev=${s.ev.count}`);
}
console.log(log.join('\n'));
