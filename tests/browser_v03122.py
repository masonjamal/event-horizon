"""v0.3.12.2: volume sliders for the hum and the tune-in notes, and the tab label. Phone and wide, both themes."""
import asyncio, subprocess, time, os
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PORT = 8822; SHOTS = ROOT + '/tests/shots'
os.makedirs(SHOTS, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
fails = []
def check(n, c, x=''):
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else f' {x}'))
    if not c: fails.append(n)
SET = "([id,v])=>{const i=document.getElementById(id);i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}))}"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        for theme in ('dark', 'light'):
            for w, h, touch in ((360, 780, True), (412, 891, True), (1280, 720, False), (2560, 1440, False)):
                t = f'{theme} {w}: '; wide = w >= 1000
                ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
                await ctx.add_init_script(f"try{{localStorage.setItem('eh_theme_v1','{theme}')}}catch(e){{}}")
                g = await ctx.new_page(); errs = []
                g.on('pageerror', lambda e: errs.append(str(e)))
                g.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
                wait = g.wait_for_timeout
                await g.goto(f'http://localhost:{PORT}/index.html?nointro'); await wait(800)
                await g.evaluate("__EH.S.set.tut=false")
                if wide: check(t + 'diary heading', await g.locator("#colM h2:has-text(\"The hole's diary\")").count() == 1)
                else:
                    tab = g.locator('#nav button:has-text("The hole\'s diary")')
                    check(t + 'tab label', await tab.count() == 1)
                    check(t + 'tab text fits', await tab.evaluate('e=>e.scrollWidth<=e.clientWidth'))
                    await g.screenshot(path=f'{SHOTS}/v03122-{theme}-{w}-nav.png')
                    await g.click('#nav button:has-text("More")'); await wait(300)
                check(t + 'defaults', await g.input_value('#humvol') == '30' and await g.input_value('#dgvol') == '50')
                await g.click('[data-act=sethum]'); await wait(1800)
                lv = await g.evaluate('EHHum.level'); check(t + 'default is the old loudness', 0.045 < lv < 0.055, lv)
                await g.evaluate(SET, ['humvol', '100']); await wait(1000)
                lv = await g.evaluate('EHHum.level'); check(t + 'much louder at 100%', 0.5 < lv < 0.6, lv)
                check(t + 'label follows', await g.inner_text('#humvolval') == '100%')
                await g.evaluate(SET, ['humvol', '0']); await wait(1000)
                check(t + 'silent at 0%', await g.evaluate('EHHum.level') < 0.002)
                await g.evaluate(SET, ['humvol', '70']); await g.evaluate(SET, ['dgvol', '80'])
                await g.click('.card [data-act=dgsound]'); await wait(300)
                check(t + 'notes switch', await g.inner_text('.card [data-act=dgsound]') == 'On')
                check(t + 'saved per device, not in the save', await g.evaluate("localStorage.getItem('eh_hum_vol_v1')==='70'&&localStorage.getItem('eh_sound_vol_v1')==='80'&&!__EH.E.serialize(__EH.S).includes('vol_v1')"))
                await g.locator('#humvol').scroll_into_view_if_needed(); await wait(300)
                box = await g.locator('#humvol').bounding_box()
                if touch:
                    await g.touchscreen.tap(box['x'] + 8, box['y'] + box['height'] / 2); await wait(300)
                    check(t + 'a tap on the track does nothing', await g.input_value('#humvol') == '70')
                    cdp = await ctx.new_cdp_session(g); y = box['y'] + box['height'] / 2; x = box['x'] + 15 + 0.7 * (box['width'] - 30)
                    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
                    for i in range(1, 9):
                        await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x - i * 12, 'y': y}]}); await wait(30)
                    await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await wait(300)
                    check(t + 'drag from the handle moves it', int(await g.input_value('#humvol')) < 60, await g.input_value('#humvol'))
                else:
                    await g.mouse.click(box['x'] + box['width'] - 3, box['y'] + box['height'] / 2); await wait(300)
                    check(t + 'mouse click on the track works', await g.input_value('#humvol') == '100')
                    await g.focus('#humvol'); await g.keyboard.press('ArrowLeft'); await wait(1200)
                    check(t + 'keyboard works and keeps focus', await g.input_value('#humvol') == '95' and await g.evaluate("document.activeElement.id") == 'humvol')
                await g.screenshot(path=f'{SHOTS}/v03122-{theme}-{w}-settings.png')
                kept = await g.input_value('#humvol')
                await g.reload(); await wait(900)
                if not wide: await g.click('#nav button:has-text("More")'); await wait(300)
                check(t + 'remembered after reload', await g.input_value('#humvol') == kept and await g.input_value('#dgvol') == '80')
                check(t + 'no sideways scroll', await g.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                check(t + 'no page errors', not errs, errs)
                await ctx.close()
        await b.close()
try: asyncio.run(main())
finally: srv.terminate()
print('FAILS', len(fails))
