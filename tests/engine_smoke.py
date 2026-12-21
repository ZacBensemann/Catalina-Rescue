"""Check simulated Catalina fire, suppression and recovery on the local relay."""
import json
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')

expect.set_options(timeout=30000)
damaged = True
fire = dict(mask=1, age=5, idle=0)


def local_relay(socket):
    server = socket.connect_to_server()

    def deliver(raw):
        if isinstance(raw, str):
            packet = json.loads(raw)
            if packet.get('kind') == 'arenaState':
                # Only the host is human. Leave all outbound messages unchanged.
                pilot = next(row for row in packet['data']['rows'] if not row.get('bot'))
                if fire:
                    pilot['fire'] = fire
                else:
                    pilot.pop('fire', None)
                if damaged:
                    pilot.update(engines=[100, 0], hp=72)
                else:
                    pilot.pop('engines', None)
                    pilot.update(hp=100)
                raw = json.dumps(packet)
        socket.send(raw)

    server.on_message(deliver)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route_web_socket(url.replace('http:', 'ws:') + '/**', local_relay)
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        page.click('#link-back')
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'arena')
        page.select_option('#bot-enemies', '1')
        page.select_option('#enemy-skill', 'cadet')
        page.click('#btn-run')
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        guide = page.locator('#run-guide')
        expect(guide).to_have_text('LEFT ENGINE FIRE / THROTTLE ≤10% · 3S')
        expect(guide).to_be_visible()
        page.wait_for_timeout(1200)
        page.screenshot(path='screenshots/engine-fire.jpg')
        fire.update(age=12)
        expect(guide).to_have_text('LEFT WING FIRE! / THROTTLE ≤10% · 3S')
        fire.update(age=13.5, idle=1.5)
        expect(guide).to_contain_text('HOLD IDLE · 2S')
        fire = None
        expect(guide).to_contain_text('LEFT ENGINE OUT')
        expect(guide).to_be_visible()
        damaged = False
        expect(guide).not_to_contain_text('LEFT ENGINE OUT')
        assert not errors, errors
        print('Local engine fire, spread, suppression and recovery HUD passed')
    finally:
        browser.close()
