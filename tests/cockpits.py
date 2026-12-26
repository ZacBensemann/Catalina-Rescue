"""Set COCKPIT_CONTROLS=1 for pilot control and side views, COCKPIT_NIGHT=1 for midnight."""
from base64 import b64encode
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run python -u tests/hosted.py --only cockpits')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
night = os.getenv('COCKPIT_NIGHT') == '1'
controls = os.getenv('COCKPIT_CONTROLS') == '1'
expect.set_options(timeout=30000)


def inspect_controls(page, name):
    # Use the standard gamepad's right stick to look down at the pedals and yoke.
    page.evaluate("""() => {
        window.pad = {id:'Xbox Wireless Controller', index:0, connected:true,
            mapping:'standard', axes:[0,0,0,1],
            buttons:Array.from({length:17}, () => ({value:0, pressed:false}))};
        Object.defineProperty(navigator, 'getGamepads', {value:() => [window.pad]});
    }""")
    pilot = page.locator('#fpv-pilot-val')
    expect(pilot).to_have_text(re.compile('xbox|gamepad', re.I))
    page.wait_for_timeout(950)
    neutral = page.screenshot(path=shots / f'cockpit-{name}-controls.jpg', quality=94)
    page.evaluate('window.pad.axes[0] = 1')
    try:
        page.wait_for_timeout(220)
        moved = page.screenshot(path=shots / f'cockpit-{name}-bank.jpg', quality=94)
    finally:
        page.evaluate('window.pad.axes[0] = 0')
    # Compare the central lower panel away from the horizon and the HUD. This
    # detects frozen views; use the paired captures to inspect individual pivots.
    changed = page.evaluate("""async images => {
        const canvas = document.createElement('canvas');
        canvas.width = 340; canvas.height = 230;
        const ctx = canvas.getContext('2d', {willReadFrequently:true});
        const frames = [];
        for (const data of images) {
            const img = new Image();
            img.src = 'data:image/jpeg;base64,' + data;
            await img.decode();
            ctx.drawImage(img, -470, -405);
            frames.push(ctx.getImageData(0, 0, 340, 230).data);
        }
        let pixels = 0;
        for(let i=0; i<frames[0].length; i+=4)
            if(Math.abs(frames[0][i+1]-frames[1][i+1]) > 20) pixels++;
        return pixels;
    }""", [b64encode(frame).decode('ascii') for frame in (neutral, moved)])
    assert changed > 50, (name, 'lower cockpit appeared static', changed)

    # The Logitech POV hat supplies horizontal free-look on axis 9.
    page.evaluate("""() => {
        Object.assign(window.pad, {id:'Logitech Extreme 3D Pro', mapping:'',
            axes:[0,0,0,0,0,0,-.6,0,0,5/7]});
    }""")
    expect(pilot).to_have_text('3D PRO')
    for direction, hat in [('left', 5/7), ('right', -3/7)]:
        page.evaluate('value => window.pad.axes[9] = value', hat)
        page.wait_for_timeout(1050)
        page.screenshot(path=shots / f'cockpit-{name}-{direction}.jpg', quality=90)
    expect(page.locator('#btn-hud-cam')).to_contain_text('FPV')
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    print(name, 'controller sweeps captured, changed lower-panel pixels', changed)


def check(browser, aircraft, phone=False):
    viewport = dict(width=915, height=360) if phone else dict(width=1280, height=720)
    page = browser.new_page(viewport=viewport, is_mobile=phone, has_touch=phone,
                            device_scale_factor=3.5 if phone else 1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error'
            and ('WebGL' in msg.text or 'Shader Error' in msg.text) else None)
    name = aircraft + ('-phone' if phone else '') + ('-night' if night else '')
    try:
        page.goto(url)
        tasman = aircraft == 'cessna'
        choose_sortie(page, 'tasman' if tasman else 'free')
        selector = page.locator('#nz-plane' if tasman else '#pacific-plane')
        selector.select_option(aircraft)
        expect(selector).to_have_value(aircraft)
        if tasman:
            page.select_option('#nz-start', 'air')
        page.click('#btn-run')
        button = page.locator('#btn-hud-cam')
        expect(button).to_be_visible()
        expect(button).to_contain_text('CHASE')
        if night:
            page.click('#btn-hud-settings')
            settings = page.locator('#flight-settings')
            settings.locator('[name=timeRate]').select_option('0')
            settings.locator('[name=minutes]').press('Home')
            expect(settings.locator('#fs-clock')).to_have_text('00:00')
            settings.locator('button[type=submit]').click()
            expect(settings).to_be_hidden()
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
                    for control in ('#touch-stick', '#touch-flaps') + (() if tasman else ('#touch-fire',)):
                        locator = page.locator(control)
                        expect(locator).to_be_in_viewport(ratio=.99)
                        locator.tap(trial=True)
                page.screenshot(path=shots / f'cockpit-{name}.jpg', quality=90)
        if controls and not phone:
            inspect_controls(page, name)
        assert not page.evaluate("document.querySelector('#game-canvas').getContext('webgl2').isContextLost()")
        assert not errors, (name, errors)
        print(name, 'camera cycle and return to cockpit passed', flush=True)
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        if os.getenv('TASMAN_DETAIL')=='1':
            for model in ('cessna','spitfire'):
                check(browser,model)
                check(browser,model,phone=True)
        else:
            models = ('mustang', 'mitchell') if night else (
                'catalina', 'spitfire', 'corsair', 'zero', 'mustang', 'mitchell', 'cessna')
            for model in models:
                check(browser, model)
            check(browser, 'mustang', phone=True)
            if night:
                check(browser, 'mitchell', phone=True)
    finally:
        browser.close()
