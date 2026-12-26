"""Check that an abandoned Fireline flight resumes at its original first leg."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:\d+', url):
    raise ValueError('Use tests/hosted.py --only operations on the loopback relay')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(page):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(60000)
    panel = page.locator('#operation-panel')
    region = page.locator('#pacific-map')
    mode = page.locator('[data-mode-choice=operation]')

    def save():
        return page.evaluate("""()=>{
          const key=Object.keys(localStorage).find(k=>k==='mayday.dispatch.v1'||k.startsWith('mayday.dispatch.v1.'));
          return key ? JSON.parse(localStorage.getItem(key)) : null;
        }""")

    def open_setup():
        choose_sortie(page, 'operation')
        expect(mode).to_have_attribute('aria-pressed', 'true')
        expect(panel).to_be_visible()
        expect(region).to_be_disabled()

    def launch():
        page.click('#btn-run')
        expect(page.locator('#fire-tank')).to_be_visible()
        expect(page.locator('#fire-cue')).to_have_text(re.compile(r'\S'))
        expect(page.locator('.flight-map-bar span').first).to_have_text('SPIRES')

    def exit_flight():
        page.click('#btn-hud-lobby')
        expect(page.locator('#pause-screen')).to_be_visible()
        expect(page.locator('#pause-leave-match')).to_have_text('Exit mission')
        page.click('#pause-leave-match')
        expect(page.locator('#group-solo')).to_be_visible()
        expect(page.locator('#hud-root')).to_be_hidden()

    page.goto(url, wait_until='commit')
    open_setup()
    route = panel.locator('#operation-route')
    mission = panel.locator('#operation-mission')
    expect(route).to_be_enabled()
    for value, expected, title in [('relief','lagoon','Island Freight'), ('storm','reach','Hurricane Hunter'), ('wildfire','spires','Aerial Firefighting')]:
        route.select_option(value)
        expect(region).to_have_value(expected)
        expect(region).to_be_disabled()
        expect(mission).to_contain_text(re.compile(title, re.I))
        expect(panel.locator('#operation-step')).to_contain_text('Flight 1 of 3')
    expect(page.locator('#btn-run')).to_contain_text(re.compile('Start operation',re.I))
    assert save() is None, 'Browsing routes should not commit an operation'
    page.screenshot(path=shots/'operation-setup.jpg')
    launch()
    started = save()
    assert started and started['route']=='wildfire' and started['outcomes']==[], started
    page.click('#btn-hud-lobby')
    expect(page.locator('#pause-screen')).to_be_visible()
    page.click('.resume-note')
    expect(page.locator('#pause-screen')).to_be_hidden()
    expect(page.locator('#fire-tank')).to_be_visible()
    assert save()==started
    exit_flight()
    assert save()==started, 'Leaving a flight must not count as a defeat'
    choose_sortie(page,'free')
    expect(region).to_be_enabled()
    expect(panel).to_be_hidden()
    page.reload(wait_until='commit')
    open_setup()
    expect(region).to_have_value('spires')
    expect(route).to_have_value('wildfire')
    expect(route).to_be_disabled()
    expect(mission).to_contain_text(re.compile('Aerial Firefighting',re.I))
    expect(panel.locator('#operation-step')).to_contain_text('Flight 1 of 3')
    expect(page.locator('#btn-run')).to_contain_text(re.compile('Continue operation',re.I))
    page.screenshot(path=shots/'operation-resume.jpg')
    launch()
    assert save()==started, 'Continuing should reuse the saved run'
    page.keyboard.down('w')
    try:
        expect(page.locator('#hud-end-modal')).to_be_visible(timeout=45000)
    finally:
        page.keyboard.up('w')
    expect(page.locator('#btn-end-lobby')).to_have_text('NEXT BRIEFING')
    expect(page.locator('#btn-end-restart')).to_be_hidden()
    page.click('#btn-end-lobby')
    expect(panel).to_be_visible()
    expect(mission).to_contain_text(re.compile('Island Freight',re.I))
    expect(region).to_have_value('coral')
    expect(panel.locator('#operation-step')).to_contain_text('Flight 2 of 3')
    assert len(save()['outcomes'])==1 and not save()['outcomes'][0][0]
    page.screenshot(path=shots/'operation-next.jpg')
    assert not errors,errors
    print('Operation route choices, map lock, pause, exit, ordinary setup, reload and resume passed.')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport=dict(width=1366,height=768))
    try:
        check(page)
    except Exception:
        page.screenshot(path=shots/'operation-failure.jpg')
        raise
    finally:
        browser.close()
