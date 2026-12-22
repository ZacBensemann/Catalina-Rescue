"""Optional hosted Quick Play touch exit check on a loopback build."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use an isolated loopback server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check_pause_buttons(page):
    # Check the initial layout before Playwright can scroll a button into view.
    buttons = page.locator('#pause-screen button:visible')
    expect(buttons).to_have_count(6)
    layout = buttons.evaluate_all("""buttons => buttons.map(button => {
        const {x,y,width,height,right,bottom} = button.getBoundingClientRect();
        const hit = document.elementFromPoint(x + width/2, y + height/2);
        return {
            id:button.id || (button.matches('.resume-note') ? 'resume-note' : ''), x,y,width,height,
            fits:x>=0 && y>=0 && right<=innerWidth && bottom<=innerHeight &&
                button.scrollWidth<=button.clientWidth && button.scrollHeight<=button.clientHeight,
            reachable:!button.disabled && button.contains(hit)
        };
    })""")
    assert {b['id'] for b in layout} == {
        'resume-note', 'pause-leave-match', 'btn-paused-controls', 'pause-settings', 'pause-log', 'pause-setup'
    }, layout
    assert all(b['fits'] and b['reachable'] for b in layout), layout


def run(browser, orientation, width, height, respawning=False):
    page = browser.new_page(viewport=dict(width=width, height=height), is_mobile=True, has_touch=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        page.tap('#link-back')
        menu = page.locator('#group-multi')
        if menu.get_attribute('aria-expanded') != 'true':
            menu.tap()
        page.tap('#list-multi [data-mode-choice=quick]')
        expect(page.locator('#fight-rules')).to_have_value('quick')
        page.select_option('#bot-enemies', '1')
        page.tap('#btn-run')
        expect(page.locator('#arena-clock')).to_be_visible(timeout=45000)
        expect(page.locator('#arena-scores tbody tr[data-bot]')).to_have_count(1)
        if respawning:
            # Use the current life in this isolated room. Let the referee
            # handle death, cooldown and the manual respawn decision.
            page.evaluate("""() => {
                const send = WebSocket.prototype.send;
                WebSocket.prototype.send = function(raw) {
                    if (typeof raw === 'string') {
                        const packet = JSON.parse(raw);
                        if (packet.kind === 'arenaPose') {
                            WebSocket.prototype.send = send;
                            packet.kind = 'arenaCrash';
                            return send.call(this, JSON.stringify(packet));
                        }
                    }
                    return send.call(this, raw);
                };
            }""")
            expect(page.locator('#respawn-kit')).to_be_visible()
            expect(page.locator('#kit-respawn')).to_be_enabled()
            expect(page.locator('#btn-hud-lobby')).to_be_in_viewport(ratio=1)
        page.tap('#btn-hud-lobby')
        leave = page.locator('#pause-leave-match')
        expect(leave).to_be_visible()
        check_pause_buttons(page)
        expect(leave).to_be_in_viewport(ratio=.99)
        leave.tap(trial=True)
        page.screenshot(path=shots / f'exit-touch-{orientation}.jpg', scale='css')
        leave.tap()
        expect(page.locator('#group-solo')).to_be_visible()
        page.keyboard.press('Escape')
        page.wait_for_function("""() => new Promise(done =>
            requestAnimationFrame(() => requestAnimationFrame(() => done(true))))""")
        expect(page.locator('#group-solo')).to_be_visible()
        for selector in ('#pause-screen', '#hud-mission-pill', '#flight-squad.online', '#arena-panel'):
            expect(page.locator(selector)).to_be_hidden()
        assert not errors, errors
        print(orientation, 'Quick Play touch exit stayed in the main menu after Escape', flush=True)
    except Exception:
        page.screenshot(path=shots / f'exit-touch-{orientation}-failure.jpg', scale='css')
        raise
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        run(browser, 'landscape', 915, 360)
        run(browser, 'short-landscape', 740, 305, respawning=True)
        run(browser, 'portrait', 360, 915)
    finally:
        browser.close()
