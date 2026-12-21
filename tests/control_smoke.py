"""Exercise Hold the Sky on GAME_URL or --live using two independent Edge pilots."""
import argparse
import json
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
args = parser.parse_args()
url = 'https://mayday-pacific.fly.dev' if args.live else os.getenv('GAME_URL', 'http://127.0.0.1:4198')
expect.set_options(timeout=30000)


def capture(raw, history):
    if isinstance(raw, str):
        packet = json.loads(raw)
        if packet.get('kind') == 'arenaState':
            state = packet['data']
            history.append((state['id'], state.get('zone')))


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        host = browser.new_page(viewport={'width': 1280, 'height': 720})
        guest = browser.new_page(viewport={'width': 915, 'height': 360}, is_mobile=True, has_touch=True)
        errors, histories = [], [[], []]
        for page, history in zip((host, guest), histories):
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('websocket', lambda ws, h=history: ws.on('framereceived', lambda raw: capture(raw, h)))

        host.goto(url + '/?host=1')
        expect(host.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url + '/?crew=1')
        guest.fill('#link-code', host.locator('#link-room-code').inner_text())
        guest.click('#link-join')
        guest.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'teams')
        host.select_option('#team-limit', 'control')
        # Red patrols keep scoring after the human pilots fly through the zone.
        host.select_option('#bot-enemies', '0')
        host.select_option('#bot-allies', '3')
        host.select_option('#pacific-map', 'coral')
        host.click('#btn-run')
        host.wait_for_selector('#arena-scores tbody tr',state='attached')
        host.evaluate('''() => {
          const gl = [...document.querySelectorAll('canvas')].sort((a,b)=>b.width*b.height-a.width*a.height)[0].getContext('webgl2')
          const ext=gl?.getExtension('WEBGL_debug_renderer_info')
          window.gpu=ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
          window.times=[]
          function frame(t){times.push(t);if(times.length<1500)requestAnimationFrame(frame)}
          requestAnimationFrame(frame)
        }''')
        for page in (host, guest):
            expect(page.locator('#arena-scores tbody tr')).to_have_count(5)
            expect(page.locator('#arena-goal')).to_contain_text('Hold 60s')
            expect(page.locator('#hud-mission-pill')).to_contain_text('HOLD THE SKY')
            score = page.locator('#arena-team-score')
            expect(score).to_be_visible()
            expect(score).to_contain_text(re.compile(r'(RED|BLUE) [1-9]\d*s'), timeout=60000)
            print(page.viewport_size, score.inner_text(), flush=True)

        host.wait_for_timeout(12000)
        gpu, times = host.evaluate('()=>[window.gpu, window.times]')
        intervals=sorted(b-a for a,b in zip(times,times[1:]))
        if intervals:
            print(gpu, len(intervals), 'frames',round(1000*len(intervals)/sum(intervals),2),'FPS',
                  'median/p95',*[round(intervals[int(q*len(intervals))],2) for q in (.5,.95)])
        host.screenshot(path='screenshots/control.jpg')
        guest.screenshot(path='screenshots/control-mobile.jpg')
        samples = []
        for history in histories:
            assert len(history) > 2
            progress = set()
            for match, zone in history:
                assert zone and zone['goal'] == 60
                if max(zone['red'], zone['blue']) >= 1:
                    progress.add((match, zone['x'], zone['z'], zone['radius'], zone['ceiling'],
                                  zone['red'], zone['blue'], zone['status']))
            samples.append(progress)
        assert samples[0] & samples[1], 'No identical scored zone snapshot on both clients'
        assert not errors, errors
        print('Shared Hold the Sky progress passed')
    finally:
        browser.close()
