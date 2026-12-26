"""Capture solo Queenstown or Wānaka C172 departures on loopback or --live.

Set GAME_URL to a local HTTP listener. Use --only cold to exercise engine
start and brake release. Touch and cockpit default to one representative view.
Use --wanaka --only hawea for the Lake Hāwea departure.
"""
import argparse
from base64 import b64encode
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


starts = ('runway', 'air', 'bay', 'peaks')
shots = Path('screenshots')
graphics_error = re.compile(r'Shader Error|VALIDATE_STATUS.*false|CONTEXT_LOST_WEBGL|'
                            r'INVALID_(?:OPERATION|VALUE|ENUM|FRAMEBUFFER_OPERATION)|'
                            r'WebGL.*context lost|GL_OUT_OF_MEMORY', re.I)


def verify_image(page, frame):
    # Sample the scene away from HUD corners. Percentiles remain stable
    # across sunlit rock, water and GPU-specific differences in shading.
    stats = page.evaluate("""async data=>{
        const image=new Image();
        image.src='data:image/jpeg;base64,'+data;
        await image.decode();
        const canvas=document.createElement('canvas');
        canvas.width=128;
        canvas.height=72;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(image,image.width*.2,image.height*.2,image.width*.6,image.height*.6,
                      0,0,canvas.width,canvas.height);
        const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        const light=[];
        for(let i=0;i<rgba.length;i+=4)light.push((rgba[i]+2*rgba[i+1]+rgba[i+2])/4);
        light.sort((a,b)=>a-b);
        return [image.width,image.height,light[Math.floor(light.length*.1)],light[Math.floor(light.length*.9)]];
    }""", b64encode(frame).decode('ascii'))
    width, height, dark, bright = stats
    assert dict(width=width, height=height) == page.viewport_size, stats
    assert bright > 40 and bright-dark > 12, stats
    return stats


def sample_fps(page):
    # Measure two seconds after scene and shader warm-up. rAF cadence is a
    # diagnostic, not a hardware-independent frame-rate requirement.
    return page.evaluate("""async()=>{
        const next=()=>new Promise(requestAnimationFrame);
        const begin=await next(), intervals=[];
        let last=begin;
        while(last-begin<2000){
            const now=await next();
            intervals.push(now-last);
            last=now;
        }
        intervals.sort((a,b)=>a-b);
        return {frames:intervals.length, fps:+(intervals.length*1000/(last-begin)).toFixed(1),
                p95ms:+intervals[Math.ceil(.95*intervals.length)-1].toFixed(1)};
    }""")


