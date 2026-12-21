"""Run python -u tests/night_gallery.py on an existing build or local GAME_URL.

GALLERY_LABEL separates comparison runs. The built-in Final approach start
places each aircraft on the same inbound course for NZMK runway 02.
"""
import os
from pathlib import Path
import re
from time import monotonic

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted


def midnight(page):
    page.click('#flight-settings-open')
    settings = page.locator('#flight-settings')
    for field, value in [('controls', 'keyboard'), ('view', 'chase'), ('preset', 'high'),
                         ('resolution', 'full'), ('detail', '1'), ('weather', 'golden_clear'),
                         ('timeRate', '0')]:
        settings.locator(f'[name={field}]').select_option(value)
    for field in ('minutes', 'windSpeed'):
        settings.locator(f'[name={field}]').press('Home')
    expect(settings.locator('#fs-clock')).to_have_text('00:00')
    settings.locator('button[type=submit]').click()
    expect(settings).to_be_hidden()


def capture(page, prefix, aircraft, start, errors):
    choose_sortie(page, 'tasman')
    page.select_option('#nz-plane', aircraft)
    page.select_option('#nz-start', start)
    page.click('#btn-run')
    names = {'cessna': 'C172', 'catalina': 'PBY', 'corsair': 'CORSAIR'}
    pill = page.locator('#hud-mission-pill')
    expect(pill).to_contain_text(names[aircraft])
    expect(pill).to_contain_text('00:00')
    expect(page.locator('#run-guide')).to_contain_text('RWY 02' if start == 'runway' else 'KM /')
    camera = page.locator('#btn-hud-cam')
    page.mouse.move(640, 360)
    for view in (('chase', 'fpv') if aircraft == 'cessna' else ('chase',)):
        if view == 'fpv':
            page.keyboard.press('v')
        expect(camera).to_contain_text(view.upper())
        # Let the live camera and panel settle without changing frame timing.
        page.evaluate("""async () => {
            await document.fonts.ready;
            for(let i=0;i<16;i++) await new Promise(requestAnimationFrame);
        }""")
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        expect(pill).to_contain_text('00:00')
        altitude = int(page.locator('#hud-alt').text_content().removesuffix('m'))
        if start == 'air':
            assert 80 < altitude < 280, (aircraft, altitude)
        else:
            assert altitude < 10, (aircraft, altitude)
        path = f'{prefix}-{start}-{aircraft}-{view}.png'
        page.screenshot(path=path)
        assert not errors, errors
        print(path, altitude, 'm', flush=True)


def gallery(browser, url, prefix):
    page = browser.new_page(viewport=dict(width=1280, height=720), device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text[:500])
            if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
    try:
        page.goto(url)
        midnight(page)
        # Reuse the same tab and saved flight settings. Reloading gives each
        # sortie a fresh chase camera even after inspecting the previous FPV.
        for index, (aircraft, start) in enumerate([
                ('cessna', 'runway'), ('cessna', 'air'), ('catalina', 'air'), ('corsair', 'air')]):
            if index:
                page.reload()
            capture(page, prefix, aircraft, start, errors)
            renderer = page.locator('#game-canvas').evaluate("""canvas => {
                const gl = canvas.getContext('webgl2');
                if (!gl || gl.isContextLost()) throw Error('Lost WebGL context');
                const ext = gl.getExtension('WEBGL_debug_renderer_info');
                return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
            }""")
            assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
            if not index:
                print(browser.version, renderer, flush=True)
        assert not errors, errors
    finally:
        page.close()


if __name__ == '__main__':
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid gallery label')
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    started = monotonic()
    expect.set_options(timeout=12000)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            gallery(browser, url, shots / f'{label}-night-tasman')
        finally:
            browser.close()
    print('Night gallery complete in', round(monotonic() - started, 1), 'seconds')
