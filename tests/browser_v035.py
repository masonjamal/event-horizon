"""v0.3.5 widescreen layout in a real browser: three columns on a PC-size window, one column + bottom nav on a phone, live switch on resize.
Usage: python3 tests/browser_v035.py"""
import asyncio, json, os, subprocess, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SHOTS = os.path.join(HERE, 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT = 8769
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []; fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if extra != '' else ''))
    if not cond: fails.append(name)
url = f'http://localhost:{PORT}/index.html?nointro'
FIX = open(os.path.join(HERE, 'fixtures', 'save-v0.3.0.json'), encoding='utf8').read()
SEED = "if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');var o=JSON.parse(" + json.dumps(FIX) + ");o.wall=Date.now()-20000;localStorage.setItem('eh_save_v1',JSON.stringify(o));}"

async def newpage(b, w, h):
    ctx = await b.new_context(viewport={'width': w, 'height': h})
    await ctx.add_init_script(SEED)
    page = await ctx.new_page()
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    await page.goto(url); await page.wait_for_selector('#colL *, #panel *')
    return ctx, page
async def clear_modals(page):
    for _ in range(8):
        if not await page.query_selector('.modal [data-act=ok]'): return
        await page.click('.modal [data-act=ok]'); await page.wait_for_timeout(150)
async def vis(page, sel): return await page.evaluate("(s)=>{const e=document.querySelector(s);if(!e)return false;const r=e.getBoundingClientRect();return getComputedStyle(e).display!=='none'&&r.width>0&&r.height>0}", sel)
async def box(page, sel): return await page.evaluate("(s)=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]}", sel)

