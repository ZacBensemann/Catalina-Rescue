"""Local three-pilot Team Deathmatch radio test with real WebRTC decoding."""
import os
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)

# The host is the sole transmitter. Inspect decoded energy across both guest
# connections so a local playback mute cannot masquerade as sender isolation.
observe = """
window.links = [];
window.RTCPeerConnection = class extends RTCPeerConnection {
    constructor(...args) {
        super(...args);
        links.push(this);
    }
};
window.energy = async () => {
    const live = links.filter(pc => pc.connectionState === 'connected');
    if (live.length !== 2) throw Error('Expected two connected calls per pilot');
    const reports = await Promise.all(live.map(pc => pc.getStats()));
    return reports.flatMap(report => [...report.values()])
        .filter(r => r.type === 'inbound-rtp' && r.kind === 'audio')
        .reduce((total, r) => total + r.totalAudioEnergy, 0);
};
"""


def measure(phase, team_only):
    # Drain audio queued before the change, then span several fake mic pulses.
    host.wait_for_timeout(1000)
    before = [page.evaluate('energy()') for page in (ally, enemy)]
    host.wait_for_timeout(3000)
    friendly, opposing = [page.evaluate('energy()') - start
                          for page, start in zip((ally, enemy), before)]
    print(f'{phase} decoded energy: ally {friendly:.8g}, enemy {opposing:.8g}')
    assert friendly > 1e-6, 'Teammate did not receive the microphone'
    if team_only:
        assert abs(opposing) < 1e-8, 'Enemy received team audio'
    else:
        assert opposing > 1e-6, 'Enemy did not receive room audio'


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
        '--enable-unsafe-swiftshader', '--mute-audio'])
    errors = []

    def pilot(query):
        page = browser.new_page(viewport=dict(width=1024, height=720))
        page.add_init_script(observe)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url + '/?' + query)
        expect(page.locator('#link-room-code')).to_be_visible()
        if query.startswith('crew'):
            page.click('[data-station=wingman]')
        page.click('#voice-toggle')
        page.click('#voice-enable')
        return page

    try:
        host = pilot('host=1')
        join = 'crew=1&code=' + host.locator('#link-room-code').inner_text()
        enemy = pilot(join)
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        ally = pilot(join)
        expect(host.locator('#link-count')).to_have_text('3 / 3 READY')
        for page in (host, enemy, ally):
            expect(page.locator('#voice-status')).to_contain_text('2 connected')
            page.click('#voice-toggle')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'teams')
        host.select_option('#round-end', 'kills')
        host.select_option('#team-limit', '10')
        host.click('#btn-run')
        for page, team in ((host, 'red'), (enemy, 'blue'), (ally, 'red')):
            expect(page.locator('#arena-scores tr[aria-current=true]')).to_have_attribute('data-team', team)

        host.bring_to_front()
        host.click('#voice-toggle')
        channel = host.locator('#voice-team')
        expect(channel).not_to_be_checked()
        mic = host.locator('#voice-open')
        for phase, team_only in [('Room', False), ('Team', True), ('Room restored', False)]:
            channel.set_checked(team_only)
            expect(mic).to_have_attribute('aria-pressed', 'false')
            mic.click()
            expect(mic).to_have_attribute('aria-pressed', 'true')
            measure(phase, team_only)
        mic.click()
        assert not errors, errors
    finally:
        browser.close()
