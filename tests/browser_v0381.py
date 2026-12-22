"""v0.3.8.1 scaled prices, hull repair kit, rescue haul in a real browser (390, 1280, 1920, 2560).
Usage: python3 tests/browser_v0381.py"""
import asyncio, json, os, subprocess, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SHOTS = os.path.join(HERE, 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT = 8779
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []; fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if extra != '' and not cond else ''))
    if not cond: fails.append(name)
url = f'http://localhost:{PORT}/index.html?nointro'
FIX = open(os.path.join(HERE, 'fixtures', 'save-v0.3.0.json'), encoding='utf8').read()
SEED = "if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');var o=JSON.parse(" + json.dumps(FIX) + ");o.wall=Date.now()-5000;localStorage.setItem('eh_save_v1',JSON.stringify(o));}"
FIT = "(()=>{const bad=[...document.querySelectorAll('.chip small,.chip b,.mats div,.offer .btn,.oc .pick,[data-act=gear]')].filter(e=>e.offsetParent&&e.scrollWidth>e.clientWidth+1).map(e=>e.textContent);return {bad,sw:document.documentElement.scrollWidth,iw:innerWidth}})()"

async def words(page, sel):      # v0.3.8.4: icons stand in for resource words; read them back through their labels
    return await page.locator(sel).first.evaluate("e=>{const c=e.cloneNode(true);c.querySelectorAll('.ri').forEach(i=>i.replaceWith(i.getAttribute('aria-label')));e.parentNode.insertBefore(c,e);const t=c.innerText;c.remove();return t}")

async def clear(page):
    for _ in range(8):
        if not await page.query_selector('.modal [data-act=ok]'): break
        await page.click('.modal [data-act=ok]'); await page.wait_for_timeout(150)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for (w, h) in [(390, 844), (1280, 720), (1920, 1080), (2560, 1440)]:
            tag = f'{w}: '; wide = w >= 1000
            ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=not wide)
            await ctx.add_init_script(SEED)
            page = await ctx.new_page()
            page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
            page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
            await page.goto(url); await page.wait_for_selector('#colL *, #panel *'); await page.wait_for_timeout(700); await clear(page)
            await page.evaluate("(()=>{const S=__EH.S;S.ev.pending=null;S.ev.need=1e9;S.bayBuilt=true;S.flags.signal=true;S.trips.debris=2;S.trips.ring=2;S.bld={collector:76,lab:70,farm:67};S.orbit=13;Object.assign(S.res,{energy:1e9,supplies:5e6,exotic:528,scrap:500,lens:300});S.hull=0;S.breach=true;S.crew.pip.status='stranded';S.strand.push({id:99,crew:'pip',since:S.clock,dest:'skirt',logs:[],nextRadio:1e12,rescue:null,radioN:0})})()")
            await page.wait_for_timeout(900); await clear(page)
            if not wide: await page.click('#nav button[data-id=orbit]'); await page.wait_for_timeout(400)
            t = await words(page, '[data-act=hullkit]')
            check(tag + 'repair kit offered with a live price', 'Hull repair kit' in t and 'supplies' in t, t)
            await page.screenshot(path=os.path.join(SHOTS, f'v0381-{w}-kit.png'))
            await page.click('[data-act=hullkit]'); await page.wait_for_timeout(400)
            check(tag + 'one press restores the hull and clears the breach', await page.evaluate("__EH.S.hull>=73 && !__EH.S.breach"))
            if not wide: await page.click('#nav button[data-id=trips]'); await page.wait_for_timeout(400)
            tx = await words(page, '[data-act=rescue][data-m=dive]')
            check(tag + 'rescue shows scaled price and haul', 'energy' in tx and 'Brings back' in tx and '80 energy' not in tx, tx)
            chips = await page.evaluate("[...document.querySelectorAll('[data-act=dest] small[data-bind]')].map(e=>{const c=e.cloneNode(true);c.querySelectorAll('.ri').forEach(i=>i.replaceWith(i.getAttribute('aria-label')));return c.textContent})")
            check(tag + 'destination chips show rewards', len(chips) >= 2 and all('supplies' in c for c in chips), chips)
            r = await page.evaluate("(()=>{const bad=[...document.querySelectorAll('[data-act=rescue],[data-act=dest],[data-act=gear]')].filter(e=>e.offsetParent&&e.scrollWidth>e.clientWidth+1).map(e=>e.textContent);return {bad,sw:document.documentElement.scrollWidth,iw:innerWidth}})()")
            check(tag + 'fits, nothing sideways', not r['bad'] and r['sw'] <= r['iw'] + 1, r)
            await page.screenshot(path=os.path.join(SHOTS, f'v0381-{w}-trips.png'))
            if not wide: await page.click('#nav button[data-id=station]'); await page.wait_for_timeout(300); await page.click('[data-act=stview][data-id=ws]'); await page.wait_for_timeout(400)
            ws = await page.inner_text('[data-act=wsbuy][data-id=scoop]')
            check(tag + 'Workshop button shows the scaled supply cost', ws.startswith('Level up') and '300 supplies' not in ws, ws)
            await ctx.close()
        await b.close()
    bad = [e for e in errs if 'favicon' not in e]
    check('no console errors', not bad, bad[:3])
    print('\nFAILS:', fails if fails else 'none')
    if fails: raise SystemExit(1)
try: asyncio.run(main())
finally: srv.terminate()
