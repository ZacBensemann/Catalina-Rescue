"""Discover a live NZQN flight without an invite. Run via hosted.py --only queenstown_public."""
import json
from pathlib import Path
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from public_flights import browse, url


def check(browser):
    if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
        raise ValueError('Use the private loopback listener from tests/hosted.py')
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    host, wing = [browser.new_page(viewport=dict(width=1440, height=900)) for _ in range(2)]
    errors, poses = [], []

    def observe(raw):
        if isinstance(raw, str):
            msg = json.loads(raw)
            if msg.get('t') == 'wing' and msg.get('flightId') is not None:
                poses.append(msg['s'][:3])

    def listing(page):
        results = browse(page)
        button = results.locator('[data-join-public]')
        expect(button).to_have_count(1)
        expect(results.locator('li strong')).to_have_text('Free flight · Live')
        expect(results.locator('li span')).to_contain_text('Queenstown · NZQN · 1 / 16 pilots')
        expect(results).not_to_contain_text(code)
        expect(results).not_to_contain_text('Tussock')
        return button

    def flight(page):
        pill = page.locator('#hud-mission-pill')
        expect(pill).to_contain_text('NZQN', timeout=60000)
        expect(pill).to_contain_text('F4U CORSAIR')
        expect(pill).to_contain_text('ASL')
        expect(page.locator('.flight-map-bar span').first).to_have_text('NZQN')
        expect(page.locator('#run-guide')).to_contain_text('ENGINE OFF')
        expect(page.locator('#crew-link')).to_be_hidden()
        expect(page.locator('#hud-end-modal')).to_be_hidden()

    for page in (host, wing):
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if 'Shader Error' in m.text else None)
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    host.on('websocket', lambda ws: ws.on('framereceived', observe))
    host.goto(url)
    host.click('#group-multi')
    host.fill('#link-name', 'Tussock')
    host.click('#link-host')
    room = host.locator('#link-room-code')
    expect(room).to_have_text(re.compile(r'^\d{5}$'))
    code = room.inner_text()
    host.click('#link-publish')
    expect(host.locator('#link-publish')).to_have_attribute('aria-pressed', 'true')
    host.click('#link-back')
    if host.locator('#group-multi').get_attribute('aria-expanded') != 'true':
        host.click('#group-multi')
    host.click('#list-multi [data-mode-choice=coop-queenstown]')
    # A non-default airframe rules out a guest's local C172 selection.
    # A cold start remains stationary through the guest's first asset load.
    host.select_option('#nz-plane', 'corsair')
    host.select_option('#nz-start', 'cold')
    host.click('#btn-run')
    flight(host)

    # Independent browser context, no room query, code entry or profile.
    wing.goto(url)
    wing.click('#group-multi')
    wing.fill('#link-name', 'Bellbird')
    join = listing(wing)
    join.scroll_into_view_if_needed()
    wing.screenshot(path=shots/'queenstown-public-listing.jpg', quality=92)
    join.click()
    expect(wing.locator('#link-room-code')).to_have_text(code)
    wing.click('[data-station=wingman]')
    flight(wing)
    deadline = monotonic()+15
    while len(poses) < 3 and monotonic() < deadline:
        host.wait_for_timeout(100)
    assert len(poses) >= 3, 'Host received no sustained wingman updates'
    # The NZQN runway is 47 m above the lake. A Tasman or Pacific fallback
    # could advertise the right label while putting the aircraft elsewhere.
    assert all(46 < p[1] < 52 for p in poses[-3:]), poses[-3:]
    wing.screenshot(path=shots/'queenstown-public-wing.jpg', quality=92)

    wing.click('#btn-hud-lobby')
    expect(wing.locator('#pause-end-match')).to_be_hidden()
    wing.click('#pause-leave-match')
    expect(wing.locator('#pause-screen')).to_be_hidden()
    expect(wing.locator('#group-solo')).to_be_visible()
    expect(wing.locator('#hud-mission-pill')).to_be_hidden()
    flight(host)
    if wing.locator('#group-multi').get_attribute('aria-expanded') != 'true':
        wing.click('#group-multi')
    expect(listing(wing)).to_be_enabled()
    assert not errors, errors
    print('Public Queenstown wingman joined the live Corsair flight and left the host on the NZQN runway.')


if __name__ == '__main__':
    expect.set_options(timeout=45000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
