"""Exercise the local hosted menu using only an emulated standard controller."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only menu_navigation')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=15000)
A, B, START, UP, DOWN, LEFT, RIGHT = 0, 1, 9, 12, 13, 14, 15


def set_button(page, index, down):
    # Sample both edges while keeping directions shorter than auto-repeat.
    page.evaluate("""async ([index,down]) => {
        Object.assign(window.testPad.buttons[index], {pressed:down, value:Number(down)});
        for(let i=0;i<(down ? 2 : 4);i++) await new Promise(requestAnimationFrame);
    }""", [index, down])


def press(page, index, hold=0):
    set_button(page, index, True)
    try:
        if hold:
            page.wait_for_timeout(hold)
    finally:
        set_button(page, index, False)


def check(page):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    # Pairing often takes a button press. Start is already held on discovery.
    page.add_init_script("""window.testPad = {
        id:'Xbox Wireless Controller', index:0, connected:true, mapping:'standard',
        axes:[0,0,0,0], buttons:Array.from({length:17}, (_,i)=>({value:+(i===9),pressed:i===9}))
    };
    Object.defineProperty(navigator,'getGamepads',{value:()=>window.testPad.connected?[window.testPad]:[]});
    window.launches = 0;
    document.addEventListener('click', e=>{
        if (e.target.closest('#btn-run')) window.launches++;
    }, true);""")
    page.goto(url)
    expect(page.locator('#gamepad-telemetry .gp-chip')).to_have_count(1)
    page.wait_for_timeout(600)
    launch = page.locator('#btn-run')
    flight = page.locator('#hud-alt')
    resume = page.locator('.resume-note')
    expect(launch).to_be_visible()
    expect(flight).to_be_hidden()
    assert page.evaluate('window.launches') == 0
    set_button(page, START, False)
    solo = page.locator('[data-mode-group=solo]')
    expect(solo).to_have_attribute('aria-expanded', 'true')
    expect(page.locator('#mode-library :focus')).to_have_count(0)
    press(page, DOWN)
    expect(page.locator('html')).to_have_attribute('data-menu-input', 'pad')
    expect(page.locator('[data-mode-choice=run]')).to_be_focused()
    press(page, A, hold=500)
    expect(page.locator('[data-mode-choice=run]')).to_be_focused()
    press(page, UP)
    expect(page.locator('[data-mode-choice=solo-hop]')).to_be_focused()
    press(page, UP)
    expect(page.locator('[data-mode-choice=solo-flags]')).to_be_focused()
    press(page, START)
    assert page.evaluate('window.launches') == 0
    press(page, B)
    expect(solo).to_have_attribute('aria-expanded', 'false')
    expect(solo).to_be_focused()
    press(page, RIGHT)
    free = page.locator('[data-mode-choice=free]')
    expect(page.locator('[data-mode-group=multi]')).to_be_focused()
    press(page, A)
    expect(page.locator('#crew-link.room-docked')).to_be_visible()
    expect(page.locator('[data-mode-choice=quick]')).to_be_focused()
    for mode in ('arena', 'teams', 'control', 'flags'):
        press(page, DOWN)
        expect(page.locator(f'[data-mode-choice={mode}]')).to_be_focused()
    press(page, RIGHT)
    expect(page.locator('#link-name')).to_be_focused()
    press(page, DOWN)
    expect(page.locator('#link-host')).to_be_focused()
    press(page, LEFT)
    expect(page.locator('[data-mode-choice=flags]')).to_be_focused()
    for mode in ('hop', 'duel', 'series', 'coop', 'formation', 'quick'):
        press(page, DOWN)
        expect(page.locator(f'[data-mode-choice={mode}]')).to_be_focused()
    press(page, START)
    assert page.evaluate('window.launches') == 0
    press(page, B)
    expect(page.locator('#crew-link')).to_be_hidden()
    expect(page.locator('#group-multi')).to_be_focused()
    press(page, LEFT)
    expect(solo).to_be_focused()
    press(page, A)
    for mode in ('circuit', 'custom', 'breakwater', 'bots', 'free'):
        press(page, DOWN)
        expect(page.locator(f'[data-mode-choice={mode}]')).to_be_focused()
    for mode in ('tasman', 'deck', 'naval'):
        press(page, DOWN)
        expect(page.locator(f'[data-mode-choice={mode}]')).to_be_focused()
    for _ in range(3):
        press(page, UP)
    expect(free).to_be_focused()
    press(page, A)
    expect(solo).to_have_attribute('aria-current', 'true')
    expect(free).to_have_attribute('aria-pressed', 'true')
    expect(free).to_be_focused()
    expect(page.locator('#lobby-root.solo-browse #solo-setup')).to_be_visible()
    press(page, START)
    assert page.evaluate('window.launches') == 0
    press(page, RIGHT)
    expect(page.locator('#pacific-map')).to_be_focused()
    press(page, LEFT)
    expect(free).to_be_focused()
    press(page, RIGHT)
    for _ in range(5):
        if page.locator('#pacific-plane:focus').count():
            break
        press(page, RIGHT)
    plane = page.locator('#pacific-plane')
    expect(plane).to_be_focused()
    expect(plane).to_have_value('catalina')
    press(page, A, hold=650)
    editing = page.locator('html[data-menu-editing]')
    expect(editing).to_have_count(1)
    hints = page.locator('#menu-hints')
    expect(hints).to_contain_text('Cancel')
    expect(hints).to_be_in_viewport(ratio=.98)
    press(page, RIGHT)
    expect(plane).to_have_value('spitfire')
    expect(page.locator('#aircraft-brief')).to_be_hidden()
    page.screenshot(path=shots / 'menu-gamepad-aircraft.jpg', quality=90)
    press(page, B)
    expect(editing).to_have_count(0)
    expect(plane).to_have_value('catalina')
    expect(plane).to_be_focused()
    press(page, A)
    press(page, RIGHT)
    press(page, RIGHT)
    expect(plane).to_have_value('corsair')
    press(page, LEFT)
    press(page, A)
    expect(editing).to_have_count(0)
    expect(plane).to_have_value('spitfire')
    expect(page.locator('#aircraft-brief')).to_be_visible()
    print('D-pad selected Free Flight, canceled and committed aircraft edits', flush=True)

    press(page, B)
    expect(solo).to_be_focused()
    expect(solo).to_have_attribute('aria-expanded', 'false')
    opener = page.locator('#flight-settings-open')
    hangar = page.locator('#btn-hangar')
    for _ in range(6):
        if page.locator('#crew-link-open:focus').count():
            press(page, LEFT)
        if page.locator('#flight-settings-open:focus').count():
            press(page, LEFT)
        if page.locator('#btn-hangar:focus').count():
            break
        press(page, UP)
    expect(hangar).to_be_focused()
    modal = page.locator('dialog#hangar')
    model = modal.locator('#hangar-name')
    set_button(page, A, True)
    try:
        expect(modal).to_be_visible(timeout=30000)
        expect(modal.locator('#hangar-next')).to_be_focused()
        expect(model).to_have_text('Spitfire')
    finally:
        set_button(page, A, False)
    press(page, START)
    expect(modal).to_be_visible()
    expect(flight).to_be_hidden()
    press(page, A)
    expect(model).not_to_have_text('Spitfire')
    for selector in ['[data-view=exterior]', '[data-view=cockpit]', '#hangar-zoom-out',
                     '#hangar-zoom-in', '#hangar-reset']:
        press(page, RIGHT)
        button = modal.locator(selector)
        expect(button).to_be_focused()
        press(page, A)
        if selector.startswith('[data-view'):
            expect(button).to_have_attribute('aria-pressed', 'true')

    # Wrap from Reset to paint in the header. Preview is separate from Apply,
    # and a locked preview must leave the pilot's equipped finish untouched.
    paint = modal.locator('#hangar-paint')
    cycle = modal.locator('#hangar-paint-next')
    apply = modal.locator('#hangar-apply')
    expect(paint).to_have_text('Stock')
    press(page, RIGHT)
    expect(cycle).to_be_focused()
    press(page, A, hold=450)
    expect(paint).to_have_text('Rescue')
    expect(cycle).to_be_focused()
    expect(apply).to_be_enabled()
    assert page.evaluate("localStorage.getItem('mayday.livery.v1')") != 'rescue'
    press(page, RIGHT)
    expect(apply).to_be_focused()
    press(page, A)
    expect(modal).to_be_visible()
    expect(apply).to_have_text('Equipped')
    expect(apply).to_be_disabled()
    expect(cycle).to_be_focused()
    press(page, A)
    expect(paint).to_have_text('Lagoon')
    expect(apply).to_be_disabled()
    expect(apply).to_contain_text('30 XP')
    press(page, B, hold=550)
    expect(modal).to_be_hidden()
    expect(hangar).to_be_focused()
    expect(plane).to_have_value('spitfire')
    assert page.evaluate("localStorage.getItem('mayday.livery.v1')") == 'rescue'
    assert page.evaluate('window.launches') == 0
    print('Hangar controls, Rescue paint, locked preview and Back passed', flush=True)
    press(page, RIGHT)
    expect(opener).to_be_focused()
    press(page, A)
    settings = page.locator('#flight-settings')
    expect(settings).to_be_visible()
    expect(page.locator('#fs-pad')).to_contain_text('Xbox Wireless')
    press(page, B, hold=550)
    expect(settings).to_be_hidden()
    expect(plane).to_have_value('spitfire')
    assert page.evaluate('window.launches') == 0

    def start(show, hide):
        set_button(page, START, True)
        try:
            expect(show).to_be_visible(timeout=30000)
            page.wait_for_timeout(800)
            assert show.is_visible() and not hide.is_visible(), 'Held Start repeated'
        finally:
            set_button(page, START, False)
        assert page.evaluate('window.launches') == 1

    # Reopen the selected flight and launch from the setup column.
    for _ in range(8):
        if page.locator('#group-solo:focus').count():
            break
        press(page, RIGHT)
    expect(solo).to_be_focused()
    press(page, A)
    press(page, RIGHT)
    expect(page.locator('#solo-setup :focus')).to_have_count(1)
    expect(plane).to_have_value('spitfire')
    start(flight, launch)
    expect(hints).to_be_hidden()
    expect(page.locator('#btn-hud-gear')).to_be_visible()
    expect(page.locator('#run-guide')).to_contain_text('OPEN PACIFIC')
    start(resume, flight)
    expect(page.locator('#btn-finish-flight')).to_be_visible()
    expect(plane).to_have_value('spitfire')

    photo = page.locator('#btn-photo')
    dialog = page.locator('dialog#photo-mode')
    expect(photo).to_be_visible()
    for _ in range(4):
        if page.locator('#btn-photo:focus').count():
            break
        press(page, RIGHT)
    expect(photo).to_be_focused()
    page.evaluate("""() => {
        window.orbitMoves = [];
        window.photoClicks = [];
        document.addEventListener('photo-orbit', e => window.orbitMoves.push(e.detail), true);
        document.addEventListener('click', e => {
            const button = e.target.closest('#photo-mode button');
            if (button) window.photoClicks.push(button.id);
        }, true);
        window.testPad.axes[2] = .8;
    }""")
    set_button(page, A, True)
    try:
        expect(dialog).to_be_visible(timeout=30000)
        expect(dialog.locator('#photo-reset')).to_be_focused()
    finally:
        set_button(page, A, False)
    press(page, START)
    expect(dialog).to_be_visible()
    assert page.evaluate('window.photoClicks') == []
    assert page.evaluate('window.orbitMoves') == [], 'Held right stick moved camera on entry'
    page.evaluate("""async () => {
        const frames = async () => {
            for (let i=0; i<3; i++) await new Promise(requestAnimationFrame);
        };
        window.testPad.axes[2]=0;
        await frames();
        window.testPad.axes[2]=.8;
        await frames();
        window.testPad.axes[2]=0;
    }""")
    moves = page.evaluate('window.orbitMoves')
    assert moves and all(0 < m['x'] <= .05 and m['y'] == 0 for m in moves), moves
    actions = ['photo-zoom-out', 'photo-zoom-in', 'photo-roll-left', 'photo-roll-right', 'photo-reset']
    for button in ['photo-save', 'photo-close', *actions]:
        press(page, RIGHT)
        expect(dialog.locator('#' + button)).to_be_focused()
        if button in actions:
            press(page, A)
    press(page, B, hold=550)
    expect(dialog).to_be_hidden()
    expect(photo).to_be_focused()
    expect(resume).to_be_visible()
    assert page.evaluate('window.photoClicks') == [*actions, 'photo-close']
    assert page.evaluate('window.launches') == 1
    print('Photo toolbar, right-stick rearming, Start guard and held Back passed', flush=True)

    start(flight, resume)
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    assert not page.evaluate("localStorage.getItem('mayday.pilotLog.v1')")
    print('Settings closed and Start launched, paused and resumed the same flight once each')

    # Start fresh with an unfinished menu edit, then disconnect before applying.
    # The lobby rebuilds on device inventory changes. It must not keep the draft
    # or require a controller to finish launching the selected flight.
    page.reload()
    expect(page.locator('#gamepad-telemetry .gp-chip')).to_have_count(1)
    set_button(page, START, False)
    press(page, DOWN)
    expect(page.locator('[data-mode-choice=run]')).to_be_focused()
    for key in (DOWN, DOWN, DOWN, DOWN, DOWN, A, RIGHT):
        press(page, key)
    expect(free).to_have_attribute('aria-pressed', 'true')
    chart = page.locator('#pacific-map')
    expect(chart).to_be_focused()
    original = chart.input_value()
    press(page, A)
    press(page, RIGHT)
    expect(chart).not_to_have_value(original)
    page.evaluate('window.testPad.connected=false')
    expect(page.locator('#gamepad-telemetry .gp-chip')).to_have_count(0)
    expect(hints).to_be_hidden()
    expect(editing).to_have_count(0)
    expect(chart).to_have_value(original)
    expect(free).to_have_attribute('aria-pressed', 'true')
    expect(flight).to_be_hidden()
    launch.click()
    expect(flight).to_be_visible(timeout=30000)
    assert page.evaluate('window.launches') == 1
    assert not errors, errors
    print('Disconnect canceled the pending map change and allowed normal mouse launch')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        check(browser.new_page(viewport=dict(width=1440, height=900)))
    finally:
        browser.close()
