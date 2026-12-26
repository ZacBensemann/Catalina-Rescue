"""Run after a build via python -u tests/hosted.py --only arena_frames.

Measure browser callback intervals independently of physical display refresh.
Run in isolation and compare like renderers and drawing-buffer sizes.
MOBILE_ARENA=1 approximates Galaxy S24 Ultra landscape touch layout on the
host GPU. Set ARENA_AIRCRAFT=mustang to measure a fighter on either profile.
ARENA_GPU=1 also times GPU commands from first clear through render completion
when supported. ARENA_FIXED_HIGH=1 holds High settings at fixed resolution.
ARENA_MAP=queenstown or tasman selects the corresponding New Zealand terrain.
Set ARENA_SECONDS=60 for a longer run (default 12, range 1–600), ARENA_1080P=1
for a desktop 1920x1080 viewport, ARENA_PRESET=mobile|balanced|high and
ARENA_RESOLUTION=auto|fixed to override the installed defaults. ARENA_SQUALL=1
selects Storm with frozen time, a fixed wind and a repeatable browser RNG seed.
Compare activeFlight for runs with deaths. GPU samples cover the whole run.
"""
import json
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ.get('GAME_URL', '').rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only arena_frames')
expect.set_options(timeout=30000)
mobile = os.environ.get('MOBILE_ARENA') == '1'
full_hd = os.environ.get('ARENA_1080P') == '1'
if mobile and full_hd:
    raise ValueError('Choose either MOBILE_ARENA or ARENA_1080P')
profile = 's24-landscape-emulated' if mobile else 'desktop'
viewport = dict(width=915, height=360) if mobile else dict(width=1280, height=720)
if full_hd:
    viewport = dict(width=1920, height=1080)
dpr = 3.5 if mobile else 1
area = os.environ.get('ARENA_MAP', 'lagoon')
model = os.environ.get('ARENA_AIRCRAFT', 'catalina')
gpu = os.environ.get('ARENA_GPU') == '1'
fixed_high = os.environ.get('ARENA_FIXED_HIGH') == '1'
seconds = int(os.environ.get('ARENA_SECONDS', '12'))
squall = os.environ.get('ARENA_SQUALL') == '1'
preset = os.environ.get('ARENA_PRESET', 'high' if fixed_high else '')
resolution = os.environ.get('ARENA_RESOLUTION', 'fixed' if fixed_high else '')
if not 1 <= seconds <= 600:
    raise ValueError('ARENA_SECONDS must be between 1 and 600')
if preset not in ('', 'mobile', 'balanced', 'high') or resolution not in ('', 'auto', 'fixed'):
    raise ValueError('Invalid ARENA_PRESET or ARENA_RESOLUTION')
if fixed_high and (preset, resolution) != ('high', 'fixed'):
    raise ValueError('Remove ARENA_FIXED_HIGH when selecting a different graphics profile')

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

sample = """({measureGpu, duration}) => new Promise((resolve, reject) => {
    const canvas = document.querySelector('#game-canvas');
    const hud = document.querySelector('#hud-root');
    const fate = document.querySelector('#duel-fate');
    const picker = document.querySelector('#respawn-kit');
    const raf = window.requestAnimationFrame;
    const finishGpu = measureGpu && (""" + gpu_timer + """)(canvas.getContext('webgl2'), raf);
    const gaps = [], sizes = {}, activeSizes = {}, flying = [], changes = [];
    let start, last, lastSize, lastDown, respawnFrames = 0;
    const round = n => Math.round(n * 100) / 100;
    function summary(intervals, framesByBuffer) {
        const frames = intervals.length;
        const ms = intervals.reduce((a,b) => a+b, 0);
        if (!frames) return {frames, seconds:0, framesByBuffer};
        intervals.sort((a,b) => a-b);
        const percentile = p => round(intervals[Math.ceil(frames*p)-1]);
        return {seconds:round(ms/1000), frames, averageFps:round(1000*frames/ms),
                medianMs:percentile(.5), p95Ms:percentile(.95),
                p99Ms:percentile(.99), maxMs:percentile(1), framesByBuffer};
    }
    function abort(reason) {
        clearTimeout(timeout);
        if (finishGpu) finishGpu();
        reject(Error(reason));
    }
    const timeout = setTimeout(() => abort('Arena rAF sampling stalled'), duration+18000);
    function frame(now) {
        const down = hud.classList.contains('arena-respawning') || !!fate?.textContent ||
            (picker && !picker.hidden);
        if (document.hidden || (!down && !hud.classList.contains('fpv-mode')))
            return abort('Lost foreground cockpit view during sample');
        const size = canvas.width + 'x' + canvas.height;
        if (last === undefined) start = now;
        else {
            if (size !== lastSize) changes.push(gaps.length);
            gaps.push(now - last);
            // Exclude both boundaries of a replay or respawn from flight data.
            flying.push(!down && !lastDown);
            if (down) respawnFrames++;
            if (!down && !lastDown) activeSizes[size] = (activeSizes[size] || 0) + 1;
            sizes[size] = (sizes[size] || 0) + 1;
        }
        last = now;
        lastSize = size;
        lastDown = down;
        if (now - start < duration) return raf.call(window, frame);
        clearTimeout(timeout);
        // The resize may land on either side of the sampled rAF timestamp.
        // Include one interval before and after each observed buffer change.
        let worst = null, activeWorst = null, activeChanges = 0;
        for (const i of changes) {
            const from = Math.max(0,i-1), to = i+2;
            const peak = Math.max(...gaps.slice(from,to));
            worst = round(Math.max(worst ?? 0, peak));
            if (flying.slice(from,to).every(Boolean)) {
                activeChanges++;
                activeWorst = round(Math.max(activeWorst ?? 0, peak));
            }
        }
        const active = gaps.filter((_,i) => flying[i]);
        resolve({
            ...summary(gaps,sizes), respawnFrames,
            includesRespawn: active.length !== gaps.length,
            resizeEvents: changes.length, worstNearResizeMs: worst,
            activeFlight: {...summary(active,activeSizes), resizeEvents:activeChanges,
                           worstNearResizeMs:activeWorst},
            ...(finishGpu ? {gpu:finishGpu()} : {})
        });
    }
    raf.call(window, frame);
})"""


