import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8793
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c):
    print(('PASS ' if c else 'FAIL ') + n)
    if not c: fails.append(n)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for w in (390, 1280, 1920, 2560):
            g = await b.new_page(viewport={'width': w, 'height': 900}); errs = []
            g.on('pageerror', lambda e: errs.append(str(e)))
            await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await g.wait_for_timeout(800)
            await g.evaluate("(()=>{const S=__EH.S;localStorage.removeItem('eh_sound_v1');S.ev.need=1e9;S.bayBuilt=true;S.flags.signal=true;S.res.research=1000;S.crew.pip.status='stranded';S.strand.push({id:99,crew:'pip',since:S.clock,dest:'skirt',logs:[{text:'clear words',garbled:'cl.. w..ds',decoded:false,at:0}],nextRadio:S.clock+4,rescue:null,radioN:1});S.queue=[]})()")
            if w < 1000: await g.click('[data-act=tab][data-id=trips]')
            await g.wait_for_timeout(700)
            seq = await g.evaluate('__EH.E.decodeSeq(__EH.S,99,0)')
            await g.click('[data-act=dgopen]')
            await g.wait_for_selector('.dgpad.lit', timeout=4000); check(f'{w} a pad lights', True)
            await g.wait_for_selector("text=Your turn", timeout=6000)
            await g.click(f'[data-pad="{(seq[0]+1)%4}"]'); await g.wait_for_timeout(200)
            check(f'{w} wrong tap says static', 'Static' in await g.inner_text('.dgmsg'))
            await g.wait_for_selector("text=Your turn", timeout=8000)
            if w == 390: await g.screenshot(path=ROOT + '/tests/shots/v0382_390.png')
            await g.evaluate("__EH.S.strand[0].nextRadio=__EH.S.clock"); await g.wait_for_timeout(1500)
            check(f'{w} game survives a new log', await g.locator('.dgpad').count() == 4 and await g.locator('[data-act=dgopen]').count() == await g.evaluate('__EH.S.strand[0].logs.length') - 1)
            box = await g.locator('.dg').bounding_box(); check(f'{w} fits', box['x'] >= 0 and box['x'] + box['width'] <= w)
            for x in seq:
                await g.click(f'[data-pad="{x}"]'); await g.wait_for_timeout(120)
            check(f'{w} decoded', await g.evaluate('__EH.S.strand[0].logs[0].decoded') and await g.locator('.dg').count() == 0); check(f'{w} miss then clear keeps streak 0', await g.evaluate('__EH.S.op.streak') == 0)
            check(f'{w} sound off by default', await g.evaluate("localStorage.getItem('eh_sound_v1')") is None)
            await g.click('[data-act=dgopen]'); await g.click('[data-act=dgsound]'); await g.wait_for_timeout(300)
            check(f'{w} sound toggles', 'on' in await g.inner_text('[data-act=dgsound]'))
            await g.click('[data-act=dgclose]'); check(f'{w} closes', await g.locator('.dg').count() == 0)
            check(f'{w} no errors {errs}', not errs); await g.close()
        await b.close()
    print('FAILS:', fails or 'none')
asyncio.run(main()); srv.kill()
raise SystemExit(1 if fails else 0)
