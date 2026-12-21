"""Run with Python Playwright, Edge, and Vite listening on port 8431."""
from pathlib import Path
from flight_menu import choose_sortie
from playwright.sync_api import sync_playwright

shots = Path("screenshots")
shots.mkdir(exist_ok=True)
errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport=dict(width=1200, height=720))
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text[:600]) if msg.type == "error" else None)
    page.goto("http://127.0.0.1:8431")
    choose_sortie(page, 'custom')
    page.select_option('[data-role=pilot]', 'ai')
    for slider in ['fighters','gunboats','mines','rescues']:
        page.locator('#rng-' + slider).press('Home')
    page.click('#btn-launch')
    for _ in range(8):
        page.wait_for_timeout(2200)
        print(page.locator('#hud-mission-pill').text_content(),page.locator('#hud-speed').text_content(),page.locator('#hud-alt').text_content(),page.locator('#hud-ops-status').text_content(),errors)
        if 'EXTRACT' in page.locator('#hud-mission-pill').text_content(): break
    page.screenshot(path=shots/'ai-pass.jpg')
    page.wait_for_function("document.querySelector('#hud-mission-pill').textContent.includes('EXTRACT')",timeout=60000)
    print('AI rescued survivor')
    page.screenshot(path=shots/'ai-return.jpg')
    page.wait_for_selector('#btn-end-lobby:visible',timeout=70000)
    result=page.locator('#end-title').text_content()
    print(result,page.locator('#end-summary').text_content())
    assert 'ACCOMPLISHED' in result
    assert not errors, errors
    browser.close()
