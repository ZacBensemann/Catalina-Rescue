"""python -u tests/highland_gallery.py on a local build. GALLERY_LABEL tags each run."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from crash_gallery import hosted
from airfield_gallery import assert_live, advance
from flight_menu import choose_sortie


def gallery(browser, url, label, region, name):
    page = browser.new_page(viewport=dict(width=1440, height=810), device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text[:400])
            if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
    prefix = f'screenshots/{label}-{region}'
    try:
        page.goto(url)
        page.click('#flight-settings-open')
        panel = page.locator('#flight-settings')
        for key, value in [('controls','keyboard'), ('view','chase'), ('preset','high'),
                           ('resolution','full'), ('detail','1'), ('weather','golden_clear'),
                           ('timeRate','0')]:
            panel.locator(f'[name={key}]').select_option(value)
        panel.locator('[name=minutes]').fill('900')
        panel.locator('[name=windSpeed]').press('Home')
        panel.locator('button[type=submit]').click()
        choose_sortie(page, 'free')
        page.select_option('#pacific-map', region)
        page.select_option('#pacific-plane', 'corsair')
        page.select_option('#naval-count', '0')
        expect(page.locator('#pacific-map option:checked')).to_have_text(name)
        expect(page.locator('#lobby-root')).to_have_attribute('data-map', region)
        page.evaluate("""async () => {
            await document.fonts.ready;
            const bg=getComputedStyle(document.querySelector('#lobby-root')).backgroundImage;
            const image=new Image();
            image.src=bg.split('url("')[1].split('")')[0];
            await image.decode();
        }""")
        page.screenshot(path=prefix+'-dispatch.png')
        page.click('#btn-run')
        camera = page.locator('#btn-hud-cam')
        expect(camera).to_contain_text('CHASE')
        expect(page.locator('#run-guide')).to_contain_text(name.upper())
        bar = page.locator('.flight-map-bar')
        expect(bar.locator('span').first).to_have_text(region.upper())
        expect(bar.locator('span').last).to_have_text('8 km')
        page.mouse.move(720, 405)
        renderer = page.locator('#game-canvas').evaluate("""canvas=>{
            const gl=canvas.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
        assert not any(s in renderer.lower() for s in ('swiftshader','warp','basic render')), renderer
        print(prefix, renderer, flush=True)
        for scene in ('chase', 'chart', 'fpv'):
            if scene=='chart':
                page.keyboard.press('n')
                expect(page.locator('.flight-map.expanded')).to_be_visible()
                bar.locator('[aria-label="Zoom out"]').click()
                expect(bar.locator('span').last).to_have_text('16 km')
            if scene=='fpv':
                page.keyboard.press('n')
                expect(page.locator('.flight-map.expanded')).to_have_count(0)
                page.mouse.move(720, 405)
                page.keyboard.press('v')
                expect(camera).to_contain_text('FPV')
            advance(page, 700)
            assert_live(page, scene)
            page.screenshot(path=f'{prefix}-{scene}.png')
            assert_live(page, scene)
            assert not errors, errors
            print(prefix, scene, page.locator('#hud-alt').text_content(), 'm', flush=True)
    finally:
        page.close()


if __name__ == '__main__':
    label = os.getenv('GALLERY_LABEL','gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid GALLERY_LABEL')
    Path('screenshots').mkdir(exist_ok=True)
    expect.set_options(timeout=30000)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio','--enable-gpu','--use-angle=d3d11'])
        try:
            for region, name in [('fjord','Fjord Run'), ('rift','Rift Valley')]:
                gallery(browser, url, label, region, name)
        finally:
            browser.close()
