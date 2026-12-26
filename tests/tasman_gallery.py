"""Capture Tasman daylight views via tests/hosted.py --only tasman_gallery.

GALLERY_FRAMES=1 measures browser frame intervals on the C172 approach
instead of capturing screenshots. Run in isolation on the same renderer.
"""
from base64 import b64encode
import json
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only tasman_gallery')
alpine=os.getenv('GALLERY_QUEENSTOWN')=='1'
code='NZQN' if alpine else 'NZMK'
label = os.getenv('GALLERY_LABEL', 'gallery')
if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
    raise ValueError('Invalid gallery label')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def benchmark(page, canvas, renderer):
    camera = page.locator('#btn-hud-cam')
    expect(camera).to_contain_text('CHASE')
    expect(page.locator('#run-guide')).to_contain_text(code)
    page.evaluate('() => document.fonts.ready.then(() => true)')
    page.wait_for_timeout(3000)
    report = canvas.evaluate("""canvas => new Promise((resolve, reject) => {
        const guide = document.querySelector('#run-guide');
        const distance = () => Number(guide.textContent.match(/(?:NZMK|NZQN)\\s+([\\d.]+) KM/)?.[1]);
        const fromKm = distance(), gaps = [], sizes = {};
        const timeout = setTimeout(() => reject(Error('Tasman frame sampling stalled')), 30000);
        let start, last;
        function frame(now) {
            if (document.hidden || !canvas.isConnected) {
                clearTimeout(timeout);
                return reject(Error('Lost foreground Tasman flight'));
            }
            if (last === undefined) start = now;
            else {
                gaps.push(now-last);
                const size = canvas.width+'x'+canvas.height;
                sizes[size] = (sizes[size] || 0)+1;
            }
            last = now;
            if (now-start < 10000) return requestAnimationFrame(frame);
            clearTimeout(timeout);
            gaps.sort((a,b) => a-b);
            const round = n => Math.round(n*100)/100;
            const percentile = p => round(gaps[Math.ceil(gaps.length*p)-1]);
            resolve({
                fromKm, toKm:distance(), framesByBuffer:sizes,
                seconds:round((now-start)/1000), frames:gaps.length,
                averageFps:round(1000*gaps.length/(now-start)),
                medianMs:percentile(.5), p95Ms:percentile(.95), p99Ms:percentile(.99)
            });
        }
        requestAnimationFrame(frame);
    })""")
    expect(camera).to_contain_text('CHASE')
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    assert report['toKm'] < report['fromKm'], report
    report.update(renderer=renderer, label=label)
    print(code+' C172 approach rAF', json.dumps(report, sort_keys=True), flush=True)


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


def capture(browser, plane, start, measure=False):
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
        choose_sortie(page, 'queenstown' if alpine else 'tasman')
        page.select_option('#nz-plane', plane)
        page.select_option('#nz-start', start)
        page.click('#btn-run')
        expect(page.locator('.flight-map-bar span').first).to_have_text('NZQN' if alpine else 'TASMAN')
        pill = page.locator('#hud-mission-pill')
        expect(pill).to_contain_text('14:00')
        expect(pill).to_contain_text('C172' if plane == 'cessna' else 'MITCHELL')
        if start == 'runway':
            expect(page.locator('#run-guide')).to_contain_text('RWY 05' if alpine else 'RWY 02')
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
        if measure:
            benchmark(page, canvas, renderer)
            assert not errors, errors
            return
        for view in ('chase', 'fpv'):
            if view == 'fpv':
                page.keyboard.press('v')
            expect(page.locator('#btn-hud-cam')).to_contain_text(view.upper())
            page.evaluate("""async () => {
                await document.fonts.ready;
                for (let i = 0; i < 24; i++) await new Promise(requestAnimationFrame);
            }""")
            expect(page.locator('#hud-end-modal')).to_be_hidden()
            path = shots / f'{label}-{"queenstown" if alpine else "tasman"}-{start}-{plane}-{view}.png'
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
        if os.getenv('GALLERY_FRAMES') == '1':
            capture(browser, 'cessna', 'air', measure=True)
        else:
            capture(browser, 'mitchell', 'runway')
            capture(browser, 'cessna', 'air')
            capture(browser, 'mitchell', 'peaks' if alpine else 'abel')
    finally:
        browser.close()
