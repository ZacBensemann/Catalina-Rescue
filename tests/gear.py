"""Exercise the built Spitfire HUD using a touch viewport and keyboard."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright, expect
from flight_menu import choose_sortie

with ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="dist")) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = p.chromium.launch(channel="msedge", args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport=dict(width=844, height=390), has_touch=True, is_mobile=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    choose_sortie(page, 'tasman')
    page.select_option("#nz-plane", "spitfire")
    page.select_option("#nz-start", "abel")
    page.click("#btn-run")
    gear = page.locator("#btn-hud-gear")
    def check(state):
        expect(gear).to_have_attribute("data-state", state, timeout=45000)
        print("Gear", state, flush=True)

    check("UP")
    page.keyboard.press("g")
    check("DOWN")
    gear.tap()
    check("UP")
    page.set_viewport_size(dict(width=360, height=740))
    expect(gear).to_be_in_viewport(ratio=1)
    expect(page.locator("#btn-hud-lobby")).to_be_in_viewport(ratio=1)
    assert not errors, errors
    browser.close()
    server.shutdown()
