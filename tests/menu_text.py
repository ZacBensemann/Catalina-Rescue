"""Exercise pilot and room text entry with an emulated controller on local Edge."""
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
expect.set_options(timeout=15000)
A, B, UP, DOWN, LEFT, RIGHT = 0, 1, 12, 13, 14, 15


def press(page, button):
    # Poll both edges over real render frames, below the directional repeat delay.
    page.evaluate("""async index => {
        const button = window.testPad.buttons[index];
        // Opening a dialog or clicking a field resets the neutral-input gate.
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        for (const down of [true, false]) {
            Object.assign(button, {pressed:down, value:Number(down)});
            for (let i=0; i<(down ? 2 : 4); i++) await new Promise(requestAnimationFrame);
        }
    }""", button)


def check(page):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("""window.testPad = {
        id:'Xbox Wireless Controller', index:0, connected:true, mapping:'standard',
        axes:[0,0,0,0], buttons:Array.from({length:17}, ()=>({value:0,pressed:false}))
    };
    Object.defineProperty(navigator,'getGamepads',{value:()=>[window.testPad]});
    window.submits = [];
    window.edits = [];
    for (const type of ['input','change']) document.addEventListener(type, event => {
        if (event.target.matches('#profile-name,#link-code')) {
            window.edits.push([event.target.id, type, event.target.value]);
        }
    }, true);
    document.addEventListener('submit', event => {
        if (event.target.querySelector('#link-code')) {
            window.submits.push('join');
            event.preventDefault();
            event.stopImmediatePropagation();
        }
        if (event.target.querySelector('#profile-name')) window.submits.push('profile');
    }, true);""")
    page.goto(url)
    expect(page.locator('#gamepad-telemetry .gp-chip')).to_have_count(1)
    keyboard = page.locator('#menu-keyboard')
    selected = keyboard.locator('button[data-key].mk-selected')
    draft = keyboard.locator('.mk-preview')

    def choose(label):
        expect(selected).to_have_text(label)
        expect(selected).to_be_in_viewport()
        press(page, A)

    def closed(field, value, committed=False):
        expect(keyboard).to_be_hidden()
        expect(field).to_be_focused()
        expect(field).to_have_value(value)
        assert not page.evaluate('window.submits'), 'Text editing submitted the underlying form'
        changes = page.evaluate('window.edits.splice(0)')
        expected = [[field.get_attribute('id'), kind, value] for kind in ('input', 'change')] if committed else []
        assert changes == expected, changes

    page.click('#btn-pilot-log')
    page.click('#profile-new')
    name = page.locator('#profile-name')
    expect(name).to_be_focused()
    press(page, A)
    choose('A')
    expect(draft).to_contain_text('A')
    expect(name).to_have_value('')
    press(page, B)
    closed(name, '')

    press(page, A)
    choose('A')
    press(page, RIGHT)
    choose('B')
    press(page, LEFT)
    choose('A')
    expect(draft).to_contain_text('ABA')
    expect(name).to_have_value('')
    press(page, UP)
    press(page, LEFT)
    choose('Done')
    closed(name, 'ABA', committed=True)
    page.click('#profile-save')
    expect(page.locator('#profile-select option:checked')).to_have_text('ABA')
    assert page.evaluate('window.submits.splice(0)') == ['profile']
    page.click('#pilot-log-close')
    print('Controller pilot name cancelled, committed and explicitly saved once')

    page.click('#crew-link-open')
    code = page.locator('#link-code')
    code.click()
    press(page, A)
    expect(keyboard.locator('button[data-key]')).to_have_count(12)
    choose('1')
    for direction, digit in [(RIGHT, '2'), (RIGHT, '3'), (DOWN, '6'), (DOWN, '9')]:
        press(page, direction)
        choose(digit)
    expect(draft).to_contain_text('12369')
    expect(code).to_have_value('')
    choose('Done')
    closed(code, '12369', committed=True)
    assert code.evaluate('field => field.validity.valid')

    # Cancel after editing an existing value, not just an empty field.
    press(page, A)
    press(page, UP)
    choose('Del')
    expect(draft).to_contain_text('1236')
    expect(draft).not_to_contain_text('12369')
    press(page, B)
    closed(code, '12369')
    expect(page.locator('#crew-link')).to_be_visible()
    expect(page.locator('#hud-alt')).to_be_hidden()
    assert not errors, errors
    print('Five-digit gamepad entry auto-selected Done and cancel restored the prior code without joining')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--enable-unsafe-swiftshader'])
    try:
        check(browser.new_page(viewport=dict(width=1280, height=720)))
    finally:
        browser.close()