with sync_playwright() as driver:
    args = ['--mute-audio', '--enable-gpu', '--use-angle=d3d11']
    if squall:
        # WeatherSystem picks a random starting phase for its storm front.
        args.append('--js-flags=--random-seed=1942')
    browser = driver.chromium.launch(channel='msedge', args=args)
    try:
        page = browser.new_page(viewport=viewport, device_scale_factor=dpr,
                                has_touch=mobile, is_mobile=mobile)
        press = page.tap if mobile else page.click
        errors, sockets = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('websocket', lambda socket: sockets.append(socket.url))
        page.goto(url)
        graphics = dict(preset='device-default', resolution='auto')
        if preset or resolution or squall:
            press('#flight-settings-open')
            panel = page.locator('#flight-settings')
            if preset:
                panel.locator('[name=preset]').select_option(preset)
            if resolution:
                panel.locator('[name=resolution]').select_option('full' if resolution == 'fixed' else 'auto')
            if squall:
                panel.locator('[name=weather]').select_option('tropical_squall')
                panel.locator('[name=timeRate]').select_option('0')
                panel.locator('[name=minutes]').fill('960')
                panel.locator('[name=windSpeed]').fill('10')
                panel.locator('[name=windFrom]').fill('68')
                expect(panel.locator('#fs-clock')).to_have_text('16:00')
            panel.locator('button[type=submit]').click()
            expect(panel).to_be_hidden()
            saved = page.evaluate("JSON.parse(localStorage.getItem('mayday.flightSettings.v1'))")
            graphics = saved['graphics']
            if squall:
                assert saved['conditions'] == dict(weather='tropical_squall', hour=16, timeRate=0,
                                                   windSpeed=10, windFrom=68), saved['conditions']
        if resolution:
            assert graphics['resolution'] == ('full' if resolution == 'fixed' else 'auto'), graphics
        if fixed_high:
            assert graphics['detail'] == '1.75' and graphics['effects'] == 'bloom' and graphics['shadows'] == 'on'
        choose_sortie(page, 'dogfight', touch=mobile)
        page.select_option('#fight-rules', 'arena')
        page.select_option('#pacific-map', area)
        page.select_option('#pacific-plane', model)
        page.select_option('#arena-weapon', 'fifty_cal')
        page.select_option('#bot-enemies', '15')
        page.select_option('#enemy-skill', 'cadet')
        expect(page.locator('#dispatch-ready')).to_contain_text('16/16')
        press('#btn-run')
        bots = page.locator('#arena-scores tr[data-bot=cadet]')
        expect(bots).to_have_count(15)
        if area in ('queenstown', 'tasman'):
            expect(page.locator('.flight-map-bar span').first).to_have_text('NZQN' if area=='queenstown' else 'TASMAN')
        camera = page.locator('#btn-hud-cam')
        expect(camera).to_contain_text('CHASE')
        press('#btn-hud-cam')
        if not mobile:
            page.mouse.move(viewport['width']/2, viewport['height']/2)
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
        report = page.evaluate(sample, dict(measureGpu=gpu, duration=seconds*1000))
        if fixed_high:
            report['graphics'] = 'fixed-high'
        report['settings'] = graphics
        if squall:
            report['weather'] = dict(saved['conditions'], browserSeed=1942)
        if report['includesRespawn']:
            print('Respawn occurred. Compare activeFlight only. Whole-run and GPU figures include replay.', flush=True)
        report.update(map=area, profile=profile, aircraft=model, viewport=viewport, dpr=dpr, renderer=renderer)
        print('Arena rAF', json.dumps(report, sort_keys=True), flush=True)
        if area == 'queenstown':
            page.screenshot(path=f'screenshots/queenstown-ffa-{profile}.jpg',quality=94,scale='css')
        assert report['activeFlight']['frames'], 'No active flight intervals in this sample'
        expect(camera).to_contain_text('FPV')
        expect(bots).to_have_count(15)
        expect(page.locator('#arena-results')).to_be_hidden()
        assert not errors, errors
        assert not sockets, sockets
    finally:
        browser.close()
