"""v0.3.13 The Bridge: one column per monitor on a three-monitor window; other widths unchanged.
Usage: python3 tests/browser_v0313.py"""
import asyncio, json, os, subprocess, time
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SHOTS = HERE + '/shots'; os.makedirs(SHOTS, exist_ok=True)
PORT = 8831
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = """(()=>{const S=__EH.S,E=__EH.E;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.firstLaunch=true;S.flags.firstStrand=true;S.flags.deep=true;S.upg.bay2=true;S.set.tut=false;
  S.bld={collector:76,lab:70,farm:67};Object.assign(S.res,{energy:2e9,research:9e9,supplies:5e8,exotic:5000,scrap:200,lens:200});S.trips.debris=5;S.trips.ring=5;S.trips.skirt=5;
  for(let i=0;i<12;i++)E.buildRing(S);S.queue=[];for(let i=0;i<30;i++)S.diary.push({t:S.clock,text:'Note '+i+' about the station.'});E.launch(S,'ring','pip',{});E.launch(S,'skirt','rook',{})})()"""
BOX = "s=>[...document.querySelectorAll(s)].map(e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom,r.width,r.height]})"
CLEAN = "(()=>{const de=document.documentElement;return de.scrollWidth<=innerWidth+1&&de.scrollHeight<=innerHeight+2&&[...document.querySelectorAll('.col,.half')].filter(e=>e.offsetParent).every(e=>e.scrollWidth<=e.clientWidth+1)})()"
async def page_at(b, errs, w, h, touch=False):
    ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
    g = await ctx.new_page(); g.on('pageerror', lambda e: errs.append(str(e))); g.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(700)
    await g.evaluate(SETUP); await g.wait_for_timeout(900)
    for _ in range(6):
        if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(200)
    return ctx, g
