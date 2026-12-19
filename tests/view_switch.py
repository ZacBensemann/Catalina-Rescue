"""Use hosted.py --only view_switch or run standalone after building.

frameMs measures the first post-render animation callback. gpuReadyMs is an
upper bound from a nonblocking WebGL fence, including browser scheduling.
Neither measures physical display scanout. No fixed frame-rate budget applies.
"""
import argparse
import json
import os
import re
import socket
import statistics
import subprocess

from playwright.sync_api import sync_playwright


parser = argparse.ArgumentParser()
parser.add_argument('--aircraft', choices=['catalina', 'corsair', 'spitfire', 'zero', 'mustang', 'mitchell'],
                    default='catalina')
parser.add_argument('--cycles', type=int, default=3)
parser.add_argument('--warmup', type=float, default=5.5)
parser.add_argument('--input', choices=['key', 'button'], default='key')
args = parser.parse_args()
if args.cycles < 2 or not 0 <= args.warmup < float('inf'):
    parser.error('Use at least two cycles and a nonnegative warmup.')

# Register after launch so this callback samples the end of game frames.
# Include the frame straddling input in the post-switch gaps. Recording
# performance.now() captures synchronous work that the rAF timestamp omits.
observe = """() => {
    const label = document.querySelector('#btn-hud-cam');
    const canvas = document.querySelector('#game-canvas');
    const gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    // Sample the 3D canvas without the HUD. Copy once per switch, after the
    // fence, and defer pixel readback until the frame-gap window has closed.
    function thumbnail() {
        const thumb = document.createElement('canvas');
        thumb.width = 48;
        thumb.height = 27;
        const ctx = thumb.getContext('2d');
        ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
        return () => ctx.getImageData(0, 0, thumb.width, thumb.height).data;
    }
    let previous;
    function checkFence(sample, fence) {
        const status = gl.clientWaitSync(fence, 0, 0);
        if (status === gl.TIMEOUT_EXPIRED) {
            setTimeout(() => checkFence(sample, fence), 4);
            return;
        }
        sample.readyAt = performance.now();
        gl.deleteSync(fence);
        if (status === gl.WAIT_FAILED) sample.failed = true;
    }
    const frames = [];
    window.samples = [];
    let current;
    function frame() {
        const now = performance.now();
        frames.push(now);
        if (frames.length === 1) previous = thumbnail();
        if (frames.length === 22) window.baselineReady = true;
        if (current && current.labelAt && !current.frameAt) {
            current.frameAt = now;
            current.size = [canvas.width, canvas.height];
            const sample = current;
            const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            gl.flush();
            setTimeout(() => checkFence(sample, fence), 0);
            current.image = thumbnail();
        }
        if (current && current.readyAt && now >= current.frameAt + 650) {
            const i = current.index;
            const gaps = times => times.slice(1).map((t,j) => t-times[j]);
            const before = previous(), after = current.image();
            let delta = 0;
            for (let j=0; j<before.length; j++) delta += Math.abs(after[j]-before[j]);
            previous = current.image;
            samples.push({
                from:current.from, to:current.to,
                labelMs:current.labelAt-current.inputAt,
                frameMs:current.frameAt-current.inputAt,
                gpuReadyMs:current.failed ? null : current.readyAt-current.inputAt,
                pixelDelta:delta / before.length,
                size:current.size,
                before:gaps(frames.slice(Math.max(0,i-21), i)),
                after:gaps(frames.slice(i-1))
            });
            current = null;
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    function start() {
        current = {from:label.textContent, inputAt:performance.now(), index:frames.length};
    }
    window.addEventListener('keydown', e => { if(e.code === 'KeyV' && !e.repeat) start(); }, true);
    label.addEventListener('click', start, true);
    new MutationObserver(() => {
        if(current && !current.labelAt && label.textContent !== current.from) {
            current.labelAt = performance.now();
            current.to = label.textContent;
        }
    }).observe(label, {childList:true, characterData:true, subtree:true});
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'Unavailable';
}"""

server = None
url = os.getenv('GAME_URL', '').rstrip('/')
if url:
    if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
        parser.error('Use an isolated local hosted server.')
else:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = str(sock.getsockname()[1])
    url = 'http://127.0.0.1:' + port
    server = subprocess.Popen(['node', 'server/hosted.mjs'], env=dict(os.environ, PORT=port, PUBLIC_ORIGIN=url),
                              stdout=subprocess.PIPE, text=True)
try:
    if server:
        assert url in server.stdout.readline()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11'])
        page = browser.new_page(viewport=dict(width=1920, height=1080))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(url)
        page.evaluate("""localStorage.setItem('mayday.flightSettings.v1',JSON.stringify({
            graphics:{preset:'high'},conditions:{hour:16,timeRate:0,windSpeed:0,windFrom:0,weather:'golden_clear'}
        }))""")
        page.reload()
        page.click('[data-sortie=free]')
        page.select_option('#pacific-plane', args.aircraft)
        page.click('#btn-run')
        page.wait_for_selector('#hud-fps')
        renderer = page.evaluate(observe)
        print(args.aircraft, args.input, renderer)
        software = any(s in renderer.lower() for s in ('swiftshader','llvmpipe','softpipe','warp','basic render'))
        if software or renderer == 'Unavailable':
            print('Software or unknown renderer. Treat timings as diagnostic only.')
        page.wait_for_timeout(args.warmup * 1000)
        page.wait_for_function('window.baselineReady')
        page.mouse.move(960, 540)
        modes = ['CHASE', 'FPV', 'LOCKED']
        if args.aircraft == 'catalina':
            modes[2:2] = ['BLISTER', 'WINCH']
        first = page.locator('#btn-hud-cam').text_content().split()[0]
        start = modes.index(first)
        timings = {mode: [] for mode in modes}
        for i in range(len(modes) * args.cycles):
            if args.input == 'key':
                page.keyboard.press('v')
            else:
                page.click('#btn-hud-cam')
            page.wait_for_function('n => samples.length > n', arg=i, timeout=60000)
            row = page.evaluate('samples.at(-1)')
            assert row['from'].split()[0] == modes[(start+i) % len(modes)], row
            assert row['to'].split()[0] == modes[(start+i+1) % len(modes)], row
            assert row['gpuReadyMs'] is not None and row['gpuReadyMs'] >= row['frameMs'], row
            assert row['pixelDelta'] > 0, ('Unchanged canvas across camera modes', row)
            assert not errors, errors
            assert not page.evaluate("document.hidden || !document.querySelector('#hud-end-modal').classList.contains('hidden')")
            for key in ('before', 'after'):
                gaps = row.pop(key)
                row[key + 'MedianMs'] = round(statistics.median(gaps), 1)
                row[key + 'MaxMs'] = round(max(gaps), 1)
            for key in ('labelMs', 'frameMs', 'gpuReadyMs', 'pixelDelta'):
                row[key] = round(row[key], 1)
            timings[row['to'].split()[0]].append(row['gpuReadyMs'])
            print(json.dumps(dict(cycle=i//len(modes)+1, **row)), flush=True)
        for mode, samples in timings.items():
            print(json.dumps(dict(mode=mode, firstGpuReadyMs=samples[0],
                                  repeatMedianGpuReadyMs=round(statistics.median(samples[1:]), 1),
                                  maxGpuReadyMs=max(samples))), flush=True)
        browser.close()
finally:
    if server:
        server.terminate()
        server.wait(timeout=10)
