"""Exercise arena gun lead against controlled targets via hosted.py --only arena_aim."""
import json
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)
Path('screenshots').mkdir(exist_ok=True)
stage = 'Approach'


def local_relay(socket):
    server = socket.connect_to_server()

    def deliver(raw):
        if isinstance(raw, str):
            packet = json.loads(raw)
            if packet.get('kind') == 'arenaState':
                rows = packet['data']['rows']
                pilot = next(row for row in rows if not row.get('bot'))
                target = next(row for row in rows if row.get('bot'))
                # The host starts in slot zero facing -Z. Keep the test track
                # relative to its latest position, with a prescribed velocity.
                x, y, z = (pilot['pose'] or [0, 550, 460])[:3]
                offset, distance, vx, vz = -40, 320, 72, 0
                if stage == 'Approach':
                    offset, distance, vx, vz = 110, 720, 0, 72
                elif stage == 'Distant':
                    distance, vx, vz = 1100, 0, 72
                elif stage == 'Escaping':
                    distance, vx, vz = 820, 0, -72
                elif stage == 'Respawn':
                    pilot.update(hp=0, seconds=4, shotDown=False, bailed=False)
                target.update(name=stage, hp=0 if stage == 'Dead' else 100,
                              team=pilot['team'] if stage == 'Ally' else 'blue',
                              pose=[x+offset, y, z-distance, 0, 0, 0, 1, vx, 0, vz])
                raw = json.dumps(packet)
        socket.send(raw)

    server.on_message(deliver)


def track(page, name):
    global stage
    stage = name
    # Wait for this exact update before asserting a marker's absence.
    expect(page.locator('#arena-scores tr[data-bot]')).to_contain_text(name)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route_web_socket(url.replace('http:', 'ws:') + '/**', local_relay)
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        page.click('#link-back')
        page.click('[data-sortie=dogfight]')
        page.select_option('#fight-rules', 'teams')
        page.select_option('#bot-allies', '0')
        page.select_option('#bot-enemies', '1')
        page.select_option('#enemy-skill', 'cadet')
        page.click('#btn-run')
        marker = page.locator('#hud-markers .enemy-marker')
        pip = page.locator('#hud-lead-pip')
        line = page.locator('#hud-lead-svg')
        aligned = page.locator('#hud-reticle.on-lead')
        expect(page.locator('#hud-reticle.combat-sight')).to_be_visible()
        page.mouse.move(390, 320)
        track(page, 'Approach')
        expect(marker).to_have_count(1)
        expect(pip).to_be_visible()  # Beyond the solo sight's 520 m cutoff.
        track(page, 'Distant')
        expect(marker).to_have_count(0)
        expect(pip).to_be_hidden()
        track(page, 'Escaping')
        expect(marker).to_have_count(1)
        expect(pip).to_be_hidden()  # In range, but the shot would expire.
        track(page, 'Crossing')
        expect(pip).to_be_visible()
        expect(line).to_be_visible()
        assert line.locator('line').evaluate('el => el.x2.baseVal.value > el.x1.baseVal.value + 20')
        page.screenshot(path='screenshots/arena-aim.jpg')
        # Follow the projected solution as the camera settles.
        for _ in range(12):
            box = pip.bounding_box()
            if not box:
                break
            page.mouse.move(box['x'] + box['width']/2, box['y'] + box['height']/2)
            page.evaluate('() => new Promise(requestAnimationFrame)')
        expect(aligned).to_be_visible()
        expect(pip).to_be_hidden()
        expect(line).to_be_hidden()
        page.mouse.move(390, 320)
        expect(pip).to_be_visible()
        for name in ['Ally', 'Dead', 'Respawn']:
            track(page, name)
            expect(marker).to_have_count(0)
            expect(pip).to_be_hidden()
            expect(line).to_be_hidden()
            expect(aligned).to_have_count(0)
        expect(page.locator('#run-guide')).to_contain_text('RESPAWN')
        assert not errors, errors
        print('Arena range, shot lifetime, crossing lead, alignment and exclusions passed')
    finally:
        browser.close()
