"""Two independent Edge pilots check the team clock and optional sudden death."""
import argparse
import os
import re
from pathlib import Path

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
parser.add_argument('--overtime', action='store_true')
args = parser.parse_args()
url = 'https://mayday-pacific.fly.dev' if args.live else os.environ['GAME_URL'].rstrip('/')
expect.set_options(timeout=30000)
screenshots = Path('screenshots')
screenshots.mkdir(exist_ok=True)


def read_seconds(clock):
    minutes, seconds = map(int, clock.inner_text().strip().split(':'))
    return 60 * minutes + seconds


with sync_playwright() as driver:
    options = dict(channel='msedge', args=['--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
    desktop = driver.chromium.launch(**options)
    mobile = driver.chromium.launch(**options)
    try:
        host = desktop.new_page(viewport=dict(width=1280, height=720))
        guest = mobile.new_page(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True)
        errors = []
        for page in (host, guest):
            page.on('pageerror', lambda error: errors.append(str(error)))
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url + '/?crew=1&code=' + code.inner_text())
        guest.tap('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'teams')
        host.select_option('#round-end', 'time')
        host.select_option('#team-minutes', '5')
        host.select_option('#bot-enemies', '0')
        host.select_option('#bot-allies', '0')
        host.click('#btn-run')
        clocks = [page.locator('#arena-clock') for page in (host, guest)]
        for page, clock in zip((host, guest), clocks):
            expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
            expect(clock).to_have_text(re.compile(r'^(05:00|0[0-4]:[0-5]\d)$'))
            expect(clock).to_be_in_viewport(ratio=.99)
        first = [read_seconds(clock) for clock in clocks]
        host.wait_for_timeout(2500)
        second = [read_seconds(clock) for clock in clocks]
        for pair in (first, second):
            assert abs(pair[0] - pair[1]) <= 1, pair
        assert all(0 < end < start <= 300 for start, end in zip(first, second)), (first, second)
        guest.screenshot(path=str(screenshots / 'timed-battle-mobile.jpg'))
        print('Team clocks synchronized', first, second, flush=True)
        if args.overtime:
            host.evaluate('''() => {
              const gl=[...document.querySelectorAll('canvas')].sort((a,b)=>b.width*b.height-a.width*a.height)[0].getContext('webgl2')
              const ext=gl?.getExtension('WEBGL_debug_renderer_info')
              window.gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'
              window.times=[]
              function frame(t){ times.push(t); if(t-times[0]<30000)requestAnimationFrame(frame) }
              requestAnimationFrame(frame)
            }''')
            for clock in clocks:
                expect(clock).to_have_text('OVERTIME', timeout=315000)
                expect(clock).to_be_in_viewport(ratio=.99)
            expect(guest.locator('#run-guide')).to_contain_text('NEXT KILL WINS')
            guest.screenshot(path=str(screenshots / 'timed-overtime-mobile.jpg'))
            gpu,times=host.evaluate('()=>[window.gpu,window.times]')
            intervals=sorted(b-a for a,b in zip(times,times[1:]))
            assert intervals
            print('Both pilots reached overtime',gpu,len(intervals),'frames',
                  round(1000*len(intervals)/sum(intervals),2),'FPS','median/p95',
                  *[round(intervals[int(q*len(intervals))],2) for q in (.5,.95)])

        assert not errors, errors
    finally:
        mobile.close()
        desktop.close()
