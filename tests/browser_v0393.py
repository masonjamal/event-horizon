"""v0.3.9.3b: tutorial tip card, toggle and How to play (390, 1280, 2560)."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8806; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for w in (390, 1280, 2560):
            t = f'{w}: '; wide = w >= 1000
            g = await b.new_page(viewport={'width': w, 'height': 800 if not wide else 1000}); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            async def go(tab):
                if not wide: await g.click(f'#nav button[data-id={tab}]'); await g.wait_for_timeout(300)
            tip = lambda: g.get_attribute('#tip', 'data-tip')
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(900)
            check(t + 'welcome shows', await tip() == 'welcome' and await g.locator('#tip').is_visible())
            await g.screenshot(path=f'{SHOTS}/v0393-{w}.png')
            for _ in range(12): await g.click('.scoop')
            check(t + 'can still play under the card', await g.evaluate('__EH.S.total.energy') >= 10)
            await g.click('#tip [data-act=tutok]'); await g.wait_for_timeout(500)
            check(t + 'next tip', await tip() == 'collector', await tip())
            await g.click('#tip [data-act=tutoff]'); await g.wait_for_timeout(500)
            check(t + 'turn off hides card', not await g.locator('#tip').is_visible())
            await g.reload(); await g.wait_for_timeout(1000)
            check(t + 'stays off after reload', not await g.locator('#tip').is_visible())
            await go('more'); await g.click('[data-act=settut]'); await g.wait_for_timeout(500)
            check(t + 'toggle turns it on', await tip() == 'collector', await tip())
            await g.click('#tip [data-act=tutok]'); await g.click('[data-act=tutreplay]'); await g.wait_for_timeout(500)
            check(t + 'replay', await tip() == 'welcome', await tip())
            await g.click('[data-act=help]'); await g.wait_for_timeout(500)
            body = await g.inner_text('#colR' if wide else '#panel')
            check(t + 'how to play', 'how to play' in body.lower() and 'orbit and hull' in body.lower())
            await g.screenshot(path=f'{SHOTS}/v0393-help-{w}.png')
            await g.click('[data-act=tab][data-id=more]'); await g.wait_for_timeout(400)
            check(t + 'back works', await g.locator('[data-act=help]').count() == 1)
            sw = await g.evaluate('document.documentElement.scrollWidth')
            check(t + 'no sideways scroll', sw <= w, sw)
            check(t + 'no errors', not errs, errs); await g.close()
        await b.close()
    print('FAILS:', fails or 'none')
asyncio.run(main()); srv.kill()
raise SystemExit(1 if fails else 0)
