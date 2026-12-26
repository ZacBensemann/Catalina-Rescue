"""Three real Edge pilots on tests/hosted.py --only tasman_three.

One crew signals, one Catalina taxis for pickup and the second flies cover. Check the room's delivered relay messages and both pilots' logs.
"""
import json
from math import hypot
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from hosted_loadout import url, delay_inbound, delayed

shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=60000)


def check(browser):
    host, pickup, cover = pilots = [browser.new_page(viewport=dict(width=1050, height=640)) for _ in range(3)]
    names = {host: 'host', pickup: 'Kea', cover: 'Tui'}
    if delayed:
        for page in pilots:
            delay_inbound(page)
        print('Testing 250 ms inbound delay at all three stations.',flush=True)
    errors, ids = [], {}
    contacts = {page: [] for page in pilots}
    orders = {page: [] for page in pilots}

    def receive(page, raw):
        if not isinstance(raw, str):
            return
        message = json.loads(raw)
        if message.get('t') == 'welcome':
            ids[page] = message['id']
        elif message.get('t') == 'evt' and message.get('kind') == 'tasmanBeacon':
            orders[page].append(message['data'])
        elif message.get('t') == 'wing' and message.get('n') == 'tasman' and message.get('a') == 'rescue':
            contacts[page].append(message)

    def watch(page):
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
        page.on('pageerror', lambda error: errors.append((names[page], str(error))))
        page.on('websocket', lambda ws: ws.on('framereceived', lambda data: receive(page, data)))

    def capture(page, step):
        page.screenshot(path=shots / f'tasman-three-{names[page]}-{step}.jpg', quality=94, scale='css')

    raft = host.locator('#tasman-rescue')
    rescue = pickup.locator('#tasman-pilot')
    patrol = cover.locator('#tasman-pilot')

    def phase(value):
        for panel in (raft, rescue, patrol):
            expect(panel).to_have_attribute('data-phase', value, timeout=90000)
            expect(panel).to_be_visible()
        expect(raft).to_have_attribute('data-rescuer', 'pilot')
        print(value, 'pickup and cover ranges', rescue.get_attribute('data-distance'),
              patrol.get_attribute('data-distance'), flush=True)

    def signal():
        host.bring_to_front()
        host.click('#raft-signal', delay=150)
        host.mouse.move(10, 10)

    def power(key, target):
        pickup.bring_to_front()
        pickup.keyboard.down(key)
        try:
            pickup.wait_for_function("""([up,target]) => {
                const power=parseFloat(document.querySelector('#hud-thr').textContent);
                return up ? power>=target : power<=target;
            }""", arg=[key == 'Shift', target], timeout=20000)
        finally:
            pickup.keyboard.up(key)

    try:
        for page in pilots:
            watch(page)
        host.goto(url + '/?host=1')
        room = host.locator('#link-room-code')
        expect(room).to_be_visible()
        code = room.inner_text()
        assert len(code) == 5 and code.isdigit()
        for index, guest in enumerate((pickup, cover), start=2):
            guest.goto(url)
            guest.click('#crew-link-open')
            guest.fill('#link-name', names[guest])
            guest.fill('#link-code', code)
            guest.click('#link-join')
            guest.click('[data-station=wingman]')
            expect(host.locator('#link-count')).to_have_text(f'{index} / {index} READY')
            expect(host.locator('#link-names')).to_contain_text(names[guest])
        assert len(set(ids.values())) == 3
        host.bring_to_front()
        host.click('#link-back')
        if host.locator('#group-multi').get_attribute('aria-expanded') != 'true':
            host.click('#group-multi')
        host.click('#list-multi [data-mode-choice=coop-tasman]')
        host.select_option('#nz-start', 'rescue')
        expect(host.locator('#nz-rescue-start')).to_have_value('taxi')
        host.select_option('#nz-rescue-start','mixed')
        host.click('#btn-run')
        phase('signal')
        expect(rescue).to_have_attribute('data-wet', 'true')
        assert 120 <= float(rescue.get_attribute('data-distance')) <= 170
        expect(patrol).to_have_attribute('data-wet','false')
        assert float(patrol.get_attribute('data-altitude')) > 50
        capture(cover,'airborne')
        lead, second = orders[pickup][0], orders[cover][0]
        flight = lead['flightId']
        assert second['flightId'] == flight
        assert {lead['slot'], second['slot']} == {0, 1}
        assert not lead['air'] and second['air']
        x, z = lead['x'], lead['z']
        assert (x, z) == (second['x'], second['z'])

        signal()
        phase('approach')
        pickup.bring_to_front()
        pickup.mouse.move(525, 320)
        capture(pickup, 'approach')
        power('Shift', 42)
        phase('flare')
        assert float(rescue.get_attribute('data-distance')) <= 101
        power('-', 21)
        signal()
        phase('pickup')
        pickup.bring_to_front()
        pickup.wait_for_function("""() => {
            const d=document.querySelector('#tasman-pilot')?.dataset;
            return d?.phase==='pickup' && +d.hold>=.3 && +d.distance<=60 &&
                d.wet==='true' && +d.speed<=23.4;
        }""", timeout=90000)
        power('-', 1)
        capture(cover, 'watching')
        for page in pilots:
            expect(page.locator('#hud-end-modal')).to_be_visible(timeout=90000)
            expect(page.locator('#end-title')).to_have_text('Crew rescued')
        capture(host, 'rescued')

        # Validate delivered poses at both peers as well as the host. An idle
        # cover plane must never be credited merely for being in the formation.
        def poses(observer, sender):
            return [msg['s'] for msg in contacts[observer] if msg['from'] == ids[sender]
                    and bool(msg.get('wet')) == (sender is pickup) and msg.get('flightId') == flight]

        def distance(pos):
            return hypot(pos[0] - x, pos[2] - z)

        initial = []
        for sender, observer in ((pickup, cover), (cover, pickup)):
            received = poses(host, sender)
            peer = poses(observer, sender)
            assert len(received) >= 2 and len(peer) >= 2, (names[sender], len(received), len(peer))
            initial.append(received[0])
            for frames in (received, peer):
                if sender is cover:
                    assert max(pos[1] for pos in frames)>80 and distance(frames[0])-distance(frames[-1])>100
                nearest = min(map(distance, frames))
                assert (nearest <= 60) == (sender is pickup), (names[sender], nearest)
        assert hypot(initial[0][0] - initial[1][0], initial[0][2] - initial[1][2]) > 30
        for guest in (pickup, cover):
            packets = orders[guest]
            assert all(p['flightId'] == flight and p['slot'] == packets[0]['slot'] for p in packets)
            holds = [p['status'] for p in packets if p['status'].get('hold', 0) > 0]
            assert any(s['phase'] == 'pickup' for s in holds)
            assert holds[-1]['phase'] == 'saved' and holds[-1]['hold'] == 3
            for status in holds:
                assert status['human'] and status['rescuerId'] == ids[pickup], status
                assert status['rescuer'] == names[pickup], status
            flights = guest.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') || '[]')")
            assert len(flights) == 1 and flights[0]['result'] == 'Victory', (names[guest], flights)
            assert flights[0]['rescued'] == int(guest is pickup), (names[guest], flights)
        assert not errors, errors
        print('Three crews agreed on the human pickup, separate air and water starts and rescue credit for Kea.')
    except Exception:
        for page in pilots:
            print(names[page], 'contacts', len(contacts[page]), 'last order', orders[page][-1:],
                  page.locator('#hud-thr,#tasman-pilot,#tasman-rescue,#end-title').all_text_contents(),
                  errors, flush=True)
            capture(page, 'failure')
        raise
    finally:
        for page in reversed(pilots):
            page.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
