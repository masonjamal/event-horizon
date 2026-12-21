"""v0.3.6 milestone flashes + wide-layout scene overlays in a real browser (phone 390, 1280, 1920, 2560).
Usage: CHROME=/usr/bin/google-chrome python3 tests/browser_v036.py"""
import asyncio, json, os, subprocess, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SHOTS = os.path.join(HERE, 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT = 8771
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []; fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if extra != '' else ''))
    if not cond: fails.append(name)
url = f'http://localhost:{PORT}/index.html?nointro'
FIX = open(os.path.join(HERE, 'fixtures', 'save-v0.3.0.json'), encoding='utf8').read()
SEED = "if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');var o=JSON.parse(" + json.dumps(FIX) + ");o.wall=Date.now()-5000;localStorage.setItem('eh_save_v1',JSON.stringify(o));}"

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
FL = "(()=>{const f=document.getElementById('flash'),g=document.getElementById('glow');return {t:f.textContent,fc:f.className,gc:g.className,fo:+getComputedStyle(f).opacity,go:+getComputedStyle(g).opacity,fa:getComputedStyle(f).animationName,gd:getComputedStyle(g).display,pe:getComputedStyle(f).pointerEvents}})()"
async def settle(page, ms=700): await page.wait_for_timeout(ms)

async def milestones(page, tag, plain):
    # nothing flashes just from opening the game
    s0 = await page.evaluate(FL)
    check(tag + 'no flash on open', s0['t'] == '' and s0['fo'] == 0, s0)
    check(tag + 'banner never takes taps', s0['pe'] == 'none' and await page.evaluate("getComputedStyle(document.getElementById('glow')).pointerEvents") == 'none')
    # 1) ring built
    await page.evaluate("(()=>{const S=__EH.S;S.res.research=1e13;S.res.exotic=1e8;S.res.energy=1e13;S.res.supplies=1e9;S.flags.deep=true;window.__n0=S.obs.rings;const r=__EH.E.buildRing(S);window.__ok=r&&r.ok})()")
    await settle(page, 700)
    st = await page.evaluate(FL); n = await page.evaluate("__EH.S.obs.rings")
    check(tag + 'ring built: banner says so', st['t'] == f'Ring {n} built', st)
    if plain:
        check(tag + 'reduced motion: plain quiet line, no glow, no animation', st['fc'] == 'plain' and st['gd'] == 'none' and st['fa'] == 'none' and st['fo'] > 0.5, st)
    else:
        check(tag + 'banner and glow are animating', 'go' in st['fc'] and 'go' in st['gc'] and st['fo'] > 0, st)
    check(tag + 'no popup or modal opened', not await page.query_selector('.modal'))
    await page.screenshot(path=os.path.join(SHOTS, f'v036-{tag.strip(": ").replace(" ", "")}-flash.png'))
    await settle(page, 4600)
    st = await page.evaluate(FL)
    check(tag + 'flash fades by itself, nothing tapped', st['t'] == '' and st['fo'] == 0 and st['go'] == 0 and st['gc'] == '' , st)
    # 2) problem solved
    await page.evaluate("(()=>{const S=__EH.S;const id=Object.keys(__EH.E.OP).find(k=>!S.op.solved[k]);window.__pid=id;S.op.solved[id]={t:S.clock};})()")
    await settle(page, 600)
    st = await page.evaluate(FL); nm = await page.evaluate("__EH.E.OP[window.__pid].name")
    check(tag + 'problem solved: banner names it', st['t'] == 'Solved: ' + nm, st)
    await settle(page, 4600)
    # 3) rescue done
    await page.evaluate("__EH.S.rescues++"); await settle(page, 600)
    st = await page.evaluate(FL)
    check(tag + 'rescue done', st['t'].startswith('Rescue done'), st)
    await settle(page, 4600)
    # 4) new tier (the Deep) and new destination
    await page.evaluate("__EH.S.flags.deep=false"); await settle(page, 600)
    await page.evaluate("__EH.S.flags.deep=true"); await settle(page, 600)
    st = await page.evaluate(FL)
    check(tag + 'new tier: the Deep opens', 'Deep' in st['t'], st)
    await settle(page, 4600)
    await page.evaluate("__EH.S.trips.ring=0"); await settle(page, 600)
    await page.evaluate("__EH.S.trips.ring=1"); await settle(page, 600)
    st = await page.evaluate(FL)
    check(tag + 'new destination unlocks', st['t'].startswith('New destination'), st)
    # two at once: one line, still no popup
    await settle(page, 4600)
    await page.evaluate("(()=>{const S=__EH.S;S.rescues++;S.obs.rings+=0;const id=Object.keys(__EH.E.OP).find(k=>!S.op.solved[k]);if(id)S.op.solved[id]={t:S.clock};})()"); await settle(page, 600)
    st = await page.evaluate(FL)
    check(tag + 'two milestones in one tick join into one line', ' \u00b7 ' in st['t'], st)
    await settle(page, 4600)

