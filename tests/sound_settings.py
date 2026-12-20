"""Exercise master audio, volume and independent sound switches on a phone-sized viewport."""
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

    volume = page.locator('#fs-sound input[type=range][name=gameVolume]')
    master = page.locator('#fs-sound input[type=checkbox][name=gameAudio]')

    def check_options(lobby, battle, radio, audio=True, level=100, reload=True):
        if reload:
            page.reload()
        page.tap('#flight-settings-open')
        expect(master).to_be_checked(checked=audio)
        expect(volume).to_have_attribute('min', '0')
        expect(volume).to_have_attribute('max', '100')
        expect(volume).to_have_value(str(level))
        for name, enabled in [('lobbyMusic', lobby), ('battleMusic', battle), ('radioChatter', radio)]:
            expect(page.locator(f'#fs-sound [name={name}]')).to_be_checked(checked=enabled)

    check_options(True, False, True)
    volume.fill('35')
    master.tap()
    page.tap('#fs-close')
    check_options(True, False, True, reload=False)
    for name in ['lobbyMusic', 'battleMusic', 'radioChatter']:
        page.tap(f'#fs-sound [name={name}]')
    volume.fill('40')
    master.tap()
    page.tap('#flight-settings button[type=submit]')
    check_options(False, True, False, audio=False, level=40)
    master.tap()
    page.tap('#fs-sound [name=radioChatter]')
    page.tap('#flight-settings button[type=submit]')
    check_options(False, True, True, level=40)
    volume.fill('0')
    page.tap('#flight-settings button[type=submit]')
    check_options(False, True, True, level=0)
    master.tap()
    page.tap('#flight-settings button[type=submit]')
    check_options(False, True, True, audio=False, level=0)
    page.tap('#fs-reset')
    check_options(True, True, True)
    browser.close()
