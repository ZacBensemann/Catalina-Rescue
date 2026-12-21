"""Check a crossing bot's HUD motion between jittered snapshots in a local room."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only arena_motion')
expect.set_options(timeout=30000)

# Replay a real room snapshot only to this tab. Give each actual draw a fixed
# simulation interval so a slow software renderer can still test 60 vs 20 Hz.
fixture = """() => {
  const raf = window.requestAnimationFrame.bind(window);
  const wall = performance.now.bind(performance);
  let time, socket, packet;
  // The arena uses wall time for stale packets and rAF time for physics.
  performance.now = () => time ?? wall();
  window.requestAnimationFrame = fn => raf(now => fn(time ?? now));
  window.WebSocket = class extends WebSocket {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', event => {
        if (!event.isTrusted || typeof event.data !== 'string') return;
        const msg = JSON.parse(event.data);
        if (msg.kind !== 'arenaState') return;
        if (time !== undefined) return event.stopImmediatePropagation();
        const pilot = msg.data.rows.find(r => !r.bot);
        if (pilot?.pose && pilot.hp && msg.data.rows.some(r => r.bot && r.hp)) {
          socket = this;
          packet = msg;
        }
      });
    }
  };
  window.motionReady = () => !!packet;
  window.crossing = async () => {
    const samples = [];
    await new Promise(raf);
    time = wall();
    const [x,y,z] = packet.data.rows.find(r => !r.bot).pose;
    const bot = packet.data.rows.find(r => r.bot);
    // One frame early, one late, on time, then repeat. Each packet
    // represents exactly 50 ms of eastbound flight at 90 metres/sec.
    let tick = 0, arrival = 0;
    for (let frame = 0; frame < 96; ++frame) {
      const fresh = frame === arrival;
      if (fresh) {
        bot.pose = [x-125+4.5*tick,y+45,z-420,0,0,0,1,90,0,0];
        socket.dispatchEvent(new MessageEvent('message', {data: JSON.stringify(packet)}));
        arrival += [2,4,3][tick++ % 3];
      }
      time += 1000/60;
      await new Promise(raf);
      if (frame < 24) continue; // allow the chase camera and target to settle
      const marker = document.querySelector('#hud-markers .enemy-marker');
      const pip = document.querySelector('#hud-lead-pip');
      if (!marker || pip.hidden) throw Error('Lost crossing target at frame ' + frame);
      const center = el => {
        const box = el.getBoundingClientRect();
        return box.x + box.width/2;
      };
      samples.push({fresh, marker:center(marker), lead:center(pip)});
    }
    return samples;
  };
}"""


def check_motion(samples, field):
    # A raw 20 Hz marker can advance far enough overall but will be almost
    # stationary on the two intervening draws. Check those draws separately.
    steps = [b[field] - a[field] for a, b in zip(samples, samples[1:]) if not b['fresh']]
    travel = samples[-1][field] - samples[0][field]
    moving = sum(delta > .3 for delta in steps)
    print(field, round(travel, 1), 'px east,', moving, '/', len(steps), 'intermediate frames moving')
    assert travel > 70 and len(steps) >= 45 and moving >= .85 * len(steps), steps


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script('(' + fixture + ')()')
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        page.click('#link-back')
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'arena')
        page.select_option('#bot-enemies', '1')
        page.select_option('#enemy-skill', 'cadet')
        page.click('#btn-run')
        expect(page.locator('#hud-reticle.combat-sight')).to_be_visible()
        page.mouse.move(360, 320)
        page.wait_for_function('window.motionReady()')
        samples = page.evaluate('window.crossing()')
        check_motion(samples, 'marker')
        check_motion(samples, 'lead')
        assert all(frame['lead'] > frame['marker'] + 30 for frame in samples)
        assert not errors, errors
    finally:
        browser.close()
