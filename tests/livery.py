"""Check the solo paint selector and visible rescue paint via hosted.py --only livery."""
from base64 import b64encode
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via the isolated local game server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def open_paint(page, active):
    page.click('#btn-pilot-log')
    page.click('#pilot-log-paint summary')
    expect(page.locator('#pilot-log-current')).to_contain_text(active.capitalize())
    expect(page.locator(f'button[data-livery="{active}"]')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('button[data-livery][aria-pressed=true]')).to_have_count(1)


def capture(page, aircraft, paint):
    page.goto(url)
    page.click('[data-sortie=free]')
    page.select_option('#pacific-plane', aircraft)
    page.click('#btn-run')
    expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
    page.mouse.move(640, 360)
    page.wait_for_timeout(900)
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    image = page.screenshot(path=shots / f'livery-{aircraft}-{paint}.jpg', quality=92)
    # Sample warm paint in the centre, excluding the map and corner HUD labels.
    return page.evaluate("""async src => {
        const img = new Image();
        img.src = 'data:image/jpeg;base64,' + src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 800;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, -240, -160);
        const pixels = ctx.getImageData(0, 0, 800, 480).data;
        let warm = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i] > 80 && pixels[i] > pixels[i+1]+38 && pixels[i+1] > pixels[i+2]+10) warm++;
        }
        return warm;
    }""", b64encode(image).decode('ascii'))


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader', '--mute-audio'])
    errors = []
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        page.on('pageerror', lambda error: errors.append(str(error)))
        models = ('mustang', 'mitchell', 'catalina')
        stock = {name: capture(page, name, 'stock') for name in models}
        page.goto(url)
        open_paint(page, 'stock')
        expect(page.locator('#pilot-log-xp')).to_have_text('0 XP')
        lagoon = page.locator('button[data-livery=lagoon]')
        expect(lagoon).to_be_disabled()
        expect(lagoon).to_contain_text('30')
        rescue = page.locator('button[data-livery=rescue]')
        rescue.click()
        expect(rescue).to_have_attribute('aria-pressed', 'true')
        page.reload()
        open_paint(page, 'rescue')
        expect(lagoon).to_be_disabled()
        rescue.scroll_into_view_if_needed()
        page.screenshot(path=shots / 'livery-selection.jpg')
        print('Rescue available at zero XP and retained after reload')
        for model in models:
            count = capture(page, model, 'rescue')
            print(model, 'orange pixels in stock and rescue', stock[model], count)
            assert count > stock[model] + 100, (model, 'no visible rescue paint')
        # Advance the local logbook to the Pilot boundary in this browser only.
        for seconds in (299, 300):
            page.evaluate("""seconds => localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
                aircraft:'Mustang', mode:'Free Flight', at:Date.now(), result:'Victory',
                score:0, seconds, kills:0, assists:0, deaths:0, rescued:0
            }]))""", seconds)
            page.goto(url)
            open_paint(page, 'rescue')
            expect(page.locator('#pilot-log-xp')).to_have_text(f'{seconds // 10} XP')
            if seconds == 299:
                expect(lagoon).to_be_disabled()
            else:
                expect(lagoon).to_be_enabled()
                lagoon.click()
                expect(lagoon).to_have_attribute('aria-pressed', 'true')
                expect(page.locator('button[data-livery=night]')).to_be_disabled()
        assert not errors, errors
        print('Lagoon unlocks at exactly 30 XP')
    finally:
        browser.close()
