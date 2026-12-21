"""Run with Python Playwright, Edge, and Vite listening on port 8431."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
from flight_menu import choose_sortie

shots = Path("screenshots")
shots.mkdir(exist_ok=True)
errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport=dict(width=1200, height=720))
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda msg: errors.append(msg.text[:600]) if msg.type == "error" else None)
    page.goto(os.getenv("GAME_URL","http://127.0.0.1:8431"))
    for mode, label in [("run","ORANGE SMOKE"), ("dogfight","ISLAND FURY"), ("free","FREE FLIGHT"), ("circuit","LAGOON CIRCUIT")]:
        choose_sortie(page, mode)
        if mode == "run":
            page.screenshot(path=shots / "modes.jpg")
        page.click("#btn-run")
        page.wait_for_function("label => document.querySelector('#hud-mission-pill').textContent.includes(label)",arg=label)
        assert "CHASE" in page.locator("#btn-hud-cam").text_content()
        if mode == "run":
            page.keyboard.press("b")  # opt in to assisted final
        if mode == "free":
            page.keyboard.down("a")
        page.wait_for_timeout(3200 if mode != "free" else 3650)
        page.screenshot(path=shots / (mode + ".jpg"))
        print(mode, page.locator("#hud-mission-pill").text_content())
        if mode == "run":
            page.keyboard.press("v")
            page.wait_for_timeout(4500)
            page.screenshot(path=shots / "deck.jpg")
            page.keyboard.press("v")
            page.wait_for_function("document.querySelector('#run-guide').textContent.includes('RETURN TO TENDER')", timeout=60000)
            print("Survivor aboard")
        if mode == "circuit":
            page.wait_for_function("document.querySelector('#run-guide').textContent.includes('GATE 2/')",timeout=30000)
            print("Circuit gate one passed")
        if mode == "free":
            page.keyboard.up("a")
        if page.locator("#btn-end-lobby").is_visible():
            page.click("#btn-end-lobby")
        else:
            page.keyboard.press("Escape")
        assert not errors, errors
    browser.close()
