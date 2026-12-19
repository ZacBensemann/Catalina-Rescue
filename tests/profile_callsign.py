"""Keep local profile names private when hosting or joining on the loopback relay."""
import json
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
expect.set_options(timeout=30000)


def select_pilot(page, name):
    page.click('#btn-pilot-log')
    page.select_option('#profile-select', label=name)
    expect(page.locator('#profile-select option:checked')).to_have_text(name)
    page.click('#pilot-log-close')


def open_room_panel(page, expected):
    page.click('#crew-link-open')
    expect(page.locator('#link-name')).to_have_value(expected)


def record(page, frames):
    def observe(socket):
        assert socket.url.startswith(url.replace('http:', 'ws:') + '/'), socket.url
        socket.on('framesent', lambda frame: frames.append(frame) if isinstance(frame, str) else None)
    page.on('websocket', observe)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    errors, frames = [], []
    try:
        host = browser.new_page()
        guest = browser.new_page()
        for page in (host, guest):
            page.on('pageerror', lambda error: errors.append(str(error)))
            record(page, frames)
            page.goto(url)

        host.click('#btn-pilot-log')
        host.click('#profile-rename')
        host.fill('#profile-name', 'Private Falcon')
        host.click('#profile-save')
        expect(host.locator('#profile-select option:checked')).to_have_text('Private Falcon')
        host.click('#pilot-log-close')
        open_room_panel(host, '')
        host.fill('#link-name', 'Kea')
        host.click('#link-host')
        room = host.locator('#link-room-code')
        expect(room).to_have_text(re.compile(r'^\d{5}$'))
        expect(host.locator('#link-callsign')).to_have_value('Kea')

        open_room_panel(guest, '')
        guest.fill('#link-name', 'Harrier')
        guest.fill('#link-code', '12345')
        guest.click('#link-close')
        guest.click('#btn-pilot-log')
        guest.click('#profile-new')
        guest.fill('#profile-name', 'Private Sparrow')
        guest.click('#profile-save')
        expect(guest.locator('#profile-select option:checked')).to_have_text('Private Sparrow')
        guest.click('#pilot-log-close')
        open_room_panel(guest, '')
        expect(guest.locator('#link-code')).to_have_value('')
        guest.fill('#link-name', 'Pipit')
        guest.click('#link-close')
        select_pilot(guest, 'Pilot 1')
        open_room_panel(guest, 'Harrier')
        guest.click('#link-close')
        select_pilot(guest, 'Private Sparrow')
        open_room_panel(guest, 'Pipit')
        print('Offline drafts remain separate and switching pilots clears the previous room code')

        guest.fill('#link-code', room.inner_text())
        guest.click('#link-join')
        expect(host.locator('#link-names')).to_contain_text('Pipit')
        expect(guest.locator('#link-names')).to_contain_text('Kea')
        # Choose flight closes the crew dialog without leaving the hosted room.
        expect(host.locator('#link-back')).to_be_visible()
        host.click('#link-back')
        expect(host.locator('#btn-pilot-log')).to_be_visible()
        host.click('#btn-pilot-log')
        expect(host.locator('#profile-select option:checked')).to_have_text('Private Falcon')
        for selector in ('#profile-select', '#profile-new', '#profile-rename'):
            control = host.locator(selector)
            expect(control).to_be_visible()
            expect(control).to_be_disabled()
        expect(host.locator('#profile-message')).to_be_visible()
        host.click('#pilot-log-close')
        expect(host.locator('#crew-link-open')).to_be_visible()
        host.click('#crew-link-open')
        expect(host.locator('#link-callsign')).to_have_value('Kea')
        expect(host.locator('#link-names')).to_contain_text('Pipit')
        print('Profile controls are locked in the multiplayer lobby before launch')
        guest.fill('#link-callsign', 'Tui')
        guest.click('#link-rename button')
        expect(host.locator('#link-names')).to_contain_text('Tui')
        guest.click('#link-leave')
        expect(guest.locator('#link-name')).to_have_value('Tui')
        guest.click('#link-close')
        select_pilot(guest, 'Pilot 1')
        open_room_panel(guest, 'Harrier')
        guest.click('#link-close')
        select_pilot(guest, 'Private Sparrow')
        guest.reload()
        open_room_panel(guest, 'Tui')
        host.click('#link-leave')
        expect(host.locator('#link-name')).to_have_value('Kea')
        host.click('#link-close')
        host.click('#btn-pilot-log')
        expect(host.locator('#profile-select')).to_be_enabled()
        expect(host.locator('#profile-new')).to_be_enabled()
        expect(host.locator('#profile-rename')).to_be_enabled()
        expect(host.locator('#profile-select option:checked')).to_have_text('Private Falcon')

        assert all('Private Falcon' not in frame and 'Private Sparrow' not in frame for frame in frames)
        messages = [json.loads(frame) for frame in frames]
        for kind, name in [('host', 'Kea'), ('join', 'Pipit'), ('rename', 'Tui')]:
            assert any(m.get('t') == kind and m.get('name') == name for m in messages), kind
        assert not errors, errors
        print('Local host and guest sent only their multiplayer callsigns, including after rename')
    finally:
        browser.close()
