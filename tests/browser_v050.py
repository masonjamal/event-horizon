"""v0.5.0 Autopilot: the crew relay card, on a phone and on the wide / 2 / 3 screen layouts. SHOTS=dir saves pictures."""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8766
SHOTS = os.environ.get('SHOTS')
bad = 0

def ck(name, cond, extra=''):
    global bad
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    bad += 0 if cond else 1

SETUP = """() => { const S = __EH.S; S.bayBuilt = true; S.flags.signal = true; S.flags.firstStrand = true; S.flags.firstLaunch = true; S.ev.need = 1e9; S.ev.pending = null;
  S.res.supplies = 5e4; S.res.energy = 1e6; S.res.exotic = 100; S.trips.debris = 5; S.queue.length = 0; S.set.tut = false;
  S.auto.plans = [{ dest: 'debris', lead: 'pip', gear: {}, len: 0 }]; }"""

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for name, w, h, touch, bridge in [('phone', 390, 844, True, None), ('three', 7680, 1440, False, None), ('three1080', 5760, 1080, False, None),
                                           ('two', 3840, 1080, False, '2'), ('wide', 1920, 1080, False, None)]:
            c = b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, service_workers='block')
            if bridge:
                c.add_init_script("localStorage.setItem('eh_bridge','%s')" % bridge)
            pg = c.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.goto('http://localhost:%d/index.html?nointro' % PORT)
            pg.wait_for_timeout(500)
            for _ in range(3):
                if pg.locator('[data-act=ok]').count():
                    pg.locator('[data-act=ok]').first.click()
            pg.evaluate(SETUP)
            tab = lambda t: pg.locator('#nav [data-id=%s]' % t).click() if touch else None
            tab('trips')
            pg.wait_for_timeout(800)
            def tap(sel):
                pg.locator(sel).first.click()
                pg.wait_for_timeout(200)
            sw = pg.locator('[data-act=relay]').first
            ck(name + ': relay switch shows, off', sw.inner_text() == 'Off' and pg.evaluate('() => !__EH.S.auto.relay.on'))
            tap('[data-act=relup][data-id=rook]'); tap('[data-act=relup][data-id=rook]'); tap('[data-act=relup][data-id=rook]')
            ck(name + ': order moves', pg.evaluate('() => __EH.S.auto.relay.order.join()') == 'rook,pip,flux,vik')
            tap('[data-act=relay]')
            pg.wait_for_timeout(600)
            ck(name + ': first lead goes out', pg.evaluate("() => __EH.S.auto.relay.on && __EH.S.expeds[0] && __EH.S.expeds[0].lead === 'rook'"))
            ck(name + ': card says who is next', 'Debris' in pg.locator('[data-bind=relayst]').first.inner_text())
            if SHOTS:
                pg.locator('[data-act=relay]').first.scroll_into_view_if_needed()
                pg.screenshot(path=os.path.join(SHOTS, name + '_trips.png'))
            over = pg.evaluate("() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.relorder, .relorder *, .autorow, .autorow *')].map(e => e.clientWidth ? e.scrollWidth - e.clientWidth : 0))")
            ck(name + ': nothing overflows', over <= 0, over)
            pg.evaluate('() => { __EH.S.expeds[0].end = __EH.S.clock; }')
            pg.wait_for_timeout(900)
            tab('diary')
            pg.wait_for_timeout(500)
            ck(name + ': log shows what ran', pg.locator('.entry.ship:has-text("Relay: Rook")').count() > 0)
            ck(name + ': no popup', pg.locator('[data-act=ok]').count() == 0 and pg.evaluate('() => __EH.S.queue.length') == 0)
            tab('trips')
            pg.wait_for_timeout(500)
            tap('[data-act=relay]')
            ck(name + ': one tap turns it off', pg.evaluate('() => !__EH.S.auto.relay.on'))
            pg.reload(); pg.wait_for_timeout(600)
            ck(name + ': order and off survive a reload', pg.evaluate("() => !__EH.S.auto.relay.on && __EH.S.auto.relay.order.join() === 'rook,pip,flux,vik'"))
            ck(name + ': no page errors', not errs, errs)
            c.close()
        b.close()
finally:
    srv.terminate()
print('all passed' if not bad else '%d FAILED' % bad)
sys.exit(1 if bad else 0)
