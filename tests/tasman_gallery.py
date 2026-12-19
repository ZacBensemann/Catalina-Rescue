"""Capture Tasman daylight views via tests/hosted.py --only tasman_gallery."""
from base64 import b64encode
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only tasman_gallery')
label = os.getenv('GALLERY_LABEL', 'gallery')
if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
    raise ValueError('Invalid gallery label')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check_image(page, frame, path):
    # Sample the central scene away from HUD panels. Catch a blank or uniformly
    # dark frame without pinning terrain colours to a particular GPU or driver.
    stats = page.evaluate("""async data => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 96;
        canvas.height = 48;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 320, 150, 640, 360, 0, 0, 96, 48);
        const pixels = ctx.getImageData(0, 0, 96, 48).data, light = [];
        for (let i = 0; i < pixels.length; i += 4)
            light.push((pixels[i] + 2*pixels[i+1] + pixels[i+2]) / 4);
        light.sort((a,b) => a-b);
        return [image.width, image.height, light[Math.floor(.1*light.length)], light[Math.floor(.9*light.length)]];
    }""", b64encode(frame).decode('ascii'))
    width, height, dark, bright = stats
    assert (width, height) == (1280, 720), (path, stats)
    assert bright > 40 and bright - dark > 12, (path, 'low daylight contrast', stats)


def capture(browser, plane, start):
    page = browser.new_page(viewport=dict(width=1280, height=720), device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text[:500])
            if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
    try:
        page.goto(url)
        page.click('#flight-settings-open')
        panel = page.locator('#flight-settings')
        for name, value in [('controls', 'keyboard'), ('view', 'chase'), ('preset', 'high'),
                            ('resolution', 'full'), ('detail', '1'), ('weather', 'golden_clear'),
                            ('timeRate', '0')]:
            panel.locator(f'[name={name}]').select_option(value)
        panel.locator('[name=minutes]').fill('840')
        panel.locator('[name=windSpeed]').press('Home')
        expect(panel.locator('#fs-clock')).to_have_text('14:00')
        panel.locator('button[type=submit]').click()
        expect(panel).to_be_hidden()
        page.click('[data-sortie=tasman]')
        page.select_option('#nz-plane', plane)
        page.select_option('#nz-start', start)
        page.click('#btn-run')
        expect(page.locator('.flight-map-bar span').first).to_have_text('TASMAN')
        pill = page.locator('#hud-mission-pill')
        expect(pill).to_contain_text('14:00')
        expect(pill).to_contain_text('C172' if plane == 'cessna' else 'MITCHELL')
        if start == 'runway':
            expect(page.locator('#run-guide')).to_contain_text('RWY 02')
        else:
            expect(page.locator('#run-guide')).to_contain_text('KM /')
        if plane == 'mitchell':
            gear = page.locator('#btn-hud-gear')
            expect(gear).to_have_attribute('data-state', 'DOWN' if start == 'runway' else 'UP')
            if start == 'runway':
                expect(gear).to_be_disabled()
            else:
                expect(gear).to_be_enabled()
        canvas = page.locator('#game-canvas')
        renderer = canvas.evaluate("""canvas => {
            const gl = canvas.getContext('webgl2');
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
        print(browser.version, renderer, flush=True)
        page.mouse.move(640, 360)
        for view in ('chase', 'fpv'):
            if view == 'fpv':
                page.keyboard.press('v')
            expect(page.locator('#btn-hud-cam')).to_contain_text(view.upper())
            page.evaluate("""async () => {
                await document.fonts.ready;
                for (let i = 0; i < 24; i++) await new Promise(requestAnimationFrame);
            }""")
            expect(page.locator('#hud-end-modal')).to_be_hidden()
            path = shots / f'{label}-tasman-{start}-{plane}-{view}.png'
            frame = page.screenshot(path=path)
            check_image(page, frame, path)
            assert not errors, errors
            print(path, 'buffer', canvas.evaluate('el => [el.width, el.height]'), flush=True)
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
    try:
        capture(browser, 'mitchell', 'runway')
        capture(browser, 'cessna', 'air')
        capture(browser, 'mitchell', 'abel')
    finally:
        browser.close()
