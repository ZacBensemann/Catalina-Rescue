"""Two independent Tasman pilots, then an AI launch recovery after the wing leaves.
Run python tests/hosted.py --only tasman_cover against a local hosted build.
"""
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from hosted_loadout import url

shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser):
    host = browser.new_page(viewport=dict(width=1280, height=720))
    wing = browser.new_page(viewport=dict(width=1440, height=900))
    errors = []
    for page in (host, wing):
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")

    raft = host.locator('#tasman-rescue')
    rescuer = wing.locator('#tasman-pilot')
    signal = host.locator('#raft-signal')
    clock = host.locator('#raft-clock')

    def capture(page, step):
        page.screenshot(path=shots / f'tasman-cover-{step}.jpg', quality=95, scale='css')

    try:
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        wing.goto(url + '/?crew=1&code=' + code.inner_text())
        wing.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        if host.locator('#group-multi').get_attribute('aria-expanded') != 'true':
            host.click('#group-multi')
        host.click('#list-multi [data-mode-choice=coop-tasman]')
        host.select_option('#nz-start', 'rescue')
        host.select_option('#nz-rescue-start', 'air')
        expect(host.locator('#nz-plane')).to_have_value('catalina')
        expect(wing.locator('[data-station=wingman]')).to_contain_text('Catalina rescuer')
        host.click('#btn-run')
        expect(raft).to_have_attribute('data-phase', 'signal', timeout=60000)
        expect(raft).to_have_attribute('data-rescuer', 'pilot')
        expect(rescuer).to_have_attribute('data-phase', 'signal')
        expect(rescuer).to_have_attribute('data-wet', 'false')
        expect(rescuer).to_be_in_viewport(ratio=.95)
        expect(wing.locator('#tasman-rescue')).to_be_hidden()
        expect(wing.locator('#hud-end-modal')).to_be_hidden()
        expect(signal).to_contain_text('Send SOS')

        # Verify a flying, controllable aircraft rather than a second raft or
        # a passive observer. Keep the flight near its initial cruise power.
        wing.bring_to_front()
        wing.mouse.move(720, 450)
        expect(wing.locator('#hud-alt')).to_be_visible()
        altitude = int(wing.locator('#hud-alt').inner_text().strip().rstrip('m'))
        assert altitude > 10, f'Expected an airborne rescuer, saw {altitude} m'
        throttle = wing.locator('#hud-thr')
        expect(throttle).to_be_visible()
        power = int(throttle.inner_text().strip().rstrip('%'))
        direction = 1 if power < 90 else -1
        key = 'ShiftLeft' if direction == 1 else 'ControlLeft'
        wing.keyboard.down(key)
        try:
            wing.wait_for_function("""([power, dir]) =>
              (parseInt(document.querySelector('#hud-thr').textContent) - power) * dir >= 3""",
              arg=[power, direction], timeout=8000)
        finally:
            wing.keyboard.up(key)
        print('Airborne rescuer', altitude, 'm, power', power, 'to', throttle.inner_text(), flush=True)

        host.bring_to_front()
        signal.click()
        expect(raft).to_have_attribute('data-phase', 'approach', timeout=8000)
        expect(rescuer).to_have_attribute('data-phase', 'approach', timeout=8000)
        expect(rescuer.locator('strong')).to_contain_text('Raft')
        expect(rescuer.locator('[role=status]')).to_contain_text(re.compile('Intercept|Land on water'))
        expect(signal).to_be_hidden()
        wing.bring_to_front()
        capture(wing, 'wing-airborne')
        print('Wing received SOS', rescuer.inner_text(), flush=True)
        wing.click('#btn-hud-lobby')
        expect(wing.locator('#pause-screen')).to_be_visible()
        wing.click('#pause-leave-match')
        expect(wing.locator('#group-solo')).to_be_visible()
        expect(rescuer).to_be_hidden()
        expect(wing.locator('#hud-root')).to_be_hidden()

        # The same SOS should bring the launch from 180 m. A second signal
        # must still wait until the boat reaches flare distance.
        host.bring_to_front()
        expect(raft).to_have_attribute('data-rescuer', 'boat')
        expect(raft).to_contain_text('Wait for the boat to reach 40 m.')
        expect(raft).to_have_attribute('data-phase', 'approach')
        expect(clock).to_have_text(re.compile(r'([1-9]|1[0-2]) s'))
        expect(signal).to_be_hidden()
        expect(host.locator('#hud-end-modal')).to_be_hidden()
        capture(host, 'boat-approach')
        expect(raft).to_have_attribute('data-phase', 'flare', timeout=90000)
        expect(signal).to_contain_text('Fire flare')
        signal.click()
        expect(raft).to_have_attribute('data-phase', 'pickup', timeout=8000)
        expect(signal).to_be_hidden()
        expect(host.locator('#end-title')).to_have_text('Crew rescued', timeout=60000)
        expect(host.locator('#hud-end-modal')).to_be_visible()
        capture(host, 'rescued')
        assert not errors, errors
        print('Wing left through Pause. The launch answered the original SOS and completed pickup.')
    except Exception:
        print('Rescue failure', raft.all_text_contents(), rescuer.all_text_contents(), errors, flush=True)
        capture(host, 'host-failure')
        capture(wing, 'wing-failure')
        raise


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
