"""Local Logitech menu navigation regression. Run via hosted.py --only menu_joystick."""
import os
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=10000)


def sample(page, x=0, y=0, button=None, hat=3.2857, frames=4):
    # Apply the state across several render polls, including slow software rendering.
    page.evaluate("""async ([x,y,button,hat,frames]) => {
        const pad=window.stick;
        pad.axes[0]=x;
        pad.axes[1]=y;
        pad.axes[9]=hat;
        pad.buttons.forEach((b,i)=>{b.pressed=i===button; b.value=Number(b.pressed);});
        for(let i=0;i<frames;i++)await new Promise(requestAnimationFrame);
    }""", [x, y, button, hat, frames])


def tap(page, **state):
    sample(page, frames=2, **state)
    sample(page)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1440, height=900))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("""
            window.stick={id:'Logitech Extreme 3D Pro (Vendor: 046d Product: c215)',index:0,
                mapping:'',connected:true,axes:[1,0,0,0,0,0,-1,0,0,3.2857],
                buttons:Array.from({length:12},(_,i)=>({pressed:i===0,value:Number(i===0)}))};
            window.connected=false;
            window.buttonClicks=[];
            document.addEventListener('click',event=>{
                const button=event.target.closest('button');
                if(button)window.buttonClicks.push(button.id);
            },true);
            Object.defineProperty(navigator,'getGamepads',{value:()=>window.connected?[window.stick]:[]});
        """)
        page.goto(url)
        solo = page.locator('[data-mode-group=solo]')
        free = page.locator('[data-mode-choice=free]')
        expect(solo).to_have_attribute('aria-current', 'true')
        page.evaluate('window.connected=true')
        expect(page.locator('#gamepad-telemetry .gp-chip')).to_have_count(1, timeout=30000)
        sample(page, x=1)  # Releasing only the trigger must not arm a tilted stick.
        expect(page.locator('#mode-library :focus')).to_have_count(0)
        expect(solo).to_have_attribute('aria-expanded', 'true')
        expect(solo).to_have_attribute('aria-current', 'true')
        sample(page)
        tap(page, y=1)
        expect(page.locator('[data-mode-choice=run]')).to_be_focused()
        tap(page, button=0)
        expect(page.locator('[data-mode-choice=run]')).to_be_focused()
        tap(page, y=1)
        expect(page.locator('[data-mode-choice=circuit]')).to_be_focused()
        tap(page, button=1)
        expect(solo).to_be_focused()
        expect(solo).to_have_attribute('aria-expanded', 'false')
        tap(page, hat=-.43)
        expect(page.locator('[data-mode-group=multi]')).to_be_focused()
        tap(page, x=-1)
        expect(solo).to_be_focused()
        tap(page, button=0)
        for _ in range(5):
            tap(page, y=1)
        expect(free).to_be_focused()
        tap(page, button=0)
        expect(solo).to_have_attribute('aria-current', 'true')
        expect(free).to_have_attribute('aria-pressed', 'true')
        expect(free).to_be_focused()
        tap(page, x=1)
        expect(page.locator('#solo-setup select:focus')).to_have_count(1)
        tap(page, x=-1)
        expect(free).to_be_focused()
        tap(page, x=1)

        # Start each independent interaction at a known focus target. Spatial
        # layout of the header and footer can change with available screen space.
        field = page.locator('#pacific-map')
        field.focus()
        initial = field.input_value()
        tap(page, button=0)
        tap(page, x=1)
        expect(field).not_to_have_value(initial)
        edited = field.input_value()
        tap(page, button=1)
        expect(field).to_have_value(initial)
        tap(page, button=0)
        tap(page, x=1)
        tap(page, button=0)
        expect(field).to_have_value(edited)
        tap(page, button=1)
        expect(solo).to_be_focused()
        expect(solo).to_have_attribute('aria-expanded', 'false')

        for opener, dialog in [('#btn-pilot-log', '#pilot-log'), ('#flight-settings-open', '#flight-settings')]:
            page.locator(opener).focus()
            page.evaluate('window.buttonClicks=[]')
            sample(page, button=0)
            expect(page.locator(dialog)).to_be_visible()
            sample(page, button=0, frames=12)
            expect(page.locator(dialog)).to_be_visible()
            assert page.evaluate('window.buttonClicks') == [opener[1:]], 'Trigger repeated across screens'
            sample(page)
            sample(page, button=1)
            expect(page.locator(dialog)).to_be_hidden()
            sample(page, button=1, frames=12)
            expect(page.locator('dialog[open]')).to_have_count(0)
            expect(free).to_have_attribute('aria-pressed', 'true')
            expect(field).to_have_value(edited)
            sample(page)
        expect(page.locator('#btn-run')).to_be_visible()
        assert not errors, errors
        print('Logitech stick, POV, trigger and thumb navigated dispatch, edits and both dialogs')
    finally:
        browser.close()
