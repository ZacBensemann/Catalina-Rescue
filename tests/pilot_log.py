"""Local pilot logbook regression. Run via tests/hosted.py --only pilot_log."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)
key = 'mayday.pilotLog.v1'
rows = '#pilot-log-history > li'


def check_flight(page):
    page.goto(url)
    trigger = page.locator('#btn-pilot-log')
    dialog = page.locator('#pilot-log')
    close = page.locator('#pilot-log-close')
    trigger.focus()
    page.keyboard.press('Enter')
    expect(page.locator('#pilot-log:modal')).to_be_visible()
    expect(close).to_be_focused()
    expect(page.locator('#pilot-log-empty')).to_be_visible()
    expect(page.locator(rows)).to_have_count(0)
    page.screenshot(path=shots / 'pilot-log-empty.jpg')
    page.keyboard.press('Escape')
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    page.keyboard.press('Enter')
    expect(dialog).to_have_count(1)
    expect(page.locator('#pilot-log:modal')).to_be_visible()
    close.click()
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    print('Keyboard open, Escape, reopen and Close restored lobby focus')
    page.click('[data-sortie=free]')
    page.select_option('#pacific-plane', 'catalina')
    page.click('#btn-run')
    expect(page.locator('#hud-alt')).to_be_visible()
    page.mouse.move(512, 360)
    page.keyboard.down('w')
    try:
        expect(page.locator('#duel-fate')).to_contain_text('IMPACT', timeout=60000)
    finally:
        page.keyboard.up('w')
    expect(page.locator('#end-title')).to_be_visible()
    page.click('#btn-end-lobby')
    page.click('#btn-pilot-log')
    expect(page.locator(rows)).to_have_count(1)
    expect(page.locator('#pilot-log-empty')).to_be_hidden()
    page.reload()
    page.click('#btn-pilot-log')
    expect(page.locator(rows)).to_have_count(1)
    saved = page.evaluate("key => JSON.parse(localStorage.getItem(key))", key)
    assert len(saved) == 1 and saved[0]['seconds'] > 0, saved
    record = saved[0]
    assert 'catalina' in record['aircraft'].lower(), record
    expect(page.locator(rows)).to_contain_text(record['aircraft'], ignore_case=True)
    page.screenshot(path=shots / 'pilot-log-flight.jpg')
    print('Free Flight crash persisted exactly once through debrief, lobby and reload')
    return record


def check_touch(page, record):
    # Seed a separate isolated phone context with enough flights to overflow.
    page.goto(url)
    page.evaluate("""([key,record]) => localStorage.setItem(key, JSON.stringify(
        Array.from({length: 24}, (_, i) => ({...record, at:record.at-i*3600000}))
    ))""", [key, record])
    page.reload()
    page.tap('#btn-pilot-log')
    scroll = page.locator('#pilot-log-scroll')
    expect(scroll).to_be_visible()
    expect(page.locator(rows).first).to_be_visible()
    assert scroll.evaluate('el => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth + 1')
    page.screenshot(path=shots / 'pilot-log-phone.jpg')
    session = page.context.new_cdp_session(page)
    box = scroll.bounding_box()
    def finger(kind, y):
        point = dict(x=box['x'] + box['width']*.5, y=box['y'] + box['height']*y)
        session.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=[point]))
    scroll.evaluate("""el => el.addEventListener('scrollend',
        () => el.dataset.scrolled = String(el.scrollTop > 0), {once:true})""")
    finger('touchStart', .85)
    try:
        for i in range(1, 8):
            finger('touchMove', .85-i*.1)
    finally:
        session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
    expect(scroll).to_have_attribute('data-scrolled', 'true')
    page.screenshot(path=shots / 'pilot-log-phone-scrolled.jpg')
    page.tap('#pilot-log-close')
    expect(page.locator('#pilot-log')).to_be_hidden()
    print('Portrait logbook opened, scrolled by touch and closed')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    errors = []
    try:
        desktop = browser.new_page(viewport=dict(width=1024, height=720))
        desktop.on('pageerror', lambda error: errors.append(str(error)))
        record = check_flight(desktop)
        desktop.close()
        mobile = browser.new_page(viewport=dict(width=412, height=846), device_scale_factor=3.5,
                                  is_mobile=True, has_touch=True)
        mobile.on('pageerror', lambda error: errors.append(str(error)))
        check_touch(mobile, record)
        assert not errors, errors
    finally:
        browser.close()
