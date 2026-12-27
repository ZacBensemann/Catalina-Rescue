"""Compare the same high-detail flights on two local builds. Pass a new output folder."""
from datetime import timedelta
from pathlib import Path
import argparse
import re
from playwright.sync_api import expect, sync_playwright
from crash_gallery import hosted
from flight_menu import choose_sortie
from history_capture import START, SEED
from queenstown import graphics_error, verify_image


def flight(browser, url, target, folder):
    page = browser.new_page(viewport=dict(width=1440, height=900), device_scale_factor=1)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('console', lambda msg: errors.append(msg.text[:400]) if graphics_error.search(msg.text) else None)
    page.add_init_script(SEED + "Object.defineProperty(navigator,'getGamepads',{value:()=>[]});")
    page.clock.install(time=START)
    page.clock.pause_at(START + timedelta(minutes=1))
    page.goto(url)
    page.clock.run_for(512)
    page.click('#flight-settings-open')
    panel = page.locator('#flight-settings')
    for key, value in [('controls','keyboard'), ('view','chase'), ('preset','high'),
                       ('resolution','full'), ('detail','1'), ('weather','golden_clear'), ('timeRate','0')]:
        panel.locator(f'[name={key}]').select_option(value)
    panel.locator('[name=minutes]').fill('840')
    panel.locator('[name=windSpeed]').press('Home')
    panel.locator('button[type=submit]').click()
    nz = dict(milford='falls', queenstown='air', wanaka='hawea', tasman='abel')
    choose_sortie(page, target if target in nz else 'canyon' if target=='rift' else 'free')
    if target in nz:
        page.select_option('#nz-plane','cessna')
        page.select_option('#nz-start',nz[target])
    else:
        page.select_option('#pacific-map',target)
        if target!='rift': page.select_option('#pacific-plane','corsair')
        if target=='rift':
            page.select_option('#canyon-direction','forward')
    page.clock.run_for(880)
    expect(page.locator('#lobby-root.scene-ready')).to_be_visible()
    page.mouse.move(1439,899)
    page.screenshot(path=folder/(target+'-menu.jpg'), quality=95)
    page.click('#btn-run')
    expect(page.locator('#lobby-root[inert], #hud-root:not(.hidden)')).to_have_count(1)
    if page.locator('#lobby-root[inert]').count():
        page.clock.fast_forward(1380)
    expect(page.locator('#hud-root')).not_to_have_class(re.compile(r'\bhidden\b'))
    page.clock.run_for(1104)
    expect(page.locator('#btn-hud-cam')).to_be_visible()
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    frame = page.screenshot(path=folder/(target+'.jpg'), quality=97)
    print(target, verify_image(page, frame), errors, flush=True)
    assert not errors, errors
    page.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path)
    parser.add_argument('--maps',nargs='+',default=['lagoon','rift','coral','tasman','milford','queenstown','wanaka'])
    args=parser.parse_args()
    args.folder.mkdir(parents=True,exist_ok=True)
    expect.set_options(timeout=30000)
    with hosted() as url, sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',args=['--mute-audio','--enable-gpu','--use-angle=d3d11'])
        for target in args.maps:
            flight(browser,url,target,args.folder)
        browser.close()
