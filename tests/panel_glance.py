"""Exercise the FPV panel glance with real key and touch events on a hosted build."""
from base64 import b64encode
import os
from pathlib import Path

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=20000)


def check(browser, phone):
    aircraft = 'mustang' if phone else 'catalina'
    page = browser.new_page(
        viewport=dict(width=915, height=360) if phone else dict(width=1280, height=720),
        is_mobile=phone, has_touch=phone, device_scale_factor=3.5 if phone else 1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    camera = page.locator('#btn-hud-cam')
    glance = page.locator('#btn-panel-glance')

    def capture(state):
        # Let the head-look spring settle before comparing cabin geometry.
        page.wait_for_timeout(750)
        expect(camera).to_contain_text('FPV')
        image = page.screenshot(path=shots / f'panel-{aircraft}-{state}.jpg', scale='css', quality=90)
        return b64encode(image).decode('ascii')

    try:
        page.goto(os.environ['GAME_URL'])
        choose_sortie(page, 'free')
        page.select_option('#pacific-plane', aircraft)
        page.click('#btn-run')
        expect(camera).to_contain_text('CHASE')
        expect(glance).to_be_hidden()
        if phone:
            camera.tap()
        else:
            page.mouse.move(640, 360)
            page.keyboard.press('v')
        expect(camera).to_contain_text('FPV')
        expect(glance).to_be_in_viewport(ratio=.98)
        forward = capture('forward')
        if phone:
            session = page.context.new_cdp_session(page)
            box = glance.bounding_box()
            finger = dict(id=1, x=box['x'] + box['width']/2, y=box['y'] + box['height']/2)

            def touch(kind):
                points = [finger] if kind == 'touchStart' else []
                session.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=points))

            touch('touchStart')
            try:
                expect(glance).to_have_attribute('aria-pressed', 'true')
                down = capture('down')
            finally:
                touch('touchCancel')
            expect(glance).to_have_attribute('aria-pressed', 'false')
            returned = capture('cancelled')
            touch('touchStart')
            try:
                expect(glance).to_have_attribute('aria-pressed', 'true')
            finally:
                touch('touchEnd')
                session.detach()
        else:
            page.keyboard.down('End')
            try:
                expect(glance).to_have_attribute('aria-pressed', 'true')
                down = capture('down')
            finally:
                page.keyboard.up('End')
            expect(glance).to_have_attribute('aria-pressed', 'false')
            returned = capture('released')
            page.keyboard.down('End')
            try:
                expect(glance).to_have_attribute('aria-pressed', 'true')
                page.evaluate("window.dispatchEvent(new Event('blur'))")
                expect(glance).to_have_attribute('aria-pressed', 'false')
            finally:
                page.keyboard.up('End')

        expect(glance).to_have_attribute('aria-pressed', 'false')
        # Compare the central cockpit crop, excluding the button and thumb controls.
        # A changing aria-pressed label alone must not pass this test.
        held_delta, returned_delta = page.evaluate("""async frames => {
            const canvas = document.createElement('canvas');
            canvas.width = 120; canvas.height = 60;
            const ctx = canvas.getContext('2d', {willReadFrequently: true});
            const samples = [];
            for (const frame of frames) {
                const image = new Image();
                image.src = 'data:image/jpeg;base64,' + frame;
                await image.decode();
                const {width:w, height:h} = image;
                ctx.drawImage(image, .3*w, .46*h, .4*w, .42*h, 0, 0, 120, 60);
                samples.push(ctx.getImageData(0, 0, 120, 60).data);
            }
            return samples.slice(1).map(data => {
                let sum = 0;
                for (let i=1; i<data.length; i+=4) sum += Math.abs(data[i]-samples[0][i]);
                return sum / (120*60);
            });
        }""", [forward, down, returned])
        assert held_delta > 8 and returned_delta < .7*held_delta, (aircraft, held_delta, returned_delta)
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        assert not errors, errors
        print(aircraft, 'panel glance returned to forward view', round(held_delta, 1), round(returned_delta, 1))
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        check(browser, False)
        check(browser, True)
    finally:
        browser.close()
