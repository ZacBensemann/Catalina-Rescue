"""Run with tests/hosted.py --only livery_touch on an isolated local server."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=20000)


def check_preview(page, paint, status, equipped):
    panel = page.locator('#pilot-log-preview')
    expect(panel).to_have_attribute('data-preview', paint)
    expect(panel.locator('svg.paint-preview')).to_be_visible()
    caption = page.locator('#pilot-log-caption')
    expect(caption).to_contain_text(paint.capitalize())
    expect(caption).to_contain_text(status)
    expect(page.locator('button[data-livery][aria-pressed=true]')).to_have_attribute('data-livery', equipped)
    expect(page.locator('#pilot-log-current')).to_contain_text(equipped.capitalize())


def check_touch(page, size):
    page.goto(url)
    page.tap('#btn-pilot-log')
    page.tap('#pilot-log-paint summary')
    check_preview(page, 'stock', 'Selected', 'stock')
    page.tap('button[data-livery=rescue]')
    check_preview(page, 'rescue', 'Selected', 'rescue')
    page.locator('#pilot-log-viewer').scroll_into_view_if_needed()
    for paint, status in [('lagoon', '30 XP'), ('night', '120 XP'), ('stock', 'Available')]:
        page.tap('#pilot-log-next-paint')
        check_preview(page, paint, status, 'rescue')
        if paint != 'stock':
            expect(page.locator(f'button[data-livery={paint}]')).to_be_disabled()
    page.tap('#pilot-log-prev')
    check_preview(page, 'night', '120 XP', 'rescue')
    for selector in ('#pilot-log-preview svg', '#pilot-log-caption', '#pilot-log-prev', '#pilot-log-next-paint'):
        expect(page.locator(selector)).to_be_in_viewport(ratio=0.98)
    scroll = page.locator('#pilot-log-scroll')
    assert scroll.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), f'Horizontal overflow at {size}'
    page.screenshot(path=shots / f'livery-touch-{size}.jpg')
    page.tap('#pilot-log-close')
    expect(page.locator('#pilot-log')).to_be_hidden()
    page.reload()
    page.tap('#btn-pilot-log')
    page.tap('#pilot-log-paint summary')
    check_preview(page, 'rescue', 'Selected', 'rescue')
    page.tap('#pilot-log-close')
    print(f'{size} touch preview wrapped both ways and retained Rescue through reload')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    errors = []
    try:
        for width, height in [(320, 568), (915, 360)]:
            page = browser.new_page(viewport=dict(width=width, height=height),
                                    device_scale_factor=2, has_touch=True, is_mobile=True)
            page.on('pageerror', lambda error: errors.append(str(error)))
            check_touch(page, f'{width}x{height}')
            page.close()
        assert not errors, errors
    finally:
        browser.close()
