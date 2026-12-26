"""Launch cooperative nature flights on one loopback relay using two players."""
import json
import re
from playwright.sync_api import expect, sync_playwright
from hosted_loadout import pilot


def pair(browser):
    errors = []
    host = pilot(browser, 'Harbour', errors, hosting=True)
    host.click('#link-host')
    code = host.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    room = code.inner_text()
    guest = pilot(browser, 'Tanker', errors)
    flights = []

    def watch(frame):
        msg = json.loads(frame)
        if msg['t'] == 'snap' and msg.get('x', {}).get('flightId'):
            flights.append(msg['x'])

    # The guest may already be connected to the lobby. A fresh listener on
    # the host's established socket is not needed to verify the local gauges.
    guest.on('websocket', lambda ws: ws.on('framereceived', watch))
    guest.fill('#link-code', room)
    guest.click('#link-join')
    guest.click('[data-station=wingman]')
    expect(host.locator('#link-count')).to_have_text('2 / 2 READY')

    for mode in ['fire', 'tag', 'volcano']:
        flights.clear()
        host.click(f'#list-multi [data-mode-choice="coop-{mode}"]')
        if mode!='volcano':
            host.select_option('#nature-difficulty', 'cadet')
            host.select_option('#nature-cloud', '700')
        guest.click('#link-back')
        if mode!='volcano':
            expect(guest.locator('#nature-cloud')).to_have_value('700')
            expect(guest.locator('#nature-cloud')).to_be_disabled()
        host.click('#btn-run')
        hud={'fire':'#nature-hud','tag':'#air-tag','volcano':'#evac-hud'}[mode]
        for page in (host,guest):
            expect(page.locator(hud)).to_be_visible(timeout=45000)
        if mode=='fire':
            expect(guest.locator('#nature-hud div').first).to_have_text(host.locator('#nature-hud div').first.inner_text())
            for page in (host,guest):
                expect(page.locator('#fire-litres')).to_have_text('2000 L')
            guest.wait_for_timeout(600)
            guest.keyboard.down('Space')
            guest.wait_for_timeout(300)
            guest.keyboard.up('Space')
            expect(guest.locator('#fire-litres')).to_have_text('0 L')
            expect(host.locator('#fire-litres')).to_have_text('2000 L')
            guest.wait_for_timeout(750)
            assert any(f.get('fire',{}).get('drops') for f in flights), 'Guest release did not reach the lead'
        if mode=='tag':
            for page in (host,guest):
                expect(page.locator(hud)).not_to_contain_text('Waiting for another pilot')
            guest.wait_for_timeout(1200)
            assert any(len(f.get('airTag',{}).get('rows',[]))==2 for f in flights)
        if mode=='volcano':
            expect(guest.locator('#evac-site')).to_have_text(host.locator('#evac-site').inner_text())
            expect(guest.locator('#evac-aboard')).to_contain_text('team')
            assert any('evac' in f for f in flights)
        for page,seat in ((host,'host'),(guest,'guest')):
            print(mode,seat,page.locator(hud).inner_text().replace('\n',' / '),flush=True)
            mission=page.locator(hud).bounding_box()
            voice=page.locator('#voice-chat').bounding_box()
            if voice and mission:
                assert (voice['y']+voice['height']<=mission['y'] or
                        voice['x']+voice['width']<=mission['x'] or
                        mission['x']+mission['width']<=voice['x']), (voice,mission)
            page.screenshot(path=f'screenshots/nature-{mode}-{seat}.jpg')
        host.click('#btn-hud-lobby')
        host.click('#pause-end-match')
        for page in (host,guest):
            expect(page.locator('#crew-link.room-docked[open]')).to_be_visible()
            expect(page.locator('#link-room-code')).to_have_text(room)
        assert not errors,errors
        print(mode,'both pilots returned to original lobby',len(flights),'wire frames',flush=True)


if __name__=='__main__':
    expect.set_options(timeout=15000)
    with sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader','--mute-audio',
            '--disable-renderer-backgrounding','--disable-background-timer-throttling'])
        try:
            pair(browser)
        except Exception:
            for i,context in enumerate(browser.contexts):
                for page in context.pages:
                    page.screenshot(path=f'screenshots/nature-pair-failure-{i}.jpg')
            raise
        finally:
            browser.close()
