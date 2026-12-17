"""Phone-size browser run for Event Horizon (Playwright + Chromium).
Usage:  python3 tests/browser_test.py        (CHROME=/path/to/chrome to use a specific browser; screenshots go to tests/shots/)"""
import asyncio, json, os, subprocess, sys, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); SHOTS = os.path.join(HERE, 'shots')
os.makedirs(SHOTS, exist_ok=True)
PORT = 8765
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []; fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if extra != '' else ''))
    if not cond: fails.append(name)
def shot(n): return os.path.join(SHOTS, n)
url = f'http://localhost:{PORT}/index.html'

async def dismiss_modals(page, limit=12):
    titles = []
    for _ in range(limit):
        if not await page.query_selector('.modal'): break
        titles.append(await page.inner_text('.modal h3'))
        btn = await page.query_selector('.modal [data-act=ok]')
        if not btn: break
        await page.tap('.modal [data-act=ok]'); await page.wait_for_timeout(120)
    return titles

async def main():
    async with async_playwright() as p:
        launch = {'args': ['--no-sandbox']}
        if os.environ.get('CHROME'): launch['executable_path'] = os.environ['CHROME']
        b = await p.chromium.launch(**launch)
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = await ctx.new_page()
        page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        await page.goto(url); await page.wait_for_selector('.scoop')
        man = await page.evaluate("fetch('manifest.webmanifest').then(r=>r.json())")
        check('manifest ok', man['display'] == 'standalone' and len(man['icons']) == 3)
        await page.wait_for_function("navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(()=>true)")
        check('service worker active', await page.evaluate("navigator.serviceWorker.ready.then(r=>!!r.active)"))
        check('cache is the 0.2.0 one and has scene.js', await page.evaluate("caches.keys().then(async k=>k.includes('eh-0.2.0') && !!(await (await caches.open('eh-0.2.0')).match('scene.js')))"))
        check('version shown', (await page.inner_text('#ver')) == 'v0.2.0')
        for _ in range(10): await page.tap('.scoop')
        check('scoop adds energy', await page.evaluate("__EH.S.res.energy") >= 19)
        await page.tap('[data-act=buy][data-id=collector]')
        check('buy collector via tap', await page.evaluate("__EH.S.bld.collector") == 1)
        await page.wait_for_timeout(700)
        sc = await page.evaluate("({f:__EH.scene.stats.frames, avg:__EH.scene.stats.ms/Math.max(1,__EH.scene.stats.frames), red:__EH.scene.reduced})")
        check('scene is drawing, cheap per frame', sc['f'] >= 5 and sc['avg'] < 8 and not sc['red'], sc)
        await page.screenshot(path=shot('station.png'))

        # fast-forward to the signal (the new experiments intro may come first)
        await page.evaluate("""()=>{const S=__EH.S,E=__EH.E; S.res.energy=5000; for(let i=0;i<4;i++){E.buy(S,'collector');E.buy(S,'lab');E.buy(S,'farm');} E.buyUpgrade(S,'sails'); E.advance(S,200); S.wall=Date.now();}""")
        await page.wait_for_selector('.modal')
        titles = await dismiss_modals(page)
        check('signal + experiments intro modals', any('signal' in t.lower() for t in titles) and any('experiments' in t.lower() for t in titles), titles)
        await page.tap('#nav button[data-id=trips]')
        await page.evaluate("__EH.S.res.energy=2000; __EH.S.res.supplies=200")
        await page.tap('[data-act=bay]'); await page.wait_for_selector('[data-act=launch]'); await page.tap('[data-act=launch]')
        check('launch via UI', await page.evaluate("__EH.S.expeds.length") == 1)
        await page.screenshot(path=shot('trips_out.png'))
        await page.evaluate("__EH.E.advance(__EH.S,30); __EH.S.wall=Date.now()")
        await page.wait_for_selector('.modal'); await dismiss_modals(page)
        await page.evaluate("__EH.S.res.supplies=300; __EH.S.res.energy=3000")
        await page.tap('[data-act=dest][data-id=ring]'); await page.tap('[data-act=launch]')
        await page.evaluate("__EH.E.advance(__EH.S,65,()=>0.99); __EH.S.wall=Date.now()")
        await page.wait_for_selector('.modal'); await dismiss_modals(page)
        await page.evaluate("__EH.S.res.supplies=300; __EH.S.res.energy=3000; __EH.S.res.exotic=10; __EH.S.res.research=500")
        await page.tap('[data-act=dest][data-id=skirt]')
        check('skirt shows unknown risk first time', '??' in await page.inner_text('[data-bind=trip]'))
        await page.tap('[data-act=launch]')
        await page.evaluate("__EH.E.advance(__EH.S,95); __EH.S.wall=Date.now()")
        await page.wait_for_selector('.modal')
        check('first stranding fires', 'stranded' in await page.inner_text('.modal h3'))
        await page.tap('[data-act=ok]')
        await page.evaluate("__EH.E.advance(__EH.S,45); __EH.S.wall=Date.now()")
        await page.wait_for_selector('.log.garb')
        await page.screenshot(path=shot('stranded.png'), full_page=True)
        await page.tap('[data-act=decode]')
        check('decode a radio log', await page.evaluate("__EH.S.strand[0].logs.filter(l=>l.decoded).length") == 1)
        await page.tap('[data-act=rescue][data-m=tether]')
        await page.evaluate("__EH.E.advance(__EH.S,70,()=>0.5); __EH.S.wall=Date.now()")
        await page.wait_for_selector('.modal')
        check('rescue completes', 'home' in await page.inner_text('.modal h3'))
        await dismiss_modals(page)
        st = await page.evaluate("({n:__EH.S.strand.length, r:__EH.S.rescues, relics:__EH.S.relics.length})")
        check('rescue state', st['n'] == 0 and st['r'] == 1 and st['relics'] == 1, st)

        # ---------- random event with a choice ----------
        await page.tap('#nav button[data-id=station]')
        await page.evaluate("__EH.S.res.supplies=50; __EH.S.res.energy=500; __EH.E.fireEvent(__EH.S,'wreck')")
        await page.wait_for_selector('.evbtn')
        check('event banner appears, no blocking modal', not await page.query_selector('.modal') and 'wreck' in (await page.inner_text('.evbtn')).lower())
        await page.tap('.evbtn'); await page.wait_for_selector('.modal .choice')
        n = await page.evaluate("document.querySelectorAll('.modal .choice').length")
        dis = await page.evaluate("[...document.querySelectorAll('.modal .choice')].every(b=>b.disabled)")
        check('event shows 3 choices, disabled for the first moment (no mis-tap)', n == 3 and dis, (n, dis))
        await page.wait_for_timeout(1300)
        en = await page.evaluate("[...document.querySelectorAll('.modal .choice')].every(b=>!b.disabled)")
        check('choices enable after the delay', en)
        await page.screenshot(path=shot('event.png'))
        await page.tap('.modal [data-act=evclose]')
        check('"decide later" keeps the event pending, banner stays', await page.evaluate("!!__EH.S.ev.pending") and bool(await page.query_selector('.evbtn')))
        await page.tap('.evbtn'); await page.wait_for_timeout(1200)
        await page.tap('.modal [data-act=evpick][data-id=leave]')
        await page.wait_for_selector('.modal')
        check('outcome modal after choosing', 'left alone' in await page.inner_text('.modal h3'), await page.inner_text('.modal h3'))
        await dismiss_modals(page)
        d = await page.evaluate("({p:__EH.S.ev.pending, last:__EH.S.diary[__EH.S.diary.length-1].text})")
        check('event resolved and the hole reacts in the diary', d['p'] is None and 'wreck' in d['last'], d['last'])
        check('banner gone', not await page.query_selector('.evbtn'))

        # ---------- Faculty experiment, runs while the app is closed ----------
        await page.tap('#nav button[data-id=station]')
        await page.evaluate("__EH.S.res.research=900; __EH.S.res.supplies=300")
        await page.wait_for_selector('[data-act=xpstart][data-id=spin]')
        await page.screenshot(path=shot('station_xp.png'), full_page=True)
        await page.tap('[data-act=xpstart][data-id=spin]')
        await page.wait_for_selector('[data-bar^="xp:"]')
        check('experiment starts from the UI', await page.evaluate("__EH.S.xp.active.length") == 1)
        await page.evaluate("""()=>{const S=__EH.S; S.wall=Date.now()-3*3600*1000; localStorage.setItem('eh_save_v1', JSON.stringify(S));}""")
        await page.reload(); await page.wait_for_selector('.modal')
        txt = await page.inner_text('.modal')
        check('away report after 3h', 'away 3h' in txt, txt[:60].replace('\n', ' '))
        titles = await dismiss_modals(page)
        done = await page.evaluate("({d:__EH.S.xp.done.spin, a:__EH.S.xp.active.length, ev:__EH.S.ev.pending, cnt:__EH.S.ev.count})")
        check('experiment finished while the app was closed', done['d'] and done['a'] == 0 and any('Spin' in t for t in titles), titles)
        check('no random event fired while away', done['ev'] is None)
        await page.wait_for_selector('[data-act=upg][data-id=ergo]')
        check('the bigger upgrade is on the board', True)
        await page.screenshot(path=shot('station_after_xp.png'), full_page=True)
        for t in ['orbit', 'diary', 'more']:
            await page.tap(f'#nav button[data-id={t}]'); await page.wait_for_timeout(150)
            await page.screenshot(path=shot(f'{t}.png'), full_page=True)

        # ---------- persistence / offline / export ----------
        await page.tap('[data-act=savenow]')
        before = await page.evaluate("({clock:__EH.S.clock, rescues:__EH.S.rescues, diary:__EH.S.diary.length})")
        await page.reload(); await page.wait_for_selector('#panel *')
        after = await page.evaluate("({clock:__EH.S.clock, rescues:__EH.S.rescues, diary:__EH.S.diary.length})")
        check('progress survives reload', after['rescues'] == 1 and after['clock'] >= before['clock'] and after['diary'] == before['diary'], (before, after))
        await ctx.set_offline(True)
        await page.reload(); await page.wait_for_selector('#panel *')
        check('loads fully offline', await page.evaluate("document.title=='Event Horizon' && !!__EH.S && !!__EH.scene"))
        await page.tap('#nav button[data-id=station]'); await page.tap('.scoop')
        check('plays offline', await page.evaluate("__EH.S.total.energy>0"))
        await ctx.set_offline(False)
        await page.evaluate("""()=>{const S=__EH.S; S.wall=Date.now()-2*3600*1000; localStorage.setItem('eh_save_v1', JSON.stringify(S));}""")
        await page.reload(); await page.wait_for_selector('.modal')
        check('away report after 2h', 'away 2h' in await page.inner_text('.modal'))
        await dismiss_modals(page)
        await page.tap('#nav button[data-id=more]'); await page.tap('[data-act=export]')
        s = await page.evaluate("document.getElementById('exp').value || document.getElementById('exp').textContent")
        check('export produced text', len(s) > 100, len(s))
        check('export imports back', await page.evaluate("(s)=>{const o=__EH.E.importSave(s); return o && o.rescues}", s) == 1)

        # ---------- scene states (separate page so the main run is untouched) ----------
        sp = await ctx.new_page(); sp.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        await sp.goto(url); await sp.wait_for_selector('.scoop')
        await sp.evaluate("""()=>{const S=__EH.S; Object.assign(S.bld,{collector:8,lab:5,farm:3}); S.upg.sails=true; S.bayBuilt=true; S.orbit=7; S.hull=22; S.breach=true;
          S.crew.pip.status='away'; S.expeds.push({id:901,dest:'ring',lead:'pip',start:S.clock-20,end:S.clock+40,tether:true,shield:false});
          S.crew.vik.status='stranded'; S.strand.push({id:902,crew:'vik',since:S.clock-900,dest:'skirt',logs:[],nextRadio:1e12,rescue:null,radioN:0});
          S.crew.flux.status='stranded'; S.strand.push({id:903,crew:'flux',since:S.clock-60,dest:'skirt',logs:[],nextRadio:1e12,rescue:null,radioN:0});
          S.wall=Date.now();}""")
        await sp.wait_for_timeout(1500)
        await sp.locator('#scene').screenshot(path=shot('scene_busy.png'))
        await sp.wait_for_timeout(500)
        await sp.locator('#scene').screenshot(path=shot('scene_busy2.png'))
        st = await sp.evaluate("({f:__EH.scene.stats.frames, avg:__EH.scene.stats.ms/__EH.scene.stats.frames, max:__EH.scene.stats.maxMs})")
        check('busy scene (modules, probe, tether, strandings, sparks) stays cheap', st['avg'] < 8, st)
        await sp.evaluate("""()=>{const S=__EH.S; S.strand.length=0; S.crew.vik.status='ready'; S.crew.flux.status='ready'; S.expeds.length=0; S.crew.pip.status='ready'; S.breach=false; S.hull=100;
          S.strand.push({id:905,crew:'vik',since:S.clock-60,dest:'skirt',logs:[],nextRadio:1e12,rescue:{rescuer:'rook',method:'tether',start:S.clock-15,end:S.clock+45,risk:0.1}}); S.crew.vik.status='stranded'; S.crew.rook.status='away';}""")
        await sp.wait_for_timeout(1200)
        await sp.locator('#scene').screenshot(path=shot('scene_rescue.png'))
        # tapping the window pets the cats
        box = await sp.locator('#scene').bounding_box()
        pets = await sp.evaluate("__EH.S.cats.pets")
        await sp.touchscreen.tap(box['x'] + 30, box['y'] + box['height'] - 20)
        check('tapping the cat window pets the cats', await sp.evaluate("__EH.S.cats.pets") == pets + 1)
        await sp.close()

        # ---------- reduced motion: one calm picture per second, no sparks ----------
        rctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, reduced_motion='reduce')
        rp = await rctx.new_page(); rp.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        await rp.goto(url); await rp.wait_for_selector('.scoop')
        await rp.evaluate("()=>{const S=__EH.S; S.breach=true; S.hull=10; S.bld.collector=5;}")
        await rp.wait_for_timeout(3300)
        rs = await rp.evaluate("({f:__EH.scene.stats.frames, red:__EH.scene.reduced, iv:__EH.scene.interval})")
        check('reduced motion: scene redraws about once a second', rs['red'] and rs['f'] <= 5 and rs['iv'] == 1000, rs)
        await rp.locator('#scene').screenshot(path=shot('scene_reduced.png'))
        await rctx.close()

        # ---------- a real v0.1.0 save loads ----------
        fx = open(os.path.join(HERE, 'fixtures', 'save-v0.1.0.json'), encoding='utf8').read()
        octx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        await octx.add_init_script("if(!localStorage.getItem('seeded')){localStorage.setItem('seeded','1');var o=JSON.parse(" + json.dumps(fx) + ");o.wall=Date.now()-120000;localStorage.setItem('eh_save_v1',JSON.stringify(o));}")
        op = await octx.new_page(); op.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        await op.goto(url); await op.wait_for_selector('#panel *')
        got = await op.evaluate("({gv:__EH.S.gv,v:__EH.S.v,bld:__EH.S.bld.collector,strand:__EH.S.strand.length,xp:__EH.S.xp.active.length,ev:__EH.S.ev.pending})")
        check('v0.1.0 save loads in the new version', got['gv'] == '0.2.0' and got['v'] == 2 and got['bld'] == 53 and got['xp'] == 0 and got['ev'] is None, got)
        await op.wait_for_selector('.modal')
        titles = await dismiss_modals(op)
        check('welcome-to-0.2.0 note shown once', any('0.2.0' in t for t in titles), titles)
        await op.screenshot(path=shot('old_save.png'))
        await octx.close()

        # ---------- corrupt save recovery ----------
        ctx2 = await b.new_context(); p2 = await ctx2.new_page()
        await p2.add_init_script("if(!sessionStorage.getItem('done')){sessionStorage.setItem('done','1');localStorage.setItem('eh_save_v1','{not json');}")
        await p2.goto(url); await p2.wait_for_selector('.scoop')
        check('corrupt save does not crash, raw copy kept', await p2.evaluate("__EH.S.clock<5 && localStorage.getItem('eh_save_v1_corrupt')==='{not json'"))
        await b.close()
    check('no console/page errors', not errs, errs[:5])
asyncio.run(main())
srv.terminate()
print('\nFAILS:', fails if fails else 'none'); sys.exit(1 if fails else 0)
