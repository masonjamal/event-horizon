"""v0.3.11 Signs of Life part two: ships out and back, cat moods, station hum, space weather. Both themes, reduced motion, calm scene."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8811; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.firstLaunch=true;S.flags.firstStrand=true;S.set.tut=false;S.upg.bay2=true;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e6,research:9e5,supplies:5e5,exotic:50});S.queue=[]})()"
# put the station clock inside a spell of the wanted kind
AT = "k=>{const S=__EH.S,W=__EH.E.words;for(let t=Math.ceil(S.clock);;t++){const w=W.weather({clock:t});if(w&&w.kind===k&&w.p>0.25&&w.p<0.35){S.clock=t;return t}}}"
CALM = "()=>{const S=__EH.S,W=__EH.E.words;for(let t=Math.ceil(S.clock);;t++){if(!W.weather({clock:t})&&!W.weather({clock:t+60})){S.clock=t;return t}}}"
TRIPS = "f=>{const S=__EH.S,c=S.clock;S.expeds=[{id:501,rail:0,dest:'skirt',lead:'pip',start:c-100*f,end:c+100*(1-f),pay:1},{id:502,rail:1,dest:'ring',lead:'flux',start:c-100*(1-f),end:c+100*f,pay:1}];S.crew.pip.status='away';S.crew.flux.status='away'}"
async def clear(g):
    for _ in range(5):
        if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(300)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for theme in ('dark', 'light'):
            for w, h, touch in ((360, 780, True), (412, 891, True), (1280, 720, False), (2560, 1440, False)):
                t = f'{theme} {w}: '; wide = w >= 1000
                ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
                await ctx.add_init_script(f"try{{localStorage.setItem('eh_theme_v1','{theme}')}}catch(e){{}}")
                g = await ctx.new_page(); errs = []
                g.on('pageerror', lambda e: errs.append(str(e)))
                g.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
                wait = g.wait_for_timeout
                await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(800)
                await g.evaluate(SETUP); await g.evaluate(CALM); await g.evaluate(TRIPS, 0.25); await wait(1200); await clear(g)
                fx = await g.evaluate('__EH.scene.fx')
                check(t + 'one ship out, one coming home', sorted(s['home'] for s in fx['ships']) == [False, True], fx)
                check(t + 'calm space', fx['weather'] is None)
                await g.locator('#scene').screenshot(path=f'{SHOTS}/v0311-{theme}-{w}-ships.png')
                # dock and launch rings
                await g.evaluate("(()=>{const S=__EH.S;S.expeds.pop();S.crew.flux.status='ready'})()"); await wait(250)
                check(t + 'docking ring', (await g.evaluate('__EH.scene.fx'))['pulses'] >= 1)
                await wait(1400)
                await g.evaluate("(()=>{const S=__EH.S,c=S.clock;S.expeds.push({id:503,rail:1,dest:'debris',lead:'flux',start:c,end:c+90,pay:1});S.crew.flux.status='away'})()"); await wait(250)
                check(t + 'launch ring', (await g.evaluate('__EH.scene.fx'))['pulses'] >= 1)
                for kind in ('flare', 'swell'):
                    await g.evaluate(AT, kind); await wait(700)
                    fx = await g.evaluate('__EH.scene.fx')
                    check(t + kind + ' in the scene', fx['weather'] == kind, fx)
                    check(t + kind + ': cats look up', fx['cats'][0] == 'watch', fx)
                    await g.locator('#scene').screenshot(path=f'{SHOTS}/v0311-{theme}-{w}-{kind}.png')
                    await g.evaluate("(()=>{const S=__EH.S;S.sig.cur=null;S.sig.listen=0;S.sig.n=2})()")
                    await clear(g)
                    if not wide: await g.click('#nav button:has-text("Trips")'); await wait(300)
                    await g.click('[data-act=siglisten]'); await wait(600)
                    tag = g.locator('.radio .wxtag.' + kind)
                    check(t + kind + ' on the radio', await tag.count() == 1 and await g.locator('.radio .log.wx-' + kind).count() == 1)
                    await tag.scroll_into_view_if_needed(); await g.screenshot(path=f'{SHOTS}/v0311-{theme}-{w}-radio-{kind}.png')
                    if not wide: await g.click('#nav button:has-text("Station")'); await wait(300); await g.evaluate('scrollTo(0,0)')
                for i, pose in enumerate((['sit','loaf'], ['groom','yawn'], ['walk','swat'], ['stretch','curl'], ['watch','loaf'])):
                    await g.evaluate('p=>__EH.scene.poseCats(p)', pose)
                    if w in (360, 1280):
                        box = await g.locator('#scene').bounding_box()
                        await g.screenshot(path=f'{SHOTS}/v0311-{theme}-{w}-cats{i}.png', clip={'x': box['x'], 'y': box['y'] + box['height'] - 52, 'width': 78, 'height': 52})
                await g.evaluate('__EH.scene.poseCats(null)')
                # hum
                await clear(g)
                if not wide: await g.click('#nav button:has-text("More")'); await wait(300)
                btn = g.locator('[data-act=sethum]')
                check(t + 'hum off by default', await btn.inner_text() == 'Off' and await g.evaluate('EHHum.state') == 'none')
                await btn.click(); await wait(1800)
                check(t + 'hum plays when on', await g.evaluate('EHHum.state') == 'running' and 0.02 < await g.evaluate('EHHum.level') <= 0.06, await g.evaluate('[EHHum.state,EHHum.level]'))
                check(t + 'choice stays on this device only', await g.evaluate("localStorage.getItem('eh_hum_v1')==='1' && !__EH.E.serialize(__EH.S).includes('hum_v1')"))
                await g.locator('[data-act=sethum]').click(); await wait(1200)
                check(t + 'hum stops when off', await g.evaluate('EHHum.state') == 'suspended')
                # tip
                await g.evaluate(AT, 'flare'); await wait(600); await clear(g)
                await g.evaluate("(()=>{const S=__EH.S;S.set.tut=true;S.tut.seen={};EHTut.TIPS.forEach(x=>{if(x.id!=='weather')S.tut.seen[x.id]=1})})()"); await wait(900)
                check(t + 'weather tip', await g.locator('text=Space weather').count() == 1)
                check(t + 'no popup', await g.locator('.veil').count() == 0)
                check(t + 'no sideways scroll', await g.evaluate('document.documentElement.scrollWidth <= innerWidth'))
                # calm scene, and the frame cost
                await g.evaluate(AT, 'swell'); await g.evaluate(TRIPS, 0.25); await wait(1500); await clear(g)
                ms = await g.evaluate("(()=>{const s=__EH.scene,t=performance.now();for(let i=0;i<120;i++)s.redraw();return (performance.now()-t)/120})()")
                check(t + 'frame cost stays low', ms < 3, ms)
                await clear(g); await g.evaluate("__EH.S.set.lite=true;__EH.scene.setLite(true)"); await wait(1600)
                fx = await g.evaluate('__EH.scene.fx')
                check(t + 'calm scene: still weather and ships, cats still, no rings', fx['weather'] == 'swell' and fx['ships'] and fx['cats'] == ['sit', 'loaf'] and fx['pulses'] == 0, fx)
                check(t + 'no page errors', not errs, errs)
                await ctx.close()
        ctx = await b.new_context(viewport={'width': 412, 'height': 891}, reduced_motion='reduce'); g = await ctx.new_page(); errs = []
        g.on('pageerror', lambda e: errs.append(str(e)))
        await g.add_init_script("try{localStorage.setItem('eh_hum_v1','1')}catch(e){}")
        await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(800)
        check('saved hum waits for a tap', await g.evaluate('EHHum.state') == 'none')
        await g.evaluate(SETUP); await g.evaluate(AT, 'flare'); await g.evaluate(TRIPS, 0.25); await g.wait_for_timeout(1500); await clear(g)
        await g.mouse.click(200, 30); await g.wait_for_timeout(1500)
        check('saved hum starts after a tap', await g.evaluate('EHHum.state') == 'running')
        fx = await g.evaluate('__EH.scene.fx')
        check('reduced motion: calm picture with weather and ships', fx['weather'] == 'flare' and len(fx['ships']) == 2 and fx['cats'] == ['sit', 'loaf'] and await g.evaluate('__EH.scene.interval') == 1000, fx)
        await g.locator('#scene').screenshot(path=f'{SHOTS}/v0311-reduced.png')
        check('reduced motion: no errors', not errs, errs)
        await ctx.close()
        await b.close()
try: asyncio.run(main())
finally: srv.terminate()
print('FAILS', len(fails))
