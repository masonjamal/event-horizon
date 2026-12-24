"""v0.3.13.2 phone landscape. Usage: python3 tests/browser_v03132.py"""
import asyncio, os
exec(open(os.path.dirname(os.path.abspath(__file__)) + '/browser_v0313.py').read().split('async def main():')[0].replace('PORT = 8831', 'PORT = 8834'))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for w, h in ((667, 375), (780, 360), (844, 390), (915, 412)):
            t = f'{w}x{h}: '; errs = []
            ctx, g = await page_at(b, errs, w, h, True); ev = g.evaluate
            nav = (await ev(BOX, '#nav'))[0]; st = (await ev(BOX, '#stage'))[0]; res = (await ev(BOX, '#res'))[0]; pan = (await ev(BOX, '#panel'))[0]
            check(t + 'rail on the left, full height', nav[0] == 0 and nav[4] < 80 and nav[5] >= h - 1, nav)
            check(t + 'window beside the rail, above resources', st[0] >= nav[2] and st[3] <= res[1] + 1 and res[3] <= h + 1 and st[5] > 180, (st, res))
            check(t + 'content column clear of the window', pan[0] >= st[2], (pan, st))
            for i in range(6):
                await g.locator('#nav button').nth(i).click(); await g.wait_for_timeout(350)
                check(t + f'tab {i+1}: no sideways scroll', await ev("document.documentElement.scrollWidth<=innerWidth+1"))
                if i == 0: await g.screenshot(path=f'{SHOTS}/v03132-{w}.png')
            await g.locator('#nav button').first.click(); await ev("scrollTo(0,400)"); await g.wait_for_timeout(300)
            check(t + 'window stays put while scrolling', (await ev(BOX, '#stage'))[0][1] == st[1])
            await g.set_viewport_size({'width': h, 'height': w}); await g.wait_for_timeout(800)
            p2 = (await ev(BOX, '#nav'))[0]; s2 = (await ev(BOX, '#scene'))[0]
            check(t + 'turning back to portrait restores it', p2[4] >= h - 1 and abs(s2[5] - 160) <= 1, (p2, s2))
            check(t + 'no page errors', not errs, errs[:3])
            await ctx.close()
        ctx, g = await page_at(b, [], 800, 400)
        n = (await g.evaluate(BOX, '#nav'))[0]; check('a small mouse window is left alone', n[4] > 500 and n[5] < 100, n)
        await b.close()
    srv.kill(); raise SystemExit(1 if fails else 0)
asyncio.run(main())
