"""Fly through landing on a landscape phone, including the automatic reserve."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from hosted_loadout import url
from flight_menu import choose_sortie


def check(browser):
    page = browser.new_page(viewport=dict(width=915, height=412), is_mobile=True, has_touch=True)
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    panel = page.locator('#skydive-panel')

    def capture(name):
        page.screenshot(path=Path('screenshots') / f'skydive-touch-{name}.jpg', quality=94)
        print(name, panel.evaluate('el=>({...el.dataset})') if panel.count() else '', flush=True)

    def near(key, value):
        page.wait_for_function("""([k,v])=>+document.querySelector('#skydive-panel').dataset[k]<=v""",
                               arg=[key, value], timeout=180000)

    try:
        page.goto(url)
        choose_sortie(page, 'skydive', True)
        page.tap('#btn-run')
        expect(panel).to_be_visible(timeout=60000)
        capture('climb')
        near('distance', 322)
        page.tap('#jump-action')
        expect(panel).to_have_attribute('data-phase', 'freefall')
        capture('freefall')
        expect(panel).to_have_attribute('data-phase', 'canopy', timeout=60000)
        capture('canopy')
        near('agl', 40)
        capture('final')
        near('agl', 11)
        button = page.locator('#jump-flare')
        expect(button).to_be_in_viewport()
        box = button.bounding_box()
        session = page.context.new_cdp_session(page)
        session.send('Input.dispatchTouchEvent', dict(type='touchStart', touchPoints=[
            dict(x=box['x']+box['width']/2, y=box['y']+box['height']/2)]))
        expect(panel).to_have_attribute('data-phase', 'landed', timeout=12000)
        session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
        capture('landed')
        expect(page.locator('#end-title')).to_have_text('On target', timeout=12000)
        print(page.locator('#end-summary').inner_text(), flush=True)
        capture('debrief')
        assert not errors, errors
    except Exception:
        print(errors, page.locator('#hud-alt,#end-summary').all_text_contents(), flush=True)
        capture('failure')
        raise
    finally:
        page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
        try:
            check(b)
        finally:
            b.close()
