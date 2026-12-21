"""python -u tests/blister_views.py on Edge D3D11, using local GAME_URL or dist.

GALLERY_LABEL tags the idle, first firing and released WebGL frames. Separate
HUD captures include the sight and controls while the trigger is held.
"""
from base64 import b64decode
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from combat_frames import settings
from crash_gallery import hosted
from flight_menu import choose_sortie


# Copy the game canvas in the render callback before presentation discards it.
# Encode after release to avoid delaying the first firing frame with a PNG save.
arm = """() => {
    const canvas=document.querySelector('#game-canvas'), gl=canvas.getContext('webgl2');
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const sight=document.querySelector('#hud-reticle');
    const capture=window.blisterCapture={frames:{}, held:0, quiet:0};
    function save(name) {
        const c=document.createElement('canvas');
        c.width=innerWidth; c.height=innerHeight;
        c.getContext('2d',{willReadFrequently:true}).drawImage(canvas,0,0,c.width,c.height);
        capture.frames[name]=c;
    }
    function frame(){
        if(document.hidden || gl.isContextLost())throw Error('Blister view lost foreground or GPU');
        const firing=sight.classList.contains('is-firing');
        if(!capture.frames.idle){
            if(firing)throw Error('Unexpected idle fire');
            save('idle');
        }else if(!capture.released && firing){
            if(!capture.held)save('first');
            capture.held++;
        }else if(capture.released){
            if(firing && capture.quiet)throw Error('Fire resumed after release');
            if(!firing && ++capture.quiet===12){
                save('released');
                return;
            }
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
}"""


compare = """() => {
    const {frames,held,quiet}=blisterCapture;
    const [idle,burst,released]=['idle','first','released'].map(key=>{
        const c=frames[key];
        return c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    });
    let changed=0, bright=0, warm=0, muzzle=0;
    for(let i=0;i<burst.length;i+=4){
        // Look for transient light compared with BOTH idle states. Scenery
        // motion alone changes many pixels, so retain warm gains separately.
        const red=burst[i]-Math.max(idle[i],released[i]);
        if(Math.abs(burst[i]-idle[i])>32)changed++;
        if(red>45 && burst[i]>165){
            bright++;
            if(burst[i]>burst[i+2]+25)warm++;
        }
        const x=(i/4%innerWidth)/innerWidth, y=Math.floor(i/4/innerWidth)/innerHeight;
        if(x>.32 && x<.79 && y>.45 && y<.94 && red>28 &&
           burst[i+1]>Math.max(idle[i+1],released[i+1])+18) muzzle++;
    }
    return {changed,bright,warm,muzzle,held,quiet};
}"""


def expect_aim(page, x, y):
    page.wait_for_function("""([x,y]) => {
        const box=document.querySelector('#hud-reticle').getBoundingClientRect();
        return Math.abs(box.x+box.width/2-x*innerWidth)<2 &&
               Math.abs(box.y+box.height/2-y*innerHeight)<2;
    }""", arg=[x, y], timeout=4000)


def touch_aim(page, prefix, fire, arcs):
    # Move 54 px right and 27 px up on the 915 × 360 canvas. Movement is
    # relative to half the short edge, independent of device pixel ratio.
    start = dict(id=2, x=390, y=200)
    end = dict(id=2, x=444, y=173)
    expect_aim(page, .5, .5)
    session = page.context.new_cdp_session(page)
    try:
        session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[start]))
        session.send('Input.dispatchTouchEvent', dict(type='touchMove', touchPoints=[end]))
        expect_aim(page, .65, .425)
        expect(arcs).to_be_hidden()
        session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[end, fire]))
        expect(arcs).to_be_visible()
        expect_aim(page, .65, .425)
        page.screenshot(path=f'{prefix}-drag-fire.png', scale='css')
    finally:
        session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
        session.detach()
    expect(arcs).to_be_hidden()
    expect_aim(page, .65, .425)
    page.touchscreen.tap(390, 200)
    page.touchscreen.tap(390, 200)
    expect_aim(page, .5, .5)
    expect(arcs).to_be_hidden()
    print(prefix, 'touch drag, simultaneous fire, retained aim and double-tap reset passed', flush=True)


