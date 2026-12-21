"""python -u tests/airfield_gallery.py on a local build or GAME_URL.

Tasman runway, taxi, apron and final approach. GALLERY_LABEL tags each run.
Use --desktop-only for a quick comparison or --day-only to skip night.
"""
import argparse
from base64 import b64decode
from contextlib import contextmanager
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted
from flight_menu import choose_sortie


@contextmanager
def hold(page, phone, key, action):
    if phone:
        button = page.locator(f'#touch-power [data-input={action}]')
        expect(button).to_be_in_viewport(ratio=.98)
        b = button.bounding_box()
        pt = dict(id=1, x=b['x']+b['width']/2, y=b['y']+b['height']/2)
        session = page.context.new_cdp_session(page)
        session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[pt]))
    else:
        page.keyboard.down(key)
    try:
        yield
    finally:
        if phone:
            session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
            session.detach()
        else:
            page.keyboard.up(key)


def launch(page, phone, approach, night=False):
    page.click('#flight-settings-open')
    panel = page.locator('#flight-settings')
    for name, value in [('controls', 'touch' if phone else 'keyboard'), ('view', 'chase'),
                        ('preset', 'high'), ('resolution', 'full'), ('detail', '1'),
                        ('shadows', 'on'), ('weather', 'golden_clear'), ('timeRate', '0')]:
        panel.locator(f'[name={name}]').select_option(value)
    panel.locator('[name=windSpeed]').press('Home')
    panel.locator('[name=minutes]').fill('0' if night else '840')
    clock = '00:00' if night else '14:00'
    expect(panel.locator('#fs-clock')).to_have_text(clock)
    panel.locator('button[type=submit]').click()
    expect(panel).to_be_hidden()
    choose_sortie(page, 'tasman')
    page.select_option('#nz-plane', 'mitchell' if approach else 'corsair')
    page.select_option('#nz-start', 'air' if approach else 'runway')
    page.click('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text(clock)
    expect(page.locator('#run-guide')).to_contain_text('NZMK' if approach else 'RWY 02')
    expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
    renderer = page.locator('#game-canvas').evaluate("""canvas=>{
        const gl=canvas.getContext('webgl2'), ext=gl.getExtension('WEBGL_debug_renderer_info');
        return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    }""")
    assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
    assert not any(s in renderer.lower() for s in ('swiftshader', 'warp', 'basic render')), renderer
    if not approach:
        print(renderer, flush=True)
    page.evaluate("""async () => {
        await document.fonts.ready;
        for(let i=0;i<16;i++)await new Promise(requestAnimationFrame);
    }""")


def assert_live(page, scene):
    # Replay hides the HUD but leaves its last gear and speed values intact.
    # Check immediately, before a later debrief can replace the impact banner.
    fate = page.locator('#duel-fate').text_content()
    assert not fate, (scene, fate)
    assert page.locator('#btn-hud-cam').is_visible(), (scene, 'lost flight HUD')
    assert not page.locator('#hud-end-modal').is_visible(), (scene, 'flight ended')


def advance(page, milliseconds):
    # Match the simulation's step ceiling on slow renderers.
    page.evaluate("""async duration => {
        let elapsed=0, last=await new Promise(requestAnimationFrame);
        while(elapsed<duration){
            const now=await new Promise(requestAnimationFrame);
            elapsed+=Math.min(50,now-last); last=now;
        }
    }""", milliseconds)


def capture(page, prefix, scene, airborne=False):
    assert_live(page, scene)
    gear = page.locator('#btn-hud-gear')
    expect(gear).to_have_attribute('data-state', 'DOWN')
    if airborne:
        expect(gear).to_be_enabled()
    else:
        expect(gear).to_be_disabled()
    # The mobile HUD can cover the wheels. Also save a clean frame of the
    # actual game canvas in the same view without changing in-game settings.
    report = page.evaluate("""async () => {
        const canvas=document.querySelector('#game-canvas');
        const clean=document.createElement('canvas');
        clean.width=innerWidth; clean.height=innerHeight;
        const ctx=clean.getContext('2d');
        await new Promise(requestAnimationFrame);
        const fate=document.querySelector('#duel-fate').textContent;
        if(fate)throw Error(fate);
        ctx.drawImage(canvas,0,0,clean.width,clean.height);
        const pixels=ctx.getImageData(0,0,clean.width,clean.height).data;
        let low=255, high=0;
        for(let i=1;i<pixels.length;i+=44){
            low=Math.min(low,pixels[i]); high=Math.max(high,pixels[i]);
        }
        const read=id=>parseFloat(document.getElementById(id).textContent);
        return {png:clean.toDataURL().split(',')[1], range:high-low,
                kt:read('hud-speed'), altitude:read('hud-alt'), buffer:[canvas.width,canvas.height]};
    }""")
    path = f'{prefix}-{scene}'
    Path(path+'.png').write_bytes(b64decode(report.pop('png')))
    page.screenshot(path=path+'-hud.png', scale='css')
    assert_live(page, scene)
    print(path, report, flush=True)
    assert report['range'] > 8, ('blank view', scene)
    assert (report['altitude'] > 70 if airborne else report['altitude'] < 10), report
    return report['kt']


def gallery(browser, url, prefix, phone, night):
    page = browser.new_page(viewport=dict(width=915, height=360) if phone else dict(width=1280, height=720),
                            is_mobile=phone, has_touch=phone, device_scale_factor=3.5 if phone else 1)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('console', lambda msg: errors.append(msg.text[:400])
            if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
    try:
        page.goto(url)
        launch(page, phone, False)
        assert capture(page, prefix, 'runway-corsair') < 8
        with hold(page, phone, 'Shift', 'add'):
            page.wait_for_function("parseFloat(document.querySelector('#hud-thr').textContent)>=60")
        page.wait_for_function("Number(document.querySelector('#hud-speed').textContent)>=12")
        assert 10 <= capture(page, prefix, 'taxi-corsair') < 35
        # Roll along the seal first. Leaving it faster than 18 m/s causes
        # ground impact, so brake to 18 knots (~9 m/s) before turning east.
        page.wait_for_function("Number(document.querySelector('#hud-speed').textContent)>=41")
        with hold(page, phone, '-', 'reduce'):
            page.wait_for_function("parseFloat(document.querySelector('#hud-thr').textContent)<=1")
        advance(page, 2400)
        with hold(page, phone, 'x', 'ground'):
            page.wait_for_function("Number(document.querySelector('#hud-speed').textContent)<=18",
                                   timeout=8000)
        assert_live(page, 'before turn')
        with hold(page, phone, 'e', 'right'):
            advance(page, 1900)
        advance(page, 350)
        assert capture(page, prefix, 'hangars-corsair') <= 20
        for dark in ([False, True] if night else [False]):
            page.reload()
            launch(page, phone, True, dark)
            time = 'night' if dark else 'day'
            capture(page, prefix, f'approach-{time}-mitchell', airborne=True)
        assert not errors, errors
    except Exception:
        print(prefix, errors, flush=True)
        page.screenshot(path=f'{prefix}-failure.png', scale='css', timeout=5000)
        raise
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--desktop-only', action='store_true')
    parser.add_argument('--day-only', action='store_true')
    args = parser.parse_args()
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid gallery label')
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    expect.set_options(timeout=20000)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            for mobile in ([False] if args.desktop_only else [False, True]):
                device = 'phone' if mobile else 'desktop'
                gallery(browser, url, shots / f'{label}-airfield-{device}', mobile, not args.day_only)
        finally:
            browser.close()
