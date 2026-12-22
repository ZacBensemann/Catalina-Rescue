"""Edge solo launch and two-pilot Flag Run on a loopback GAME_URL."""
import os
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Flag Run fixtures require an isolated loopback listener')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)

# Both browsers take off normally. Only after seeing both poses, steer the
# guest's outbound position across the bases on the real relay. Never inject
# scores, inbound events, timing changes or UI state.
observe = """(() => {
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', event => {
        if (typeof event.data !== 'string') return;
        const msg = JSON.parse(event.data);
        if (msg.kind === 'arenaState') window.roundState = msg.data;
      });
    }
    send(data) {
      if (window.flyTo && typeof data === 'string') {
        const msg = JSON.parse(data);
        if (msg.kind === 'arenaPose') {
          const {x,z} = roundState.flags.bases[window.flyTo];
          msg.data.pose = [x,550,z,0,0,0,1,0,0,-72];
          data = JSON.stringify(msg);
        }
      }
      super.send(data);
    }
  };
})()"""

layout = """touch => {
  const items = ['#arena-panel', '#hud-reticle', '.flight-map', '#run-guide'];
  const issues = [];
  if (touch) {
    if (innerWidth !== 915 || innerHeight !== 360 || !navigator.maxTouchPoints)
      issues.push('Expected 915 × 360 touch landscape');
    items.push('#btn-hud-lock', '#btn-hud-rear', '#hud-speed', '#hud-alt', '#hud-thr');
  }
  const boxes = items.map(id => {
    const el = document.querySelector(id);
    if (!el.checkVisibility({visibilityProperty:true,opacityProperty:true})) issues.push(id+' hidden');
    return el.getBoundingClientRect();
  });
  boxes.forEach((b,i) => {
    if (b.width <= 0 || b.height <= 0 || b.x < -1 || b.y < -1 ||
        b.right > innerWidth+1 || b.bottom > innerHeight+1) issues.push(items[i]+' clipped');
    for (let j=0; j<i; j++) {
      const a = boxes[j];
      if (Math.min(a.right,b.right)-Math.max(a.left,b.left) > .5 &&
          Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top) > .5)
        issues.push(items[i]+' overlaps '+items[j]);
    }
  });
  return {issues,boxes};
}"""


def launch(page, guest=None):
    if guest:
        menu = page.locator('[data-mode-group=multi]')
        if menu.get_attribute('aria-expanded') != 'true':
            menu.click()
        page.click('[data-mode-choice=flags]')
    else:
        choose_sortie(page, 'solo-flags')
    expect(page.locator('#fight-rules')).to_have_value('teams')
    expect(page.locator('#team-limit')).to_have_value('flags')
    page.select_option('#pacific-map', 'coral')
    page.select_option('#bot-allies', '0')
    page.select_option('#bot-enemies', '0' if guest else '1')
    expect(page.locator('.dispatch-copy p')).to_contain_text(re.compile('enemy base.*3 captures.*5 minutes', re.S))
    if guest:
        expect(guest.locator('#link-plan')).to_contain_text(re.compile('Flag Run.*5 min'))
    page.click('#btn-run')


def hud(page, touch=False):
    expect(page.locator('#arena-scores tbody tr')).to_have_count(2)
    expect(page.locator('#arena-scores th:nth-child(5)')).to_have_text(re.compile(r'^CAP$', re.I))
    expect(page.locator('#arena-scores tbody td:nth-child(5)')).to_have_text(['0', '0'])
    expect(page.locator('#hud-mission-pill')).to_contain_text(re.compile('flag run', re.I))
    expect(page.locator('#arena-goal')).to_contain_text('3')
    expect(page.locator('#arena-clock')).to_be_visible()
    expect(page.locator('#arena-team-score')).to_contain_text(re.compile(r'RED 0.*BLUE 0', re.S))
    expect(page.locator('#arena-team-score')).to_have_attribute('aria-label','Flag captures')
    expect(page.locator('#run-guide')).to_contain_text(re.compile(r'TAKE (RED|BLUE) FLAG'))
    expect(page.locator('#hud-reticle.combat-sight')).to_be_visible()
    expect(page.locator('.flight-map canvas')).to_be_visible()
    if touch:
        for selector in ('#hud-speed', '#hud-alt', '#hud-thr'):
            expect(page.locator(selector)).to_have_text(re.compile(r'\d'))
    report = page.evaluate(layout, touch)
    assert not report['issues'], report


def solo(browser):
    page = browser.new_page(viewport=dict(width=1280, height=720))
    errors, sockets = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda ws: sockets.append(ws.url))
    try:
        page.goto(url)
        launch(page)
        hud(page)
        page.screenshot(path=shots / 'flag-run-solo.jpg')
        assert not errors and not sockets, (errors, sockets)
        print('Solo Flag Run launched with one bot and no relay', flush=True)
    finally:
        page.close()


