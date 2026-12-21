"""Run python -u tests/combat_frames.py against an existing build or local GAME_URL.

Set COMBAT_MIXED=1 to use a mixed flight over Fjord Run.
GALLERY_LABEL identifies the run. Use the same GPU, viewport and power profile
for comparisons. This measures browser frame delivery and submitted geometry,
including shadow and post-processing passes, not GPU completion time.

COMBAT_COCKPITS=1 runs the short FPV overlay gallery instead. Optionally
limit repeat runs with COMBAT_AIRCRAFT=corsair,catalina.
"""
import json
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted
from flight_menu import choose_sortie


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


def settings(page, view='chase', touch=False):
    page.click('#flight-settings-open')
    panel = page.locator('#flight-settings')
    for name, value in [('controls', 'touch' if touch else 'keyboard'), ('view', view), ('preset', 'high'),
                        ('resolution', 'full'), ('detail', '1'), ('shadows', 'on'),
                        ('effects', 'bloom'), ('weather', 'golden_clear'), ('timeRate', '0')]:
        panel.locator(f'[name={name}]').select_option(value)
    panel.locator('[name=minutes]').fill('1005')
    panel.locator('[name=windSpeed]').press('Home')
    expect(panel.locator('#fs-clock')).to_have_text('16:45')
    panel.locator('button[type=submit]').click()
    expect(panel).to_be_hidden()


# Estimated instrument areas from straight-ahead 1280x720 screenshots. The
# cockpit uses vertical FOV in landscape, so scale both axes by viewport height.
# Keep these as diagnostics: the panel is rendered in 3D and moves with the eye.
overlays = """model => {
    const reference = model==='mitchell' ? [480,462,1050,565] :
                      model==='catalina' ? [420,480,1080,710] : [310,430,970,612];
    const scale=innerHeight/720;
    const [l,t,r,b]=reference.map((n,i)=>Math.round(i%2 ? n*scale : innerWidth/2+(n-640)*scale));
    function bounds(el){
        if(!el?.checkVisibility({visibilityProperty:true,opacityProperty:true}))return null;
        const box=el.getBoundingClientRect();
        if(!box.width || !box.height)return null;
        const {left,top,right,bottom}=box;
        return {rect:[left,top,right,bottom].map(Math.round),overlap:left<r&&right>l&&top<b&&bottom>t};
    }
    const ranges=[];
    for(const label of document.querySelectorAll('#hud-markers .enemy-marker .em-dist')){
        const box=bounds(label);
        if(box) ranges.push({...box,text:label.textContent,tracked:label.parentElement.classList.contains('lead-target')});
    }
    const pip=bounds(document.querySelector('#hud-lead-pip:not([hidden])'));
    const line=document.querySelector('#hud-lead-svg.show-lead line');
    let guide=null;
    if(line?.checkVisibility({visibilityProperty:true,opacityProperty:true})){
        const matrix=line.getScreenCTM();
        const point=(x,y)=>new DOMPoint(x.baseVal.value,y.baseVal.value).matrixTransform(matrix);
        const a=point(line.x1,line.y1),z=point(line.x2,line.y2);
        // Clip the actual segment against the instrument area. Testing its
        // bounding rectangle would flag diagonals passing outside a corner.
        let start=0,end=1;
        for(const [origin,delta,low,high] of [[a.x,z.x-a.x,l,r],[a.y,z.y-a.y,t,b]]){
            if(!delta){
                if(origin<low || origin>high)end=-1;
                continue;
            }
            const u=(low-origin)/delta,v=(high-origin)/delta;
            start=Math.max(start,Math.min(u,v));
            end=Math.min(end,Math.max(u,v));
        }
        guide={segment:[a.x,a.y,z.x,z.y].map(Math.round),overlap:start<=end};
    }
    const overlaps=[...ranges,pip,guide].filter(item=>item?.overlap).length;
    return {viewport:[innerWidth,innerHeight],estimatedDials:[l,t,r,b],ranges,pip,guide,overlaps};
}"""


