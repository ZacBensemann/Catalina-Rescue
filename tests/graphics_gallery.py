"""Use GALLERY_LABEL=before or after via hosted.py --only graphics_gallery.
Set GALLERY_WEATHER=1 to run the 800 m arena weather series instead.
Set GALLERY_TENDER=1 to follow an AI Catalina through pickup and final approach.
"""
from base64 import b64encode
import json
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local listener from tests/hosted.py')
label = os.getenv('GALLERY_LABEL', 'gallery')
if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
    raise ValueError('GALLERY_LABEL must contain only letters, digits, hyphens or underscores')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)
weather_hours = {'midday': 720, 'dawn': 375, 'dusk': 1065, 'night': 0, 'squall': 720}


def brightness(page, path):
    # Sample the scene between the side HUDs. Keep the original PNG intact.
    stats = page.evaluate("""async bytes => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + bytes;
        await img.decode();
        if (img.width!==1280 || img.height!==720) throw Error('Unexpected gallery dimensions');
        const canvas=document.createElement('canvas');
        canvas.width=160; canvas.height=90;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(img,320,130,640,360,0,0,160,90);
        const pixels=ctx.getImageData(0,0,160,90).data;
        const light=[];
        for(let i=0;i<pixels.length;i+=4)
            light.push(Math.round(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]));
        light.sort((a,b)=>a-b);
        const p=q=>light[Math.floor(light.length*q)];
        return {mean:Math.round(light.reduce((a,b)=>a+b,0)/light.length),
                p01:p(.01),p10:p(.10),p90:p(.90),p99:p(.99)};
    }""", b64encode(path.read_bytes()).decode('ascii'))
    print(path, 'luma 0-255', json.dumps(stats), flush=True)
    assert stats['p99']-stats['p01'] > 2, (path, 'blank scene', stats)
    if stats['p90']-stats['p10'] < 6 or not 8 <= stats['mean'] <= 245:
        print('WARNING: inspect low contrast or extreme brightness', path, flush=True)


# Count submissions to the game canvas, including shadow and post-processing
# passes. Browser frame intervals include scheduling and instrumentation cost.
measure = """async canvas => {
    const gl = canvas.getContext('webgl2');
    const methods = ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'];
    const original = new Map();
    const frames = [];
    let calls=0, instanced=0, instances=0, triangles=0;
    const width=canvas.width, height=canvas.height;
    try {
        for (const method of methods) {
            const draw = gl[method];
            original.set(method, Object.getOwnPropertyDescriptor(gl,method));
            const countIndex = method.startsWith('drawArrays') ? 2 : 1;
            const instanceIndex = method === 'drawArraysInstanced' ? 3 : 4;
            const batched = method.endsWith('Instanced');
            gl[method] = function(mode) {
                const count = arguments[countIndex];
                const copies = batched ? arguments[instanceIndex] : 1;
                calls++;
                if (batched) { instanced++; instances+=copies; }
                if (mode === gl.TRIANGLES) triangles+=Math.floor(count/3)*copies;
                if (mode === gl.TRIANGLE_STRIP || mode === gl.TRIANGLE_FAN)
                    triangles+=Math.max(0,count-2)*copies;
                return draw.apply(this,arguments);
            };
        }
        // Establish a frame boundary after warming the currently selected view.
        let last;
        for (let i=0;i<12;i++) last=await new Promise(requestAnimationFrame);
        for (let i=0;i<30;i++) {
            calls=instanced=instances=triangles=0;
            const now=await new Promise(requestAnimationFrame);
            if (document.hidden || width!==canvas.width || height!==canvas.height || !calls)
                throw Error('Lost foreground fixed-resolution rendering during sample');
            frames.push({ms:now-last,calls,instanced,instances,triangles});
            last=now;
        }
    } finally {
        for (const [method,descriptor] of original) {
            if (descriptor) Object.defineProperty(gl,method,descriptor);
            else delete gl[method];
        }
    }
    const summary={buffer:[width,height],frames:frames.length};
    for (const key of Object.keys(frames[0])) {
        const values=frames.map(frame=>frame[key]).sort((a,b)=>a-b);
        const mean=values.reduce((a,b)=>a+b,0)/values.length;
        const round=value=>Math.round(value*100)/100;
        summary[key]={mean:round(mean),p95:round(values[Math.ceil(.95*values.length)-1])};
        if (key==='ms') summary.rafPerSecond=round(1000/mean);
    }
    return summary;
}"""


