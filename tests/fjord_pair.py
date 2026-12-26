"""Private invite only. Run hosted.py --only fjord_pair or python tests/fjord_pair.py --live."""
import re
from math import dist

from playwright.sync_api import expect, sync_playwright
from queenstown_battle import live, lobby, pair, shots

expect.set_options(timeout=45000)


def capture(page, label):
    suffix = '-live' if live else ''
    page.screenshot(path=shots / f'fjord-pair-{label}{suffix}.jpg', quality=93, scale='css',
                    mask=[page.locator('#link-room-code:visible, #link-invite:visible, '
                                       '#crew-link-open:visible, #link-code:visible')])


def check(browser):
    plans, frames, poses = [], [], {}

    def receive(msg):
        if msg.get('kind') == 'flightPlan':
            plans.append(msg['data'])
        if msg.get('t') == 'snap' and (msg.get('x') or {}).get('flightId') is not None:
            frames.append((msg['x'], msg['s'][:3]))

    def observe_host(msg):
        if msg.get('t') == 'wing' and msg.get('flightId') is not None:
            poses.setdefault(msg['flightId'], []).append(msg['s'][:3])

    # pair() always creates a new private host, then loads only its exact invitation code.
    host, wing, room, errors = pair(browser, 'coop-fjord', receive, observe_host)
    expect(host.locator('#link-publish')).to_have_attribute('aria-pressed', 'false')
    expect(wing.locator('#link-briefing')).to_have_attribute('data-map', 'milford')
    expect(wing.locator('#link-briefing')).to_contain_text('Fjord Pursuit')
    wing.click('#link-back')
    picker = wing.locator('#fjord-route')
    expect(picker).to_be_visible()
    expect(picker).to_be_disabled()
    expect(picker).to_have_value('0')
    for route, name in [('2', 'Stirling Switchback'), ('1', 'Homeward Run')]:
        host.select_option('#fjord-route', route)
        expect(picker).to_have_value(route)
        expect(picker.locator('option:checked')).to_have_text(name)
        expect(picker).to_be_disabled()
        plan = plans[-1]
        assert plan['choice'] == 'coop-fjord' and plan['map'] == 'milford', plan
        assert plan['milford'] and plan['fjord'] and not plan['selectable'], plan
        assert plan['wingMode'] == 'locked' and name in plan['brief'], plan
        fields = plan['fields']
        assert (fields['fjord-route'], fields['nz-plane'], fields['nz-start']) == (route, 'corsair', 'air'), fields
    for page in (host, wing):
        expect(page.locator('#nz-options')).to_be_hidden()
        expect(page.locator('#pacific-map')).to_be_hidden()
        expect(page.locator('#fjord-options')).to_contain_text('F4U Corsair')
        expect(page.locator('#fjord-route-note')).to_contain_text('Bowen approach')
    capture(wing, 'brief')
    host.click('#btn-run')
    for page in (host, wing):
        panel = page.locator('#fjord-pursuit')
        expect(panel).to_be_visible(timeout=60000)
        expect(panel).to_have_attribute('data-phase', 'recon')
        expect(panel).to_have_attribute('data-point', '0')
        expect(page.locator('#hud-mission-pill')).to_have_text('FJORD PURSUIT / 0 PTS')
        expect(page.locator('#fjord-objective')).to_contain_text(re.compile('boat', re.I))
        expect(page.locator('#fjord-timer')).to_have_text(re.compile(r'^\d:\d\d$'))
        expect(page.locator('#fjord-course')).to_contain_text('°')
        expect(page.locator('#fjord-threat')).to_be_hidden()
        expect(page.locator('#fjord-lock')).to_be_hidden()
    expect(wing.locator('.formation-guide')).to_contain_text('Lead ·')
    expect(host.locator('.formation-guide')).to_contain_text('Wing ·')
    capture(host, 'recon')

    # The Homeward Run starts trimmed toward the boat. Both pilots fly the approach
    # unassisted. One shared marker crossing must award the same score to both.
    for page in (host, wing):
        panel = page.locator('#fjord-pursuit')
        expect(panel).to_have_attribute('data-phase', 'escape', timeout=90000)
        expect(panel).to_have_attribute('data-point', '1')
        expect(page.locator('#fjord-objective')).to_have_text('Sound entrance')
        expect(page.locator('#fjord-threat')).to_be_visible()
        lock = page.locator('progress#fjord-lock')
        assert 0 <= lock.evaluate('p => p.value') <= 1
    escape = [x['fjord'] for x, _ in frames if x.get('fjord', {}).get('phase') == 'escape']
    assert escape, 'No shared escape state after scouting the boat'
    score = escape[0]['score']
    assert 100 <= score <= 150, score
    for page in (host, wing):
        expect(page.locator('#hud-mission-pill')).to_have_text(f'FJORD PURSUIT / {score} PTS')
    capture(wing, 'escape')
    lobby(host, wing, room)
    expect(host.locator('#link-publish')).to_have_attribute('aria-pressed', 'false')
    assert not errors, errors

    flight = frames[0][0]['flightId']
    wing_track = poses.get(flight, [])
    assert len(wing_track) >= 5 and dist(wing_track[0], wing_track[-1]) > 30, len(wing_track)
    assert dist(frames[0][1], frames[-1][1]) > 500
    assert frames[0][0]['fjord']['phase'] == 'recon'
    remaining = 360
    for x, _ in frames:
        assert x['flightId'] == flight and x['milford'] and x['alpineFlight'], x
        assert not any(x.get(k) for k in ('wanaka', 'queenstown', 'tasmanArena', 'alpineRescue', 'alpineSpawn')), x
        assert x['alpineModel'] == 'corsair' and x['alpineStart'] == 'air', x
        state = x['fjord']
        assert state['routeIndex'] == 1 and 0 <= state['seconds'] <= remaining, state
        remaining = state['seconds']
        assert 0 <= state['lock'] <= 1
        if state['phase'] == 'recon':
            assert state['point'] == state['score'] == 0 and not state['hunters'], state
        elif state['phase'] == 'escape':
            assert state['point'] >= 1 and len(state['hunters']) == 2, state
            if state['point'] == 1:
                assert state['score'] == score
    print('Private Corsair pair scouted the boat, shared', score, 'points and returned to the same room.')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'])
    try:
        check(browser)
    finally:
        browser.close()
