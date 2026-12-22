"""Launch Volcanic Evacuation, exit, and fly a standard rescue on the same page."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use tests/hosted.py --only volcano on the loopback relay')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser, device, width, height, region):
    touch = device == 'phone'
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=touch, has_touch=touch)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text or 'VALIDATE_STATUS false' in msg.text else None)
    press = page.tap if touch else page.click
    hud = page.locator('#evac-hud')
    difficulty = page.locator('#volcano-difficulty')

    def exit_mission():
        press('#btn-hud-lobby')
        expect(page.locator('#pause-screen')).to_be_visible()
        expect(page.locator('#pause-leave-match')).to_have_text('Exit mission')
        press('#pause-leave-match')
        expect(page.locator('#group-solo')).to_be_visible()
        expect(page.locator('#hud-root')).to_be_hidden()

    try:
        page.goto(url)
        choose_sortie(page, 'volcano', touch)
        expect(difficulty).to_be_visible()
        incident = 'Heavy lift' if touch else 'Aftershocks'
        page.select_option('#volcano-incident',incident)
        difficulty.select_option(index=1)
        selected = difficulty.input_value()
        page.select_option('#pacific-map', region)
        expect(page.locator('#lobby-root')).to_have_attribute('data-map', region)
        expect(page.locator('[data-mode-choice=volcano]')).to_have_attribute('aria-pressed', 'true')
        expect(difficulty).to_have_value(selected)
        expect(page.locator('#dispatch-scene')).to_have_attribute('data-preview-sortie','volcano')
        page.screenshot(path=shots / f'volcano-{device}-menu.jpg', scale='css')
        press('#btn-run')
        expect(hud).to_be_visible()
        expect(hud).to_contain_text(re.compile('evacuation', re.I))
        expect(hud).to_contain_text(incident)
        expect(page.locator('#evac-orders')).to_have_text(re.compile(r'\S'))
        expect(page.locator('#evac-time')).to_have_text(re.compile(r'\d+:[0-5]\d'))
        expect(page.locator('.flight-map-bar span').first).to_have_text(region.upper())
        expect(hud).to_be_in_viewport(ratio=.95)
        page.screenshot(path=shots / f'volcano-{device}-flight.jpg', scale='css')
        exit_mission()

        choose_sortie(page, 'run', touch)
        expect(difficulty).to_be_hidden()
        press('#btn-run')
        expect(page.locator('#hud-alt')).to_be_visible()
        expect(page.locator('#hud-mission-pill')).to_contain_text('ORANGE SMOKE')
        expect(hud).to_be_hidden()
        exit_mission()
        assert not errors, errors
        print(device, region, 'volcano setup, HUD, pause, exit and ordinary rescue passed', flush=True)
    except Exception:
        page.screenshot(path=shots / f'volcano-{device}-failure.jpg', scale='css')
        raise
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
        try:
            check(browser, 'desktop', 1440, 900, 'rift')
            check(browser, 'phone', 915, 412, 'coral')
        finally:
            browser.close()
