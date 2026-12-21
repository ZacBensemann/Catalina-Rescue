"""Real-time Island Hop turnover and fixed Hold the Sky via hosted.py --only island_hop."""
import json
import os
import re
from pathlib import Path
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def capture(frame, history):
    if isinstance(frame, str) and '"arenaState"' in frame:
        packet = json.loads(frame)
        if packet.get('kind') == 'arenaState':
            state = packet['data']
            history.append((monotonic(), state['id'], state['zone']))


def check_turnover(histories):
    samples = []
    for history in histories:
        previous = None
        starts = {}
        positions = {}
        shared = set()
        for timestamp, match, zone in history:
            assert zone['goal'] == 60 and zone['rotating'] is True, zone
            sector = zone['sector']
            assert 0 < zone['remaining'] <= 30, zone
            position = (zone['x'], zone['z'])
            assert positions.setdefault(sector, position) == position
            starts.setdefault(sector, timestamp)
            if previous:
                for team in ('red', 'blue'):
                    assert previous[team] <= zone[team] <= 60, (previous, zone)
                if sector != previous['sector']:
                    assert position == (previous['nextX'], previous['nextZ'])
                    assert zone['remaining'] > 25, zone
                else:
                    assert zone['remaining'] <= previous['remaining'], zone
            previous = zone
            shared.add((match, sector, position, zone['remaining'], zone['red'], zone['blue']))
        assert list(starts) == [1, 2, 3] and len(set(positions.values())) == 3, positions
        assert 27 < starts[3] - starts[2] < 33, starts
        assert (previous['nextX'], previous['nextZ']) == positions[1]
        samples.append(shared)
    common = samples[0] & samples[1]
    assert {sample[1] for sample in common} == {1, 2, 3}, 'Missing shared sector snapshots'
    assert any(s[1] < 3 and max(s[-2:]) >= 1 for s in common), 'No scored sector before turnover'


def battle(browser, rotating):
    host = browser.new_page(viewport=dict(width=1280, height=720))
    guest = browser.new_page(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True)
    pilots = (host, guest)
    histories = ([], [])
    errors = []
    try:
        for page, history in zip(pilots, histories):
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('websocket', lambda ws, h=history: ws.on('framereceived', lambda raw: capture(raw, h)))
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url + '/?crew=1&code=' + code.inner_text())
        guest.tap('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'teams')
        host.select_option('#pacific-map', 'coral')
        host.select_option('#bot-enemies', '0')
        host.select_option('#bot-allies', '3')
        host.select_option('#round-end', 'kills')
        host.select_option('#team-limit', 'rotating')
        orders = host.locator('.dispatch-copy p')
        expect(orders).to_contain_text(re.compile(r'Island Hop.*30 seconds.*60 seconds total'))
        plan = guest.locator('#link-plan')
        expect(plan).to_contain_text(re.compile(r'Island Hop.*3 sectors.*30s.*60s total'))
        if not rotating:
            # Switching back before launch must clear the opt-in everywhere.
            host.select_option('#team-limit', 'control')
            expect(plan).to_contain_text('Hold the Sky')
            expect(orders).not_to_contain_text('Island Hop')
        host.click('#btn-run')
        for page in pilots:
            expect(page.locator('#arena-scores tbody tr')).to_have_count(5)
            expect(page.locator('#hud-mission-pill')).to_contain_text('ISLAND HOP' if rotating else 'HOLD THE SKY')
            expect(page.locator('#arena-goal')).to_have_text('Hold 60s total' if rotating else 'Hold 60s')
            expect(page.locator('#arena-team-score')).to_be_visible()
            expect(page.locator('.flight-map canvas')).to_be_visible()

        if rotating:
            for sector in (1, 2, 3):
                following = sector % 3 + 1
                for page in pilots:
                    timer = page.locator('#arena-sector')
                    expect(timer).to_have_text(re.compile(fr'^Sector {sector} · ([1-9]|[12]\d|30)s$'), timeout=45000)
                    expect(timer).to_be_in_viewport(ratio=.98)
                    expect(page.locator('.flight-map canvas')).to_have_accessible_name(
                        re.compile(fr'NEXT {following} · \d+s'), timeout=15000)
                print('Both pilots reached sector', sector, 'next', following, flush=True)
                if sector == 1:
                    expect(host.locator('#arena-sector')).to_have_class(re.compile('handoff'), timeout=35000)
                    host.screenshot(path=shots / 'island-hop-handoff.jpg')
                if sector == 2:
                    guest.screenshot(path=shots / 'island-hop-mobile.jpg', scale='css')
            check_turnover(histories)
            for page in pilots:
                expect(page.locator('#arena-team-score')).to_contain_text(re.compile(r'(RED|BLUE) [1-9]\d*s'))
        else:
            for page, history in zip(pilots, histories):
                expect(page.locator('#arena-sector')).to_be_hidden()
                expect(page.locator('.flight-map canvas')).to_have_accessible_name('North-up moving map')
                assert history
                for _, _, zone in history:
                    assert (zone['x'], zone['z'], zone['goal']) == (0, 0, 60)
                    assert not zone.get('rotating') and 'sector' not in zone and 'nextX' not in zone
            print('Fixed Hold the Sky remained available after deselecting Island Hop', flush=True)
        assert not errors, errors
    finally:
        guest.close()
        host.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader'])
    try:
        battle(browser, False)
        battle(browser, True)
    finally:
        browser.close()
