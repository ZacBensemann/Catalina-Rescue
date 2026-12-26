"""Check dispatch, map-specific rendering and chart selection against a built game."""
from pathlib import Path
from flight_menu import choose_sortie
from playwright.sync_api import sync_playwright,expect
import os

url=os.environ.get('GAME_URL','http://127.0.0.1:4173')
expect.set_options(timeout=30000)
Path('screenshots').mkdir(exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport=dict(width=960,height=600))
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.on('console',lambda msg:errors.append(msg.text[:350]) if 'Shader Error' in msg.text else None)
    page.goto(url)
    for mode in ('tasman',):
        choose_sortie(page, mode)
        expect(page.locator('#pacific-options')).to_be_hidden()
    backgrounds=set()
    highlands={'fjord':'Fjord Run','rift':'Rift Valley'}
    regions=['tasman','lagoon','coral','reach','spires',*highlands]
    for region in regions:
        if region!='tasman':
            choose_sortie(page, 'free')
            page.select_option('#pacific-map',region)
        expect(page.locator('#lobby-root')).to_have_attribute('data-map',region)
        if region in highlands:
            expect(page.locator('#pacific-map option:checked')).to_have_text(highlands[region])
            expect(page.locator('#pacific-options circle')).to_have_count(8)
        scene=page.locator('#dispatch-scene')
        expect(scene).to_have_attribute('data-map',region)
        backgrounds.add(scene.get_attribute('data-map'))
    assert len(backgrounds)==len(regions),backgrounds
    page.select_option('#pacific-plane','spitfire')
    page.click('#group-multi')
    page.click('#list-multi [data-mode-choice=duel]')
    expect(page.locator('#fight-rules')).to_have_value('duel')
    expect(page.locator('#pacific-plane')).to_be_disabled()
    expect(page.locator('#pacific-plane')).to_have_value('catalina')
    for mode,region in [('free','coral'),('run','spires'),('free','fjord'),('free','rift')]:
        choose_sortie(page, mode)
        page.select_option('#pacific-map',region)
        expect(page.locator('#pacific-options circle')).to_have_count(8)
        page.click('#btn-run')
        expect(page.locator('.flight-map-bar span').first).to_have_text(region.upper())
        if mode=='free':
            expect(page.locator('#run-guide')).to_contain_text(highlands.get(region,'Coral Crown').upper())
        if region in highlands:
            expect(page.locator('.flight-map-bar span').nth(1)).to_have_text('8 km')
        page.wait_for_timeout(1300)
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        page.screenshot(path='screenshots/map-'+region+'.jpg')
        assert not errors,errors
        page.click('#btn-hud-lobby')
    choose_sortie(page, 'free')
    page.select_option('#pacific-plane','spitfire')
    page.select_option('#naval-count','3')
    page.select_option('#pacific-map','reach')
    page.click('#btn-run')
    expect(page.locator('#btn-hud-gear')).to_be_visible()
    expect(page.locator('#btn-hud-bomb')).to_be_enabled()
    page.keyboard.down('z')
    expect(page.locator('#btn-hud-bomb')).to_be_disabled(timeout=5000)
    page.keyboard.up('z')
    expect(page.locator('#btn-hud-bomb')).to_be_enabled(timeout=45000)
    assert not errors,errors
    print('Spitfire, naval targets, keyboard bomb drop and reload passed')
    page.click('#btn-hud-lobby')
    choose_sortie(page, 'circuit')
    for region,title,count in [('reach','STORM CHASE',12),('spires','NEEDLE PASS',12),
                               ('coral','REEF RUN',14),('lagoon','LAGOON CIRCUIT',10),
                               ('fjord','NARROWS RUN',14),('rift','RIFT SLALOM',14)]:
        page.select_option('#pacific-map',region)
        expect(page.locator('#map-brief')).to_contain_text(str(count)+' gates')
        expect(page.locator('#pacific-options polyline')).to_have_count(1)
        assert page.locator('#pacific-options polyline').evaluate('line=>line.points.length')==count+1,region
        page.click('#btn-run')
        expect(page.locator('#hud-mission-pill')).to_contain_text(title)
        if region in highlands:
            expect(page.locator('.flight-map-bar span').first).to_have_text(region.upper())
            expect(page.locator('.flight-map-bar span').nth(1)).to_have_text('8 km')
        expect(page.locator('#run-guide')).to_contain_text('GATE 1/'+str(count))
        page.screenshot(path='screenshots/circuit-'+region+'.jpg')
        expect(page.locator('#run-guide')).to_contain_text('GATE 2/',timeout=55000)
        page.click('#btn-hud-lobby')
        page.click('#pause-setup')
        assert not errors,errors
    print('All circuit previews, labels and first gate crossings passed')
    print('Coral Crown, Fjord Run, Rift Valley and Twin Spires rendered with matching charts')
    browser.close()
