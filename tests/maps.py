"""Check dispatch, map-specific rendering and chart selection against a built game."""
from pathlib import Path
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
        page.click('[data-sortie='+mode+']')
        expect(page.locator('#pacific-options')).to_be_hidden()
    backgrounds=set()
    for region in ['tasman','lagoon','coral','reach','spires']:
        if region!='tasman':
            page.click('[data-sortie=free]')
            page.select_option('#pacific-map',region)
        expect(page.locator('#lobby-root')).to_have_attribute('data-map',region)
        backgrounds.add(page.locator('#lobby-root').evaluate('node=>getComputedStyle(node).backgroundImage'))
    assert len(backgrounds)==5
    page.select_option('#pacific-plane','spitfire')
    page.click('[data-sortie=dogfight]')
    page.select_option('#fight-rules','duel')
    expect(page.locator('#pacific-plane')).to_be_disabled()
    expect(page.locator('#pacific-plane')).to_have_value('catalina')
    for mode,region in [('free','coral'),('run','spires')]:
        page.click('[data-sortie='+mode+']')
        page.select_option('#pacific-map',region)
        expect(page.locator('#pacific-options circle')).to_have_count(8)
        page.click('#btn-run')
        expect(page.locator('.flight-map-bar span').first).to_have_text(region.upper())
        if mode=='free':
            expect(page.locator('#run-guide')).to_contain_text('CORAL CROWN')
        page.wait_for_timeout(1300)
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        page.screenshot(path='screenshots/map-'+region+'.jpg')
        assert not errors,errors
        page.click('#btn-hud-lobby')
    page.click('[data-sortie=free]')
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
    page.click('[data-sortie=circuit]')
    for region,title,count in [('reach','STORM CHASE',12),('spires','NEEDLE PASS',12),('coral','REEF RUN',14),('lagoon','LAGOON CIRCUIT',10)]:
        page.select_option('#pacific-map',region)
        expect(page.locator('#map-brief')).to_contain_text(str(count)+' gates')
        expect(page.locator('#pacific-options polyline')).to_have_count(1)
        page.click('#btn-run')
        expect(page.locator('#hud-mission-pill')).to_contain_text(title)
        expect(page.locator('#run-guide')).to_contain_text('GATE 1/'+str(count))
        page.screenshot(path='screenshots/circuit-'+region+'.jpg')
        expect(page.locator('#run-guide')).to_contain_text('GATE 2/',timeout=55000)
        page.click('#btn-hud-lobby')
        assert not errors,errors
    print('All circuit previews, labels and first gate crossings passed')
    print('Free Flight reef and Twin Spires rescue rendered with matching charts')
    browser.close()
