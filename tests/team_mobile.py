"""Edge touch emulation, not a physical phone. Run tests/hosted.py --only team_mobile."""
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)

# Approximate Galaxy S24 Ultra CSS dimensions with space for browser controls.
portrait = dict(width=412, height=846)
landscape = dict(width=915, height=360)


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


def check_voice(page, session):
    reachable(page, '#voice-toggle').tap()
    reachable(page, '#voice-enable').tap()
    hold = reachable(page, '#voice-hold')
    expect(hold).to_have_attribute('aria-pressed', 'false')
    box = hold.bounding_box()
    touch(session, 'touchStart', box['x'] + box['width']/2, box['y'] + box['height']/2)
    try:
        expect(hold).to_have_attribute('aria-pressed', 'true')
    finally:
        touch(session, 'touchEnd')
    expect(hold).to_have_attribute('aria-pressed', 'false')
    reachable(page, '#voice-leave').tap()
    expect(hold).to_be_hidden()
    reachable(page, '#voice-toggle').tap()
    expect(page.locator('#voice-panel')).to_be_hidden()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream', '--mute-audio'])
    page = browser.new_page(viewport=portrait, has_touch=True, is_mobile=True, device_scale_factor=3.5)
    session = page.context.new_cdp_session(page)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url + '/?host=1')
    expect(page.locator('#link-room-code')).to_be_visible()
    page.tap('#link-back')
    page.tap('[data-sortie=dogfight]')
    fields = {'#fight-rules': 'teams', '#team-limit': '0', '#bot-enemies': '8',
              '#enemy-skill': 'cadet', '#bot-allies': '7', '#ally-skill': 'ace'}
    for selector, value in fields.items():
        reachable(page, selector).select_option(value)
    page.set_viewport_size(landscape)
    for selector, value in fields.items():
        expect(reachable(page, selector)).to_have_value(value)
    reachable(page, '#btn-run').tap()
    expect(page.locator('#touch-stick')).to_be_visible()
    expect(page.locator('#arena-team-score')).to_be_visible()
    print('Host retained unlimited team setup and bot selections through rotation')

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
    touch(session, 'touchStart', x, box['y'] + box['height']*.8)
    try:
        for i in range(1, 7):
            touch(session, 'touchMove', x, box['y'] + box['height']*(.8 - .1*i))
    finally:
        touch(session, 'touchEnd')
    page.wait_for_function("document.querySelector('#arena-list').scrollTop > 0")
    reachable(page, '#arena-toggle').tap()
    expect(scores).to_be_hidden()
    print('16-player standings opened, scrolled by touch and collapsed')

    check_voice(page, session)
    page.set_viewport_size(portrait)
    check_voice(page, session)
    assert not errors, errors
    print('Synthetic microphone join, push-to-talk, release and leave passed in both orientations')
    browser.close()
