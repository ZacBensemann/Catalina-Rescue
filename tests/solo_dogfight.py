"""Exercise solo bot setup, flight and retry without a room via hosted.py --only solo_dogfight."""
import os
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)


def check_flight(page):
    expect(page.locator('#hud-alt')).to_be_visible()
    expect(page.locator('#hud-mission-pill')).to_contain_text('4 REMAINING')
    expect(page.locator('#hud-mission-pill')).to_contain_text('2 ALLIED')
    expect(page.locator('#run-guide')).to_contain_text('0 OF 4')
    expect(page.locator('#arena-scores tbody tr')).to_have_count(0)
    expect(page.locator('#link-room-code')).to_be_hidden()
    # Allow for a few rendered frames of altitude change after launch or retry.
    page.wait_for_function("Math.abs(parseFloat(document.querySelector('#hud-alt').textContent)-800)<20")


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors, sockets = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('websocket', lambda ws: sockets.append(ws.url))
        page.goto(url)
        choose_sortie(page, 'dogfight')
        expect(page.locator('#fight-rules')).to_have_value('coop')
        expect(page.locator('#fight-rules option:checked')).to_have_text('Solo vs bots')
        expect(page.locator('.dispatch h2')).to_contain_text('Solo dogfight')
        choices = {
            'pacific-plane': 'catalina', 'fighter-count': '4', 'escort-count': '2',
            'enemy-skill': 'cadet', 'ally-skill': 'ace',
        }
        for name, value in choices.items():
            field = page.locator('#' + name)
            expect(field).to_be_visible()
            expect(field).to_be_enabled()
            field.select_option(value)
            expect(field).to_have_value(value)
        expect(page.locator('#bot-allies')).to_be_hidden()
        expect(page.locator('#bot-enemies')).to_be_hidden()
        launch = page.locator('#btn-run')
        expect(launch).to_contain_text('Fly solo')
        launch.click()
        check_flight(page)
        assert not sockets, sockets
        print('Solo dogfight launched with four enemies and two allies without opening a room')

        # Full forward stick from 800 m can complete an outside loop. Release
        # once the Catalina is pointing down and let the dive carry it to sea.
        page.mouse.move(640, 360)
        page.keyboard.down('w')
        try:
            page.wait_for_function("parseFloat(document.querySelector('#hud-alt').textContent)<=700")
        finally:
            page.keyboard.up('w')
        page.wait_for_function("parseFloat(document.querySelector('#hud-alt').textContent)<100", timeout=90000)
        expect(page.locator('#btn-end-restart')).to_be_visible(timeout=30000)
        page.click('#btn-end-restart')
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        check_flight(page)
        page.click('#btn-hud-lobby')
        page.click('#pause-setup')
        expect(launch).to_be_visible()
        for name, value in choices.items():
            expect(page.locator('#' + name)).to_have_value(value)
        assert not sockets, sockets
        assert not errors, errors
        print('Retry restored both flights and preserved independent bot difficulty choices')
    finally:
        browser.close()
