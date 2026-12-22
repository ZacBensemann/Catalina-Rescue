"""Optional hosted Quick Play touch exit check on a loopback build."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use an isolated loopback server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def run(browser, orientation, width, height):
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        page.tap('#link-back')
        menu = page.locator('#group-multi')
        if menu.get_attribute('aria-expanded') != 'true':
            menu.tap()
        page.tap('#list-multi [data-mode-choice=quick]')
        expect(page.locator('#fight-rules')).to_have_value('quick')
        page.select_option('#bot-enemies', '1')
        page.tap('#btn-run')
        expect(page.locator('#arena-clock')).to_be_visible(timeout=45000)
        expect(page.locator('#arena-scores tbody tr[data-bot]')).to_have_count(1)
        page.tap('#btn-hud-lobby')
        leave = page.locator('#pause-leave-match')
        expect(leave).to_be_visible()
        leave.scroll_into_view_if_needed()
        expect(leave).to_be_in_viewport(ratio=.99)
        leave.tap(trial=True)
        page.screenshot(path=shots / f'exit-touch-{orientation}.jpg', scale='css')
        leave.tap()
        expect(page.locator('#group-solo')).to_be_visible()
        page.keyboard.press('Escape')
        page.wait_for_function("""() => new Promise(done =>
            requestAnimationFrame(() => requestAnimationFrame(() => done(true))))""")
        expect(page.locator('#group-solo')).to_be_visible()
        for selector in ('#pause-screen', '#hud-mission-pill', '#flight-squad.online', '#arena-panel'):
            expect(page.locator(selector)).to_be_hidden()
        assert not errors, errors
        print(orientation, 'Quick Play touch exit stayed in the main menu after Escape', flush=True)
    except Exception:
        page.screenshot(path=shots / f'exit-touch-{orientation}-failure.jpg', scale='css')
        raise
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        run(browser, 'landscape', 915, 360)
        run(browser, 'portrait', 360, 915)
    finally:
        browser.close()
