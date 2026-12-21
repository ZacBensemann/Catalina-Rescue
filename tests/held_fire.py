"""Verify held triggers in two real offline arena launches via hosted.py --only held_fire."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
expect.set_options(timeout=30000)


def hold(page, *buttons):
    page.evaluate("""async indices => {
        window.pad.buttons.forEach((button,index) => {
            button.pressed=indices.includes(index);
            button.value=Number(button.pressed);
        });
        for(let i=0;i<3;i++) await new Promise(requestAnimationFrame);
    }""", list(buttons))


def check_fire(page, expected):
    expect(page.locator('#hud-reticle.combat-sight')).to_be_visible()
    # Let the previous shot finish its cooldown after releasing or resuming.
    expect(page.locator('#hud-reticle.is-firing')).to_have_count(int(expected), timeout=5000)
    states = page.evaluate("""async () => {
        const frames=[];
        for(let i=0;i<12;i++){
            await new Promise(requestAnimationFrame);
            const sight=document.querySelector('#hud-reticle.combat-sight');
            frames.push(sight?.classList.contains('is-firing'));
        }
        return frames;
    }""")
    assert states == [expected] * len(states), states


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors, sockets = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('websocket', lambda socket: sockets.append(socket.url))
        page.add_init_script("""
            window.pad={id:'Xbox Wireless Controller',index:0,connected:true,mapping:'standard',
                axes:[0,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
            Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad]});
        """)
        page.goto(url)
        choose_sortie(page, 'dogfight')
        page.context.set_offline(True)
        page.select_option('#fight-rules', 'arena')
        page.select_option('#bot-enemies', '15')
        page.select_option('#enemy-skill', 'cadet')
        page.click('#btn-run')
        roster = page.locator('#arena-scores tbody tr')
        expect(roster).to_have_count(16)
        check_fire(page, False)
        hold(page, 2)  # X fires continuously.
        check_fire(page, True)
        page.click('#btn-hud-lobby')
        page.click('#btn-finish-flight')
        expect(page.locator('.resume-note')).to_be_hidden()

        # Keep X depressed through the entire menu and relaunch with Start.
        hold(page, 2)
        hold(page, 2, 9)
        expect(page.locator('#hud-alt')).to_be_visible()
        expect(roster).to_have_count(16)
        check_fire(page, False)
        hold(page, 2)
        check_fire(page, False)
        hold(page)
        hold(page, 2)
        check_fire(page, True)
        page.click('#btn-hud-lobby')
        page.click('.resume-note')
        check_fire(page, False)
        hold(page)

        # Playwright sends repeat=true on the second down before keyup.
        page.keyboard.down('Space')
        check_fire(page, True)
        page.click('#btn-hud-lobby')
        page.click('.resume-note')
        page.keyboard.down('Space')
        check_fire(page, False)
        page.keyboard.up('Space')
        page.keyboard.down('Space')
        check_fire(page, True)
        page.keyboard.up('Space')
        check_fire(page, False)
        assert not errors, errors
        assert not sockets, sockets
        print('16-plane relaunch, held X and Start, pause, repeat Space and sustained fire passed')
    finally:
        browser.close()
