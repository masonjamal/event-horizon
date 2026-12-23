"""v0.3.9: the Console with mouse, touch, pen and keyboard (390, 1280, 1920, 2560)."""
import asyncio, subprocess, time, os, math
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8798; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e5,research:9e4,supplies:5e4,scrap:200,lens:100});S.queue=[]})()"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h in ((390, 844), (1280, 720), (1920, 1080), (2560, 1440)):
            t = f'{w}: '; wide = w >= 1000
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=True)
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            cdp = await ctx.new_cdp_session(g)
            oc = lambda: g.evaluate("__EH.S.oc")
            async def clear():
                for _ in range(5):
                    if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(300)
            async def mid(sel):
                await g.locator(sel).evaluate("e=>e.scrollIntoView({block:'center'})"); await g.wait_for_timeout(250)
                r = await g.locator(sel).bounding_box(); z = 1
                return r['x'] + r['width'] / 2, r['y'] + r['height'] / 2, r['width'], r['height']
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(800)
            await g.evaluate(SETUP); await g.wait_for_timeout(700); await clear()
            if not wide: await g.click('[data-act=stview][data-id=con]'); await g.wait_for_timeout(300)
            check(t + 'console shown with its controls', await g.locator('[data-crank]').count() == 1 and await g.locator('[data-lever]').count() == 1 and await g.locator('[data-orbit]').count() == 1)
            x, y, cw, ch = await mid('[data-crank]')
            # mouse hold
            await g.mouse.move(x, y - ch * .3); await g.mouse.down(); await g.wait_for_timeout(1500); await g.mouse.up()
            c1 = (await oc())['charge']; check(t + 'mouse hold charges', .1 < c1 < .3, c1)
            await g.wait_for_timeout(600); check(t + 'stops on release', (await oc())['charge'] == c1)
            # mouse turning
            await g.mouse.move(x + cw * .35, y); await g.mouse.down()
            for i in range(1, 49): a = i / 24 * 2 * math.pi; await g.mouse.move(x + cw * .35 * math.cos(a), y + cw * .35 * math.sin(a))
            await g.mouse.up(); c2 = (await oc())['charge']; check(t + 'turning charges faster', c2 - c1 > .35, c2 - c1)
            # pen with a re-render forced mid hold
            await g.evaluate("__EH.S.oc.charge=0"); await g.wait_for_timeout(600)
            await g.evaluate("document.addEventListener('pointerdown',e=>{window.__crank=e.target.closest('[data-crank]');window.__pt=e.pointerType},true)")
            await cdp.send('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y - ch * .3, 'button': 'left', 'clickCount': 1, 'pointerType': 'pen', 'force': .6})
            await g.evaluate("__EH.S.bld.collector++"); await g.wait_for_timeout(900)
            check(t + 'pen: seen as a pen, same button stays under it', await g.evaluate("window.__pt=='pen' && !!window.__crank && window.__crank.isConnected"), await g.evaluate("[window.__pt,!!window.__crank,window.__crank&&window.__crank.isConnected]"))
            await cdp.send('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y - ch * .3, 'button': 'left', 'clickCount': 1, 'pointerType': 'pen'})
            check(t + 'pen hold charges', (await oc())['charge'] > .06, await oc())
            # touch
            x, y, cw, ch = await mid('[data-crank]'); await g.evaluate("__EH.S.oc.charge=0")
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y - ch * .3}]}); await g.wait_for_timeout(1000)
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            check(t + 'touch hold charges', (await oc())['charge'] > .06, await oc())
            # keyboard
            await g.evaluate("__EH.S.oc.charge=0"); await g.focus('[data-crank]'); await g.keyboard.press('Space'); await g.keyboard.press('ArrowRight')
            check(t + 'keys charge', abs((await oc())['charge'] - .06) < 1e-6, await oc())
            await g.evaluate("__EH.S.oc.charge=1"); await g.wait_for_timeout(400)
            # lever by keyboard: on, focus kept across the redraw, push, back off
            await g.click('[data-act=ocsys][data-id=research]'); await g.focus('[data-lever]'); await g.keyboard.press('ArrowRight'); await g.wait_for_timeout(500)
            o = await oc(); check(t + 'lever starts research with the charge', o['sys'] == 'research' and o['bank'] == 1 and o['charge'] == 0 and not o['push'], o)
            check(t + 'stop time shows the longer run', '14m' in await g.inner_text('[data-bind=oct]') or '15m' in await g.inner_text('[data-bind=oct]'), await g.inner_text('[data-bind=oct]'))
            check(t + 'focus stays on the lever', await g.evaluate("document.activeElement.hasAttribute('data-lever')"))
            await g.keyboard.press('ArrowRight'); await g.wait_for_timeout(300); check(t + 'push', (await oc())['push'])
            await g.keyboard.press('Home'); await g.wait_for_timeout(300); check(t + 'off', (await oc())['sys'] is None)
            # lever by mouse drag, all the way to push
            await g.evaluate("__EH.S.oc.heat=0"); await g.wait_for_timeout(600)
            x, y, lw, lh = await mid('[data-lever]')
            await g.mouse.move(x - lw / 2 + 14, y); await g.mouse.down(); await g.mouse.move(x + lw / 2 - 3, y, steps=12); await g.mouse.up(); await g.wait_for_timeout(500)
            o = await oc(); check(t + 'drag to Push', o['sys'] == 'research' and o['push'], o)
            await g.evaluate("__EH.S.oc.heat=130"); await g.wait_for_timeout(500)
            if wide: await mid('[data-lever]')
            await g.screenshot(path=f'{SHOTS}/v039-{w}-console.png')
            await g.focus('[data-lever]'); await g.keyboard.press('Home'); await g.wait_for_timeout(300)
            # orbit slider: preview spends nothing, the button moves
            before = await g.evaluate("JSON.stringify([__EH.S.orbit,__EH.S.res.research<9e4])")
            check(t + 'set button idle at current orbit', await g.locator('[data-act=orbitset]').is_disabled())
            await g.locator('[data-orbit]').fill('3'); await g.wait_for_timeout(600)
            check(t + 'slide previews, station stays', await g.evaluate("__EH.S.orbit") == 0 and '30 \u2192 15 Rs' in await g.inner_text('[data-bind=opre]'), await g.inner_text('[data-bind=opre]'))
            await g.evaluate("__EH.S.bld.collector++"); await g.wait_for_timeout(600)
            check(t + 'preview survives a redraw', await g.locator('[data-orbit]').input_value() == '3')
            await g.locator('[data-orbit]').fill('13'); await g.wait_for_timeout(400)
            check(t + 'too dear: disabled, needle in the red', await g.locator('[data-act=orbitset]').is_disabled() and 'hull wears' in await g.inner_text('[data-bind=opre]'))
            await g.locator('[data-orbit]').fill('3'); await g.click('[data-act=orbitset]'); await g.wait_for_timeout(500)
            check(t + 'button moves to 15 Rs', await g.evaluate("__EH.S.orbit") == 3)
            fit = await g.evaluate("(()=>{const c=document.querySelector('.console');return [c.scrollWidth-c.clientWidth,document.documentElement.scrollWidth-innerWidth,[...c.querySelectorAll('.pick,.btn')].filter(e=>e.scrollWidth>e.clientWidth+1).length]})()")
            check(t + 'fits, nothing sideways', fit[0] <= 1 and fit[1] <= 1 and fit[2] == 0, fit)
            await g.emulate_media(reduced_motion='reduce'); await g.wait_for_timeout(600)
            d0 = await g.locator('.wheel').evaluate("e=>e.style.transform"); await g.focus('[data-crank]'); await g.keyboard.press('Space')
            check(t + 'reduced motion: wheel still, needle not animated', d0 == await g.locator('.wheel').evaluate("e=>e.style.transform") and await g.locator('.dial .nd').first.evaluate("e=>getComputedStyle(e).transitionDuration") == '0s')
            check(t + 'no popup, no page errors', await g.locator('.modal').count() == 0 and not errs, errs)
            await ctx.close()
        await b.close()
    print('FAILS:', fails or 'none'); srv.terminate()
asyncio.run(main())
