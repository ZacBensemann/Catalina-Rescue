"""A silent arena stream must clear the chart and sight until a fresh snapshot."""
import os
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run via tests/hosted.py --only arena_silence')
expect.set_options(timeout=30000)

# Keep room traffic and heartbeats flowing. Intercept only arena snapshots in
# this tab, using the live room's player IDs, aircraft lives and initial pose.
fixture = """(() => {
  const raf = window.requestAnimationFrame.bind(window);
  const wall = performance.now.bind(performance);
  let time, socket, packet;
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
  window.readyForSilence = () => !!packet;
  window.silence = async () => {
    await new Promise(raf);
    time = wall();
    const [x,y,z] = packet.data.rows.find(r => !r.bot).pose;
    const bot = packet.data.rows.find(r => r.bot);
    bot.pose = [x-95,y+45,z-420,0,0,0,1,0,0,0];
    const publish = () => socket.dispatchEvent(new MessageEvent('message', {
      data: JSON.stringify(packet)
    }));
    // The chart draws the arena contact separately from the HUD target.
    // Count the former only, and require an actual repaint in each check.
    const ctx = document.querySelector('.flight-map canvas').getContext('2d');
    const {fill,fillRect} = ctx;
    let drawn, contact;
    ctx.fillRect = function(...args) {
      drawn = true;
      return fillRect.apply(this,args);
    };
    ctx.fill = function(...args) {
      if (this.fillStyle === '#ff4052') contact = true;
      return fill.apply(this,args);
    };
    const draw = async ms => {
      time += ms;
      drawn = contact = false;
      await new Promise(raf);
    };
    const read = () => {
      const marker = document.querySelector('#hud-markers .enemy-marker');
      const reticle = document.querySelector('#hud-reticle');
      const signal = document.querySelector('#arena-signal[role=status]');
      return {
        drawn, contact,
        warning: signal.textContent.trim(),
        warningVisible: signal.getBoundingClientRect().height > 0 &&
          signal.checkVisibility({visibilityProperty:true}),
        marker: marker?.getBoundingClientRect().x ?? null,
        lead: !document.querySelector('#hud-lead-pip').hidden,
        aligned: reticle.classList.contains('on-lead'),
        line: document.querySelector('#hud-lead-svg').classList.contains('show-lead'),
        playing: reticle.classList.contains('combat-sight') && socket.readyState === WebSocket.OPEN
      };
    };
    // Repeated unchanged snapshots are legitimate for a stationary pilot.
    for(let i=0;i<12;i++) {
      publish();
      await draw(100);
    }
    const steady = read();
    publish();
    await draw(700);
    const brief = read();
    await draw(150);
    const stale = read();
    await draw(300);
    const silent = read();
    bot.pose[0] = x+95;
    publish();
    await draw(100);
    // Run the layout pass only after the latency and recovery samples.
    window.showLostWithClock = async () => {
      packet.data.betaSeconds = 29;
      publish();
      await draw(100);
      await draw(1000);
    };
    window.crowdedTeam = async respawning => {
      const state = packet.data;
      const own = state.rows.find(r => !r.bot);
      Object.assign(own, {team:'blue', hp:respawning ? 0 : 70, seconds:respawning ? 5 : 0});
      state.teams = {red:3, blue:2};
      state.killLimit = 10;
      state.clock = {seconds:120, overtime:false};
      state.rows = [own,...Array.from({length:15}, (_,i)=>({
        ...bot, id:'ai'+i, slot:i+1, team:i%2?'blue':'red', name:'AI '+(i+1), pose:null
      }))];
      document.documentElement.dataset.mapSide = 'right';
      publish();
      await draw(100);
      await draw(1000);
    };
    window.readyToRespawn = async () => {
      const own = packet.data.rows.find(r => !r.bot);
      Object.assign(own, {hp:0, deaths:1, seconds:0});
      publish();
      await draw(100);
    };
    window.loseSignal = () => draw(1000);
    return {steady,brief,stale,silent,resumed:read()};
  };
})()"""


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script(fixture)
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
        page.wait_for_function('window.readyForSilence()')
        phases = page.evaluate('window.silence()')
        warnings = {
            'brief': 'Updates delayed',      # 700 ms
            'stale': 'Waiting for aircraft',  # 850 ms
            'silent': 'Waiting for aircraft',
        }
        for phase, sample in phases.items():
            print(phase, sample)
            assert sample['playing'] and sample['drawn'], (phase, sample)
            assert sample['warning'] == warnings.get(phase, ''), (phase, sample)
            assert sample['warningVisible'] == (phase in warnings), (phase, sample)
            visible = phase in ('steady', 'brief', 'resumed')
            assert sample['contact'] == visible, (phase, sample)
            assert (sample['marker'] is not None) == visible, (phase, sample)
            assert sample['lead'] == visible, (phase, sample)
            if not visible:
                assert not sample['aligned'] and not sample['line'], (phase, sample)
        assert phases['resumed']['marker'] > phases['brief']['marker'] + 80, phases
        cdp = page.context.new_cdp_session(page)
        cdp.send('Emulation.setTouchEmulationEnabled', dict(enabled=True, maxTouchPoints=5))
        page.evaluate('window.showLostWithClock()')
        for width, height in [(412, 915), (915, 412), (740, 360)]:
            page.set_viewport_size(dict(width=width, height=height))
            expect(page.locator('#arena-toggle')).to_have_attribute('aria-expanded', 'false')
            expect(page.locator('#arena-signal')).to_have_text('Waiting for aircraft')
            expect(page.locator('#arena-beta-clock')).to_contain_text('0:29')
            boxes = {}
            for selector in ('#arena-beta-clock', '#arena-signal', '#arena-toggle', '#touch-fire', '#touch-stick'):
                item = page.locator(selector)
                expect(item).to_be_in_viewport(ratio=.99)
                assert item.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), (width, selector)
                boxes[selector] = item.bounding_box()
            for selector in ('#arena-beta-clock', '#arena-signal'):
                box = boxes[selector]
                for name, other in boxes.items():
                    if name == selector:
                        continue
                    assert (box['x'] + box['width'] <= other['x'] + 1 or
                            other['x'] + other['width'] <= box['x'] + 1 or
                            box['y'] + box['height'] <= other['y'] + 1 or
                            other['y'] + other['height'] <= box['y'] + 1), (width, selector, name, boxes)
        # Right-side map puts standings over the left thumb's weapons.
        # Check actual hit targets, including the final scrollable row.
        for respawning in (False, True):
            page.evaluate('flag => window.crowdedTeam(flag)', respawning)
            expect(page.locator('#arena-scores tbody tr')).to_have_count(16)
            expect(page.locator('#arena-signal')).to_have_text('Waiting for aircraft')
            expect(page.locator('#respawn-kit' if respawning else '#arena-bail')).to_be_visible()
            for width, height in [(740, 305), (320, 568), (320, 521), (915, 360)]:
                page.set_viewport_size(dict(width=width, height=height))
                expect(page.locator('#flight-screen')).to_have_css('height', f'{height}px')
                for expanded in (False, True):
                    toggle = page.locator('#arena-toggle')
                    if toggle.get_attribute('aria-expanded') != str(expanded).lower():
                        toggle.click()
                    if expanded:
                        page.locator('#arena-list').evaluate('el => el.scrollTop = el.scrollHeight')
                    controls = '#respawn-kit button' if respawning else '#touch-fire,#touch-stick,#arena-bail'
                    hit = page.evaluate("""controls => {
                      const reachable = e => {
                        const b=e.getBoundingClientRect();
                        const top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
                        return [b.x,b.y,b.width,b.height,top?.id || top?.className,e.contains(top)];
                      };
                      return [...document.querySelectorAll(controls)].map(reachable);
                    }""", controls + ',#arena-toggle' + (',#arena-scores tbody tr:last-child' if expanded else ''))
                    # Four loadout arrows and manual launch, plus the standings toggle.
                    assert len(hit) == (6 if respawning else 4) + int(expanded), hit
                    assert all(box[-1] for box in hit), (width, height, respawning, expanded, hit)
        launch = page.locator('#kit-respawn')
        page.evaluate('window.readyToRespawn()')
        expect(launch).to_be_enabled()
        page.evaluate('window.loseSignal()')
        expect(launch).to_be_disabled()
        expect(launch.locator('span')).to_have_text('Waiting for connection')
        page.keyboard.press('Digit8')
        page.keyboard.press('Enter')
        expect(launch).to_be_disabled()
        expect(launch.locator('span')).to_have_text('Waiting for connection')
        page.evaluate('window.readyToRespawn()')
        expect(launch).to_be_enabled()
        expect(launch.locator('span')).to_have_text('Respawn')
        assert not errors, errors
    finally:
        browser.close()
