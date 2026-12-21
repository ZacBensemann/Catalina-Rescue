"""Check a simulated Catalina wingtip graze and lingering wing damage on the local relay."""
import json
import os
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')

expect.set_options(timeout=30000)
graze = None


def local_relay(socket):
    server = socket.connect_to_server()

    def deliver(raw):
        if isinstance(raw, str):
            packet = json.loads(raw)
            if packet.get('kind') == 'arenaState':
                # Only the host is human. Leave all outbound messages unchanged.
                pilot = next(row for row in packet['data']['rows'] if not row.get('bot'))
                if graze is not None:
                    pilot.update(hp=75, surfaces=[45, 0, 0])
                if graze:
                    pilot['graze'] = 1
                else:
                    pilot.pop('graze', None)
                raw = json.dumps(packet)
        socket.send(raw)

    server.on_message(deliver)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route_web_socket(url.replace('http:', 'ws:') + '/**', local_relay)
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        page.click('#link-back')
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'arena')
        page.select_option('#bot-enemies', '1')
        page.select_option('#enemy-skill', 'cadet')
        page.click('#btn-run')
        expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
        guide = page.locator('#run-guide')
        expect(guide).to_be_visible()
        graze = True
        expect(guide).to_contain_text('LEFT WING CLIPPED')
        expect(guide).to_be_visible()
        page.screenshot(path='screenshots/wingtip-graze.jpg')
        graze = False
        expect(guide).to_contain_text('L WING DAMAGED')
        expect(guide).not_to_contain_text('CLIPPED')
        expect(guide).to_be_visible()
        gpu, times = page.evaluate('''() => new Promise(resolve => {
          const gl = [...document.querySelectorAll('canvas')]
            .sort((a,b)=>b.width*b.height-a.width*a.height)[0].getContext('webgl2')
          const ext = gl?.getExtension('WEBGL_debug_renderer_info')
          const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
          const times = []
          function frame(t) {
            times.push(t)
            if (t-times[0] < 10000) requestAnimationFrame(frame)
            else resolve([gpu,times])
          }
          requestAnimationFrame(frame)
        })''')
        intervals = sorted(b-a for a,b in zip(times,times[1:]))
        assert intervals
        software = re.search('swiftshader|llvmpipe|software|basic render|warp', gpu, re.I)
        renderer = 'software' if software else 'ANGLE hardware' if 'ANGLE' in gpu else 'unverified'
        print(renderer, gpu, len(intervals), 'frames', round(sum(intervals)/1000, 2), 's',
              round(1000*len(intervals)/sum(intervals), 2), 'FPS', 'median/p95 ms',
              *[round(intervals[int(q*len(intervals))], 2) for q in (.5, .95)])
        assert not errors, errors
        print('Local wingtip graze and persistent damage HUD passed')
    finally:
        browser.close()
