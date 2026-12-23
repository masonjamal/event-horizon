"""v0.3.9.3c: Console add-ons with mouse, touch, pen, hover and keyboard."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8799; SHOTS = ROOT + '/tests/shots'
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
        for w, h, touch in ((412, 891, True), (360, 780, True), (1280, 720, False), (2560, 1440, False)):
            t = f'{w}: '; wide = w >= 1000
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=True)
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            cdp = await ctx.new_cdp_session(g)
            S = lambda x: g.evaluate('__EH.S.' + x)
            async def mid(sel):
                await g.locator(sel).evaluate("e=>e.scrollIntoView({block:'center'})"); await g.wait_for_timeout(300)
                r = await g.locator(sel).bounding_box(); return r['x'] + r['width'] / 2, r['y'] + r['height'] / 2
            async def tap(sel):
                if touch: x, y = await mid(sel); await g.touchscreen.tap(x, y)
                else: await g.click(sel)
                await g.wait_for_timeout(350)
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(800)
            await g.evaluate(SETUP); await g.wait_for_timeout(700)
            for _ in range(5):
                if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(300)
            if not wide: await g.click('[data-act=stview][data-id=con]'); await g.wait_for_timeout(300)
            check(t + 'all controls shown', await g.locator('[data-repair],[data-act=vent],[data-id=night],[data-id=alert],[data-dial],[data-act=cover],[data-act=fire],[data-act=ping],[data-act=intercom],[data-act=catbtn]').count() == 10)
            check(t + 'no sideways scroll', await g.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
            # hold to repair: finger, then pen pressing hard
            await g.evaluate("__EH.S.hull=20;__EH.S.orbit=0;__EH.S.res.supplies=1e6")
            async def held(kind, force=0):
                await g.evaluate("__EH.S.hull=20"); x, y = await mid('[data-repair]')
                if kind == 'touch':
                    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]}); await g.wait_for_timeout(1500)
                    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                else:
                    await cdp.send('Input.dispatchMouseEvent', {'type': 'mousePressed', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'pointerType': kind, 'force': force}); await g.wait_for_timeout(1500)
                    await cdp.send('Input.dispatchMouseEvent', {'type': 'mouseReleased', 'x': x, 'y': y, 'button': 'left', 'clickCount': 1, 'pointerType': kind})
                await g.wait_for_timeout(100); return await S('hull') - 20
            finger = await held('touch'); pen = await held('pen', 1.0); mouse = await held('mouse')
            check(t + 'finger hold repairs', 3 < finger < 9, finger); check(t + 'mouse hold repairs', 3 < mouse < 9, mouse)
            check(t + 'hard pen press is faster', pen > finger * 1.5, (pen, finger))
            h0 = await S('hull'); await g.wait_for_timeout(700); check(t + 'stops on release', await S('hull') - h0 < 1.5)
            await g.evaluate("__EH.S.hull=50"); await g.focus('[data-repair]'); await g.keyboard.press('Space'); check(t + 'key repairs', 51.9 < await S('hull') < 53)
            # switches
            await tap('[data-id=night]'); await tap('[data-id=alert]'); c = await S('con'); check(t + 'switches on', c['night'] and c['alert'], c)
            await tap('[data-id=alert]')
            # vent
            await g.evaluate("__EH.S.oc.heat=90"); await g.wait_for_timeout(600); await tap('[data-act=vent]'); check(t + 'vent opens', (await S('oc'))['vent'])
            # dial
            await g.evaluate("__EH.S.sig.cur={n:4,src:'debris',text:'x'}"); await g.wait_for_timeout(600)
            spot = await g.evaluate("__EH.E.dialSpot(4)")
            check(t + 'lock waits for tuning', await g.locator('[data-act=diallock]').is_disabled())
            await g.locator('[data-dial]').evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}", spot); await g.wait_for_timeout(150)
            await tap('[data-act=diallock]'); check(t + 'dial locks the signal', await S('sig.cur') is None)
            # launch switch
            check(t + 'switch is locked under the cover', await g.locator('[data-act=fire]').is_disabled())
            await g.evaluate("__EH.S.expeds=[];__EH.S.crew.pip.status='ready';__EH.S.auto.plans=[{dest:'debris',lead:'pip',gear:{}}]"); await g.wait_for_timeout(600)
            n = await g.evaluate("__EH.S.expeds.length"); await tap('[data-act=cover]'); await tap('[data-act=fire]')
            check(t + 'cover then launch', await g.evaluate("__EH.S.expeds.length") == n + 1)
            check(t + 'cover closes again', await g.locator('[data-act=fire]').is_disabled())
            await tap('[data-act=cover]'); await g.wait_for_timeout(6600); check(t + 'cover closes by itself', await g.locator('.cover.open').count() == 0)
            # ping, intercom, cat, help
            await tap('[data-act=ping]'); check(t + 'ping cools down', await g.locator('[data-act=ping]').is_disabled())
            await tap('[data-act=intercom]'); check(t + 'intercom answers', await g.locator('.icom').count() == 1)
            before = await g.evaluate("JSON.stringify([__EH.S.res.scrap,__EH.S.res.exotic,__EH.S.trips,__EH.S.cats])")
            await tap('[data-act=catbtn]'); check(t + 'cat button does nothing', before == await g.evaluate("JSON.stringify([__EH.S.res.scrap,__EH.S.res.exotic,__EH.S.trips,__EH.S.cats])"))
            await tap('[data-act=conhelp]'); check(t + 'finger help list', await g.locator('.chelp').count() >= 8)
            await tap('[data-act=conhelp]')
            # pen hover
            x, y = await mid('[data-act=vent]')
            await cdp.send('Input.dispatchMouseEvent', {'type': 'mouseMoved', 'x': x, 'y': y, 'pointerType': 'pen'}); await g.wait_for_timeout(500)
            check(t + 'pen hover explains', await g.locator('#hov.show').count() == 1 and 'cools' in await g.locator('#hov').inner_text())
            box = await g.locator('#hov').bounding_box(); check(t + 'hover card on screen', box['x'] >= 0 and box['x'] + box['width'] <= w + 1 and box['y'] >= 0, box)
            await g.mouse.move(2, 2); await g.wait_for_timeout(300)
            await g.locator('.addons').evaluate("e=>e.scrollIntoView({block:'start'})"); await g.wait_for_timeout(2600)
            await g.screenshot(path=f'{SHOTS}/c{w}.png')
            check(t + 'no page errors', not errs, errs)
            await ctx.close()
        await b.close()
asyncio.run(main()); srv.kill()
print('FAILS:', fails or 'none'); raise SystemExit(1 if fails else 0)
