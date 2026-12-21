"""Two live Edge pilots and one real server bot. Run via hosted.py --only arena_pair."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
expect.set_options(timeout=30000)

# Only the guest discards selected inbound arena snapshots. Neither browser
# fabricates poses, advances the clock, or interrupts outgoing flight controls.
observer = """(() => {
  const p = window.pair = {
    phase:'live', received:[], withheld:[], humans:[new Set(),new Set()],
    uneven:[], sequence:0, next:1, resumed:0, painted:null
  };
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', event => {
        if (!event.isTrusted || typeof event.data !== 'string') return;
        const msg = JSON.parse(event.data);
        if (msg.kind !== 'arenaState') return;
        const {rows,id} = msg.data;
        const bot = rows.find(r => r.bot && r.team === 'blue');
        const key = bot?.pose && bot.hp ? JSON.stringify([id,bot.id,bot.life,...bot.pose.slice(0,3)]) : null;
        if (key) p.received.push(key);
        for (const row of rows) {
          if (!row.bot && row.pose && row.hp)
            p.humans[row.team === 'red' ? 0 : 1].add(JSON.stringify(row.pose.slice(0,3)));
        }
        if (p.phase === 'uneven') {
          if (++p.sequence !== p.next) return event.stopImmediatePropagation();
          p.next += [1,3,2,4][p.uneven.length % 4];
          p.uneven.push(p.sequence);
        } else if (p.phase === 'silent') {
          if (key) p.withheld.push(key);
          return event.stopImmediatePropagation();
        } else if (p.phase === 'resumed' && key) p.resumed++;
      });
    }
  };
  // The Blue guest has exactly one ally. Read the actual painted contact
  // rather than inferring its visibility from the continuously updated roster.
  p.observeChart = () => {
    const ctx = document.querySelector('.flight-map canvas').getContext('2d');
    const {fillRect,fill} = ctx;
    ctx.fillRect = function(...args) {
      if (args[0] === 0 && args[1] === 0)
        p.painted = {phase:p.phase, at:performance.now(), ally:false};
      return fillRect.apply(this,args);
    };
    ctx.fill = function(...args) {
      if (p.painted && this.fillStyle === '#41deff') p.painted.ally = true;
      return fill.apply(this,args);
    };
    p.phase = 'uneven';
  };
})()"""


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
        '--disable-background-timer-throttling'])
    try:
        host, guest = [browser.new_page(viewport=dict(width=1024, height=720)) for _ in range(2)]
        errors = []
        for page in (host, guest):
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.add_init_script(observer)
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        guest.goto(url + '/?crew=1&code=' + code.inner_text())
        guest.click('[data-station=wingman]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        choose_sortie(host, 'dogfight')
        host.select_option('#fight-rules', 'teams')
        host.select_option('#round-end', 'kills')
        host.select_option('#team-limit', '10')
        host.select_option('#bot-allies', '0')
        host.select_option('#bot-enemies', '1')
        host.select_option('#enemy-skill', 'cadet')
        host.click('#btn-run')
        rows = '#arena-scores tbody tr'
        for page, team in [(host, 'red'), (guest, 'blue')]:
            expect(page.locator(rows)).to_have_count(3)
            expect(page.locator(rows+'[aria-current=true]')).to_have_attribute('data-team', team)
            expect(page.locator(rows+'[data-bot=cadet][data-team=blue]')).to_have_count(1)
            expect(page.locator('.flight-map canvas')).to_be_visible()
        guest.wait_for_function('pair.humans.every(poses => poses.size >= 3)')
        guest.evaluate('pair.observeChart()')
        signal = guest.locator('#arena-signal')
        guest.wait_for_function("pair.uneven.length >= 6 && pair.painted?.ally")
        expect(signal).to_have_text('')
        sequence = guest.evaluate('pair.uneven.slice(0,6)')
        assert sequence == [1, 2, 5, 7, 11, 12], sequence
        print('Two human pilots flying with one Cadet, Blue ally drawn through uneven updates', sequence)

        guest.evaluate("() => { pair.phase='silent'; pair.start=performance.now(); }")
        expect(signal).to_have_text('Waiting for aircraft')
        guest.wait_for_function("""pair.painted?.phase === 'silent' &&
            pair.painted.at-pair.start >= 800 && !pair.painted.ally && pair.withheld.length >= 8""")
        withheld = set(guest.evaluate('pair.withheld'))
        guest.evaluate("pair.phase = 'resumed'")
        guest.wait_for_function("pair.resumed >= 2 && pair.painted?.phase === 'resumed' && pair.painted.ally")
        expect(signal).to_have_text('')
        shared = withheld.intersection(host.evaluate('pair.received'))
        assert len(shared) >= 5, ('Too few distinct server bot positions during outage', len(shared))
        expect(host.locator('#arena-signal')).to_have_text('')
        expect(guest.locator(rows)).to_have_count(3)
        assert not errors, errors
        print('Guest contact cleared and returned while host received', len(shared), 'distinct bot positions')
    finally:
        browser.close()
