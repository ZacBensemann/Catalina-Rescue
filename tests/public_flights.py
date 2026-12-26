"""Host and discover a lobby using the hosted desktop and phone menus."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:\d+', url):
    raise ValueError('Use the isolated listener from tests/hosted.py')


def _results(page):
    results = page.locator('#public-results')
    expect(results).to_have_attribute('aria-busy', 'false')
    expect(page.locator('#public-status')).to_contain_text(re.compile(r'^(No|\d+) public flight', re.I))
    return results


def refresh(page, touch=False):
    press = page.tap if touch else page.click
    press('#public-refresh')
    return _results(page)


def browse(page, touch=False):
    press = page.tap if touch else page.click
    if not page.locator('#crew-link[open]').is_visible():
        press('#crew-link-open')
    button = page.locator('#public-browse')
    expect(button).to_be_visible()
    if button.get_attribute('aria-expanded') == 'true':
        return refresh(page, touch)
    press('#public-browse')
    return _results(page)


def expect_empty(page):
    expect(page.locator('#public-status')).to_contain_text(re.compile('No public flights', re.I))
    expect(page.locator('#public-results [data-join-public]')).to_have_count(0)


def check(browser):
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    host = browser.new_page(viewport=dict(width=1440, height=900))
    guest = browser.new_page(viewport=dict(width=915, height=412), is_mobile=True, has_touch=True)
    errors = []
    for page in (host, guest):
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")

    def shot(page, name):
        page.screenshot(path=shots / f'public-flights-{name}.jpg', quality=94, scale='css')

    try:
        host.goto(url)
        host.click('#group-multi')
        host.click('#list-multi [data-mode-choice=arena]')
        host.click('#btn-run')
        host.fill('#link-name', 'Albatross')
        host.click('#link-host')
        room = host.locator('#link-room-code')
        expect(room).to_have_text(re.compile(r'^\d{5}$'))
        code = room.inner_text()
        publish = host.locator('#link-publish')
        expect(publish).to_be_visible()
        expect(publish).to_have_attribute('aria-pressed', 'false')

        guest.goto(url)
        browse(guest, touch=True)
        expect_empty(guest)
        host.bring_to_front()
        publish.click()
        expect(publish).to_have_attribute('aria-pressed', 'true')
        expect(room).to_have_text(code)
        publish.scroll_into_view_if_needed()
        shot(host, 'host')

        guest.bring_to_front()
        join = refresh(guest, touch=True).locator('[data-join-public]')
        expect(join).to_have_count(1)
        expect(join).to_be_enabled()
        directory = guest.locator('#public-results')
        expect(directory).to_contain_text('In lobby · Free-for-all')
        expect(directory).to_contain_text('Island Fury')
        expect(directory).to_contain_text('1 / 16 pilots')
        expect(directory).not_to_contain_text(code)
        expect(directory).not_to_contain_text('Albatross')
        join.scroll_into_view_if_needed()
        expect(join).to_be_in_viewport(ratio=.95)
        shot(guest, 'mobile')
        # The phone has never received a private invitation or typed a code.
        join.tap()
        expect(guest.locator('#link-room-code')).to_have_text(code)
        wing = guest.locator('[data-station=wingman]')
        if wing.get_attribute('aria-pressed') != 'true':
            wing.tap()
        for page in (host, guest):
            expect(page.locator('#link-count')).to_have_text('2 / 2 READY')
            expect(page.locator('#link-names > div')).to_have_count(2)
        expect(guest.locator('#link-publish')).to_be_hidden()
        expect(guest.locator('#link-lock')).to_be_hidden()
        expect(guest.locator('#link-plan')).to_contain_text('Free-for-all')
        shot(guest, 'joined')

        lock = host.locator('#link-lock')
        lock.click()
        expect(lock).to_have_text('Unlock room')
        expect(publish).to_be_hidden()
        expect(room).to_have_text(code)
        expect(guest.locator('#link-room-code')).to_have_text(code)
        expect(guest.locator('#link-count')).to_have_text('2 / 2 READY')
        guest.tap('#link-leave')
        expect(host.locator('#link-count')).to_have_text('1 / 1 READY')
        browse(guest, touch=True)
        expect_empty(guest)

        # Unlocking a room must preserve the original direct-join code.
        lock.click()
        expect(lock).to_have_text('Lock room')
        expect(room).to_have_text(code)
        if publish.get_attribute('aria-pressed') == 'true':
            publish.click()
        expect(publish).to_have_attribute('aria-pressed', 'false')
        refresh(guest, touch=True)
        expect_empty(guest)
        guest.tap('#public-browse')
        guest.fill('#link-code', code)
        guest.tap('#link-join')
        expect(guest.locator('#link-room-code')).to_have_text(code)
        expect(host.locator('#link-names > div')).to_have_count(2)
        assert not errors, errors
        print('Private lobby, mobile discovery, shared roster, host lock and original direct code passed.')
    except Exception:
        for page, name in ((host, 'host'), (guest, 'mobile')):
            print(name, page.locator('#public-status, #link-status').all_text_contents(), errors, flush=True)
            shot(page, name + '-failure')
        raise
    finally:
        guest.close()
        host.close()


if __name__ == '__main__':
    expect.set_options(timeout=30000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
        try:
            check(browser)
        finally:
            browser.close()
