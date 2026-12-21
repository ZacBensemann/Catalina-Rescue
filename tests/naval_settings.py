"""Moving ship guide preferences on an isolated local build."""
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
    page.evaluate("""localStorage.setItem('mayday.flightSettings.v1',
        '{"fighterPullLimiter":false,"gameVolume":35}')""")
    guide = page.get_by_role('checkbox', name='Moving ship bomb guide')

    def reopen(enabled):
        page.reload()
        page.tap('#flight-settings-open')
        expect(guide).to_be_checked(checked=enabled)
        expect(page.locator('#fs-bomb-hint')).to_contain_text('sea level')

    reopen(True)
    guide.tap()
    page.tap('#flight-settings button[type=submit]')
    reopen(False)
    expect(page.locator('[name=fighterPullLimiter]')).not_to_be_checked()
    expect(page.locator('[name=gameVolume]')).to_have_value('35')
    guide.tap()
    page.tap('#fs-close')
    page.tap('#flight-settings-open')
    expect(guide).not_to_be_checked()
    page.tap('#fs-reset')
    reopen(True)
    browser.close()
