"""Check pilot-specific starting equipment in Edge via hosted.py --only pilot_kit."""
import os
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)


def dogfight(page, rule='arena'):
    choose_sortie(page, 'dogfight')
    page.select_option('#fight-rules', rule)


def check_kit(page, model, weapon):
    plane = page.locator('#pacific-plane')
    expect(plane).to_be_visible()
    expect(plane).to_be_enabled()
    expect(plane).to_have_value(model)
    gun = page.locator('#arena-weapon')
    if weapon is None:
        expect(gun).to_be_hidden()
    else:
        expect(gun).to_be_visible()
        expect(gun).to_have_value(weapon)


def fly(page, expected):
    page.select_option('#bot-enemies', '1')
    page.click('#btn-run')
    expect(page.locator('#hud-alt')).to_be_visible()
    expect(page.locator('#arena-kit-current')).to_have_text(expected)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors, sockets = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('websocket', lambda socket: sockets.append(socket.url))
        page.goto(url)
        dogfight(page)
        check_kit(page, 'catalina', 'fifty_cal')
        page.select_option('#pacific-plane', 'corsair')
        page.select_option('#arena-weapon', 'heavy')
        fly(page, 'Corsair · Heavy')
        page.reload()
        dogfight(page, 'teams')
        check_kit(page, 'corsair', 'heavy')

        # Cancelling a profile edit or renaming keeps the current draft.
        # Only a launch should replace this pilot's previous starting kit.
        page.select_option('#pacific-plane', 'zero')
        page.select_option('#arena-weapon', 'autocannon')
        page.click('#btn-pilot-log')
        picker = page.locator('#profile-select')
        name = page.locator('#profile-name')
        original = picker.input_value()
        page.click('#profile-rename')
        name.fill('Discard me')
        page.click('#profile-cancel')
        expect(picker.locator('option:checked')).to_have_text('Pilot 1')
        page.click('#profile-rename')
        name.fill('Kea')
        page.click('#profile-save')
        expect(picker).to_have_value(original)
        expect(picker.locator('option:checked')).to_have_text('Kea')
        page.click('#pilot-log-close')
        check_kit(page, 'zero', 'autocannon')
        choose_sortie(page, 'run')
        dogfight(page)
        check_kit(page, 'corsair', 'heavy')

        page.click('#btn-pilot-log')
        page.click('#profile-new')
        name.fill('Kestrel')
        page.click('#profile-save')
        expect(picker.locator('option:checked')).to_have_text('Kestrel')
        second = picker.input_value()
        assert second != original
        page.click('#pilot-log-close')
        check_kit(page, 'catalina', 'fifty_cal')
        page.select_option('#pacific-plane', 'mustang')
        page.select_option('#arena-weapon', 'autocannon')
        fly(page, 'Mustang · 20 mm')
        page.reload()
        dogfight(page)
        check_kit(page, 'mustang', 'autocannon')
        page.click('#btn-pilot-log')
        picker.select_option(original)
        page.click('#pilot-log-close')
        check_kit(page, 'corsair', 'heavy')
        print('Starting equipment followed the pilot through reload, rename, cancellation and switching')

        # A non-arena launch remembers the aircraft and leaves the gun alone.
        page.select_option('#fight-rules', 'coop')
        check_kit(page, 'corsair', None)
        page.select_option('#pacific-plane', 'mitchell')
        page.click('#btn-run')
        expect(page.locator('#hud-alt')).to_be_visible()
        page.reload()
        dogfight(page, 'coop')
        check_kit(page, 'mitchell', None)
        page.select_option('#fight-rules', 'arena')
        check_kit(page, 'catalina', 'heavy')
        bomber = page.locator('#pacific-plane option[value=mitchell]')
        expect(bomber).to_have_js_property('disabled', True)
        expect(bomber).to_have_js_property('hidden', True)
        assert not sockets, sockets

        # Use the same browser profile. A hosted match must start stock and
        # leave the solo bomber and heavy gun untouched on this device.
        page.goto(url + '/?host=1')
        room = page.locator('#link-room-code')
        expect(room).to_have_text(re.compile(r'^\d{5}$'))
        code = room.inner_text()
        page.click('#link-back')
        dogfight(page)
        check_kit(page, 'catalina', 'fifty_cal')
        expect(page.locator('#arena-boost')).to_be_hidden()
        plane = page.locator('#pacific-plane')
        note = page.locator('#aircraft-brief')
        plane.select_option('mustang')
        page.select_option('#arena-weapon', 'autocannon')
        for duel, region in [('duel', 'rift'), ('series', 'lagoon')]:
            page.select_option('#fight-rules', duel)
            expect(plane).to_be_disabled()
            expect(plane).to_have_value('catalina')
            expect(note).to_contain_text('Both duel pilots')
            page.select_option('#pacific-map', region)
            expect(note).to_be_visible()
            expect(note).to_contain_text('PBY Catalina')
            page.select_option('#fight-rules', 'quick')
            check_kit(page, 'mustang', 'autocannon')
            expect(note).not_to_contain_text('Both duel pilots')
        page.select_option('#fight-rules', 'arena')
        plane.select_option('catalina')
        page.select_option('#arena-weapon', 'fifty_cal')
        guest = browser.new_page(viewport=dict(width=1280, height=720))
        guest.on('pageerror', lambda error: errors.append(str(error)))
        try:
            guest.goto(url + '/?crew=1&code=' + code)
            guest.click('[data-station=wingman]')
            expect(guest.locator('#link-arena-model')).to_be_visible()
            # Invite links load the flight menu only after a pilot claims a seat.
            expect(guest.locator('#flight-squad.online')).to_have_count(1)
            guest.click('#link-close')
            dogfight(guest)
            expect(guest.locator('#pacific-plane')).to_be_disabled()
            expect(guest.locator('#aircraft-brief')).to_contain_text('Launch loadout')
            expect(guest.locator('#btn-run')).to_have_text('Open Crew')
            guest.click('#btn-run')
            aircraft = guest.locator('#link-arena-model')
            expect(aircraft).to_be_focused()
            aircraft.select_option('spitfire')
            expect(guest.locator('#link-names .is-me [data-kit]')).to_contain_text('Spitfire')
            guest.click('#link-close')
            expect(guest.locator('#pacific-plane')).to_have_value('spitfire')
            guest.click('#crew-link-open')
            guest.click('#link-leave')
            expect(page.locator('#link-count')).to_have_text('1 / 1 READY')
        finally:
            guest.close()
        check_kit(page, 'catalina', 'fifty_cal')
        fly(page, 'Catalina · Twin .50')
        # Room status can change while the lobby is still marked paused.
        # Verify immediate restoration before a reload could mask a stale kit.
        page.click('#btn-hud-lobby')
        expect(page.locator('.resume-note')).to_be_visible()
        page.click('#crew-link-open')
        page.click('#link-leave')
        page.click('#link-close')
        expect(page.locator('.resume-note')).to_be_hidden()
        expect(page.locator('#fight-rules')).to_have_value('coop')
        check_kit(page, 'mitchell', None)
        page.goto(url)
        dogfight(page, 'coop')
        check_kit(page, 'mitchell', None)
        page.select_option('#fight-rules', 'arena')
        check_kit(page, 'catalina', 'heavy')
        assert not errors, errors
        print('Solo aircraft fallback and hosted launch preserved the saved pilot kit')
    finally:
        browser.close()
