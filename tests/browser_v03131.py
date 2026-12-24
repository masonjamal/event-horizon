"""v0.3.13.2 The Bridge part 2 and mute: stations, alerts, instruments at phone to 7680x1440. Usage: python3 tests/browser_v03131.py"""
import asyncio, os
exec(open(os.path.dirname(os.path.abspath(__file__)) + '/browser_v0313.py').read().split('async def main():')[0].replace('PORT = 8831', 'PORT = 8833'))
SIZES = ((360, 740, True), (390, 844, True), (412, 915, True), (1280, 720, False), (1920, 1080, False), (2560, 1440, False), (5120, 1440, False), (7680, 1440, False))
ALARM = "(()=>{const S=__EH.S;S.al.cur={sys:'research',text:'Sample jam',exp:S.clock+170};})()"
NOX = "document.documentElement.scrollWidth<=innerWidth+1 && [...document.querySelectorAll('.stn,.instr,.icell,#cmd,#alarm')].filter(e=>e.offsetParent).every(e=>e.scrollWidth<=e.clientWidth+1)"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h, touch in SIZES:
            t = f'{w}x{h}: '; errs = []; phone = w < 1000
            ctx, g = await page_at(b, errs, w, h, touch); ev = g.evaluate
            if phone:
                await g.locator('nav >> text=Station').first.click(); await g.wait_for_timeout(300); await g.locator('[data-act=stview][data-id=con]').click(); await g.wait_for_timeout(500)
            check(t + 'three station cards', await ev("[...document.querySelectorAll('.stn')].filter(e=>e.offsetParent).length") == 3)
            check(t + 'nothing wider than its box', await ev(NOX))
            r0 = await ev("__EH.E.rates(__EH.S).research")
            await g.locator('[data-act=pw][data-id^=research]:visible').last.click(); await g.wait_for_timeout(500)
            check(t + 'power button moves a cell', await ev("__EH.S.pw.research") == 3 and await ev("__EH.E.rates(__EH.S).research") > r0)
            await g.locator('[data-act=post][data-id^=research]:not([disabled]):visible').first.click(); await g.wait_for_timeout(500)
            check(t + 'lead posted', await ev("!!__EH.S.post.research"))
            await ev(ALARM); await g.wait_for_timeout(900)
            check(t + 'alert bar shows', await ev("document.body.classList.contains('alerting') && !!document.querySelector('#alarm').offsetParent || document.querySelector('#alarm').getBoundingClientRect().height>0"))
            check(t + 'alert: nothing wider than its box', await ev(NOX))
            await g.screenshot(path=f'{SHOTS}/v03131-{w}.png')
            had = await ev("__EH.S.res.research")
            await g.locator('[data-act=answer]:visible').first.click(); await g.wait_for_timeout(700)
            check(t + 'answered and paid', await ev("__EH.S.al.cur===null") and await ev("__EH.S.res.research") > had and not await ev("document.body.classList.contains('alerting')"))
            if phone: await ev("document.querySelector('nav button').click()")
            check(t + 'no page errors', not errs, errs[:3])
            await ctx.close()
        ctx, g = await page_at(b, [], 1280, 720); ev = g.evaluate
        check('mute off by default', await ev("!EHHum.muteBg()"))
        await ev("EHHum.setMuteBg(true)"); await ev("window.dispatchEvent(new Event('blur'))")
        check('muted while in the background', await ev("EHHum.muted()"))
        await ev("window.dispatchEvent(new Event('focus'))")
        check('sound back on return', not await ev("EHHum.muted()"))
        check('setting remembered', await ev("localStorage.getItem('eh_mute_bg_v1')") is not None)
        await b.close()
    srv.kill(); raise SystemExit(1 if fails else 0)
asyncio.run(main())
