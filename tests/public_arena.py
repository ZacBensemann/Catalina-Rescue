"""Run with python tests/hosted.py --only public_arena on the isolated relay."""
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from hosted_loadout import pilot, url
from public_flights import browse, expect_empty


def visitor(browser, errors, name):
    # No invitation query, saved room or shared storage from an earlier pilot.
    page = browser.new_page(viewport=dict(width=1440, height=900))
    page.on('pageerror', lambda error: errors.append(f'{name}: {error}'))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    page.goto(url)
    page.click('#group-multi')
    page.fill('#link-name', name)
    return page


def check(browser):
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    errors = []
    host = pilot(browser, 'Kea', errors, hosting=True)
    host.click('#link-host')
    room = host.locator('#link-room-code')
    expect(room).to_have_text(re.compile(r'^\d{5}$'))
    code = room.inner_text()
    publish = host.locator('#link-publish')
    expect(publish).to_have_attribute('aria-pressed', 'false')
    publish.click()
    expect(publish).to_have_attribute('aria-pressed', 'true')
    host.click('#link-back')
    expect(host.locator('#fight-rules')).to_have_value('arena')
    host.select_option('#bot-enemies', '1')
    host.select_option('#enemy-skill', 'cadet')
    host.click('#btn-run')
    humans = '#arena-scores tbody tr:not([data-bot])'
    expect(host.locator('#hud-mission-pill')).to_contain_text('FREE-FOR-ALL')
    expect(host.locator(humans)).to_have_count(1)
    expect(host.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(1)

    guest = visitor(browser, errors, 'Tui')
    results = browse(guest)
    join = results.locator('[data-join-public]')
    expect(join).to_have_count(1)
    expect(results.locator('li strong')).to_have_text('Free-for-all')
    expect(results.locator('li span')).to_contain_text('1 / 16 pilots')
    expect(results).not_to_contain_text(code)
    expect(results).not_to_contain_text('Kea')
    expect(join).to_be_enabled()
    join.scroll_into_view_if_needed()
    guest.screenshot(path=shots / 'public-arena-listing.png')
    join.click()
    expect(guest.locator('#link-room-code')).to_have_text(code)
    wing = guest.locator('[data-station=wingman]')
    if wing.get_attribute('aria-pressed') != 'true':
        wing.click()
    for page in (host, guest):
        expect(page.locator('#hud-mission-pill')).to_contain_text('FREE-FOR-ALL')
        expect(page.locator(humans)).to_have_count(2)
        expect(page.locator(humans).filter(has_text='Kea')).to_have_count(1)
        expect(page.locator(humans).filter(has_text='Tui')).to_have_count(1)
        expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(1)
    expect(guest.locator('.flight-map canvas')).to_be_visible()
    guest.screenshot(path=shots / 'public-arena-joined.png')
    print('Fresh pilot discovered and joined a running free-for-all with a Cadet', flush=True)

    # Disconnect during flight. The match must continue with the remaining
    # pilot in command, but the original host's publication must not transfer.
    host.close()
    expect(guest.locator(humans)).to_have_count(1)
    expect(guest.locator(humans)).to_contain_text('Tui')
    guest.click('#btn-hud-lobby')
    expect(guest.locator('#pause-end-match')).to_be_visible()
    observer = visitor(browser, errors, 'Kaka')
    browse(observer)
    expect_empty(observer)
    guest.bring_to_front()
    guest.click('#pause-end-match')
    expect(guest.locator('#link-room-code')).to_have_text(code)
    expect(guest.locator('#link-publish')).to_be_visible()
    expect(guest.locator('#link-publish')).to_have_attribute('aria-pressed', 'false')
    guest.screenshot(path=shots / 'public-arena-private-room.png')
    assert not errors, errors
    print('Successor kept the room and match. A third pilot could not discover it.')


if __name__ == '__main__':
    expect.set_options(timeout=45000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
