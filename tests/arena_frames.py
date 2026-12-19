"""Run after a build via python -u tests/hosted.py --only arena_frames.

Measure browser callback intervals independently of physical display refresh.
Run in isolation and compare like renderers and drawing-buffer sizes.
MOBILE_ARENA=1 approximates Galaxy S24 Ultra landscape touch layout on the
host GPU. Set ARENA_AIRCRAFT=mustang to measure a fighter on either profile.
ARENA_GPU=1 also times GPU commands from first clear through render completion
when supported. ARENA_FIXED_HIGH=1 holds High settings at fixed resolution.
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
gpu = os.environ.get('ARENA_GPU') == '1'
fixed_high = os.environ.get('ARENA_FIXED_HIGH') == '1'

# Only the test page is instrumented. Start at Three's first clear inside a
# rendering callback and end in that same callback, never across a vsync wait.
gpu_timer = """(gl, raf) => {
    const ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return () => ({status:'unsupported', samples:0});
    const free = [], pending = [], times = [];
    for (let i = 0; i < 8; i++) {
        const query = gl.createQuery();
        if (query) free.push(query);
    }
    const clear = gl.clear;
    let inFrame = false, active, enabled = true, disjoint = 0, discarded = 0, skipped = 0;
    function poll() {
        const ready = pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE);
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
            disjoint++;
            discarded += pending.length;
            while (pending.length) free.push(pending.pop());
        } else if (ready) {
            const q = pending.shift();
            const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
            if (Number.isFinite(ns) && ns > 0) times.push(ns / 1e6);
            else discarded++;
            free.push(q);
        }
    }
    gl.clear = function(mask) {
        if (inFrame) {
            inFrame = false;
            poll();
            active = free.pop();
            if (active) gl.beginQuery(ext.TIME_ELAPSED_EXT, active);
            else skipped++;
        }
        clear.call(gl, mask);
    };
    window.requestAnimationFrame = callback => raf.call(window, now => {
        inFrame = enabled;
        try { callback.call(window, now); }
        finally {
            inFrame = false;
            if (active) {
                gl.endQuery(ext.TIME_ELAPSED_EXT);
                pending.push(active);
                active = undefined;
            }
        }
    });
    return () => {
        enabled = false;
        window.requestAnimationFrame = raf;
        delete gl.clear;
        poll();
        for (const q of [...free, ...pending]) gl.deleteQuery(q);
        const samples = times.length;
        const result = {status:samples ? 'ok' : 'no-valid-samples', samples,
                        disjoint, discarded, skipped, pending:pending.length};
        if (!samples) return result;
        times.sort((a,b) => a-b);
        const at = p => Number(times[Math.ceil(samples*p)-1].toFixed(3));
        return {...result, medianMs:at(.5), p95Ms:at(.95), p99Ms:at(.99), maxMs:at(1)};
    };
}"""

sample = """measureGpu => new Promise((resolve, reject) => {
    const canvas = document.querySelector('#game-canvas');
    const hud = document.querySelector('#hud-root');
    const raf = window.requestAnimationFrame;
    const finishGpu = measureGpu && (""" + gpu_timer + """)(canvas.getContext('webgl2'), raf);
    const gaps = [], sizes = {};
    let start, last, respawnFrames = 0;
    function abort(reason) {
        clearTimeout(timeout);
        if (finishGpu) finishGpu();
        reject(Error(reason));
    }
    const timeout = setTimeout(() => abort('Arena rAF sampling stalled'), 30000);
    function frame(now) {
        if (document.hidden || !hud.classList.contains('fpv-mode'))
            return abort('Lost foreground cockpit view during sample');
        if (last === undefined) start = now;
        else {
            gaps.push(now - last);
            if (hud.classList.contains('arena-respawning')) respawnFrames++;
            const size = canvas.width + 'x' + canvas.height;
            sizes[size] = (sizes[size] || 0) + 1;
        }
        last = now;
        if (now - start < 12000) return raf.call(window, frame);
        clearTimeout(timeout);
        gaps.sort((a,b) => a-b);
        const round = n => Math.round(n * 100) / 100;
        const percentile = p => round(gaps[Math.ceil(gaps.length*p)-1]);
        resolve({
            seconds: round((now-start)/1000), frames: gaps.length,
            averageFps: round(1000*gaps.length/(now-start)),
            medianMs: percentile(.5), p95Ms: percentile(.95),
            p99Ms: percentile(.99), maxMs: percentile(1),
            framesByBuffer: sizes, respawnFrames,
            ...(finishGpu ? {gpu:finishGpu()} : {})
        });
    }
    raf.call(window, frame);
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
        if fixed_high:
            # The named High preset uses adaptive scaling. Reproduce its
            # other options through the game's custom graphics settings.
            page.add_init_script("""localStorage.setItem('mayday.flightSettings.v1',
                JSON.stringify({graphics:{preset:'custom',resolution:'full',
                    detail:'1.75',shadows:'on',effects:'bloom'}}));""")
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
        report = page.evaluate(sample, gpu)
        if fixed_high:
            report['graphics'] = 'fixed-high'
        report.update(profile=profile, aircraft=model, viewport=viewport, dpr=dpr, renderer=renderer)
        print('Arena rAF', json.dumps(report, sort_keys=True), flush=True)
        expect(camera).to_contain_text('FPV')
        expect(bots).to_have_count(15)
        expect(page.locator('#arena-results')).to_be_hidden()
        assert not errors, errors
        assert not sockets, sockets
    finally:
        browser.close()
