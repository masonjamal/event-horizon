"""v0.3.3 cloud sync in real browsers: a phone-size context and a desktop context talking to the real Worker code (tests/dev_worker.mjs, in-memory KV).
Usage: python3 tests/browser_v033.py"""
import asyncio, json, os, subprocess, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SHOTS = os.path.join(HERE, 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT, WPORT = 8767, 8788
procs = [subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
         subprocess.Popen(['node', os.path.join(HERE, 'dev_worker.mjs'), str(WPORT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
time.sleep(1.5)
errs = []; fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if extra != '' else ''))
    if not cond: fails.append(name)
url = f'http://localhost:{PORT}/index.html'; WURL = f'http://localhost:{WPORT}'
FIX = open(os.path.join(HERE, 'fixtures', 'save-v0.3.0.json'), encoding='utf8').read()
def seed(fixture):
    if not fixture: return ''
    return "if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');var o=JSON.parse(" + json.dumps(FIX) + ");o.wall=Date.now()-20000;localStorage.setItem('eh_save_v1',JSON.stringify(o));}"

async def newpage(b, mobile, fixture):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1280, 'height': 800}, is_mobile=mobile, has_touch=mobile)
    await ctx.add_init_script(seed(fixture))
    page = await ctx.new_page()
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    await page.goto(url + '?nointro'); await page.wait_for_selector('#panel *, #colL *')
    return ctx, page

async def clear_modals(page):
    for _ in range(6):
        if not await page.query_selector('.modal [data-act=ok]'): return
        await page.click('.modal [data-act=ok]'); await page.wait_for_timeout(150)
async def more(page):
    await clear_modals(page)
    if await page.is_visible('#nav'): await tomore(page)
    await page.wait_for_selector('text=Cloud sync')
async def tomore(page):
    if await page.is_visible('#nav'): await page.click('#nav button[data-id=more]')
async def wait_for(page, expr, ms=6000):
    t0 = time.time()
    while (time.time() - t0) * 1000 < ms:
        if await page.evaluate(expr): return True
        await page.wait_for_timeout(100)
    return False

async def main():
    async with async_playwright() as p:
        launch = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME'): launch['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**launch)

        # ---------- phone: set up ----------
        pctx, ph = await newpage(b, True, True)
        await more(ph)
        check('Cloud sync card shows on More (not linked yet)', bool(await ph.query_selector('[data-act=sycreate]')) and bool(await ph.query_selector('[data-act=sylink]')))
        check('address field is prefilled with the default Worker', (await ph.input_value('#syurl')) == 'https://event-horizon-sync.jamalmillsap99.workers.dev')
        await ph.fill('#syurl', 'not a url'); await ph.tap('[data-act=sycreate]'); await ph.wait_for_timeout(300)
        check('a bad address is refused and nothing is set up', await ph.evaluate("!__EH.sy.cfg()"))
        await ph.fill('#syurl', WURL); await ph.tap('[data-act=sycreate]')
        check('create sync links the phone and pushes (rev 1)', await wait_for(ph, "__EH.sy.cfg() && __EH.sy.cfg().rev === 1"))
        await ph.wait_for_selector('[data-bind=syncst]')
        st = await ph.inner_text('[data-bind=syncst]')
        check('status says linked and when it last synced', 'Linked' in st and 'synced' in st, st)
        await ph.tap('[data-act=sycode]'); await ph.wait_for_selector('#sycodeout')
        link = await ph.input_value('#sycodeout')
        check('link code is shown for the other device', link.startswith('EHL1.'), link[:12])
        await ph.screenshot(path=os.path.join(SHOTS, 'sync_more_phone.png'), full_page=True)
        check('six tabs and the card fit 390 px, no sideways scroll', await ph.evaluate("document.documentElement.scrollWidth<=390"))
        await ph.tap('[data-act=sycode]')
        check('the sync code never sits in the game save (export has no code)', link[5:] not in await ph.evaluate("__EH.E.exportSave(__EH.S)") and 'EH-' not in await ph.evaluate("JSON.stringify(__EH.S)"))

        # ---------- desktop: link with the code, adopt the phone save ----------
        dctx, dk = await newpage(b, False, False)
        check('desktop starts as a fresh game', await dk.evaluate("__EH.S.obs.rings") == 0 and await dk.evaluate("__EH.S.total.energy") < 1000)
        await more(dk)
        await dk.fill('#sylink', 'garbage'); await dk.click('[data-act=sylink]'); await dk.wait_for_timeout(300)
        check('a junk link code is refused', await dk.evaluate("!__EH.sy.cfg()"))
        await dk.fill('#sylink', link); await dk.click('[data-act=sylink]')
        check('desktop links and loads the phone save (5 rings, 1 solved problem)', await wait_for(dk, "__EH.S.obs.rings === 5 && !!__EH.S.op.solved.nohair"))
        check('the fresh desktop save is kept as the other save', await dk.evaluate("!!__EH.sy.other()"))
        await clear_modals(dk)
        await dk.screenshot(path=os.path.join(SHOTS, 'sync_desktop.png'))

        # ---------- desktop plays, phone catches up on open ----------
        await dk.evaluate("()=>{__EH.S.total.energy+=5e9; __EH.S.total.research+=1e9; __EH.E.buildRing(Object.assign(__EH.S,{res:Object.assign(__EH.S.res,{research:1e12,exotic:1e5})}));}")
        rings_d = await dk.evaluate("__EH.S.obs.rings")
        await tomore(dk); await dk.click('[data-act=sysync]')
        check('desktop Sync now pushes', await wait_for(dk, "__EH.sy.cfg().rev >= 2"))
        await ph.reload(); await ph.wait_for_selector('#panel *')
        check('phone opens later and picks up the desktop progress', await wait_for(ph, f"__EH.S.obs.rings === {rings_d}"), (rings_d, await ph.evaluate("__EH.S.obs.rings")))
        await clear_modals(ph)

        # ---------- offline, then conflict: more progress wins, the other is kept and swappable ----------
        await ph.route(f'{WURL}/**', lambda r: r.abort())
        await more(ph); await ph.tap('[data-act=sysync]'); await ph.wait_for_timeout(600)
        st = await ph.inner_text('[data-bind=syncst]')
        check('offline: quiet message, game keeps running, nothing lost', 'Offline' in st and await ph.evaluate("__EH.S.obs.rings") == rings_d, st)
        await ph.evaluate("__EH.S.total.energy += 10")                       # phone plays a little while offline
        await dk.evaluate("__EH.S.total.energy += 7e10")                    # desktop plays a lot and syncs
        await dk.click('[data-act=sysync]')
        await wait_for(dk, "__EH.sy.cfg().rev >= 3")
        desk_total = await dk.evaluate("__EH.S.total.energy")
        await ph.unroute(f'{WURL}/**')
        await ph.tap('[data-act=sysync]')
        check('back online: the phone takes the save with more progress', await wait_for(ph, f"Math.abs(__EH.S.total.energy - {desk_total}) < 1e6"))
        await more(ph)
        txt = await ph.evaluate("document.body.classList.contains('wide')?document.getElementById('colR').innerText:document.getElementById('panel').innerText")
        check('More says the other save is kept and offers a swap', 'is kept' in txt and bool(await ph.query_selector('[data-act=syswap]')))
        tot = await ph.evaluate("__EH.S.total.energy")
        await ph.tap('[data-act=syswap]'); await ph.wait_for_timeout(500)
        check('swap goes to the other save (less progress) and can swap back', await ph.evaluate("__EH.S.total.energy") < tot)
        await ph.screenshot(path=os.path.join(SHOTS, 'sync_conflict_phone.png'), full_page=True)
        await ph.tap('[data-act=syswap]'); await ph.wait_for_timeout(500)
        check('swapped back', abs(await ph.evaluate("__EH.S.total.energy") - tot) < 1e7)

        # ---------- unlink + no popups ----------
        await more(ph); await ph.tap('[data-act=syunlink]'); await ph.wait_for_timeout(300)
        check('unlink keeps the save and shows the setup card again', await ph.evaluate("!__EH.sy.cfg() && __EH.S.obs.rings >= 5") and bool(await ph.query_selector('[data-act=sycreate]')))
        check('sync never opened a popup (only the existing away note may appear)', not await ph.query_selector('.modal .btn:not([data-act=ok])'))
        check('no console errors', not [e for e in errs if 'net::ERR_FAILED' not in e and 'Failed to load resource' not in e], errs[:3])
        await pctx.close(); await dctx.close(); await b.close()

try:
    asyncio.run(main())
finally:
    for pr in procs: pr.terminate()
print('\nFAILS: ' + (', '.join(fails) if fails else 'none'))
raise SystemExit(1 if fails else 0)