def tender_run(page, errors):
    # The regular casualty pickup and extraction route. AI flies and winches,
    # freeing the player to change cameras without disturbing the approach.
    choose_sortie(page, 'custom')
    for role in ['pilot', 'ops']:
        page.select_option(f'[data-role={role}]', 'ai')
    page.select_option('#sel-weather', 'golden_clear')
    for objective in ['fighters', 'gunboats', 'mines', 'rescues']:
        field = page.locator('#rng-' + objective)
        field.press('Home')
        expect(field).to_have_value('1' if objective == 'rescues' else '0')
    page.click('#btn-launch')
    camera = page.locator('#btn-hud-cam')
    expect(camera).to_contain_text('CHASE')
    page.mouse.move(640, 360)

    def cycle(*views):
        for view in views:
            page.keyboard.press('v')
            expect(camera).to_contain_text(view)

    def snapshot(selector, name):
        path = shots / f'{label}-lagoon-catalina-{name}.png'
        before = page.locator('#hud-alt').text_content()
        distance = page.evaluate('selector => document.querySelector(selector)?.textContent', selector)
        if name == 'raft-aft' and not distance:
            return
        assert distance, (selector, 'objective disappeared before capture')
        page.screenshot(path=path)
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        assert not errors, errors
        print(path, 'target', distance, 'altitude', before, flush=True)
        brightness(page, path)

    def approach(selector, metres, name):
        # Compass badges are rebuilt in flight. Read the live distance,
        # without touching the simulation.
        page.wait_for_function("""([selector, metres]) =>
            parseFloat(document.querySelector(selector)?.textContent) <= metres
        """, arg=[selector, metres], timeout=90000)
        snapshot(selector, name)

    cycle('FPV', 'BLISTER', 'WINCH')
    raft = '.cb-rescue .cb-dist'
    approach(raft, 35, 'raft-winch')
    # The cable trails aft. Capture the raft passing beneath it if the
    # survivor is still being hoisted on the far side of the pass.
    page.wait_for_function("""selector => !document.querySelector(selector)
        || parseFloat(document.querySelector(selector).textContent)>=38""", arg=raft)
    if page.locator(raft).count():
        snapshot(raft, 'raft-aft')
    # The tender becomes the active objective only after the rescue.
    expect(page.locator('.cb-extract .cb-dist')).to_be_attached(timeout=60000)
    cycle('LOCKED', 'CHASE', 'FPV')
    expect(page.locator('.fpv-target-title')).to_have_text('TENDER')
    approach('.fpv-target-dist', 220, 'tender-fpv')
    cycle('BLISTER', 'WINCH', 'LOCKED', 'CHASE')
    # Stay just outside the 115 m extraction radius to keep results off screen.
    approach('.cb-extract .cb-dist', 150, 'tender-chase')


