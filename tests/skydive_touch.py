"""Fly through landing on a landscape phone, including the automatic reserve."""
from argparse import ArgumentParser
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from hosted_loadout import url
from flight_menu import choose_sortie


def check(browser, wanaka=False):
    page = browser.new_page(viewport=dict(width=915, height=412), is_mobile=True, has_touch=True)
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    panel = page.locator('#skydive-panel')
    prefix = 'skydive-wanaka' if wanaka else 'skydive'

    def capture(name):
        page.screenshot(path=Path('screenshots') / f'{prefix}-touch-{name}.jpg', quality=94)
        print(name, panel.evaluate('el=>({...el.dataset})') if panel.count() else '', flush=True)

    def near(key, value):
        page.wait_for_function("""([k,v])=>+document.querySelector('#skydive-panel').dataset[k]<=v""",
                               arg=[key, value], timeout=180000)

    def check_layout(*controls):
        # The card and its fixed controls live at opposite ends of the viewport.
        # Check the real touch targets, including overlays that could swallow a tap.
        problems = panel.evaluate("""(el, controls) => {
          const issues = [];
          for (const id of ['.jump-card', ...controls]) {
            const node = el.querySelector(id), r = node.getBoundingClientRect();
            if (!r.width || !r.height || r.left < 0 || r.top < 0 ||
                r.right > innerWidth || r.bottom > innerHeight) issues.push(id+' clipped');
            if (id === '.jump-card') continue;
            if (r.width < 44 || r.height < 44) issues.push(id+' undersized');
            if (!node.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2)))
              issues.push(id+' blocked');
          }
          return issues;
        }""", list(controls))
        assert not problems, problems

    try:
        page.goto(url)
        choose_sortie(page, 'skydive', True)
        if wanaka:
            page.select_option('#jump-zone', 'wanaka')
            page.select_option('#jump-start', 'exit')
            expect(page.locator('#jump-zone')).to_have_value('wanaka')
            expect(page.locator('#dispatch-scene')).to_have_attribute('data-map', 'wanaka')
            capture('menu')
        page.tap('#btn-run')
        expect(panel).to_be_visible(timeout=60000)
        if wanaka:
            start = panel.evaluate('el=>({...el.dataset})')
            assert 322 < int(start['distance']) <= 560 and int(start['agl']) >= 750, start
            expect(page.locator('#jump-action')).to_be_enabled()
            check_layout('#jump-action')
        capture('exit-window' if wanaka else 'climb')
        near('distance', 322)
        page.tap('#jump-action')
        expect(panel).to_have_attribute('data-phase', 'freefall')
        check_layout('#jump-action', '#jump-left', '#jump-right', '#jump-forward', '#jump-flare')
        capture('freefall')
        expect(panel).to_have_attribute('data-phase', 'canopy', timeout=60000)
        check_layout('#jump-left', '#jump-right', '#jump-forward', '#jump-flare')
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
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--wanaka', action='store_true')
    args = parser.parse_args()
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
        try:
            check(b, args.wanaka)
        finally:
            b.close()
