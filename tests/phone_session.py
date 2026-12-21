"""Host a temporary playtest for a real phone. No microphone or synthetic input."""
import argparse
import json
from time import monotonic
from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true', required=True)
parser.parse_args()
expect.set_options(timeout=30000)
url = 'https://mayday-pacific.fly.dev'
with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
    try:
        page = browser.new_page(viewport={'width': 1024, 'height': 720})
        # Count distinct remote pilot poses already delivered to the host.
        # Do not persist coordinates, names or voice data.
        activity = {'updates':0, 'last':None, 'human_count':0}
        def observe(raw):
            packet = json.loads(raw)
            if packet.get('kind') != 'arenaState':
                return
            humans = [r for r in packet['data']['rows'] if not r.get('bot')]
            activity['human_count'] = len(humans)
            for row in humans:
                if row['team'] == 'blue' and row['pose'] and row['pose'] != activity['last']:
                    activity['updates'] += 1
                    activity['last'] = row['pose']
        page.on('websocket', lambda ws: ws.on('framereceived', observe))
        page.goto(url+'/?host=1')
        expect(page.locator('#link-room-code')).to_be_visible()
        code = page.locator('#link-room-code').inner_text()
        print('Join as Wingman', url+'/?crew=1&code='+code, flush=True)
        page.click('#link-back')
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules','teams')
        page.select_option('#round-end', 'kills')
        page.select_option('#team-limit', '10')
        page.select_option('#bot-enemies','2')
        page.select_option('#bot-allies','2')
        page.select_option('#enemy-skill','cadet')
        page.select_option('#ally-skill','cadet')
        expect(page.locator('#link-roster')).to_contain_text('1 wingman', timeout=300000)
        expect(page.locator('#link-count')).to_have_text('2 / 2 READY')
        page.click('#btn-run')
        expect(page.locator('#arena-scores tbody tr')).to_have_count(6)
        print('Guest ready, six aircraft launched', flush=True)
        start = monotonic()
        for _ in range(12):
            page.wait_for_timeout(5000)
            print(round(monotonic()-start), 'seconds, distinct guest updates', activity['updates'], flush=True)
            if activity['human_count']<2:
                break
        assert activity['updates']>20, 'No sustained pilot updates from the phone'
        print('Live guest pilot confirmed. Remaining pilot inherits the room on host exit.')
    finally:
        browser.close()
