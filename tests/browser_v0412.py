"""v0.4.1.2 Salvage: Gear tab, tracker, hull forecast, no Scoop button, phone / 2 / 3 screens."""
import asyncio, os, subprocess, tempfile, time
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SHOTS=os.environ.get('SHOTS') or tempfile.mkdtemp()
from playwright.async_api import async_playwright
SETUP="""(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=S.flags.firstLaunch=S.flags.deep=S.flags.xpIntro=S.flags.firstStrand=true;S.set.tut=false;S.queue=[];S.sig.cur=null;
S.bld={collector:30,lab:20,farm:20};S.obs={rings:2,lv:[0,0]};S.trips.debris=3;S.orbit=8;Object.assign(S.res,{energy:2e8,research:9e7,supplies:5e7,exotic:500,scrap:2000,lens:1000});S.sal.parts={plating:13,optics:6,cores:1};})()"""
srv=subprocess.Popen(['python3','-m','http.server','8904','-d',ROOT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
fails=[]
def check(n,c,x=''):
    print(('PASS ' if c else 'FAIL ')+n+('' if c else f' {x}'))
    if not c: fails.append(n)
over="(()=>{const d=document.documentElement;return d.scrollWidth-d.clientWidth})()"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--no-sandbox'], executable_path=os.environ.get('CHROME') or None)
        async def open_(w,h,touch=False,init=None):
            ctx=await b.new_context(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch,service_workers='block')
            if init: await ctx.add_init_script(init)
            g=await ctx.new_page(); errs=[]
            g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m: m.type=='error' and errs.append(m.text))
            await g.goto('http://localhost:8904/index.html?nointro'); await g.wait_for_timeout(900)
            for _ in range(6):
                if await g.locator('[data-act=ok]:visible').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(200)
            return g,errs
        g,errs=await open_(390,844,True)
        check('new: no Scoop button, one Collector', await g.locator('.scoop').count()==0 and await g.evaluate('__EH.S.bld.collector')==1)
        await g.screenshot(path=SHOTS+'/new.png')
        check('new: no errors', not errs, errs[:4])
        g,errs=await open_(390,844,True); await g.evaluate(SETUP); await g.wait_for_timeout(900)
        async def tab(i): await g.click(f'#nav [data-id={i}]'); await g.wait_for_timeout(500)
        await tab('home'); check('home offers a salvage build', await g.locator('#panel [data-act=gbuild]').count()==1); await g.screenshot(path=SHOTS+'/p-home.png')
        await tab('gear')
        check('gear: tracker, 12 entries', await g.locator('#panel .next').count()>=1 and await g.locator('#panel [data-act=gbuild]').count()==12)
        check('gear fits the phone', await g.evaluate(over)<=0, await g.evaluate(over))
        await g.screenshot(path=SHOTS+'/p-gear.png',full_page=True)
        await g.click('#panel [data-id=pring][data-act=gbuild]'); await g.wait_for_timeout(500)
        check('built the passage', await g.evaluate('!!__EH.S.sal.built.pring && __EH.S.sal.parts.plating===7'))
        await g.click('#panel [data-id=black][data-act=gbuild]'); await g.wait_for_timeout(500)
        check('Black Box fitted', await g.evaluate("__EH.S.sal.gear.join()")=='black')
        await g.click('#panel [data-id=black][data-act=gslot]'); await g.wait_for_timeout(400)
        check('taken off', await g.evaluate("__EH.S.sal.gear.length")==0)
        await g.click('#panel [data-id=frame1][data-act=gtrack]'); await g.wait_for_timeout(400)
        check('tracking Frame I', 'Tide Frame I' in await g.locator('#panel .next').first.inner_text())
        await tab('trips')
        t=await g.locator('#panel').inner_text()
        check('planner: locked skirt says how, parts shown', 'Skirt passage' in t and 'Plating' in t)
        check('planner: unbuilt kits hidden', await g.locator('#panel .kit').count()==1)
        await g.screenshot(path=SHOTS+'/p-trips.png',full_page=True)
        await tab('station'); await g.click('[data-act=stview][data-id=con]'); await g.wait_for_timeout(600)
        t=await g.locator('#panel').inner_text(); check('forecast before moving', 'At 4 Rs:' in t, t[:600])
        await g.screenshot(path=SHOTS+'/p-orbit.png',full_page=True)
        await g.evaluate("__EH.S.orbit=12"); await g.wait_for_timeout(900)
        check('past rating warning', 'Past the Frame rating' in await g.locator('#panel').inner_text())
        check('phone: no errors', not errs, errs[:4])
        for name,w,h,init in (('three',7680,1440,None),('three-small',5760,1080,None),('two',3840,1080,None),('wide',1920,1080,None)):
            g,errs=await open_(w,h,False,init); await g.evaluate(SETUP)
            if name=='two': await g.evaluate("localStorage.setItem('eh_bridge','2')")
            await g.wait_for_timeout(1200)
            check(name+': gear and tracker on screen', await g.locator('#sec-gear [data-act=gbuild], .half [data-act=gbuild]').count()>=12)
            check(name+': no sideways scroll, no errors', await g.evaluate(over)<=0 and not errs, (await g.evaluate(over),errs[:3]))
            print('   ',name,await g.evaluate("document.body.className"))
            await g.screenshot(path=SHOTS+f'/{name}.png')
        await b.close()
    print('ALL PASS' if not fails else f'{len(fails)} FAILED'); print(SHOTS)
try: asyncio.run(main())
finally: srv.kill()
