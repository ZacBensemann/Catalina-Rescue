"""Run python -u tests/photo_mode.py on local GAME_URL or dist. GALLERY_LABEL tags images."""
from base64 import b64encode
from math import sqrt
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted
from hangar import drag


def sample(page, png):
    # Use browser PNG decoding for both screenshots and the exported file.
    # Only the middle band is unobstructed on both displays.
    assert png.startswith(b'\x89PNG\r\n\x1a\n')
    return page.evaluate("""async data=>{
        const img=new Image();
        img.src='data:image/png;base64,'+data;
        await img.decode();
        const c=document.createElement('canvas');
        c.width=128; c.height=72;
        const ctx=c.getContext('2d');
        ctx.drawImage(img,0,0,c.width,c.height);
        const scene=[], bars=[];
        const px=ctx.getImageData(0,0,c.width,c.height).data;
        for(let i=0;i<px.length;i+=4){
            const y=Math.floor(i/(4*c.width));
            const value=(px[i]+2*px[i+1]+px[i+2])/4;
            if(y>=24 && y<48)scene.push(value);
            if(y<10 || y>=62)bars.push(value);
        }
        return {size:[img.width,img.height],scene,bars};
    }""", b64encode(png).decode('ascii'))


def difference(a, b, area='scene'):
    return sum(abs(x-y) for x,y in zip(a[area],b[area])) / len(a[area])


def check_size(size, original, viewport):
    budget = 2_073_600
    if original[0] * original[1] >= budget:
        assert size == original, ('Photo shrank the original buffer', size, original)
        return
    width, height = viewport
    scale = sqrt(budget / (width * height))
    assert size[0] * size[1] <= budget, ('Photo exceeds pixel budget', size)
    for pixels, css in zip(size, viewport):
        assert abs(pixels - css * scale) <= 1, ('Wrong photo resolution or aspect', size, viewport, scale)


def flight(page):
    return page.evaluate("""() => {
        const read=id=>document.getElementById(id).textContent;
        return {camera:read('btn-hud-cam'),alt:parseFloat(read('hud-alt')),
                speed:parseFloat(read('hud-speed')),power:read('hud-thr')};
    }""")


