"""v0.3.7.1 scene zoom + Background scene setting in a real browser (phone 390, 1280, 1920, 2560).
Usage: CHROME=/usr/bin/google-chrome python3 tests/browser_v0371.py"""
import asyncio, json, os, subprocess, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SHOTS = os.path.join(HERE, 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT = 8773
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []; fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if extra != '' else ''))
    if not cond: fails.append(name)
url = f'http://localhost:{PORT}/index.html?nointro'
FIX = open(os.path.join(HERE, 'fixtures', 'save-v0.3.0.json'), encoding='utf8').read()
SEED = "if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');var o=JSON.parse(" + json.dumps(FIX) + ");o.wall=Date.now()-5000;localStorage.setItem('eh_save_v1',JSON.stringify(o));}"
V = "(()=>{const v=__EH.scene.view();return {z:v.z,fx:v.fx,fy:v.fy,track:v.track,preset:v.preset}})()"

async def newpage(b, w, h, **kw):
    ctx = await b.new_context(viewport={'width': w, 'height': h}, **kw)
    await ctx.add_init_script(SEED)
    page = await ctx.new_page()
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    await page.goto(url); await page.wait_for_selector('#colL *, #panel *'); await page.wait_for_timeout(700)
    for _ in range(8):
        if not await page.query_selector('.modal [data-act=ok]'): break
        await page.click('.modal [data-act=ok]'); await page.wait_for_timeout(150)
    return ctx, page
async def box(page, sel): return await page.evaluate("(s)=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]}", sel)
async def view(page): return await page.evaluate(V)
async def sc_center(page):
    r = await box(page, '#scene'); return (r[0] + r[2]) / 2, (r[1] + r[3]) / 2, r
async def btn(page, k): await page.click(f'#zbar [data-zv={k}]'); await page.wait_for_timeout(260)

