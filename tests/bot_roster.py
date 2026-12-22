"""Run via python tests/hosted.py --only bot_roster on the isolated local listener."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use tests/hosted.py --only bot_roster')
expect.set_options(timeout=30000)

# Read two snapshots without altering the referee or its messages. LocalArena
# parses the same serialized events in memory that hosted pilots receive by WS.
observe = """
    const samples = window.rosterSamples = [];
    function sample(packet) {
        if (samples.length >= 2 || packet?.kind !== 'arenaState') return;
        // Read the wire independently of the client decoder. The scoreboard
        // assertions below require the actual game to decode the same pilots.
        const packed = packet.data.packedRows;
        window.compactRoster = !!packed;
        const all = packed ? packed.map(([id,,team,,hp,,,,,model,,pose,,detail]) =>
            ({id,team,hp,model,pose,...detail})) : packet.data.rows;
        const rows = all.filter(r => r.bot);
        if (!rows.length || rows.some(r => !r.hp || r.pose?.length !== 10 ||
                !r.pose.every(Number.isFinite))) return;
        const snapshot = rows.map(({id,model,team,skill,pose}) =>
            ({id,model,team,skill,position:pose.slice(0,3)}));
        if (!samples.length || snapshot.every((row,i) =>
            row.position.some((p,k) => p !== samples[0][i].position[k]))) {
            samples.push(snapshot);
        }
    }
"""
relay = """
    window.WebSocket = class extends WebSocket {
        constructor(...args) {
            super(...args);
            this.addEventListener('message', event => {
                if (typeof event.data === 'string') sample(JSON.parse(event.data));
            });
        }
    };
"""
local = """
    const parse = JSON.parse;
    JSON.parse = function(...args) {
        const packet = parse(...args);
        sample(packet);
        return packet;
    };
"""


enemies = ['zero', 'zero', 'corsair', 'catalina']
allies = ['mustang', 'spitfire', 'spitfire', 'mustang']


def configure(page, hosted):
    panel = page.locator('#bot-roster')
    expect(panel).to_be_visible()
    if not panel.evaluate('element => element.open'):
        page.click('#bot-roster-toggle')
    for side, models in [('enemy', enemies), ('ally', allies)]:
        if side == 'ally' and not hosted:
            expect(page.locator('#bot-ally-1')).to_be_hidden()
            continue
        expect(page.locator(f'#bot-{side}-5')).to_be_hidden()
        page.click(f'#bot-{side}-mix')
        expect(page.locator(f'#bot-{side}-1')).to_have_value('spitfire')
        page.click(f'#bot-{side}-reset')
        for i, model in enumerate(models, 1):
            field = page.locator(f'#bot-{side}-{i}')
            expect(field).to_be_visible()
            expect(field).to_have_value('catalina')
            field.select_option(model)
            expect(field).to_have_value(model)
    expect(page.locator('#bot-roster-toggle')).to_contain_text('Mixed')
    page.click('#bot-roster-toggle')


def check(browser, hosted):
    errors, sockets = [], []
    page = browser.new_page(viewport=dict(width=1280, height=720))
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda socket: sockets.append(socket.url))
    page.add_init_script(observe + (relay if hosted else local))
    try:
        page.goto(url + ('/?host=1' if hosted else '/'))
        if hosted:
            expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
            page.click('#link-back')
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'teams' if hosted else 'arena')
        page.select_option('#bot-enemies', '4')
        page.select_option('#enemy-skill', 'cadet')
        if hosted:
            page.select_option('#bot-allies', '4')
            page.select_option('#ally-skill', 'ace')
        configure(page, hosted)
        page.click('#btn-run')
        expect(page.locator('#hud-alt')).to_be_visible()
        expect(page.locator('#arena-scores tbody tr')).to_have_count(9 if hosted else 5)
        expect(page.locator('tr[data-bot=cadet]')).to_have_count(4)
        expect(page.locator('tr[data-bot=ace]')).to_have_count(4 if hosted else 0)
        page.wait_for_function('rosterSamples.length === 2')
        first, second = page.evaluate('rosterSamples')
        assert bool(sockets) == hosted, sockets
        assert page.evaluate("window.compactRoster") == hosted
        for snapshot in (first, second):
            assert len(snapshot) == (8 if hosted else 4)
            for side, skill, models in [('blue' if hosted else None, 'cadet', enemies),
                                        ('red', 'ace', allies)]:
                if side == 'red' and not hosted:
                    continue
                flight = [row for row in snapshot if row.get('team') == side]
                assert len(flight) == 4 and all(row['skill'] == skill for row in flight), snapshot
                order = [row['model'] for row in flight]
                assert order == models, flight
        for before, after in zip(first, second):
            assert before['id'] == after['id'] and before['model'] == after['model']
            assert before['position'] != after['position']
        assert not errors, errors
        print('Hosted teams' if hosted else 'Offline FFA', 'moving aircraft', [r['model'] for r in first])
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio','--enable-unsafe-swiftshader'])
    try:
        check(browser, False)
        check(browser, True)
    finally:
        browser.close()