def capture(browser, plane, region, views, sky=None, tender=False):
    scene = f'{label}-{region}-{plane}' + (f'-arena-{sky}' if sky else '')
    # Fresh profiles keep the standard launch heading, paint and saved view.
    page = browser.new_page(viewport=dict(width=1280, height=720), device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text[:400])
            if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
    try:
        page.goto(url)
        page.click('#flight-settings-open')
        panel = page.locator('#flight-settings')
        weather = 'tropical_squall' if sky == 'squall' else 'golden_clear'
        for name, value in [('controls', 'keyboard'), ('view', 'chase'), ('preset', 'high'),
                            ('resolution', 'full'), ('detail', '1'), ('weather', weather)]:
            panel.locator(f'[name={name}]').select_option(value)
        if sky:
            minutes = weather_hours[sky]
            panel.locator('[name=timeRate]').select_option('0')
            panel.locator('[name=minutes]').fill(str(minutes))
            expect(panel.locator('#fs-clock')).to_have_text(f'{minutes//60:02d}:{minutes%60:02d}')
            expect(panel.locator('[name=weather]')).to_have_value(weather)
        panel.locator('[name=windSpeed]').press('Home')
        panel.locator('button[type=submit]').click()
        expect(panel).to_be_hidden()
        if tender:
            tender_run(page, errors)
            return
        choose_sortie(page, 'dogfight' if sky else 'free')
        page.select_option('#pacific-map', region)
        page.select_option('#pacific-plane', plane)
        if sky:
            page.select_option('#fight-rules', 'arena')
            page.select_option('#bot-enemies', '1')
            page.select_option('#enemy-skill', 'cadet')
        else:
            page.select_option('#naval-count', '0')
        page.click('#btn-run')
        camera = page.locator('#btn-hud-cam')
        expect(camera).to_contain_text('CHASE')
        expect(page.locator('#hud-alt')).to_be_visible()
        if sky:
            expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
            page.wait_for_function("Math.abs(parseFloat(document.querySelector('#hud-alt').textContent)-800)<20")
        expect(page.locator('.flight-map-bar span').first).to_have_text('PACIFIC' if region=='lagoon' else region.upper())
        page.mouse.move(640, 360)
        renderer = page.locator('#game-canvas').evaluate("""canvas => {
            const gl = canvas.getContext('webgl2');
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        print(browser.version, renderer, flush=True)
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
        for view in views:
            if view == 'fpv':
                page.keyboard.press('v')
            expect(camera).to_contain_text(view.upper())
            # Let the camera and instruments settle using actual draw frames.
            page.evaluate("""async () => {
                await document.fonts.ready;
                for (let i=0;i<24;i++) await new Promise(requestAnimationFrame);
            }""")
            expect(page.locator('#hud-end-modal')).to_be_hidden()
            canvas = page.locator('#game-canvas')
            buffer = canvas.evaluate('el => [el.width, el.height]')
            path = shots / f'{scene}-{view}.png'
            page.screenshot(path=path)
            assert not errors, errors
            print(path, 'buffer', buffer, 'altitude', page.locator('#hud-alt').text_content(), flush=True)
        # Finish every screenshot first. No draw wrappers or extra sample
        # frames can change the framing of the paired chase and cockpit shots.
        for view in reversed(views):
            if view == 'chase' and len(views) > 1:
                for mode in (['BLISTER', 'WINCH'] if plane == 'catalina' else []) + ['LOCKED', 'CHASE']:
                    page.keyboard.press('v')
                    expect(camera).to_contain_text(mode)
            expect(camera).to_contain_text(view.upper())
            metrics = canvas.evaluate(measure)
            expect(camera).to_contain_text(view.upper())
            assert not errors, errors
            print(f'{scene}-{view}', 'WebGL', json.dumps(metrics), flush=True)
        if sky:
            for view in views:
                brightness(page, shots / f'{scene}-{view}.png')
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
    try:
        if os.getenv('GALLERY_TENDER') == '1':
            capture(browser, 'catalina', 'lagoon', (), tender=True)
        elif os.getenv('GALLERY_WEATHER') == '1':
            for sky in weather_hours:
                capture(browser, 'catalina', 'lagoon', ('chase', 'fpv'), sky)
        else:
            for aircraft in ('catalina', 'corsair'):
                capture(browser, aircraft, 'lagoon', ('chase', 'fpv'))
            capture(browser, 'catalina', 'coral', ('chase',))
            capture(browser, 'corsair', 'reach', ('chase',))
            capture(browser, 'catalina', 'spires', ('chase', 'fpv'))
    finally:
        browser.close()
