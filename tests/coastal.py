"""Fly Coastal Strike with desktop lead and touch wingman over a real relay."""
import argparse
import json
import math
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


parser = argparse.ArgumentParser()
parser.add_argument('--live', action='store_true')
parser.add_argument('--home', action='store_true')
args = parser.parse_args()
url = 'https://mayday-pacific.fly.dev' if args.live else os.environ['GAME_URL']
expect.set_options(timeout=30000)
Path('screenshots').mkdir(exist_ok=True)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    lead = browser.new_page(viewport={'width': 1280, 'height': 720})
    wing = browser.new_page(viewport={'width': 915, 'height': 360}, has_touch=True)
    errors = []
    snapshots = {'lead': [], 'wing': []}

    def observe(side, raw):
        if isinstance(raw, str):
            frame = json.loads(raw)
            if frame.get('t') == 'snap' and frame.get('x', {}).get('breakwater'):
                snapshots[side].append(frame)

    lead.on('websocket', lambda ws: ws.on('framesent', lambda raw: observe('lead', raw)))
    wing.on('websocket', lambda ws: ws.on('framereceived', lambda raw: observe('wing', raw)))
    for page in (lead, wing):
        page.on('pageerror', lambda e: errors.append(str(e)))

    lead.goto(url + '/?host=1')
    code = lead.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    wing.goto(url + '/?crew=1&code=' + code.inner_text())
    wing.tap('[data-station=wingman]')
    expect(lead.locator('#link-count')).to_have_text('2 / 2 READY')
    lead.click('#link-back')
    group = lead.locator('[data-mode-group=multi]')
    if group.get_attribute('aria-expanded') != 'true':
        group.click()
    lead.click('#list-multi [data-mode-choice=coop-coastal]')
    lead.select_option('#pacific-plane', 'mitchell')
    entry = lead.locator('#naval-entry')
    if entry.is_visible() and entry.is_enabled():
        entry.select_option('high')
    expect(entry).to_have_value('high')
    lead.bring_to_front()
    lead.click('#btn-run')
    pill = '#hud-mission-pill'
    title = re.compile('Coastal Strike', re.I)
    expect(lead.locator(pill)).to_contain_text(title)
    # Do not wait for the second renderer during the narrow ship release window.
    for target in ('Bomb run', 'radar|battery'):
        lead.wait_for_function(
            """target => {
                const guide = document.querySelector('#run-guide').textContent;
                return guide.includes('DROP NOW') && new RegExp(target, 'i').test(guide);
            }""",
            arg=target, timeout=45000)
        lead.click('#btn-hud-bomb')
        print('Bomb release', target, snapshots['lead'][-1]['m'])
        if target=='radar|battery':
            lead.screenshot(path='screenshots/coastal-battery.jpg')

    for page in (lead, wing):
        expect(page.locator(pill)).to_contain_text(title)
        expect(page.locator(pill)).to_contain_text(re.compile('return', re.I))
    lead.screenshot(path='screenshots/coastal-desktop.jpg')
    wing.screenshot(path='screenshots/coastal-mobile.jpg')
    for side, frames in snapshots.items():
        assert frames, side
        for frame in frames:
            op = frame['x']['breakwater']
            assert not op.get('scrambled') and not any(e[1] == 0 for e in frame['e']), (side, frame)
        final = frames[-1]['x']
        op = final['breakwater']
        assert op['coastalStrike'] and op['coastalSunk'] and op['stage'] == 'return' and op['radarHp'] == 0, (side, op)
        assert any(row[0] == 'gunboat-1' for row in final['sunkBoats']), (side, final)
        print(side, len(frames), 'fighter-free snapshots', op)
    if args.home:
        # Fly a coordinated right-hand reversal using only normal keyboard input.
        lead.bring_to_front()
        lead.keyboard.down('e')
        turning=True
        last=-1
        stale=0
        previous=None
        for _ in range(1800):
            lead.wait_for_timeout(100)
            frame=snapshots['lead'][-1]
            stale=stale+1 if previous is frame else 0
            previous=frame
            assert stale<100,'No fresh flight snapshots for ten seconds'
            if frame['x']['breakwater']['stage']=='complete' or frame['m'][0]!=0:break
            x,y,z=frame['s'][:3]
            vx,vy,vz=frame['s'][7:10]
            course=math.degrees(math.atan2(vx,-vz))
            error=(math.degrees(math.atan2(-x,z-260))-course)%360
            if int(frame['m'][1]/5)!=last:
                last=int(frame['m'][1]/5)
                print('Approach',frame['m'][1],(x,y,z),round(course),round(error))
            if turning and error<9:
                lead.keyboard.up('e')
                turning=False
            if frame['m'][1]>100:break
        if turning:lead.keyboard.up('e')
        for page in (lead,wing):
            expect(page.locator('#end-title')).to_have_text('Coastal Strike complete')
            expect(page.locator('#end-summary')).to_contain_text('Returned to tender')
        lead.screenshot(path='screenshots/coastal-home.jpg')
        print('Home',frame['m'],frame['x']['breakwater'])
        assert frame['x']['breakwater']['stage']=='complete'
    assert not errors, errors
    browser.close()
