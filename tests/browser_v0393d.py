"""v0.3.9.3d: kit toggles + raw run, finger and mouse."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8798; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.firstLaunch=true;S.flags.firstStrand=true;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e5,research:9e4,supplies:5e4,scrap:200,lens:100});S.queue=[]})()"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h, touch in ((412, 891, True), (360, 780, True), (1280, 720, False), (2560, 1440, False)):
            t = f'{w}: '
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch)
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            async def tap(sel):
                l = g.locator(sel); await l.evaluate("e=>e.scrollIntoView({block:'center'})"); await g.wait_for_timeout(200)
                await (l.tap() if touch else l.click()); await g.wait_for_timeout(350)
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(800)
            await g.evaluate(SETUP); await g.wait_for_timeout(700)
            for _ in range(5):
                if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(300)
            if w < 1000: await tap('[data-act=tab][data-id=trips]')
            check(t + 'three kit icons', await g.locator('.kit > svg').count() == 3)
            on = lambda i: g.get_attribute(f'[data-id={i}].kit', 'aria-pressed')
            await tap('[data-id=probes].kit'); check(t + 'probes only', [await on('rations'), await on('probes'), await on('charts')] == ['false', 'true', 'false'])
            await tap('[data-id=charts].kit'); await tap('[data-act=raw]')
            check(t + 'raw clears kits', await g.get_attribute('[data-act=raw]', 'aria-pressed') == 'true' and [await on('probes'), await on('charts')] == ['false', 'false'])
            await tap('[data-id=rations].kit'); check(t + 'a kit cancels raw', await g.get_attribute('[data-act=raw]', 'aria-pressed') == 'false')
            await tap('[data-act=raw]')
            box = await g.locator('[data-id=rations].kit').bounding_box(); check(t + 'finger sized', box['width'] >= 44 and box['height'] >= 44, box)
            check(t + 'no sideways scroll', await g.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
            await g.screenshot(path=f'{SHOTS}/v0393d-{w}.png')
            await tap('[data-act=launch]')
            check(t + 'launched raw', await g.evaluate("__EH.S.expeds[0].raw===true"))
            await g.evaluate("(()=>{const S=__EH.S,e=S.expeds[0];S.expeds=[];S.crew[e.lead].status='stranded';S.strand.push({id:999,crew:e.lead,since:S.clock,dest:'debris',logs:[{text:'a',garbled:'b',decoded:false,at:S.clock}],nextRadio:S.clock+99,rescue:null,radioN:1,raw:true})})()"); await g.wait_for_timeout(900)
            check(t + 'raw log note', 'Raw run: the first log' in await g.inner_text('body'))
            r0 = await g.evaluate('__EH.S.res.research'); await tap('[data-act=decode]')
            check(t + 'note goes once paid', 'Raw run: the first log' not in await g.inner_text('body') and await g.evaluate('__EH.S.strand[0].rawPaid===true'))
            check(t + 'no errors', not errs, errs)
            await ctx.close()
        await b.close()
    srv.kill(); print('FAILS', len(fails))
asyncio.run(main())
