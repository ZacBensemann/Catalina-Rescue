"""Run python tests/crash_gallery.py against an existing build or local GAME_URL.
GALLERY_LABEL separates comparison runs. No multiplayer connection required.
"""
from base64 import b64decode
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import socket
import subprocess

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


@contextmanager
def hosted():
    url = os.getenv('GAME_URL', '').rstrip('/')
    if url:
        if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
            raise ValueError('Use an isolated local GAME_URL')
        yield url
        return
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = str(sock.getsockname()[1])
    url = 'http://127.0.0.1:' + port
    server = subprocess.Popen(['node', 'server/hosted.mjs'], stdout=subprocess.PIPE, text=True,
                              env=dict(os.environ, PORT=port, PUBLIC_ORIGIN=url))
    try:
        assert url in server.stdout.readline()
        yield url
    finally:
        server.terminate()
        server.wait(timeout=10)


# Keep real hardware and automatic input selection out of the dive. Match
# water_gallery's standard gamepad, leaving it neutral until the HUD is ready.
pilot = """
    const pad = {id:'Xbox Wireless Controller', index:0, connected:true,
        mapping:'standard', axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
"""


# Register after the game loop and read rendered pixels before presentation.
# Follow CrashReplay's 150 ms frame cap even on software renderers. Encode
# after debrief so PNG compression never delays the next target frame.
observe = """() => {
    const canvas = document.querySelector('#game-canvas');
    const gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const fate = document.querySelector('#duel-fate');
    const modal = document.querySelector('#hud-end-modal');
    const targets = [260, 760, 1700, 2750];
    const report = window.__maydayImpactCapture = {frames: [],
        renderer:gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)};
    const images = window.__maydayImpactFrames = [];
    const axes = navigator.getGamepads()[0].axes;
    axes[1] = -.78;
    let last, elapsed = 0;
    function sample(now) {
        const dt = Math.max(1, Math.min(150, now - (last ?? now)));
        last = now;
        if (!modal.classList.contains('hidden')) {
            report.end = now;
            return;
        }
        if (fate.textContent.includes('IMPACT') && fate.getClientRects().length) {
            axes[1] = 0;
            report.start ??= now;
            report.label ??= fate.textContent;
            elapsed += dt;
            if (elapsed >= targets[images.length]) {
                const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
                const pixels = new Uint8Array(w*h*4);
                gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                images.push({w,h,pixels});
                report.frames.push(Math.round(elapsed));
            }
        } else if (report.start) report.clear ??= now;
        requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
    return report.renderer;
}"""


encode = """i => {
    const {w,h,pixels} = __maydayImpactFrames[i];
    const frame = document.createElement('canvas');
    frame.width=w; frame.height=h;
    const ctx=frame.getContext('2d'), image=ctx.createImageData(w,h);
    // WebGL rows start at the bottom. Reject a blank or lost drawing buffer.
    let low=255, high=0;
    for(let y=0; y<h; y++){
        image.data.set(pixels.subarray(y*w*4,(y+1)*w*4),(h-y-1)*w*4);
        for(let x=0; x<w; x+=32){
            const green=pixels[(y*w+x)*4+1];
            low=Math.min(low,green); high=Math.max(high,green);
        }
    }
    if(high-low < 5) throw Error('Blank crash frame '+i);
    ctx.putImageData(image,0,0);
    return frame.toDataURL().split(',')[1];
}"""


def capture(browser, url, mode, expected, prefix):
    page = browser.new_page(viewport=dict(width=1280, height=720))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda msg: errors.append(msg.text[:500])
            if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
    try:
        page.add_init_script(pilot)
        page.goto(url)
        page.click('#flight-settings-open')
        panel = page.locator('#flight-settings')
        for name, value in [('controls', 'gamepad'), ('view', 'chase'), ('preset', 'high'),
                            ('resolution', 'full'), ('weather', 'golden_clear'), ('timeRate', '0')]:
            panel.locator(f'[name={name}]').select_option(value)
        panel.locator('[name=minutes]').fill('900')
        panel.locator('[name=windSpeed]').press('Home')
        panel.locator('button[type=submit]').click()
        expect(panel).to_be_hidden()
        choose_sortie(page, mode)
        if mode == 'tasman':
            page.select_option('#nz-plane', 'cessna')
            page.select_option('#nz-start', 'air')
        else:
            page.select_option('#pacific-plane', 'catalina')
        page.click('#btn-run')
        expect(page.locator('#hud-alt')).to_be_visible(timeout=30000)
        page.mouse.move(640, 360)
        print(mode, page.evaluate(observe), flush=True)
        page.wait_for_function('__maydayImpactCapture.start || __maydayImpactCapture.end', timeout=20000)
        page.wait_for_function('__maydayImpactCapture.end', timeout=30000)
        expect(page.locator('#end-title')).to_be_visible()
        page.screenshot(path=f'{prefix}-debrief.png')
        report = page.evaluate('__maydayImpactCapture')
        for index, stage in enumerate(('fireball', 'plume', 'wreck', 'settled')[:len(report['frames'])]):
            image = page.evaluate(encode, index)
            Path(f'{prefix}-{stage}.png').write_bytes(b64decode(image))
        assert not errors, errors
        assert expected in report.get('label', '') and len(report['frames']) == 4, report
        report['holdMs'] = round(report.get('clear', report['end']) - report['start'])
        report['debriefMs'] = round(report['end'] - report['start'])
        Path(f'{prefix}.json').write_text(json.dumps(report, indent=2))
        print(prefix, report, flush=True)
        assert report['holdMs'] >= 3000, report
    except Exception:
        print(mode, errors, page.evaluate("""() => ({
            report:window.__maydayImpactCapture, hidden:document.hidden,
            pitch:navigator.getGamepads()[0]?.axes[1],
            hud:Object.fromEntries(Array.from(document.querySelectorAll(
                '#hud-alt,#hud-speed,#hud-thr,#hud-fps,#duel-fate,#run-guide,#end-title'
            ), el=>[el.id,el.textContent]))
        })"""), flush=True)
        page.screenshot(path=f'{prefix}-failure.png', timeout=5000)
        raise
    finally:
        page.close()


if __name__ == '__main__':
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid gallery label')
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            for mode, expected in [('free', 'WATER IMPACT'), ('tasman', 'GROUND IMPACT')]:
                capture(browser, url, mode, expected, shots / f'{label}-crash-{mode}')
        finally:
            browser.close()
