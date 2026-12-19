"""Run after npm run build. Measures browser timings, not display scanout."""
import argparse
import json
import os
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
    const frames = [];
    window.samples = [];
    let current;
    function frame() {
        const now = performance.now();
        frames.push(now);
        if (frames.length === 21) window.baselineReady = true;
        if (current && current.labelAt && !current.frameAt) current.frameAt = now;
        if (current && current.frameAt && now >= current.frameAt + 650) {
            const i = current.index;
            const gaps = times => times.slice(1).map((t,j) => t-times[j]);
            samples.push({
                from:current.from, to:current.to,
                labelMs:current.labelAt-current.inputAt,
                frameMs:current.frameAt-current.inputAt,
                size:[canvas.width,canvas.height],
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
    const gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'Unavailable';
}"""

with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = str(sock.getsockname()[1])
url = 'http://127.0.0.1:' + port
server = subprocess.Popen(['node', 'server/hosted.mjs'], env=dict(os.environ, PORT=port, PUBLIC_ORIGIN=url),
                          stdout=subprocess.PIPE, text=True)
try:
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
        if 'D3D11' not in renderer or 'SwiftShader' in renderer:
            print('Warning: hardware D3D11 timing unconfirmed')
        page.wait_for_timeout(args.warmup * 1000)
        page.wait_for_function('window.baselineReady')
        page.mouse.move(960, 540)
        modes = ['CHASE', 'FPV', 'LOCKED']
        if args.aircraft == 'catalina':
            modes[2:2] = ['BLISTER', 'WINCH']
        first = page.locator('#btn-hud-cam').text_content().split()[0]
        start = modes.index(first)
        for i in range(len(modes) * args.cycles):
            if args.input == 'key':
                page.keyboard.press('v')
            else:
                page.click('#btn-hud-cam')
            page.wait_for_function('n => samples.length > n', arg=i, timeout=10000)
            row = page.evaluate('samples.at(-1)')
            assert row['to'].split()[0] == modes[(start+i+1) % len(modes)], row
            assert not errors, errors
            assert not page.evaluate("document.hidden || !document.querySelector('#hud-end-modal').classList.contains('hidden')")
            for key in ('before', 'after'):
                gaps = row.pop(key)
                row[key + 'MedianMs'] = round(statistics.median(gaps), 1)
                row[key + 'MaxMs'] = round(max(gaps), 1)
            for key in ('labelMs', 'frameMs'):
                row[key] = round(row[key], 1)
            print(json.dumps(dict(cycle=i//len(modes)+1, **row)), flush=True)
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
