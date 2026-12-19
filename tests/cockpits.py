"""Capture all pilot interiors via the normal cockpit controls on a local hosted build."""
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run python -u tests/hosted.py --only cockpits')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser, aircraft, phone=False):
    viewport = dict(width=915, height=360) if phone else dict(width=1280, height=720)
    page = browser.new_page(viewport=viewport, is_mobile=phone, has_touch=phone,
                            device_scale_factor=3.5 if phone else 1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error'
            and ('WebGL' in msg.text or 'Shader Error' in msg.text) else None)
    name = aircraft + ('-phone' if phone else '')
    try:
        page.goto(url)
        tasman = aircraft == 'cessna'
        page.click('[data-sortie=tasman]' if tasman else '[data-sortie=free]')
        selector = page.locator('#nz-plane' if tasman else '#pacific-plane')
        selector.select_option(aircraft)
        expect(selector).to_have_value(aircraft)
        if tasman:
            page.select_option('#nz-start', 'air')
        page.click('#btn-run')
        button = page.locator('#btn-hud-cam')
        expect(button).to_be_visible()
        expect(button).to_contain_text('CHASE')
        if not phone:
            page.mouse.move(640, 360)
        modes = ['FPV', 'LOCKED', 'CHASE', 'FPV']
        if aircraft == 'catalina':
            modes[1:1] = ['BLISTER', 'WINCH']
        for index, mode in enumerate(modes):
            if phone:
                expect(button).to_be_in_viewport(ratio=.99)
                button.tap()
            elif index == 0:
                page.keyboard.press('v')
            else:
                button.click()
            expect(button).to_contain_text(mode)
            expect(page.locator('#hud-end-modal')).to_be_hidden()
            assert not errors, (name, errors)
            if index == 0:
                # Allow the panel to refresh and render after the first camera cut.
                page.wait_for_timeout(450)
                if phone:
                    for control in ('#touch-stick', '#touch-flaps', '#touch-fire'):
                        locator = page.locator(control)
                        expect(locator).to_be_in_viewport(ratio=.99)
                        locator.tap(trial=True)
                page.screenshot(path=shots / f'cockpit-{name}.jpg', quality=90)
        assert not page.evaluate("document.querySelector('#game-canvas').getContext('webgl2').isContextLost()")
        assert not errors, (name, errors)
        print(name, 'camera cycle and return to cockpit passed', flush=True)
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        for model in ('catalina', 'spitfire', 'corsair', 'zero', 'mustang', 'mitchell', 'cessna'):
            check(browser, model)
        check(browser, 'mustang', phone=True)
    finally:
        browser.close()
