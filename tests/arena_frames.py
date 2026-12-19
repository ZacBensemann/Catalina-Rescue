"""Run after a build via python -u tests/hosted.py --only arena_frames.

Measure browser callback intervals, not physical display refresh or GPU time.
Run in isolation and compare like renderers and drawing-buffer sizes.
MOBILE_ARENA=1 approximates Galaxy S24 Ultra landscape touch layout on the
host GPU. Set ARENA_AIRCRAFT=mustang to measure a fighter on either profile.
"""
import json
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ.get('GAME_URL', '').rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only arena_frames')
expect.set_options(timeout=30000)
mobile = os.environ.get('MOBILE_ARENA') == '1'
profile = 's24-landscape-emulated' if mobile else 'desktop'
viewport = dict(width=915, height=360) if mobile else dict(width=1280, height=720)
dpr = 3.5 if mobile else 1
model = os.environ.get('ARENA_AIRCRAFT', 'catalina')

sample = """() => new Promise((resolve, reject) => {
    const canvas = document.querySelector('#game-canvas');
    const hud = document.querySelector('#hud-root');
    const gaps = [], sizes = {};
    let start, last, respawnFrames = 0;
    const timeout = setTimeout(() => reject(Error('Arena rAF sampling stalled')), 30000);
    function frame(now) {
        if (document.hidden || !hud.classList.contains('fpv-mode'))
            return reject(Error('Lost foreground cockpit view during sample'));
        if (last === undefined) start = now;
        else {
            gaps.push(now - last);
            if (hud.classList.contains('arena-respawning')) respawnFrames++;
            const size = canvas.width + 'x' + canvas.height;
            sizes[size] = (sizes[size] || 0) + 1;
        }
        last = now;
        if (now - start < 12000) return requestAnimationFrame(frame);
        clearTimeout(timeout);
        gaps.sort((a,b) => a-b);
        const round = n => Math.round(n * 100) / 100;
        const percentile = p => round(gaps[Math.ceil(gaps.length*p)-1]);
        resolve({
            seconds: round((now-start)/1000), frames: gaps.length,
            averageFps: round(1000*gaps.length/(now-start)),
            medianMs: percentile(.5), p95Ms: percentile(.95),
            p99Ms: percentile(.99), maxMs: percentile(1),
            framesByBuffer: sizes, respawnFrames
        });
    }
    requestAnimationFrame(frame);
})"""


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
    try:
        page = browser.new_page(viewport=viewport, device_scale_factor=dpr,
                                has_touch=mobile, is_mobile=mobile)
        press = page.tap if mobile else page.click
        errors, sockets = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('websocket', lambda socket: sockets.append(socket.url))
        page.goto(url)
        press('[data-sortie=dogfight]')
        page.select_option('#fight-rules', 'arena')
        page.select_option('#pacific-plane', model)
        page.select_option('#arena-weapon', 'fifty_cal')
        page.select_option('#bot-enemies', '15')
        page.select_option('#enemy-skill', 'cadet')
        expect(page.locator('#dispatch-ready')).to_contain_text('16/16')
        press('#btn-run')
        bots = page.locator('#arena-scores tr[data-bot=cadet]')
        expect(bots).to_have_count(15)
        camera = page.locator('#btn-hud-cam')
        expect(camera).to_contain_text('CHASE')
        press('#btn-hud-cam')
        if not mobile:
            page.mouse.move(640, 360)
        expect(camera).to_contain_text('FPV')
        kit = page.locator('#arena-kit-current')
        expect(kit).to_have_text(model.title()+' · Twin .50')
        expect(kit).to_be_in_viewport(ratio=.95)
        if mobile:
            assert kit.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), 'Clipped aircraft label'
            expect(page.locator('#arena-toggle')).to_have_attribute('aria-expanded', 'false')
            # Trial taps check for overlapping controls without altering flight.
            for selector in ('#touch-stick', '#touch-fire', '#touch-flaps', '#btn-hud-cam', '#arena-toggle'):
                control = page.locator(selector)
                expect(control).to_be_in_viewport(ratio=.95)
                control.tap(trial=True, timeout=10000)
        renderer = page.evaluate("""() => {
            const gl = document.querySelector('#game-canvas').getContext('webgl2');
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        print('Edge', browser.version, profile, model, 'FPV, 15 cadet bots, renderer', renderer, flush=True)
        page.wait_for_timeout(3000)
        report = page.evaluate(sample)
        report.update(profile=profile, aircraft=model, viewport=viewport, dpr=dpr, renderer=renderer)
        print('Arena rAF', json.dumps(report, sort_keys=True), flush=True)
        expect(camera).to_contain_text('FPV')
        expect(bots).to_have_count(15)
        expect(page.locator('#arena-results')).to_be_hidden()
        assert not errors, errors
        assert not sockets, sockets
    finally:
        browser.close()
