"""v0.3.12.3: one trip card across rails, "+N waiting". Phone and wide."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8823; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.firstLaunch=true;S.flags.firstStrand=true;S.upg.bay2=true;S.set.tut=false;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e6,research:9e5,supplies:5e5,exotic:50});S.queue=[]})()"
TWO = """()=>{const S=__EH.S,E=__EH.E;S.expeds=[];for(const c of ['pip','rook']){S.crew[c].status='ready';S.crew[c].fatigue=0;E.launch(S,'ring',c,{})}
  S.expeds.forEach((e,k)=>{e.start=S.clock-60;e.end=S.clock+500;e.beats.forEach((b,i)=>b.at=i?S.clock+400:S.clock-10*k)});return S.expeds.map(e=>e.id)}"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h, touch in ((412, 891, True), (1280, 800, False)):
            t = f'{w}: '
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            ev = g.evaluate; wait = g.wait_for_timeout
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(800)
            check(t + 'version shown', await g.inner_text('#ver') == 'v0.3.12.3')
            await ev(SETUP); await wait(700)
            for _ in range(5):
                if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await wait(300)
            if touch: await g.click('#nav button[data-id=trips]'); await wait(400)
            ids = await ev(TWO); await wait(1100)
            check(t + 'one card', await g.locator('.beat').count() == 1)
            check(t + '+1 waiting', await g.inner_text('.beatmore') == '+1 waiting')
            async def shown(): return int(await g.locator('.beat [data-id]').first.get_attribute('data-id'))
            check(t + 'oldest (second rail) first', await shown() == ids[1])
            await g.locator('.beat').scroll_into_view_if_needed()
            await g.screenshot(path=f'{SHOTS}/{w}-onecard.png')
            await ev(f"(()=>{{const E=__EH.E,S=__EH.S,e=E.findExped(S,{ids[1]}),b=e.beats[0];E.beatPick(S,e.id,0,b.type==='radio'?E.beatSeq(e,0):E.beatRight(b))}})()"); await wait(1100)
            check(t + 'next card shows, no waiting note', await g.locator('.beat').count() == 1 and await shown() == ids[0] and await g.locator('.beatmore').count() == 0)
            await ev("__EH.S.expeds.forEach(e=>e.end=__EH.S.clock)"); await wait(700)
            check(t + 'ignored cards resolve when trips end', await ev("__EH.S.expeds.length===0"))
            check(t + 'no page errors', not errs, errs)
            await ctx.close()
        await b.close()
try: asyncio.run(main())
finally: srv.terminate()
print('FAILS', len(fails))
