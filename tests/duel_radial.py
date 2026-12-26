"""Inject only rival HP in local duel snapshots to exercise real guest damage and repair lockout."""
import os
import re

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use a local hosted listener')
expect.set_options(timeout=30000)


import json
hp=100

def relay(ws):
    server=ws.connect_to_server()
    def deliver(raw):
        if isinstance(raw,str):
            event=json.loads(raw)
            if event.get('t')=='snap' and 'rivalHull' in event.get('x',{}):
                event['x']['rivalHull']=hp
                raw=json.dumps(event)
        ws.send(raw)
    server.on_message(deliver)

with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        host, wing = [browser.new_page(viewport=dict(width=1024, height=720)) for _ in range(2)]
        errors = []
        for page in (host, wing):
            page.on('pageerror', lambda error: errors.append(str(error)))
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        wing.route_web_socket(url.replace('http:', 'ws:')+'/**', relay)
        wing.goto(url + '/?crew=1&code=' + code.inner_text())
        wing.click('[data-station=wingman]')
        expect(host.locator('#link-roster')).to_contain_text('1 wingman')
        host.bring_to_front()
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'duel')
        expect(host.locator('#pacific-plane')).to_have_value('catalina')
        host.click('#btn-run')
        for page in (host, wing):
            expect(page.locator('#hud-mission-pill')).to_contain_text('DUEL')
            expect(page.locator('#hud-end-modal')).to_be_hidden()

        wing.bring_to_front()
        cue=wing.locator('#climb-cue[data-engine]')
        expect(cue).to_have_count(0)
        hp=45
        expect(cue).to_have_text('Right engine damaged')
        hp=29
        expect(cue).to_have_text('Right engine out · Left rudder')
        wing.keyboard.down('r')
        wing.wait_for_timeout(450)
        wing.keyboard.up('r')
        expect(cue).to_have_text('Right engine out · Left rudder')
        wing.screenshot(path='screenshots/duel-radial.jpg')
        expect(host.locator('#climb-cue[data-engine]')).to_have_count(0)
        hp=100
        expect(cue).to_have_count(0)
        assert not errors,errors
        print('Duel guest damaged, engine out, opposite rudder cue and restored snapshot passed')
    finally:
        browser.close()
