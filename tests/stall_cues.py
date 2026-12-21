"""Hosted Edge: exercise the Mustang's stall cue and bidirectional pitch assist."""
import os
from pathlib import Path

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=20000)


def check(browser, phone):
    device = 'touch' if phone else 'keyboard'
    page = browser.new_page(
        viewport=dict(width=915, height=360) if phone else dict(width=1280, height=720),
        is_mobile=phone, has_touch=phone, device_scale_factor=3.5 if phone else 1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    settings = page.locator('#flight-settings')
    limiter = settings.locator('[name=fighterPullLimiter]')
    camera = page.locator('#btn-hud-cam')
    cue = page.locator('#stall-cue')
    press = page.tap if phone else page.click

    def fly(assisted):
        choose_sortie(page, 'free', touch=phone)
        page.select_option('#pacific-plane', 'mustang')
        press('#btn-run')
        expect(camera).to_be_visible(timeout=45000)
        expect(camera).to_contain_text('CHASE')
        if phone:
            camera.tap()
        else:
            page.mouse.move(640, 360)
            page.keyboard.press('v')
        expect(camera).to_contain_text('FPV')
        expect(cue).to_be_hidden()
        # A short caution may come and go between Playwright polls. Record
        # what was actually displayed, without altering the simulation.
        cue.evaluate("""el => {
            window.stallHistory = [];
            new MutationObserver(() => {
                if (el.hidden) return;
                const box = el.getBoundingClientRect();
                window.stallHistory.push({
                    level:el.dataset.level, text:el.textContent,
                    visible:el.checkVisibility() && box.width>0 && box.height>0 &&
                        box.left>=0 && box.right<=innerWidth && box.top>=0 && box.bottom<=innerHeight
                });
            }).observe(el,{attributes:true,attributeFilter:['data-level']});
        }""")
        if phone:
            stick = page.locator('#touch-stick')
            expect(stick).to_be_in_viewport(ratio=.99)
            box = stick.bounding_box()
            finger = dict(id=1, x=box['x'] + box['width']/2, y=box['y'] + .9*box['height'])
            session = page.context.new_cdp_session(page)
            session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[finger]))
        else:
            page.keyboard.down('s')
        try:
            target = 'limit' if assisted else 'critical'
            page.wait_for_function('level => window.stallHistory.some(s => s.level===level)',
                                   arg=target, timeout=15000)
            if assisted:
                # Sustain the pull past the normal onset of the stall.
                page.wait_for_timeout(2000)
            expect(camera).to_contain_text('FPV')
            page.screenshot(path=shots / f'stall-{device}-{target}.jpg', scale='css', quality=90)
        finally:
            if phone:
                session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
                session.detach()
            else:
                page.keyboard.up('s')
        expect(cue).to_be_hidden()
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        states = page.evaluate('window.stallHistory')
        levels = [s['level'] for s in states]
        labels = {'limit':'PULL LIMIT', 'caution':'EASE BACK PRESSURE', 'critical':'STALL · EASE BACK PRESSURE'}
        assert all(s['visible'] and s['text']==labels[s['level']] for s in states), states
        if assisted:
            assert 'limit' in levels and 'critical' not in levels, states
        else:
            assert 'limit' not in levels and levels.index('caution') < levels.index('critical'), states
        print(device, 'assisted' if assisted else 'manual', levels, 'cleared after release')

    try:
        page.goto(os.environ['GAME_URL'])
        press('#flight-settings-open')
        expect(limiter).to_be_checked()
        limiter.uncheck()
        press('#fs-close')
        press('#flight-settings-open')
        expect(limiter).to_be_checked()
        limiter.uncheck()
        page.select_option('[name=controls]', 'touch' if phone else 'keyboard')
        press('#flight-settings button[type=submit]')
        page.reload()
        press('#flight-settings-open')
        expect(limiter).not_to_be_checked()
        press('#fs-close')
        fly(False)
        page.reload()
        press('#flight-settings-open')
        limiter.check()
        press('#flight-settings button[type=submit]')
        expect(settings).to_be_hidden()
        page.reload()
        press('#flight-settings-open')
        expect(limiter).to_be_checked()
        press('#fs-close')
        fly(True)
        page.reload()
        press('#flight-settings-open')
        press('#fs-reset')
        expect(settings).to_be_hidden()
        page.reload()
        press('#flight-settings-open')
        expect(limiter).to_be_checked()
        assert not errors, errors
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