def cockpit_gallery(browser, url, prefix):
    models = ['corsair', 'catalina', 'spitfire', 'mitchell', 'zero', 'mustang']
    requested = os.getenv('COMBAT_AIRCRAFT', ','.join(models)).split(',')
    if not set(requested).issubset(models):
        raise ValueError('Choose COMBAT_AIRCRAFT from ' + ','.join(models))
    for touch in (False, True):
        profile = 's24-landscape' if touch else 'desktop'
        viewport = dict(width=915, height=360) if touch else dict(width=1280, height=720)
        page = browser.new_page(viewport=viewport, is_mobile=touch, has_touch=touch,
                                device_scale_factor=3.5 if touch else 1)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda msg: errors.append(msg.text[:500])
                if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
        try:
            page.goto(url)
            settings(page, 'fpv', touch)
            press = page.tap if touch else page.click
            for index, model in enumerate(requested):
                if index:
                    page.reload()
                choose_sortie(page, 'dogfight', touch=touch)
                # The Mitchell is disabled in the competitive arena. Use the
                # maximum solo fighter count and label this different scenario.
                arena = model != 'mitchell'
                rules = 'arena' if arena else 'coop'
                page.select_option('#fight-rules', rules)
                page.select_option('#pacific-map', 'lagoon')
                page.select_option('#pacific-plane', model)
                expect(page.locator('#pacific-plane')).to_have_value(model)
                if arena:
                    page.select_option('#bot-enemies', '15')
                    page.select_option('#arena-collisions', 'off')
                else:
                    page.select_option('#fighter-count', '6')
                    page.select_option('#escort-count', '0')
                page.select_option('#enemy-skill', 'cadet')
                press('#btn-run')
                expect(page.locator('#btn-hud-cam')).to_contain_text('FPV')
                expect(page.locator('#hud-root')).to_have_class(re.compile(r'\bfpv-mode\b'))
                if arena:
                    expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(15)
                if touch:
                    expect(page.locator('#touch-stick')).to_be_visible()
                else:
                    page.mouse.move(640, 360)
                page.evaluate("""async () => {
                    await document.fonts.ready;
                    for(let i=0;i<20;i++) await new Promise(requestAnimationFrame);
                }""")
                expect(page.locator('#hud-end-modal')).to_be_hidden()
                output = f'{prefix}-{profile}-{model}'
                report = page.evaluate(overlays, model)
                page.screenshot(path=output+'.png', scale='css')
                report.update(aircraft=model, profile=profile, mode=rules, enemies=15 if arena else 6,
                              afterCapture=page.evaluate(overlays, model))
                Path(output+'.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
                assert not errors, errors
                print(output, 'visible ranges', len(report['ranges']), 'estimated overlaps before/after',
                      report['overlaps'], report['afterCapture']['overlaps'], flush=True)
        finally:
            page.close()


mixed = os.getenv('COMBAT_MIXED') == '1'
region = 'fjord' if mixed else 'lagoon'


def launch(page):
    choose_sortie(page, 'dogfight')
    for name, value in [('fight-rules', 'arena'), ('pacific-map', region),
                        ('pacific-plane', 'corsair'), ('arena-weapon', 'fifty_cal'),
                        ('arena-collisions', 'off'), ('bot-enemies', '15'), ('enemy-skill', 'cadet')]:
        page.select_option('#'+name, value)
    if mixed:
        page.click('#bot-roster-toggle')
        page.click('#bot-enemy-mix')
        page.click('#bot-roster-toggle')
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
                      skill='cadet', view='chase', map=region, mixed=mixed, clock='16:45')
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
            if os.getenv('COMBAT_COCKPITS') == '1':
                cockpit_gallery(browser, url, shots / f'{label}-combat-fpv')
            else:
                combat(browser, url, shots / f'{label}-combat')
        finally:
            browser.close()
