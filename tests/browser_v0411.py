"""v0.4.1.1 HUD layout: Home, tabs, gear, uplink dish, hold to launch, old saves, phone to 3 screens."""
import asyncio, os, subprocess, sys, tempfile, time, json
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SHOTS=tempfile.mkdtemp()
from playwright.async_api import async_playwright
SETUP="""(()=>{const S=__EH.S,E=__EH.E;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=S.flags.firstLaunch=S.flags.firstStrand=S.flags.deep=S.flags.xpIntro=S.flags.firstWorkshop=true;S.upg.bay2=true;S.set.tut=false;
S.bld={collector:30,lab:20,farm:20};S.obs={rings:6,lv:[3,0,0,0,0,0]};S.op.solved={nohair:true,area:true};S.trips.debris=3;S.trips.ring=2;S.trips.skirt=1;S.meta.runs=1;S.meta.bank=9;S.hull=70;S.orbit=2;
Object.assign(S.res,{energy:2e8,research:9e7,supplies:5e7,exotic:500,scrap:2000,lens:1000});S.queue=[];S.sig.cur={n:3,src:'ring',text:'hello',wx:''};S.words.thread=1;})()"""
srv=subprocess.Popen(['python3','-m','http.server','8903','-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
fails=[]
def check(n,c,x=''):
    print(('PASS ' if c else 'FAIL ')+n+('' if c else f' {x}'))
    if not c: fails.append(n)
URL='http://localhost:8903/index.html?nointro'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('CHROME') or None)
        async def open_(w,h,touch=False,init=None,rm=False):
            ctx=await b.new_context(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch,service_workers='block',reduced_motion='reduce' if rm else 'no-preference')
            if init: await ctx.add_init_script(init)
            g=await ctx.new_page(); errs=[]
            g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m: m.type=='error' and errs.append(m.text))
            await g.goto(URL); await g.wait_for_timeout(900); return g,errs
        async def clear(g):
            for _ in range(8):
                if await g.locator('[data-act=ok]:visible').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(250)
        ev=lambda g,s:g.evaluate(s)
        over="(()=>{const d=document.documentElement;return d.scrollWidth-d.clientWidth})()"
        # new save
        g,errs=await open_(390,844,True); await clear(g)
        check('new save: home tab, no scoop button', await g.locator('#nav button.on').get_attribute('data-id')=='home' and await g.locator('.scoop').count()==0)
        check('new save: trips/gear/deep locked', await g.locator('#nav button:disabled').count()==3)
        await g.screenshot(path=SHOTS+'/new.png')
        await ev(g,'__EH.S.res.energy=100')
        await g.wait_for_timeout(900)
        check('new save: build offered on Home', await g.locator('#panel [data-act=buy]').count()==1)
        await g.click('#panel [data-act=buy]'); await g.wait_for_timeout(600)
        check('new save: bought from Home', await ev(g,'__EH.S.bld.collector')>=2 or await ev(g,'__EH.S.bld.lab+__EH.S.bld.farm')>=1)
        check('new: no errors', not errs, errs[:4])
        # phone late game
        g,errs=await open_(390,844,True); await clear(g); await ev(g,SETUP)
        await ev(g,"(()=>{const S=__EH.S;S.set.tut=true;S.sig.cur=null})()"); await g.wait_for_timeout(900)
        await ev(g,"__EH.S.set.tut=false"); await g.wait_for_timeout(500)
        if await g.locator('#signalfx').count(): await g.click('[data-act=plain]'); await g.wait_for_timeout(400)
        await clear(g)
        async def tab(i): await g.click(f'#nav [data-id={i}]'); await g.wait_for_timeout(450)
        for t in ('home','station','trips','gear','deep','diary'):
            await tab(t); check(f'phone {t}: no sideways scroll', await ev(g,over)<=0, await ev(g,over))
            h=await ev(g,'document.documentElement.scrollHeight'); print('   screens tall',t,round(h/844,1))
            await g.screenshot(path=SHOTS+f'/p-{t}.png')
        await tab('station'); await g.click('[data-act=stview][data-id=con]'); await g.wait_for_timeout(500)
        await g.screenshot(path=SHOTS+'/p-controls.png',full_page=True)
        check('phone controls: one orbit slider, console, power', await g.locator('[data-orbit]').count()==1 and await g.locator('.stations').count()==1 and await g.locator('[data-crank]').count()==1)
        await g.click('#gearbtn'); await g.wait_for_timeout(400)
        check('gear opens settings', await g.locator('#panel [data-act=export]').count()==1)
        await g.click('#gearbtn'); await g.wait_for_timeout(400)
        check('gear closes back to the tab', await g.locator('#nav button.on').get_attribute('data-id')=='station')
        await g.click('#dish'); await g.wait_for_timeout(400)
        check('dish with no sync opens setup', await g.locator('#panel #syurl').count()==1)
        bb=await g.locator('#dish').bounding_box(); check('dish tap area 44px', bb['width']>=40 and bb['height']>=40, bb)
        # hold to launch
        await ev(g,"(()=>{const S=__EH.S,E=__EH.E;S.expeds=[];Object.values(S.crew).forEach(c=>{c.status='ready';c.fatigue=0});E.launch(S,'debris','pip',{},undefined,false,0);S.expeds=[];Object.values(S.crew).forEach(c=>{c.status='ready';c.fatigue=0})})()")
        await tab('home'); await g.wait_for_timeout(500)
        rb=g.locator('[data-rails]'); check('home: hold-to-launch shows', await rb.count()==1)
        if await rb.count():
            await rb.scroll_into_view_if_needed(); await g.wait_for_timeout(400)
            async def hold(ms):
                bb=await rb.bounding_box(); await g.mouse.move(bb['x']+bb['width']/2,bb['y']+bb['height']/2); await g.mouse.down(); await g.wait_for_timeout(ms); await g.mouse.up()
            await hold(300); await g.wait_for_timeout(300); check('short press launches nothing', await ev(g,'__EH.S.expeds.length')==0)
            await hold(1300); await g.wait_for_timeout(600); check('full hold launches', await ev(g,'__EH.S.expeds.length')>=1)
            await g.screenshot(path=SHOTS+'/p-home-out.png',full_page=True)
        await tab('trips')
        full=await ev(g,'__EH.S.expeds.length>=__EH.E.bayCap(__EH.S)')
        if full:
            check('planner folded when rails full', await g.locator('[data-act=launch]').count()==0 and await g.locator('[data-act=auto]').count()==1)
            await g.click('[data-act=planopen]'); await g.wait_for_timeout(400)
            check('planner unfolds', await g.locator('[data-act=launch]').count()==1)
        check('phone: no errors', not errs, errs[:4])
        # old saves
        for name in ('0.1.0','0.2.0','0.3.0'):
            raw=open(os.path.join(ROOT,f'tests/fixtures/save-v{name}.json')).read()
            g,errs=await open_(390,844,True,f"if(!sessionStorage.x){{sessionStorage.x=1;localStorage.setItem('eh_save_v1',{json.dumps(raw)})}}")
            await clear(g); want=json.loads(raw)['bld']['collector']
            got=await ev(g,'__EH.S.bld.collector'); 
            check(f'v{name} save loads', got==want and not errs, (got,want,errs[:3]))
        # wide layouts
        for w,h,n in ((1280,720,0),(1920,1080,0),(2560,1440,0),(5120,1440,2),(7680,1440,3)):
            g,errs=await open_(w,h); await clear(g); await ev(g,SETUP); await g.wait_for_timeout(900); await clear(g)
            if await g.locator('#signalfx').count(): await g.click('[data-act=plain]'); await g.wait_for_timeout(500)
            await ev(g,"__EH.S.set.tut=false"); await g.wait_for_timeout(600); await clear(g)
            cls=await ev(g,'document.body.className'); check(f'{w}: mode', ('bridge' in cls)==(n>0), cls)
            check(f'{w}: no sideways scroll', await ev(g,over)<=0)
            for sel in ('[data-crank]','[data-orbit]','[data-act=launch]','[data-act=wsbuy]','[data-act=ring]','.logtabs','.strip'):
                c=await g.locator(sel).count(); check(f'{w}: {sel} present', c>=1, c)
            check(f'{w}: nothing doubled', await g.locator('.strip').count()==1 and await g.locator('[data-orbit]').count()==1 and await g.locator('.radar,.vitals,.telem').count()==0)
            check(f'{w}: log short', await g.locator('#sec-diary .entry').count()<=8)
            await g.screenshot(path=SHOTS+f'/w{w}.png')
            await g.click('#gearbtn'); await g.wait_for_timeout(500)
            check(f'{w}: settings open', await g.locator('[data-act=export]').count()==1)
            await g.screenshot(path=SHOTS+f'/w{w}-set.png')
            await g.click('#gearbtn'); await g.wait_for_timeout(500)
            check(f'{w}: settings close', await g.locator('[data-act=export]').count()==0 and await g.locator('[data-act=launch]').count()==1)
            check(f'{w}: no errors', not errs, errs[:4])
        g,errs=await open_(844,390,True); await clear(g); await ev(g,SETUP); await g.wait_for_timeout(900)
        if await g.locator('#signalfx').count(): await g.click('[data-act=plain]')
        await ev(g,"__EH.S.set.tut=false"); await g.wait_for_timeout(600); await clear(g)
        await g.screenshot(path=SHOTS+'/land.png'); check('landscape: gear tappable, no errors', await g.locator('#gearbtn').is_visible() and not errs, errs[:3])
        g,errs=await open_(390,844,True,"localStorage.setItem('eh_theme_v1','light')",True); await clear(g); await ev(g,SETUP); await g.wait_for_timeout(900)
        if await g.locator('#signalfx').count(): await g.click('[data-act=plain]')
        await ev(g,"__EH.S.set.tut=false"); await g.wait_for_timeout(600); await clear(g)
        await g.screenshot(path=SHOTS+'/light.png'); check('light + reduced motion: no errors', not errs, errs[:3])
        await b.close()
    print('FAILS',len(fails),fails)
try: asyncio.run(main())
finally: srv.kill()
sys.exit(1 if fails else 0)
