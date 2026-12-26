"""v0.4.2 The Descent: play a whole dive by tapping, on a phone and on the wide / 2 / 3 screen layouts. SHOTS=dir saves pictures."""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8765
SHOTS = os.environ.get('SHOTS')
bad = 0

def ck(name, cond, extra=''):
    global bad
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    bad += 0 if cond else 1

SETUP = """() => { const S = __EH.S; S.bayBuilt = true; S.flags.signal = true; S.flags.firstStrand = true; S.ev.need = 1e9; S.ev.pending = null;
  S.sal.built.pskirt = true; S.res.supplies = 5e4; S.res.research = 1e5; S.queue.length = 0; S.set.tut = false; }"""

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
            pg.wait_for_timeout(700)

            def tap(sel):
                el = pg.locator(sel).first
                el.click()      # click scrolls by itself and retries if a redraw swaps the button under it
                pg.wait_for_timeout(120)

            def over():
                return pg.evaluate("() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.dive, .dive *, #descent, #descent *')].map(e => e.scrollWidth - e.clientWidth))")

            def shot(tag):
                if SHOTS:
                    pg.screenshot(path=os.path.join(SHOTS, '%s_%s.png' % (name, tag)))

            ck(name + ': dive card shows', pg.locator('.dive [data-act=dvstart]').count() == 1)
            tap('[data-act=dvlead][data-id=rook]')
            tap('[data-act=dvstart]')
            ck(name + ': dive starts', pg.evaluate('() => !!__EH.S.dive.cur && __EH.S.dive.cur.lead === "rook"'))
            tap('[data-act=dvspecial]')
            ck(name + ': scout names the next steps', pg.locator('.dmap small').count() > 0)
            shot('map')
            for theme in ['light', 'dark']:
                low = pg.evaluate('''(t) => { document.documentElement.setAttribute('data-theme', t);
                  const lum = c => { const v = c.match(/[\\d.]+/g).slice(0, 3).map(n => { n /= 255; return n <= .03928 ? n / 12.92 : Math.pow((n + .055) / 1.055, 2.4); }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
                  return [...document.querySelectorAll('.dnode')].map(e => { const s = getComputedStyle(e), a = lum(s.color), b = lum(s.backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }).filter(r => r < 4.5).length; }''', theme)
                ck(name + ': node text readable (' + theme + ')', low == 0, low)
                shot('map_' + theme)
            ck(name + ': one set of choices at a time', pg.locator('.drow.now').count() == 1 and pg.locator('.drow:has(button)').count() == 1)
            ck(name + ': choices sit above the path taken', pg.evaluate('''() => { const r = [...document.querySelectorAll('.drow')], n = r.findIndex(e => e.classList.contains('now')); return r.slice(0, n).every(e => e.querySelector('.ahead')); }'''))
            worst, floors, seen_node, guard = over(), 0, False, 0
            while pg.evaluate('() => !!__EH.S.dive.cur') and guard < 60:
                guard += 1
                if pg.locator('button.dnode.open').count():
                    tap('button.dnode.open')
                elif pg.locator('[data-act=dvpick]:not([disabled])').count():
                    if not seen_node:
                        shot('node'); seen_node = True
                    tap('[data-act=dvpick]:not([disabled])')
                elif pg.locator('[data-act=dvdeep]').count() and floors < 1:
                    shot('deeper'); floors += 1
                    tap('[data-act=dvdeep]')
                else:
                    tap('[data-act=dvbank]')
                worst = max(worst, over())
            tap('[data-act=dvclose][data-f=dvdone]')
            ck(name + ': dive finishes by tapping', not pg.evaluate('() => !!__EH.S.dive.cur'), guard)
            ck(name + ': went one floor deeper', floors == 1, floors)
            ck(name + ': nothing overflows', worst <= 0, worst)
            ck(name + ': cooldown shows', pg.locator('[data-bind=dvwait]').count() == 1)
            tab('diary')
            tap('[data-act=logsec][data-id=book]')
            ck(name + ': discovery book has finds and blanks', pg.locator('.log:has-text("???")').count() > 20 and pg.locator('.log b').count() > 3)
            ck(name + ': book does not overflow', pg.evaluate('() => document.documentElement.scrollWidth - innerWidth') <= 0)
            shot('book')
            pg.reload()
            pg.wait_for_timeout(600)
            ck(name + ': book survives a reload', pg.evaluate('() => Object.keys(__EH.S.book).length > 3 && __EH.S.dive.n === 1'))
            ck(name + ': no page errors', not errs, errs)
            c.close()
        b.close()
finally:
    srv.terminate()
print('all passed' if not bad else '%d FAILED' % bad)
sys.exit(1 if bad else 0)
