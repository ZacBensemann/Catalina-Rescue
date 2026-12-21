"""Open a flight through the same categories used by pilots."""
from playwright.sync_api import expect


def choose_sortie(page, mode, touch=False):
    press = page.tap if touch else page.click
    group = 'free' if mode in ('free', 'tasman') else 'solo'
    press(f'[data-mode-group="{group}"]')
    choice = 'bots' if mode == 'dogfight' else mode
    selector = f'[data-mode-choice="{choice}"]'
    page.locator(selector).scroll_into_view_if_needed()
    expect(page.locator(selector)).to_be_in_viewport(ratio=.95)
    press(selector)
