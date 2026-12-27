"""Leave an unfinished solo mission and verify the log and next launch."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the local hosted listener')
expect.set_options(timeout=30000)

with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        errors = []
        page = browser.new_page(viewport=dict(width=1280, height=720))
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url)
        for count, mode in enumerate(('run','circuit','breakwater','dogfight'), start=1):
            choose_sortie(page, mode)
            page.click('#btn-run')
            expect(page.locator('#hud-alt')).to_be_visible()
            page.wait_for_timeout(900)
            page.click('#btn-hud-lobby')
            leave = page.locator('#pause-leave-match')
            expect(leave).to_have_text('Exit mission')
            expect(leave).to_be_visible()
            expect(page.locator('#btn-finish-flight')).to_be_hidden()
            leave.click()
            expect(page.locator('#group-solo')).to_be_visible()
            expect(page.locator('#group-solo')).to_have_attribute('aria-expanded', 'true')
            selected = page.locator('#lobby-root.solo-browse #list-solo [aria-pressed=true]')
            expect(selected).to_be_visible()
            expect(selected).to_have_attribute('data-mode-choice', 'bots' if mode == 'dogfight' else mode)
            page.keyboard.press('Escape')
            page.wait_for_timeout(200)
            expect(page.locator('#hud-root')).to_be_hidden()
            rows = page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') || '[]')")
            assert len(rows) == count and rows[0]['result']=='Departed', rows
            assert rows[0]['seconds'] > 0 and not errors, (rows, errors)
            print(mode, 'exited and logged once', flush=True)
    finally:
        browser.close()
