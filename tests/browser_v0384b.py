"""v0.3.8.4b: Repeat last trip on every rail (390, 1280, 1920, 2560)."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8797; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.deep=true;S.flags.xpIntro=true;S.flags.firstStrand=true;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};S.op.streak=3;Object.assign(S.res,{energy:2e5,research:9e4,supplies:5e4,exotic:40,scrap:200,lens:100});S.queue=[]})()"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for w in (390, 1280, 1920, 2560):
            t = f'{w}: '; wide = w >= 1000
            g = await b.new_page(viewport={'width': w, 'height': 1000}); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            async def clear():
                for _ in range(5):
                    if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(300)
            async def shot(name):
                await g.locator('.autorow').evaluate("e=>e.scrollIntoView({block:'center'})"); await g.wait_for_timeout(300)
                await g.screenshot(path=f'{SHOTS}/v0384b-{w}-{name}.png')
            async def home():
                await g.evaluate("__EH.S.expeds.forEach(e=>e.end=__EH.S.clock)"); await g.wait_for_timeout(900); await clear()
            async def send(dest, lead):
                await g.click(f'[data-act=dest][data-id={dest}]'); await g.click(f'[data-act=lead][data-id={lead}]')
                await g.click('[data-act=launch]'); await g.wait_for_timeout(500)
            card = lambda: g.inner_text('[data-bind=autost]')
            out = lambda: g.evaluate("__EH.S.expeds.map(e=>e.rail+':'+e.lead+(e.auto?'*':'')).sort().join()")
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(800)
            await g.evaluate(SETUP + ";__EH.S.upg.bay2=true;Math.random=()=>0.99"); await g.wait_for_timeout(700); await clear()
            if not wide: await g.click('#nav button[data-id=trips]'); await g.wait_for_timeout(300)
            await send('debris', 'pip'); await send('ring', 'flux')
            check(t + 'card lists both rails', 'Rail 1: Pip' in await card() and 'Rail 2: Flux' in await card(), await card())
            await home(); await g.click('[data-act=auto]'); await g.wait_for_timeout(900)
            check(t + 'both relaunch on their rails', await out() == '0:pip*,1:flux*', await out())
            check(t + 'card says both are out', (await card()).count('Out now.') == 2, await card())
            await shot('both')
            await g.evaluate("(()=>{const S=__EH.S;S.crew.pip.fatigue=95;S.crew.flux.fatigue=0})()"); await home()
            check(t + 'tired rail 1 rests, rail 2 goes', await out() == '1:flux*' and 'Resting' in await card(), await card())
            await shot('resting')
            await g.evaluate("__EH.S.hull=40"); await home()
            check(t + 'low hull stops it', await g.inner_text('[data-act=auto]') == 'Off' and 'hull is low' in await card(), await card())
            await shot('stopped')
            sw = await g.evaluate('document.documentElement.scrollWidth')
            check(t + 'no sideways scroll', sw <= w, sw)
            check(t + 'no errors', not errs, errs); await g.close()
        await b.close()
    print('FAILS:', fails or 'none')
asyncio.run(main()); srv.kill()
raise SystemExit(1 if fails else 0)