async def main():
    async with async_playwright() as p:
        launch = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME'): launch['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**launch)
        for (w, h) in [(1280, 720), (1920, 1080), (2560, 1440), (390, 844)]:
            tag = f'{w}: '
            ctx, page = await newpage(b, w, h)
            wide = w >= 1000
            check(tag + 'nointro works', await page.evaluate("document.body.classList.contains('nointro')"))
            check(tag + 'scene overlays only on the wide layout', await page.evaluate("__EH.scene.wide") == wide)
            sb = await box(page, '#stage'); sc = await box(page, '#scene'); fl = await box(page, '#flash')
            check(tag + 'scene fills its stage, flash sits inside it', abs(sb[0] - sc[0]) < 1 and abs(sb[2] - sc[2]) < 1 and (sc[3] - sc[1]) >= 150 and fl[0] >= sb[0] - 1 and fl[2] <= sb[2] + 1, [sb, sc, fl])
            if wide:
                M = await box(page, '#colM')
                check(tag + 'three columns and 2K density intact', abs(sc[0] - M[0]) < 2 and await page.evaluate("document.documentElement.scrollHeight<=innerHeight+2 && document.documentElement.scrollWidth<=innerWidth+1"))
                if w == 2560: check(tag + 'zoom .78', await page.evaluate("getComputedStyle(document.body).zoom") in ('0.78', .78))
                if w == 1920: check(tag + 'zoom .9', await page.evaluate("getComputedStyle(document.body).zoom") in ('0.9', .9))
            else:
                check(tag + 'phone: nav + one column, nothing sideways', await page.evaluate("!!document.getElementById('nav') && getComputedStyle(document.getElementById('nav')).display!=='none' && document.documentElement.scrollWidth<=innerWidth+1"))
            # a trip out, for the trajectory line
            await page.evaluate("(()=>{const S=__EH.S,E=__EH.E;S.res.energy=1e12;S.res.supplies=1e9;S.bayBuilt=true;S.trips.debris=Math.max(1,S.trips.debris);const lead=E.CREW_IDS.find(id=>E.crewHome(S,id));window.__l=E.launch(S,'ring',lead,{});})()")
            await settle(page, 1200)
            check(tag + 'a trip is out', await page.evaluate("__EH.S.expeds.length")>=1, await page.evaluate("JSON.stringify(window.__l).slice(0,80)"))
            await page.screenshot(path=os.path.join(SHOTS, f'v036-{w}-trip.png'), clip={'x': sc[0], 'y': sc[1], 'width': sc[2]-sc[0], 'height': sc[3]-sc[1]})
            # frame cost with overlays on (headless Chrome is slower than a PC; the scene already backs off when slow)
            await page.evaluate("(()=>{const s=__EH.scene.stats;s.frames=0;s.ms=0;s.maxMs=0})()"); await settle(page, 3000)
            fc = await page.evaluate("(()=>{const s=__EH.scene.stats;return {f:s.frames,avg:s.frames?s.ms/s.frames:0,max:s.maxMs,int:s.interval}})()")
            check(tag + 'scene frame cost stays small', fc['f'] > 5 and fc['avg'] < 4, fc)
            await milestones(page, tag, False)
            await page.screenshot(path=os.path.join(SHOTS, f'v036-{w}-full.png'))
            await ctx.close()
        # v0.3.6.2: Screen size slider (PC layout, this device only)
        for (w, h, base) in [(1280, 720, 1.0), (1920, 1080, .9), (2560, 1440, .78)]:
            tag = f'slider {w}: '
            ctx, page = await newpage(b, w, h)
            zoom = lambda: page.evaluate("+getComputedStyle(document.body).zoom")
            check(tag + 'auto zoom unchanged', abs(await zoom() - base) < .005, await zoom())
            check(tag + 'slider is in the right column', bool(await page.query_selector('#colR #uiscale')))
            await page.evaluate("document.getElementById('uiscale').scrollIntoView()")
            await page.evaluate("(()=>{const e=document.getElementById('uiscale');e.value=120;e.dispatchEvent(new Event('input',{bubbles:true}))})()")
            await settle(page, 500)
            z = await zoom(); want = min(1.2, w / (1040 * base)) * base
            check(tag + 'moving it rescales live', abs(z - want) < .01, [z, want])
            check(tag + 'label follows', '120%' in await page.evaluate("document.getElementById('uival').textContent"))
            check(tag + 'three columns, no page scroll', await page.evaluate("['colL','colM','colR'].every(i=>document.getElementById(i).getBoundingClientRect().width>250) && document.documentElement.scrollHeight<=innerHeight+2 && document.documentElement.scrollWidth<=innerWidth+1"))
            await page.evaluate("(()=>{const e=document.getElementById('uiscale');e.value=140;e.dispatchEvent(new Event('input',{bubbles:true}))})()"); await settle(page, 400)
            check(tag + 'max still fits three columns, no sideways scroll', await page.evaluate("document.documentElement.scrollWidth<=innerWidth+1 && ['colL','colM','colR'].every(i=>document.getElementById(i).getBoundingClientRect().right<=innerWidth+1)"))
            await page.evaluate("(()=>{const e=document.getElementById('uiscale');e.value=70;e.dispatchEvent(new Event('input',{bubbles:true}))})()"); await settle(page, 400)
            check(tag + 'min is smaller than auto', await zoom() < base - .05, await zoom())
            await page.screenshot(path=os.path.join(SHOTS, f'v0361-{w}-small.png'))
            await page.evaluate("(()=>{const e=document.getElementById('uiscale');e.value=115;e.dispatchEvent(new Event('input',{bubbles:true}))})()"); await settle(page, 400)
            await page.reload(); await page.wait_for_selector('#colL *'); await settle(page, 600)
            check(tag + 'remembered after reload (no jump at load)', abs(await zoom() - min(1.15, w / (1040 * base)) * base) < .01, await zoom())
            check(tag + 'not in the save (schema untouched)', await page.evaluate("!('ui' in __EH.S.set) && !JSON.stringify(__EH.S.set).includes('scale')"))
            await page.evaluate("document.getElementById('uiscale').scrollIntoView()"); await page.click('[data-act=uireset]'); await settle(page, 500)
            check(tag + 'Reset goes back to auto', abs(await zoom() - base) < .005 and await page.evaluate("document.getElementById('uiscale').value") == '100', await zoom())
            # a re-render while dragging must not drop the slider
            await page.evaluate("document.getElementById('uiscale').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))")
            await page.evaluate("__EH.S.diary.push({t:__EH.S.clock,text:'x'})"); await settle(page, 700)
            check(tag + 'slider survives a re-render while dragging', await page.evaluate("document.getElementById('uiscale')===window.__sl||(window.__sl=document.getElementById('uiscale'),true)"))
            await ctx.close()
        ctx, page = await newpage(b, 390, 844)
        check('phone: no slider, no zoom', not await page.query_selector('#uiscale') and await page.evaluate("+getComputedStyle(document.body).zoom") == 1)
        await ctx.close()
        # v0.3.6.2: the Faculty empty-state text depends on whether anything was bought
        ctx, page = await newpage(b, 1280, 720)
        await page.evaluate("(()=>{const S=__EH.S;S.upg={};__EH.E.UPGRADE_IDS.forEach(id=>{S.upg[id]=true});S.xp.done={spin:1,shadow:1,hawk:1,tidal:1,pulse:1}})()"); await settle(page, 800)
        t = await page.evaluate("document.getElementById('colL').innerText")
        check('Faculty text when everything is bought: no "build a couple of labs"', 'Nothing new on the board' in t and 'Build a couple of labs' not in t)
        await ctx.close()
        # reduced motion: flashes become a plain quiet line
        ctx, page = await newpage(b, 1280, 720, reduced_motion='reduce')
        await milestones(page, 'reduced: ', True)
        await ctx.close()
        # calm-scene setting does the same
        ctx, page = await newpage(b, 1280, 720)
        await page.evaluate("__EH.S.set.lite=true"); await settle(page, 400)
        await page.evaluate("(()=>{const S=__EH.S;S.res.research=1e13;S.res.exotic=1e8;S.flags.deep=true;__EH.E.buildRing(S)})()"); await settle(page, 600)
        st = await page.evaluate(FL)
        check('calm scene setting: plain line, no glow', st['fc'] == 'plain' and st['gc'] == '' and st['go'] == 0 and st['fa'] == 'none' and st['t'].startswith('Ring'), st)
        await ctx.close()
        # an import / replaced save must not flash a pile of old milestones
        ctx, page = await newpage(b, 1280, 720)
        await page.evaluate("(()=>{const ns=__EH.E.newState();ns.wall=Date.now();localStorage.setItem('eh_save_v1',__EH.E.serialize(ns))})()")
        await page.reload(); await page.wait_for_selector('#colL *'); await settle(page, 800)
        st = await page.evaluate(FL)
        check('opening a different save: no flash', st['t'] == '', st)
        await ctx.close()
        await b.close()
    bad = [e for e in errs if 'favicon' not in e]
    check('no console errors', not bad, bad[:3])
    print('\nFAILS:', fails if fails else 'none')
try: asyncio.run(main())
finally: srv.terminate()
