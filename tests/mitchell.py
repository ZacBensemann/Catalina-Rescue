"""Two-browser Mitchell crew sortie using normal controls and received frames."""
import argparse
import json
import os
from pathlib import Path
from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
url = 'https://mayday-pacific.fly.dev' if parser.parse_args().live else os.environ['GAME_URL']
expect.set_options(timeout=30000)
Path('screenshots').mkdir(exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    host = browser.new_page(viewport=dict(width=1280, height=720))
    crew = browser.new_page(viewport=dict(width=1280, height=720))
    bursts, views, errors = [], [], []

    def receive(raw):
        if not isinstance(raw, str):
            return
        msg = json.loads(raw)
        if msg.get('kind') == 'stationBurst':
            bursts.append(msg['data'])
        if msg.get('kind') == 'stationFrame':
            views.append(msg['data']['view'])

    def check_camera(view):
        expect(crew.locator('#link-view')).to_have_value(view)
        for _ in range(100):
            if view in views:
                break
            crew.wait_for_timeout(100)
        assert view in views, views[-5:]
        expect(crew.locator('#link-video')).to_be_visible()
        crew.wait_for_function("document.querySelector('#link-video').naturalWidth >= 320")

    for page in (host, crew):
        page.on('pageerror', lambda err: errors.append(str(err)))
    crew.on('websocket', lambda ws: ws.on('framereceived', receive))
    host.goto(url + '/?host=1')
    expect(host.locator('#link-room-code')).to_be_visible()
    crew.goto(url + '/?crew=1&code=' + host.locator('#link-room-code').inner_text())
    crew.click('[data-station=gunner]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
    host.click('#link-back')
    choose_sortie(host, 'free')
    host.select_option('#pacific-plane', 'mitchell')
    host.click('#btn-run')
    bomb = host.locator('#btn-hud-bomb')
    expect(bomb).to_be_enabled()
    host.screenshot(path='screenshots/mitchell-chase.jpg')
    host.keyboard.press('v')
    expect(host.locator('#btn-hud-cam')).to_contain_text('FPV')
    host.wait_for_timeout(300)
    host.screenshot(path='screenshots/mitchell-cockpit.jpg')
    host.keyboard.press('v')
    crew.bring_to_front()
    check_camera('nose')
    crew.select_option('#link-view', 'rear')
    check_camera('rear')
    crew.click('#link-screen')
    crew.wait_for_function("document.fullscreenElement?.id==='link-remote'")
    box = crew.locator('#link-pad').bounding_box()
    status = crew.locator('#gun-status')
    crew.mouse.move(box['x'] + .68 * box['width'], box['y'] + .23 * box['height'])
    expect(status).to_have_attribute('data-state', 'ready')
    crew.mouse.down()
    try:
        expect(status).to_have_attribute('data-state', 'firing')
        for _ in range(40):
            crew.wait_for_timeout(100)
            if any(abs(b['yaw']) > 1.57 and b['pitch'] > 0 for b in bursts):
                break
    finally:
        crew.mouse.up()
    expect(status).to_have_attribute('data-state', 'ready')
    assert any(abs(b['yaw']) > 1.57 and b['pitch'] > 0 for b in bursts), bursts[-5:]
    crew.screenshot(path='screenshots/mitchell-gunner.jpg')
    crew.mouse.move(box['x']+.5*box['width'],box['y']+.78*box['height'])
    expect(status).to_have_attribute('data-state', 'blocked')
    crew.wait_for_timeout(400)
    before=len(bursts)
    crew.mouse.down()
    try:
        expect(status).to_have_attribute('data-state', 'blocked')
        crew.screenshot(path='screenshots/mitchell-gun-blocked.jpg')
        crew.wait_for_timeout(400)
    finally:
        crew.mouse.up()
    assert len(bursts)==before,'Dorsal turret fired below the safety line'
    crew.select_option('#link-view', 'below')
    check_camera('below')
    expect(status).to_have_attribute('data-state', 'safe')
    expect(crew.locator('#link-pad i')).to_be_hidden()
    crew.locator('#link-pad').click(delay=350)
    assert len(bursts)==before,'Observation camera fired a burst'
    crew.select_option('#link-view', 'rear')
    expect(crew.locator('#link-pad i')).to_be_visible()
    print('Dorsal sight tracked ready, firing, blocked and observation-only states')
    crew.locator('#link-swap').press('o')
    expect(crew.locator('#link-ops')).to_be_visible()
    check_camera('below')
    drop = crew.locator('[data-action=interact]')
    expect(drop).to_have_text('Drop bomb')
    crew.wait_for_timeout(400)
    crew.screenshot(path='screenshots/mitchell-ops.jpg')
    expect(bomb).to_be_enabled()
    drop.click(delay=250)
    expect(bomb).to_be_disabled(timeout=4500)
    assert not errors, errors
    print('Mitchell live nose, rear gunner burst, Ops transfer, downward camera and remote bomb release passed')
    browser.close()
