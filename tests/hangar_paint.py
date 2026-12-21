"""Run python tests/hangar_paint.py against dist. GALLERY_LABEL tags captures."""
from base64 import b64encode
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted, pilot
from flight_menu import choose_sortie


def orange(page, path):
    # Measure the rendered airframe, excluding header, footer and corner HUD.
    # A stale WebGL frame must not pass just because the paint name changed.
    page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))')
    image = page.screenshot(path=path, scale='css')
    return page.evaluate("""async src => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 480; canvas.height = 270;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, 480, 270);
        const pixels = ctx.getImageData(90, 60, 300, 150).data;
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
            if (r > 80 && r > g + 38 && g > b + 10) count++;
        }
        return count;
    }""", b64encode(image).decode('ascii'))


def check(browser, url, prefix, phone):
    page = browser.new_page(viewport=dict(width=915, height=360) if phone else dict(width=1280, height=720),
                            is_mobile=phone, has_touch=phone, device_scale_factor=3.5 if phone else 1)
    page.add_init_script(pilot)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text[:400]) if 'Shader Error' in msg.text else None)
    page.on('websocket', lambda ws: errors.append(ws.url))
    apply = page.locator('#hangar-apply')
    name = page.locator('#hangar-name')
    models = {'catalina', 'cessna', 'spitfire', 'corsair', 'zero', 'mustang', 'mitchell'}

    def press(selector):
        button = page.locator(selector)
        if phone:
            button.tap()
        else:
            button.click()

    def saved():
        return page.evaluate("localStorage.getItem('mayday.livery.v1') || 'stock'")

    def paint(color, action):
        expect(page.locator('#hangar-status')).to_be_hidden()
        expect(page.locator('#hangar-paint')).to_have_text(color)
        expect(apply).to_have_text(action)
        expect(page.locator('#hangar-paint-next')).to_be_in_viewport(ratio=.98)
        expect(apply).to_be_in_viewport(ratio=.98)
        if action == 'Apply':
            expect(apply).to_be_enabled()
            status = 'Preview'
        else:
            expect(apply).to_be_disabled()
            status = 'Equipped' if action == 'Equipped' else 'Locked until ' + action
        expect(page.locator('#hangar-paint-state')).to_contain_text(f'{color} · {status}')

    def open_hangar(equipped):
        press('#btn-hangar')
        canvas = page.locator('#hangar-stage canvas')
        expect(canvas).to_be_visible()
        renderer = canvas.evaluate("""el => {
            const gl = el.getContext('webgl2'), ext = gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
        paint(equipped, 'Equipped')

    def fleet(color, action):
        counts = {}
        for _ in models:
            paint(color, action)
            model = name.inner_text().strip().lower()
            assert model in models and model not in counts, (model, counts)
            counts[model] = orange(page, f'{prefix}-{model}-{color}.png')
            assert saved() == 'stock', 'Browsing changed the saved paint'
            press('#hangar-next')
        assert counts.keys() == models, counts
        return counts

    def battle(color):
        choose_sortie(page, 'dogfight', touch=phone)
        page.select_option('#fight-rules', 'arena')
        page.select_option('#bot-enemies', '1')
        page.select_option('#enemy-skill', 'cadet')
        press('#btn-run')
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        expect(page.locator('#arena-kit-current')).to_contain_text('Catalina')
        expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
        expect(page.locator('#hud-alt')).to_be_visible()
        return orange(page, f'{prefix}-arena-{color}.png')

    try:
        page.goto(url)
        initial = battle('Stock')
        page.reload()
        open_hangar('Stock')
        stock = fleet('Stock', 'Equipped')
        press('#hangar-paint-next')
        rescue = fleet('Rescue', 'Apply')
        for model in models:
            assert rescue[model] > stock[model] + 30, (model, stock, rescue)
        press('#hangar-apply')
        paint('Rescue', 'Equipped')
        for color, action in [('Lagoon', '30 XP'), ('Night', '120 XP'), ('Stock', 'Apply')]:
            press('#hangar-paint-next')
            paint(color, action)
            assert saved() == 'rescue'
            page.screenshot(path=f'{prefix}-preview-{color}.png', scale='css')
        press('#hangar-close')
        page.reload()
        open_hangar('Rescue')
        press('#hangar-close')
        painted = battle('Rescue')
        assert painted > initial + 30, ('Solo arena did not show Rescue', initial, painted)
        page.reload()

        # Cross both thresholds using the isolated test profile's real logbook.
        for xp, current, target, threshold in [(29, 'Rescue', 'Lagoon', 30), (30, 'Rescue', 'Lagoon', 30),
                                               (119, 'Lagoon', 'Night', 120), (120, 'Lagoon', 'Night', 120)]:
            page.evaluate("""xp => localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
                aircraft:'Mustang', mode:'Free Flight', at:Date.now(), result:'Victory',
                score:0, seconds:xp*10, kills:0, assists:0, deaths:0, rescued:0
            }]))""", xp)
            page.reload()
            open_hangar(current)
            press('#hangar-paint-next')
            if xp < threshold:
                paint(target, f'{threshold} XP')
                assert saved() == current.lower()
            else:
                paint(target, 'Apply')
                press('#hangar-apply')
                paint(target, 'Equipped')
                assert saved() == target.lower()
                page.screenshot(path=f'{prefix}-equipped-{target}.png', scale='css')
            press('#hangar-close')
        assert not errors, errors
        print(prefix, 'fleet', stock, rescue, 'arena orange pixels', initial, painted, flush=True)
    except Exception:
        print(prefix, errors, flush=True)
        page.screenshot(path=f'{prefix}-failure.png', scale='css', timeout=5000)
        raise
    finally:
        page.close()


if __name__ == '__main__':
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid gallery label')
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    expect.set_options(timeout=30000)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            for phone in [False, True]:
                device = 'phone' if phone else 'desktop'
                check(browser, url, shots / f'{label}-hangar-paint-{device}', phone)
        finally:
            browser.close()
