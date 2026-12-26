import os
from playwright.sync_api import sync_playwright,expect
from flight_menu import choose_sortie
expect.set_options(timeout=50000)
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge",args=['--mute-audio','--enable-unsafe-swiftshader'])
    page=b.new_page(viewport=dict(width=1000,height=600))
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    page.goto(os.environ['GAME_URL'])
    choose_sortie(page,'tasman')
    page.select_option('#nz-plane','cessna')
    page.select_option('#nz-start','air')
    page.click('#btn-run')
    panel=page.locator('#skydive-panel')
    expect(page.locator('#hud-alt')).to_be_visible()
    expect(panel).to_have_count(0)
    page.keyboard.down('ShiftLeft')
    try:
        for _ in range(24):
            page.wait_for_timeout(5000)
            print(page.locator('#hud-alt,#hud-thr').all_text_contents(),flush=True)
            if panel.count():break
        expect(panel).to_be_visible(timeout=3000)
        print(panel.inner_text(),flush=True)
        page.keyboard.up('ShiftLeft')
        page.keyboard.down('Space')
        expect(panel).to_have_attribute('data-phase','freefall',timeout=4500)
        page.keyboard.up('Space')
        page.wait_for_timeout(1000)
        expect(panel).to_have_attribute('data-phase','freefall',timeout=1000)
        assert not errors,errors
    finally:
        print(errors)
        page.screenshot(path='screenshots/skydive-easter.jpg')
        b.close()
