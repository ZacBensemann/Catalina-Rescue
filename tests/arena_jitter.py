"""Run with GAME_URL=http://127.0.0.1:<port> against a local hosted build."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use a loopback server for the simulated network test')

# Start with the real room, flight controls and socket. Once both planes
# spawn, replay a crossing flight to this tab only. Outgoing poses still
# travel to the server. The injected queue lasts exactly one scheduled send.
fixture = """(() => {
  const raf = window.requestAnimationFrame.bind(window);
  const wall = performance.now.bind(performance);
  let socket, packet, time, frame, block;
  const sent = [], blocked = [];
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
        if (msg.data.rows.some(r => !r.bot && r.hp && r.pose) &&
            msg.data.rows.some(r => r.bot && r.hp && r.pose)) {
          socket = this;
          packet = msg;
        }
      });
    }
    get bufferedAmount() {
      if (time === undefined || this !== socket) return super.bufferedAmount;
      if (frame !== block) return 0;
      blocked.push(frame);
      return 2048;
    }
    send(raw) {
      if (time !== undefined && this === socket && typeof raw === 'string') {
        const msg = JSON.parse(raw);
        if (msg.kind === 'arenaPose') {
          sent.push({frame, z:msg.data.pose[2]});
          if (frame >= 24 && block === undefined) block = frame + 3;
        }
      }
      super.send(raw);
    }
  };
  window.jitterReady = () => !!packet;
  window.runJitter = async () => {
    await new Promise(raf);
    time = wall();
    const [x,y,z] = packet.data.rows.find(r => !r.bot).pose;
    const bot = packet.data.rows.find(r => r.bot);
    const pending = [], samples = [];
    const center = el => {
      const box = el.getBoundingClientRect();
      return box.x + box.width/2;
    };
    for (frame=0; frame<90; frame++) {
      if (frame%3 === 0) {
        bot.pose = [x-125+1.5*frame,y+45,z-420,0,0,0,1,90,0,0];
        pending.push(JSON.stringify(packet));
      }
      // Hold two consecutive ticks every 300 ms. The third releases all
      // three in order, exactly 150 ms after the last delivered snapshot.
      const phase = (frame-24)%18;
      if (frame%3 === 0 && (frame > 69 || (phase !== 3 && phase !== 6))) {
        for (const data of pending) socket.dispatchEvent(new MessageEvent('message',{data}));
        pending.length = 0;
      }
      time += 1000/60;
      await new Promise(raf);
      if (frame < 24) continue;
      const marker = document.querySelector('#hud-markers .enemy-marker');
      const pip = document.querySelector('#hud-lead-pip');
      if (!marker || pip.hidden || document.querySelector('#arena-signal').textContent.trim())
        throw Error('Lost contact or false signal warning at frame '+frame);
      samples.push({frame, marker:center(marker), lead:center(pip)});
    }
    return {sent, blocked, block, samples};
  };
})()"""


def verify(result):
    sent, block = result['sent'], result['block']
    assert set(result['blocked']) == {block}, result
    before = [s for s in sent if s['frame'] < block][-1]
    after = [s for s in sent if s['frame'] >= block][0]
    assert (before['frame'], after['frame']) == (block-3, block+1), sent
    assert abs(after['z'] - before['z']) > 1, (before, after)
    assert all(b['frame']-a['frame'] >= 3 for a, b in zip(sent, sent[1:])), sent
    print('Blocked pose at frame', block, 'fresh retry at', after['frame'])
    samples = {s['frame']: s for s in result['samples']}
    for field in ('marker', 'lead'):
        for release in (33, 51, 69):
            # A snap consumes most of the crossing in one frame. Compare
            # against nearby travel so perspective and HUD zoom cancel out.
            positions = [samples[i][field] for i in range(release-9, release+10)]
            steps = [b-a for a, b in zip(positions, positions[1:])]
            travel = positions[-1] - positions[0]
            print(field, release, 'travel', round(travel, 2), 'peak step', round(max(steps), 2))
            assert travel > 12 and max(steps) < travel*.30, steps
            assert positions[-1] > positions[9] + 5, positions
    assert all(s['lead'] > s['marker']+30 for s in samples.values())


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script(fixture)
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'), timeout=30000)
        page.click('#link-back')
        choose_sortie(page, 'dogfight')
        page.select_option('#fight-rules', 'arena')
        page.select_option('#bot-enemies', '1')
        page.select_option('#enemy-skill', 'cadet')
        page.click('#btn-run')
        expect(page.locator('#hud-reticle.combat-sight')).to_be_visible(timeout=30000)
        page.mouse.move(360, 320)
        page.wait_for_function('window.jitterReady()')
        verify(page.evaluate('window.runJitter()'))
        assert not errors, errors
    finally:
        browser.close()
