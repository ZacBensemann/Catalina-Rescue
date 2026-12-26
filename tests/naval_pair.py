"""Hosted Mitchell pilot, Ops bombardier and independent wing pilot, with real flight inputs."""
import json
import math
import os
from pathlib import Path
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser):
    errors, selections, requests, releases = [], [], [], []

    def pilot(width, height, touch=False):
        page = browser.new_page(viewport=dict(width=width, height=height), has_touch=touch, is_mobile=touch)
        page.on('pageerror', lambda error: (errors.append(str(error)),print(error.stack,flush=True)))
        return page

    host, ops, wing = pilot(1280, 720), pilot(1024, 720), pilot(915, 412, True)

    # Observe what arrived at each recipient. No synthesized packets or poses.
    def observe(page, events):
        def receive(raw):
            if isinstance(raw, str):
                message = json.loads(raw)
                if message.get('kind') in events:
                    events[message['kind']].append(message['data'])
        page.on('websocket', lambda ws: ws.on('framereceived', receive))

    observe(host, {'selectOrdnance': selections, 'wingBomb': requests})
    observe(wing, {'flightBomb': releases})

    def wait_releases(count):
        deadline = monotonic() + 6
        while len(releases) < count and monotonic() < deadline:
            wing.wait_for_timeout(50)
        assert len(releases) == count, (selections, requests, releases, errors)

    host.goto(url + '/?host=1')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    join = url + '/?crew=1&code=' + code.inner_text()
    ops.goto(join)
    ops.click('[data-station=ops]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    wing.goto(join)
    wing.tap('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('3 / 3 READY')
    host.click('#link-back')
    choose_sortie(host, 'free')
    host.select_option('#pacific-plane', 'mitchell')
    host.select_option('#naval-count', '3')
    host.select_option('#naval-entry', 'low')
    expect(wing.locator('#link-plan')).to_contain_text('B-25 Mitchell')
    expect(wing.locator('#link-plan')).to_contain_text('Torpedo run')
    host.click('#btn-run')
    host_switch = host.locator('#naval-switch')
    wing_switch = wing.locator('#naval-switch')
    ops_switch = ops.locator('#link-ordnance')
    ops_trigger = ops.locator('[data-action=interact]')
    host_trigger = host.locator('#btn-hud-bomb')
    wing_trigger = wing.locator('#btn-hud-bomb')
    for switch in (host_switch, wing_switch, ops_switch):
        expect(switch).to_be_visible()
        expect(switch).to_have_attribute('aria-pressed', 'false')
    expect(ops_trigger).to_have_text('Drop bomb')
    ops_switch.click()
    expect(ops_trigger).to_have_text('Launch torpedo')
    expect(host_switch).to_have_attribute('aria-pressed', 'true')
    expect(wing_switch).to_have_attribute('aria-pressed', 'false')
    expect(host.locator('#torpedo-guidance')).to_be_visible()
    expect(host_trigger).to_be_enabled()
    ops_trigger.click(delay=250)
    expect(host_trigger).to_be_disabled(timeout=4500)
    expect(ops_trigger).to_contain_text(re.compile('reload', re.I), timeout=4500)
    wait_releases(1)

    # The lead and Ops share one rack. The second bomber still has its own.
    wing_switch.tap()
    expect(wing_switch).to_have_attribute('aria-pressed', 'true')
    expect(wing.locator('#torpedo-guidance')).to_be_in_viewport(ratio=.95)
    expect(wing_trigger).to_be_enabled()
    wing_trigger.tap()
    expect(wing_trigger).to_be_disabled(timeout=4500)
    wait_releases(2)
    for page, label in ((host, 'pilot'), (ops, 'ops'), (wing, 'wing')):
        page.screenshot(path=shots / f'naval-pair-{label}.jpg', scale='css')

    assert len(selections) == len(requests) == 1 and len(releases) == 2, (selections, requests, releases)
    flight = selections[0]['flightId']
    for event in selections + requests + releases:
        assert event['flightId'] == flight and event['ordnance'] == 'torpedo', event
    for event in releases:
        drop = event['drop']
        assert len(drop) == 6 and all(math.isfinite(n) for n in drop), drop
        assert 8 <= drop[1] <= 85 and abs(drop[4]) <= 15 and 30 <= math.hypot(drop[3], drop[5]) <= 110, drop
    assert releases[0]['drop'][:3] != releases[1]['drop'][:3], releases
    # Fly beyond the tender mast and wait for the six-second rack cycle.
    deadline=monotonic()+75
    while host_trigger.is_disabled() and monotonic()<deadline:
        assert not errors, errors
        expect(host.locator('#hud-end-modal')).to_be_hidden()
        expect(host_trigger).to_be_visible()
        host.wait_for_timeout(400)
    expect(host_trigger).to_be_enabled()
    host_switch.click()
    expect(ops_switch).to_have_attribute('aria-pressed', 'false')
    expect(ops_trigger).to_have_text('Drop bomb')
    expect(wing_switch).to_have_attribute('aria-pressed', 'true')
    assert not errors, errors
    print('Ops and pilot shared selection and reload. Wing released independently.', releases)


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