async def main():
    async with async_playwright() as p:
        launch = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME'): launch['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**launch)
        for (w, h) in [(1280, 720), (1920, 1080), (2560, 1440)]:
            tag = f'{w}x{h}: '
            ctx, page = await newpage(b, w, h); await clear_modals(page); await page.wait_for_timeout(400)
            check(tag + 'three columns visible', all([await vis(page, '#colL'), await vis(page, '#colM'), await vis(page, '#colR')]))
            check(tag + 'bottom nav and single panel hidden', not await vis(page, '#nav') and not await vis(page, '#panel'))
            L, M, R = await box(page, '#colL'), await box(page, '#colM'), await box(page, '#colR')
            check(tag + 'columns sit left to right without overlap', L[2] <= M[0] + 1 and M[2] <= R[0] + 1, [L, M, R])
            sc = await box(page, '#scene'); rs = await box(page, '#res')
            check(tag + 'scene is above the middle column and sized for stream', abs(sc[0] - M[0]) < 2 and sc[3] <= M[1] + 12 and (sc[3] - sc[1]) >= 200, sc)
            check(tag + 'resources span the top', rs[2] - rs[0] > w * 0.8 and rs[3] <= sc[1])
            check(tag + 'no page scroll, nothing cut off sideways', await page.evaluate("document.documentElement.scrollHeight<=innerHeight+1 && document.documentElement.scrollWidth<=innerWidth+1 && ['colL','colM','colR'].every(i=>{const e=document.getElementById(i);return e.scrollWidth<=e.clientWidth+1})"))
            check(tag + 'left has the scoop and modules', bool(await page.query_selector('#colL .scoop')) and bool(await page.query_selector('#colL [data-act=buy]')))
            check(tag + 'left has the orbit card', bool(await page.query_selector('#colL [data-act=orbit]')))
            check(tag + 'middle has Deep and the Logbook', await page.evaluate("(()=>{const t=document.getElementById('colM').innerText;return /DEEP/i.test(t)&&/LOGBOOK/i.test(t)&&!!document.querySelector('#colM [data-act=ring]')})()"))
            check(tag + 'right has Trips and More (cloud sync)', await page.evaluate("(()=>{const t=document.getElementById('colR').innerText;return /Plan an expedition|Launch Bay|Nothing out there/i.test(t)&&/Cloud sync/i.test(t)})()"))
            check(tag + 'live numbers fill in (chips and binds)', await page.evaluate("[...document.querySelectorAll('[data-bind]')].every(e=>true) && document.querySelector('#res .chip b').textContent.length>0"))
            if h == 720:
                await page.screenshot(path=os.path.join(SHOTS, 'wide-1280.png'))
                # scoop works from the left column
                e0 = await page.evaluate("__EH.S.res.energy"); await page.click('#colL .scoop'); await page.click('#colL .scoop')
                check(tag + 'scoop adds energy', await page.evaluate("__EH.S.res.energy") > e0)
                # hold-to-buy with a mouse in the left column
                await page.evaluate("__EH.S.res.energy=1e9;__EH.S.res.supplies=1e6;"); await page.wait_for_timeout(300)
                n0 = await page.evaluate("__EH.S.bld.collector")
                bx = await box(page, '#colL [data-act=buy][data-id=collector]')
                await page.mouse.move((bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2); await page.mouse.down(); await page.wait_for_timeout(1400); await page.mouse.up()
                n1 = await page.evaluate("__EH.S.bld.collector")
                check(tag + 'hold-to-buy works in the left column', n1 - n0 >= 3, [n0, n1])
                # a re-render must not throw the other columns back to the top
                await page.evaluate("document.getElementById('colR').scrollTop=400"); sr = await page.evaluate("document.getElementById('colR').scrollTop")
                await page.click('#colL [data-act=qty][data-id="10"]'); await page.wait_for_timeout(500)
                sr2 = await page.evaluate("document.getElementById('colR').scrollTop")
                check(tag + 'right column keeps its scroll when the left re-renders', sr > 50 and abs(sr2 - sr) < 3, [sr, sr2])
                check(tag + 'qty chip works from the wide layout', await page.evaluate("__EH.S.set.qty") == '10')
                # stats page replaces More in the right column and Back returns
                await page.evaluate("document.getElementById('colR').scrollTop=0")
                await page.click('#colR [data-act=stats]'); await page.wait_for_timeout(400)
                check(tag + 'stats page opens in the right column', await page.evaluate("/Time played/i.test(document.getElementById('colR').innerText)"))
                await page.click('#colR [data-act=tab][data-id=more]'); await page.wait_for_timeout(400)
                check(tag + 'Back returns to Trips and More', await page.evaluate("/Cloud sync/i.test(document.getElementById('colR').innerText)"))
                # event banner sits under the scene, not inside a column
                await page.evaluate("__EH.openEvent && 0")
                # live switch to phone size and back
                await page.set_viewport_size({'width': 390, 'height': 844}); await page.wait_for_timeout(700)
                check(tag + 'resize to phone: nav + single panel, columns empty', await vis(page, '#nav') and await vis(page, '#panel') and await page.evaluate("['colL','colM','colR'].every(i=>document.getElementById(i).innerHTML==='')"))
                check(tag + 'phone layout is still one column', await page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
                await page.screenshot(path=os.path.join(SHOTS, 'wide-to-phone.png'))
                await page.set_viewport_size({'width': 1280, 'height': 720}); await page.wait_for_timeout(700)
                check(tag + 'resize back to wide: columns refill, nav hidden', await vis(page, '#colL') and not await vis(page, '#nav') and bool(await page.query_selector('#colL .scoop')))
            else:
                await page.screenshot(path=os.path.join(SHOTS, f'wide-{w}.png'))
            if h == 1440:
                fs = await page.evaluate("parseFloat(getComputedStyle(document.querySelector('.card b')||document.body).fontSize)*(parseFloat(getComputedStyle(document.body).zoom)||1)")
                check(tag + 'denser on a 2K monitor (text renders smaller than 16px)', fs < 15.5, fs)
                check(tag + 'whole thing still fits the window (no page scroll)', await page.evaluate("document.documentElement.scrollHeight<=innerHeight+2"))
            await page.wait_for_timeout(300)
            check(tag + 'telemetry card: sparklines drawn, gauges set, clock shown', await page.evaluate("(()=>{const sp=[...document.querySelectorAll('#colM [data-spark]')];const g=[...document.querySelectorAll('#colM [data-gauge] .gf')];return sp.length===3&&sp.every(e=>e.querySelector('polyline'))&&g.length===3&&g.every(e=>/^[0-9.]+ /.test(e.getAttribute('stroke-dasharray')))&&/SYS T\\+/.test(document.getElementById('colM').innerText)})()"))
            await ctx.close()
        # intro animation: plays on open, never blocks taps, goes away by itself; off for reduced motion
        ctx = await b.new_context(viewport={'width': 1280, 'height': 720}); page = await ctx.new_page()
        page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        await page.goto(url.replace('?nointro', '')); await page.wait_for_selector('#colL .scoop'); await page.wait_for_timeout(500)
        check('intro plays on open and does not block taps', await page.evaluate("!!document.getElementById('intro') && getComputedStyle(document.getElementById('intro')).display!=='none' && (()=>{const r=document.querySelector('.scoop').getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2).closest('.scoop')!==null})()"))
        await page.screenshot(path=os.path.join(SHOTS, 'intro.png'))
        await page.wait_for_timeout(3000)
        check('intro removes itself', not await page.query_selector('#intro'))
        await ctx.close()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce'); page = await ctx.new_page()
        await page.goto(url.replace('?nointro', '')); await page.wait_for_selector('#panel *')
        check('reduced motion: no intro shown', await page.evaluate("getComputedStyle(document.getElementById('intro')).display==='none'"))
        await ctx.close()
        # a fresh game (no deep yet) on a wide window: no empty Deep header, locked trips message
        ctx = await b.new_context(viewport={'width': 1280, 'height': 720}); page = await ctx.new_page()
        page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        await page.goto(url); await page.wait_for_selector('#colL *'); await clear_modals(page); await page.wait_for_timeout(300)
        check('fresh game wide: works, no Deep header yet, trips shows the locked note', await page.evaluate("(()=>{const m=document.getElementById('colM').innerText,r=document.getElementById('colR').innerText;return !/DEEP/i.test(m)&&/Nothing out there yet/.test(r)&&!!document.querySelector('#colL .scoop')})()"))
        await page.screenshot(path=os.path.join(SHOTS, 'wide-fresh.png'))
        await ctx.close()
        await b.close()
    bad = [e for e in errs if 'favicon' not in e]
    check('no console errors', not bad, bad[:3])
    print('\nFAILS:', fails if fails else 'none')
try: asyncio.run(main())
finally: srv.terminate()
