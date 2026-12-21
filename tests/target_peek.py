"""Exercise lock and rear view against controlled targets on the local hosted build."""
import json
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use an isolated loopback listener')
expect.set_options(timeout=30000)
Path('screenshots').mkdir(exist_ok=True)
stage = 'Acquire'
target_id = None


def local_relay(socket):
    server = socket.connect_to_server()

    def deliver(raw):
        global target_id
        if isinstance(raw, str):
            packet = json.loads(raw)
            if packet.get('kind') == 'arenaState':
                rows = packet['data']['rows']
                own = next(row for row in rows if not row.get('bot'))
                first, other = [row for row in rows if row.get('bot')]
                target_id = first['id']
                x, y, z = (own['pose'] or [0, 550, 460])[:3]
                # Cross the two tracks at different depths. After the pass
                # the pilot looks left at the closer, previously unlocked bot.
                offset = {'Acquire': -65, 'Pair': -65, 'Pass': 0}.get(stage, 65)
                distance = {'Approach': 1550, 'Out': 3400}.get(stage, 350)
                first.update(name=stage, team='blue', hp=0 if stage == 'Down' else 100,
                             pose=[x+offset, y, z-distance, 0, 0, 0, 1, 0, 0, -72])
                other.update(name='Second', team='blue',
                             hp=100 if stage in ('Pair', 'Pass', 'Crossed', 'Down') else 0,
                             pose=[x-offset, y, z-245, 0, 0, 0, 1, 0, 0, -72])
                raw = json.dumps(packet)
        socket.send(raw)

    server.on_message(deliver)


def track(page, name):
    global stage
    stage = name
    expect(page.locator('#arena-scores tr[data-bot]').filter(has_text=name)).to_have_count(1)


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
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'teams')
        page.select_option('#bot-allies', '0')
        page.select_option('#bot-enemies', '2')
        page.select_option('#enemy-skill', 'cadet')
        page.click('#btn-run')
        lock = page.locator('#btn-hud-lock')
        rear = page.locator('#btn-hud-rear')
        bearing = page.locator('#target-bearing')
        markers = page.locator('#hud-markers .enemy-marker')
        locked = page.locator('#hud-markers .enemy-marker.locked-target')
        expect(lock).to_be_visible()
        expect(rear).to_be_visible()
        track(page, 'Acquire')
        expect(markers).to_have_count(1)
        page.mouse.move(530, 330)
        page.keyboard.press('Comma')
        expect(lock).to_have_attribute('aria-pressed', 'true')
        expect(locked).to_have_attribute('data-target-id', target_id)
        expect(bearing).to_be_visible()
        page.keyboard.press('Comma')
        expect(lock).to_have_attribute('aria-pressed', 'false')
        expect(locked).to_have_count(0)
        lock.click()
        expect(locked).to_have_attribute('data-target-id', target_id)
        track(page, 'Pair')
        expect(markers).to_have_count(2)
        track(page, 'Pass')
        track(page, 'Crossed')
        page.mouse.move(390, 320)
        page.wait_for_function("""() => {
            const locked = document.querySelector('.enemy-marker.locked-target');
            const other = document.querySelector('.enemy-marker:not(.locked-target)');
            return locked && other && locked.getBoundingClientRect().left >
                other.getBoundingClientRect().left + 40;
        }""")
        expect(locked).to_have_attribute('data-target-id', target_id)
        page.screenshot(path='screenshots/target-crossing.png')
        page.keyboard.down('Period')
        expect(rear).to_have_attribute('aria-pressed', 'true')
        expect(markers).to_have_count(0)
        expect(bearing).to_be_visible()
        page.keyboard.up('Period')
        expect(rear).to_have_attribute('aria-pressed', 'false')
        expect(locked).to_have_attribute('data-target-id', target_id)
        track(page, 'Down')
        expect(markers).to_have_count(1)
        expect(lock).to_have_attribute('aria-pressed', 'false')
        expect(locked).to_have_count(0)
        track(page, 'Return')
        page.mouse.move(750, 330)
        page.keyboard.press('Comma')
        expect(locked).to_have_attribute('data-target-id', target_id)
        track(page, 'Approach')
        expect(locked).to_have_attribute('data-target-id', target_id)
        expect(page.locator('#hud-lead-pip')).to_be_hidden()
        expect(bearing).to_contain_text('km')
        expect(lock).to_have_attribute('aria-pressed', 'true')
        track(page, 'Out')
        expect(lock).to_have_attribute('aria-pressed', 'false')
        expect(bearing).to_be_hidden()
        assert not errors, errors
        print('Lock toggle, crossing identity, rear hold/release, destruction and range passed')
    finally:
        browser.close()
