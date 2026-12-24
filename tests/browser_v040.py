"""v0.4.0: hold to fall in, the fall scene (and still text for reduced motion), the Echo shop, the old-log section, old saves."""
import asyncio, subprocess, time, os, json
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8811; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=S.flags.firstLaunch=S.flags.firstStrand=S.flags.deep=S.flags.xpIntro=true;S.upg.bay2=true;S.set.tut=false;S.bld={collector:30,lab:20,farm:20};S.obs={rings:5,lv:[3,0,0,0,0]};S.op.solved={nohair:true,area:true};Object.assign(S.res,{energy:2e6,research:9e5,supplies:5e5,exotic:50,scrap:200,lens:100});S.queue=[]})()"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME') or None, args=['--no-sandbox'])
        for w, h, touch, rm in ((390, 844, True, False), (1280, 720, False, False), (1920, 1080, False, True), (2560, 1440, False, False)):
            t = f'{w}: '
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, reduced_motion='reduce' if rm else 'no-preference')
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            g.on('console', lambda m: m.type == 'error' and errs.append(m.text))
            ev = g.evaluate; wait = g.wait_for_timeout
            async def clear():
                for _ in range(6):
                    if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await wait(250)
            async def deeptab():
                tb = g.locator('[data-act=tab][data-id=deep]:visible'); await tb.first.click() if await tb.count() else None; await wait(500)
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(900); await clear()
            await ev(SETUP); await wait(900); await clear(); await deeptab()
            btn = g.locator('[data-fall]')
            check(t + 'hold button shows', await btn.count() == 1)
            await btn.scroll_into_view_if_needed(); await g.screenshot(path=f'{SHOTS}/v040-{w}-before.png')
            async def hold(ms):
                bb = await btn.bounding_box()
                await g.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2); await g.mouse.down(); await wait(ms); await g.mouse.up()
            await hold(500); await wait(500)
            check(t + 'short hold does nothing', await ev('__EH.S.meta.runs') == 0)
            await hold(2200); await wait(700)
            check(t + 'long hold falls', await ev('__EH.S.meta.runs') == 1)
            check(t + 'fall scene shows', await g.locator('#fallfx').count() == 1)
            await g.screenshot(path=f'{SHOTS}/v040-{w}-scene.png')
            await wait(2500 if rm else 4000); await g.screenshot(path=f'{SHOTS}/v040-{w}-scene2.png')
            await wait(5000)
            check(t + 'fall scene ends', await g.locator('#fallfx').count() == 0)
            check(t + 'run reset', await ev('__EH.S.obs.rings') == 0 and await ev('__EH.S.meta.bank') > 0)
            await clear(); await g.click('[data-act=plain]'); await wait(400); await clear(); await deeptab(); bank = await ev('__EH.S.meta.bank')
            await g.click('[data-act=echo][data-id=out]'); await wait(500)
            check(t + 'shop buy', await ev('__EH.S.meta.shop.out') == 1 and await ev('__EH.S.meta.bank') < bank)
            await g.screenshot(path=f'{SHOTS}/v040-{w}-shop.png')
            await g.reload(); await wait(1500); await clear()
            check(t + 'reload keeps the new run', await ev('__EH.S.meta.runs') == 1 and await ev('__EH.S.meta.shop.out') == 1)
            check(t + 'no sideways scroll', await ev('document.documentElement.scrollWidth <= innerWidth + 1'))
            check(t + 'no errors', not errs, errs[:3])
            await ctx.close()
        # an old save (v0.1.0) loads in the real UI
        old = [f for f in sorted(os.listdir(ROOT + '/tests')) if f.endswith('.json') or f == 'fixtures']
        ctx = await b.new_context(); g = await ctx.new_page(); errs = []
        g.on('pageerror', lambda e: errs.append(str(e)))
        await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(800)
        raw = subprocess.check_output(['node', '-e', "const E=require('./engine.js');const s=E.newState();s.v=5;delete s.meta;s.res.research=1234;s.bld.collector=7;s.diary.push({t:1,text:'old diary'});process.stdout.write(E.serialize(s))"], cwd=ROOT).decode()
        await g.add_init_script(f"if(!sessionStorage.s){{sessionStorage.s=1;localStorage.setItem('eh_save_v1',{json.dumps(raw)})}}")
        await g.reload(); await g.wait_for_timeout(1500)
        check('old (v5) save loads', await g.evaluate('__EH.S.bld.collector') == 7 and await g.evaluate('__EH.S.meta.runs') == 0)
        check('old save: no errors', not errs, errs[:3])
        await b.close()
    print('FAILS', len(fails))
try: asyncio.run(main())
finally: srv.kill()
