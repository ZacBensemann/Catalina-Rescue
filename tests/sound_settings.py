"""Exercise independent lobby, battle and radio controls on a phone-sized viewport."""
import os
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')

with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio'])
    page = browser.new_page(viewport=dict(width=844, height=390), has_touch=True, is_mobile=True)
    page.goto(url)
    page.evaluate("""localStorage.setItem('mayday.flightSettings.v1', '{"battleMusic":false}')""")

    def check_options(lobby, battle, radio):
        page.reload()
        page.tap('#flight-settings-open')
        for name, enabled in [('lobbyMusic', lobby), ('battleMusic', battle), ('radioChatter', radio)]:
            expect(page.locator(f'#fs-sound [name={name}]')).to_be_checked(checked=enabled)

    check_options(True, False, True)
    for name in ['lobbyMusic', 'battleMusic', 'radioChatter']:
        page.tap(f'#fs-sound [name={name}]')
    page.tap('#flight-settings button[type=submit]')
    check_options(False, True, False)
    page.tap('#fs-sound [name=radioChatter]')
    page.tap('#flight-settings button[type=submit]')
    check_options(False, True, True)
    page.tap('#fs-reset')
    check_options(True, True, True)
    browser.close()
