"""Remap mute from a live flight, pause, cancel a capture, and fly after reload."""
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use an isolated local hosted server')
expect.set_options(timeout=30000)


def frames(page):
    # Let the HUD render the result of the last key even on a slow GPU.
    page.evaluate("""() => new Promise(done => requestAnimationFrame(() =>
        requestAnimationFrame(() => requestAnimationFrame(() => done(true)))))""")


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--use-angle=d3d11'])
    page = browser.new_page(viewport=dict(width=1280, height=720))
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    mute = page.locator('#btn-hud-mute')
    panel = page.locator('#flight-settings')
    controls = page.locator('#control-remapper')
    open_controls = page.locator('#fs-bindings')
    bind = page.locator('[data-bind-key=mute]')
    chip = page.locator('.remap-binding-cell').filter(has=bind).locator('.remap-chip')
    volume = page.locator('[name=gameVolume]')
    resume = page.locator('.resume-note')

    def launch():
        choose_sortie(page, 'free')
        page.click('#btn-run')
        expect(mute).to_be_visible(timeout=45000)
        expect(mute).to_contain_text('AUDIO')

    def verify_mute_key():
        expect(mute).to_contain_text('9')
        frames(page)
        page.keyboard.press('m')
        frames(page)
        expect(mute).to_contain_text('AUDIO')
        page.keyboard.press('9')
        expect(mute).to_contain_text('MUTED')
        expect(mute).to_contain_text('9')
        page.keyboard.press('9')
        expect(mute).to_contain_text('AUDIO')

    try:
        page.goto(url)
        launch()
        page.keyboard.press('m')
        expect(mute).to_contain_text('MUTED')
        page.keyboard.press('m')
        expect(mute).to_contain_text('AUDIO')
        page.click('#btn-hud-settings')
        volume.fill('37')
        open_controls.click()
        expect(chip).to_have_text('M')
        bind.click()
        expect(page.locator('#remap-banner')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.locator('#remap-banner')).to_be_hidden()
        expect(controls).to_be_visible()
        expect(chip).to_have_text('M')
        bind.click()
        page.keyboard.press('9')
        expect(chip).to_have_text('9')
        page.click('#remap-done')
        expect(controls).to_be_hidden()
        expect(panel).to_be_visible()
        expect(open_controls).to_be_focused()
        expect(volume).to_have_value('37')
        # Key assignments save immediately, unrelated draft settings do not.
        page.click('#fs-close')
        expect(panel).to_be_hidden()
        verify_mute_key()

        page.keyboard.press('Escape')
        expect(resume).to_be_visible()
        direct = page.locator('#btn-paused-controls')
        direct.click()
        expect(controls).to_be_visible()
        expect(panel).to_be_hidden()
        engine = page.locator('[data-bind-key=engine]')
        engine_chip = page.locator('.remap-binding-cell').filter(has=engine).locator('.remap-chip')
        expect(engine_chip).to_have_text('K')
        engine.click()
        page.keyboard.press('8')
        expect(engine_chip).to_have_text('8')
        page.click('#remap-done')
        expect(controls).to_be_hidden()
        expect(direct).to_be_focused()
        expect(resume).to_be_visible()
        expect(mute).to_be_hidden()
        page.click('#flight-settings-open')
        expect(volume).to_have_value('100')
        open_controls.click()
        expect(chip).to_have_text('9')
        bind.click()
        page.click('#remap-cancel-capture')
        expect(chip).to_have_text('9')
        page.keyboard.press('Escape')
        expect(controls).to_be_hidden()
        expect(panel).to_be_visible()
        page.click('#fs-close')
        expect(resume).to_be_visible()
        expect(mute).to_be_hidden()
        resume.click()
        expect(mute).to_be_visible()
        verify_mute_key()

        page.reload()
        choose_sortie(page, 'tasman')
        page.select_option('#nz-plane', 'cessna')
        page.select_option('#nz-start', 'cold')
        page.click('#btn-run')
        guide = page.locator('#run-guide')
        expect(guide).to_contain_text('ENGINE OFF / 8 TO START', timeout=45000)
        page.keyboard.press('k')
        frames(page)
        expect(guide).to_contain_text('ENGINE OFF / 8 TO START')
        page.keyboard.press('8')
        expect(guide).to_contain_text('PARKING BRAKE')
        verify_mute_key()
        assert not errors, errors
        print('M to 9 applied in flight, nested capture cancel, draft rollback, pause shortcut, reload and Tasman K to 8 passed')
    except Exception:
        Path('screenshots').mkdir(exist_ok=True)
        page.screenshot(path='screenshots/live-bindings-failure.png')
        print('Page errors', errors)
        raise
    finally:
        browser.close()
