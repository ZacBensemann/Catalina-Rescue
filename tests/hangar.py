"""Run python tests/hangar.py against the current build. GALLERY_LABEL tags captures."""
from base64 import b64encode
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted, pilot
from flight_menu import choose_sortie


def drag(page, canvas, phone):
    box = canvas.bounding_box()
    start = (box['x'] + box['width'] * .4, box['y'] + box['height'] * .5)
    end = (start[0] + box['width'] * .22, start[1] - box['height'] * .14)
    if phone:
        session = page.context.new_cdp_session(page)
        try:
            for event, points in [('touchStart', [dict(id=1, x=start[0], y=start[1])]),
                                  ('touchMove', [dict(id=1, x=end[0], y=end[1])]),
                                  ('touchEnd', [])]:
                session.send('Input.dispatchTouchEvent', dict(type=event, touchPoints=points))
        finally:
            session.detach()
    else:
        page.mouse.move(*start)
        page.mouse.down()
        page.mouse.move(*end, steps=5)
        page.mouse.up()


def sample(page, canvas):
    # Read the composited image even if WebGL discards its buffers after presentation.
    # Input invalidates the view once. Let that RAF present before reading the compositor.
    page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))')
    data = canvas.screenshot(type='jpeg', quality=90, scale='css')
    values = page.evaluate("""async data => {
        const img = new Image();
        img.src = 'data:image/jpeg;base64,' + data;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = 96; c.height = 54;
        const ctx = c.getContext('2d');
        ctx.drawImage(img,0,0,96,54);
        return Array.from(ctx.getImageData(0,0,96,54).data.filter((_,i)=>i%4===1));
    }""", b64encode(data).decode('ascii'))
    assert max(values) - min(values) > 15, 'Blank hangar canvas'
    return values


def changed(before, after, action):
    count = sum(abs(a - b) > 12 for a, b in zip(before, after))
    assert count > 25, (action, 'hangar image appears unchanged', count)


def check(browser, url, prefix, phone):
    page = browser.new_page(viewport=dict(width=915, height=360) if phone else dict(width=1280, height=720),
                            is_mobile=phone, has_touch=phone, device_scale_factor=3.5 if phone else 1)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    # The viewer releases its WebGL context deliberately when closed.
    page.on('console', lambda msg: errors.append(msg.text[:400]) if 'Shader Error' in msg.text else None)
    dialog = page.locator('dialog#hangar')
    canvas = dialog.locator('#hangar-stage canvas')
    name = dialog.locator('#hangar-name')

    def press(selector):
        button = page.locator(selector)
        if phone:
            button.tap()
        else:
            button.click()

    def view(mode):
        selector = f'#hangar [data-view={mode}]'
        press(selector)
        expect(page.locator(selector)).to_have_attribute('aria-pressed', 'true')

    def selections():
        return page.locator('.dispatch select').evaluate_all('els=>els.map(el=>[el.id,el.value])')

    def controller(button, pressed):
        page.evaluate("""([index,pressed]) => new Promise(resolve => {
            const btn = navigator.getGamepads()[0].buttons[index];
            Object.assign(btn,{pressed, value:Number(pressed)});
            requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()));
        })""", [button, pressed])

    def open_hangar(pad=False):
        if pad:
            # While Solo is expanded, the pad is scoped to the mode list and
            # setup. Back returns input to the lobby tools above that list.
            controller(1, False)
            controller(1, True)
            controller(1, False)
            expect(page.locator('#group-solo')).to_have_attribute('aria-expanded', 'false')
            page.focus('#btn-hangar')
            controller(0, False)
            # Hold the lazy import while pressing Start, including on fast loopback.
            deferred = []
            def delay(route):
                deferred.append(route)
            page.route('**/*.js', delay)
            try:
                controller(0, True)
                controller(9, True)
            finally:
                for route in deferred:
                    route.continue_()
                page.unroute('**/*.js', delay)
        else:
            press('#btn-hangar')
        expect(dialog).to_be_visible()
        if pad:
            # A held across entry must not trigger Next. Start belongs to dispatch only.
            expect(dialog.locator('#hangar-next')).to_be_focused()
            controller(0, False)
            controller(9, False)
            expect(page.locator('#btn-hud-cam')).to_be_hidden()
        expect(name).to_contain_text(re.compile('Corsair', re.I))
        expect(canvas).to_be_visible()
        expect(dialog.locator('[data-view=exterior]')).to_have_attribute('aria-pressed', 'true')
        renderer = canvas.evaluate("""el => {
            const gl = el.getContext('webgl2'), ext = gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer

    def close_hangar():
        press('#hangar-close')
        expect(dialog).to_be_hidden()
        expect(page.locator('[data-mode-choice=free]')).to_have_attribute('aria-pressed', 'true')
        assert selections() == original, (original, selections())

    try:
        if not phone:
            page.add_init_script(pilot)
        page.goto(url)
        choose_sortie(page, 'free', touch=phone)
        page.select_option('#pacific-plane', 'corsair')
        original = selections()
        open_hangar(pad=not phone)
        models = ['corsair', 'catalina', 'cessna', 'spitfire', 'zero', 'mustang', 'mitchell']
        seen = []
        previous = None
        for index in range(len(models)):
            if index:
                press('#hangar-next')
                expect(name).not_to_have_text(last)
            last = name.text_content().strip()
            model = last.lower()
            assert model in models and model not in seen, (model, seen)
            seen.append(model)
            view('exterior')
            exterior = sample(page, canvas)
            if previous:
                changed(previous, exterior, model)
            previous = exterior
            page.screenshot(path=f'{prefix}-{model}.png', scale='css')
            if index == 0:
                drag(page, canvas, phone)
                rotated = sample(page, canvas)
                changed(exterior, rotated, 'rotate')
                press('#hangar-zoom-in')
                zoomed = sample(page, canvas)
                changed(rotated, zoomed, 'zoom in')
                press('#hangar-zoom-out')
                changed(zoomed, sample(page, canvas), 'zoom out')
                press('#hangar-reset')
                changed(rotated, sample(page, canvas), 'reset exterior')
            view('cockpit')
            cockpit = sample(page, canvas)
            changed(exterior, cockpit, model + ' cockpit')
            page.screenshot(path=f'{prefix}-{model}-cockpit.png', scale='css')
            if index == 0:
                drag(page, canvas, phone)
                looked = sample(page, canvas)
                changed(cockpit, looked, 'look around')
                press('#hangar-reset')
                changed(looked, sample(page, canvas), 'reset cockpit')
            assert not errors, (model, errors)
        press('#hangar-next')
        expect(name).to_contain_text(re.compile('Corsair', re.I))
        press('#hangar-prev')
        expect(name).to_have_text(last)
        close_hangar()
        open_hangar()
        sample(page, canvas)
        close_hangar()
        press('#btn-run')
        expect(page.locator('#btn-hud-cam')).to_be_visible(timeout=30000)
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        assert not errors, errors
        print(prefix, seen, 'returned to Corsair free flight', flush=True)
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
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            for phone in [False, True]:
                device = 'phone' if phone else 'desktop'
                check(browser, url, shots / f'{label}-hangar-{device}', phone)
        finally:
            browser.close()
