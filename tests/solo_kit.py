"""Check offline arena loadouts and the 30 XP upgrade with desktop and touch controls."""
import os
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only solo_kit')
expect.set_options(timeout=30000)


def flights(page):
    return page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') || '[]')")


def check(browser, mobile, unlocked):
    viewport = dict(width=740, height=305) if mobile else dict(width=1280, height=720)
    context = browser.new_context(viewport=viewport, has_touch=mobile, is_mobile=mobile)
    page = context.new_page()
    errors, sockets = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda socket: sockets.append(socket.url))
    if unlocked:
        page.add_init_script("""
          localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
            aircraft:'PBY Catalina',mode:'Free Flight',seconds:300,score:0,
            kills:0,assists:0,deaths:0,rescued:0,result:'Completed',at:Date.now()
          }]));
        """)

    def reach(selector):
        control = page.locator(selector)
        expect(control).to_be_visible()
        control.scroll_into_view_if_needed()
        expect(control).to_be_in_viewport(ratio=.95)
        return control

    def press(selector):
        button = reach(selector)
        if mobile:
            button.tap()
        else:
            button.click()

    def select(selector, value):
        field = reach(selector)
        expect(field).to_be_enabled()
        field.select_option(value)
        expect(field).to_have_value(value)

    try:
        page.goto(url)
        reach('[data-mode-group=solo]')
        choose_sortie(page, 'dogfight', touch=mobile)
        context.set_offline(True)
        expect(page.locator('#dispatch-rank')).to_have_text('Pilot · 30 XP' if unlocked else 'Cadet · 0 XP')
        select('#fight-rules', 'arena')
        select('#bot-enemies', '1')
        select('#enemy-skill', 'cadet')
        expect(page.locator('#pacific-plane option[value=mitchell]')).to_have_js_property('disabled', True)
        weapons = [
            ('mustang', 'fifty_cal', 'Twin .50', '16.1', '600'),
            ('corsair', 'autocannon', '20 mm', '28.75', '267'),
            ('zero', 'heavy', 'Heavy', '39.1', '171'),
        ] if unlocked else [('spitfire', 'heavy', 'Heavy', '34', '171')]
        for model, weapon, label, damage, rpm in weapons:
            saved = flights(page)
            select('#pacific-plane', model)
            select('#arena-weapon', weapon)
            info = reach('#arena-boost')
            expect(info).to_contain_text(f'{damage} damage · {rpm} rpm')
            expect(info).to_contain_text('Offline boost +15% active' if unlocked else 'Offline +15% at 30 XP')
            assert info.evaluate("el=>el.hasAttribute('data-active')") == unlocked
            press('#btn-run')
            current = page.locator('#arena-kit-current')
            expected = model.title()+' · '+label+(' · +15%' if unlocked else '')
            expect(current).to_have_text(expected)
            expect(current).to_be_in_viewport(ratio=.95)
            assert current.evaluate('el => el.scrollWidth <= el.clientWidth+1'), expected
            expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
            expect(page.locator('#hud-alt')).to_be_visible()
            if mobile:
                reach('#touch-fire')
                reach('#touch-stick')
            # Measure actual frame deltas with the same 50 ms ceiling as GameEngine.
            page.evaluate("""async () => {
              let elapsed=0, last=performance.now();
              while (elapsed<1300) {
                const now=await new Promise(requestAnimationFrame);
                elapsed+=Math.max(0,Math.min(50,now-last));
                last=now;
              }
            }""")
            press('#btn-hud-lobby')
            assert flights(page)==saved
            expect(reach('#btn-finish-flight')).to_have_text('End battle & log')
            press('.resume-note')
            expect(current).to_be_visible()
            expect(current).to_have_text(expected)
            press('#btn-hud-lobby')
            assert flights(page)==saved
            press('#btn-finish-flight')
            expect(page.locator('.resume-note')).to_be_hidden()
            record, *prior = flights(page)
            assert prior==saved and record['mode']=='Free-for-all', record
            assert model in record['aircraft'].lower(), record
            assert record['result']=='Departed' and record['seconds']>=1, record
            print(viewport, expected, 'flight logged once at', round(record['seconds'],2), 's')
        assert not errors, errors
        assert not sockets, sockets
    finally:
        context.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader'])
    try:
        for touch in [False, True]:
            for upgraded in [False, True]:
                check(browser, touch, upgraded)
    finally:
        browser.close()
