"""Fly solo teams and tag on a landscape phone in Tasman, Queenstown or Wānaka."""
import sys
from playwright.sync_api import sync_playwright, expect
from hosted_loadout import url
from flight_menu import choose_sortie

expect.set_options(timeout=45000)
region='wanaka' if '--wanaka' in sys.argv else 'queenstown' if '--queenstown' in sys.argv else 'tasman'
chart={'wanaka':'NZWF','queenstown':'NZQN','tasman':'TASMAN'}[region]


def check(browser, mode):
    page=browser.new_page(viewport={'width':915,'height':412},has_touch=True,is_mobile=True)
    errors=[]
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('websocket', lambda _: errors.append('Unexpected multiplayer connection'))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    try:
        page.goto(url)
        choose_sortie(page, mode, True)
        page.select_option('#pacific-map',region)
        if region=='wanaka':
            expect(page.locator('#pacific-map option:checked')).to_have_text('Wānaka · NZWF')
        if mode=='solo-teams':
            page.select_option('#bot-enemies','4')
            page.select_option('#bot-allies','3')
        page.tap('#btn-run')
        expect(page.locator('.flight-map-bar span').first).to_have_text(chart)
        expect(page.locator('.flight-map canvas')).to_be_visible()
        if mode=='solo-teams':
            expect(page.locator('#hud-mission-pill')).to_contain_text('TEAM')
            expect(page.locator('#arena-scores tbody tr')).to_have_count(8)
        else:
            expect(page.locator(f'#air-tag[data-map="{region}"]')).to_contain_text('/4')
        page.wait_for_timeout(2200)
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        page.screenshot(path=f'screenshots/{region}-{mode}-touch.jpg',quality=94)
        assert not errors,errors
        print(mode,page.locator('.flight-map-bar').inner_text(),flush=True)
    except Exception:
        print(mode,errors,page.locator('#hud-mission-pill,#air-tag,#dispatch-ready').all_text_contents(),flush=True)
        page.screenshot(path=f'screenshots/{region}-{mode}-error.jpg')
        raise
    finally:
        page.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
        try:
            for mode in ['solo-teams','tag']:
                check(browser,mode)
        finally:
            browser.close()
