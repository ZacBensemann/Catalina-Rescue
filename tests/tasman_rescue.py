"""Fly the Tasman survival drill via tests/hosted.py --only tasman_rescue."""
import os
from pathlib import Path
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from tests/hosted.py')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)


def check(browser):
    page = browser.new_page(viewport=dict(width=1600, height=900))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text else None)
    panel = page.locator('#tasman-rescue')
    signal = page.locator('#raft-signal')
    result = page.locator('#hud-end-modal')

    def capture(name):
        page.screenshot(path=shots / f'tasman-rescue-{name}.jpg', quality=95, scale='css')

    def phase(name):
        # Poll the rendered state at frame rate to catch the brief saved shot.
        page.wait_for_function(
            "name => document.querySelector('#tasman-rescue')?.dataset.phase === name",
            arg=name, timeout=60000)
        expect(panel).to_be_visible()
        expect(result).to_be_hidden()
        print('Tasman rescue', name, panel.inner_text(), flush=True)

    def call():
        expect(signal).to_be_enabled()
        expect(signal).to_be_in_viewport(ratio=.95)
        signal.click(delay=180)
        page.mouse.move(12, 12)

    try:
        page.goto(url)
        choose_sortie(page, 'tasman')
        plane = page.locator('#nz-plane')
        plane.select_option('cessna')
        page.select_option('#nz-start', 'rescue')
        expect(plane).to_have_value('catalina')
        expect(plane).to_be_disabled()
        launch = monotonic()
        page.click('#btn-run')
        phase('signal')
        assert monotonic() - launch >= 3, 'Survival sequence skipped the sinking'
        capture('signal')
        sos = monotonic()
        call()
        phase('approach')
        # Delays only frame the moving launch. No simulated time or positions.
        page.wait_for_timeout(3200)
        capture('approach')
        phase('flare')
        assert monotonic() - sos >= 11, 'Launch skipped its 12-second approach'
        capture('flare')
        flare = monotonic()
        call()
        phase('pickup')
        page.wait_for_timeout(3800)
        capture('pickup')
        phase('saved')
        assert monotonic() - flare >= 5, 'Rescue skipped its six-second pickup'
        capture('saved')
        expect(result).to_be_visible()
        expect(page.locator('#end-title')).to_have_text('Crew rescued')
        capture('victory')
        assert not errors, errors
        print('SOS, launch approach, second flare, pickup and victory passed.', flush=True)
    except Exception:
        print('Tasman rescue errors:', errors, ' '.join(page.locator('#hud-root').all_text_contents())[-800:],
              flush=True)
        capture('failure')
        raise
    finally:
        page.close()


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
