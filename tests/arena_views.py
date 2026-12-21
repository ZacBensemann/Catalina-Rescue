"""python -u tests/arena_views.py [--respawn] against a local build or GAME_URL.

First and repeat Chase → FPV in a 16-pilot offline battle. Times run from the
browser's V key timestamp to the end of the first game callback rendering FPV.
GPU completion and display scanout are outside this measurement.
"""
import argparse
import json
import os
from pathlib import Path
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from combat_frames import settings
from crash_gallery import hosted
from view_hitches import probe, summarize


def measure(page, model, rows):
    camera = page.locator('#btn-hud-cam')
    expect(page.locator('#arena-kit-current')).to_have_text(model + ' · Twin .50')
    expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(15)
    for cycle in [1, 2]:
        expect(camera).to_contain_text('CHASE')
        page.keyboard.press('v')
        page.wait_for_function("n=>hitches.samples.filter(s=>s.to==='FPV').length>n",
                               arg=len(rows), polling=50, timeout=10000)
        row = summarize(page.evaluate('hitches.samples.at(-1)'), cycle)
        row['model'] = model
        row['buffer'] = page.locator('#game-canvas').evaluate('c=>[c.width,c.height]')
        print(row, flush=True)
        assert row['buffer'] == [1280, 720], row
        assert (row['source'], row['target']) == ('CHASE', 'FPV'), row
        assert row['firstRenderMs'] >= row['dispatchMs'] >= 0, row
        expect(page.locator('#hud-root')).to_have_class(re.compile(r'\bfpv-mode\b'))
        expect(page.locator('#respawn-kit')).to_be_hidden()
        assert not page.evaluate('document.hidden')
        rows.append(row)
        expect(camera).to_contain_text('FPV')
        for mode in ['LOCKED', 'CHASE']:
            page.keyboard.press('v')
            expect(camera).to_contain_text(mode)


def swap(page):
    # Pulse pitch from the visible altimeter so a continuous dive cannot loop.
    held = False
    deadline = monotonic() + 65
    try:
        while monotonic() < deadline:
            delta = page.evaluate("""async () => {
                const alt=()=>parseFloat(document.querySelector('#hud-alt').textContent);
                const start=alt(), kit=document.querySelector('#respawn-kit');
                let elapsed=0, prev=performance.now();
                while(elapsed<250){
                    const now=await new Promise(requestAnimationFrame);
                    elapsed+=Math.min(50,Math.max(0,now-prev));
                    prev=now;
                    if(!kit.hidden)return null;
                }
                return alt()-start;
            }""")
            if delta is None:
                break
            if not held and delta > -9:
                page.keyboard.down('w')
                held = True
            elif held and delta < -12:
                page.keyboard.up('w')
                held = False
        else:
            raise AssertionError('Loadout did not open after dive')
    finally:
        page.keyboard.up('w')
    launch = page.locator('#kit-respawn')
    expect(launch).to_be_enabled()
    # Late aircraft changes must still be accepted after the old five-second
    # automatic respawn would have put us back in the air.
    page.wait_for_timeout(5500)
    expect(page.locator('#respawn-kit')).to_be_visible()
    expect(launch).to_be_enabled()
    page.keyboard.press('7')
    expect(page.locator('#respawn-model')).to_have_text('Mustang')
    page.screenshot(path='screenshots/manual-respawn.png')
    launch.click()
    expect(page.locator('#respawn-kit')).to_be_hidden()
    expect(page.locator('#arena-kit-current')).to_have_text('Mustang · Twin .50')


def run(page, url, respawn, output):
    failures = []
    page.on('pageerror', lambda error: failures.append(str(error)))
    page.on('websocket', lambda socket: failures.append(socket.url))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    page.add_init_script(probe)
    page.goto(url)
    settings(page)
    page.click('[data-sortie=dogfight]')
    for name, value in [('fight-rules','arena'), ('pacific-map','lagoon'), ('pacific-plane','corsair'),
                        ('arena-weapon','fifty_cal'), ('arena-collisions','off'),
                        ('bot-enemies','15'), ('enemy-skill','cadet')]:
        page.select_option('#'+name, value)
    expect(page.locator('#dispatch-ready')).to_contain_text('16/16')
    if respawn:
        for mode,score,minutes in [('score','5','0'),('time','0','3'),('open','0','0'),('both','5','3')]:
            page.select_option('#round-end',mode)
            expect(page.locator('#ffa-limit')).to_have_value(score)
            expect(page.locator('#team-minutes')).to_have_value(minutes)
        page.select_option('#team-minutes','15')
    page.click('#btn-run')
    if respawn:
        expect(page.locator('#arena-goal')).to_contain_text('5000')
        expect(page.locator('#arena-clock')).to_be_visible()
        print('Combined FFA points and clock',page.locator('#arena-clock').text_content())
    expect(page.locator('#btn-hud-cam')).to_be_visible()
    page.mouse.move(640, 360)
    renderer = page.evaluate('hitches.arm()')
    page.wait_for_function('hitches.frames.length >= 2')
    assert not any(s in renderer.lower() for s in ('swiftshader', 'warp', 'basic render')), renderer
    assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
    print(renderer, flush=True)
    rows = []
    for model in ['Corsair', 'Mustang'] if respawn else ['Corsair']:
        if model == 'Mustang':
            swap(page)
        measure(page, model, rows)
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        assert not failures, failures
        output.write_text(json.dumps(dict(renderer=renderer, bots=15, samples=rows), indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--respawn', action='store_true', help='Dive and switch to a Mustang')
    args = parser.parse_args()
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid gallery label')
    output = Path('screenshots') / f'{label}-arena-views.json'
    output.parent.mkdir(exist_ok=True)
    expect.set_options(timeout=15000)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            run(browser.new_page(viewport=dict(width=1280, height=720), device_scale_factor=1),
                url, args.respawn, output)
        finally:
            browser.close()
