"""Check the rescue director, crew report and fresh retry with real controls."""
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def dive(page, touch):
    if touch:
        stick = page.locator('#touch-stick')
        expect(stick).to_be_in_viewport(ratio=.98)
        box = stick.bounding_box()
        finger = dict(id=1, x=box['x'] + box['width'] * .5, y=box['y'] + box['height'] * .1)
        session = page.context.new_cdp_session(page)
        session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[finger]))
    else:
        page.keyboard.down('w')
    try:
        expect(page.locator('#duel-fate')).to_contain_text('IMPACT', timeout=60000)
    finally:
        if touch:
            session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
            session.detach()
        else:
            page.keyboard.up('w')


def check(page, touch):
    name = 'mobile' if touch else 'desktop'
    press = page.tap if touch else page.click
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(url)
    choose_sortie(page, 'custom', touch=touch)
    page.select_option('[data-role=pilot]', 'keyboard')
    page.select_option('#sel-weather', 'golden_clear')
    # Isolate one rescue and avoid incoming fire during the deliberate dive.
    for field in ('fighters', 'gunboats', 'mines', 'rescues'):
        slider = page.locator('#rng-' + field)
        slider.press('Home')
        expect(slider).to_have_value('1' if field == 'rescues' else '0')
    press('#btn-launch')
    act = page.locator('#mission-act[data-act="1"]')
    report = page.locator('#sortie-report')
    expect(act).to_be_visible()
    expect(act.locator('#mission-act-title')).to_have_text(re.compile(r'\S'))
    expect(act.locator('#mission-act-hint')).to_have_text(re.compile(r'\S'))
    expect(report).to_be_hidden()
    if not touch:
        page.mouse.move(640, 360)
    page.screenshot(path=shots / f'director-act-{name}.jpg')
    if touch:
        page.tap('#touch-mark')
    else:
        page.keyboard.press('Semicolon')
    marker = page.locator('#crew-signals .crew-mark[data-role=pilot] > div')
    expect(marker).to_be_visible()
    page.screenshot(path=shots / f'crew-spot-{name}.jpg')
    expect(marker).to_be_hidden(timeout=60000)
    dive(page, touch)
    expect(page.locator('#hud-end-modal')).to_be_visible()
    expect(report).to_be_visible()
    expect(report).to_have_attribute('data-grade', 'C')
    grade = report.locator('#sortie-grade')
    mvp = report.locator('#sortie-mvp')
    expect(grade).to_be_visible()
    expect(grade).to_have_text('C')
    expect(mvp).to_be_visible()
    expect(mvp).to_contain_text(re.compile(r'\bMVP\b', re.I))
    expect(mvp).to_contain_text(re.compile(r'pilot|gunner|ops|operations', re.I))
    mvp.scroll_into_view_if_needed()
    expect(mvp).to_be_in_viewport(ratio=.95)
    page.screenshot(path=shots / f'director-report-{name}.jpg')
    print(name, grade.inner_text(), mvp.inner_text())
    press('#btn-end-restart')
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    expect(page.locator('#duel-fate')).to_be_empty()
    expect(act).to_be_visible()
    expect(report).to_be_hidden()
    expect(report).to_be_empty()
    expect(report).not_to_have_attribute('data-grade', 'C')
    expect(page.locator('#touch-stick' if touch else '#hud-alt')).to_be_visible()
    assert not errors, errors


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        for mobile in (False, True):
            size = dict(width=915, height=360) if mobile else dict(width=1280, height=720)
            page = browser.new_page(viewport=size, is_mobile=mobile, has_touch=mobile)
            try:
                check(page, mobile)
            finally:
                page.close()
    finally:
        browser.close()
