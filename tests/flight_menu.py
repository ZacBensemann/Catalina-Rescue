"""Open a flight through the same categories used by pilots."""
from playwright.sync_api import expect


def choose_sortie(page, mode, touch=False):
    press = page.tap if touch else page.click
    if page.locator('#pause-screen').is_visible():
        press('#pause-setup')
    group = 'solo'
    choice = 'bots' if mode == 'dogfight' else mode
    if mode in ('free', 'dogfight') and page.locator('#flight-squad.online').count():
        group = 'multi'
        choice = 'formation' if mode == 'free' else 'coop'
    if mode in ('queenstown','wanaka','milford','alpine','fjord') and page.locator('#flight-squad.online').count():
        group, choice = 'multi', 'coop-' + mode
    trigger = f'[data-mode-group="{group}"]'
    if page.locator(trigger).get_attribute('aria-expanded') != 'true':
        press(trigger)
    selector = f'[data-mode-choice="{choice}"]'
    page.locator(selector).scroll_into_view_if_needed()
    expect(page.locator(selector)).to_be_in_viewport(ratio=.95)
    press(selector)
