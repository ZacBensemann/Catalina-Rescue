"""Capture fresh solo setup and the first two seconds of actual flight.

PowerShell, against a running local build:
    $env:GAME_URL='http://127.0.0.1:4187'
    python tests/history_capture.py
    python tests/history_capture.py fire hurricane solo-control

Extra arguments are Solo Play data-mode-choice IDs. Every run includes Rescue.
Each flight starts with a clean profile, the default settings and no stick input.
The fixed seed and virtual clock match simulation timing across runs. Renderer,
font and browser changes can still affect pixels. Inspect the PNGs before use.
"""
import argparse
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import re
from tempfile import mkdtemp

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
START = datetime(2026, 1, 1, 12, tzinfo=timezone.utc)
SEED = """let historySeed = 4711;
Math.random = () => ((historySeed = (Math.imul(historySeed,1664525)+1013904223)>>>0) / 4294967296);"""


def capture(browser, url, choice, folder):
    page = browser.new_page(viewport={'width': 1440, 'height': 900}, device_scale_factor=1,
                            locale='en-US', timezone_id='UTC', service_workers='block')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    # Also prevent redirects or assets from loading outside this local origin.
    page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url+'/')
               else route.abort())
    page.add_init_script(SEED)
    page.clock.install(time=START)
    page.clock.pause_at(START + timedelta(minutes=1))

    def shot(scene):
        page.mouse.move(1439, 899)
        page.evaluate('document.fonts.ready')
        image = page.screenshot(animations='disabled', caret='hide')
        if errors:
            raise RuntimeError(errors)
        with (folder / (scene+'.png')).open('xb') as output:
            output.write(image)
        print(scene, len(image), 'bytes', flush=True)

    try:
        response = page.goto(url, wait_until='load')
        if not response or not response.ok:
            raise RuntimeError(f'Local build unavailable at {url}')
        expect(page.locator('#group-solo')).to_have_attribute('aria-expanded', 'true')
        expect(page.locator('#dispatch-scene')).to_be_attached()
        page.clock.run_for(512)
        expect(page.locator('#lobby-root.scene-ready')).to_be_visible()
        if choice == 'run':
            shot('solo-menu')
        mode = page.locator(f'#list-solo [data-mode-choice="{choice}"]')
        expect(mode).to_be_visible()
        mode.click()
        page.clock.run_for(512)
        if mode.get_attribute('data-sortie'):
            expect(mode).to_have_attribute('aria-pressed', 'true')
        name = 'rescue' if choice == 'run' else choice
        launch = page.locator('#btn-run')
        expect(launch).to_be_enabled()
        shot(name+'-setup')
        launch.click()
        # Terrain can load asynchronously. The offline ignition curtain
        # precedes the first rendered flight and isn't part of its two seconds.
        expect(page.locator('#lobby-root[inert], #hud-root:not(.hidden)')).to_have_count(1)
        if page.locator('#lobby-root[inert]').count():
            page.clock.fast_forward(1380)
        expect(page.locator('#hud-root')).not_to_have_class(re.compile(r'\bhidden\b'))
        page.clock.run_for(2000)
        expect(page.locator('#btn-hud-cam')).to_be_visible()
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        expect(page.locator('#lobby-root')).to_be_hidden()
        if choice == 'run':
            expect(page.locator('#hud-mission-pill')).to_contain_text('ORANGE SMOKE')
            expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
        shot(name+'-flight-2s')
    finally:
        page.context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('choices', nargs='*', help='Extra solo choice IDs, e.g. fire canyon')
    args = parser.parse_args()
    url = os.getenv('GAME_URL', '').rstrip('/')
    origin = re.fullmatch(r'http://(?:127\.0\.0\.1|localhost|\[::1\]):([1-9][0-9]{0,4})', url)
    if not origin or int(origin[1]) > 65535:
        parser.error('Set GAME_URL to a loopback HTTP origin including the port.')
    for choice in args.choices:
        if not re.fullmatch(r'[a-z][a-z0-9-]*', choice) or choice == 'rescue':
            parser.error('Use solo choice IDs. Rescue (run) is included automatically.')
    directory = ROOT / 'screenshots'
    directory.mkdir(exist_ok=True)
    folder = Path(mkdtemp(prefix=datetime.now().strftime('history-%Y%m%d-%H%M%S-'), dir=directory))
    print(folder, flush=True)
    expect.set_options(timeout=20000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio','--enable-unsafe-swiftshader'])
        try:
            for choice in dict.fromkeys(['run', *args.choices]):
                capture(browser, url, choice, folder)
        finally:
            browser.close()


if __name__ == '__main__':
    main()
