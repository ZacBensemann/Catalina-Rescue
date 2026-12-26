"""Two Edge pilots and two real server bots over Motueka on the loopback relay."""
import json
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from hosted_loadout import url

shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser):
    host, guest = [browser.new_page(viewport=dict(width=1440, height=900)) for _ in range(2)]
    pilots = [(host, 'host'), (guest, 'guest')]
    errors, shots_sent, tracers = [], [], []
    maps, bot_positions = set(), {}

    def sent(raw):
        if isinstance(raw, str):
            event = json.loads(raw)
            if event.get('kind') == 'arenaShot':
                shots_sent.append(event['data'])

    def received(raw):
        if not isinstance(raw, str):
            return
        event = json.loads(raw)
        if event.get('kind') == 'arenaTracer':
            tracers.append(event['data'])
        elif event.get('kind') == 'arenaState':
            state = event['data']
            # The relay overlays Tasman terrain on the lagoon ruleset.
            maps.add((state['map'], state.get('tasmanArena')))
            for row in state['rows']:
                if row.get('bot') and row.get('pose'):
                    bot_positions.setdefault(row['id'], set()).add(tuple(row['pose'][:3]))

    def capture(page, stage):
        page.screenshot(path=shots / f'tasman-battle-{stage}.jpg', quality=94, scale='css')

    def delivered():
        # Only the wire copy rounds shots. Match both origin and direction so
        # an unrelated tracer from a bot cannot count as a human firing.
        return any(a['id'] == b['id'] and len(a['shot']) == len(b['shot']) == 6 and
                   all(abs(x-y) <= (.0051 if i < 3 else .000006)
                       for i, (x, y) in enumerate(zip(a['shot'], b['shot'])))
                   for a in shots_sent for b in tracers)

    try:
        for page, name in pilots:
            page.on('pageerror', lambda error, who=name: errors.append((who, str(error))))
            page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
        host.on('websocket', lambda ws: ws.on('framesent', sent))
        guest.on('websocket', lambda ws: ws.on('framereceived', received))
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^[0-9]{5}$'))
        room = code.inner_text()
        # A cold guest can miss the first few states. A single delayed fetch
        # must suffice and the guest should join using a current packet.
        requests=[]
        def terrain(route):
            requests.append(route.request.url)
            if len(requests)==1:
                route.abort()
            else:
                route.continue_()
        guest.route('**/tasman.bin',terrain)
        guest.goto(url + '/?crew=1&code=' + room)
        guest.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')

        host.bring_to_front()
        host.click('#link-back')
        if host.locator('#group-multi').get_attribute('aria-expanded') != 'true':
            host.click('#group-multi')
        host.click('#list-multi [data-mode-choice=arena]')
        host.select_option('#pacific-map', 'tasman')
        host.select_option('#bot-enemies', '2')
        host.select_option('#enemy-skill', 'cadet')
        host.select_option('#pacific-plane', 'corsair')
        expect(guest.locator('#link-briefing')).to_have_attribute('data-map', 'tasman')
        expect(guest.locator('#link-plan')).to_contain_text('Cadet')
        guest.select_option('#link-arena-model', 'spitfire')
        expect(host.locator('#link-names')).to_contain_text('Spitfire')
        guest.click('#link-back')
        for field, value in (('#pacific-map', 'tasman'), ('#bot-enemies', '2'), ('#enemy-skill', 'cadet')):
            expect(guest.locator(field)).to_have_value(value)
            expect(guest.locator(field)).to_be_disabled()
        expect(guest.locator('#pacific-map')).to_be_visible()
        capture(guest, 'settings')
        host.click('#btn-run')
        for page, name in pilots:
            expect(page.locator('#hud-mission-pill')).to_contain_text('FREE-FOR-ALL', timeout=60000)
            expect(page.locator('.flight-map-bar span').first).to_have_text('TASMAN')
            expect(page.locator('.flight-map canvas')).to_be_visible()
            expect(page.locator('#arena-scores tbody tr:not([data-bot])')).to_have_count(2)
            expect(page.locator('#arena-scores tbody tr[data-bot=cadet]')).to_have_count(2)
            expect(page.locator('#arena-kit-current')).to_contain_text('Corsair' if page is host else 'Spitfire')
            capture(page, name)

        host.bring_to_front()
        host.mouse.move(720, 450)
        host.keyboard.down('Space')
        try:
            for _ in range(40):
                guest.wait_for_timeout(100)
                if delivered():
                    break
            assert delivered(), ('No matching human shot received', len(shots_sent), len(tracers))
            capture(host, 'guns')
        finally:
            host.keyboard.up('Space')
        assert len(requests)==2, requests
        assert maps == {('lagoon', True)}, maps
        motion = [len(positions) for positions in bot_positions.values()]
        assert len(motion) == 2 and min(motion) >= 2, motion

        host.click('#btn-hud-lobby')
        host.click('#pause-end-match')
        for page, _ in pilots:
            expect(page.locator('#crew-link.room-docked[open]')).to_be_visible()
            expect(page.locator('#link-room-code')).to_have_text(room)
            expect(page.locator('#link-names > div')).to_have_count(2)
            expect(page.locator('#hud-root')).to_be_hidden()
        assert not errors, errors
        print('Motueka FFA, two moving bots, live human tracers and return to the original room passed.')
    except Exception:
        print('Battle failure', maps, len(shots_sent), len(tracers), errors, flush=True)
        for page, name in pilots:
            capture(page, name + '-failure')
        raise
    finally:
        guest.close()
        host.close()


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
