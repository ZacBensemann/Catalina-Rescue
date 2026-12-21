"""Two-browser pilot backup, stale save and recovery. Run via hosted.py --only accounts."""
import os
from pathlib import Path
import re
import secrets

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)
first_kit = {'model': 'mustang', 'weapon': 'autocannon'}
second_kit = {'model': 'zero', 'weapon': 'heavy'}


def seed_kit(page, kit):
    page.evaluate("kit => localStorage.setItem('mayday.dogfightKit.v1', JSON.stringify(kit))", kit)


def expect_phone_kit(page, kit, enter=False):
    page.tap('#pilot-log-close')
    if enter:
        choose_sortie(page, 'dogfight', touch=True)
        page.select_option('#fight-rules', 'arena')
    for selector, key in (('#pacific-plane', 'model'), ('#arena-weapon', 'weapon')):
        field = page.locator(selector)
        expect(field).to_be_visible()
        expect(field).to_be_enabled()
        expect(field).to_have_value(kit[key])
    page.tap('#btn-pilot-log')


def expand(page, touch=False):
    details = page.locator('#pilot-account')
    expect(details).to_be_visible()
    if not details.evaluate('el => el.open'):
        summary = details.locator('summary')
        if touch:
            summary.tap()
        else:
            summary.click()


def sign_in(page, username, password, register=False):
    press = page.click if register else page.tap
    press('#btn-pilot-log')
    expand(page, touch=not register)
    if register:
        press('#account-register')
    page.fill('#account-username', username)
    page.fill('#account-password', password)
    press('#account-login')
    expect(page.locator('#account-save')).to_be_enabled()
    expect(page.locator('#account-user')).to_contain_text(username)


def expect_copy(page, name, paint):
    expect(page.locator('#profile-select option:checked')).to_have_text(name)
    expect(page.locator('#pilot-log-current')).to_have_text(paint)
    expect(page.locator('#pilot-log-xp')).to_have_text('30 XP')
    expect(page.locator('#pilot-log-history > li')).to_have_count(1)
    expect(page.locator('#pilot-log-history')).to_contain_text('Cessna 172')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    errors = []
    try:
        desktop = browser.new_page(viewport=dict(width=1280, height=720))
        phone = browser.new_page(viewport=dict(width=360, height=740), device_scale_factor=2,
                                 has_touch=True, is_mobile=True)
        for page in (desktop, phone):
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(url)
        # Only the source has a local career. Account actions use the actual UI.
        desktop.evaluate("""() => {
            localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
                aircraft:'Cessna 172', mode:'Tasman Bay', at:Date.now(), result:'Completed',
                score:0, seconds:300, kills:0, assists:0, deaths:0, rescued:0
            }]));
            localStorage.setItem('mayday.livery.v1', 'lagoon');
        }""")
        seed_kit(desktop, first_kit)
        desktop.reload()
        desktop.click('#btn-pilot-log')
        desktop.click('#profile-rename')
        desktop.fill('#profile-name', 'Kestrel')
        desktop.click('#profile-save')
        expect_copy(desktop, 'Kestrel', 'Lagoon')
        desktop.click('#pilot-log-close')
        user = 'pilot' + secrets.token_hex(4)
        password = 'A7!' + secrets.token_hex(12)
        sign_in(desktop, user, password, register=True)
        desktop.click('#account-save')
        expect(desktop.locator('#account-status')).to_contain_text('Pilot saved online')
        sign_in(phone, user, password)
        picker = phone.locator('#profile-select')
        options = picker.locator('option')
        original = picker.input_value()
        expect(options).to_have_count(1)
        expect(phone.locator('#pilot-log-history > li')).to_have_count(0)
        phone.tap('#account-load')
        expect(options).to_have_count(2)
        expect_copy(phone, 'Kestrel', 'Lagoon')
        imported = picker.input_value()
        assert imported != original
        print('Signed in on a separate phone and loaded the saved pilot without replacing local progress')

        # Both clients now know the first revision. Change only the desktop copy.
        expand(phone, touch=True)
        expect(phone.locator('#account-load')).to_be_enabled()
        desktop.click('#pilot-log-paint summary')
        desktop.click('button[data-livery=rescue]')
        seed_kit(desktop, second_kit)
        expect_copy(desktop, 'Kestrel', 'Rescue')
        desktop.click('#account-save')
        desktop.click('#account-cancel')
        expect(desktop.locator('#account-confirm')).to_be_hidden()
        desktop.click('#account-save')
        desktop.click('#account-confirm')
        expect(desktop.locator('#account-status')).to_contain_text('Pilot saved online')
        phone.tap('#account-save')
        with phone.expect_response(url + '/api/account/save') as conflict:
            phone.tap('#account-confirm')
        assert conflict.value.status == 409, conflict.value.status
        alert = phone.locator('#account-status[data-error]')
        expect(alert).to_be_visible()
        alert.scroll_into_view_if_needed()
        assert phone.locator('#pilot-log-scroll').evaluate('el => el.scrollWidth <= el.clientWidth + 1')
        phone.screenshot(path=shots / 'account-conflict.jpg', scale='css')
        expect_copy(phone, 'Kestrel', 'Lagoon')
        phone.tap('#account-load')
        expect(options).to_have_count(3)
        expect_copy(phone, 'Kestrel (2)', 'Rescue')
        restored = picker.input_value()
        assert len({original, imported, restored}) == 3
        print('Stale phone save was rejected and the latest desktop revision restored as a separate pilot')

        expand(phone, touch=True)
        phone.tap('#account-logout')
        expect(phone.locator('#account-login')).to_be_visible()
        phone.reload()
        phone.tap('#btn-pilot-log')
        expand(phone, touch=True)
        expect(phone.locator('#account-login')).to_be_visible()
        expect_copy(phone, 'Kestrel (2)', 'Rescue')
        expect_phone_kit(phone, second_kit, enter=True)
        picker.select_option(imported)
        expect_copy(phone, 'Kestrel', 'Lagoon')
        expect_phone_kit(phone, first_kit)
        picker.select_option(original)
        expect(phone.locator('#pilot-log-history > li')).to_have_count(0)
        expect_phone_kit(phone, {'model': 'catalina', 'weapon': 'fifty_cal'})
        expect(desktop.locator('#account-user')).to_contain_text(user)
        desktop.click('#account-logout')
        expect(desktop.locator('#account-login')).to_be_visible()
        assert not errors, errors
        print('Logout and reload kept the equipment for both online revisions and the original pilot distinct')
    finally:
        browser.close()
