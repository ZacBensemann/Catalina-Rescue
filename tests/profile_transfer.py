"""Round-trip a pilot backup between two isolated Edge contexts via hosted.py."""
import json
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)
saved_kit = {'model': 'corsair', 'weapon': 'heavy'}
default_kit = {'model': 'catalina', 'weapon': 'fifty_cal'}


def check_kit(page, expected, enter=False):
    page.click('#pilot-log-close')
    if enter:
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'arena')
    for field, key in [('#pacific-plane', 'model'), ('#arena-weapon', 'weapon')]:
        select = page.locator(field)
        expect(select).to_be_visible()
        expect(select).to_be_enabled()
        expect(select).to_have_value(expected[key])
    page.click('#btn-pilot-log')


def check_history(page, name):
    expect(page.locator('#profile-select option:checked')).to_have_text(name)
    expect(page.locator('#pilot-log-current')).to_have_text('Lagoon')
    expect(page.locator('#pilot-log-xp')).to_have_text('30 XP')
    expect(page.locator('#pilot-log-stats dd').first).to_have_text('1')
    row = page.locator('#pilot-log-history > li')
    expect(row).to_have_count(1)
    expect(row).to_contain_text('Cessna 172')
    expect(row).to_contain_text('Tasman Bay')
    expect(row).to_contain_text('Completed')
    expect(page.locator('#profile-bests summary')).to_contain_text('Personal bests')
    expect(page.locator('#profile-bests tr[data-map=lagoon] td[data-mode=orangeSmoke]')).to_have_text('75.3 s')


def expand_transfer(page, touch=False):
    panel = page.locator('#profile-transfer')
    if not panel.evaluate('el => el.open'):
        summary = panel.locator('summary')
        if touch:
            summary.tap()
        else:
            summary.click()
    expect(page.locator('#profile-import')).to_be_visible()


