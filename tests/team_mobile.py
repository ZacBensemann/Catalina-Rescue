"""Edge touch emulation, not a physical phone. Run tests/hosted.py --only team_mobile."""
import json
import os
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)

# Approximate Galaxy S24 Ultra CSS dimensions with space for browser controls.
portrait = dict(width=412, height=846)
landscape = dict(width=915, height=360)


def rotate(page, viewport):
    page.set_viewport_size(viewport)
    # The game applies visualViewport changes on the next animation frame.
    screen = page.locator('#flight-screen')
    for axis, pixels in viewport.items():
        expect(screen).to_have_css(axis, f'{pixels}px')


def reachable(page, selector):
    element = page.locator(selector)
    expect(element).to_be_visible()
    element.evaluate("el => el.scrollIntoView({block:'center', inline:'nearest'})")
    expect(element).to_be_in_viewport(ratio=0.99)
    # A visible control can still be obscured by a fixed button or touch stick.
    element.tap(trial=True, timeout=10000)
    return element


def touch(session, event, x=0, y=0):
    points = [] if event == 'touchEnd' else [dict(x=x, y=y)]
    session.send('Input.dispatchTouchEvent', dict(type=event, touchPoints=points))


def check_flight(page, session, poses, shots):
    stick = reachable(page, '#touch-stick').bounding_box()
    fire = reachable(page, '#touch-fire').bounding_box()
    finger = dict(id=1, x=stick['x']+stick['width']/2, y=stick['y']+stick['height']/2)
    trigger = dict(id=2, x=fire['x']+fire['width']/2, y=fire['y']+fire['height']/2)
    poses.clear()
    shots.clear()
    session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[finger]))
    try:
        finger['x'] += stick['width']*.32
        session.send('Input.dispatchTouchEvent', dict(type='touchMove', touchPoints=[finger]))
        session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[finger, trigger]))
        for _ in range(50):
            page.wait_for_timeout(100)
            if poses and len(shots) >= 2:
                x, y, z, w = poses[-1][3:7]
                # Vertical component of the aircraft's local right axis.
                if abs(2*(x*y + z*w)) > .1:
                    break
        else:
            raise AssertionError(f'No simultaneous bank and fire ({len(poses)} poses, {len(shots)} shots)')
    finally:
        touch(session, 'touchEnd')
    expect(page.locator('#touch-stick i')).to_have_css('transform', 'none')
    page.wait_for_timeout(250)
    n = len(shots)
    page.wait_for_timeout(500)
    assert len(shots) == n, 'Trigger stuck after touch release'
    print('Two-finger bank and fire sent over the relay, controls released')


def check_push_to_talk(page, session):
    hold = reachable(page, '#voice-hold')
    expect(hold).to_have_attribute('aria-pressed', 'false')
    box = hold.bounding_box()
    touch(session, 'touchStart', box['x'] + box['width']/2, box['y'] + box['height']/2)
    try:
        expect(hold).to_have_attribute('aria-pressed', 'true')
    finally:
        touch(session, 'touchEnd')
    expect(hold).to_have_attribute('aria-pressed', 'false')


