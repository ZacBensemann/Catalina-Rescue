"""Exercise remapped view keys and settings in a real Catalina via hosted.py."""
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
expect.set_options(timeout=30000)
shots = Path('screenshots')
shots.mkdir(exist_ok=True)


def bind_camera(page, key, *, paused=False):
    page.click('#pause-screen #btn-paused-controls' if paused else '#btn-controls')
    button = page.locator('[data-bind-key=camera]')
    button.click()
    page.keyboard.press(key)
    expect(button.locator('..').locator('.remap-chip')).to_have_text(key.upper())
    page.click('#remap-close')
    expect(page.locator('#flight-settings')).to_be_hidden()
    expect(page.locator('#flight-settings-open')).to_have_text('Settings' if key == 'o' else 'Settings [O]')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url)
        bind_camera(page, 'n')
        choose_sortie(page, 'free')
        page.select_option('#pacific-plane', 'catalina')
        page.click('#btn-run')
        camera = page.locator('#btn-hud-cam')
        settings = page.locator('#flight-settings')
        view = settings.locator('[name=view]')
        preset = settings.locator('[name=preset]')
        apply = settings.locator('button[type=submit]')
        expect(camera).to_have_text('CHASE (N)')
        page.mouse.move(640, 360)
        page.keyboard.press('v')  # Original binding must no longer cycle the view.
        page.keyboard.press('n')
        expect(camera).to_have_text('FPV (N)')
        page.keyboard.press('n')
        expect(camera).to_have_text('BLISTER (N)')
        page.keyboard.press('o')
        expect(settings).to_be_visible()
        expect(view).to_have_value('keep')
        quality = 'balanced' if preset.input_value() != 'balanced' else 'high'
        preset.select_option(quality)
        page.evaluate("""() => window.addEventListener('settings-close',
            () => {window.settingsApplied = true}, {once:true})""")
        apply.click()
        page.wait_for_function('window.settingsApplied === true')
        expect(settings).to_be_hidden()
        expect(camera).to_have_text('BLISTER (N)')
        # Moving on to Winch also checks the retained camera after the close event.
        page.keyboard.press('n')
        expect(camera).to_have_text('WINCH (N)')
        print('N replaced V, O opened settings, and changing quality kept the blister view')

        page.click('#btn-hud-lobby')
        expect(page.locator('#btn-controls')).to_be_hidden()
        bind_camera(page, 'o', paused=True)
        page.click('.resume-note')
        expect(camera).to_have_text('WINCH (O)')
        page.keyboard.press('o')
        expect(camera).to_have_text('LOCKED (O)')
        expect(settings).to_be_hidden()
        page.click('#btn-hud-settings')
        expect(settings).to_be_visible()
        expect(preset).to_have_value(quality)
        expect(view).to_have_value('locked')
        view.select_option('fpv')
        apply.click()
        expect(settings).to_be_hidden()
        expect(camera).to_have_text('FPV (O)')
        page.keyboard.press('o')
        expect(camera).to_have_text('BLISTER (O)')
        expect(settings).to_be_hidden()
        page.click('#btn-hud-settings')
        expect(view).to_have_value('keep')
        view.select_option('chase')
        apply.click()
        expect(camera).to_have_text('CHASE (O)')
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        page.screenshot(path=shots / 'view-settings-remapped.jpg')
        assert not errors, errors
        print('O cycled only the camera, and the settings button applied explicit cockpit and chase views')
    finally:
        browser.close()
