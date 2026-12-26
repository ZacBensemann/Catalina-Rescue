"""Crash using flight controls and verify visible impact hold and clean retry."""
import argparse
import json
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
parser.add_argument('--arena-only', action='store_true')
args = parser.parse_args()
url = 'https://mayday-pacific.fly.dev' if args.live else os.environ['GAME_URL'].rstrip('/')
if not args.live and not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def crash(page, mode, touch=False):
    press = page.tap if touch else page.click
    name = mode + ('-mobile' if touch else '')
    impact = 'GROUND IMPACT' if mode == 'tasman' else 'WATER IMPACT'
    flight = page.locator('#touch-stick' if touch else '#hud-alt')
    page.goto(url)
    choose_sortie(page, mode, touch=touch)
    if mode == 'tasman':
        page.select_option('#nz-plane', 'cessna')
        page.select_option('#nz-start', 'air')
    else:
        page.select_option('#pacific-plane', 'catalina')
    press('#btn-run')
    expect(flight).to_be_visible()
    if not touch:
        page.mouse.move(512, 360)
    # Check the modal's actual state too. A CSS rule temporarily hides the
    # entire HUD while the impact banner is up, even if scores arrived early.
    page.evaluate("""() => {
      const fate = document.querySelector('#duel-fate');
      const modal = document.querySelector('#hud-end-modal');
      const times = window.crashTimes = {};
      const observer = new MutationObserver(() => {
        if (fate.textContent.includes('IMPACT') && fate.getClientRects().length)
          times.impact ??= performance.now();
        if (times.impact && !fate.textContent) times.clear ??= performance.now();
        if (!modal.classList.contains('hidden')) {
          times.end = performance.now();
          observer.disconnect();
        }
      });
      observer.observe(fate, {childList:true});
      observer.observe(modal, {attributes:true, attributeFilter:['class']});
    }""")
    if touch:
        # Push the real virtual stick forward until impact.
        box = flight.bounding_box()
        finger = dict(id=1, x=box['x'] + box['width'] * .5, y=box['y'] + box['height'] * .10)
        session = page.context.new_cdp_session(page)
        session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[finger]))
    else:
        page.keyboard.down('w')
    try:
        page.wait_for_function('crashTimes.impact || crashTimes.end', timeout=60000)
    finally:
        if touch:
            session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
            session.detach()
        else:
            page.keyboard.up('w')
    times = page.evaluate('crashTimes')
    assert 'impact' in times and 'end' not in times, (mode, times, page.locator('#end-title').text_content())
    fate = page.locator('#duel-fate')
    expect(fate).to_be_visible()
    expect(fate).to_contain_text(impact, timeout=1500)
    detail = fate.locator('.crash-fate span')
    if detail.count():
        expect(detail).to_be_in_viewport(ratio=.98, timeout=1500)
        caption = detail.inner_text().strip()
    else:
        caption = fate.get_attribute('data-detail') or fate.inner_text().replace(impact, '').strip()
    assert re.search(r'\b(?:Crew|Pilot)\b', caption, re.I), (name, caption)
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    page.wait_for_timeout(550)
    page.screenshot(path=shots / f'crash-{name}.jpg')
    page.wait_for_timeout(950)
    page.screenshot(path=shots / f'crash-{name}-wreck.jpg')
    expect(page.locator('#end-title')).to_be_visible()
    times = page.evaluate('crashTimes')
    hold = min(times['clear'], times['end']) - times['impact']
    assert hold >= 2000, (mode, times)
    title = page.locator('#end-title').text_content()
    assert title and 'ACCOMPLISHED' not in title, title
    expect(page.locator('#btn-end-restart')).to_be_enabled()
    press('#btn-end-restart')
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    expect(page.locator('#duel-fate')).to_be_empty()
    expect(flight).to_be_visible()
    expect(page.locator('#hud-mission-pill')).to_contain_text('C172' if mode == 'tasman' else 'FREE FLIGHT')
    if touch:
        assert not flight.locator('i').evaluate('el => el.style.transform'), 'Stick remained held on retry'
    page.wait_for_function("parseFloat(document.querySelector('#hud-alt').textContent)>100")
    print(f'{name}: {title}, {caption}, impact visible for {hold:.0f} ms, retry passed')


def arena_crash(page, browser):
    position = []
    def observe(raw):
        msg = json.loads(raw)
        if msg.get('kind') == 'arenaPose':
            position[:] = msg['data']['pose']
    page.on('websocket', lambda ws: ws.on('framesent', observe))
    page.goto(url + '/?host=1')
    expect(page.locator('#link-room-code')).to_be_visible()
    code = page.locator('#link-room-code').inner_text()
    guest = browser.new_page(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True)
    guest.on('pageerror', lambda error: errors.append(str(error)))
    try:
        guest.goto(url + '/?crew=1&code=' + code)
        guest.tap('[data-station=wingman]')
        expect(page.locator('#link-count')).to_have_text('2 / 2 READY')
        page.click('#link-back')
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'arena')
        page.click('#btn-run')
        expect(guest.locator('#touch-stick')).to_be_visible()
        page.bring_to_front()
        expect(page.locator('#hud-alt')).to_be_visible()
        page.mouse.move(512, 360)
        # Follow vertical speed to hold the dive from a higher arena start.
        held = False
        try:
            for step in range(160):
                label = page.locator('#duel-fate').text_content()
                if label:
                    print('Arena replay',label)
                    page.screenshot(path=shots / 'crash-arena.jpg')
                    break
                if position:
                    if step%25==0:
                        print('Dive altitude and vertical speed',round(position[1]),round(position[8]),page.locator('#run-guide').text_content(),errors[:1])
                    if not held and position[8]>-35:
                        page.keyboard.down('w')
                        held = True
                    elif held and position[8]<-50:
                        page.keyboard.up('w')
                        held = False
                page.wait_for_timeout(150)
            expect(page.locator('#duel-fate')).to_contain_text('IMPACT', timeout=2000)
        finally:
            page.keyboard.up('w')
        expect(guest.locator('#touch-stick')).to_be_visible()
        expect(guest.locator('#hud-end-modal')).to_be_hidden()
        expect(page.locator('#duel-fate')).to_be_empty()
        launch=page.locator('#kit-respawn')
        if launch.is_visible():
            expect(launch).to_be_enabled()
            launch.click()
            expect(launch).to_be_hidden()
        expect(page.locator('#run-guide')).not_to_contain_text('RESPAWN')
        expect(page.locator('#hud-reticle')).to_be_visible()
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        print('Free-for-all crash, continuing phone guest and pilot respawn passed')
    finally:
        guest.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    page = browser.new_page(viewport=dict(width=1024, height=720))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        for mode in (() if args.arena_only else ('free', 'tasman')):
            crash(page, mode)
            assert not errors, errors
        if not args.arena_only:
            mobile = browser.new_page(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True)
            mobile.on('pageerror', lambda error: errors.append(str(error)))
            try:
                for mode in ('free', 'tasman'):
                    crash(mobile, mode, touch=True)
                    assert not errors, errors
            finally:
                mobile.close()
        arena_crash(page, browser)
        assert not errors, errors
    finally:
        browser.close()
