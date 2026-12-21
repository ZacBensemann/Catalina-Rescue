"""Verify that the camera responds once while a second thumb steers."""
import os
from pathlib import Path

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=15000)


def finger(control, number, fraction=.5):
    expect(control).to_be_in_viewport(ratio=.99)
    box = control.bounding_box()
    return dict(id=number, x=box['x'] + box['width'] * fraction,
                y=box['y'] + box['height'] * .5)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=915, height=360), is_mobile=True,
                                has_touch=True, device_scale_factor=3.5)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(os.environ['GAME_URL'])
        choose_sortie(page, 'free', touch=True)
        page.select_option('#pacific-plane', 'catalina')
        page.tap('#btn-run')
        camera = page.locator('#btn-hud-cam')
        stick = page.locator('#touch-stick')
        knob = stick.locator('i')
        expect(camera).to_have_text('CHASE')
        camera.evaluate("""button => {
            window.viewLabels = [button.textContent];
            new MutationObserver(() => {
                if (button.textContent !== window.viewLabels.at(-1))
                    window.viewLabels.push(button.textContent);
            }).observe(button, {subtree:true, characterData:true, childList:true});
        }""")

        session = page.context.new_cdp_session(page)
        steer = finger(stick, 1, .65)
        switch = finger(camera, 2)
        session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[steer]))
        try:
            page.wait_for_function("document.querySelector('#touch-stick i').style.transform !== ''")
            held = knob.evaluate('el => el.getBoundingClientRect().x')
            session.send('Input.dispatchTouchEvent', dict(type='touchStart',
                         touchPoints=[steer, switch]))
            # The camera must change on press, before either finger lifts.
            expect(camera).to_have_text('FPV')
            expect(camera).to_have_accessible_name('Change camera, current view FPV')
            assert abs(knob.evaluate('el => el.getBoundingClientRect().x') - held) < 1
            session.send('Input.dispatchTouchEvent', dict(type='touchMove',
                         touchPoints=[finger(stick, 1, .35), switch]))
            page.wait_for_function("""x =>
                document.querySelector('#touch-stick i').getBoundingClientRect().x < x - 10
            """, arg=held)
            page.screenshot(path=shots / 'view-touch-steering.jpg', scale='css')
        finally:
            session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
            session.detach()
        page.wait_for_function("document.querySelector('#touch-stick i').style.transform === ''")
        expect(camera).to_have_text('FPV')

        # A primary tap may generate a compatibility click on release.
        camera.tap()
        expect(camera).to_have_text('BLISTER')
        page.wait_for_timeout(400)
        labels = page.evaluate('window.viewLabels')
        assert labels == ['CHASE', 'FPV', 'BLISTER'], labels
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        assert not errors, errors
        print('Camera advanced once per press with two fingers and one, steering remained responsive')
    finally:
        browser.close()
