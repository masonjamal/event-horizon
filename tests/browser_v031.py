"""v0.3.1 phone-size browser run: press-and-hold to buy (real touch via CDP), buy x1/x10/Max, tune all, pin, ready dot, haptics, folds, settings, away note.
Usage: python3 tests/browser_v031.py"""
import asyncio, json, os, subprocess, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SHOTS = os.path.join(HERE, 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT = 8766
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []; fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if extra != '' else ''))
    if not cond: fails.append(name)
url = f'http://localhost:{PORT}/index.html'
FIX = open(os.path.join(HERE, 'fixtures', 'save-v0.3.0.json'), encoding='utf8').read()
VIB = "window.__vib=0; navigator.vibrate=function(){window.__vib++; return true;};"

def seed(wall_ago_ms):
    return VIB + "if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');var o=JSON.parse(" + json.dumps(FIX) + ");o.wall=Date.now()-" + str(wall_ago_ms) + ";localStorage.setItem('eh_save_v1',JSON.stringify(o));}"

async def words(page, sel):      # v0.3.8.4: icons stand in for resource words; read them back through their labels
    return await page.locator(sel).first.evaluate("e=>{const c=e.cloneNode(true);c.querySelectorAll('.ri').forEach(i=>i.replaceWith(i.getAttribute('aria-label')));e.parentNode.insertBefore(c,e);const t=c.innerText;c.remove();return t}")

async def newpage(b, ago=20000, touch=True):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=touch, has_touch=touch)
    await ctx.add_init_script(seed(ago))
    page = await ctx.new_page()
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    await page.goto(url); await page.wait_for_selector('#panel *')
    return ctx, page

async def clear_modals(page):
    for _ in range(8):
        if not await page.query_selector('.modal [data-act=ok]'): return
        await page.tap('.modal [data-act=ok]'); await page.wait_for_timeout(150)

async def center(page, sel):
    await clear_modals(page)
    await page.evaluate("(s)=>document.querySelector(s).scrollIntoView({block:'center'})", sel)
    await page.wait_for_timeout(80)
    r = await page.evaluate("(s)=>{const b=document.querySelector(s).getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2,b.left,b.top,b.right,b.bottom]}", sel)
    return r

async def tdown(cdp, x, y): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
async def tmove(cdp, x, y): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x, 'y': y}]})
async def tup(cdp): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

