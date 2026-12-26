"""Use two real Edge pilots to recover a Tasman crew on the hosted.py loopback relay.
Set TASMAN_PAIR_BAIL=1 to parachute into the sea instead of sinking in place.
"""
import json
from math import hypot
import os
from pathlib import Path
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from tests/hosted.py')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)


def check(browser):
    host, wing = [browser.new_page(viewport=dict(width=1280, height=720)) for _ in range(2)]
    errors = []
    bailout = os.environ.get('TASMAN_PAIR_BAIL') == '1'
    beacons, wet_positions = [], []

    def receive(raw):
        if isinstance(raw, str):
            event = json.loads(raw)
            if event.get('t') == 'evt' and event.get('kind') == 'tasmanBeacon':
                beacons.append(event['data'])

    def sent(raw):
        if isinstance(raw, str):
            event = json.loads(raw)
            if event.get('t') == 'wing' and event.get('wet') and event.get('a') == 'rescue':
                wet_positions.append((event.get('flightId'), event['s'][0], event['s'][2]))

    if bailout:
        # Listen to the real relay. Do not inject a rescue order or pilot pose.
        wing.on('websocket', lambda ws: ws.on('framereceived', receive))
        wing.on('websocket', lambda ws: ws.on('framesent', sent))
    for page in (host, wing):
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text else None)
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")

    raft = host.locator('#tasman-rescue')
    pilot = wing.locator('#tasman-pilot')

    def capture(page, name):
        if bailout:
            name = 'bail-' + name
        page.screenshot(path=shots / f'tasman-pair-{name}.jpg', quality=94, scale='css')

    def phase(name):
        for panel in (raft, pilot):
            expect(panel).to_have_attribute('data-phase', name)
            expect(panel).to_be_visible()
        expect(raft).to_have_attribute('data-rescuer', 'pilot')
        print(name, pilot.evaluate('el => ({...el.dataset})'), flush=True)

    def signal():
        host.bring_to_front()
        host.click('#raft-signal', delay=150)
        host.mouse.move(10, 10)

    def power(key, target):
        # Stop at the actual throttle readout, independent of rendering speed.
        wing.bring_to_front()
        wing.keyboard.down(key)
        try:
            wing.wait_for_function("""([up,target]) => {
                const pct=parseFloat(document.querySelector('#hud-thr').textContent);
                return up ? pct>=target : pct<=target;
            }""", arg=[key == 'Shift', target], timeout=15000)
        finally:
            wing.keyboard.up(key)

    try:
        host.goto(url + '/?host=1')
        room = host.locator('#link-room-code')
        expect(room).to_have_text(re.compile(r'^\d{5}$'))
        wing.goto(url + '/?crew=1&code=' + room.inner_text())
        wing.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.bring_to_front()
        host.click('#link-back')
        group = host.locator('#group-multi')
        if group.get_attribute('aria-expanded') != 'true':
            group.click()
        host.click('#list-multi [data-mode-choice=coop-tasman]')
        host.select_option('#nz-start', 'rescue')
        if bailout:
            host.select_option('#nz-raft-entry', 'bailout')
        host.select_option('#nz-rescue-start', 'taxi')
        expect(host.locator('#nz-plane')).to_have_value('catalina')
        host.click('#btn-run')
        if bailout:
            bail = host.locator('#tasman-bail')
            expect(bail).to_be_visible()
            expect(bail).to_be_enabled()
            host.keyboard.press('c', delay=200)
            expect(host.locator('#tasman-bail-panel')).to_have_attribute('data-phase', 'descending', timeout=10000)
            expect(raft).to_be_hidden()
            host.wait_for_function("""() => {
                const height = parseFloat(document.querySelector('#tasman-bail-height')?.textContent);
                return height > 0 && height <= 110;
            }""", timeout=45000)
            capture(host, 'canopy')
            expect(raft).to_have_attribute('data-phase', 'signal', timeout=120000)
        phase('signal')
        if bailout:
            assert beacons, 'Wing received no Tasman beacon'
            order = beacons[-1]
            x, z = order['x'], order['z']
            shift = hypot(x - 5600, z + 1200)
            assert 1 < shift <= 1800, ('Unexpected bailout raft displacement', order)
            print('Wing received raft at', x, z, 'shift', round(shift), 'm', flush=True)
        expect(pilot).to_have_attribute('data-wet', 'true')
        initial = float(pilot.get_attribute('data-distance'))
        assert 120 <= initial <= 170, initial
        capture(host, 'raft')
        signal()
        phase('approach')
        wing.bring_to_front()
        wing.mouse.move(640, 360)
        capture(wing, 'approach')

        # The Catalina starts pointing at the raft. Taxi under keyboard power
        # and ease off near the flare gate. Never inject a pose or advance time.
        power('Shift', 42)
        phase('flare')
        assert float(pilot.get_attribute('data-distance')) <= 101
        power('-', 21)
        capture(host, 'flare')
        signal()
        phase('pickup')
        started = monotonic()
        wing.bring_to_front()
        # Read the host-confirmed hold alongside the wingman's own water
        # contact. A fallback rescue boat must not count as a pilot pickup.
        contact = wing.wait_for_function("""() => {
            const d=document.querySelector('#tasman-pilot')?.dataset;
            if (d?.phase==='pickup' && +d.hold>=.3 && +d.distance<=60 &&
                d.wet==='true' && +d.speed<=23.4) return {...d};
        }""", timeout=60000).json_value()
        print('Receiving crew', contact, flush=True)
        power('-', 1)
        capture(wing, 'alongside')
        phase('saved')
        assert float(pilot.get_attribute('data-hold')) == 3
        if bailout:
            # The rescuer actually reached the displaced raft. The saved
            # packet must refer to the same incident the wing launched for.
            saved = beacons[-1]
            assert saved['status']['phase'] == 'saved' and saved['status']['human'], saved
            assert (saved['flightId'], saved['x'], saved['z']) == (order['flightId'], x, z)
            assert any(fid == order['flightId'] and hypot(px-x, pz-z) <= 60
                       for fid, px, pz in wet_positions), ('No contact at bailout site', wet_positions[-3:])
        assert monotonic() - started >= 2.5, 'Crew was picked up without a three-second hold'
        for page, role in ((host, 'host'), (wing, 'wingman')):
            expect(page.locator('#hud-end-modal')).to_be_visible()
            expect(page.locator('#end-title')).to_have_text('Crew rescued')
            capture(page, role + '-victory')
        assert not errors, errors
        print('Two pilots completed the SOS, flare and water pickup in the same room.')
    except Exception:
        for page, role in ((host, 'host'), (wing, 'wingman')):
            print(role, errors, page.locator('#hud-thr,#tasman-pilot,#tasman-rescue,#end-title').all_text_contents(),
                  flush=True)
            capture(page, role + '-failure')
        raise
    finally:
        wing.close()
        host.close()


if __name__ == '__main__':
    expect.set_options(timeout=60000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
