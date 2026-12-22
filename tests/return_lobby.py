"""Two pilots end and relaunch in the same room on the isolated hosted relay."""
import re

from playwright.sync_api import expect, sync_playwright

from hosted_loadout import pilot


def check(browser):
    errors = []
    host = pilot(browser, 'Kea', errors, hosting=True)
    host.click('#link-host')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    original = code.inner_text()
    guest = pilot(browser, 'Tui', errors)
    guest.fill('#link-code', original)
    guest.click('#link-join')
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    pilots = [(host, 'Kea', 'corsair', 'autocannon', 'Corsair · 20 mm'),
              (guest, 'Tui', 'spitfire', 'heavy', 'Spitfire · Heavy')]
    for page, _, model, weapon, _ in pilots:
        page.select_option('#link-arena-model', model)
        page.select_option('#link-arena-weapon', weapon)

    def roster(page):
        expect(page.locator('#room-roster')).to_be_visible()
        rows = page.locator('#room-roster li')
        expect(rows).to_have_count(2)
        for _, name, model, _, _ in pilots:
            row = rows.filter(has_text=name)
            expect(row.locator('small')).to_contain_text(re.compile(model, re.I))
            expect(row.locator('em')).to_have_text('Ready')

    for page in (host, guest):
        roster(page)
        page.click('#link-back')
        expect(page.locator('#solo-setup')).to_be_visible()
        roster(page)
    host.screenshot(path='screenshots/lobby-roster.jpg')
    guest.click('#btn-run')
    guest.click('#link-ready')
    tui = host.locator('#room-roster li').filter(has_text='Tui')
    expect(tui.locator('em')).to_have_text('Waiting')
    guest.click('#link-ready')
    expect(tui.locator('em')).to_have_text('Ready')
    print('Both pilots saw aircraft and live readiness in crew and flight setup')

    for match in (1, 2):
        if match == 2:
            host.click('#link-back')
        host.click('#btn-run')
        for page, _, _, _, label in pilots:
            expect(page.locator('#hud-mission-pill')).to_be_visible(timeout=45000)
            expect(page.locator('#arena-kit-current')).to_have_text(label)
            expect(page.locator('#arena-scores tbody tr:not([data-bot])')).to_have_count(2)
            expect(page.locator('#room-roster')).to_be_hidden()
        # Also exercise a guest paused when the end instruction arrives.
        if match == 2:
            guest.click('#btn-hud-lobby')
            expect(guest.locator('#pause-leave-match')).to_be_visible()
            expect(guest.locator('#pause-end-match')).to_be_hidden()
        host.click('#btn-hud-lobby')
        host.screenshot(path='screenshots/end-for-all.jpg')
        host.click('#pause-end-match')
        for page in (host, guest):
            expect(page.locator('#crew-link.room-docked[open]')).to_be_visible()
            expect(page.locator('#link-room-code')).to_have_text(original)
            expect(page.locator('#hud-mission-pill')).to_be_hidden()
            expect(page.locator('#pause-screen')).to_be_hidden()
            roster(page)
        print(f'Match {match} returned both pilots to the same room')

    for mode in ('formation', 'coop'):
        host.click(f'#list-multi [data-mode-choice="{mode}"]')
        host.click('#btn-run')
        for page in (host, guest):
            expect(page.locator('#hud-mission-pill')).to_be_visible()
        host.click('#btn-hud-lobby')
        host.click('#pause-end-match')
        for page in (host, guest):
            expect(page.locator('#crew-link.room-docked[open]')).to_be_visible()
            expect(page.locator('#link-room-code')).to_have_text(original)
        print(mode, 'returned to the original lobby')

    guest.click('#link-leave')
    expect(guest.locator('#room-roster')).to_be_hidden()
    expect(guest.locator('#group-solo')).to_be_enabled()
    guest.click('#group-solo')
    expect(guest.locator('#list-solo')).to_be_visible()
    expect(host.locator('#link-count')).to_have_text('1 / 1 READY')
    expect(host.locator('#room-roster li')).to_have_count(1)
    expect(code).to_have_text(original)
    assert not errors, errors
    print('Guest returned to Solo Play while the host kept the room')


if __name__ == '__main__':
    expect.set_options(timeout=15000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
