"""Check brief local hit confirmation using hosted.py --only gun_feedback."""
import json
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')

expect.set_options(timeout=30000)
pilot = dict(gunHits=4, kills=0)
bot = dict(gunHits=2)


def local_relay(socket):
    server = socket.connect_to_server()

    def deliver(raw):
        if isinstance(raw, str):
            packet = json.loads(raw)
            if packet.get('kind') == 'arenaState':
                # Simulate only the incoming counters. No pilot fires a shot.
                for row in packet['data']['rows']:
                    row.update(bot if row.get('bot') else pilot)
                raw = json.dumps(packet)
        socket.send(raw)

    server.on_message(deliver)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route_web_socket(url.replace('http:', 'ws:') + '/**', local_relay)
        # Catch even a transient flash during initial scoreboard setup.
        page.add_init_script("""(() => {
            window.hitPulses = 0;
            new MutationObserver(records => {
                for (const r of records) {
                    if (r.target.id === 'gun-hit' && r.oldValue !== null && !r.target.hidden)
                        window.hitPulses++;
                }
            }).observe(document, {subtree:true, attributeFilter:['hidden'], attributeOldValue:true});
        })()""")
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        page.click('#link-back')
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'arena')
        page.select_option('#bot-enemies', '1')
        page.select_option('#enemy-skill', 'cadet')
        page.click('#btn-run')
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        kills = page.locator('#arena-scores tr[aria-current=true] td:nth-child(3)')
        marker = page.locator('#gun-hit')
        expect(marker).to_have_text('HIT')
        expect(kills).to_have_text('0')
        # Use a scoreboard change to know the new packet reached the HUD.
        bot['gunHits'] += 1
        pilot['kills'] = 1
        expect(kills).to_have_text('1')
        expect(marker).to_be_hidden()
        assert page.evaluate('window.hitPulses') == 0, 'Baseline, bot hit or kill triggered HIT'

        pilot['gunHits'] += 1
        marker.wait_for(state='visible', timeout=5000)
        marker.wait_for(state='hidden', timeout=2000)
        pilot['kills'] = 2
        expect(kills).to_have_text('2')
        assert page.evaluate('window.hitPulses') == 1, 'Repeated totals retriggered HIT'
        pilot.update(gunHits=0, kills=0)
        expect(kills).to_have_text('0')
        assert page.evaluate('window.hitPulses') == 1, 'Counter reset triggered HIT'
        pilot['gunHits'] = 1
        marker.wait_for(state='visible', timeout=5000)
        marker.wait_for(state='hidden', timeout=2000)
        assert page.evaluate('window.hitPulses') == 2
        assert not errors, errors
        print('Confirmed local hits pulsed once each, including after a counter reset')
    finally:
        browser.close()
