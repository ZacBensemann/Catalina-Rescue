"""Local Edge sight alignment, trigger feedback and transmitted shot direction."""
import json
import math
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
shots_dir = Path('screenshots')
shots_dir.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def aim(page, x, y):
    page.mouse.move(x, y)
    page.wait_for_function("""([x,y]) => {
        const r = document.querySelector('#hud-reticle').getBoundingClientRect();
        return Math.abs(r.x+r.width/2-x)<1 && Math.abs(r.y+r.height/2-y)<1;
    }""", arg=[x, y])


def check_markers(page):
    # Breakwater starts on a fixed approach to both a patrol and coastal radar.
    page.click('#btn-hud-lobby')
    page.click('#pause-setup')
    page.select_option('#naval-count', 'breakwater')
    page.click('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text('BREAKWATER')
    layer = page.locator('#hud-markers')
    boat = layer.locator('.enemy-marker:not(.coastal-target)').first
    radar = layer.locator('.coastal-target')
    expect(boat).to_be_visible()
    expect(radar).to_be_visible()
    # Wait for a real distance change before comparing node identity. Merely
    # checking two successive animation frames could sample one HUD update.
    reused = layer.evaluate("""async layer => {
        const targets = [...layer.children];
        const first = targets[0].textContent;
        for (let i=0; i<90; i++) {
            await new Promise(requestAnimationFrame);
            if (layer.firstElementChild?.textContent !== first)
                return targets.every((marker,index) => marker === layer.children[index]);
        }
        return false;
    }""")
    assert reused, 'Moving target markers were rebuilt or stopped updating'
    expect(radar.locator('.em-dist')).to_contain_text('RADAR')
    expect(boat.locator('.em-dist')).to_have_text(re.compile(r'^\d+m$'))
    legacy = page.locator('.with-flight-map #hud-radar')
    expect(legacy).to_be_hidden()
    assert legacy.evaluate("""canvas => canvas.getContext('2d').getImageData(
        canvas.width/2, canvas.height/2, 1, 1).data[3] === 0"""), 'Hidden radar was painted'
    print('Patrol and radar markers reused while moving, hidden radar canvas stayed clear')


def burst(page, name, pilot=False):
    arcs = page.locator('#hud-reticle .burst-wings')
    expect(arcs).to_be_hidden()
    shots.clear()
    if pilot:
        page.keyboard.down('Space')
    else:
        page.mouse.down()
    try:
        expect(arcs).to_be_visible()
        for _ in range(50):
            if len(shots) >= 2:
                break
            page.wait_for_timeout(100)
        assert len(shots) >= 2, (name, shots)
        assert all(abs(math.hypot(*s[3:6])-1) < .001 for s in shots)
        page.screenshot(path=shots_dir / f'sight-{name}.jpg')
        return shots[0][3:6]
    finally:
        if pilot:
            page.keyboard.up('Space')
        else:
            page.mouse.up()
        expect(arcs).to_be_hidden()
        count = len(shots)
        page.wait_for_timeout(350)
        assert count == len(shots), 'Trigger still firing after release'


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    errors, shots = [], []

    def receive(raw):
        msg = json.loads(raw)
        if msg.get('kind') == 'flightShot' and msg['data']['shot'][7] in (1, 2):
            shots.append(msg['data']['shot'])

    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        wing = browser.new_page(viewport=dict(width=800, height=450))
        for client in (page, wing):
            client.on('pageerror', lambda error: errors.append(str(error)))
        page.on('websocket', lambda ws: ws.on('framesent', receive))
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_be_visible()
        wing.goto(url + '/?crew=1&code=' + page.locator('#link-room-code').inner_text())
        wing.click('[data-station=wingman]')
        expect(page.locator('#link-count')).to_have_text('2 / 2 READY')
        page.bring_to_front()
        page.click('#link-back')
        choose_sortie(page, 'free')
        page.select_option('#pacific-plane', 'catalina')
        page.click('#btn-run')
        sight = page.locator('#hud-reticle.combat-sight')
        expect(sight).to_be_visible()
        aim(page, 420, 360)
        left = burst(page, 'left')
        aim(page, 860, 360)
        right = burst(page, 'right')
        # Compare actual replicated projectile vectors without assuming a heading.
        assert math.dist(left, right) > .25, (left, right)
        for view in ('FPV', 'BLISTER'):
            page.keyboard.press('v')
            expect(page.locator('#btn-hud-cam')).to_contain_text(view)
        aim(page, 690, 320)
        burst(page, 'blister')
        print('Local mouse aim tracked the sight, steered shots, and fired in blister view')
        page.click('#btn-hud-lobby')
        page.click('#pause-setup')
        page.select_option('#pacific-plane', 'corsair')
        page.click('#btn-run')
        expect(sight).to_be_visible()
        page.mouse.move(900, 380)
        burst(page, 'pilot', pilot=True)
        box = sight.bounding_box()
        assert abs(box['x'] + box['width']/2 - 640) < 50, box
        check_markers(page)
        assert not errors, errors
        print('Pilot fixed sight stayed on the nose and Space showed burst arcs until release')
    finally:
        browser.close()
