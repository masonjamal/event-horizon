"""v0.3.8 Workshop, kits, Overclock and Strangelets in a real browser (390, 1280, 1920, 2560).
Usage: python3 tests/browser_v038.py"""
import asyncio, json, os, subprocess, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SHOTS = os.path.join(HERE, 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT = 8778
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []; fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if extra != '' and not cond else ''))
    if not cond: fails.append(name)
url = f'http://localhost:{PORT}/index.html?nointro'
FIX = open(os.path.join(HERE, 'fixtures', 'save-v0.3.0.json'), encoding='utf8').read()
SEED = "if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');var o=JSON.parse(" + json.dumps(FIX) + ");o.wall=Date.now()-5000;localStorage.setItem('eh_save_v1',JSON.stringify(o));}"
wide_console = lambda pg: pg.viewport_size['width'] >= 1000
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
            await page.evaluate("(()=>{const S=__EH.S;S.ev.pending=null;S.ev.need=1e9;S.bayBuilt=true;S.flags.signal=true;S.trips.debris=2;S.trips.ring=2;Object.assign(S.res,{energy:1e9,supplies:5e6,exotic:528,scrap:500,lens:300})})()")
            await page.wait_for_timeout(700); await clear(page)
            check(tag + 'top chip says Strangelets', 'strangelets' in (await words(page, '#res')).lower())
            check(tag + 'no "exotic" anywhere on screen', 'exotic' not in (await page.inner_text('body')).lower())
            if not wide:
                check(tag + 'six tabs still', await page.evaluate("document.querySelectorAll('#nav button').length") == 6)
                check(tag + 'Station view offers the Console', await page.query_selector('#panel [data-act=stview][data-id=con]') is not None)
                await page.click('[data-act=stview][data-id=ws]'); await page.wait_for_timeout(300)
            check(tag + 'Workshop shows three lines', await page.evaluate("document.querySelectorAll('[data-act=wsbuy]').length") == 3)
            check(tag + 'materials shown', (await page.inner_text('.mats')).count('500') == 1)
            await page.click('[data-act=wsbuy][data-id=scoop]'); await page.wait_for_timeout(150)
            check(tag + 'three parts offered, inline, no popup', await page.evaluate("document.querySelectorAll('[data-act=wspick]').length") == 3 and await page.query_selector('.modal') is None)
            check(tag + 'parts are not tappable right away', await page.evaluate("document.querySelector('[data-act=wspick]').disabled"))
            await page.wait_for_timeout(1000)
            await page.screenshot(path=os.path.join(SHOTS, f'v038-{w}-offer.png'))
            r = await page.evaluate(FIT); check(tag + 'offer fits, nothing sideways', not r['bad'] and r['sw'] <= r['iw'] + 1, r)
            await page.click('[data-act=wspick][data-id="0"]'); await page.wait_for_timeout(300)
            check(tag + 'part fitted and listed', await page.evaluate("__EH.S.ws.parts.length===1 && !__EH.S.ws.offer") and 'Fitted parts' in await page.inner_text('#colM' if wide else '#panel'))
            if not wide: await page.click('[data-act=stview][data-id=mods]'); await page.wait_for_timeout(300)
            if not wide_console(page): await page.click('[data-act=stview][data-id=con]')
            await page.click('[data-act=ocsys][data-id=energy]'); await page.locator('[data-lever]').fill('1'); await page.wait_for_timeout(600)
            t = await page.inner_text('[data-bind=oct]')
            check(tag + 'overclock running, heat shown', 'Boosting energy' in t and 'heat' in t and 'stops in' in t, t)
            await page.locator('[data-lever]').fill('2'); await page.wait_for_timeout(300)
            check(tag + 'push arms with a warning', await page.evaluate("__EH.S.oc.push") and 'breach at 150' in await page.inner_text('.oc'))
            await page.evaluate("__EH.S.oc.heat=120"); await page.wait_for_timeout(500)
            check(tag + 'past 100: x2', '\u00d72' in await page.inner_text('[data-bind=oct]'))
            await page.locator('[data-lever]').fill('0'); await page.wait_for_timeout(300)
            check(tag + 'stop: cooling, buttons off', 'Cooling' in await page.inner_text('[data-bind=oct]') and await page.evaluate("document.querySelector('[data-lever]').disabled"))
            if not wide: await page.click('#nav button[data-id=trips]'); await page.wait_for_timeout(300)
            check(tag + 'five gear and kit choices', await page.evaluate("document.querySelectorAll('[data-act=gear]').length") == 5)
            await page.click('[data-act=gear][data-id=probes]'); await page.wait_for_timeout(400)
            check(tag + 'probes raise the shown materials', 'Materials +' in await page.inner_text('[data-bind=lootmods]'))
            check(tag + 'kit price shown', 'supplies' in await words(page, '[data-bind="kit:probes"]'))
            r = await page.evaluate(FIT); check(tag + 'trip card fits, nothing sideways', not r['bad'] and r['sw'] <= r['iw'] + 1, r)
            await page.screenshot(path=os.path.join(SHOTS, f'v038-{w}-trips.png'))
            await page.click('[data-act=launch]'); await page.wait_for_timeout(300)
            check(tag + 'launch carries the kit, then it is used up', await page.evaluate("__EH.S.expeds.some(e=>e.probes) && !__EH.sel.probes"))
            if wide:
                check(tag + 'three columns kept', await page.evaluate("['colL','colM','colR'].every(i=>document.getElementById(i).offsetWidth>250)"))
                z = await page.evaluate("+getComputedStyle(document.body).zoom")
                check(tag + 'density kept', abs(z - (0.78 if w >= 2200 else 0.9 if w >= 1700 else 1)) < 0.01, z)
            await ctx.close()
        await b.close()
    bad = [e for e in errs if 'favicon' not in e]
    check('no console errors', not bad, bad[:3])
    print('\nFAILS:', fails if fails else 'none')
    if fails: raise SystemExit(1)
try: asyncio.run(main())
finally: srv.terminate()
