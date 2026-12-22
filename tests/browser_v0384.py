"""v0.3.8.4 icons, Repeat last trip and the streak readout (390, 1280, 1920, 2560)."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8796; SHOTS = ROOT + '/tests/shots'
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
            async def tab(i):
                if not wide: await g.click(f'#nav button[data-id={i}]'); await g.wait_for_timeout(300)
            async def clear():
                for _ in range(5):
                    if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(300)
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(800)
            await g.evaluate(SETUP); await g.evaluate('Math.random=()=>0.99'); await g.wait_for_timeout(700); await clear()
            check(t + 'four chips are labelled icons, no words', await g.evaluate("[...document.querySelectorAll('#res small')].map(e=>e.textContent+'|'+e.querySelector('.ri').getAttribute('aria-label')).join()") == '|energy,|research,|supplies,|Strangelets')
            await g.screenshot(path=f'{SHOTS}/v0384-{w}-station.png')
            await tab('trips')
            check(t + 'toggle off and disabled before a trip', await g.inner_text('[data-act=auto]') == 'Off' and await g.is_disabled('[data-act=auto]'))
            await g.click('[data-act=launch]'); await g.wait_for_timeout(400)
            check(t + 'toggle usable after a launch, still off', not await g.is_disabled('[data-act=auto]') and await g.evaluate('!__EH.S.auto.on'))
            check(t + 'trip cost line uses icons', await g.locator('[data-bind=trip] .ri').count() >= 2 and 'supplies' not in await g.inner_text('[data-bind=trip]'))
            await g.click('[data-act=auto]'); await g.wait_for_timeout(300)
            check(t + 'on, waiting for crew', await g.inner_text('[data-act=auto]') == 'On' and 'Waiting for the crew' in await g.inner_text('[data-bind=autost]'))
            await g.evaluate("__EH.S.expeds[0].end=__EH.S.clock"); await g.wait_for_timeout(900)
            await clear()      # the hand-sent trip keeps its normal "is back" note
            await g.evaluate("__EH.S.expeds[0].end=__EH.S.clock"); await g.wait_for_timeout(900)
            check(t + 'relaunched with no pop-up', await g.evaluate("__EH.S.expeds.length===1 && __EH.S.expeds[0].auto===true") and await g.locator('.veil').count() == 0)
            await g.locator('.autorow').evaluate("e=>e.scrollIntoView({block:'center'})"); await g.wait_for_timeout(300)
            await g.screenshot(path=f'{SHOTS}/v0384-{w}-toggle.png')
            await g.evaluate("(()=>{const S=__EH.S;S.crew[S.auto.plans[0].lead].fatigue=95;S.expeds[0].end=S.clock})()"); await g.wait_for_timeout(900); await clear()
            check(t + 'waits for a tired lead, stays on', await g.inner_text('[data-act=auto]') == 'On' and 'rest, then off again' in await g.inner_text('[data-bind=autost]'))
            await g.evaluate("(()=>{const S=__EH.S;S.hull=40})()"); await g.wait_for_timeout(900); await clear()
            check(t + 'low hull stops it and says why', await g.inner_text('[data-act=auto]') == 'Off' and 'hull is low' in await g.inner_text('[data-bind=autost]'))
            await tab('deep'); await g.wait_for_timeout(300)
            txt = await g.inner_text('.card.streak')
            check(t + 'streak readout', 'Tune-in streak: 3' in txt and '8%' in txt, txt)
            await g.locator('.card.streak').evaluate("e=>e.scrollIntoView({block:'center'})"); await g.wait_for_timeout(300)
            await g.screenshot(path=f'{SHOTS}/v0384-{w}-streak.png')
            sw = await g.evaluate('document.documentElement.scrollWidth')
            check(t + 'no sideways scroll', sw <= w, sw)
            check(t + 'no errors', not errs, errs); await g.close()
        await b.close()
    print('FAILS:', fails or 'none')
asyncio.run(main()); srv.kill()
raise SystemExit(1 if fails else 0)