async def run_size(b, w, h):
    tag = f'{w}: '
    wide = w >= 1000
    ctx, page = await newpage(b, w, h)
    keys0 = await page.evaluate("JSON.stringify(Object.keys(__EH.S).sort())")
    sver = await page.evaluate("__EH.S.v")
    # ---- the zoom bar
    names = await page.evaluate("[...document.querySelectorAll('#zbar button')].map(b=>b.textContent)")
    check(tag + 'zoom bar: Wide, Hole, Station, Track station, Reset', names == ['Wide', 'Hole', 'Station', 'Track station', 'Reset'], names)
    sb = await box(page, '#stage'); zb = await box(page, '#zbar')
    check(tag + 'zoom bar sits inside the scene, bottom right', zb[0] >= sb[0] and zb[2] <= sb[2] + 1 and zb[3] <= sb[3] + 1 and zb[1] >= sb[1], [sb, zb])
    cat = await page.evaluate("(()=>{const r=document.getElementById('scene').getBoundingClientRect();return [r.left+8,r.bottom-44,r.left+66,r.bottom-8]})()")
    check(tag + 'zoom bar does not cover the cat window', zb[0] >= cat[2] - 1 or zb[1] >= cat[3] or zb[3] <= cat[1], [zb, cat])
    check(tag + 'nothing sideways', await page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"))
    v = await view(page)
    check(tag + 'starts on Wide (zoom 1, nothing stored)', v['z'] == 1 and v['preset'] == 'wide' and not v['track'] and await page.evaluate("localStorage.getItem('eh_scene_view_v1')") is None, v)
    check(tag + 'Wide pressed', await page.get_attribute('#zbar [data-zv=wide]', 'aria-pressed') == 'true')
    ta = await page.evaluate("getComputedStyle(document.getElementById('scene')).touchAction")
    check(tag + 'at zoom 1 the page can still scroll from the scene (touch-action pan-y)', ta == 'pan-y', ta)

    # ---- wheel zoom (about the cursor)
    cxp, cyp, r = await sc_center(page)
    await page.mouse.move(cxp, cyp); await page.mouse.wheel(0, -700); await page.wait_for_timeout(300)
    v = await view(page)
    check(tag + 'wheel up zooms in', v['z'] > 1.5, v)
    check(tag + 'zooming on the centre keeps the centre', abs(v['fx']) < 0.01 and abs(v['fy']) < 0.01, v)
    check(tag + 'zoomed: touch-action none, no preset pressed', await page.evaluate("getComputedStyle(document.getElementById('scene')).touchAction") == 'none' and await page.get_attribute('#zbar [data-zv=wide]', 'aria-pressed') == 'false')
    await page.wait_for_timeout(400)
    pz = await page.evaluate("[__EH.scene.view().z, __EH.scene.paintedZoom]")
    check(tag + 'heavy layer repainted for the new zoom once it settled', abs(pz[0] - pz[1]) < 1e-6, pz)
    await page.mouse.wheel(0, 9000); await page.wait_for_timeout(400)
    check(tag + 'wheel down stops at Wide (zoom 1)', (await view(page))['z'] == 1)
    await page.mouse.move(r[0] + (r[2] - r[0]) * 0.8, cyp); await page.mouse.wheel(0, -600); await page.wait_for_timeout(300)
    v = await view(page)
    check(tag + 'zooming at the right side moves the view right', v['fx'] > 0.02, v)
    await page.mouse.wheel(0, -20000); await page.wait_for_timeout(400)
    check(tag + 'zoom stops at 10x', (await view(page))['z'] <= 10.0001, await view(page))

    # ---- drag pan
    await btn(page, 'hole')
    before = await view(page)
    await page.mouse.move(cxp, cyp); await page.mouse.down(); await page.mouse.move(cxp - 60, cyp - 12, steps=6); await page.mouse.up(); await page.wait_for_timeout(300)
    after = await view(page)
    check(tag + 'dragging left moves the view right (pan)', after['fx'] > before['fx'] + 0.005 and after['fy'] > before['fy'] + 0.002, [before, after])
    pets = await page.evaluate("__EH.S.cats.pets"); rr = await box(page, '#scene')
    await page.mouse.move(cxp, cyp); await page.mouse.down(); await page.mouse.move(rr[0] + 30, rr[3] - 26, steps=8); await page.mouse.up(); await page.wait_for_timeout(250)
    check(tag + 'a drag that ends over the cat window does not pet the cats', await page.evaluate("__EH.S.cats.pets") == pets)
    check(tag + 'a drag clears the preset highlight', after['preset'] == '', after)

    # ---- presets
    await btn(page, 'hole'); v = await view(page); H = r[3] - r[1]
    check(tag + 'Hole: close on the hole, centred', v['preset'] == 'hole' and v['z'] > 2 and abs(v['fx']) < 1e-6 and abs(v['fy']) < 1e-6 and not v['track'], v)
    check(tag + 'Hole pressed', await page.get_attribute('#zbar [data-zv=hole]', 'aria-pressed') == 'true')
    await btn(page, 'station'); v = await view(page); st = await page.evaluate("__EH.scene.station")
    check(tag + 'Station: zoomed on the station', v['preset'] == 'station' and v['z'] > 2, v)
    cx = await page.evaluate("(()=>{const s=document.getElementById('scene').getBoundingClientRect();return s.width})()")
    exp_fx = (st['x'] - cx / 2) / cx
    check(tag + 'Station: centre is where the station was (or the nearest the edge allows)', abs(v['fx'] - exp_fx) < 0.02, [v, exp_fx])
    await btn(page, 'wide'); v = await view(page)
    check(tag + 'Wide: back to today\'s picture', v['z'] == 1 and v['preset'] == 'wide' and abs(v['fx']) < 1e-6, v)

    # ---- track station
    await btn(page, 'track'); v = await view(page)
    check(tag + 'Track station from Wide zooms in on the station and follows it', v['track'] and v['z'] > 2, v)
    check(tag + 'Track station pressed', await page.get_attribute('#zbar [data-zv=track]', 'aria-pressed') == 'true')
    await page.wait_for_timeout(1500)
    v = await view(page); st = await page.evaluate("__EH.scene.station")
    check(tag + 'tracking: view centre follows the station', abs(v['fx'] - (st['x'] - cx / 2) / cx) < 0.12, [v, st])
    paints0 = await page.evaluate("__EH.scene.stats.paints||0"); await page.wait_for_timeout(1000)
    paints1 = await page.evaluate("__EH.scene.stats.paints||0")
    check(tag + 'tracking repaints the heavy layer at most about every 100 ms', (paints1 - paints0) <= 14, paints1 - paints0)
    await page.mouse.move(cxp, cyp); await page.mouse.down(); await page.mouse.move(cxp + 30, cyp + 5, steps=4); await page.mouse.up(); await page.wait_for_timeout(300)
    v = await view(page)
    check(tag + 'dragging turns tracking off', not v['track'] and await page.get_attribute('#zbar [data-zv=track]', 'aria-pressed') == 'false', v)
    await btn(page, 'track'); await btn(page, 'track'); v = await view(page)
    check(tag + 'Track station toggles off', not v['track'], v)

    # ---- remembered per device, not in the save
    await btn(page, 'hole'); await page.mouse.move(cxp, cyp); await page.mouse.wheel(0, -200); await page.wait_for_timeout(500)
    v1 = await view(page)
    stored = await page.evaluate("JSON.parse(localStorage.getItem('eh_scene_view_v1')||'null')")
    check(tag + 'zoom saved in localStorage (eh_scene_view_v1)', stored is not None and abs(stored['z'] - v1['z']) < 0.01, stored)
    await page.evaluate("__EH.scene.view(); localStorage.setItem('eh_save_probe','1')")
    savetxt = await page.evaluate("localStorage.getItem('eh_save_v1')||''")
    check(tag + 'save has no zoom fields, schema untouched', 'scene' not in json.loads(savetxt) and json.loads(savetxt)['v'] == sver == 4 and await page.evaluate("JSON.stringify(Object.keys(__EH.S).sort())") == keys0)
    await page.reload(); await page.wait_for_selector('#zbar'); await page.wait_for_timeout(900)
    v2 = await view(page)
    check(tag + 'zoom remembered after a reload', abs(v2['z'] - v1['z']) < 0.01 and abs(v2['fx'] - v1['fx']) < 0.01, [v1, v2])
    await btn(page, 'reset'); v = await view(page)
    check(tag + 'Reset: Wide, tracking off, nothing stored', v['z'] == 1 and not v['track'] and await page.evaluate("localStorage.getItem('eh_scene_view_v1')") is None, v)

    # ---- the cats still work at zoom 1 (a tap on the window)
    pets0 = await page.evaluate("__EH.S.cats.pets"); r = await box(page, '#scene')
    await page.mouse.click(r[0] + 30, r[3] - 26); await page.wait_for_timeout(200)
    check(tag + 'tapping the cat window still pets the cats', await page.evaluate("__EH.S.cats.pets") == pets0 + 1)

    # ---- frame cost, zoomed and not
    for name in ['wide', 'hole']:
        await btn(page, name); await page.evaluate("(()=>{const s=__EH.scene.stats;s.frames=0;s.ms=0;s.maxMs=0})()"); await page.wait_for_timeout(2200)
        fs = await page.evaluate("(()=>{const s=__EH.scene.stats;return {n:s.frames,avg:s.ms/Math.max(1,s.frames),max:s.maxMs}})()")
        check(tag + f'frame cost stays low on {name} (avg {fs["avg"]:.2f} ms)', fs['n'] > 5 and fs['avg'] < 4, fs)
    await page.screenshot(path=os.path.join(SHOTS, f'v0371-{w}-hole.png'), clip={'x': r[0], 'y': r[1], 'width': r[2] - r[0], 'height': r[3] - r[1]})
    await btn(page, 'station')
    await page.screenshot(path=os.path.join(SHOTS, f'v0371-{w}-station.png'), clip={'x': r[0], 'y': r[1], 'width': r[2] - r[0], 'height': r[3] - r[1]})
    await btn(page, 'wide')
    await page.screenshot(path=os.path.join(SHOTS, f'v0371-{w}-wide.png'), clip={'x': r[0], 'y': r[1], 'width': r[2] - r[0], 'height': r[3] - r[1]})
    check(tag + 'no popup from any of this', await page.query_selector('.modal') is None)

    # ---- Background scene: Full / Slow / Pause (More > Settings)
    if wide:
        await page.wait_for_selector('[data-act=setbg]')
    else:
        await page.click('#nav [data-id=more], #nav [data-act=tab][data-id=more]'); await page.wait_for_selector('[data-act=setbg]')
    labels = await page.evaluate("[...document.querySelectorAll('[data-act=setbg]')].map(b=>b.textContent+':'+b.getAttribute('aria-pressed'))")
    check(tag + 'Background scene: Full, Slow, Pause; Full is the default', labels == ['Full:true', 'Slow:false', 'Pause:false'], labels)
    f0 = await page.evaluate("__EH.scene.stats.frames"); await page.evaluate("window.dispatchEvent(new Event('blur'))"); await page.wait_for_timeout(1200)
    f1 = await page.evaluate("__EH.scene.stats.frames"); iv = await page.evaluate("__EH.scene.stats.interval")
    check(tag + 'Full: an unfocused window keeps drawing at the normal rate', f1 - f0 > 8 and iv <= 84, [f1 - f0, iv])
    await page.evaluate("window.dispatchEvent(new Event('focus'))")
    await page.click('[data-act=setbg][data-id=slow]'); await page.wait_for_timeout(300)
    check(tag + 'Slow saved on this device only', await page.evaluate("localStorage.getItem('eh_scene_bg_v1')") == 'slow' and await page.evaluate("__EH.scene.bg") == 'slow' and 'bg' not in await page.evaluate("JSON.stringify(__EH.S.set)"))
    check(tag + 'Slow chip shows pressed', await page.get_attribute('[data-act=setbg][data-id=slow]', 'aria-pressed') == 'true')
    await page.evaluate("window.dispatchEvent(new Event('blur'))"); await page.wait_for_timeout(300)
    f0 = await page.evaluate("__EH.scene.stats.frames"); await page.wait_for_timeout(2000)
    f1 = await page.evaluate("__EH.scene.stats.frames"); iv = await page.evaluate("__EH.scene.stats.interval")
    check(tag + 'Slow: unfocused draws a few frames a second', iv == 250 and 3 <= (f1 - f0) <= 12, [iv, f1 - f0])
    await page.evaluate("window.dispatchEvent(new Event('focus'))"); await page.wait_for_timeout(300)
    check(tag + 'Slow: focus brings the normal rate back', await page.evaluate("__EH.scene.stats.interval") <= 84)
    await page.click('[data-act=setbg][data-id=pause]'); await page.wait_for_timeout(300)
    await page.evaluate("window.dispatchEvent(new Event('blur'))"); await page.wait_for_timeout(300)
    f0 = await page.evaluate("__EH.scene.stats.frames"); await page.wait_for_timeout(1500)
    f1 = await page.evaluate("__EH.scene.stats.frames")
    check(tag + 'Pause: unfocused window stops drawing', f1 == f0 and await page.evaluate("__EH.scene.stats.interval") == 0, [f0, f1])
    t0 = await page.evaluate("__EH.S.clock"); await page.wait_for_timeout(1500); t1 = await page.evaluate("__EH.S.clock")
    check(tag + 'Pause only stops the picture, the game keeps running', t1 > t0, [t0, t1])
    await page.evaluate("window.dispatchEvent(new Event('focus'))"); await page.wait_for_timeout(800)
    f2 = await page.evaluate("__EH.scene.stats.frames")
    check(tag + 'Pause: focus resumes drawing', f2 > f1)
    await page.reload(); await page.wait_for_selector('#zbar'); await page.wait_for_timeout(800)
    check(tag + 'Background scene remembered after a reload', await page.evaluate("__EH.scene.bg") == 'pause')
    await page.evaluate("localStorage.removeItem('eh_scene_bg_v1')"); await ctx.close()

async def reduced(b):
    tag = 'reduced motion: '
    ctx, page = await newpage(b, 1280, 720, reduced_motion='reduce')
    check(tag + 'one picture a second', await page.evaluate("__EH.scene.reduced") and await page.evaluate("__EH.scene.interval") == 1000)
    cxp, cyp, r = await sc_center(page)
    await page.mouse.move(cxp, cyp); await page.mouse.wheel(0, -600); await page.wait_for_timeout(450)
    v = await view(page)
    check(tag + 'zoom still answers at once (not once a second) and is crisp', v['z'] > 1.5 and abs(v['z'] - await page.evaluate("__EH.scene.paintedZoom")) < 1e-6, v)
    await btn(page, 'hole'); check(tag + 'presets work', (await view(page))['preset'] == 'hole')
    await ctx.close()

async def touch(b):
    tag = '390 touch: '
    ctx, page = await newpage(b, 390, 844, has_touch=True)
    cdp = await ctx.new_cdp_session(page)
    r = await box(page, '#scene'); cx = (r[0] + r[2]) / 2; cy = (r[1] + r[3]) / 2
    async def touches(kind, pts):
        await cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in enumerate(pts)]})
    await touches('touchStart', [(cx - 20, cy), (cx + 20, cy)])
    for k in range(1, 9):
        await touches('touchMove', [(cx - 20 - k * 8, cy), (cx + 20 + k * 8, cy)]); await page.wait_for_timeout(30)
    await touches('touchEnd', []); await page.wait_for_timeout(400)
    v = await view(page)
    check(tag + 'pinch out zooms in', v['z'] > 1.8, v)
    z1 = v['z']
    await touches('touchStart', [(cx + 20, cy), (cx - 20, cy)]) if False else None
    await touches('touchStart', [(cx - 60, cy), (cx + 60, cy)])
    for k in range(1, 9):
        await touches('touchMove', [(cx - 60 + k * 6, cy), (cx + 60 - k * 6, cy)]); await page.wait_for_timeout(30)
    await touches('touchEnd', []); await page.wait_for_timeout(400)
    v = await view(page)
    check(tag + 'pinch in zooms back out', v['z'] < z1 - 0.3, [z1, v])
    await btn(page, 'hole')
    f0 = (await view(page))['fx']
    await touches('touchStart', [(cx, cy)])
    for k in range(1, 9):
        await touches('touchMove', [(cx - k * 10, cy)]); await page.wait_for_timeout(30)
    await touches('touchEnd', []); await page.wait_for_timeout(400)
    v = await view(page)
    check(tag + 'one-finger drag pans when zoomed', v['fx'] > f0 + 0.02, [f0, v])
    await ctx.close()

async def main():
    async with async_playwright() as p:
        launch = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME'): launch['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**launch)
        for (w, h) in [(390, 844), (1280, 720), (1920, 1080), (2560, 1440)]:
            await run_size(b, w, h)
        await reduced(b); await touch(b)
        await b.close()
    check('no console errors', not errs, errs[:3])
    srv.terminate()
    print('\nFAILED: ' + ', '.join(fails) if fails else '\nALL PASSED')
    raise SystemExit(1 if fails else 0)

asyncio.run(main())