async def main():
    async with async_playwright() as p:
        launch = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME'): launch['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**launch)

        # ---------- a real v0.3.0 save upgrades ----------
        ctx, page = await newpage(b)
        cdp = await ctx.new_cdp_session(page)
        got = await page.evaluate("({v:__EH.S.v,gv:__EH.S.gv,rings:__EH.S.obs.rings,pin:__EH.S.pin,set:__EH.S.set,solved:Object.keys(__EH.S.op.solved),note:__EH.S.diary.filter(d=>/updated to 0\\.3\\.1/.test(d.text)).length})")
        check('v0.3.0 save upgrades to schema v5 / 0.3.3, rings and problems kept', got['v'] == 5 and got['gv'] == '0.3.9.3e' and got['rings'] == 5 and got['solved'] == ['nohair'], got)
        check('defaults: no pin, haptics on, normal hold, x1, short numbers', got['pin'] is None and got['set']['haptics'] and got['set']['hold'] == 'normal' and got['set']['qty'] == '1' and got['set']['fmt'] == 'short' and not got['set']['lite'], got['set'])
        check('one quiet update note, no popup', got['note'] == 1 and not await page.query_selector('.modal'))
        check('cache is eh-0.3.7', await page.evaluate("navigator.serviceWorker.ready.then(()=>caches.keys()).then(k=>k.includes('eh-0.3.9.3e') && !k.includes('eh-0.3.2'))"))
        check('version shown', (await page.inner_text('#ver')) == 'v0.3.9.3e')
        nav = await page.evaluate("[...document.querySelectorAll('#nav button')].map(b=>Math.round(b.getBoundingClientRect().right))")
        check('six tabs still fit 390 px, no sideways scroll', nav[-1] <= 390 and await page.evaluate("document.documentElement.scrollWidth<=390"), nav)

        # ---------- press and hold on a module (real touch) ----------
        await page.evaluate("()=>{const S=__EH.S; S.res.energy=1e13; S.res.research=1e12; S.res.exotic=1e5; S.res.supplies=1e5;}")
        await page.wait_for_timeout(300)
        sel = '[data-act=buy][data-id=collector]'
        n0 = await page.evaluate("__EH.S.bld.collector")
        x, y = (await center(page, sel))[:2]
        for i in range(5):                                   # five quick taps = exactly five buys (no double-spend from the click that follows)
            await tdown(cdp, x, y); await page.wait_for_timeout(70); await tup(cdp); await page.wait_for_timeout(350)
        n1 = await page.evaluate("__EH.S.bld.collector")
        check('5 quick touch taps buy exactly 5', n1 - n0 == 5, (n0, n1))
        await page.tap(sel); await page.wait_for_timeout(300)
        check('page.tap buys exactly 1', await page.evaluate("__EH.S.bld.collector") == n1 + 1)
        n2 = n1 + 1
        await tdown(cdp, x, y); await page.wait_for_timeout(250); await tup(cdp); await page.wait_for_timeout(700)
        check('a short press (before repeat starts) buys exactly one', await page.evaluate("__EH.S.bld.collector") == n2 + 1)
        n3 = n2 + 1
        series = []
        await tdown(cdp, x, y)
        t0 = time.time()
        for _ in range(8):
            await page.wait_for_timeout(250)
            series.append(await page.evaluate("__EH.S.bld.collector") - n3)
        sel_text = await page.evaluate("getSelection().toString()")
        await tup(cdp)
        check('holding keeps buying, slow at first then faster', series[-1] >= 6 and series[1] <= 2 and (series[-1] - series[3]) > (series[3] - series[0]) - 1, series)
        await page.wait_for_timeout(100)
        hold_end = await page.evaluate("__EH.S.bld.collector")
        await page.wait_for_timeout(900)
        check('stops on release', await page.evaluate("__EH.S.bld.collector") == hold_end)
        check('no text selected after a long hold', sel_text == '' and await page.evaluate("getSelection().toString()") == '', sel_text)
        css = await page.evaluate("(s)=>{const c=getComputedStyle(document.querySelector(s));return [c.userSelect||c.webkitUserSelect,c.webkitTouchCallout]}", sel)
        prevented = await page.evaluate("(s)=>{const e=new MouseEvent('contextmenu',{bubbles:true,cancelable:true});document.querySelector(s).dispatchEvent(e);return e.defaultPrevented}", sel)
        check('long-press context menu is blocked and selection is off for hold buttons', prevented and css[0] == 'none', css)
        check('hold buys were saved', await page.evaluate("JSON.parse(localStorage.getItem('eh_save_v1')).bld.collector") == hold_end)

        # can't afford the next one -> stops by itself, never negative
        c = await page.evaluate("()=>{const S=__EH.S,E=__EH.E; S.res.energy=E.buildingCost(S,'lab')*3.5; return S.bld.lab}")
        lab = '[data-act=buy][data-id=lab]'
        lx, ly = (await center(page, lab))[:2]
        await page.evaluate("()=>{__EH.S.res.energy=__EH.E.buildingCost(__EH.S,'lab')*3.5}")
        await tdown(cdp, lx, ly); await page.wait_for_timeout(3500); await tup(cdp)
        after = await page.evaluate("({lab:__EH.S.bld.lab,e:__EH.S.res.energy})")
        check('hold stops when the next one is not affordable (no overspend)', 1 <= after['lab'] - c <= 4 and after['e'] >= 0, (c, after))

        # slide off the button -> stops
        await page.evaluate("__EH.S.res.energy=1e13")
        await page.wait_for_timeout(300)
        x, y = (await center(page, sel))[:2]
        await tdown(cdp, x, y); await page.wait_for_timeout(1000)
        mid = await page.evaluate("__EH.S.bld.collector")
        await tmove(cdp, x, max(5, y - 200)); await page.wait_for_timeout(150)
        stopped = await page.evaluate("__EH.S.bld.collector")
        await page.wait_for_timeout(900)
        check('it was repeating before the slide', stopped > n3 + 1 and mid > hold_end, (mid, stopped))
        check('sliding the finger off stops it', await page.evaluate("__EH.S.bld.collector") - stopped <= 0, (stopped, await page.evaluate("__EH.S.bld.collector")))
        await tup(cdp)

        # ---------- Tune holds; Ring and Open Problem starts stay single tap ----------
        await page.tap('#nav button[data-id=deep]'); await page.wait_for_selector('.card.next')
        await page.evaluate("()=>{const S=__EH.S; S.res.research=1e13; S.res.energy=1e13; S.res.exotic=1e6; S.op.active=null;}")
        await page.wait_for_timeout(400)
        mic = '[data-act=micro][data-id="4"]'
        have = await page.query_selector(mic)
        lv0 = await page.evaluate("__EH.S.obs.lv[4]")
        mx, my = (await center(page, mic))[:2]
        await tdown(cdp, mx, my); await page.wait_for_timeout(1500); await tup(cdp); await page.wait_for_timeout(300)
        lv1 = await page.evaluate("__EH.S.obs.lv[4]")
        check('Tune repeats while held (and stops at the ring maximum)', lv1 - lv0 >= 3 and lv1 <= await page.evaluate("__EH.E.microMax(__EH.S)"), (lv0, lv1))
        r0 = await page.evaluate("__EH.S.obs.rings")
        rx, ry = (await center(page, '[data-act=ring]'))[:2]
        await tdown(cdp, rx, ry); await page.wait_for_timeout(1600); await tup(cdp); await page.wait_for_timeout(400)
        check('Ring build stays single tap even when held 1.6 s', await page.evaluate("__EH.S.obs.rings") == r0 + 1, await page.evaluate("__EH.S.obs.rings"))
        await page.evaluate("()=>{const S=__EH.S; S.res.research=1e13; S.res.exotic=1e6; S.op.active=null;}")
        await page.wait_for_timeout(400)
        osel = '[data-act=opstart]'
        ox, oy = (await center(page, osel))[:2]
        await tdown(cdp, ox, oy); await page.wait_for_timeout(1600); await tup(cdp); await page.wait_for_timeout(400)
        cost_once = await page.evaluate("__EH.S.op.active && 1")
        check('Open Problem start stays single tap (one problem, one payment)', cost_once == 1 and await page.evaluate("Object.keys(__EH.S.op.solved).length") == 1)
        check('no hold attribute on ring and problem starts', await page.evaluate("!document.querySelector('[data-act=ring]').hasAttribute('data-hold') && !document.querySelector('[data-act=opstart]')?.hasAttribute('data-hold')"))

        # ---------- buy x1 / x10 / Max ----------
        await page.tap('#nav button[data-id=station]'); await page.wait_for_selector('.chips.qty')
        await page.evaluate("__EH.S.res.energy=1e13")
        b0 = await page.evaluate("__EH.S.bld.farm")
        await page.tap('[data-act=qty][data-id="10"]'); await page.wait_for_timeout(200)
        lab_txt = await page.inner_text('[data-act=buy][data-id=farm]')
        check('x10 toggle changes the button label', '\u00d710' in lab_txt, lab_txt)
        await clear_modals(page)
        await page.tap('[data-act=buy][data-id=farm]'); await page.wait_for_timeout(300)
        check('x10 buys ten', await page.evaluate("__EH.S.bld.farm") == b0 + 10)
        await page.evaluate("__EH.S.res.energy=5e5")
        await page.tap('[data-act=qty][data-id=max]'); await page.wait_for_timeout(200)
        exp = await page.evaluate("__EH.E.maxBuyable(__EH.S,'lab')")
        l0 = await page.evaluate("__EH.S.bld.lab")
        await page.tap('[data-act=buy][data-id=lab]'); await page.wait_for_timeout(300)
        check('Max buys all it can afford', exp > 1 and await page.evaluate("__EH.S.bld.lab") == l0 + exp, (exp, await page.evaluate("__EH.S.bld.lab") - l0))
        await page.evaluate("__EH.S.res.energy=3")
        await page.wait_for_timeout(400)
        check('x10 / Max buttons disable when unaffordable', await page.evaluate("document.querySelector('[data-act=buy][data-id=collector]').disabled"))
        await page.tap('[data-act=qty][data-id="1"]')
        check('toggle choice is saved', await page.evaluate("JSON.parse(localStorage.getItem('eh_save_v1')).set.qty") == '1')

        # ---------- haptic tick ----------
        await page.evaluate("()=>{__EH.S.res.energy=1e13; window.__vib=0}")
        await page.wait_for_timeout(300)
        await page.tap('[data-act=buy][data-id=collector]'); await page.wait_for_timeout(200)
        v1 = await page.evaluate("window.__vib")
        check('a buy gives one haptic tick', v1 == 1, v1)
        await page.tap('#nav button[data-id=more]'); await page.wait_for_selector('[data-act=sethaptics]')
        await page.tap('[data-act=sethaptics]'); await page.wait_for_timeout(200)
        await page.evaluate("window.__vib=0")
        await page.tap('#nav button[data-id=station]'); await page.tap('[data-act=buy][data-id=collector]'); await page.wait_for_timeout(200)
        check('haptics off switch works', await page.evaluate("window.__vib") == 0 and await page.evaluate("__EH.S.set.haptics") is False)
        await page.tap('#nav button[data-id=more]'); await page.tap('[data-act=sethaptics]')

        # ---------- settings: hold speed, reduced scene, number format ----------
        await page.screenshot(path=os.path.join(SHOTS, 'more_settings.png'), full_page=True)
        await page.tap('[data-act=setlite]'); await page.wait_for_timeout(1200)
        sc = await page.evaluate("({red:__EH.scene.reduced,iv:__EH.scene.interval})")
        check('reduced scene: calm picture once a second', sc['red'] and sc['iv'] == 1000, sc)
        await page.tap('[data-act=setlite]'); await page.wait_for_timeout(300)
        check('reduced scene can be switched off again', not await page.evaluate("__EH.scene.reduced"))
        await page.tap('[data-act=setfmt][data-id=sci]'); await page.wait_for_timeout(300)
        chips = await page.evaluate("[...document.querySelectorAll('#res .chip b')].map(e=>e.textContent)")
        check('scientific numbers', any('e' in t for t in chips[:3]), chips)
        await page.tap('[data-act=setfmt][data-id=short]'); await page.wait_for_timeout(300)
        chips = await page.evaluate("[...document.querySelectorAll('#res .chip b')].map(e=>e.textContent)")
        check('short numbers', any(t[-1] in 'KMBT' or t.endswith('Qa') or t.endswith('Qi') for t in chips[:3]), chips)
        counts = {}
        await page.tap('#nav button[data-id=station]')
        for sp in ['slow', 'fast']:
            await page.tap('#nav button[data-id=more]'); await page.tap(f'[data-act=sethold][data-id={sp}]')
            await page.tap('#nav button[data-id=station]'); await page.evaluate("__EH.S.res.energy=1e15"); await page.wait_for_timeout(300)
            x, y = (await center(page, sel))[:2]
            k0 = await page.evaluate("__EH.S.bld.collector")
            await tdown(cdp, x, y); await page.wait_for_timeout(1600); await tup(cdp); await page.wait_for_timeout(200)
            counts[sp] = await page.evaluate("__EH.S.bld.collector") - k0
        check('hold speed: Fast repeats more than Slow', counts['fast'] > counts['slow'] >= 2, counts)
        await page.tap('#nav button[data-id=more]'); await page.tap('[data-act=sethold][data-id=normal]')

        # ---------- Deep: tune all, pin, ready dot, folds ----------
        await page.tap('#nav button[data-id=station]')
        await page.evaluate("()=>{const S=__EH.S; S.res.research=1; S.res.energy=1; S.res.exotic=0; S.op.active=null; S.pin=null;}")
        await page.wait_for_timeout(1100)
        check('no ready dot when nothing on Deep is affordable', not await page.evaluate("document.querySelector('#nav [data-id=deep]').classList.contains('ready')"), await page.evaluate("({res:__EH.S.res,ready:__EH.E.deepReady(__EH.S),rings:__EH.S.obs.rings,lv:__EH.S.obs.lv,op:__EH.S.op.active,mc:__EH.E.microCost(__EH.S,0),modal:!!document.querySelector('.modal')})"))
        await page.evaluate("()=>{const S=__EH.S; S.res.research=1e13; S.res.energy=1e13; S.res.exotic=1e6;}")
        await page.wait_for_timeout(1100)
        check('quiet ready dot on the Deep tab when something is affordable', await page.evaluate("document.querySelector('#nav [data-id=deep]').classList.contains('ready')"))
        check('the dot is only a dot: no popup, no audio', not await page.query_selector('.modal') and await page.evaluate("document.querySelectorAll('audio').length") == 0 and not await page.evaluate("typeof AudioContext!=='undefined' && !!window.__ac"))
        await page.screenshot(path=os.path.join(SHOTS, 'ready_dot.png'))
        await page.tap('#nav button[data-id=deep]'); await page.wait_for_selector('[data-act=tuneall]')
        check('the dot hides while you are on Deep', not await page.evaluate("document.querySelector('#nav [data-id=deep]').classList.contains('ready')"))
        before = await page.evaluate("({lv:__EH.S.obs.lv.slice(), rings:__EH.S.obs.rings, bld:JSON.stringify(__EH.S.bld), op:JSON.stringify(__EH.S.op)})")
        label = await page.inner_text('[data-act=tuneall]')
        check('Tune all shows how many tune-ups', 'tune-up' in label, label)
        await page.tap('[data-act=tuneall]'); await page.wait_for_timeout(400)
        after = await page.evaluate("({lv:__EH.S.obs.lv.slice(), rings:__EH.S.obs.rings, bld:JSON.stringify(__EH.S.bld), op:JSON.stringify(__EH.S.op), mx:__EH.E.microMax(__EH.S)})")
        check('Tune all tunes every ring and nothing else', all(l == after['mx'] for l in after['lv']) and after['rings'] == before['rings'] and after['bld'] == before['bld'] and after['op'] == before['op'], after['lv'])
        check('Tune all disables itself when nothing is left', await page.evaluate("document.querySelector('[data-act=tuneall]').disabled"))
        # folds
        tuned_rows = await page.evaluate("document.querySelectorAll('.ringrow').length")
        await page.tap('[data-act=fold][data-id=tuned]'); await page.wait_for_timeout(200)
        check('tuned rings collapse', await page.evaluate("document.querySelectorAll('.ringrow').length") == 0 and tuned_rows > 0, tuned_rows)
        await page.tap('[data-act=fold][data-id=tuned]'); await page.wait_for_timeout(200)
        check('tuned rings expand again', await page.evaluate("document.querySelectorAll('.ringrow').length") == tuned_rows)
        solved_n = await page.evaluate("document.querySelectorAll('#panel .tag.good').length")
        await page.tap('[data-act=fold][data-id=solved]'); await page.wait_for_timeout(200)
        sol_txt = await page.inner_text('#panel')
        check('solved problems collapse (header stays, cards go)', 'No-Hair' not in sol_txt.split('Solved problems')[-1] or await page.evaluate("__EH.S.set.fold.solved"), solved_n)
        check('fold state is saved', await page.evaluate("JSON.parse(localStorage.getItem('eh_save_v1')).set.fold.solved") is True)
        await page.tap('[data-act=fold][data-id=solved]')

        # pin a ring, then a problem
        await page.evaluate("()=>{const S=__EH.S; S.res.research=0; S.res.exotic=0; S.res.energy=1e9; S.op.active=null;}")
        await page.wait_for_timeout(500)
        await page.tap('[data-act=pin][data-k=ring]'); await page.wait_for_timeout(300)
        hd = await page.inner_text('[data-bind=nexthd]'); nx = await page.inner_text('[data-bind=next]')
        check('pinned ring shows in Next up with its cost and ETA', 'PINNED' in hd and 'Ring' in nx and ('ready' in nx or 'needs' in nx), (hd, nx))
        check('pinned goal has a progress bar', bool(await page.query_selector('.card.next [data-bar=next]')))
        await page.evaluate("()=>{const S=__EH.S; const c=__EH.E.ringCost(S.obs.rings); S.res.research=c.research*0.5; S.res.exotic=c.exotic*0.25;}")
        await page.wait_for_timeout(600)
        w = await page.evaluate("parseFloat(document.querySelector('.card.next [data-bar=next]').style.width)")
        check('progress bar tracks the pin (about a quarter)', 15 < w < 35, w)
        await page.screenshot(path=os.path.join(SHOTS, 'deep_pinned.png'), full_page=True)
        await page.reload(); await page.wait_for_selector('#panel *')
        check('pin survives a reload', await page.evaluate("JSON.stringify(__EH.S.pin)") == '{"k":"ring"}')
        await page.tap('#nav button[data-id=deep]'); await page.wait_for_selector('[data-act=pin]')
        await page.tap('[data-act=pin][data-k=ring]'); await page.wait_for_timeout(300)
        check('tapping the pin again unpins', await page.evaluate("__EH.S.pin") is None and 'NEXT UP' in await page.inner_text('[data-bind=nexthd]'))
        opb = await page.query_selector('[data-act=pin][data-k=op]')
        if opb:
            await opb.scroll_into_view_if_needed(); await opb.tap(); await page.wait_for_timeout(300)
            check('a problem can be pinned', await page.evaluate("__EH.S.pin && __EH.S.pin.k") == 'op' and 'PINNED' in await page.inner_text('[data-bind=nexthd]'))
        else:
            check('a problem can be pinned (no open problem in this save)', False)

        # ---------- v0.3.2: rewards shown on the plan card ----------
        await clear_modals(page)
        await page.tap('#nav button[data-id=trips]'); await page.wait_for_selector('[data-bind=loot]')
        lt = await words(page, '[data-bind=loot]'); lm = await page.inner_text('[data-bind=lootmods]')
        check('plan card shows the expected reward range', lt.startswith('Reward') and 'supplies' in lt and 'Strangelets' in lt, lt)
        check('plan card says what scales it and what a failure pays', 'If it goes wrong' in lm, lm)
        chip = await words(page, '[data-act=dest][data-id=debris]')
        check('each unlocked destination chip shows its reward range', 'Strangelets' in chip and 'supplies' in chip, chip)
        await page.tap('[data-act=lead][data-id=pip]'); await page.wait_for_timeout(200)
        check('picking Pip (x1.15 loot) updates the numbers and lists the bonus', 'Pip' in await page.inner_text('[data-bind=lootmods]'))
        await page.screenshot(path=os.path.join(SHOTS, 'trip_rewards.png'), full_page=False)

        # ---------- zero page errors ----------
        check('no console errors on the phone run', not errs, errs[:3])
        await ctx.close()

        # ---------- while you were away: what you can now afford ----------
        ctx2, pg = await newpage(b, ago=2 * 3600 * 1000)
        await pg.wait_for_selector('.modal')
        body = await pg.inner_text('.modal')
        check('Welcome back lists what you can now afford', 'You can now afford:' in body and 'Collector' in body, body[-160:])
        await pg.screenshot(path=os.path.join(SHOTS, 'away_afford.png'))
        await pg.tap('.modal [data-act=ok]')
        await ctx2.close()

        # ---------- desktop mouse hold works too ----------
        ctx3, mp = await newpage(b, touch=False)
        await mp.evaluate("__EH.S.res.energy=1e13"); await mp.wait_for_timeout(300)
        m0 = await mp.evaluate("__EH.S.bld.collector")
        box = await (await mp.query_selector('[data-act=buy][data-id=collector]')).bounding_box()
        await mp.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        await mp.mouse.down(); await mp.wait_for_timeout(1500); await mp.mouse.up(); await mp.wait_for_timeout(300)
        m1 = await mp.evaluate("__EH.S.bld.collector")
        check('mouse hold repeats', m1 - m0 >= 4, (m0, m1))
        await mp.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2); await mp.wait_for_timeout(300)
        check('mouse click buys exactly one', await mp.evaluate("__EH.S.bld.collector") == m1 + 1)
        await mp.focus('[data-act=buy][data-id=collector]'); await mp.keyboard.press('Enter'); await mp.wait_for_timeout(300)
        check('keyboard Enter buys exactly one', await mp.evaluate("__EH.S.bld.collector") == m1 + 2)
        check('no console errors on the desktop run', not errs, errs[:3])
        await ctx3.close()
        await b.close()

try:
    asyncio.run(main())
finally:
    srv.terminate()
print('\nFAILS: ' + (', '.join(fails) if fails else 'none'))
raise SystemExit(1 if fails else 0)
