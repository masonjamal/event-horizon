"""v0.5.0.2: the dive page, the away label, and the saved run length. SHOTS=dir saves pictures."""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8767
SHOTS = os.environ.get('SHOTS')
bad = 0

def ck(name, cond, extra=''):
    global bad
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    bad += 0 if cond else 1

SETUP = """() => { const S = __EH.S; S.bayBuilt = true; S.flags.signal = true; S.flags.firstStrand = true; S.flags.firstLaunch = true; S.ev.need = 1e9; S.ev.pending = null;
  S.sal.built.pskirt = true; S.res.supplies = 5e4; S.res.research = 1e5; S.res.energy = 1e6; S.res.exotic = 100; S.trips.debris = 5; S.trips.skirt = 1; S.queue.length = 0; S.set.tut = false;
  S.bld.lab = 5; S.mast.debris = 500; S.hull = 82; }"""

# every part that must stay on screen, and its box against the page box
BOXES = """() => { const d = document.getElementById('descent').getBoundingClientRect();
  return { page: [d.left, d.top, d.right, d.bottom], win: [innerWidth, innerHeight],
    out: ['.dvhead [data-act=dvclose]', '.dvhull', '.dvbag', '[data-act=dvspecial]'].filter(s => { const all = [...document.querySelectorAll('#descent ' + s)];
      return !all.length || all.some(e => { const r = e.getBoundingClientRect(); return r.width < 1 || r.left < d.left - 1 || r.right > d.right + 1 || r.top < d.top - 1 || r.bottom > d.bottom + 1; }); }),
    hit: (() => { const b = document.querySelector('#descent [data-act=dvclose]').getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!e && !!e.closest('[data-act=dvclose]'); })(),
    over: Math.max(...[...document.querySelectorAll('#descent, #descent *')].map(e => e.clientWidth ? e.scrollWidth - e.clientWidth : 0)) }; }"""

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for name, w, h, touch, bridge in [('phone', 390, 844, True, None), ('sideways', 844, 390, True, None), ('pc', 1920, 1080, False, None),
                                           ('two', 3840, 1080, False, '2'), ('two-holeleft', 3840, 1080, False, 'L'), ('three', 7680, 1440, False, None)]:
            c = b.new_context(viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch, service_workers='block')
            if bridge:
                c.add_init_script("localStorage.setItem('eh_bridge_v1','2')" + (";localStorage.setItem('eh_bridge_side_v1','l')" if bridge == 'L' else ''))
            pg = c.new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            url = 'http://localhost:%d/index.html?nointro' % PORT

            def tap(sel):
                pg.locator(sel).first.click()
                pg.wait_for_timeout(200)

            def oks():
                pg.wait_for_timeout(500)
                for _ in range(4):
                    if pg.locator('[data-act=ok]').count():
                        tap('[data-act=ok]')

            def tab(t):
                if touch:
                    tap('#nav [data-id=%s]' % t)

            def shot(tag):
                if SHOTS:
                    pg.screenshot(path=os.path.join(SHOTS, '%s_%s.png' % (name, tag)))

            pg.goto(url); oks(); pg.evaluate(SETUP); oks(); pg.evaluate('() => { __EH.S.queue.length = 0; }'); tab('trips'); pg.wait_for_timeout(700)
            tap('[data-act=dvlead][data-id=rook]')
            tap('[data-act=dvstart]')
            ck(name + ': page opens on Dive', pg.locator('#descent .dmap').count() == 1)
            ck(name + ': Trips keeps only an Open dive card', pg.locator('.dive [data-act=dvopen]').count() == 1 and pg.locator('.dive .dmap').count() == 0)

            def layout(tag):
                q = pg.evaluate(BOXES)
                ck(name + ': ' + tag + ' hulls, bag, special and Back on screen', not q['out'], q)
                ck(name + ': ' + tag + ' Back is tappable', q['hit'])
                ck(name + ': ' + tag + ' nothing overflows', q['over'] <= 0, q['over'])
                l, t, r, bt = q['page']; ww, wh = q['win']
                want = {'two': (0, ww / 2), 'two-holeleft': (ww / 2, ww), 'three': (ww * 2 / 3, ww)}.get(name, (0, ww))
                ck(name + ': ' + tag + ' page fills the right screen', abs(l - want[0]) < 3 and abs(r - want[1]) < 3 and t < 1 and abs(bt - wh) < 3, (q['page'], q['win']))

            layout('map'); shot('map')
            ck(name + ': station hull shown', '82' in pg.locator('[data-bind=dvhull]').inner_text())
            pg.evaluate('() => { __EH.S.hull = 61; }'); pg.wait_for_timeout(600)
            ck(name + ': station hull stays live', pg.locator('[data-bind=dvhull]').inner_text() == '61')
            tap('button.dnode.open')
            layout('event'); shot('event')
            state = pg.evaluate('() => JSON.stringify(__EH.S.dive.cur)')
            tap('[data-act=dvclose]')
            ck(name + ': Back leaves the dive running', pg.evaluate('() => JSON.stringify(__EH.S.dive.cur)') == state and pg.locator('#descent .dvhead').count() == 0)
            tap('[data-act=dvopen]')
            ck(name + ': reopens where it was', pg.locator('#descent .dnow').count() == 1)
            pg.go_back(); pg.wait_for_timeout(400)
            ck(name + ': browser back closes the page only', pg.url == url and pg.locator('#descent .dvhead').count() == 0 and pg.evaluate('() => !!__EH.S.dive.cur'), pg.url)
            tap('[data-act=dvopen]')
            ck(name + ': opens again after back', pg.locator('#descent .dvhead').count() == 1)
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            ck(name + ': Escape closes', pg.locator('#descent .dvhead').count() == 0)
            pg.reload(); oks(); pg.wait_for_timeout(400)
            ck(name + ': reload lands on the game with the dive kept', pg.locator('#descent .dvhead').count() == 0 and pg.evaluate('() => !!__EH.S.dive.cur'))
            tab('trips'); tap('[data-act=dvopen]')
            guard = 0
            while pg.evaluate('() => !!__EH.S.dive.cur') and guard < 60:
                guard += 1
                if pg.locator('button.dnode.open').count():
                    tap('button.dnode.open')
                elif pg.locator('[data-act=dvpick]:not([disabled])').count():
                    tap('[data-act=dvpick]:not([disabled])')
                else:
                    layout('finale'); tap('[data-act=dvbank]')
            done = pg.locator('#descent .dvdone').inner_text()
            ck(name + ': summary shows loot, floors and hull', 'brought home' in done and '6 steps + finale' in done and 'hull' in done, done)
            ck(name + ': summary is in the log', pg.evaluate("() => __EH.S.log.some(e => JSON.stringify(e).indexOf('6 steps + finale') >= 0)"))
            shot('done')
            tap('[data-f=dvdone]')
            ck(name + ': Back to Trips', pg.locator('#descent .dvhead').count() == 0 and pg.locator('[data-bind=dvwait]').count() == 1)

            # a saved trip keeps its run length through a reload, and the launch switch uses it
            pg.evaluate('() => { const E = __EH.E, S = __EH.S; E.launch(S, "debris", "pip", {}, 0, false, 2); S.expeds.length = 0; S.crew.pip.status = "ready"; }')
            pg.wait_for_timeout(1500); pg.reload(); oks()
            ck(name + ': run length survives a reload', pg.evaluate('() => __EH.S.auto.plans[0] && __EH.S.auto.plans[0].len') == 2, pg.evaluate('() => JSON.stringify(__EH.S.auto.plans)'))
            ck(name + ': launch switch sends the long run', pg.evaluate('() => { __EH.E.launchAll(__EH.S); return __EH.S.expeds[0] && __EH.S.expeds[0].len; }') == 2)

            # posted lead who is out
            pg.evaluate('() => { const S = __EH.S; S.post.energy = "pip"; S.crew.pip.status = "away"; }')
            if touch:
                tab('station'); tap('[data-act=stview][data-id=con]') if pg.locator('[data-act=stview][data-id=con]').count() else None
            pg.wait_for_timeout(600)
            chip = pg.locator('[data-act=post][data-id=energy][data-who=pip]')
            ck(name + ': posted lead who is out reads away', chip.count() > 0 and 'away' in chip.first.inner_text().lower() and 'away' in chip.first.get_attribute('class') and pg.evaluate('() => __EH.S.post.energy') == 'pip', (chip.count(), pg.evaluate('() => [__EH.E.wsOpen(__EH.S), __EH.S.trips, document.querySelectorAll(".stn").length, document.querySelectorAll("[data-act=post]").length]')))
            if chip.count():
                chip.first.scroll_into_view_if_needed(); shot('station')
            ck(name + ': no page errors', not errs, errs)
            c.close()
        b.close()
finally:
    srv.terminate()
print('all passed' if not bad else '%d FAILED' % bad)
sys.exit(1 if bad else 0)
