"""Lose a real local arena aircraft, change kit, and keep the pilot's standings."""
import os
from pathlib import Path
import re
from time import monotonic

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only respawn_kit')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def dive(page):
    # Estimate vertical speed from the displayed altimeter over a quarter
    # second of flight, accounting for the game's 50 ms render-step ceiling.
    # Pulse pitch to avoid looping back up from the high arena start.
    page.mouse.move(640, 360)
    page.keyboard.down('w')
    held = True
    try:
        deadline = monotonic() + 75
        while monotonic() < deadline:
            rate = page.evaluate("""async () => {
                const kit = document.querySelector('#respawn-kit');
                const altitude = () => parseFloat(document.querySelector('#hud-alt').textContent);
                const start = altitude();
                let elapsed = 0, prev = performance.now();
                while (elapsed < 250) {
                    const now = await new Promise(requestAnimationFrame);
                    if (!kit.hidden) return null;
                    elapsed += Math.min(50,Math.max(0,now-prev));
                    prev = now;
                }
                return (altitude()-start)*1000/elapsed;
            }""")
            if rate is None:
                return
            if held and rate < -50:
                page.keyboard.up('w')
                held = False
            elif not held and rate > -35:
                page.keyboard.down('w')
                held = True
        raise AssertionError('No respawn picker after diving toward the sea')
    finally:
        page.keyboard.up('w')


def check_dpad(page):
    # Hot-plug during the countdown, after the keyboard dive. Drive the actual
    # browser polling path and read the two labels after every direction.
    choices = page.evaluate("""async () => {
        const pad = {id:'Xbox Wireless Controller',index:0,connected:true,
            mapping:'standard',axes:[0,0,0,0],
            buttons:Array.from({length:17},()=>({value:0,pressed:false}))};
        window.kitPad=pad;
        Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
        const read = () => ['model','weapon'].map(name =>
            document.querySelector('#respawn-'+name).textContent);
        const sample = async (button, hold=0) => {
            pad.buttons.forEach((b,i)=>{b.pressed=i===button; b.value=Number(b.pressed);});
            const until=performance.now()+hold;
            for(let i=0; i<3 || performance.now()<until; i++)
                await new Promise(requestAnimationFrame);
        };
        const history=[];
        for(const button of [15,14,12,15,13]){
            // A pre-held direction on connection must wait for neutral.
            // Holding the subsequent Right longer than a menu repeat moves once.
            await sample(button, history.length===3 ? 550 : 0);
            history.push(read());
            await sample(null);
        }
        return history;
    }""")
    assert choices == [
        ['Corsair', '20 mm'], ['Catalina', '20 mm'], ['Catalina', 'Twin .50'],
        ['Corsair', 'Twin .50'], ['Corsair', '20 mm']
    ], choices


def check(page):
    errors, sockets = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda ws: sockets.append(ws.url))
    page.goto(url)
    choose_sortie(page, 'dogfight')
    page.context.set_offline(True)
    page.select_option('#fight-rules', 'arena')
    page.select_option('#bot-enemies', '1')
    page.select_option('#enemy-skill', 'cadet')
    page.click('#btn-run')
    kit = page.locator('#respawn-kit')
    active = page.locator('#arena-kit-current')
    own = page.locator('#arena-scores tr[aria-current=true]')
    expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
    expect(page.locator('#hud-alt')).to_be_visible()
    expect(active).to_contain_text(re.compile(r'Catalina.*Twin \.50'))
    expect(kit).to_be_hidden()
    expect(own.locator('td').nth(3)).to_have_text('0')
    dive(page)
    expect(kit).to_be_in_viewport(ratio=.98)
    launch = kit.locator('#kit-respawn')
    expect(launch).to_be_visible()
    expect(active).to_be_hidden()
    model = kit.locator('#respawn-model')
    weapon = kit.locator('#respawn-weapon')
    expect(model).to_have_text('Catalina')
    expect(weapon).to_have_text('Twin .50')
    kit.locator('[data-kit=model-next]').click()
    page.keyboard.press('8')
    expect(model).to_have_text('Corsair')
    expect(weapon).to_have_text('20 mm')
    check_dpad(page)
    expect(kit.locator('.kit-direction')).to_have_text(['← →','↑ ↓'])
    expect(kit.locator('.kit-direction').first).to_be_visible()
    expect(launch).to_be_enabled()
    expect(launch).to_contain_text('A / ×')
    expect(own.locator('td').nth(3)).to_have_text('1')
    # Kills, deaths and points must survive the airframe swap.
    score = own.locator('td').all_text_contents()[2:5]
    page.screenshot(path=shots / 'respawn-kit-pick.jpg', quality=90)
    page.evaluate('window.kitPad.connected=false')
    expect(kit.locator('.kit-direction').first).to_be_hidden()
    expect(kit.locator('.kit-picker kbd').first).to_be_visible()
    expect(launch).to_contain_text('Enter')
    page.keyboard.press('Enter')
    expect(kit).to_be_hidden()
    expect(active).to_contain_text(re.compile(r'Corsair.*20 mm'))
    expect(active).to_be_visible()
    expect(page.locator('#hud-alt')).to_be_visible()
    page.wait_for_function("parseFloat(document.querySelector('#hud-alt').textContent)>100")
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    expect(page.locator('#arena-results')).to_be_hidden()
    expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
    # Key shortcuts are restricted to the countdown.
    page.keyboard.press('7')
    page.keyboard.press('8')
    page.wait_for_timeout(350)
    expect(active).to_contain_text(re.compile(r'Corsair.*20 mm'))
    assert own.locator('td').all_text_contents()[2:5] == score, score
    page.screenshot(path=shots / 'respawn-kit-airborne.jpg', quality=90)
    assert not errors, errors
    assert not sockets, sockets
    print('Mouse, keyboard and D-pad chose Corsair and 20 mm. Preserved K/D/points:', score)


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader'])
    try:
        check(browser.new_page(viewport=dict(width=1280, height=720)))
    finally:
        browser.close()
