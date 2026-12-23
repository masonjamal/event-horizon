"""v0.3.9.1 Open Channel: radio card, tune-in by clicking pads, Faculty repeat levels (390, 1280, 1920, reduced motion)."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8799; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SETUP = "(()=>{const S=__EH.S;S.ev.need=1e9;S.ev.pending=null;S.bayBuilt=true;S.flags.signal=true;S.flags.xpIntro=true;S.trips.debris=2;S.trips.ring=2;S.bld={collector:30,lab:20,farm:20};Object.assign(S.res,{energy:2e9,research:9e8,supplies:5e8,exotic:500});S.xp.done={spin:true,shadow:true,hawk:true,tidal:true,pulse:true};S.queue=[]})()"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h, motion in ((390, 844, 'no-preference'), (1280, 720, 'no-preference'), (1920, 1080, 'no-preference'), (390, 844, 'reduce')):
            t = f'{w} {motion}: '; wide = w >= 1000
            ctx = await b.new_context(viewport={'width': w, 'height': h}, reduced_motion=motion)
            g = await ctx.new_page(); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            async def clear():
                for _ in range(5):
                    if await g.locator('[data-act=ok]').count(): await g.click('[data-act=ok]'); await g.wait_for_timeout(300)
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(800)
            await g.evaluate(SETUP); await g.wait_for_timeout(700); await clear()
            check(t + 'version shown', await g.inner_text('#ver') == 'v0.3.9.3d')
            # Faculty levels
            check(t + 'five repeat cards at level 1', await g.locator('.xplv').count() == 5)
            btn = g.locator('[data-act=xpstart][data-id=spin]')
            check(t + 'repeat button priced', 'Run again' in await btn.inner_text(), await btn.inner_text())
            await btn.click(); await g.wait_for_timeout(500)
            check(t + 'repeat running', await g.evaluate("__EH.S.xp.active.map(a=>a.id).join()") == 'spin')
            await g.evaluate("__EH.S.xp.active[0].end=__EH.S.clock"); await g.wait_for_timeout(900)
            check(t + 'finishes to level 2 with no popup', await g.evaluate("__EH.S.xp.lv.spin") == 1 and await g.locator('[data-act=ok]').count() == 0 and 'level 2' in await g.locator('.xplv', has_text='Spin').inner_text())
            # radio
            if not wide: await g.click('#nav [data-act=tab][data-id=trips]'); await g.wait_for_timeout(300)
            check(t + 'quiet radio card with a Listen in button', await g.locator('.radio').count() == 1 and 'Listen in' in await g.inner_text('.radio'))
            await g.click('[data-act=siglisten]'); await g.wait_for_timeout(250)
            anim = await g.locator('.radio').evaluate("e=>getComputedStyle(e).animationName")
            check(t + 'card flickers in (not with reduced motion)', anim == ('none' if motion == 'reduce' else 'ehtune'), anim)
            if motion != 'reduce' and w == 390: await g.screenshot(path=SHOTS + '/v0391_ripple.png')
            await g.wait_for_timeout(1800)
            check(t + 'button held while a signal waits', await g.locator('[data-act=siglisten]').is_disabled())
            if not wide: check(t + 'Trips tab badge', await g.locator('#nav [data-id=trips] .badge').count() == 1)
            await g.click('[data-act=dgopen][data-id="0"]')
            seq = await g.evaluate("__EH.E ? __EH.E.decodeSeq(__EH.S,0,__EH.S.sig.cur.n) : EH.decodeSeq(__EH.S,0,__EH.S.sig.cur.n)")
            await g.wait_for_function("(document.querySelector('.dgmsg')||{}).textContent?.startsWith('Your turn')", timeout=12000)
            await g.locator('.radio').scroll_into_view_if_needed(); await g.screenshot(path=SHOTS + f'/v0391_radio_{w}_{motion}.png')
            r0 = await g.evaluate("__EH.S.res.research")
            for q in seq: await g.click(f'[data-pad="{q}"]'); await g.wait_for_timeout(120)
            await g.wait_for_timeout(400)
            check(t + 'tuned in: paid, streak 1, card quiet', await g.evaluate("__EH.S.sig.cur===null && __EH.S.op.streak===1") and await g.evaluate("__EH.S.res.research") > r0)
            txt = await g.inner_text('[data-act=siglisten]')
            check(t + 'cooldown shown and disabled', 'ready in' in txt and await g.locator('[data-act=siglisten]').is_disabled(), txt)
            check(t + 'no sideways scroll', await g.evaluate("document.documentElement.scrollWidth<=innerWidth"))
            check(t + 'no errors', not errs, errs)
            await ctx.close()
        await b.close()
asyncio.run(main()); srv.kill()
print('FAILS', fails or 'none'); raise SystemExit(1 if fails else 0)
