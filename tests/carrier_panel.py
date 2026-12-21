"""Exercise map-specific carrier starts on the isolated local GAME_URL in Edge."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)


def check(browser, teams):
    page = browser.new_page(viewport=dict(width=1280, height=720))
    mode = 'teams' if teams else 'free'
    errors, sockets = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda ws: sockets.append(ws.url))
    start = page.locator('#pacific-start')
    guide = page.locator('#run-guide')
    alt = page.locator('#hud-alt')

    def capture(stage):
        page.screenshot(path=shots / f'carrier-{mode}-{stage}.png')

    try:
        page.goto(url)
        choose_sortie(page, 'dogfight' if teams else 'free')
        if teams:
            for field, value in [('fight-rules', 'teams'), ('bot-allies', '2'),
                                 ('bot-enemies', '3'), ('enemy-skill', 'cadet')]:
                page.select_option('#' + field, value)
        page.select_option('#pacific-map', 'lagoon')
        page.select_option('#pacific-plane', 'catalina')
        expect(start).to_be_visible()
        expect(start).to_have_value('air')
        start.select_option('carrier')
        expect(page.locator('#pacific-plane')).to_have_value('corsair')
        page.select_option('#pacific-map', 'fjord')
        expect(start).to_have_value('air')
        page.select_option('#pacific-map', 'lagoon')
        expect(start).to_have_value('carrier')
        capture('dispatch')

        page.click('#btn-run')
        expect(guide).to_contain_text('DECK READY', timeout=45000)
        expect(guide).to_be_visible()
        expect(guide).to_contain_text('90%')
        expect(alt).to_have_text(re.compile(r'^(18|19|20|21)m$'))
        if teams:
            expect(page.locator('#arena-scores tbody tr')).to_have_count(6)
            expect(page.locator('#arena-kit-current')).to_contain_text('Corsair')
        capture('ready')
        page.keyboard.down('ShiftLeft')
        try:
            expect(guide).to_contain_text('LAUNCH', timeout=25000)
            capture('launch')
            page.wait_for_function(
                "() => parseFloat(document.querySelector('#hud-alt').textContent) > 30",
                timeout=30000)
        finally:
            page.keyboard.up('ShiftLeft')
        capture('airborne')
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        assert not errors and not sockets, (errors, sockets)
        print('Carrier launch passed', mode, alt.text_content())
    except Exception:
        capture('failure')
        print(mode, page.locator('#run-guide,#hud-alt,#hud-thr').all_text_contents(), errors)
        raise
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio'])
    for teams in (False, True):
        check(browser, teams)
    browser.close()