def desktop_arc(page, prefix, arcs):
    limit = page.locator('#hud-arc-limit')
    expect(limit).to_be_hidden()
    page.mouse.move(32, 100)
    expect(limit).to_be_visible()
    expect(limit).to_be_in_viewport(ratio=.99)
    page.mouse.down()
    try:
        page.evaluate('async () => {for(let i=0;i<12;i++)await new Promise(requestAnimationFrame)}')
        expect(arcs).to_be_hidden()
        expect(limit).to_be_visible()
        page.screenshot(path=f'{prefix}-arc-limit.png', scale='css')
        page.mouse.move(640, 360)
        expect_aim(page, .5, .5)
        expect(limit).to_be_hidden()
        expect(arcs).to_be_visible()
    finally:
        page.mouse.up()
    expect(arcs).to_be_hidden()
    print(prefix, 'arc warning blocked the firing cue until aim returned to centre', flush=True)


def check(browser, url, prefix, phone):
    page = browser.new_page(viewport=dict(width=915, height=360) if phone else dict(width=1280, height=720),
                            is_mobile=phone, has_touch=phone, device_scale_factor=3.5 if phone else 1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda msg: errors.append(msg.text[:400]) if 'Shader Error' in msg.text else None)
    page.on('websocket', lambda socket: errors.append(socket.url))
    try:
        page.goto(url)
        settings(page, touch=phone)
        choose_sortie(page, 'free')
        page.select_option('#pacific-plane', 'catalina')
        page.click('#btn-run')
        camera = page.locator('#btn-hud-cam')
        expect(camera).to_contain_text('CHASE')
        if not phone:
            page.mouse.move(640, 360)
        for mode in ['FPV', 'BLISTER']:
            if phone:
                camera.tap()
            else:
                page.keyboard.press('v')
            expect(camera).to_contain_text(mode)
        sight = page.locator('#hud-reticle.combat-sight')
        arcs = sight.locator('.burst-wings')
        expect(sight).to_be_in_viewport()
        expect(arcs).to_be_hidden()
        page.screenshot(path=f'{prefix}-idle-hud.png', scale='css')
        session = None
        if phone:
            fire = page.locator('#touch-fire')
            expect(fire).to_be_in_viewport(ratio=.99)
            box = fire.bounding_box()
            point = dict(id=1, x=box['x']+box['width']/2, y=box['y']+box['height']/2)
            session = page.context.new_cdp_session(page)
        renderer = page.evaluate(arm)
        print(prefix, renderer, flush=True)
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
        assert not any(s in renderer.lower() for s in ('swiftshader','warp','basic render')), renderer
        page.wait_for_function('!!blisterCapture.frames.idle')
        if session:
            session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[point]))
        else:
            page.mouse.down()
        try:
            expect(arcs).to_be_visible()
            page.wait_for_function('blisterCapture.held>=12', timeout=5000)
            page.screenshot(path=f'{prefix}-held-hud.png', scale='css')
        finally:
            if session:
                session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
                session.detach()
            else:
                page.mouse.up()
            page.evaluate('blisterCapture.released=true')
        page.wait_for_function('!!blisterCapture.frames.released', timeout=5000)
        expect(arcs).to_be_hidden()
        expect(sight).to_be_in_viewport()
        expect(camera).to_contain_text('BLISTER')
        page.screenshot(path=f'{prefix}-released-hud.png', scale='css')
        for name in ['idle','first','released']:
            data = page.evaluate("key=>blisterCapture.frames[key].toDataURL().split(',')[1]", name)
            Path(f'{prefix}-{name}.png').write_bytes(b64decode(data))
        report = page.evaluate(compare)
        print(prefix, report, flush=True)
        assert report['changed'] > 25 and report['muzzle'] > 10, report
        if phone:
            touch_aim(page, prefix, point, arcs)
        else:
            desktop_arc(page, prefix, arcs)
        expect(camera).to_contain_text('BLISTER')
        assert not errors, errors
    except Exception:
        page.screenshot(path=f'{prefix}-failure.png', scale='css', timeout=5000)
        print(prefix, errors, flush=True)
        raise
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
            for phone in [False, True]:
                device = 'phone' if phone else 'desktop'
                check(browser, url, shots / f'{label}-blister-{device}', phone)
        finally:
            browser.close()
