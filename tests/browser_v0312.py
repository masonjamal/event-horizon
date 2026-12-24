"""v0.3.12 Away Team: trip cards in the Trips panel. Phone and wide, both themes."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8812; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.firstLaunch=true;S.flags.firstStrand=true;S.upg.bay2=true;S.set.tut=false;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e6,research:9e5,supplies:5e5,exotic:50});S.queue=[]})()"
# one ring trip per card type: pick an id that starts with that type, then jump the clock to its first card
FORCE = """(t)=>{const S=__EH.S,E=__EH.E;S.expeds=[];S.crew.pip.status='ready';S.crew.pip.fatigue=0;
  for(let id=S.nextId;id<S.nextId+500;id++){S.nextId=id;E.launch(S,'ring','pip',{});const e=S.expeds[0];if(e.beats[0].type===t){e.start=S.clock-20;e.end=S.clock+500;e.beats.forEach((b,i)=>b.at=i?S.clock+400:S.clock);return e.id}S.expeds=[];S.crew.pip.status='ready'}}"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h, touch, theme in ((412, 891, True, 'dark'), (412, 891, True, 'light'), (1280, 800, False, 'dark')):
            t = f'{w} {theme}: '
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
            await ctx.add_init_script(f"try{{localStorage.setItem('eh_theme_v1','{theme}')}}catch(e){{}}")
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            ev = g.evaluate; wait = g.wait_for_timeout
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(800)
            check(t + 'version shown', await g.inner_text('#ver') >= 'v0.3.12.3')
            await ev(SETUP); await wait(700)
            for _ in range(5):
                if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await wait(300)
            if touch: await g.click('#nav button[data-id=trips]'); await wait(400)
            for kind in ('push', 'spend', 'path', 'radio'):
                eid = await ev(FORCE, kind); await wait(1100)
                check(t + kind + ': card shown', await g.locator('.beat.ring').count() == 1)
                await g.locator('.beat').scroll_into_view_if_needed()
                await g.locator('.beat').screenshot(path=f'{SHOTS}/{w}-{theme}-beat-{kind}.png')
                if kind == 'radio':
                    await g.click('[data-act=beattune]')
                    seq = await ev("__EH.E.beatSeq(__EH.S.expeds[0],0)")
                    await g.wait_for_function("document.querySelector('.dgmsg') && /Your turn/.test(document.querySelector('.dgmsg').textContent)", timeout=8000)
                    for n in seq: await g.click(f'[data-pad="{n}"]'); await wait(150)
                else:
                    c = await ev("__EH.E.beatRight(__EH.S.expeds[0].beats[0])")
                    await g.click(f'[data-act=beat][data-c="{c}"]')
                await wait(500)
                check(t + kind + ': answered, bonus', await ev("__EH.S.expeds[0].beats[0].done && __EH.S.expeds[0].beats[0].d===0.05"))
                check(t + kind + ': card gone, result line', await g.locator('.beat').count() == 0 and await g.locator('.beatout').count() == 1)
            await g.screenshot(path=f'{SHOTS}/{w}-{theme}-trips.png')
            check(t + 'no sideways scroll', await ev("document.documentElement.scrollWidth<=window.innerWidth+1"))
            if touch:
                await g.click('#nav button[data-id=station]'); await ev(FORCE, 'push'); await wait(600)
                check(t + 'quiet dot on Trips, no popup', await g.locator('#nav [data-id=trips] .badge').count() == 1 and await g.locator('.veil').count() == 0)
            await ev("(()=>{const e=__EH.S.expeds[0];if(e){e.end=__EH.S.clock}})()"); await wait(700)
            check(t + 'trip ends with card ignored', await ev("__EH.S.expeds.length===0"))
            check(t + 'no page errors', not errs, errs)
            await ctx.close()
        await b.close()
try: asyncio.run(main())
finally: srv.terminate()
print('FAILS', len(fails))
