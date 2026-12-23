"""v0.3.10 Signs of Life part one: radio logs, the other log on the Diary tab, crew chatter, both themes."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8810; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.firstLaunch=true;S.flags.firstStrand=true;S.set.tut=false;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e6,research:9e5,supplies:5e5,exotic:50});S.crew.pip.bond='flux';S.words.thread=3;S.crew.vik.status='stranded';S.strand=[{id:900,crew:'vik',since:S.clock,dest:'ring',logs:[{text:'another part of the log, decoded',garbled:'x',decoded:true,at:0,th:3},{text:'t',garbled:'vik here. gar.bled',decoded:false,at:0}],nextRadio:S.clock+1e6,rescue:null,radioN:2}];S.queue=[]})()"
async def clear(g):
    for _ in range(5):
        if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(300)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for theme in ('dark', 'light'):
            for w, h, touch in ((360, 780, True), (412, 891, True), (1280, 720, False), (2560, 1440, False)):
                t = f'{theme} {w}: '; wide = w >= 1000
                ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
                await ctx.add_init_script(f"try{{localStorage.setItem('eh_theme_v1','{theme}')}}catch(e){{}}")
                g = await ctx.new_page(); errs = []
                g.on('pageerror', lambda e: errs.append(str(e)))
                wait = g.wait_for_timeout
                await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(800)
                await g.evaluate(SETUP); await wait(1200); await clear(g)
                chat = g.locator('.chatter')
                check(t + 'chatter shows', await chat.count() == 1 and 'Pip' in await chat.inner_text() and 'Flux' in await chat.inner_text())
                await chat.scroll_into_view_if_needed(); await g.screenshot(path=f'{SHOTS}/v0310-{theme}-{w}-station.png')
                if not wide: await g.click('#nav button:has-text("Trips")'); await wait(400)
                check(t + 'decoded part is tagged', await g.locator('.thtag').count() == 1)
                if not wide: await g.click('#nav button:has-text("Diary")'); await wait(400)
                th = g.locator('.card.thread')
                check(t + 'other log card, latest part', await th.count() == 1 and '3 of 12' in await th.inner_text() and await th.locator('.log').count() == 1)
                await g.click('[data-act=thfold]'); await wait(500)
                check(t + 'read from the start', await th.locator('.log').count() == 3)
                await g.screenshot(path=f'{SHOTS}/v0310-{theme}-{w}-diary.png')
                check(t + 'no sideways scroll', await g.evaluate('document.documentElement.scrollWidth <= innerWidth'))
                await g.evaluate("(()=>{const S=__EH.S;S.set.tut=true;S.tut.seen={};__EHTut.TIPS.forEach(x=>{if(x.id!=='thread'&&x.id!=='chatter')S.tut.seen[x.id]=1})})()".replace('__EHTut', 'EHTut'))
                await wait(900)
                check(t + 'tip for the new log', await g.locator('text=Another station?').count() == 1)
                check(t + 'no popup', await g.locator('.veil').count() == 0)
                check(t + 'no page errors', not errs, errs)
                await ctx.close()
        await b.close()
try: asyncio.run(main())
finally: srv.terminate()
print('FAILS', len(fails))
