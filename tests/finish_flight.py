"""Run via tests/hosted.py --only finish_flight on an isolated local server."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
expect.set_options(timeout=30000)


def flights(page):
    return page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') || '[]')")


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url)
        finish = page.locator('#btn-finish-flight')
        resume = page.locator('.resume-note')
        expect(finish).to_be_hidden()
        choose_sortie(page, 'free')
        page.select_option('#pacific-plane', 'catalina')
        page.select_option('#naval-count', '0')
        page.click('#btn-run')
        for first_pause in (True, False):
            expect(page.locator('#hud-alt')).to_be_visible()
            expect(finish).to_be_hidden()
            page.mouse.move(640, 360)
            # Accumulate flight time with the simulation running on either side of Resume.
            page.wait_for_timeout(1100)
            page.click('#btn-hud-lobby')
            expect(finish).to_be_visible()
            expect(resume).to_be_visible()
            assert flights(page) == [], 'Pausing or resuming recorded a flight'
            if first_pause:
                resume.click()

        finish.click()
        expect(finish).to_be_hidden()
        expect(resume).to_be_hidden()
        page.click('#btn-pilot-log')
        row = page.locator('#pilot-log-history > li')
        expect(row).to_have_count(1)
        expect(row.locator('strong')).to_contain_text('Free Flight')
        expect(row.locator('b')).to_contain_text('Completed')
        saved = flights(page)
        assert len(saved) == 1, saved
        record = saved[0]
        assert record['result'] == 'Completed' and record['seconds'] > 0 and record['deaths'] == 0, record
        expect(row.locator('time')).to_contain_text(f"{int(record['seconds'])}s")
        page.reload()
        page.click('#btn-pilot-log')
        expect(row).to_have_count(1)
        assert flights(page) == saved, 'Finished flight changed on reload'
        assert not errors, errors
        print('Solo pause and resume retained a single Completed flight with elapsed time after reload')
    finally:
        browser.close()
