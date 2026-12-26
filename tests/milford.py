"""Fly all six Milford Sound starts with hosted.py --only milford or directly with --live."""
import argparse
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie
from queenstown import graphics_error, sample_fps, verify_image


starts = ('bay', 'peaks', 'falls', 'air', 'cold', 'runway')
shots = Path('screenshots')


def fly(browser, url, start, args):
    viewport = dict(width=915, height=412) if args.touch else dict(width=1600, height=900)
    page = browser.new_page(viewport=viewport, device_scale_factor=1,
                            is_mobile=args.touch, has_touch=args.touch)
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    press = page.tap if args.touch else page.click
    view = 'fpv' if args.cockpit else 'chase'
    label = '-'.join(['milford', start]+[flag for flag in ('touch','cockpit','dusk','storm','live') if getattr(args, flag)])
    hour = '18:30' if args.dusk else '14:00'
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text[:500]) if graphics_error.search(msg.text) else None)
    try:
        page.goto(url, wait_until='domcontentloaded', timeout=120000)
        press('#flight-settings-open')
        panel = page.locator('#flight-settings')
        for name, value in [('controls', 'touch' if args.touch else 'keyboard'), ('view', view),
                            ('preset', 'high'), ('resolution', 'full'), ('detail', '1'),
                            ('weather','tropical_squall' if args.storm else 'golden_clear'), ('timeRate', '0')]:
            panel.locator(f'[name={name}]').select_option(value)
        panel.locator('[name=minutes]').fill('1110' if args.dusk else '840')
        panel.locator('[name=windSpeed]').press('Home')
        expect(panel.locator('#fs-clock')).to_have_text(hour)
        press('#flight-settings button[type=submit]')
        expect(panel).to_be_hidden()
        choose_sortie(page, 'milford', touch=args.touch)
        plane = page.locator('#nz-plane')
        departure = page.locator('#nz-start')
        expect(departure).to_have_value('bay')
        expect(departure.locator('option')).to_have_count(len(starts))
        plane.select_option('cessna')
        departure.select_option(start)
        expect(departure).to_have_value(start)
        expect(plane).to_have_value('cessna')
        if start in ('bay','falls','peaks'):
            expect(page.locator('#dispatch-scene')).to_have_attribute('data-map', 'milford')
            expect(page.locator('#nz-options a')).to_contain_text('Copernicus')
            page.evaluate('''async()=>{for(let i=0;i<10;i++)await new Promise(requestAnimationFrame)}''')
            page.screenshot(path=shots / f'{label}-setup.jpg', quality=96)
        press('#btn-run')
        pill = page.locator('#hud-mission-pill')
        for value in ('C172', hour, 'NZMF', 'ASL'):
            expect(pill).to_contain_text(value)
        expect(page.locator('.flight-map-bar span').first).to_have_text('NZMF')
        expect(page.locator('#btn-hud-cam')).to_contain_text(view.upper())
        guide = page.locator('#run-guide')
        if args.touch:
            expect(page.locator('#touch-stick')).to_be_in_viewport(ratio=.95)
        if start == 'cold':
            expect(guide).to_contain_text('ENGINE OFF')
            page.screenshot(path=shots / f'{label}-parked.jpg', quality=96)
            for key, action, hint in [('k', 'Start engine', 'PARKING BRAKE'), ('p', 'Release brake', 'RWY 29')]:
                if args.touch:
                    button = page.locator('[data-input=ground]')
                    expect(button).to_have_text(action)
                    button.tap()
                else:
                    page.keyboard.press(key)
                expect(guide).to_contain_text(hint)
        if start in ('runway', 'cold'):
            expect(guide).to_contain_text('RWY 29')
        else:
            expect(guide).to_contain_text('NZMF')
            if start == 'air':
                expect(guide).to_contain_text('RWY 11')
        if args.touch and start == 'bay':
            nav = page.locator('#touch-destination')
            expect(nav).to_be_in_viewport(ratio=.95)
            nav.tap()
            expect(guide).not_to_contain_text('NZMF')
            expect(guide).to_contain_text('KM /')
        if not args.touch:
            page.mouse.move(800, 450)
        page.evaluate("""async()=>{
            await document.fonts.ready;
            for(let i=0;i<24;i++)await new Promise(requestAnimationFrame);
        }""")
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        alt = page.locator('#hud-alt')
        expect(alt).to_have_text(re.compile(r'^\d+m$'))
        agl = int(alt.inner_text().rstrip('m'))
        match = re.search(r'([\d,]+)\s*M?\s*ASL', pill.inner_text(), re.I)
        assert match, pill.inner_text()
        asl = int(match.group(1).replace(',', ''))
        if start in ('runway', 'cold'):
            assert 2 <= asl <= 9 and agl <= 6, (start, asl, agl)
        else:
            expected = {'bay':160, 'peaks':1850, 'falls':320, 'air':184}
            assert abs(asl-expected[start]) < 90 and agl > 20, (start, asl, agl)
        gl = page.locator('#game-canvas').evaluate("""canvas=>{
            const gl=canvas.getContext('webgl2');
            if(!gl || gl.isContextLost())throw Error('Missing flight WebGL context');
            const ext=gl.getExtension('WEBGL_debug_renderer_info');
            return {renderer:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
                    buffer:[canvas.width,canvas.height],error:gl.getError()};
        }""")
        assert gl['error'] == 0, gl
        path = shots / f'{label}.jpg'
        frame = page.screenshot(path=path, quality=96)
        stats = verify_image(page, frame)
        if args.fps:
            print(label, 'rAF', sample_fps(page), flush=True)
            expect(page.locator('#hud-end-modal')).to_be_hidden()
        assert not errors, errors
        print(path, guide.inner_text(), asl, 'm ASL', agl, 'm AGL', gl, 'image', stats, flush=True)
    except Exception:
        print(label, errors, page.locator('#hud-mission-pill,#run-guide,#end-title').all_text_contents(), flush=True)
        page.screenshot(path=shots / f'{label}-failure.jpg')
        raise
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--only', choices=starts)
    parser.add_argument('--fps', action='store_true', help='Measure two seconds of frame cadence after capture')
    parser.add_argument('--touch', action='store_true', help='915×412 phone, Milford Sound by default')
    parser.add_argument('--cockpit', action='store_true', help='First person, final approach by default')
    parser.add_argument('--dusk', action='store_true')
    parser.add_argument('--storm', action='store_true')
    parser.add_argument('--live', action='store_true')
    args = parser.parse_args()
    url = 'https://mayday-pacific.fly.dev/' if args.live else os.getenv('GAME_URL', '').rstrip('/')
    if not args.live and not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
        parser.error('Use the private GAME_URL listener from hosted.py or specify --live')
    shots.mkdir(exist_ok=True)
    expect.set_options(timeout=60000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
        try:
            selected = args.only or ('air' if args.cockpit else 'bay' if args.touch else None)
            for start in (selected,) if selected else starts:
                fly(browser, url, start, args)
        finally:
            browser.close()
