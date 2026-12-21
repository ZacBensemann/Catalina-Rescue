"""Exercise the title screen via python -u tests/hosted.py --only menu_landing."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=15000)


def check_tools(page, label):
    # Test the visible portion of a scrolling title. A fixed landscape title
    # can sit above the lobby scrollport and must be measured in full.
    issues = page.evaluate("""() => {
        const problems = [];
        const tools = ['btn-hangar', 'flight-settings-open', 'crew-link-open'];
        const boxes = [];
        const title = document.querySelector('.dispatch h1');
        const rect = title.getBoundingClientRect().toJSON();
        if (getComputedStyle(title).position !== 'fixed') {
            const lobby = document.querySelector('#lobby-root');
            rect.top = Math.max(rect.top, lobby.getBoundingClientRect().top + lobby.clientTop);
        }
        if (rect.bottom > rect.top) boxes.push(['title', rect]);
        for (const id of tools) {
            const el = document.getElementById(id);
            const b = el.getBoundingClientRect().toJSON();
            const hit = document.elementFromPoint(b.x + b.width/2, b.y + b.height/2);
            if (!el.contains(hit) || b.width < 44 || b.height < 44 || b.left < 0 ||
                b.right > innerWidth || b.top < 0 || b.bottom > innerHeight)
                problems.push([id, 'not reachable', b, hit?.id]);
            for (const [other, a] of boxes) {
                if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
                    problems.push([id, 'overlaps', other, a, b]);
            }
            boxes.push([id,b]);
        }
        return problems;
    }""")
    assert not issues, (label, issues)


def check(browser, name, width, height, mobile):
    page = browser.new_page(viewport=dict(width=width, height=height),
                            is_mobile=mobile, has_touch=mobile,
                            device_scale_factor=3.5 if mobile else 1)
    page.set_default_timeout(15000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    press = page.tap if mobile else page.click

    def fits(mode):
        overflow = page.evaluate("""() => {
            const elements = [document.documentElement, ...document.querySelectorAll(
                '#lobby-root, .dispatch, .dispatch-copy')];
            return elements.filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
                .map(el => [el.id || el.className || el.tagName, el.scrollWidth, el.clientWidth]);
        }""")
        assert not overflow, (name, mode, overflow)

    def capture(label):
        page.screenshot(path=shots / f'menu-{name}-{label}.jpg', scale='css',
                        animations='disabled', quality=90)

    try:
        page.goto(os.environ['GAME_URL'])
        launch = page.locator('#btn-run')
        expect(launch).to_be_visible()
        page.evaluate('document.fonts.ready')
        capture('initial')
        baseline = page.evaluate("""() => {
            const actions = [...document.querySelectorAll(
                '[data-sortie], #btn-run, #btn-custom, #btn-controls, #btn-pilot-log, #btn-hangar, #flight-settings-open, #crew-link-open')];
            const report = {visible: [], clipped: []};
            for (const el of actions) {
                const b = el.getBoundingClientRect();
                const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
                const visible = b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight && el.contains(hit);
                report[visible ? 'visible' : 'clipped'].push(el.dataset.sortie || el.id);
                if (el.id === 'btn-run') report.launchY = [Math.round(b.top), Math.round(b.bottom)];
            }
            return report;
        }""")
        print(f'{name} {width}x{height} before scroll', baseline)
        # Trial taps below can scroll an off-screen button into view. Check the
        # initial Rescue action independently, including any overlapping UI.
        if (width, height) in ((915, 360), (320, 568)):
            assert 'btn-run' in baseline['visible'], (name, baseline)
            expect(launch).to_be_in_viewport(ratio=1)
        fits('initial')
        hangar = page.locator('#btn-hangar')
        expect(hangar).to_have_accessible_name('Hangar')
        expect(hangar).to_have_attribute('aria-haspopup', 'dialog')
        expect(hangar).to_be_visible()
        expect(hangar).to_have_css('cursor', 'pointer')
        check_tools(page, name)
        # Probe both sides of the compact toolbar, title and icon breakpoints
        # without paying for an extra browser context or 3D viewer per width.
        widths = {'compact': (881, 1060, 1061), 'landscape': (481, 580, 581),
                  'small': (350, 351, 420, 421)}.get(name, ())
        for w in widths:
            page.set_viewport_size(dict(width=w, height=height))
            page.wait_for_function('w => innerWidth === w', arg=w)
            check_tools(page, (w, height))
        if widths:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_function('w => innerWidth === w', arg=width)
        if mobile:
            press('#btn-hangar')
        else:
            hangar.focus()
            page.keyboard.press('Enter')
        modal = page.locator('dialog#hangar')
        expect(modal).to_be_visible()
        expect(modal).to_have_accessible_name('Aircraft hangar Catalina')
        expect(modal.locator('#hangar-stage canvas')).to_be_visible()
        if mobile:
            press('#hangar-close')
        else:
            page.keyboard.press('Escape')
            expect(hangar).to_be_focused()
        expect(modal).to_be_hidden()
        expect(page.locator('[data-sortie=run]')).to_have_attribute('aria-pressed', 'true')
        for trigger, dialog, close in (
            ('#flight-settings-open', '#flight-settings', '#flight-settings button[type=submit]'),
            ('#crew-link-open', '#crew-link', '#link-close'),
            ('#btn-pilot-log', '#pilot-log', '#pilot-log-close'),
            ('#btn-controls', '#control-remapper', '#remap-close'),
        ):
            press(trigger)
            expect(page.locator(dialog)).to_be_visible()
            press(close)
            expect(page.locator(dialog)).to_be_hidden()
        press('#btn-custom')
        expect(hangar).to_be_hidden()
        expect(page.locator('#btn-launch')).to_be_visible()
        press('#btn-back')
        for mode, options in (('dogfight', '#fight-rules'), ('free', '#pacific-plane'),
                              ('circuit', '#pacific-map'), ('tasman', '#nz-plane'),
                              ('run', '#pacific-map')):
            tab = f'[data-sortie="{mode}"]'
            press(tab)
            expect(page.locator(tab)).to_have_attribute('aria-pressed', 'true')
            expect(page.locator('[data-sortie][aria-pressed=true]')).to_have_count(1)
            expect(page.locator(options)).to_be_visible()
            fits(mode)
            # Check the real action target without starting a flight for each mode.
            press('#btn-run', trial=True)
            expect(launch).to_be_in_viewport(ratio=.95)
            if mode == 'dogfight':
                check_tools(page, (name, mode))
                capture(mode)
        if not mobile:
            # Start keyboard navigation from a real click on the nested crosshair.
            # Its parent can own hit testing on layouts with pointer-events:none.
            dogfight = page.locator('[data-sortie=dogfight]')
            icon = dogfight.locator('svg').first
            expect(icon).to_be_visible()
            icon.scroll_into_view_if_needed()
            box = icon.bounding_box()
            page.mouse.click(box['x'] + box['width']/2, box['y'] + box['height']/2)
            expect(dogfight).to_have_attribute('aria-pressed', 'true')
            expect(dogfight).to_be_focused()
            for key, mode in (('ArrowRight', 'circuit'), ('ArrowRight', 'free'), ('End', 'tasman'),
                              ('ArrowRight', 'run'), ('ArrowLeft', 'tasman'), ('Home', 'run')):
                page.keyboard.press(key)
                active = page.locator(f'[data-sortie="{mode}"]')
                expect(active).to_be_focused()
                expect(active).to_have_attribute('aria-pressed', 'true')
        assert not errors, (name, errors)
        print(name, 'passed five sorties, launch button, custom mission and five dialogs')
    except Exception:
        capture('failure')
        raise
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        for layout in [('desktop', 1920, 1080, False), ('laptop', 1366, 768, False),
                       ('compact', 1024, 640, False),
                       ('portrait', 412, 846, True), ('landscape', 915, 360, True),
                       ('small', 320, 568, True)]:
            check(browser, *layout)
    finally:
        browser.close()
