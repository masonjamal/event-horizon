"""v0.4.1: the signal screen (twists, challenge, reroll), its Deep card, an already-fallen v0.4.0 save; then the v0.4.0 fall checks. hold to fall in, the fall scene (and still text for reduced motion), the Echo shop, the old-log section, old saves."""
import asyncio, subprocess, time, os, json
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8812; SHOTS = ROOT + '/tests/shots'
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
            await btn.scroll_into_view_if_needed(); await g.screenshot(path=f'{SHOTS}/v041-{w}-before.png')
            async def hold(ms):
                bb = await btn.bounding_box()
                await g.mouse.move(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2); await g.mouse.down(); await wait(ms); await g.mouse.up()
            await hold(500); await wait(500)
            check(t + 'short hold does nothing', await ev('__EH.S.meta.runs') == 0)
            await hold(2200); await wait(700)
            check(t + 'long hold falls', await ev('__EH.S.meta.runs') == 1)
            check(t + 'fall scene shows', await g.locator('#fallfx').count() == 1)
            await g.screenshot(path=f'{SHOTS}/v041-{w}-scene.png')
            await wait(2500 if rm else 4000); await g.screenshot(path=f'{SHOTS}/v041-{w}-scene2.png')
            await wait(5000)
            check(t + 'fall scene ends', await g.locator('#fallfx').count() == 0)
            check(t + 'run reset', await ev('__EH.S.obs.rings') == 0 and await ev('__EH.S.meta.bank') > 0)
            await clear()
            check(t + 'signal screen after the scene', await g.locator('#signalfx .sigcard').count() == 3 and await g.locator('.sigchal').count() == 1)
            await g.screenshot(path=f'{SHOTS}/v041-{w}-signal.png')
            check(t + 'signal fits sideways', await ev("(()=>{const e=document.getElementById('signalfx');return e.scrollWidth<=e.clientWidth+1})()"))
            first = await g.locator('.sigcard b').all_inner_texts()
            await g.reload(); await wait(1500); await clear()
            check(t + 'reload: same cards still waiting', await g.locator('.sigcard b').all_inner_texts() == first)
            await g.click('[data-act=reroll]'); await wait(400)
            check(t + 'free reroll shows new cards', await g.locator('.sigcard b').all_inner_texts() != first and await ev('__EH.S.meta.rerolls') == 1)
            await g.click('[data-act=sigchal]'); await wait(300)
            check(t + 'challenge toggles on', await g.locator('.sigchal.on').count() == 1)
            await g.locator('.sigcard').first.click(); await wait(500)
            check(t + 'picked: screen closes', await g.locator('#signalfx').count() == 0 and await ev('!!__EH.S.meta.signal && !!__EH.S.meta.chal'))
            await clear(); await deeptab()
            check(t + 'Deep tab shows the signal', await g.locator('[data-act=dropchal]').count() == 1)
            await g.screenshot(path=f'{SHOTS}/v041-{w}-card.png')
            await g.click('[data-act=dropchal]'); await wait(300); await g.click('[data-act=dropchal]'); await wait(400)
            check(t + 'two taps drop the challenge', await ev('__EH.S.meta.chal') is None)
            bank = await ev('__EH.S.meta.bank')
            await g.click('[data-act=echo][data-id=out]'); await wait(500)
            check(t + 'shop buy', await ev('__EH.S.meta.shop.out') == 1 and await ev('__EH.S.meta.bank') < bank)
            await g.screenshot(path=f'{SHOTS}/v041-{w}-shop.png')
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
        # an already-fallen v0.4.0 save: one late pick, twists only
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}); g = await ctx.new_page(); errs = []
        g.on('pageerror', lambda e: errs.append(str(e)))
        raw = subprocess.check_output(['node', '-e', "const E=require('./engine.js');const s=E.newState();s.v=6;s.meta={runs:1,bank:9,earned:9,shop:{},keep:null,pick:null,carry:null,logs:[]};s.res.research=4321;s.bld.collector=11;s.flags.deep=true;process.stdout.write(E.serialize(s))"], cwd=ROOT).decode()
        await g.add_init_script(f"if(!sessionStorage.s){{sessionStorage.s=1;localStorage.setItem('eh_save_v1',{json.dumps(raw)})}}")
        await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(1500)
        for _ in range(4):
            if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(250)
        check('v0.4.0 save: keeps progress', await g.evaluate('__EH.S.bld.collector') == 11 and await g.evaluate('__EH.S.meta.bank') == 9)
        check('v0.4.0 save: late pick, no challenge', await g.locator('.sigcard').count() == 3 and await g.locator('.sigchal').count() == 0)
        await g.screenshot(path=f'{SHOTS}/v041-late.png')
        await g.click('[data-act=plain]'); await g.wait_for_timeout(500); await g.reload(); await g.wait_for_timeout(1500)
        check('v0.4.0 save: asked once only', await g.locator('#signalfx').count() == 0)
        check('v0.4.0 save: no errors', not errs, errs[:3])
        await b.close()
    print('FAILS', len(fails))
try: asyncio.run(main())
finally: srv.kill()