def check_voice(page, session):
    reachable(page, '#voice-toggle').tap()
    reachable(page, '#voice-enable').tap()
    expect(page.locator('#voice-hold')).to_be_visible()
    team = reachable(page, '#voice-team')
    expect(team).not_to_be_checked()
    team.tap()
    expect(team).to_be_checked()
    check_push_to_talk(page, session)
    expect(team).to_be_checked()
    reachable(page, '#voice-team').tap()
    expect(team).not_to_be_checked()
    check_push_to_talk(page, session)
    reachable(page, '#voice-leave').tap()
    expect(page.locator('#voice-hold')).to_be_hidden()
    reachable(page, '#voice-toggle').tap()
    expect(page.locator('#voice-panel')).to_be_hidden()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream', '--mute-audio'])
    page = browser.new_page(viewport=portrait, has_touch=True, is_mobile=True, device_scale_factor=3.5)
    session = page.context.new_cdp_session(page)
    errors = []
    poses, shots = [], []
    def observe(raw):
        msg = json.loads(raw)
        if msg.get('kind') == 'arenaPose':
            poses.append(msg['data']['pose'])
        elif msg.get('kind') == 'arenaShot':
            shots.append(msg['data']['shot'])
    page.on('websocket', lambda ws: ws.on('framesent', observe))
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url + '/?host=1')
    expect(page.locator('#link-room-code')).to_be_visible()
    page.tap('#link-back')
    choose_sortie(page, 'dogfight', touch=True)
    fields = {'#fight-rules': 'teams', '#round-end': 'kills', '#team-limit': '30', '#bot-enemies': '8',
              '#enemy-skill': 'cadet', '#bot-allies': '7', '#ally-skill': 'ace'}
    for selector, value in fields.items():
        reachable(page, selector).select_option(value)
    rotate(page, landscape)
    for selector, value in fields.items():
        expect(reachable(page, selector)).to_have_value(value)
    reachable(page, '#btn-run').tap()
    expect(page.locator('#touch-stick')).to_be_visible()
    expect(page.locator('#arena-team-score')).to_be_visible()
    expect(page.locator('#arena-goal')).to_contain_text('First to 30')
    expect(page.locator('#arena-clock')).to_be_hidden()
    print('Host retained the 30-kill goal without a timer and bot selections through rotation')
    check_flight(page, session, poses, shots)

    reachable(page, '#arena-toggle').tap()
    rows = '#arena-scores tbody tr'
    expect(page.locator(rows)).to_have_count(16)
    expect(page.locator(rows + '[data-team=red][aria-current=true]')).to_have_count(1)
    expect(page.locator(rows + '[data-team=red][data-bot=ace]')).to_have_count(7)
    expect(page.locator(rows + '[data-team=blue][data-bot=cadet]')).to_have_count(8)
    scores = page.locator('#arena-list')
    expect(scores).to_be_in_viewport(ratio=0.99)
    assert scores.evaluate('el => el.scrollHeight > el.clientHeight && el.scrollTop === 0')
    box = scores.bounding_box()
    x = box['x'] + box['width']/2
    # Tapping during momentum scrolling only stops the fling on mobile Chromium.
    scores.evaluate("""el => {
        window.rankingScroll = new Promise(resolve =>
            el.addEventListener('scrollend', () => resolve(el.scrollTop), {once:true}))
    }""")
    touch(session, 'touchStart', x, box['y'] + box['height']*.8)
    try:
        for i in range(1, 7):
            touch(session, 'touchMove', x, box['y'] + box['height']*(.8 - .1*i))
    finally:
        touch(session, 'touchEnd')
    page.wait_for_function('async () => (await window.rankingScroll) > 0')
    reachable(page, '#arena-toggle').tap()
    expect(scores).to_be_hidden()
    print('16-player standings opened, scrolled by touch and collapsed')

    check_voice(page, session)
    rotate(page, portrait)
    check_voice(page, session)
    assert not errors, errors
    print('Synthetic microphone join, Team and Room push-to-talk, release and leave passed in both orientations')
    page.reload()
    expect(page.locator('#link-room-code')).to_be_visible()
    page.tap('#link-back')
    choose_sortie(page, 'dogfight', touch=True)
    # Loopback only. Keep this replay fixture to one kill using the legacy relay rule.
    page.eval_on_selector('#team-limit', "s => s.add(new Option('First to 1 kill', '1'))")
    for selector, value in {**fields, '#team-limit': '1'}.items():
        reachable(page, selector).select_option(value)
    reachable(page, '#btn-run').tap()
    results = page.locator('#arena-results')
    expect(results).to_be_visible(timeout=90000)
    for viewport in (portrait, landscape):
        rotate(page, viewport)
        expect(page.locator('#arena-winner')).to_be_in_viewport(ratio=.99)
        expect(page.locator(rows)).to_have_count(16)
        expect(page.locator('#arena-rematch')).to_be_in_viewport(ratio=.99)
        reachable(page, '#arena-rematch')
    page.tap('#arena-rematch')
    expect(results).to_be_hidden()
    expect(page.locator('#arena-goal')).to_contain_text('First to 1')
    expect(page.locator(rows)).to_have_count(16)
    assert not errors, errors
    print('Both orientations showed winner and rematch, touch restarted all 16 pilots')
    browser.close()
