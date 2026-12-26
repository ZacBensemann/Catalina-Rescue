"""Three real WebRTC pilots. Run via tests/hosted.py --only nearby_voice."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)

# Fix outbound positions so the referee sees reproducible 3D separations.
# The host can also lose its arena feed without dropping its WebRTC calls.
# Leave routing, peer tracks, signaling and the audio decoder untouched.
fixture = """
window.links = [];
window.dropArena = false;
window.RTCPeerConnection = class extends RTCPeerConnection {
    constructor(...args) {
        super(...args);
        links.push(this);
    }
};
window.energy = async () => {
    const live = links.filter(pc => pc.connectionState === 'connected');
    if (live.length !== 2) throw Error('Expected both calls to stay connected');
    const reports = await Promise.all(live.map(pc => pc.getStats()));
    return reports.flatMap(report => [...report.values()])
        .filter(r => r.type === 'inbound-rtp' && r.kind === 'audio')
        .reduce((sum, r) => sum + r.totalAudioEnergy, 0);
};
window.WebSocket = class extends WebSocket {
    constructor(...args) {
        super(...args);
        this.addEventListener('message', e => {
            if (dropArena && typeof e.data === 'string' &&
                JSON.parse(e.data).kind === 'arenaState') e.stopImmediatePropagation();
        });
    }
    send(raw) {
        if (typeof raw !== 'string') return super.send(raw);
        const msg = JSON.parse(raw);
        if (msg.kind !== 'arenaPose') return super.send(raw);
        msg.data.pose = [...window.testPosition, 0,0,0,1, 0,0,0];
        msg.data.onWater = false;
        return super.send(JSON.stringify(msg));
    }
};
"""


def verify_audio(phase, enemy_hears, ally_hears):
    # Allow the jitter buffer to drain before sampling several mic pulses.
    host.wait_for_timeout(1000)
    before = [p.evaluate('energy()') for p in (enemy, ally)]
    host.wait_for_timeout(3000)
    for page, label, hears, baseline in zip((enemy, ally), ('enemy', 'ally'),
                                            (enemy_hears, ally_hears), before):
        delta = page.evaluate('energy()') - baseline
        print(f'{phase} {label} decoded energy {delta:.8g}')
        if hears:
            assert delta > 1e-6, f'{phase}: {label} did not receive audio'
        else:
            assert abs(delta) < 1e-8, f'{phase}: {label} received private audio'


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
        '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling'])
    errors = []

    def pilot(query, position):
        page = browser.new_page(viewport=dict(width=1024, height=720))
        page.add_init_script(fixture)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url + '/?' + query)
        page.evaluate('pos => window.testPosition = pos', position)
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        if query.startswith('crew'):
            page.click('[data-station=wingman]')
        page.click('#voice-toggle')
        page.click('#voice-enable')
        return page

    try:
        host = pilot('host=1', [0, 500, 0])
        join = 'crew=1&code=' + host.locator('#link-room-code').inner_text()
        enemy = pilot(join, [400, 500, 0])
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        ally = pilot(join, [0, 1600, 0])
        expect(host.locator('#link-count')).to_have_text('3 / 3 READY')
        for page in (host, enemy, ally):
            expect(page.locator('#voice-status')).to_contain_text('2 connected')
            page.click('#voice-toggle')

        host.bring_to_front()
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'teams')
        host.select_option('#bot-allies', '0')
        host.select_option('#bot-enemies', '0')
        host.click('#btn-run')
        for page, side in ((host, 'red'), (enemy, 'blue'), (ally, 'red')):
            expect(page.locator('#arena-scores tr[aria-current=true]')).to_have_attribute('data-team', side)
        host.click('#voice-toggle')
        near = host.locator('#voice-nearby')
        team = host.locator('#voice-team')
        audience = host.locator('#voice-audience')
        mic = host.locator('#voice-open')
        expect(near).not_to_be_checked()
        team.check()
        mic.click()
        expect(mic).to_have_attribute('aria-pressed', 'true')
        near.check()
        expect(team).not_to_be_checked()
        expect(mic).to_have_attribute('aria-pressed', 'false')
        expect(audience).to_contain_text('Nearby · 1 connected')
        mic.click()
        verify_audio('Near opponent, distant ally overhead', True, False)

        enemy.evaluate('window.testPosition = [1100, 500, 0]')
        expect(audience).to_contain_text('Nearby · 0 connected')
        verify_audio('Nobody nearby', False, False)
        ally.evaluate('window.testPosition = [0, 1200, 0]')
        expect(audience).to_contain_text('Nearby · 1 connected')
        if mic.get_attribute('aria-pressed') == 'false':
            mic.click()
        verify_audio('Ally descends into range', False, True)

        host.evaluate('window.dropArena = true')
        expect(audience).to_contain_text('Nearby unavailable')
        expect(near).to_be_checked()
        expect(mic).to_have_attribute('aria-pressed', 'false')
        expect(mic).to_be_disabled()
        verify_audio('Arena feed lost', False, False)
        host.evaluate('window.dropArena = false')
        expect(audience).to_contain_text('Nearby · 1 connected')
        expect(mic).to_have_attribute('aria-pressed', 'false')
        near.uncheck()
        expect(team).not_to_be_checked()
        mic.click()
        verify_audio('Explicit switch to room', True, True)
        mic.click()
        assert not errors, errors
    finally:
        browser.close()