def check(browser, url, prefix, phone):
    page = browser.new_page(viewport=dict(width=915, height=360) if phone else dict(width=1280, height=720),
                            is_mobile=phone, has_touch=phone, device_scale_factor=3.5 if phone else 1,
                            accept_downloads=True)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('console', lambda msg: errors.append(msg.text[:400])
            if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
    hud, camera = page.locator('#hud-root'), page.locator('#btn-hud-cam')
    dialog = page.locator('dialog#photo-mode')
    canvas = page.locator('#game-canvas')

    def buffer_size():
        return canvas.evaluate("""c=>{
            const gl=c.getContext('webgl2');
            if(c.width!==gl.drawingBufferWidth || c.height!==gl.drawingBufferHeight)
                throw Error('Canvas size and WebGL buffer disagree');
            return [gl.drawingBufferWidth,gl.drawingBufferHeight];
        }""")

    def press(selector):
        if phone:
            page.tap(selector)
        else:
            page.click(selector)

    def photo(name=None):
        page.evaluate('async () => {for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)}')
        expect(dialog).to_be_visible()
        expect(hud).to_be_hidden()
        assert flight(page) == paused, (paused, flight(page))
        frame = page.screenshot(scale='css')
        if name:
            Path(f'{prefix}-{name}.png').write_bytes(frame)
        return sample(page, frame)

    try:
        page.goto(url)
        choose_sortie(page, 'free', touch=phone)
        page.select_option('#pacific-plane', 'catalina' if phone else 'corsair')
        press('#btn-run')
        expect(camera).to_contain_text('CHASE')
        if not phone:
            page.keyboard.press('v')
            expect(camera).to_contain_text('FPV')
        renderer = canvas.evaluate("""c=>{
            const gl=c.getContext('webgl2'), ext=gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
        assert not any(s in renderer.lower() for s in ('swiftshader','warp','basic render')), renderer
        print(prefix, renderer, flush=True)
        page.screenshot(path=f'{prefix}-flight.png', scale='css')
        press('#btn-hud-lobby')
        expect(page.locator('.resume-note')).to_be_visible()
        paused = flight(page)
        assert paused['alt'] > 50 and paused['speed'] > 30, paused
        dimensions = buffer_size()
        viewport = page.locator('#flight-screen').evaluate('el=>[el.clientWidth,el.clientHeight]')
        press('#btn-photo')
        stage = dialog.locator('#photo-stage')
        expect(stage).to_be_visible()
        original = photo('open')
        drag(page, stage, phone)
        rotated = photo()
        press('#photo-zoom-in')
        zoomed = photo()
        press('#photo-roll-right')
        rolled = photo('composed')
        for action, before, after in [('drag',original,rotated), ('zoom',rotated,zoomed), ('roll',zoomed,rolled)]:
            delta = difference(before, after)
            assert delta > 1, (action, 'no visible change', delta)

        # Force a single failed encode on the actual flight canvas. Its
        # backing store must be restored before the pilot retries the save.
        assert buffer_size() == dimensions
        canvas.evaluate("""c=>{
            c.toBlob=callback=>{
                delete c.toBlob;
                window.failedPhotoSize=[c.width,c.height];
                setTimeout(()=>{
                    window.beforeEncodeDone=[c.width,c.height];
                    callback(null);
                },0);
            };
        }""")
        press('#photo-save')
        expect(dialog.locator('#photo-status')).to_contain_text('Could not save')
        check_size(page.evaluate('window.failedPhotoSize'), dimensions, viewport)
        assert page.evaluate('window.beforeEncodeDone') == dimensions, 'Resize persisted during encoding'
        assert buffer_size() == dimensions, 'Failed export left flight buffer resized'
        assert difference(rolled, photo()) < 2, 'Failed export lost composition'
        with page.expect_download() as saving:
            press('#photo-save')
        download = saving.value
        assert download.suggested_filename.lower().endswith('.png')
        path = Path(f'{prefix}-export.png')
        download.save_as(path)
        assert buffer_size() == dimensions, 'Successful export left flight buffer resized'
        exported = sample(page, path.read_bytes())
        check_size(exported['size'], dimensions, viewport)
        assert max(exported['scene'])-min(exported['scene']) > 25, 'Blank photo'
        error = difference(exported, rolled)
        assert error < 9 and error < difference(exported, original), ('wrong composition', error)
        assert difference(exported, rolled, 'bars') > 2, 'Photo appears to include the controls'
        press('#photo-reset')
        reset = photo('reset')
        assert difference(original, reset) < 2, 'Reset failed to restore the frozen scene'

        press('#photo-close')
        expect(dialog).to_be_hidden()
        assert buffer_size() == dimensions, 'Photo mode changed flight resolution'
        expect(page.locator('.resume-note')).to_be_visible()
        expect(hud).to_be_hidden()
        assert flight(page) == paused, (paused, flight(page))
        press('.resume-note')
        expect(camera).to_be_visible()
        page.evaluate('async () => {for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)}')
        resumed = flight(page)
        assert resumed['camera'] == paused['camera'], (paused, resumed)
        assert abs(resumed['alt']-paused['alt']) <= 4, (paused, resumed)
        assert abs(resumed['speed']-paused['speed']) <= 5, (paused, resumed)
        assert resumed['power'] == paused['power'], (paused, resumed)
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        expect(page.locator('#duel-fate')).to_have_text('')
        page.screenshot(path=f'{prefix}-resumed.png', scale='css')
        assert not errors, errors
        print(prefix, dimensions, 'PNG', exported['size'], 'export difference', round(error,2),
              'pause/resume', paused, resumed, flush=True)
    except Exception:
        print(prefix, errors, flush=True)
        page.screenshot(path=f'{prefix}-failure.png', scale='css', timeout=5000)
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
                check(browser, url, shots / f'{label}-photo-{device}', phone)
        finally:
            browser.close()
