"""Verify local pilot profiles via tests/hosted.py --only profiles."""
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


def expect_log(page, paint, count):
    expect(page.locator('#pilot-log-current')).to_have_text(paint)
    expect(page.locator('#pilot-log-stats dd').first).to_have_text(str(count))
    expect(page.locator('#pilot-log-history > li')).to_have_count(count)


def expect_original(page):
    expect_log(page, 'Lagoon', 1)
    expect(page.locator('#pilot-log-xp')).to_have_text('30 XP')
    expect(page.locator('#pilot-log-history')).to_contain_text('Cessna')
    expect(page.locator('button[data-livery=lagoon]')).to_be_enabled()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url)
        # Existing single-pilot data must stay with the original pilot.
        page.evaluate("""() => {
            localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
                aircraft:'Cessna 172', mode:'Tasman Bay', at:Date.now(), result:'Completed',
                score:0, seconds:300, kills:0, assists:0, deaths:0, rescued:0
            }]));
            localStorage.setItem('mayday.livery.v1', 'lagoon');
        }""")
        page.reload()
        page.click('#btn-pilot-log')
        picker = page.locator('#profile-select')
        name = page.locator('#profile-name')
        expect(picker).to_be_visible()
        original = picker.input_value()
        expect_original(page)
        page.click('#profile-new')
        name.fill('Kea')
        name.press('Enter')
        expect(picker.locator('option:checked')).to_have_text('Kea')
        new_id = picker.input_value()
        assert original != new_id
        expect_log(page, 'Stock', 0)
        expect(page.locator('#pilot-log-xp')).to_have_text('0 XP')
        expect(page.locator('button[data-livery=lagoon]')).to_be_disabled()

        page.click('#profile-rename')
        name.fill('Discard')
        name.press('Escape')
        expect(picker).to_be_visible()
        expect(picker.locator('option:checked')).to_have_text('Kea')
        page.click('#profile-rename')
        name.fill('Kestrel')
        page.click('#profile-save')
        expect(picker.locator('option:checked')).to_have_text('Kestrel')
        expect(picker).to_have_value(new_id)
        page.click('#pilot-log-paint summary')
        page.click('button[data-livery=rescue]')
        expect_log(page, 'Rescue', 0)
        picker.select_option(original)
        expect_original(page)
        picker.select_option(new_id)
        page.reload()
        page.click('#btn-pilot-log')
        expect(picker).to_have_value(new_id)
        expect(picker.locator('option:checked')).to_have_text('Kestrel')
        expect_log(page, 'Rescue', 0)
        page.screenshot(path=shots / 'profiles.jpg')
        page.click('#pilot-log-close')
        print('Legacy progress, creation, rename, switching and separate paints survived reload')

        choose_sortie(page, 'free')
        page.select_option('#pacific-plane', 'mustang')
        page.select_option('#naval-count', '0')
        page.click('#btn-run')
        expect(page.locator('#hud-alt')).to_be_visible()
        page.mouse.move(640, 360)
        page.wait_for_timeout(1100)  # Accumulate positive simulation time before pausing.
        page.click('#btn-hud-lobby')
        expect(page.locator('#btn-finish-flight')).to_be_visible()
        expect(page.locator('#btn-pilot-log')).to_be_hidden()
        page.locator('#pause-screen #pause-log').click()
        expect(picker).to_have_value(new_id)
        for selector in ('#profile-select', '#profile-new', '#profile-rename'):
            expect(page.locator(selector)).to_be_disabled()
        expect(page.locator('#profile-message')).to_be_visible()
        expect_log(page, 'Rescue', 0)
        page.screenshot(path=shots / 'profiles-paused.jpg')
        page.click('#pilot-log-close')
        page.click('#btn-finish-flight')
        page.click('#btn-pilot-log')
        expect(picker).to_be_enabled()
        expect(picker).to_have_value(new_id)
        expect_log(page, 'Rescue', 1)
        history = page.locator('#pilot-log-history')
        expect(history).to_contain_text('Mustang')
        expect(history).to_contain_text('Completed')
        picker.select_option(original)
        expect_original(page)
        page.reload()
        page.click('#btn-pilot-log')
        expect(picker).to_have_value(original)
        expect_original(page)
        picker.select_option(new_id)
        expect_log(page, 'Rescue', 1)
        expect(history).to_contain_text('Mustang')
        assert not errors, errors
        print('Paused profile lock and one completed Mustang flight credited only to Kestrel')
    finally:
        browser.close()
