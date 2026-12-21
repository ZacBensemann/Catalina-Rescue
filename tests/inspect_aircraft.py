"""Compare banked exteriors on local D3D11 builds with GALLERY_LABEL=before / after."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use a local hosted game on 127.0.0.1')
label = os.getenv('GALLERY_LABEL', 'gallery')
if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
    raise ValueError('Invalid GALLERY_LABEL')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def capture(browser, model):
    # A new profile keeps livery, assists, starting pose and controls consistent.
    page = browser.new_page(viewport={'width': 1600, 'height': 1000}, device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text[:600])
            if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
    try:
        page.goto(url)
        page.click('#flight-settings-open')
        settings = page.locator('#flight-settings')
        for name, value in [('controls', 'keyboard'), ('view', 'chase'), ('preset', 'high'),
                            ('resolution', 'full'), ('detail', '1'), ('side', 'off'),
                            ('weather', 'golden_clear'), ('timeRate', '0')]:
            settings.locator(f'[name={name}]').select_option(value)
        settings.locator('[name=minutes]').fill('930')
        expect(settings.locator('#fs-clock')).to_have_text('15:30')
        settings.locator('[name=windSpeed]').press('Home')
        settings.locator('button[type=submit]').click()
        choose_sortie(page, 'free')
        page.select_option('#pacific-map', 'lagoon')
        page.select_option('#pacific-plane', model)
        page.select_option('#naval-count', '0')
        page.click('#btn-run')
        expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
        expect(page.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
        expect(page.locator('#hud-fps')).to_contain_text('MANUAL')
        page.keyboard.press('b')
        expect(page.locator('#hud-fps')).to_contain_text('ASSIST')
        page.mouse.move(800, 500)
        canvas = page.locator('#game-canvas')
        renderer = canvas.evaluate("""canvas => {
            const gl = canvas.getContext('webgl2');
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer

        # Level chase keeps the horizon steady while B assist holds a bank
        # toward the afternoon sun. Match the simulation's 50 ms frame cap
        # so shader warm-up and slower GPUs don't shorten the manoeuvre.
        page.keyboard.down('ArrowLeft')
        try:
            page.evaluate("""async () => {
                let last = await new Promise(requestAnimationFrame);
                for (let elapsed=0; elapsed<2300;) {
                    const now = await new Promise(requestAnimationFrame);
                    if (document.hidden) throw Error('Lost foreground during aircraft capture');
                    elapsed += Math.min(50, now-last);
                    last = now;
                }
            }""")
            expect(page.locator('#hud-end-modal')).to_be_hidden()
            size = canvas.evaluate('el => [el.width, el.height]')
            assert size == [1600, 1000], size
            path = shots / f'{label}-inspect-{model}.png'
            # Screenshot-only mask leaves the live viewport and WebGL scene untouched.
            page.screenshot(path=path, style='#hud-root { opacity: 0 !important }')
            print(path, renderer, size, page.locator('#run-guide').text_content(), flush=True)
            assert not errors, errors
        finally:
            page.keyboard.up('ArrowLeft')
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
    try:
        for aircraft in ('corsair', 'catalina', 'mitchell', 'zero'):
            capture(browser, aircraft)
    finally:
        browser.close()