def capture(browser, url, start, args):
    viewport = dict(width=844, height=390) if args.touch else dict(width=1600, height=900)
    page = browser.new_page(viewport=viewport, device_scale_factor=1,
                            is_mobile=args.touch, has_touch=args.touch)
    press = page.tap if args.touch else page.click
    view = 'fpv' if args.cockpit else 'chase'
    region = 'wanaka' if args.wanaka else 'queenstown'
    airport, runway = ('NZWF', 'RWY 11') if args.wanaka else ('NZQN', 'RWY 05')
    label = '-'.join([region, start]+[flag for flag in ('touch', 'cockpit', 'live') if getattr(args, flag)])
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.on('console', lambda msg: errors.append(msg.text[:500]) if graphics_error.search(msg.text) else None)
    try:
        page.goto(url, wait_until='domcontentloaded', timeout=120000)
        press('#flight-settings-open')
        panel = page.locator('#flight-settings')
        for name, value in [('controls', 'touch' if args.touch else 'keyboard'), ('view', view), ('preset', 'high'),
                            ('resolution', 'full'), ('detail', '1'), ('weather', 'golden_clear'),
                            ('timeRate', '0')]:
            panel.locator(f'[name={name}]').select_option(value)
        panel.locator('[name=minutes]').fill('840')
        panel.locator('[name=windSpeed]').press('Home')
        expect(panel.locator('#fs-clock')).to_have_text('14:00')
        press('#flight-settings button[type=submit]')
        expect(panel).to_be_hidden()
        choose_sortie(page, region, touch=args.touch)
        page.select_option('#nz-plane', 'cessna')
        page.select_option('#nz-start', start)
        expect(page.locator('#nz-plane')).to_have_value('cessna')
        expect(page.locator('#nz-start')).to_have_value(start)
        press('#btn-run')
        pill = page.locator('#hud-mission-pill')
        expect(pill).to_contain_text('C172')
        expect(pill).to_contain_text('14:00')
        expect(pill).to_contain_text(airport)
        expect(pill).to_contain_text('ASL')
        expect(page.locator('.flight-map-bar span').first).to_have_text(airport)
        expect(page.locator('#btn-hud-cam')).to_contain_text(view.upper())
        if args.touch:
            expect(page.locator('#touch-stick')).to_be_in_viewport(ratio=.95)
        guide = page.locator('#run-guide')
        if start == 'cold':
            expect(guide).to_contain_text('ENGINE OFF')
            if args.touch:
                expect(page.locator('[data-input=ground]')).to_have_text('Start engine')
            page.keyboard.press('k')
            expect(guide).to_contain_text('PARKING BRAKE')
            if args.touch:
                expect(page.locator('[data-input=ground]')).to_have_text('Release brake')
            page.keyboard.press('p')
        if start in ('runway', 'cold'):
            expect(guide).to_contain_text(runway)
        else:
            expect(guide).to_contain_text(airport)
            expect(guide).to_contain_text('KM /')
            if start == 'air' and args.wanaka:
                expect(guide).to_contain_text(runway)
        if args.touch and start == 'bay':
            nav = page.locator('#touch-destination')
            expect(nav).to_be_in_viewport(ratio=.95)
            nav.tap()
            expect(guide).to_contain_text('Wānaka' if args.wanaka else 'Queenstown Bay')
            nav.tap()
            expect(guide).to_contain_text('Mount Iron' if args.wanaka else 'Ben Lomond')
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
        asl_label = re.search(r'([\d,]+)\s*M?\s*ASL', pill.inner_text(), re.I)
        assert asl_label, pill.inner_text()
        asl = int(asl_label.group(1).replace(',', ''))
        if start in ('runway', 'cold'):
            low, high = (343, 355) if args.wanaka else (345, 370)
            assert low <= asl <= high and agl <= 6, (start, asl, agl)
        else:
            assert asl > 370 and agl > 20, (start, asl, agl)
            if args.wanaka:
                expected = {'air':529, 'bay':777, 'peaks':1967, 'hawea':787}
                assert abs(asl-expected[start]) < 100, (start, asl)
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
        print(region, start, 'errors', errors, flush=True)
        page.screenshot(path=shots/f'{label}-failure.jpg')
        raise
    finally:
        page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--wanaka', action='store_true', help='Use the Wānaka scenery and NZWF runway')
    parser.add_argument('--only', choices=starts+('cold','hawea'))
    parser.add_argument('--fps', action='store_true', help='Sample two seconds of frame cadence after each screenshot')
    parser.add_argument('--touch', action='store_true', help='844×390 touch landscape, bay by default')
    parser.add_argument('--cockpit', action='store_true', help='First-person cockpit, final approach by default')
    parser.add_argument('--live', action='store_true')
    args = parser.parse_args()
    if args.only == 'hawea' and not args.wanaka:
        parser.error('--only hawea requires --wanaka')
    url = 'https://mayday-pacific.fly.dev/' if args.live else os.getenv('GAME_URL', '').rstrip('/')
    if not args.live and not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
        parser.error('Set GAME_URL to a private http://127.0.0.1:PORT listener or specify --live')
    shots.mkdir(exist_ok=True)
    expect.set_options(timeout=60000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
        try:
            selected = args.only or ('air' if args.cockpit else 'bay' if args.touch else None)
            departures = starts+('hawea',) if args.wanaka else starts
            for start in (selected,) if selected else departures:
                capture(browser, url, start, args)
        finally:
            browser.close()
