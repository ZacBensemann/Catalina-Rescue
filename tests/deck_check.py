"""Fly carrier qualification using keys and the touch stick on the local hosted build."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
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
    press = page.tap if touch else page.click
    display = page.locator('#deck-display')
    modal = page.locator('#hud-end-modal')
    fate = page.locator('#duel-fate')

    def capture(phase):
        page.screenshot(path=shots / f'deck-{device}-{phase}.jpg', quality=94, scale='css')

    def approach():
        expect(modal).to_be_hidden()
        expect(display).to_be_visible()
        expect(display).to_have_attribute('data-phase', 'approach')
        expect(page.locator('#deck-status')).to_have_text(re.compile(r'\S'))
        expect(page.locator('#deck-order')).to_have_text(re.compile(r'\S'))
        for selector in ('#deck-status', '#deck-order', '#deck-ball'):
            element = page.locator(selector)
            expect(element).to_be_visible()
            expect(element).to_be_in_viewport(ratio=.95)
        expect(fate).to_be_empty()
        print(device, display.inner_text(), flush=True)

    try:
        page.goto(url)
        choose_sortie(page, 'qualification', touch)
        expect(page.locator('#btn-run')).to_be_enabled()
        capture('menu')
        press('#btn-run')
        approach()
        page.wait_for_timeout(750)
        capture('approach')

        # Push the nose below the glide path using only ordinary flight inputs.
        if touch:
            stick = page.locator('#touch-stick')
            expect(stick).to_be_visible()
            box = stick.bounding_box()
            session = page.context.new_cdp_session(page)
            finger = dict(id=1, x=box['x'] + box['width'] / 2, y=box['y'] + box['height'] * .1)
            session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[finger]))
        else:
            page.mouse.move(viewport['width'] / 2, viewport['height'] / 2)
            page.keyboard.down('w')
        try:
            expect(fate).to_contain_text('IMPACT', timeout=60000)
        finally:
            if touch:
                session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
                session.detach()
            else:
                page.keyboard.up('w')
        expect(modal).to_be_hidden()
        page.wait_for_timeout(400)
        capture('impact')
        expect(modal).to_be_visible()
        expect(display).to_be_hidden()
        expect(page.locator('#end-title')).to_have_text(re.compile(r'\S'))
        capture('debrief')
        press('#btn-end-restart')
        approach()
        press('#btn-hud-lobby')
        expect(page.locator('#pause-screen')).to_be_visible()
        press('#pause-leave-match')
        expect(page.locator('#group-solo')).to_be_visible()
        expect(display).to_be_hidden()
        assert not errors, errors
        print(device, 'carrier approach, impact, debrief, retry and exit passed', flush=True)
    except Exception:
        print(device, errors, flush=True)
        capture('failure')
        raise
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
        try:
            for mobile in (False, True):
                check(browser, mobile)
        finally:
            browser.close()
