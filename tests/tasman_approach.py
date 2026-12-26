"""Two real Edge pilots fly a guided 2 km water approach on the hosted loopback relay."""
from pathlib import Path
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright

from hosted_loadout import url


def check(browser):
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    host = browser.new_page(viewport=dict(width=1024, height=720))
    wing = browser.new_page(viewport=dict(width=1440, height=900))
    errors = []
    for page in (host, wing):
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda msg: errors.append(msg.text) if 'Shader Error' in msg.text else None)
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")

    raft = host.locator('#tasman-rescue')
    signal = host.locator('#raft-signal')
    pilot = wing.locator('#tasman-pilot')
    assist = wing.locator('#tasman-assist')
    glide = wing.locator('#tasman-glide')

    def capture(page, name):
        page.screenshot(path=shots / f'tasman-approach-{name}.jpg', quality=96, scale='css')

    def phase(name, timeout=60000):
        expect(raft).to_have_attribute('data-phase', name, timeout=timeout)
        expect(raft).to_have_attribute('data-rescuer', 'pilot')
        expect(pilot).to_have_attribute('data-phase', name)
        print(name, pilot.evaluate('panel => ({...panel.dataset})'), flush=True)

    def milestone(name):
        # Observe only the visible pilot's HUD. Wait for distance and contact,
        # never a frame count or a synthetic aircraft pose.
        data = wing.wait_for_function("""stage => {
            const end=document.querySelector('#hud-end-modal:not(.hidden) #end-title');
            if (end) return {failed:true,title:end.textContent};
            const p=document.querySelector('#tasman-pilot')?.dataset;
            if (!p) return false;
            if (p.phase==='lost') return {...p,failed:true};
            if (stage==='glide' && +p.distance<=1200 && p.wet==='false') return {...p};
            if (stage==='water' && p.wet==='true') return {...p};
            if (stage==='boarding' && p.phase==='pickup' && +p.hold>=.3 &&
                +p.distance<=60 && +p.speed<=23.4 && p.wet==='true') return {...p};
        }""", arg=name, timeout=240000).json_value()
        print(name, data, flush=True)
        assert not data.get('failed'), data
        return data

    try:
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        wing.goto(url + '/?crew=1&code=' + code.inner_text())
        wing.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.bring_to_front()
        host.click('#link-back')
        group = host.locator('#group-multi')
        if group.get_attribute('aria-expanded') != 'true':
            group.click()
        host.click('#list-multi [data-mode-choice=coop-tasman]')
        host.select_option('#nz-start', 'rescue')
        host.select_option('#nz-rescue-start', 'air')
        expect(host.locator('#nz-plane')).to_have_value('catalina')
        host.click('#btn-run')
        phase('signal', timeout=120000)
        expect(pilot).to_have_attribute('data-wet', 'false')
        initial = float(pilot.get_attribute('data-distance'))
        altitude = float(pilot.get_attribute('data-altitude'))
        assert 1600 < initial <= 2050 and altitude > 60, (initial, altitude)
        signal.click()
        phase('approach')
        wing.bring_to_front()
        expect(assist).to_have_attribute('aria-pressed', 'false')
        # Exercise both the mapped control and the button without moving
        # the simulated aircraft or injecting an approach pose.
        wing.keyboard.press('b')
        expect(assist).to_have_attribute('aria-pressed', 'true')
        wing.keyboard.press('b')
        expect(assist).to_have_attribute('aria-pressed', 'false')
        assist.click()
        wing.mouse.move(720, 450)
        expect(assist).to_have_attribute('aria-pressed', 'true')

        wing.keyboard.press('v')
        wing.wait_for_timeout(800)
        capture(wing, 'cockpit')
        for _ in range(4): wing.keyboard.press('v')
        final = milestone('glide')
        assert 0 < float(final['altitude']) < altitude, final
        expect(glide).to_be_visible()
        expect(assist).to_have_attribute('aria-pressed', 'true')
        capture(wing, 'glide')
        wet = milestone('water')
        assert float(wet['distance']) < float(final['distance']), wet
        capture(wing, 'touchdown')
        expect(glide).to_be_hidden()
        phase('flare', timeout=240000)
        host.bring_to_front()
        expect(signal).to_contain_text('Fire flare')
        capture(host, 'flare')
        started = monotonic()
        signal.click()
        phase('pickup')
        wing.bring_to_front()
        milestone('boarding')
        capture(wing, 'boarding')
        capture(host, 'receiving')
        phase('saved')
        assert float(pilot.get_attribute('data-hold')) == 3
        assert monotonic() - started >= 2.5, 'Pickup skipped the hold'
        for page in (host, wing):
            expect(page.locator('#hud-end-modal')).to_be_visible()
            expect(page.locator('#end-title')).to_have_text('Crew rescued')
        assert not errors, errors
        print('Assisted airborne Catalina landed, taxied and collected the signalling pilot.')
    except Exception:
        print('Approach diagnostics:', errors, pilot.evaluate_all('rows => rows.map(p => ({...p.dataset}))'),
              raft.all_text_contents(), flush=True)
        capture(host, 'host-failure')
        capture(wing, 'wing-failure')
        raise
    finally:
        wing.close()
        host.close()


if __name__ == '__main__':
    expect.set_options(timeout=60000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
