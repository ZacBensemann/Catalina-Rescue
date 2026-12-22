"""After npm run build, run python tests/arena_scores_mobile.py (Edge touch emulation)."""
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


root = Path(__file__).resolve().parents[1]
hud = (root / 'src/ui/HudUI.ts').read_text(encoding='utf-8')
markup = hud[hud.index('<section id="arena-panel"'):hud.index('<div id="blister-hint"')]
markup = markup.replace("${careerStrip('arena-career')}", '')

with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge')
    page = browser.new_page(viewport=dict(width=740, height=360), has_touch=True, is_mobile=True)
    page.set_content(f'''<html class="touch-flight"><meta name="viewport" content="width=device-width">
        <div id="hud-root">{markup}</div></html>''')
    for bundle in ('index', 'startGame'):
        css, = (root / 'dist/assets').glob(f'{bundle}-*.css')
        page.add_style_tag(path=css)

    # A full team leaderboard with long callsigns and five-digit point totals.
    page.evaluate("""() => {
      document.querySelector('#arena-panel').hidden = false;
      document.querySelectorAll('#arena-scores th').forEach(th => th.hidden = false);
      const body = document.querySelector('#arena-scores tbody');
      for (let i = 1; i <= 16; ++i) {
        const row = body.insertRow();
        for (const text of [i, 'HurricaneLeader', 19, 12, 19500, 2, 'Blue'])
          row.insertCell().textContent = text;
      }
    }""")
    rankings = page.locator('#arena-list')
    expect(rankings).to_be_visible()
    assert rankings.evaluate('el => el.scrollWidth > el.clientWidth')
    box = rankings.bounding_box()
    session = page.context.new_cdp_session(page)
    for dx in range(20, 201, 20):
        point = dict(x=box['x'] + box['width'] - dx, y=box['y'] + box['height']/2)
        session.send('Input.dispatchTouchEvent', dict(
            type='touchStart' if dx == 20 else 'touchMove', touchPoints=[point]))
    session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
    expect(page.locator('#arena-scores th:last-child')).to_be_in_viewport(ratio=.99)

    # A host who needs a new opponent sees a notice alongside both actions.
    page.set_viewport_size(dict(width=320, height=640))
    page.evaluate("""() => {
      document.querySelector('#arena-results').hidden = false;
      document.querySelector('#arena-vote').before(document.querySelector('#arena-panel'));
      document.querySelector('#arena-rematch').hidden = false;
      document.querySelector('#arena-waiting').textContent =
        'Invite a wingman or add an enemy bot in the lobby.';
    }""")
    for selector in ('#arena-waiting', '#arena-rematch', '#arena-lobby'):
        expect(page.locator(selector)).to_be_in_viewport(ratio=.99)
    assert page.locator('#arena-results footer').evaluate(
        'el => el.scrollWidth <= el.clientWidth && el.firstElementChild.offsetTop < el.lastElementChild.offsetTop')
    browser.close()
    print('Team scores swipe and narrow rematch footer passed')
