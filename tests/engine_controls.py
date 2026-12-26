"""Exercise persisted and in-flight propeller and cooling controls on local Vite."""
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie
from volcano_flow import local_game


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(page, url, phone):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    press = page.tap if phone else page.click
    device = 'phone' if phone else 'desktop'
    panel = page.locator('#flight-settings')
    mode = panel.locator('#fs-engine [name=engineMode]')
    manual = panel.locator('#fs-engine-manual')
    prop = manual.locator('input[name=propFine]')
    cooling = manual.locator('input[name=cooling]')
    hud = page.locator('#hud-engine-controls')

    def close(apply=False):
        press('#flight-settings button[type=submit]' if apply else '#fs-close')
        expect(panel).to_be_hidden()

    def settings(pitch, air):
        expect(mode).to_have_value('manual')
        expect(manual).to_be_visible()
        expect(prop).to_have_value(str(pitch))
        expect(cooling).to_have_value(str(air))
        expect(manual.locator('#fs-prop-value')).to_have_text(f'{pitch}%')
        expect(manual.locator('#fs-cooling-value')).to_have_text(f'{air}%')

    def saved(pitch, air, active=True):
        value = page.evaluate("JSON.parse(localStorage.getItem('mayday.flightSettings.v1')).engineControls")
        assert value == dict(manual=active, pitch=pitch/100, cooling=air/100), value

    def flight(pitch, air):
        page.wait_for_function("""([pitch,air])=>{
          const state=window.testPlane.flight.engineControls;
          return state && Math.abs(state.pitch-pitch/100)<1e-6 && Math.abs(state.cooling-air/100)<1e-6;
        }""", arg=[pitch, air])
        expect(hud).to_be_visible()
        expect(hud).to_be_in_viewport(ratio=.98)
        expect(hud.locator('#hud-prop-pitch')).to_have_text(f'{pitch}%')
        expect(hud.locator('#hud-cooling')).to_have_text(f'{air}%')
        expect(hud.locator('#hud-heat')).to_have_text(re.compile(r'^(100|[0-9]{1,2})%$'))
        expect(page.locator('#pause-screen')).to_be_hidden()
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        if phone:
            expect(page.locator('#touch-stick')).to_be_visible()

    page.goto(url, wait_until='domcontentloaded', timeout=120000)
    press('#flight-settings-open')
    expect(mode).to_have_value('auto')
    expect(manual).to_be_hidden()
    mode.select_option('manual')
    for field in (prop, cooling):
        expect(field).to_have_attribute('min', '0')
        expect(field).to_have_attribute('max', '100')
        expect(field).to_have_attribute('step', '5')
    prop.press('End')
    cooling.press('Home')
    settings(100, 0)
    if phone:
        for field in (mode, prop, cooling):
            box = field.bounding_box()
            assert box['height'] >= 44 and box['width'] >= 44, box
        cooling.tap()
        expect(cooling).to_have_value('50')
    else:
        cooling.click()
    prop.press('ArrowLeft')
    settings(95, 50)
    manual.scroll_into_view_if_needed()
    page.screenshot(path=shots / f'engine-settings-{device}.jpg', quality=94)
    close(apply=True)
    saved(95, 50)

    page.reload(wait_until='domcontentloaded', timeout=120000)
    press('#flight-settings-open')
    settings(95, 50)
    prop.press('Home')
    cooling.press('End')
    settings(0, 100)
    close()
    saved(95, 50)
    # Observe the actual flight instance without overriding its configuration,
    # controls, timing or physics. All edits go through the settings UI.
    page.evaluate("""async () => {
      const {GameEngine}=await import('/src/game/GameEngine.ts');
      const launch=GameEngine.prototype.startMission;
      GameEngine.prototype.startMission=function(...args){
        window.testPlane=this;
        return launch.apply(this,args);
      };
    }""")
    choose_sortie(page, 'free', touch=phone)
    page.select_option('#pacific-plane','catalina')
    page.select_option('#pacific-map','lagoon')
    press('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
    flight(95, 50)
    press('#btn-hud-settings')
    settings(95, 50)
    mode.select_option('auto')
    expect(manual).to_be_hidden()
    close()
    flight(95, 50)
    press('#btn-hud-settings')
    settings(95, 50)
    prop.press('Home')
    prop.press('ArrowRight')
    cooling.press('End')
    settings(5, 100)
    close(apply=True)
    saved(5, 100)
    flight(5, 100)
    page.screenshot(path=shots / f'engine-controls-{device}.jpg', quality=94)
    press('#btn-hud-settings')
    mode.select_option('auto')
    expect(manual).to_be_hidden()
    close(apply=True)
    saved(5, 100, False)
    page.wait_for_function('testPlane.flight.engineControls===undefined')
    expect(hud).to_be_hidden()
    press('#btn-hud-settings')
    mode.select_option('manual')
    settings(5, 100)
    close()
    expect(hud).to_be_hidden()
    if not phone:
        press('#btn-hud-settings')
        mode.select_option('manual')
        close(apply=True)
        flight(5,100)
        page.keyboard.down('9')
        page.keyboard.down('Delete')
        try:
            page.wait_for_function('testPlane.flight.engineControls.pitch>.13 && testPlane.flight.engineControls.cooling<.92',timeout=8000)
        finally:
            page.keyboard.up('9')
            page.keyboard.up('Delete')
        page.keyboard.down('0')
        page.keyboard.down('Insert')
        try:
            page.wait_for_function('testPlane.flight.engineControls.pitch===0 && testPlane.flight.engineControls.cooling===1',timeout=8000)
        finally:
            page.keyboard.up('0')
            page.keyboard.up('Insert')
        flight(0,100)
        press('#btn-hud-lobby')
        expect(page.locator('#pause-screen')).to_be_visible()
        choose_sortie(page,'circuit')
        press('#btn-run')
        expect(page.locator('#circuit-live')).to_be_visible()
        page.wait_for_function('testPlane.circuit && testPlane.simTime>.1 && testPlane.flight.engineControls===undefined')
        expect(hud).to_be_hidden()
        saved(5,100)
        print('All four keyboard levers and forced automatic circuit governor passed',flush=True)
    assert not errors, errors
    print(device, 'manual ranges, apply, cancel, reload, live flight HUD and automatic mode passed', flush=True)


with local_game() as url, sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio','--enable-unsafe-swiftshader'])
    try:
        for phone in (False, True):
            size = dict(width=915,height=412) if phone else dict(width=1440,height=900)
            page = browser.new_page(viewport=size, is_mobile=phone, has_touch=phone)
            try:
                check(page, url, phone)
            except Exception:
                page.screenshot(path=shots / 'engine-controls-failure.jpg')
                raise
            finally:
                page.close()
    finally:
        browser.close()
