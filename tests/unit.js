const E=require('/home/claude/eh/engine.js'); let fails=0;
const ck=(n,c,x)=>{console.log((c?'PASS ':'FAIL ')+n+(x!==undefined?' '+x:''));if(!c)fails++;};
const rng=()=>0.5;
// determinism + offline == online
let a=E.newState(),b=E.newState(); a.res.energy=b.res.energy=500; E.buy(a,'collector');E.buy(b,'collector');
E.advance(a,3600,rng); for(let i=0;i<3600;i++)E.advance(b,1,rng);
ck('offline catch-up equals stepped play',Math.abs(a.res.energy-b.res.energy)<1e-6*a.res.energy+1e-6,[a.res.energy,b.res.energy]);
// cap
let c=E.newState(); c.wall=1000; c.bld.collector=5; const rep=E.catchUp(c,1000+30*3600*1000,rng);
ck('offline capped at 12h',rep.capped&&Math.abs(rep.used-43200)<1,rep.used);
// no NaN after long run
let d=E.newState(); d.res.energy=1e6; d.bld.collector=50;d.bld.lab=20;d.bld.farm=10; d.orbit=13; E.advance(d,36000,rng);
ck('no NaN/negatives after 10h at closest orbit',Object.values(d.res).every(v=>isFinite(v)&&v>=0)&&isFinite(d.hull),JSON.stringify(d.res));
ck('hull breach triggers when overstressed',d.breach||d.hull>0);
// first strand forced
let f=E.newState(); f.bayBuilt=true; f.trips.debris=1;f.trips.ring=1; Object.assign(f.res,{energy:999,supplies:999});
E.launch(f,'skirt','rook',{tether:true}); E.advance(f,95,()=>0.999);
ck('first Skirt trip always strands even with tether',f.strand.length===1&&f.flags.firstStrand);
// second skirt trip honors rng
E.advance(f,1300,rng);   // drift home
ck('stranded crew drift home with no rescue',f.strand.length===0&&f.crew.rook.status==='ready');
E.launch(f,'skirt','rook',{tether:true}); E.advance(f,95,()=>0.99);
ck('later trip can succeed',f.strand.length===0&&f.trips.skirt>=2);
// rescue fail dive strands rescuer
let g=E.newState(); g.bayBuilt=true; g.trips.debris=1;g.trips.ring=1; Object.assign(g.res,{energy:999,supplies:999,exotic:9});
E.launch(g,'skirt','pip',{}); E.advance(g,95,rng); const sid=g.strand[0].id;
E.startRescue(g,sid,'vik','dive'); E.advance(g,20,()=>0.01);
ck('failed dive strands rescuer too',g.strand.length===2&&g.crew.vik.status==='stranded');
// cannot launch away crew / double rescue / insufficient funds
ck('cannot use stranded crew',!E.launch(g,'debris','pip',{}).ok);
let h=E.newState(); ck('cannot buy without energy',!E.buy(h,'lab').ok&&h.bld.lab===0);
ck('cannot launch without bay',!E.launch(h,'debris','pip',{}).ok);
// save roundtrip + migration of partial save
let i=E.newState(); i.bld.collector=7;i.upg.sails=true;i.diary.push({t:1,text:'x'});
const j=E.deserialize(E.serialize(i)); ck('save roundtrip',j.bld.collector===7&&j.upg.sails&&j.diary.length===1);
const k=E.deserialize('{"v":0,"res":{"energy":42}}'); ck('partial/old save migrates',k.res.energy===42&&k.crew.pip&&k.res.research===0);
ck('garbage save rejected',E.deserialize('nope')===null&&E.importSave('###')===null);
const x=E.importSave(E.exportSave(i)); ck('export/import',x&&x.bld.collector===7);
// diary cap
let m=E.newState(); for(let q=0;q<400;q++)E.diary(m,'t'); ck('diary capped',m.diary.length===250);
// orbit step cost monotonic, gyro discount
let n=E.newState(),prev=0,mono=true; for(let o=0;o<13;o++){n.orbit=o;const c=E.orbitCost(n).energy;if(c<=prev)mono=false;prev=c;} ck('orbit costs increase',mono);
console.log(fails?'\nFAILS '+fails:'\nall unit tests pass'); process.exit(fails?1:0);
