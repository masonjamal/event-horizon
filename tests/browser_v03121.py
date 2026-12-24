"""v0.3.12.1: mastery, run lengths and orbit time on the trip card. Phone and wide, both themes."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8813; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.firstLaunch=true;S.flags.firstStrand=true;S.upg.bay2=true;S.set.tut=false;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e6,research:9e5,supplies:5e5,exotic:50});S.mast={debris:0,ring:0,skirt:0};S.queue=[]})()"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h, touch, theme in ((360, 780, True, 'dark'), (412, 891, True, 'light'), (1280, 800, False, 'dark')):
            t = f'{w} {theme}: '
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
            await ctx.add_init_script(f"try{{localStorage.setItem('eh_theme_v1','{theme}')}}catch(e){{}}")
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            ev = g.evaluate; wait = g.wait_for_timeout
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(800)
            check(t + 'version shown', await g.inner_text('#ver') == 'v0.3.13.2')
            await ev(SETUP); await wait(700)
            for _ in range(5):
                if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await wait(300)
            if touch: await g.click('#nav button[data-id=trips]'); await wait(400)
            await g.click('[data-act=dest][data-id=ring]'); await wait(300)
            check(t + 'four lengths, three locked', await g.locator('[data-act=len]').count() == 4 and await g.locator('[data-act=len][disabled]').count() == 3)
            await ev("__EH.S.mast.ring=300"); await wait(700)
            check(t + 'all unlocked', await g.locator('[data-act=len][disabled]').count() == 0)
            await g.click('[data-act=len][data-id="3"]'); await wait(400)
            txt = await g.locator('[data-bind=trip]').inner_text()
            check(t + 'card shows the 20 min run', '20m' in txt, txt)
            await g.locator('[data-act=len][data-id="3"]').scroll_into_view_if_needed()
            await g.screenshot(path=f'{SHOTS}/{w}-{theme}-len.png')
            check(t + 'no sideways scroll', await ev("document.documentElement.scrollWidth<=window.innerWidth+1"))
            await g.click('[data-act=lead][data-id=vik]'); await wait(200)
            await g.click('[data-act=launch]'); await wait(500)
            check(t + 'launched long with 7 calls', await ev("(()=>{const e=__EH.S.expeds[0];return !!e&&e.len===3&&e.beats.length===7&&e.end-e.start===1200})()"))
            await ev("__EH.S.orbit=13"); await wait(700)
            check(t + 'closer orbit shortens the card', '12m' in await g.locator('[data-bind=trip]').inner_text(), await g.locator('[data-bind=trip]').inner_text())
            check(t + 'no page errors', not errs, errs)
            await ctx.close()
        await b.close()
try: asyncio.run(main())
finally: srv.terminate()
print('FAILS', len(fails))