def upload(page, data, touch=False):
    expand_transfer(page, touch)
    if touch:
        page.locator('#profile-import').scroll_into_view_if_needed()
        for action in ('#profile-import', '#profile-export'):
            button = page.locator(action)
            expect(button).to_be_in_viewport(ratio=.98)
            assert button.bounding_box()['height'] >= 44
        assert page.locator('#pilot-log-scroll').evaluate('el => el.scrollWidth <= el.clientWidth + 1')
        page.screenshot(path=shots / f"profile-transfer-touch-{page.viewport_size['width']}.jpg", scale='css')
    with page.expect_file_chooser() as chooser:
        if touch:
            page.tap('#profile-import')
        else:
            page.click('#profile-import')
    chooser.value.set_files(dict(name='pilot.json', mimeType='application/json', buffer=data))


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    errors = []
    try:
        source = browser.new_page(accept_downloads=True)
        source.on('pageerror', lambda error: errors.append(str(error)))
        source.goto(url)
        # Use existing career data only on the source. The target starts clean.
        source.evaluate("localStorage.setItem('mayday.orangeSmoke.best', '75.3')")
        source.evaluate("kit => localStorage.setItem('mayday.dogfightKit.v1', JSON.stringify(kit))", saved_kit)
        source.evaluate("""() => localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
            aircraft:'Cessna 172', mode:'Tasman Bay', at:Date.now(), result:'Completed',
            score:0, seconds:300, kills:0, assists:0, deaths:0, rescued:0
        }]))""")
        source.reload()
        source.click('#btn-pilot-log')
        source.click('#profile-rename')
        source.fill('#profile-name', 'Kestrel')
        source.click('#profile-save')
        expect(source.locator('#profile-select option:checked')).to_have_text('Kestrel')
        source.click('#pilot-log-paint summary')
        source.click('button[data-livery=lagoon]')
        check_history(source, 'Kestrel')
        expand_transfer(source)
        with source.expect_download() as download:
            source.click('#profile-export')
        backup = download.value.path().read_bytes()
        data = json.loads(backup)
        assert data['bests']['orangeSmoke'] == {'lagoon': 75.3}
        assert data['version'] == 1 and data['kit'] == saved_kit
        source.close()

        target = browser.new_page()
        target.on('pageerror', lambda error: errors.append(str(error)))
        target.goto(url)
        target.click('#btn-pilot-log')
        picker = target.locator('#profile-select')
        options = picker.locator('option')
        expect(options).to_have_count(1)
        original = picker.input_value()
        expect(target.locator('#pilot-log-history > li')).to_have_count(0)
        expect(target.locator('#profile-bests')).to_have_count(0)
        upload(target, backup)
        expect(options).to_have_count(2)
        check_history(target, 'Kestrel')
        bests = target.locator('#profile-bests')
        if not bests.evaluate('el => el.open'):
            bests.locator('summary').click()
        expect(bests.locator('tr[data-map=lagoon] td[data-mode=orangeSmoke]')).to_be_visible()
        target.screenshot(path=shots / 'profile-transfer-bests.jpg')
        imported = picker.input_value()
        assert imported != original
        check_kit(target, saved_kit, enter=True)
        print('Restored pilot name, aircraft, mode, flight result, XP and Lagoon paint in a clean browser')

        upload(target, b'{"incomplete":')
        expect(target.locator('#profile-transfer-status[data-error]')).to_be_visible()
        expect(options).to_have_count(2)
        expect(picker).to_have_value(imported)
        check_history(target, 'Kestrel')
        target.screenshot(path=shots / 'profile-transfer-error.jpg')
        target.reload()
        target.click('#btn-pilot-log')
        expect(picker).to_have_value(imported)
        check_history(target, 'Kestrel')
        check_kit(target, saved_kit, enter=True)
        print('Malformed backup left the existing pilot intact after reload')

        upload(target, backup)
        expect(options).to_have_count(3)
        check_history(target, 'Kestrel (2)')
        copy = picker.input_value()
        assert len({original, imported, copy}) == 3
        target.screenshot(path=shots / 'profile-transfer.jpg')
        picker.select_option(original)
        expect(target.locator('#pilot-log-history > li')).to_have_count(0)
        expect(target.locator('#pilot-log-current')).to_have_text('Stock')
        expect(bests).to_have_count(0)
        picker.select_option(imported)
        check_history(target, 'Kestrel')
        print('Duplicate backup preserved separate pilots and their Orange Smoke personal bests')
        # Restore a pre-kit v1 file while the Corsair is already selected.
        # The older pilot should have stock equipment, without changing Kestrel.
        legacy = {key: value for key, value in data.items() if key != 'kit'}
        legacy['name'] = 'Early Bird'
        upload(target, json.dumps(legacy).encode())
        expect(options).to_have_count(4)
        check_history(target, 'Early Bird')
        check_kit(target, default_kit)
        picker.select_option(imported)
        check_kit(target, saved_kit)
        print('Dogfight menu restored Corsair and Heavy across transfer, reload and a legacy v1 pilot switch')
        target.close()

        phone = browser.new_page(viewport=dict(width=320, height=568), device_scale_factor=2,
                                 is_mobile=True, has_touch=True)
        phone.on('pageerror', lambda error: errors.append(str(error)))
        phone.goto(url)
        phone.tap('#btn-pilot-log')
        picker = phone.locator('#profile-select')
        ids = {picker.input_value()}
        for width, height, name in [(320, 568, 'Kestrel'), (568, 320, 'Kestrel (2)')]:
            phone.set_viewport_size(dict(width=width, height=height))
            upload(phone, backup, touch=True)
            expect(picker.locator('option')).to_have_count(len(ids) + 1)
            check_history(phone, name)
            assert picker.input_value() not in ids
            ids.add(picker.input_value())
        phone.tap('#pilot-log-close')
        phone.reload()
        phone.tap('#btn-pilot-log')
        check_history(phone, 'Kestrel (2)')
        assert set(picker.locator('option').evaluate_all('items => items.map(o => o.value)')) == ids
        assert not errors, errors
        print('Touch picker imported in portrait, duplicated in landscape and retained all pilots after reload')
    finally:
        browser.close()
