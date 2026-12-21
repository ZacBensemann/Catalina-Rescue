"""Check simulated Catalina hull flooding and recovery on the local relay."""
import argparse
import json
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

parser = argparse.ArgumentParser()
parser.add_argument('--final', action='store_true', help='Simulate the match-winning sinking in team battle')
args = parser.parse_args()
url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')

expect.set_options(timeout=30000)
Path('screenshots').mkdir(exist_ok=True)
stage = 'draining'


def local_relay(socket):
    server = socket.connect_to_server()

    def deliver(raw):
        if isinstance(raw, str):
            packet = json.loads(raw)
            if packet.get('kind') == 'arenaState':
                # Only the host is human. Leave all outbound messages unchanged.
                state = packet['data']
                pilot = next(row for row in state['rows'] if not row.get('bot'))
                if stage == 'sunk':
                    # The loss camera requires a stable sea-level pose and a
                    # matching wreck record, not the live pilot's airborne pose.
                    pose = [0, 1, 0, 0, 0, 0, 1, 0, 0, 0]
                    pilot.update(sunk=True, leak=True, flood=100, hp=0, seconds=4, pose=pose)
                    state['wrecks'] = [[pilot['life'], 1, 1, 2, *pose]]
                    if args.final:
                        winner = 'blue' if pilot['team'] == 'red' else 'red'
                        enemy = next(row for row in state['rows'] if row['team'] == winner)
                        enemy.update(kills=10)
                        pilot.update(deaths=1, seconds=0, shotDown=False, bailed=False)
                        state['teams'][winner] = 10
                        state['winner'] = winner
                elif stage == 'draining':
                    pilot.update(leak=True, flood=64, hp=86)
                elif stage == 'pumping':
                    pilot.update(leak=True, flood=32, hp=86, repair=4)
                else:
                    pilot.pop('leak', None)
                    pilot.pop('flood', None)
                    pilot.update(hp=100, repair=0)
                raw = json.dumps(packet)
        socket.send(raw)

    server.on_message(deliver)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route_web_socket(url.replace('http:', 'ws:') + '/**', local_relay)
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        page.click('#link-back')
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'teams' if args.final else 'arena')
        if args.final:
            page.select_option('#team-limit', '10')
            page.select_option('#bot-allies', '0')
        page.select_option('#bot-enemies', '1')
        page.select_option('#enemy-skill', 'cadet')
        page.click('#btn-run')
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        guide = page.locator('#run-guide')
        pill = page.locator('#hud-mission-pill')
        water = page.locator('#hud-water-badge')
        expect(guide).to_have_text('FLOODING 64% / DRAINING')
        expect(pill).to_contain_text('HULL LEAK')
        expect(water).to_have_text('FLOOD 64%')
        expect(guide).to_be_visible()
        page.screenshot(path='screenshots/flooding.jpg')
        stage = 'pumping'
        expect(guide).to_have_text('PUMPING 32% / HOLD IDLE 4 S')
        stage = 'recovered'
        expect(guide).to_contain_text('REPAIRED')
        expect(pill).not_to_contain_text('HULL LEAK')
        expect(water).not_to_contain_text('FLOOD')
        expect(guide).to_be_visible()
        page.screenshot(path='screenshots/flood-recovery.jpg')
        stage = 'sunk'
        if args.final:
            fate = page.locator('#duel-fate')
            expect(fate).to_contain_text('FINAL KILL / HULL SUNK')
            expect(fate).to_be_visible()
            expect(page.locator('#arena-results')).to_be_hidden()
            expect(page.locator('#arena-winner')).to_be_hidden()
            page.screenshot(path='screenshots/final-hull-sunk.jpg')
            expect(page.locator('#arena-results')).to_be_visible()
            expect(page.locator('#arena-winner')).to_be_visible()
            expect(page.locator('#arena-winner')).to_contain_text('BLUE WINS')
            print('Final sinking replay appeared before team standings')
        else:
            expect(guide).to_have_text('HULL SUNK / RESPAWN IN 4 S')
            expect(guide).to_be_visible()
            page.screenshot(path='screenshots/hull-sunk.jpg')
        assert not errors, errors
        print('Simulated hull leak, draining, pumping, repair and sinking HUD passed')
    finally:
        browser.close()
