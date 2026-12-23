"""v0.3.9.3e: accidental touches (scroll, sliders, holds) and the all-rails launch switch."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8799; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.firstLaunch=true;S.flags.firstStrand=true;S.upg.bay2=true;S.upg.bay3=true;S.set.tut=false;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e6,research:9e5,supplies:5e5,exotic:50,scrap:200,lens:100});S.queue=[]})()"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h, touch in ((412, 891, True), (360, 780, True), (1280, 720, False), (2560, 1440, False)):
            t = f'{w}: '
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            cdp = await ctx.new_cdp_session(g)
            ev = g.evaluate; wait = g.wait_for_timeout
            async def td(x, y): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
            async def tm(x, y): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y}]})
            async def tu(): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            async def drag(x, y, dx, dy, n=10):
                await td(x, y)
                for i in range(1, n + 1): await tm(x + dx * i / n, y + dy * i / n); await wait(16)
                await tu(); await wait(700)
            async def box(sel):
                l = g.locator(sel).first; await l.evaluate("e=>e.scrollIntoView({block:'center'})"); await wait(500)
                return await l.bounding_box()
            async def mid(sel):
                r = await box(sel); return r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
            async def press(sel):
                l = g.locator(sel).first; await box(sel); await (l.tap() if touch else l.click()); await wait(400)
            sy = lambda: ev("scrollY")
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(800)
            await ev(SETUP); await wait(900)
            for _ in range(5):
                if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await wait(300)
            if w < 1000: await press('[data-act=stview][data-id=con]')
            if touch:
                check(t + 'touch screen rules on', await ev("matchMedia('(pointer: coarse)').matches"))
                # scrolls that start on buttons
                n = lambda: ev("__EH.S.bld.collector")
                async def view(v):
                    await press(f'[data-act=stview][data-id={v}]')
                await view('mods')
                x, y = await mid('[data-act=buy][data-id=collector]'); a = await n(); s0 = await sy()
                await drag(x, y, 0, -220)
                check(t + 'scroll on hold-to-buy buys nothing', await n() == a, (a, await n())); check(t + 'and the page scrolls', await sy() > s0 + 50, (s0, await sy()))
                x, y = await mid('[data-act=buy][data-id=collector]'); a = await n()
                await td(x, y); await wait(60); await tu(); await wait(500); check(t + 'quick tap buys one', await n() == a + 1, (a, await n()))
                x, y = await mid('[data-act=buy][data-id=collector]'); a = await n()
                await td(x, y); await wait(1500); await tu(); await wait(400); check(t + 'hold still repeats', await n() >= a + 3, (a, await n()))
                await view('con'); await ev("__EH.S.hull=40"); x, y = await mid('[data-repair]'); h0 = await ev("__EH.S.hull")
                await drag(x, y, 0, -200); check(t + 'scroll on repair does nothing', await ev("__EH.S.hull") - h0 < 1.5)
                x, y = await mid('[data-repair]'); h0 = await ev("__EH.S.hull"); await td(x, y); await wait(1200); await tu()
                check(t + 'holding repairs', await ev("__EH.S.hull") - h0 > 3)
                x, y = await mid('[data-act=sw][data-id=night]'); await drag(x, y, 0, -200)
                check(t + 'scroll on a switch leaves it', await ev("__EH.S.con.night") is False)
                # sliders
                orb = lambda: g.input_value('[data-orbit]')
                r = await box('[data-orbit]'); cy = r['y'] + r['height'] / 2; o0 = await orb()
                await td(r['x'] + r['width'] * .7, cy); await wait(60); await tu(); await wait(300)
                check(t + 'tap on the track does not move', await orb() == o0, (o0, await orb()))
                r = await box('[data-orbit]'); cy = r['y'] + r['height'] / 2
                await drag(r['x'] + r['width'] * .5, cy, r['width'] * .3, 0); check(t + 'drag along the track does not move', await orb() == o0, await orb())
                r = await box('[data-orbit]'); cy = r['y'] + r['height'] / 2
                await drag(r['x'] + 15, cy, 0, -200); check(t + 'scroll from the handle does not move', await orb() == o0, await orb())
                r = await box('[data-orbit]'); cy = r['y'] + r['height'] / 2
                await drag(r['x'] + 15, cy, r['width'] * .5, 0); check(t + 'handle drag moves', int(await orb()) > int(o0) + 3, await orb())
                await ev("__EH.S.res.energy=2e6;__EH.S.res.supplies=5e5")
                r = await box('[data-lever]'); cy = r['y'] + r['height'] / 2
                await td(r['x'] + r['width'] - 6, cy); await wait(60); await tu(); await wait(300)
                check(t + 'tap on lever track does nothing', not await ev("__EH.S.oc.sys"))
                r = await box('[data-lever]'); cy = r['y'] + r['height'] / 2
                await drag(r['x'] + 15, cy, r['width'] / 2 - 15, 0); check(t + 'lever handle pulls', await ev("__EH.S.oc.sys") is not None and await ev("!!__EH.S.oc.sys"))
                # pen on the slider
                r = await box('[data-orbit]'); cy = r['y'] + r['height'] / 2
                v0 = int(await orb()); hx = r['x'] + 15 + v0 / 13 * (r['width'] - 30)
                async def pen(tp, x, y, bt): await cdp.send('Input.dispatchMouseEvent', {'type': tp, 'x': x, 'y': y, 'button': 'left', 'buttons': bt, 'pointerType': 'pen', 'clickCount': 1})
                await pen('mousePressed', hx, cy, 1)
                for i in range(1, 7): await pen('mouseMoved', hx - 20 * i, cy, 1); await wait(16)
                await pen('mouseReleased', hx - 120, cy, 0); await wait(400)
                check(t + 'pen drags the handle', int(await orb()) < v0, (v0, await orb()))
                await view('mods'); x, y = await mid('[data-act=buy][data-id=collector]'); a = await n()
                await pen('mousePressed', x, y, 1); await wait(1300); await pen('mouseReleased', x, y, 0); await wait(400)
                check(t + 'pen hold repeats', await n() >= a + 3, (a, await n()))
            else:
                n = lambda: ev("__EH.S.bld.collector")
                x, y = await mid('[data-act=buy][data-id=collector]'); a = await n()
                await g.mouse.move(x, y); await g.mouse.down(); await wait(40); check(t + 'mouse buys at once', await n() == a + 1)
                await wait(1200); await g.mouse.up(); await wait(300); check(t + 'mouse hold repeats', await n() >= a + 3)
                r = await box('[data-orbit]'); await g.mouse.click(r['x'] + r['width'] * .7, r['y'] + r['height'] / 2); await wait(300)
                check(t + 'mouse can still click the track', int(await g.input_value('[data-orbit]')) > 5)
            # a drifting event on screen must not stop the page redrawing
            await ev("(()=>{const S=__EH.S;S.ev.pending={id:'wreck',at:S.clock,exp:S.clock+600};S.upg.ergo=true})()"); await wait(900)
            check(t + 'redraws with an event waiting', await g.locator('.evbtn').count() == 1)
            await ev("__EH.S.ev.pending=null;delete __EH.S.upg.ergo"); await wait(900)
            # launch switch
            await ev("(()=>{const S=__EH.S;S.expeds=[];S.auto.plans=[{dest:'debris',lead:'pip',gear:{probes:true}},{dest:'debris',lead:'flux',gear:{raw:true}},{dest:'debris',lead:'vik',gear:{}}];['pip','flux','vik','rook'].forEach(c=>S.crew[c].status='ready');S.crew.vik.status='away'})()")
            await wait(900)
            if w < 1000: await press('[data-act=tab][data-id=station]')
            if w < 1000: await press('[data-act=stview][data-id=con]')
            txt = await g.inner_text('.swplan')
            check(t + 'lists each rail', 'Rail 1: Pip' in txt and 'Rail 2: Flux' in txt and 'Vik is not home' in txt, txt)
            check(t + 'locked under cover', await g.locator('[data-act=fire]').is_disabled())
            await press('[data-act=cover]'); await press('[data-act=fire]')
            got = await ev("__EH.S.expeds.map(e=>[e.lead,!!e.probes,!!e.raw,e.rail])")
            check(t + 'one flip sends the free rails', got == [['pip', True, False, 0], ['flux', False, True, 1]], got)
            msg = await g.inner_text('.swmsg'); check(t + 'says what it skipped', 'Rail 3: Vik is not home' in msg, msg)
            check(t + 'cover closes', await g.locator('[data-act=fire]').is_disabled())
            await box('.lswitch'); check(t + 'no sideways scroll', await ev("document.documentElement.scrollWidth<=innerWidth+1"))
            await g.screenshot(path=f'{SHOTS}/v0393e-{w}.png')
            check(t + 'no errors', not errs, errs)
            await ctx.close()
        await b.close()
    srv.kill(); print('FAILS', len(fails))
asyncio.run(main())
