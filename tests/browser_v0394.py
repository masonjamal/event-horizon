"""v0.3.9.4: light theme. Toggle in More > Settings, stored per device, dark stays the default."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8804; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.firstLaunch=true;S.flags.firstStrand=true;S.flags.deep=true;S.upg.bay2=true;S.set.tut=false;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e6,research:9e5,supplies:5e5,exotic:50,scrap:200,lens:100});S.queue=[]})()"
TH = "document.documentElement.getAttribute('data-theme')"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h, touch in ((412, 891, True), (1280, 720, False), (2560, 1440, False)):
            t = f'{w}: '
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            ev = g.evaluate; wait = g.wait_for_timeout
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(800)
            await ev(SETUP); await wait(900)
            for _ in range(5):
                if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await wait(300)
            check(t + 'dark by default', await ev(TH) == 'dark')
            await g.screenshot(path=f'{SHOTS}/{w}-dark.png')
            if touch: await g.click('#nav button:last-child'); await wait(400)
            await g.click('[data-act=settheme][data-id=light]'); await wait(500)
            check(t + 'light applied', await ev(TH) == 'light')
            await g.screenshot(path=f'{SHOTS}/{w}-light-settings.png')
            await g.reload(); await wait(1200)
            check(t + 'light survives reload', await ev(TH) == 'light')
            for _ in range(5):
                if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await wait(300)
            await ev(SETUP); await wait(900)
            tabs = await g.locator('#nav button').count() if touch else 1
            for i in range(tabs):
                if touch and await g.locator('#nav button').nth(i).is_disabled(): continue
                if touch: await g.click(f'#nav button >> nth={i}'); await wait(500)
                await g.screenshot(path=f'{SHOTS}/{w}-light-{i}.png')
            if touch: await g.click('#nav button:last-child'); await wait(300)
            await g.click('[data-act=settheme][data-id=dark]'); await wait(300)
            check(t + 'back to dark', await ev(TH) == 'dark')
            check(t + 'no page errors', not errs, errs)
            await ctx.close()
        await b.close()
try: asyncio.run(main())
finally: srv.terminate()
print('FAILS', len(fails))
