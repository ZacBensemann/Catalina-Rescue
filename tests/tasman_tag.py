"""Launch Air Tag over Motueka with two pilots on the isolated hosted relay."""
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from hosted_loadout import pilot


def check(browser):
    errors = []
    host = pilot(browser, 'Kea', errors, hosting=True)
    host.click('#link-host')
    room = host.locator('#link-room-code')
    expect(room).to_have_text(re.compile(r'^\d{5}$'))
    code = room.inner_text()
    guest = pilot(browser, 'Tui', errors)
    guest.fill('#link-code', code)
    guest.click('#link-join')
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')

    host.bring_to_front()
    host.click('#list-multi [data-mode-choice=coop-tag]')
    host.select_option('#pacific-map', 'tasman')
    guest.click('#link-back')
    expect(guest.locator('#pacific-map')).to_have_value('tasman')
    expect(guest.locator('#pacific-map')).to_be_disabled()
    host.click('#btn-run')

    for page, role in [(host, 'host'), (guest, 'guest')]:
        page.bring_to_front()
        tag = page.locator('#air-tag[data-map="tasman"]')
        expect(tag).to_be_visible(timeout=45000)
        # The live rank appears only when this client has both pilots.
        expect(tag.locator('div')).to_contain_text(re.compile(r'#[12]/2\b'), timeout=45000)
        expect(tag).not_to_contain_text('Waiting for another pilot')
        expect(page.locator('.flight-map-bar span:first-child')).to_have_text('TASMAN')
        print(role, tag.inner_text().replace('\n', ' / '), flush=True)
        page.screenshot(path=f'screenshots/tasman-tag-{role}.jpg', quality=90, scale='css')

    host.bring_to_front()
    host.click('#btn-hud-lobby')
    host.click('#pause-end-match')
    for page in (host, guest):
        expect(page.locator('#air-tag')).to_be_hidden()
        expect(page.locator('#crew-link.room-docked[open]')).to_be_visible()
        expect(page.locator('#link-room-code')).to_have_text(code)
    assert not errors, errors


if __name__ == '__main__':
    Path('screenshots').mkdir(exist_ok=True)
    expect.set_options(timeout=20000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        except Exception:
            for i, context in enumerate(browser.contexts):
                for page in context.pages:
                    page.screenshot(path=f'screenshots/tasman-tag-failure-{i}.jpg')
            raise
        finally:
            browser.close()
