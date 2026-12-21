"""Launch two real pilots off opposing carriers with independent squad orders."""
import json
import os
from pathlib import Path
import re
import time

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use an isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=45000)
errors = []
spawn = {}
climb = {}


def observe(raw):
    # Observe server-approved flight data without modifying control input or poses.
    packet = json.loads(raw)
    if packet.get('kind') != 'arenaState':
        return
    state = packet['data']
    for row in state['rows']:
        if row.get('bot') or not row.get('pose') or not row['hp']:
            continue
        team = row['team']
        x, y, z = row['pose'][:3]
        if state.get('carrierStart') and row.get('deck') and row.get('model') == 'corsair' and 18 <= y <= 21:
            spawn.setdefault(team, (x, y, z, row['life']))
        if team in spawn and y > 30 and row['life'] == spawn[team][3]:
            climb.setdefault(team, (x, y, z))


def wait_for_pair(page, samples, seconds=30):
    deadline = time.monotonic() + seconds
    while len(samples) < 2 and time.monotonic() < deadline:
        page.wait_for_timeout(100)
    assert set(samples) == {'red', 'blue'}, (samples, errors)


with sync_playwright() as driver:
    options = dict(channel='msedge', args=['--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
    browsers = [driver.chromium.launch(**options) for _ in range(2)]
    host, guest = pages = [b.new_page(viewport=dict(width=1280, height=720)) for b in browsers]
    try:
        for page in pages:
            page.on('pageerror', lambda error: errors.append(str(error)))
        host.on('websocket', lambda socket: socket.on('framereceived', observe))
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url + '/?crew=1&code=' + code.inner_text())
        guest.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        for field, value in [('fight-rules', 'teams'), ('pacific-map', 'lagoon'),
                             ('bot-allies', '1'), ('bot-enemies', '1'), ('pacific-start', 'carrier')]:
            host.select_option('#' + field, value)
        host.click('#btn-run')
        for page in pages:
            expect(page.locator('#run-guide')).to_contain_text('DECK READY')
            expect(page.locator('#run-guide')).to_contain_text('90%')
            expect(page.locator('#arena-kit-current')).to_contain_text('Corsair')
            expect(page.locator('#arena-scores tbody tr')).to_have_count(4)
        wait_for_pair(host, spawn)
        assert spawn['red'][2] > 1300 and spawn['blue'][2] < -1300, spawn
        for page, team in zip(pages, ('red', 'blue')):
            page.screenshot(path=shots / f'team-carrier-{team}.png')
            page.keyboard.down('ShiftLeft')
        try:
            wait_for_pair(host, climb)
        finally:
            for page in pages:
                page.keyboard.up('ShiftLeft')
        assert climb['red'][2] < spawn['red'][2] - 100, climb
        assert climb['blue'][2] > spawn['blue'][2] + 100, climb
        for page, order in zip(pages, ('cover', 'defend')):
            page.click('#squad-toggle')
            page.click(f'#squad-orders [data-order={order}]')
        for page, label in zip(pages, ('Cover me', 'Defend')):
            expect(page.locator('#squad-toggle')).to_contain_text(label, timeout=7000)
            expect(page.locator('#hud-end-modal')).to_be_hidden()
        assert not errors, errors
        print('Team Corsair carrier launches and independent commands passed', spawn, climb)
    except Exception:
        print('Carrier telemetry', spawn, climb, errors)
        for i, page in enumerate(pages):
            page.screenshot(path=shots / f'team-carrier-failure-{i}.png')
        raise
    finally:
        for browser in browsers:
            browser.close()
