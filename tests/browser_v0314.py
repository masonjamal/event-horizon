"""v0.3.14 Logbook. Phone, landscape, wide and Bridge, both themes. Usage: python3 tests/browser_v0314.py"""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8840; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = """(()=>{const S=__EH.S,E=__EH.E;S.set.tut=false;S.ev.need=1e9;S.bayBuilt=true;S.flags.signal=true;S.flags.deep=true;Object.assign(S.res,{energy:1e8,supplies:1e7,research:1e9,exotic:1e5});
  E.launch(S,'debris','pip',{});E.buildRing(S);E.diary(S,'The Faculty solved a thing.',false,'faculty');S.words.thread=2;S.queue=[]})()"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for theme in ('dark', 'light'):
            for w, h, touch in ((360, 780, True), (412, 891, True), (844, 390, True), (1280, 720, False), (2560, 1440, False), (7680, 1440, False)):
                t = f'{theme} {w}: '; wide = w >= 1000; errs = []
                ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
                await ctx.add_init_script(f"try{{localStorage.setItem('eh_theme_v1','{theme}')}}catch(e){{}}")
                if w == 7680: await ctx.add_init_script("try{localStorage.setItem('eh_bridge_v1','3')}catch(e){}")
                g = await ctx.new_page()
                g.on('pageerror', lambda e: errs.append(str(e)))
                g.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
                wait = g.wait_for_timeout
                await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(800)
                await g.evaluate(SETUP); await wait(1200)
                if not wide:
                    tab = g.locator('#nav button[data-id=diary]')
                    check(t + 'tab is Logbook', 'Logbook' in await tab.inner_text())
                    await tab.click(); await wait(500)
                root = ('#colR' if w == 7680 else '#colM') if wide else '#panel'
                r = g.locator(root)
                check(t + 'heading or tabs', await r.locator('.logtabs button').count() == 3, await r.locator('.logtabs button').count())
                kinds = await r.locator('.entry').evaluate_all("e=>e.map(x=>x.classList.contains('ship')?'S':x.classList.contains('hole')?'H':'F').join('')")
                check(t + 'ship and hole interleaved, no faculty', 'S' in kinds and 'H' in kinds and 'F' not in kinds and kinds.startswith('HS'), kinds)
                check(t + 'ring entry, crew line', 'Ring built. Ring count: 1.' in await r.inner_text() and await r.locator('.entry .say').count() >= 1)
                cols = await r.locator('.entry').evaluate_all("e=>[...new Set(e.map(x=>getComputedStyle(x.querySelector('p')).color))].length")
                check(t + 'two voices, two colours', cols == 2, cols)
                await r.locator('.logtabs').scroll_into_view_if_needed()
                await g.screenshot(path=f'{SHOTS}/v0314-{theme}-{w}.png')
                await r.locator('[data-act=logsec][data-id=fac]').click(); await wait(500)
                check(t + 'Faculty section', await r.locator('.entry.fac').count() >= 1 and await r.locator('.entry.ship').count() == 0)
                await r.locator('[data-act=logsec][data-id=other]').click(); await wait(500)
                check(t + 'other log section, both parts', await r.locator('.thread .log').count() == 2 and await r.locator('.entry').count() == 0)
                await r.locator('[data-act=logsec][data-id=log]').click(); await wait(500)
                check(t + 'back to the log', await r.locator('.entry.ship').count() >= 1)
                check(t + 'no sideways scroll', await g.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
                check(t + 'no page errors', not errs, errs[:3])
                await ctx.close()
        await b.close()
    srv.kill(); raise SystemExit(1 if fails else 0)
asyncio.run(main())
