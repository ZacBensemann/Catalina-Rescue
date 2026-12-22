"""Exercise arena gun lead against controlled targets via hosted.py --only arena_aim."""
import json
import os
from pathlib import Path
import re
from statistics import median

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)
Path('screenshots').mkdir(exist_ok=True)
stage = 'Approach'
client = None


def local_relay(socket):
    global client
    client = socket
    server = socket.connect_to_server()

    def deliver(raw):
        if isinstance(raw, str):
            packet = json.loads(raw)
            if packet.get('t') == 'pong':
                return  # Supply controlled heartbeat samples below.
            if packet.get('kind') == 'arenaState':
                rows = packet['data']['rows']
                pilot = next(row for row in rows if not row.get('bot'))
                target, second = [row for row in rows if row.get('bot')]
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
                elif stage == 'Pair':
                    offset, vx = -90, -28
                elif stage in ('Moving', 'Stationary'):
                    # Keep the same horizontal bearing and prescribe a crossing
                    # velocity independently of the latest pilot position.
                    offset, vx = 0, 90 if stage == 'Moving' else 0
                elif stage == 'Respawn':
                    pilot.update(hp=0, seconds=4, shotDown=False, bailed=False)
                second.update(name='Starboard', hp=100 if stage in ('Pair', 'Solo') else 0,
                              team='blue', pose=[x+90, y, z-320, 0, 0, 0, 1, 28, 0, 0])
                target.update(name=stage, hp=0 if stage in ('Dead', 'Solo') else 100,
                              team=pilot['team'] if stage == 'Ally' else 'blue',
                              pose=[x+offset, y, z-distance, 0, 0, 0, 1, vx, 0, vz])
                raw = json.dumps(packet)
        socket.send(raw)

    server.on_message(deliver)


def track(page, name):
    global stage
    stage = name
    # Wait for this exact update before asserting a marker's absence.
    expect(page.locator('#arena-scores tr[data-bot]').filter(has_text=name)).to_have_count(1)


def aim_side(page, side):
    # The two bots cross outwards. The lead pip must sit beyond the chosen
    # marker, and moving the sight must transfer the highlight to its rival.
    page.mouse.move(640 + side * 250, 320)
    page.wait_for_function("""side => {
        const markers = [...document.querySelectorAll('#hud-markers .enemy-marker')];
        const pip = document.querySelector('#hud-lead-pip');
        const center = el => {
            const box = el.getBoundingClientRect();
            return box.x + box.width / 2;
        };
        markers.sort((a,b) => center(a) - center(b));
        const target = markers[side < 0 ? 0 : 1];
        return markers.length === 2 && target.classList.contains('lead-target')
            && !pip.hidden && side * (center(pip) - center(target)) > 15;
    }""", arg=side)
    expect(page.locator('#hud-markers .enemy-marker.lead-target .em-dist')).to_be_visible()


def check_latency(page, name):
    track(page, name)
    expect(page.locator('#hud-lead-pip')).to_be_visible()
    # Reset any previous estimate and allow enough time for a fresh ping.
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_timeout(350)

    def sample():
        # Median across several 20 Hz updates reduces sub-frame camera and
        # extrapolation jitter. Measure pip displacement relative to the marker.
        frames = page.evaluate("""async () => {
            const frames = [];
            for (let i = 0; i < 10; ++i) {
                await new Promise(requestAnimationFrame);
                const marker = document.querySelector('.enemy-marker.lead-target');
                const pip = document.querySelector('#hud-lead-pip');
                if (!marker || pip.hidden) throw Error('Lost lead during RTT sample');
                const target = marker.getBoundingClientRect();
                const lead = pip.getBoundingClientRect();
                const x = target.x + target.width / 2;
                frames.push([x, lead.x + lead.width / 2 - x]);
            }
            return frames;
        }""")
        return [median(column) for column in zip(*frames)]

    before_x, before_lead = sample()
    # Echo a synthetic ping timestamp through this test's loopback socket.
    # Small harness delivery delays are absorbed by the 150 ms sight cap.
    client.send(json.dumps(page.evaluate("({t:'pong',ts:performance.now()-150,st:Date.now()})")))
    after_x, after_lead = sample()
    shift = after_lead - before_lead
    print(name, '150 ms RTT, marker and relative lead shifts (px)',
          round(after_x - before_x, 1), round(shift, 1), flush=True)
    assert abs(after_x - before_x) < 7, (before_x, after_x)
    if name == 'Moving':
        assert 12 < shift < 42, (before_lead, after_lead)
    else:
        assert abs(shift) < 3, (before_lead, after_lead)
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")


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
        marker = page.locator('#hud-markers .enemy-marker')
        active = page.locator('#hud-markers .enemy-marker.lead-target')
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
        expect(active).to_have_count(0)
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
        expect(active).to_have_count(1)
        expect(pip).to_be_hidden()
        expect(line).to_be_hidden()
        page.mouse.move(390, 320)
        expect(pip).to_be_visible()
        track(page, 'Pair')
        for side in [-1, 1, -1, 1]:
            aim_side(page, side)
            expect(active).to_have_count(1)
        # The same starboard target now occupies the first pooled marker.
        track(page, 'Solo')
        expect(marker).to_have_count(1)
        expect(active).to_have_count(1)
        page.mouse.move(390, 320)
        check_latency(page, 'Moving')
        check_latency(page, 'Stationary')
        for name in ['Ally', 'Dead', 'Respawn']:
            track(page, name)
            expect(marker).to_have_count(0)
            expect(pip).to_be_hidden()
            expect(line).to_be_hidden()
            expect(aligned).to_have_count(0)
        expect(page.locator('#run-guide')).to_contain_text('RESPAWN')
        assert not errors, errors
        print('Arena range, shot lifetime, crossing lead, alignment, target switching and exclusions passed')
    finally:
        browser.close()
