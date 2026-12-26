"""One aircraft, two remote crew members, one grade and distinct callouts."""
import os,sys,re
from playwright.sync_api import sync_playwright,expect
url='https://mayday-pacific.fly.dev' if '--live' in sys.argv else os.environ['GAME_URL']
expect.set_options(timeout=45000)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
    try:
        host,gun,ops=[browser.new_page(viewport={'width':1280,'height':720}) for _ in range(3)]
        errors=[]
        for page in (host,gun,ops):
            page.on('pageerror',lambda e:errors.append(str(e)))
        host.goto(url+'/?host=1')
        code=host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        expect(host.locator('#link-access')).to_contain_text('Private')
        for page,role in [(gun,'gunner'),(ops,'ops')]:
            page.goto(url+'/?crew=1&code='+code.inner_text())
            page.click('[data-station='+role+']')
        expect(host.locator('#link-count')).to_have_text('3 / 3 READY')
        host.bring_to_front()
        host.click('#link-back')
        if host.locator('#group-multi').get_attribute('aria-expanded')!='true':
            host.click('#group-multi')
        host.click('#list-multi [data-mode-choice=coop-custom]')
        host.select_option('[data-role=pilot]','keyboard')
        for field in ['fighters','mines','gunboats','rescues']:
            host.locator('#rng-'+field).press('Home')
        expect(gun.locator('#link-plan')).to_contain_text('1 to rescue')
        gun.click('#link-back')
        expect(gun.locator('#crew-custom-plan')).to_be_visible()
        expect(gun.locator('#crew-custom-plan')).to_contain_text('1 to rescue')
        expect(gun.locator('#match-fields select:visible')).to_have_count(0)
        host.bring_to_front()
        host.click('#btn-launch')
        expect(host.locator('#mission-act')).to_be_visible()
        for page in (gun,ops):
            expect(page.locator('#link-sortie')).to_contain_text('ACT I')
        host.keyboard.down('w')
        expect(host.locator('#duel-fate')).to_contain_text('IMPACT')
        host.keyboard.up('w')
        expect(host.locator('#sortie-grade')).to_have_text('C')
        for page,role in [(gun,'Gunner'),(ops,'Ops')]:
            result=page.locator('#link-result')
            expect(result).to_be_visible(timeout=6000)
            expect(result).to_contain_text('Grade C')
            expect(result).to_contain_text(role)
            print(result.inner_text(),flush=True)
        assert not errors,errors
    except Exception:
        for page,name in [(host,'host'),(gun,'gun'),(ops,'ops')]:
            page.screenshot(path='screenshots/director-failed-'+name+'.jpg')
        print(errors)
        raise
    finally:
        browser.close()
