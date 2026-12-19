"""Run python -u tests/combat_frames.py against an existing build or local GAME_URL.

GALLERY_LABEL identifies the run. Use the same GPU, viewport and power profile
for comparisons. This measures browser frame delivery and submitted geometry,
including shadow and post-processing passes, not GPU completion time.
"""
import json
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted


# Sample only the game canvas. No screenshots, pixel readback or view changes
# during measurement. Include skipped browser callbacks in the elapsed time.
measure = """async () => {
    const canvas = document.querySelector('#game-canvas');
    const gl = canvas.getContext('webgl2');
    const reticle = document.querySelector('#hud-reticle');
    const hud = document.querySelector('#hud-root');
    const markers = document.querySelector('#hud-markers');
    const methods = ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'];
    const saved = new Map(), samples = [];
    let calls, triangles, instanced, start, last, skipped = 0;
    const width = canvas.width, height = canvas.height;
    try {
        for (const name of methods) {
            const draw = gl[name];
            saved.set(name, Object.getOwnPropertyDescriptor(gl,name));
            const countIndex = name.startsWith('drawArrays') ? 2 : 1;
            const instanceIndex = name.endsWith('Instanced') ? countIndex === 2 ? 3 : 4 : 0;
            gl[name] = function(mode) {
                const count = arguments[countIndex];
                const copies = instanceIndex ? arguments[instanceIndex] : 1;
                calls++;
                if (instanceIndex) instanced++;
                if (mode === gl.TRIANGLES) triangles += Math.floor(count/3)*copies;
                else if (mode === gl.TRIANGLE_STRIP || mode === gl.TRIANGLE_FAN)
                    triangles += Math.max(0,count-2)*copies;
                return draw.apply(this,arguments);
            };
        }
        // Keep the opening pass in the sample after a short shader warmup.
        for (let i=0;i<8;i++) start=last=await new Promise(requestAnimationFrame);
        do {
            calls = triangles = instanced = 0;
            const now = await new Promise(requestAnimationFrame);
            if (document.hidden || hud.classList.contains('fpv-mode') ||
                width!==canvas.width || height!==canvas.height || gl.isContextLost())
                throw Error('Lost foreground chase view, fixed buffer or WebGL context');
            if (!calls) {
                if (now-start>12000) throw Error('No WebGL submissions');
                skipped++;
                continue;
            }
            samples.push({ms:now-last,calls,triangles,instanced,markers:markers.childElementCount,
                firing:reticle.classList.contains('is-firing'),
                down:hud.classList.contains('arena-respawning')});
            last=now;
        } while (last-start<6000);
    } finally {
        for (const [name,descriptor] of saved) {
            if (descriptor) Object.defineProperty(gl,name,descriptor);
            else delete gl[name];
        }
    }
    const round = v => Math.round(v*100)/100;
    const report = {buffer:[width,height], frames:samples.length, skipped,
        seconds:round((last-start)/1000), averageFps:round(1000*samples.length/(last-start)),
        firingFrames:samples.filter(s=>s.firing).length,
        respawnFrames:samples.filter(s=>s.down).length};
    for(const key of ['ms','calls','triangles','instanced','markers']){
        const values=samples.map(s=>s[key]).sort((a,b)=>a-b);
        const p=q=>round(values[Math.ceil(values.length*q)-1]);
        report[key]={mean:round(values.reduce((a,b)=>a+b,0)/values.length),
                     median:p(.5),p95:p(.95),p99:p(.99),max:p(1)};
    }
    return report;
}"""


def settings(page):
    page.click('#flight-settings-open')
    panel = page.locator('#flight-settings')
    for name, value in [('controls', 'keyboard'), ('view', 'chase'), ('preset', 'high'),
                        ('resolution', 'full'), ('detail', '1'), ('shadows', 'on'),
                        ('effects', 'bloom'), ('weather', 'golden_clear'), ('timeRate', '0')]:
        panel.locator(f'[name={name}]').select_option(value)
    panel.locator('[name=minutes]').fill('1005')
    panel.locator('[name=windSpeed]').press('Home')
    expect(panel.locator('#fs-clock')).to_have_text('16:45')
    panel.locator('button[type=submit]').click()
    expect(panel).to_be_hidden()


def launch(page):
    page.click('[data-sortie=dogfight]')
    for name, value in [('fight-rules', 'arena'), ('pacific-map', 'lagoon'),
                        ('pacific-plane', 'corsair'), ('arena-weapon', 'fifty_cal'),
                        ('arena-collisions', 'off'), ('bot-enemies', '15'), ('enemy-skill', 'cadet')]:
        page.select_option('#'+name, value)
    expect(page.locator('#dispatch-ready')).to_contain_text('16/16')
    page.click('#btn-run')
    expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(15)
    expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
    expect(page.locator('#arena-kit-current')).to_have_text('Corsair · Twin .50')
    page.mouse.move(640, 360)
    page.keyboard.down('Space')
    expect(page.locator('#hud-reticle.combat-sight.is-firing')).to_be_visible()


def combat(browser, url, prefix):
    errors, sockets = [], []
    page = browser.new_page(viewport=dict(width=1280, height=720), device_scale_factor=1)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda ws: sockets.append(ws.url))
    page.on('console', lambda msg: errors.append(msg.text[:500])
            if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
    try:
        page.goto(url)
        settings(page)
        launch(page)
        renderer = page.locator('#game-canvas').evaluate("""canvas => {
            const gl=canvas.getContext('webgl2'), ext=gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
        report = page.evaluate(measure)
        page.keyboard.up('Space')
        report.update(renderer=renderer, edge=browser.version, aircraft='corsair', bots=15,
                      skill='cadet', view='chase', map='lagoon', clock='16:45')
        Path(f'{prefix}.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
        print(json.dumps(report, indent=2), flush=True)
        assert report['buffer'] == [1280, 720], report
        assert report['triangles']['median'] > 0 and report['markers']['max'] > 0, report
        assert not report['respawnFrames'] and report['firingFrames'] >= report['frames']*.9, report
        expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(15)

        # Restart from a clean page so captures show the populated opening
        # even when the timed pass has already carried us beyond the merge.
        page.reload()
        launch(page)
        for view in ('chase', 'fpv'):
            if view == 'fpv':
                page.keyboard.press('v')
            expect(page.locator('#btn-hud-cam')).to_contain_text(view.upper())
            page.evaluate("""async () => {
                for(let i=0;i<24;i++) await new Promise(requestAnimationFrame);
            }""")
            expect(page.locator('#hud-reticle.combat-sight.is-firing')).to_be_visible()
            path = f'{prefix}-{view}.png'
            page.screenshot(path=path)
            print(path, flush=True)
        page.keyboard.up('Space')
        assert not errors and not sockets, (errors, sockets)
    finally:
        page.close()


if __name__ == '__main__':
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid gallery label')
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    expect.set_options(timeout=15000)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            combat(browser, url, shots / f'{label}-combat')
        finally:
            browser.close()
