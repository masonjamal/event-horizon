"""v0.3.7 milestone line on the module cards in a real browser (phone 390, 1280, 1920, 2560).
Usage: CHROME=/usr/bin/google-chrome python3 tests/browser_v037.py"""
import asyncio, json, os, subprocess, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
PORT = 8772
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []; fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if extra != '' else ''))
    if not cond: fails.append(name)
url = f'http://localhost:{PORT}/index.html?nointro'
FIX = open(os.path.join(HERE, 'fixtures', 'save-v0.3.0.json'), encoding='utf8').read()
SEED = "if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');var o=JSON.parse(" + json.dumps(FIX) + ");o.wall=Date.now()-5000;localStorage.setItem('eh_save_v1',JSON.stringify(o));}"
TXT = "(id)=>{const e=document.querySelector('[data-bind=\"ms:'+id+'\"]');return e?e.textContent:null}"
SAVE0 = None

async def main():
    async with async_playwright() as p:
        launch = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME'): launch['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**launch)
        for (w, h) in [(390, 844), (1280, 720), (1920, 1080), (2560, 1440)]:
            tag = f'{w}: '
            ctx = await b.new_context(viewport={'width': w, 'height': h})
            await ctx.add_init_script(SEED)
            page = await ctx.new_page()
            page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
            page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
            await page.goto(url); await page.wait_for_selector('#colL *, #panel *'); await page.wait_for_timeout(700)
            for _ in range(8):
                if not await page.query_selector('.modal [data-act=ok]'): break
                await page.click('.modal [data-act=ok]'); await page.wait_for_timeout(150)
            before = await page.evaluate("JSON.stringify(Object.keys(__EH.S))")
            await page.evaluate("(()=>{const S=__EH.S;S.bld.collector=76;S.bld.lab=70;S.bld.farm=67})()")
            await page.wait_for_timeout(1300)
            c = await page.evaluate(TXT, 'collector'); l = await page.evaluate(TXT, 'lab'); f = await page.evaluate(TXT, 'farm')
            check(tag + 'collectors: bonus x4, next at 100 (x8), 24 to go', c == 'Milestone bonus \u00d74 \u00b7 next at 100 owned: \u00d78 (24 to go)', c)
            check(tag + 'labs: bonus x4, next at 100, 30 to go', l == 'Milestone bonus \u00d74 \u00b7 next at 100 owned: \u00d78 (30 to go)', l)
            check(tag + 'hydroponics: bonus x4, next at 100, 33 to go', f == 'Milestone bonus \u00d74 \u00b7 next at 100 owned: \u00d78 (33 to go)', f)
            await page.evaluate("(()=>{const S=__EH.S;S.bld.lab=24;S.bld.farm=100;S.bld.collector=250})()")
            await page.wait_for_timeout(1300)
            check(tag + 'below 25: no bonus yet, next at 25', await page.evaluate(TXT, 'lab') == 'No milestone bonus yet \u00b7 next at 25 owned: \u00d72 (1 to go)')
            check(tag + '100 owned: x8, next 200', (await page.evaluate(TXT, 'farm')).startswith('Milestone bonus \u00d78 \u00b7 next at 200 owned: \u00d716 (100 to go)'))
            check(tag + '250 owned: x16, next 300', (await page.evaluate(TXT, 'collector')).startswith('Milestone bonus \u00d716 \u00b7 next at 300 owned: \u00d732 (50 to go)'))
            rate = await page.evaluate("document.querySelector('[data-bind=\"brate:lab\"]').textContent")
            check(tag + 'per-module rate still shown', 'research +' in rate and '/s each' in rate, rate)
            check(tag + 'no popup', await page.query_selector('.modal') is None)
            vis = await page.evaluate("(()=>{const e=document.querySelector('[data-bind=\"ms:lab\"]');const r=e.getBoundingClientRect();const cs=getComputedStyle(e);return {w:r.width,h:r.height,right:r.right,iw:innerWidth,sw:document.documentElement.scrollWidth,disp:cs.display}})()")
            check(tag + 'line is visible, fits the card, nothing sideways', vis['w'] > 100 and vis['h'] > 8 and vis['right'] <= vis['iw'] + 1 and vis['sw'] <= vis['iw'] + 1, vis)
            check(tag + 'save fields unchanged by milestones', await page.evaluate("JSON.stringify(Object.keys(__EH.S))") == before)
            await ctx.close()
        await b.close()
    bad = [e for e in errs if 'favicon' not in e]
    check('no console errors', not bad, bad[:3])
    print('\nFAILS:', fails if fails else 'none')
try: asyncio.run(main())
finally: srv.terminate()
