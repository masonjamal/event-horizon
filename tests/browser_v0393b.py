# v0.3.9.3b: frame rate setting. Uses an uncapped headless browser so rates above 60 can be measured.
import asyncio, http.server, threading, functools, os
from playwright.async_api import async_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html' % srv.server_address[1]
async def rate(p, secs=1.5):
    await p.mouse.click(5, 5)
    a = await p.evaluate("({f:__EH.scene.stats.frames, g:__EH.scene.angle, t:performance.now()})")
    await p.wait_for_timeout(int(secs * 1000))
    b = await p.evaluate("({f:__EH.scene.stats.frames, g:__EH.scene.angle, t:performance.now(), ms:__EH.scene.stats.ms/__EH.scene.stats.frames})")
    s = (b['t'] - a['t']) / 1000
    return (b['f'] - a['f']) / s, (b['g'] - a['g']) / s, b['ms']
async def main():
    async with async_playwright() as pw:
        for flags in ([], ['--disable-frame-rate-limit', '--disable-gpu-vsync']):
            br = await pw.chromium.launch(args=flags)
            p = await br.new_page(viewport={'width': 390, 'height': 800}); errs = []
            p.on('pageerror', lambda e: errs.append(str(e)))
            await p.goto(URL); await p.wait_for_timeout(1200)
            res = {}
            for v in ('60', '120', '165', 'max'):
                await p.evaluate("v=>__EH.scene.setFps(v)", v); await p.wait_for_timeout(300)
                res[v] = await rate(p); print(flags and 'uncapped' or 'vsync60', v, 'fps %.0f  speed %.3f  drawms %.2f' % res[v])
            speeds = [r[1] for r in res.values()]
            assert max(speeds) - min(speeds) < 0.08 * max(speeds), ('speed changed with frame rate', speeds)
            if flags:
                assert 50 <= res['60'][0] <= 64 and 100 <= res['120'][0] <= 126 and res['165'][0] > 135 and res['max'][0] > res['165'][0], res
            else:
                assert all(45 <= r[0] <= 64 for r in res.values()), res
            await p.evaluate("window.dispatchEvent(new Event('blur'))"); await p.wait_for_timeout(300)
            assert await p.evaluate("__EH.scene.stats.interval") >= 42
            await p.evaluate("window.dispatchEvent(new Event('focus'))")
            # setting in the menu is saved on this device
            await p.evaluate("localStorage.setItem('eh_fps_v1','120')"); await p.reload(); await p.wait_for_timeout(1000)
            await p.mouse.click(5, 5); assert abs(await p.evaluate("__EH.scene.interval") - 1000/120) < 0.1
            assert not errs, errs
            await br.close()
    print('v0.3.9.3b OK')
asyncio.run(main())
