"""Exercise the local report download and host removal using two real lobby clients."""
import json
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:\d+', url):
    raise ValueError('Use the isolated listener from tests/hosted.py')
notes = 'Open mic during the briefing.\nAudio cleared after takeoff.'


def check(browser):
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    host = browser.new_page(viewport=dict(width=1440, height=900))
    guest = browser.new_page(viewport=dict(width=915, height=412), is_mobile=True,
                             has_touch=True, accept_downloads=True)
    errors, joins, removals = [], [], []
    for page in (host, guest):
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
        page.on('pageerror', lambda error: errors.append(str(error)))

    def frame(raw):
        if not isinstance(raw, str):
            return
        if notes.splitlines()[0] in raw:
            errors.append('Report notes sent over the relay')
        msg = json.loads(raw)
        if msg.get('t') == 'join':
            joins.append('join')
        elif msg.get('t') == 'remove':
            removals.append(msg.get('lock'))

    for page in (host, guest):
        page.on('websocket', lambda socket: socket.on('framesent', frame))

    def shot(page, name):
        page.screenshot(path=shots / f'removal-lobby-{name}.jpg', quality=94, scale='css')

    def other_pilot(page, name):
        row = page.locator('#link-names > div:not(.is-me)').filter(has_text=name)
        expect(row).to_have_count(1)
        button = row.locator('[data-player-actions]')
        expect(button).to_be_enabled()
        return button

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

        guest.goto(url)
        guest.tap('#crew-link-open')
        guest.fill('#link-name', 'Kestrel')
        guest.fill('#link-code', code)
        guest.tap('#link-join')
        guest.tap('[data-station=wingman]')
        for page in (host, guest):
            expect(page.locator('#link-count')).to_have_text('2 / 2 READY')
            expect(page.locator('#link-names .is-me [data-player-actions]')).to_have_count(0)
        host_id = host.locator('#link-names .is-me [data-kit]').get_attribute('data-kit')
        assert host_id

        guest.bring_to_front()
        other_pilot(guest, 'Albatross').tap()
        mobile = guest.locator('#player-actions')
        expect(mobile).to_be_visible()
        expect(mobile).to_contain_text('Albatross')
        expect(guest.locator('#player-remove')).to_be_hidden()
        reason = guest.locator('#player-report-reason')
        reason.select_option('other')
        guest.fill('#player-report-notes', notes)
        save = guest.locator('#player-report-save')
        save.scroll_into_view_if_needed()
        expect(save).to_be_in_viewport(ratio=.95)
        shot(guest, 'mobile-report')
        with guest.expect_download() as download:
            save.tap()
        expect(guest.locator('#player-action-status')).to_contain_text('Nothing was uploaded.')
        file = download.value
        assert re.fullmatch(r'mayday-incident-.*Z\.txt', file.suggested_filename)
        text = file.path().read_text(encoding='utf-8')
        fields = dict(re.findall(r'^(UTC|Player ID|Player name|Seat|Reason) +(.+)$', text, re.M))
        assert re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d\.\d{3}Z', fields['UTC'])
        assert fields['Player ID'] == host_id and fields['Player name'] == 'Albatross'
        assert fields['Seat'] == 'pilot' and fields['Reason'].lower().startswith('other')
        assert text.endswith('Notes\n  ' + notes.replace('\n', '\n  ') + '\n')
        assert not re.search(r'room code|scoreTicket|\?crew=|https?://', text, re.I)
        guest.tap('#player-close')
        expect(mobile).to_be_hidden()

        host.bring_to_front()
        other_pilot(host, 'Kestrel').click()
        dialog = host.locator('#player-actions')
        expect(dialog).to_be_visible()
        expect(dialog).to_contain_text('Kestrel')
        remove = host.locator('#player-remove')
        confirm = host.locator('#player-confirm-remove')
        lock = host.locator('#player-remove-lock')
        remove.click()
        expect(confirm).to_be_visible()
        lock.check()
        host.click('#player-remove-cancel')
        expect(confirm).to_be_hidden()
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        expect(host.locator('#link-lock')).to_have_text('Lock room')
        assert not removals
        remove.click()
        expect(lock).not_to_be_checked()
        lock.check()
        expect(confirm).to_be_enabled()
        host.mouse.move(12, 880)
        shot(host, 'host-confirm')
        confirm.click()
        expect(dialog).to_be_hidden()
        expect(host.locator('#link-count')).to_have_text('1 / 1 READY')
        expect(host.locator('#link-lock')).to_have_text('Unlock room')
        expect(room).to_have_text(code)
        expect(host.locator('#link-names')).not_to_contain_text('Kestrel')
        assert removals == [True], removals

        guest.bring_to_front()
        status = guest.locator('#link-status')
        expect(status).to_contain_text('The host removed you from the room.')
        expect(guest.locator('#link-code')).to_have_value('')
        expect(guest.locator('#link-retry')).to_be_hidden()
        expect(guest.locator('#link-leave')).to_be_hidden()
        status.scroll_into_view_if_needed()
        shot(guest, 'mobile-removed')
        # A refresh must not attempt to rejoin with the removed pilot's code.
        guest.reload()
        expect(guest.locator('#group-solo')).to_be_visible()
        guest.tap('#crew-link-open')
        expect(guest.locator('#link-code')).to_have_value('')
        expect(guest.locator('#link-retry')).to_be_hidden()
        expect(host.locator('#link-count')).to_have_text('1 / 1 READY')
        assert joins == ['join'], joins
        assert not errors, errors
        print('Local phone report, cancel, remove and lock, and no automatic rejoin passed.')
    except Exception:
        for page, device in ((host, 'host'), (guest, 'mobile')):
            print(device, page.locator('#link-status').all_text_contents(), errors, flush=True)
            shot(page, device + '-failure')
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
