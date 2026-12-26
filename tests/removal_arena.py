"""Remove and rejoin during a live match on the isolated hosted.py relay."""
import json
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from hosted_loadout import pilot, url


def check(browser):
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    errors, closed, matches = [], [], set()

    # Observe the guest's real inbound frames without altering the relay or
    # flight controls. A room closure or a new round must not pass as a kick.
    def observe(raw):
        if not isinstance(raw, str):
            return
        packet = json.loads(raw)
        if packet.get('t') == 'closed':
            closed.append(packet['reason'])
        if packet.get('kind') == 'arenaState':
            matches.add(packet['data']['id'])

    host = pilot(browser, 'Kea', errors, hosting=True)
    host.click('#link-host')
    room = host.locator('#link-room-code')
    expect(room).to_have_text(re.compile(r'^\d{5}$'))
    code = room.inner_text()
    guest = browser.new_page(viewport=dict(width=1440, height=900))
    guest.on('pageerror', lambda error: errors.append(f'Tui: {error}'))
    guest.on('websocket', lambda socket: socket.on('framereceived', observe))
    guest.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    guest.goto(url)

    def join():
        guest.bring_to_front()
        if not guest.locator('#link-code').is_visible():
            guest.click('#crew-link-open')
        guest.fill('#link-name', 'Tui')
        guest.fill('#link-code', code)
        guest.click('#link-join')
        expect(guest.locator('#link-room-code')).to_have_text(code)
        wing = guest.locator('[data-station=wingman]')
        if wing.get_attribute('aria-pressed') != 'true':
            wing.click()

    humans = '#arena-scores tbody tr:not([data-bot])'

    def both_flying():
        for page in (host, guest):
            expect(page.locator('#hud-mission-pill')).to_contain_text('FREE-FOR-ALL')
            expect(page.locator(humans)).to_have_count(2)
            for name in ('Kea', 'Tui'):
                expect(page.locator(humans).filter(has_text=name)).to_have_count(1)
            expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(1)
        assert len(matches) == 1, matches

    join()
    host.bring_to_front()
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#link-back')
    expect(host.locator('#fight-rules')).to_have_value('arena')
    host.select_option('#bot-enemies', '1')
    host.select_option('#enemy-skill', 'cadet')
    host.click('#btn-run')
    both_flying()
    host.click('#btn-hud-lobby')
    host.click('#crew-link-open')
    expect(host.locator('#crew-link[open]')).to_be_visible()
    row = host.locator('#link-names > div').filter(has_text='Tui')
    row.locator('[data-player-actions]').click()
    dialog = host.locator('#player-actions')
    expect(dialog).to_be_visible()
    expect(dialog).to_contain_text('Tui')
    dialog.locator('#player-remove').click()
    lock = dialog.locator('#player-remove-lock')
    lock.uncheck()
    expect(lock).not_to_be_checked()
    expect(row).to_be_visible()
    expect(guest.locator('#hud-mission-pill')).to_be_visible()
    host.screenshot(path=shots / 'removal-arena-confirm.png')
    dialog.locator('#player-confirm-remove').click()
    expect(dialog).to_be_hidden()
    expect(row).to_have_count(0)
    expect(room).to_have_text(code)
    expect(host.locator('#link-lock')).to_have_text('Lock room')
    host.click('#link-close')
    host.click('#pause-screen .resume-note')
    expect(host.locator('#hud-mission-pill')).to_contain_text('FREE-FOR-ALL')
    expect(host.locator(humans)).to_have_count(1)
    expect(host.locator(humans)).to_contain_text('Kea')
    expect(guest.locator('#hud-mission-pill')).to_be_hidden()
    expect(guest.locator('#link-status')).to_be_visible()
    expect(guest.locator('#link-status')).to_contain_text('host removed you')
    expect(guest.locator('#link-code')).to_have_value('')
    expect(guest.locator('#link-retry')).to_be_hidden()
    assert closed == ['removed'], closed
    guest.screenshot(path=shots / 'removal-arena-guest.png')
    print('Guest left the match, host stayed in the unlocked room', flush=True)

    # Reuse the same browser session and manually join the original code.
    join()
    both_flying()
    expect(guest.locator('.flight-map canvas')).to_be_visible()
    guest.screenshot(path=shots / 'removal-arena-return.png')
    assert closed == ['removed'], closed
    assert not errors, errors
    print('The removed pilot rejoined the same running arena as a wingman.')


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
