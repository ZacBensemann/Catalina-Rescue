"""Run with GAME_URL set to the local hosted game's origin."""
import os
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')


def on_screen(locator, viewport):
    box = locator.bounding_box()
    assert box and box['x'] >= -1 and box['y'] >= -1, box
    for axis, size in [('x', 'width'), ('y', 'height')]:
        assert box[axis] + box[size] <= viewport[size] + 1, box


def check(browser, mobile):
    viewport = dict(width=844, height=390) if mobile else dict(width=1280, height=720)
    page = browser.new_page(viewport=viewport, is_mobile=mobile, has_touch=mobile)
    errors, sockets = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('websocket', lambda ws: sockets.append(ws.url))
    press = page.tap if mobile else page.click
    toggle, panel = page.locator('#squad-toggle'), page.locator('#squad-orders')
    try:
        page.goto(url)
        choose_sortie(page, 'dogfight', touch=mobile)
        for field, value in [('fight-rules', 'teams'), ('bot-enemies', '2'),
                             ('bot-allies', '2'), ('enemy-skill', 'cadet')]:
            page.select_option('#' + field, value)
        press('#btn-run')
        expect(toggle).to_be_visible(timeout=45000)
        expect(toggle).to_contain_text('Orders')
        on_screen(toggle, viewport)
        if mobile:
            press('#squad-toggle')
        else:
            page.keyboard.press('Backquote')
        expect(panel).to_be_visible()
        on_screen(panel, viewport)
        expect(panel.locator('strong')).to_contain_text('2 AI')
        expect(panel.locator('[data-order]')).to_have_count(5)
        expect(panel.locator('[data-order=auto]')).to_have_attribute('aria-pressed', 'true')
        if mobile:
            press('[data-order=cover]')
        else:
            page.keyboard.press('1')
        expect(panel).to_be_hidden()
        # Wait for a second of actual simulation so the referee accepts another order.
        expect(toggle).to_have_text(re.compile(r'Cover me [12]\ds'), timeout=15000)
        press('#squad-toggle')
        expect(panel.locator('[data-order=cover]')).to_have_attribute('aria-pressed', 'true')
        press('#btn-hud-lobby')
        expect(toggle).to_be_hidden()
        expect(panel).to_be_hidden()
        page.keyboard.press('Backquote')
        expect(panel).to_be_hidden()
        press('.resume-note')
        expect(toggle).to_contain_text('Cover me')
        expect(panel).to_be_hidden()
        if mobile:
            press('#squad-toggle')
            press('[data-order=auto]')
        else:
            page.keyboard.press('Backquote')
            page.keyboard.press('5')
        expect(toggle).to_contain_text('Orders')
        expect(panel).to_be_hidden()
        assert not errors and not sockets, (errors, sockets)
        print('Squadron controls passed', viewport)
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--use-angle=d3d11'])
    for mobile in (False, True):
        check(browser, mobile)
    browser.close()
