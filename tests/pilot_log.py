"""Local pilot logbook regression. Run via tests/hosted.py --only pilot_log."""
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)
key = 'mayday.pilotLog.v1'
rows = '#pilot-log-history > li'


def check_career(page, flights, badges):
    expect(page.locator('#pilot-log-stats dd').first).to_have_text(str(flights))
    expect(page.locator('#pilot-log-awards .earned')).to_have_count(badges)
    rank = page.locator('#pilot-log-rank')
    expect(rank).to_have_text(re.compile(r'\S+'))
    expect(page.locator('#pilot-log-xp')).to_contain_text('XP')
    expect(page.locator('#pilot-log-next')).to_have_text(re.compile(r'\S+'))
    progress = page.locator('#pilot-log-progress')
    assert progress.evaluate('el => el.hasAttribute("value") && el.max === 1 && el.value >= 0 && el.value <= 1')
    assert page.locator('#pilot-log-scroll').evaluate('el => el.scrollWidth <= el.clientWidth + 1')
    expect(page.locator('#pilot-log-close')).to_be_in_viewport()
    return rank.text_content()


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
    assert check_career(page, 0, 0) == 'Cadet'
    expect(page.locator('#pilot-log-xp')).to_have_text('0 XP')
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
    crash_and_reopen(page, 1)
    expect(page.locator(rows)).to_have_count(1)
    check_career(page, 1, 1)
    saved = page.evaluate("key => JSON.parse(localStorage.getItem(key))", key)
    assert len(saved) == 1 and saved[0]['seconds'] > 0, saved
    record = saved[0]
    assert 'catalina' in record['aircraft'].lower(), record
    expect(page.locator(rows)).to_contain_text(record['aircraft'], ignore_case=True)
    page.screenshot(path=shots / 'pilot-log-flight.jpg')
    print('Free Flight crash persisted exactly once through debrief, lobby and reload')
    return record


def crash_and_reopen(page, count):
    choose_sortie(page, 'free')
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
    expect(page.locator(rows)).to_have_count(count)
    expect(page.locator('#pilot-log-empty')).to_be_hidden()
    page.reload()
    page.click('#btn-pilot-log')


def check_retention(page, record):
    # Only the oldest flight qualifies for Ace, Wingman and Lifeline.
    page.evaluate("""([key,record]) => localStorage.setItem(key, JSON.stringify(
        Array.from({length: 100}, (_, i) => ({...record, seconds:1800, at:record.at-(i+1)*3600000,
            kills:i===99?5:0, assists:i===99?1:0, rescued:i===99?1:0}))
    ))""", [key, record])
    page.reload()
    page.click('#btn-pilot-log')
    expect(page.locator(rows)).to_have_count(100)
    assert check_career(page, 100, 4) == 'Air Marshal'
    expect(page.locator('#pilot-log-next')).to_have_text('Highest rank')
    expect(page.locator('#pilot-log-progress')).to_have_js_property('value', 1)
    page.click('#pilot-log-close')
    crash_and_reopen(page, 100)
    expect(page.locator(rows)).to_have_count(100)
    saved = page.evaluate("key => JSON.parse(localStorage.getItem(key))", key)
    assert len(saved) == 100 and not any(r['kills'] or r['rescued'] or r['assists'] for r in saved)
    assert check_career(page, 101, 4) == 'Air Marshal'
    page.screenshot(path=shots / 'pilot-log-career.jpg')
    print('Lifetime totals and all badges survived eviction and reload after flight 101')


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
    check_career(page, 24, 1)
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
    page.set_viewport_size(dict(width=740, height=305))
    page.tap('#btn-pilot-log')
    check_career(page, 24, 1)
    expect(page.locator('#pilot-log-rank')).to_be_in_viewport()
    page.screenshot(path=shots / 'pilot-log-compact.jpg')
    page.tap('#pilot-log-close')
    expect(page.locator('#pilot-log')).to_be_hidden()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    errors = []
    try:
        desktop = browser.new_page(viewport=dict(width=1024, height=720))
        desktop.on('pageerror', lambda error: errors.append(str(error)))
        record = check_flight(desktop)
        check_retention(desktop, record)
        desktop.close()
        mobile = browser.new_page(viewport=dict(width=412, height=846), device_scale_factor=3.5,
                                  is_mobile=True, has_touch=True)
        mobile.on('pageerror', lambda error: errors.append(str(error)))
        check_touch(mobile, record)
        assert not errors, errors
    finally:
        browser.close()
