"""Solo naval weapon changes through real desktop and phone controls.

Run with python tests/hosted.py --only naval_sight after building.
"""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:\d+', url):
    raise ValueError('Use the isolated hosted test server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser, touch):
    device = 'mobile' if touch else 'desktop'
    viewport = dict(width=915, height=412) if touch else dict(width=1440, height=900)
    page = browser.new_page(viewport=viewport, is_mobile=touch, has_touch=touch)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text else None)
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    press = page.tap if touch else page.click
    switch = page.locator('#naval-switch')
    release = page.locator('#btn-hud-bomb')
    guidance = page.locator('#torpedo-guidance')
    bomb = page.locator('#bomb-sight')
    lead = page.locator('#torpedo-lead')
    aim = page.locator('#torpedo-aim')

    def capture(name):
        page.screenshot(path=shots / f'naval-sight-{device}-{name}.jpg', quality=94, scale='css')

    def launch(mode, low=False):
        choose_sortie(page, mode, touch)
        if mode in ('naval', 'breakwater'):
            expect(page.locator('#pacific-plane')).to_have_value('mitchell')
            expect(page.locator('#naval-entry')).to_be_visible()
            if low:
                page.select_option('#naval-entry', 'low')
        else:
            expect(page.locator('#naval-entry')).to_be_hidden()
        press('#btn-run')
        expect(page.locator('#hud-root')).to_be_visible()
        expect(page.locator('#hud-end-modal')).to_be_hidden()

    def leave():
        assert not errors, errors
        press('#btn-hud-lobby')
        expect(page.locator('#pause-screen')).to_be_visible()
        press('#pause-leave-match' if page.locator('#pause-leave-match').is_visible() else '#btn-finish-flight')
        expect(page.locator('#group-solo')).to_be_visible()

    def select_torpedo():
        expect(switch).to_be_in_viewport(ratio=.95)
        expect(switch).to_have_attribute('aria-pressed', 'false')
        expect(release).to_have_text('BOMB')
        press('#naval-switch')
        expect(switch).to_have_attribute('aria-pressed', 'true')
        expect(release).to_have_text('TORP')
        expect(release).to_be_in_viewport(ratio=.95)
        expect(bomb).to_be_hidden()
        expect(guidance).to_be_in_viewport(ratio=.95)

    try:
        page.goto(url)
        launch('naval')
        select_torpedo()
        expect(guidance).to_contain_text(re.compile('too high', re.I))
        press('#btn-hud-bomb')
        expect(guidance).to_contain_text(re.compile('descend', re.I))
        expect(release).to_be_enabled()
        expect(lead).to_be_hidden()
        capture('high')
        press('#naval-switch')
        expect(switch).to_have_attribute('aria-pressed', 'false')
        expect(guidance).to_be_hidden()
        expect(bomb).to_be_visible()
        press('#btn-hud-bomb')
        expect(release).to_be_disabled(timeout=4000)
        expect(release).to_have_text(re.compile(r'BOMB \d+s'))
        leave()

        launch('breakwater', low=True)
        select_torpedo()
        expect(lead).to_be_visible(timeout=5000)
        expect(aim).to_be_visible(timeout=5000)
        capture('lead')
        press('#btn-hud-bomb')
        expect(release).to_be_disabled(timeout=4000)
        expect(release).to_have_text(re.compile(r'TORP \d+s'))
        expect(guidance).to_contain_text(re.compile('torpedo away', re.I), timeout=3000)
        capture('away')
        leave()

        for mode in ('free', 'qualification'):
            launch(mode)
            expect(page.locator('#naval-sight')).to_be_hidden()
            for control in (switch, guidance, lead, aim):
                expect(control).to_be_hidden()
            if mode == 'free':
                expect(release).to_have_text('BOMB')
                expect(release).to_be_enabled()
                leave()
            else:
                expect(page.locator('#deck-display')).to_have_attribute('data-phase', 'approach')
                expect(release).to_be_hidden()
        assert not errors, errors
        print(device, 'high release rejected, bomb and low torpedo released, Free Flight and deck clear', flush=True)
    except Exception:
        print(device, errors, guidance.all_text_contents(), release.all_text_contents(), flush=True)
        capture('failure')
        raise
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        for mobile in (False, True):
            check(browser, mobile)
    finally:
        browser.close()
