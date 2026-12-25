"""v0.4.2.2 full screen is a settings toggle (was: automatic when sideways). Usage: python3 tests/browser_v03141.py"""
import asyncio, os
exec(open(os.path.dirname(os.path.abspath(__file__)) + '/browser_v0313.py').read().split('async def main():')[0].replace('PORT = 8831', 'PORT = 8841'))
APP = "(()=>{const m=window.matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: standalone)'?{matches:true}:m(q)})()"
FS = "!!document.fullscreenElement"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for app in (True, False):
            t = 'installed app: ' if app else 'browser tab: '; errs = []
            ctx = await b.new_context(viewport={'width': 844, 'height': 390}, has_touch=True, is_mobile=True)
            if app: await ctx.add_init_script(APP)
            g = await ctx.new_page(); g.on('pageerror', lambda e: errs.append(str(e)))
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(900)
            await g.evaluate("__EH.S.set.tut=false"); await g.wait_for_timeout(500)
            check(t + 'not full screen before a tap', not await g.evaluate(FS))
            await g.locator('#nav button').nth(1).tap(); await g.wait_for_timeout(700)
            check(t + 'off by default: a tap leaves it alone', not await g.evaluate(FS))
            await g.locator('#gearbtn').tap(); await g.wait_for_timeout(500)
            await g.locator('[data-act=setfull]').tap(); await g.wait_for_timeout(700)
            check(t + 'toggle on goes full screen', await g.evaluate(FS))
            check(t + 'toggle reads On', await g.locator('[data-act=setfull]').inner_text() == 'On')
            await g.screenshot(path=f'{SHOTS}/v0422-full.png')
            await g.locator('[data-act=setfull]').tap(); await g.wait_for_timeout(700)
            check(t + 'toggle off leaves full screen', not await g.evaluate(FS))
            await g.set_viewport_size({'width': 390, 'height': 844}); await g.wait_for_timeout(600)
            await g.locator('[data-act=setfull]').tap(); await g.wait_for_timeout(700)
            check(t + 'works upright too', await g.evaluate(FS))
            await g.reload(); await g.wait_for_timeout(900)
            await g.locator('#nav button').nth(1).tap(); await g.wait_for_timeout(700)
            check(t + 'after reopening, the first tap brings it back', await g.evaluate(FS))
            check(t + 'the tap still did its job', 'on' in (await g.locator('#nav button').nth(1).get_attribute('class') or ''))
            await g.evaluate("document.exitFullscreen()"); await g.wait_for_timeout(400)
            await g.locator('#nav button').nth(0).tap(); await g.wait_for_timeout(600)
            check(t + 'swiping out is respected', not await g.evaluate(FS))
            check(t + 'no page errors', not errs, errs[:3])
            await ctx.close()
        await b.close()
    srv.kill(); raise SystemExit(1 if fails else 0)
asyncio.run(main())