async def bridged(g): return await g.evaluate("document.body.classList.contains('bridge')")
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h in ((7680, 1440), (7680, 1300), (6144, 1040), (5760, 960), (5120, 860)):
            t = f'{w}x{h}: '; errs = []
            ctx, g = await page_at(b, errs, w, h); ev = g.evaluate
            check(t + 'bridge on', await bridged(g))
            check(t + 'version', await g.inner_text('#ver') == 'v0.3.14.1')
            third = w / 3
            for sel, i in (('#colL .half, #colL .sta', 0), ('#top, #res, #stage, #colM', 1), ('#colR .half, #colR .sta', 2)):
                bs = await ev(BOX, sel)
                check(t + f'monitor {i+1} content clear of bezels', bs and all(r[0] >= i * third + 16 and r[2] <= (i + 1) * third - 16 for r in bs), bs)
            st = (await ev(BOX, '#stage'))[0]
            check(t + 'window is big', st[5] > h * 0.5 and st[4] > third * 0.9, st)
            k = await ev("(()=>{const c=document.getElementById('scene');return [c.width,c.getBoundingClientRect().width]})()")
            check(t + 'scene sharp (canvas matches screen pixels)', abs(k[0] - k[1]) <= 2, k)
            check(t + 'engineering: console, orbit, modules, workshop, deep', await ev("(()=>{const L=document.getElementById('colL');return ['.console','[data-act=orbit]','[data-act=buy]','[data-act=wsbuy]','[data-act=ring]'].every(s=>L.querySelector(s))})()"))
            check(t + 'comms: trips, radio, logbook, settings', await ev("(()=>{const R=document.getElementById('colR'),x=R.innerText;return !!R.querySelector('[data-act=launch]')&&!!R.querySelector('.radio')&&/logbook/i.test(x)&&/Note 29/.test(x)&&!!R.querySelector('[data-act=setbridge]')})()"))
            check(t + 'nothing cut off or page scrolling', await ev(CLEAN))
            check(t + 'instruments under window, on screen', (await ev(BOX, '#colM'))[0][3] <= h + 1)
            await ev("document.querySelectorAll('#colR .half')[0].scrollTop=300;document.querySelectorAll('#colL .half')[1].scrollTop=200")
            s0 = await ev("[...document.querySelectorAll('.half')].map(e=>e.scrollTop)")
            await ev("document.querySelector('#colL [data-act=qty][data-id=\"10\"]').click()"); await g.wait_for_timeout(600)
            check(t + 'redraw happened', await ev("__EH.S.set.qty==='10'"))
            check(t + 'scroll kept through redraws', s0 == await ev("[...document.querySelectorAll('.half')].map(e=>e.scrollTop)"), s0)
            await ev("document.querySelectorAll('.half').forEach(e=>e.scrollTop=0)")
            if h in (1300, 860): await g.screenshot(path=f'{SHOTS}/v0313-{w}.png')
            # zoom still maps the pointer correctly with the scaled scene
            bx = (await ev(BOX, '#scene'))[0]
            await g.click('#zbar [data-zv=hole]'); await g.wait_for_timeout(400); z = await ev("__EH.scene.view().z")
            check(t + 'Hole zoom works', z >= 2, z)
            if h == 1300: await g.screenshot(path=f'{SHOTS}/v0313-hole.png')
            await g.click('#zbar [data-zv=reset]')
            pets = await ev("__EH.S.cats.pets"); await g.mouse.click(bx[0] + 80, bx[3] - 60); await g.wait_for_timeout(300)
            check(t + 'cat window still takes a tap', await ev("__EH.S.cats.pets") == pets + 1)
            await g.click('#colR [data-act=stats]'); await g.wait_for_timeout(400)
            check(t + 'stats opens in comms, diary stays', await ev("/Time played/i.test(document.getElementById('colR').innerText)&&/Note 29/.test(document.getElementById('colR').innerText)"))
            await g.click('#colR [data-act=tab][data-id=more]'); await g.wait_for_timeout(400)
            await g.click('[data-act=setbridge][data-id="0"]'); await g.wait_for_timeout(600)
            check(t + 'setting off: normal three columns', not await bridged(g) and await ev("!document.querySelector('.half')") and await ev(CLEAN))
            await g.reload(); await g.wait_for_timeout(700)
            check(t + 'off is remembered', not await bridged(g))
            await g.click('[data-act=setbridge][data-id="auto"]'); await g.wait_for_timeout(600)
            check(t + 'back on', await bridged(g))
            await g.set_viewport_size({'width': 2560, 'height': 1300}); await g.wait_for_timeout(700)
            check(t + 'shrink to one monitor: normal layout', not await bridged(g) and await ev("!document.querySelector('.half')"))
            k = await ev("(()=>{const c=document.getElementById('scene');return [c.width,c.getBoundingClientRect().width]})()")
            check(t + 'scene back to normal', abs(k[0] - k[1]) <= 2, k)
            await g.set_viewport_size({'width': w, 'height': h}); await g.wait_for_timeout(700)
            check(t + 'stretch again: bridge returns', await bridged(g))
            check(t + 'no errors', not errs, errs)
            await ctx.close()
        for w, h, touch in ((390, 844, True), (1280, 800, False), (1920, 1000, False), (2560, 1300, False), (3440, 1440, False)):
            t = f'{w}x{h}: '; errs = []
            ctx, g = await page_at(b, errs, w, h, touch)
            check(t + 'no bridge', not await bridged(g))
            check(t + 'no bridge setting; Command label shows', await g.evaluate("!document.querySelector('[data-act=setbridge]')&&getComputedStyle(document.getElementById('cmd')).display!=='none'"))
            check(t + 'no errors', not errs, errs)
            await ctx.close()
        for w, h in ((5120, 1440), (5120, 1300), (3840, 1000), (3413, 930)):
            for side in ('r', 'l'):
                t = f'2 screens {w}x{h} hole {side}: '; errs = []
                ctx, g = await page_at(b, errs, w, h); ev = g.evaluate
                if side == 'l': await g.click('[data-act=setbside][data-id=l]'); await g.wait_for_timeout(600)
                check(t + 'on', await bridged(g) and await ev("document.body.classList.contains('bridge2')"))
                st = (await ev(BOX, '#stage'))[0]; x0 = w / 2 if side == 'r' else 0
                check(t + 'window fills its screen, clear of bezels', st[0] >= x0 + 16 and st[2] <= x0 + w / 2 - 16 and st[4] > w * 0.45 and st[5] > h * 0.5, st)
                hs = await ev(BOX, '.half, .sta'); o = 0 if side == 'r' else w / 2
                check(t + 'controls on the other screen', hs and all(r[0] >= o + 16 and r[2] <= o + w / 2 - 16 for r in hs), hs)
                check(t + 'nothing cut off or page scrolling', await ev(CLEAN))
                await g.screenshot(path=f'{SHOTS}/v0313-two-{w}-{side}.png')
                check(t + 'no errors', not errs, errs)
                await ctx.close()
        for force, n in (('2', 2), ('3', 3)):
            errs = []; ctx, g = await page_at(b, errs, 7680, 1440); ev = g.evaluate
            await g.click(f'[data-act=setbridge][data-id="{force}"]'); await g.wait_for_timeout(700)
            check(f'forced {n} screens', await ev("document.body.classList.contains('bridge2')") == (n == 2) and await bridged(g))
            await ctx.close()
        errs = []; ctx, g = await page_at(b, errs, 7680, 1440); ev = g.evaluate
        sc = await ev("[...document.querySelectorAll('.half')].map(e=>[e.parentNode.id,e.clientWidth,+(e.scrollHeight/e.clientHeight).toFixed(2)])")
        print('screens of content per column, 7680x1440:', sc)
        await ctx.close()
        await b.close()
try: asyncio.run(main())
finally: srv.terminate()
print('FAILS', len(fails))
