"""Capture a Catalina touch-and-go via tests/hosted.py --only water_gallery."""
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local listener from tests/hosted.py')
label = os.getenv('GALLERY_LABEL', 'gallery')
if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
    raise ValueError('Invalid gallery label')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=15000)


# Fly through the regular gamepad driver. The visible altimeter governs the
# flare, then water contact starts the takeoff roll. No fixed timestep needed.
pilot = """
    const pad={id:'Xbox Wireless Controller',index:0,connected:true,
        mapping:'standard',axes:[0,-.20,0,0],
        buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
    window.phase='approach';
    window.planingMs=0;
    let elapsed=0, last=0;
    function fly(now){
        // Match the flight loop's 50 ms cap. A slow screenshot cannot count
        // as a long water run while only a single frame has been simulated.
        const dt=Math.min(50,now-last);
        last=now;
        const altitude=document.querySelector('#hud-alt');
        const water=document.querySelector('#hud-water-badge');
        if(altitude && water && !document.querySelector('#hud-root').classList.contains('hidden')){
            const height=parseFloat(altitude.textContent);
            if(window.phase==='approach' && height<=20){
                pad.axes[1]=.16;
                window.phase='flare';
            }else if(window.phase==='flare' && !water.classList.contains('hidden')){
                pad.axes[1]=-.59;
                window.phase='contact';
            }else if(window.phase==='contact' || window.phase==='wake'){
                elapsed+=dt;
                const onStep=!water.classList.contains('hidden') && water.textContent==='WATER PLANING';
                window.planingMs=onStep ? window.planingMs+dt : 0;
                // Hold the step through the first swell. Take the wake shot
                // after the throttle settles, then rotate and climb out.
                if(elapsed>=330){
                    pad.buttons[7].value=1;
                    pad.buttons[7].pressed=true;
                }
                if(elapsed>=1100)pad.axes[1]=elapsed<1700 ? -.32 : elapsed<2700 ? .37 : 0;
                if(elapsed>=1300 && window.planingMs>=1100)window.phase='wake';
                if(height>=12 && water.classList.contains('hidden')){
                    window.phase='airborne';
                    return;
                }
            }
        }
        requestAnimationFrame(fly);
    }
    requestAnimationFrame(fly);
"""


def capture(page, scene):
    path = shots / f'{label}-lagoon-catalina-{scene}.png'
    hud = page.locator('#hud-alt, #hud-speed, #hud-thr')
    before = hud.all_text_contents()
    page.screenshot(path=path)
    print(path, 'speed, altitude, throttle before/after PNG', before, hud.all_text_contents(), flush=True)
    expect(page.locator('#hud-end-modal')).to_be_hidden()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720), device_scale_factor=1)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda msg: errors.append(msg.text[:400])
                if 'Shader Error' in msg.text or 'CONTEXT_LOST_WEBGL' in msg.text else None)
        page.add_init_script(pilot)
        page.goto(url)
        page.click('#flight-settings-open')
        panel = page.locator('#flight-settings')
        for name, value in [('controls', 'gamepad'), ('view', 'chase'), ('preset', 'high'),
                            ('resolution', 'full'), ('detail', '1'), ('weather', 'golden_clear'),
                            ('timeRate', '0')]:
            panel.locator(f'[name={name}]').select_option(value)
        panel.locator('[name=minutes]').fill('900')
        panel.locator('[name=windSpeed]').press('Home')
        expect(panel.locator('#fs-clock')).to_have_text('15:00')
        panel.locator('button[type=submit]').click()
        # Custom missions start at 36 m and 52 m/s on the open lagoon.
        choose_sortie(page, 'custom')
        for field in ['fighters', 'gunboats', 'mines']:
            page.locator('#rng-' + field).fill('0')
        page.mouse.move(640, 360)
        page.click('#btn-launch')
        expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
        renderer = page.locator('#game-canvas').evaluate("""canvas => {
            const gl=canvas.getContext('webgl2');
            const ext=gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        print(browser.version, renderer, flush=True)
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
        water = page.locator('#hud-water-badge')
        page.wait_for_function("window.phase === 'contact'", timeout=15000)
        capture(page, 'contact')
        page.wait_for_function("window.phase === 'wake'", timeout=5000)
        expect(page.locator('#hud-thr')).to_have_text('100%')
        expect(water).to_be_visible()
        expect(water).to_have_text('WATER PLANING')
        print('Planing before wake capture (ms)', round(page.evaluate('window.planingMs')), flush=True)
        capture(page, 'wake')
        page.wait_for_function("window.phase === 'airborne'", timeout=12000)
        expect(water).to_be_hidden()
        capture(page, 'palms')
        assert not errors, errors
    finally:
        browser.close()
