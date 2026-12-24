"""v0.3.14.1 full screen sideways, so the camera cutout is not a black bar. Usage: python3 tests/browser_v03141.py"""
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
            check(t + ('a tap goes full screen' if app else 'left alone'), await g.evaluate(FS) == app)
            check(t + 'the tap still did its job', 'on' in (await g.locator('#nav button').nth(1).get_attribute('class') or ''))
            if app:
                await g.evaluate("document.exitFullscreen()"); await g.wait_for_timeout(400)
                await g.locator('#nav button').nth(0).tap(); await g.wait_for_timeout(600)
                check(t + 'swiping out is respected', not await g.evaluate(FS))
                await g.set_viewport_size({'width': 390, 'height': 844}); await g.wait_for_timeout(600)
                await g.locator('#nav button').nth(1).tap(); await g.wait_for_timeout(600)
                check(t + 'upright stays normal', not await g.evaluate(FS))
                await g.set_viewport_size({'width': 844, 'height': 390}); await g.wait_for_timeout(600)
                await g.locator('#nav button').nth(0).tap(); await g.wait_for_timeout(600)
                check(t + 'next turn goes full screen again', await g.evaluate(FS))
                for side, ins in (('left', {'left': 44}), ('right', {'right': 44})):
                    cdp = await ctx.new_cdp_session(g)
                    await cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': ins}); await g.wait_for_timeout(500)
                    btn = await g.evaluate("(()=>{const r=document.querySelector('#nav button b').getBoundingClientRect();return [r.left,r.right]})()")
                    pan = await g.evaluate("(()=>{const c=[...document.querySelectorAll('#panel *')].map(e=>e.getBoundingClientRect()).filter(r=>r.width);return Math.max(...c.map(r=>r.right))})()")
                    check(t + f'camera on the {side}: controls clear of it', (btn[0] >= 44) if side == 'left' else (pan <= 844 - 44 + 1), (btn, pan))
                    await g.screenshot(path=f'{SHOTS}/v03141-{side}.png')
            check(t + 'no page errors', not errs, errs[:3])
            await ctx.close()
        await b.close()
    srv.kill(); raise SystemExit(1 if fails else 0)
asyncio.run(main())
