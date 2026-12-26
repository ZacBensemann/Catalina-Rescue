"""Fly a full peaceful pickup using the game's AI seats and inspect the award."""
import os
import sys
from playwright.sync_api import sync_playwright, expect
from flight_menu import choose_sortie

url = os.environ['GAME_URL']
expect.set_options(timeout=35000)
with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader','--mute-audio'])
    page = browser.new_page(viewport={'width':1280,'height':720})
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto(url)
    choose_sortie(page,'custom')
    for role in ('pilot','ops'):
        page.select_option('[data-role='+role+']','ai')
    page.select_option('#sel-weather','golden_clear')
    for field in ('fighters','gunboats','rescues','mines'):
        page.locator('#rng-'+field).press('Home')
    armed='--armed' in sys.argv
    if armed:
        page.select_option('#sel-diff','veteran')
        page.locator('#rng-gunboats').press('ArrowRight')
        page.locator('#rng-rescues').press('ArrowRight')
        expect(page.locator('#rng-rescues')).to_have_value('2')
    page.click('#btn-launch')
    expect(page.locator('#mission-act[data-act="1"]')).to_be_visible()
    if armed:
        expect(page.locator('#mission-act[data-act="2"]')).to_be_visible(timeout=110000)
        expect(page.locator('#mission-act-notice')).to_contain_text('reinforcement')
        page.screenshot(path='screenshots/rescue-under-fire.jpg')
        print('Veteran Act II',page.locator('#mission-act').inner_text())
        assert not errors,errors
        browser.close()
        sys.exit(0)
    expect(page.locator('#mission-act[data-act="3"]')).to_be_visible(timeout=130000)
    page.screenshot(path='screenshots/rescue-homebound.jpg')
    expect(page.locator('#end-title')).to_contain_text('ACCOMPLISHED',timeout=135000)
    report=page.locator('#sortie-report')
    expect(report.locator('[data-medal=lifesaver]')).to_be_visible()
    expect(report.locator('[data-medal=dfc]')).to_have_count(0)
    page.screenshot(path='screenshots/rescue-medals.jpg')
    report.locator('summary').click()
    expect(report).to_contain_text('Pacific Lifesaver')
    print(report.inner_text())
    page.screenshot(path='screenshots/rescue-breakdown.jpg')
    report.locator('summary').click()
    page.click('#btn-end-restart')
    expect(report).to_be_hidden()
    assert not errors,errors
    browser.close()