def full_squadron(browser):
    """Optional real-time 8v8. No scripted flight path, clock changes or relay."""
    page = browser.new_page(viewport=dict(width=1280, height=720))
    failures = []
    page.on('pageerror', lambda error: failures.append(str(error)))
    page.on('websocket', lambda ws: failures.append(ws.url))
    try:
        page.goto(url)
        choose_sortie(page, 'solo-flags')
        for field, value in [('pacific-map','rift'), ('bot-enemies','8'), ('bot-allies','7'),
                             ('enemy-skill','ace'), ('ally-skill','ace')]:
            page.select_option('#'+field, value)
        page.click('#btn-run')
        rows = page.locator('#arena-scores tbody tr')
        expect(rows).to_have_count(16)
        results = page.locator('#arena-results')
        print('8v8 Flag Run under way', flush=True)
        expect(results).to_be_visible(timeout=420000)
        score = ' '.join(page.locator('#arena-team-score [data-team]').all_text_contents())
        captures = [int(n) for n in rows.locator('td:nth-child(5)').all_text_contents()]
        total = sum(map(int, re.findall(r'\d+', score)))
        assert not failures and len(captures) == 16 and sum(captures) == total, (score, captures, failures)
        assert captures == sorted(captures, reverse=True)
        print('Full squadron', score, 'captures', captures, flush=True)
        page.screenshot(path=shots / 'flag-run-full.jpg')
        page.click('#arena-rematch')
        expect(results).to_be_hidden()
        expect(rows.locator('td:nth-child(5)')).to_have_text(['0'] * 16)
        assert not failures, failures
        print('Rematch reset captures for every pilot', flush=True)
    finally:
        page.close()


def hosted(browser):
    host = browser.new_page(viewport=dict(width=1280, height=720))
    guest = browser.new_page(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True)
    pilots, errors = (host, guest), []
    try:
        for page in pilots:
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.add_init_script(observe)
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url + '/?crew=1&code=' + code.inner_text())
        guest.tap('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        launch(host, guest)
        for page in pilots:
            hud(page, touch=page is guest)
            page.wait_for_function("""() => window.roundState?.flags &&
              roundState.rows.length === 2 && roundState.rows.every(r=>!r.bot && r.pose && r.hp)""")
        match = host.evaluate('roundState.id')
        for page in pilots:
            state = page.evaluate('roundState')
            assert state['id'] == match and state['flags']['goal'] == 3
            assert 240 <= state['clock']['seconds'] <= 300
        for score in range(1, 4):
            guest.evaluate("window.flyTo = 'red'")
            for page in pilots:
                page.wait_for_function("""() => roundState.flags.bases.red.carrier ===
                    roundState.rows.find(r=>r.team==='blue').id""")
            if score == 1:
                expect(host.locator('#arena-goal')).to_contain_text('Our flag stolen')
                expect(host.locator('#run-guide')).to_contain_text('SHOOT DOWN CARRIER')
                expect(guest.locator('#run-guide')).to_contain_text('RETURN HOME')
                for page, label in zip(pilots, ('desktop','mobile')):
                    report = page.evaluate(layout, page is guest)
                    assert not report['issues'], report
                    page.screenshot(path=shots / f'flag-run-{label}.jpg', scale='css')
            guest.evaluate("window.flyTo = 'blue'")
            for page in pilots:
                page.wait_for_function("""n => roundState.flags.blue===n &&
                    !roundState.flags.bases.red.carrier && roundState.flags.red===0""", arg=score)
                expect(page.locator('#arena-team-score [data-team=blue]')).to_contain_text(f'BLUE {score}')
                table = page.locator('#arena-results #arena-scores' if score == 3 else '#arena-scores')
                expect(table.locator('th:nth-child(5)')).to_have_text(re.compile(r'^CAP$', re.I))
                expect(table.locator('tbody td:nth-child(5)')).to_have_text([str(score), '0'])
                expect(table.locator('tbody tr:first-child')).to_have_attribute('data-team', 'blue')
                expect(table.locator('tbody tr[aria-current=true] td:first-child')).to_have_text(
                    '1' if page is guest else '2')
        for page in pilots:
            assert page.evaluate('roundState.winner') == 'blue'
            expect(page.locator('#arena-results')).to_be_visible()
        expect(guest.locator('#round-report strong')).to_have_text('Flag Runner')
        expect(host.locator('#round-report')).not_to_contain_text('Flag Runner')
        guest.screenshot(path=shots / 'flag-run-results.jpg', scale='css')
        guest.tap('#arena-leave')
        expect(guest.locator('#group-solo')).to_be_visible()
        expect(host.locator('#arena-results')).to_be_visible()
        assert not errors, errors
        print('Both pilots confirmed three guest pickups, returns and a 3–0 Blue win', flush=True)
    finally:
        guest.close()
        host.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader',
        '--disable-background-timer-throttling', '--disable-renderer-backgrounding'])
    try:
        if os.environ.get('FLAG_SQUADRON') == '1':
            full_squadron(browser)
        else:
            solo(browser)
            hosted(browser)
    finally:
        browser.close()
