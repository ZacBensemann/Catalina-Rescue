"""Find the optional jump window during ordinary Motueka or Wānaka Free Flight."""
from argparse import ArgumentParser
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from flight_menu import choose_sortie
from hosted_loadout import url

parser=ArgumentParser(description=__doc__)
parser.add_argument('--wanaka',action='store_true')
wanaka=parser.parse_args().wanaka
shots=Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=50000)
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge",args=['--mute-audio','--enable-unsafe-swiftshader'])
    page=b.new_page(viewport=dict(width=1000,height=600))
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    if wanaka:
        # Match the still-air approach used for the trajectory test.
        page.add_init_script('''localStorage.setItem("mayday.flightSettings.v1", JSON.stringify({
          conditions:{hour:16,timeRate:0,weather:"golden_clear",windSpeed:0,windFrom:0}}))''')
    page.goto(url)
    choose_sortie(page,'wanaka' if wanaka else 'tasman')
    page.select_option('#nz-plane','cessna')
    page.select_option('#nz-start','air')
    if wanaka:
        expect(page.locator('#dispatch-scene')).to_have_attribute('data-map','wanaka')
        expect(page.locator('#skydive-orders')).to_be_hidden()
    page.click('#btn-run')
    panel=page.locator('#skydive-panel')
    expect(page.locator('#hud-alt')).to_be_visible()
    expect(panel).to_have_count(0)
    page.keyboard.down('ShiftLeft')
    try:
        if wanaka:
            # NZWF starts on final. Half flaps and full power
            # give a hands-off climb through the 600 m window after ~120 sim s.
            page.keyboard.press('Digit2')
        expect(panel).to_be_visible(timeout=360000 if wanaka else 123000)
        expect(panel).to_have_attribute('data-phase','briefing')
        expect(page.locator('#jump-action')).to_be_enabled()
        state=panel.evaluate('el=>({...el.dataset})')
        assert int(state['agl'])>=600 and int(state['distance'])<=1600,state
        print(panel.inner_text(),flush=True)
        page.keyboard.up('ShiftLeft')
        page.keyboard.down('Space')
        expect(panel).to_have_attribute('data-phase','freefall',timeout=4500)
        page.keyboard.up('Space')
        page.wait_for_timeout(1000)
        expect(panel).to_have_attribute('data-phase','freefall',timeout=1000)
        assert not errors,errors
    finally:
        print(errors,page.locator('#hud-alt,#hud-thr,#end-title').all_text_contents(),flush=True)
        page.screenshot(path=shots/('skydive-wanaka-easter.jpg' if wanaka else 'skydive-easter.jpg'))
        b.close()
