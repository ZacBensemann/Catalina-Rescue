"""Inspect both directions of a private co-op formation and its real rear view."""
from base64 import b64encode
import json
import os
import sys
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
live = '--live' in sys.argv and url == 'https://mayday-pacific.fly.dev'
if not live and not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run through tests/hosted.py --only coop_paint')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=45000)


def equip(page, paint):
    page.goto(url)
    if paint == 'lagoon':
        # Same local logbook fixture as livery.py. Unlock the second custom
        # coat through real XP calculation and apply both via the Hangar.
        page.evaluate("""localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
          aircraft:'Catalina',mode:'Free Flight',at:Date.now(),result:'Victory',
          score:0,seconds:300,kills:0,assists:0,deaths:0,rescued:0
        }]))""")
        page.reload()
    page.click('#btn-pilot-log')
    page.click('#pilot-log-paint summary')
    button = page.locator(f'button[data-livery={paint}]')
    button.click()
    expect(button).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#pilot-log-current')).to_contain_text(paint.capitalize())


def rear_view(lead):
    # The natural first echelon is 63 m starboard and 110 m aft. The rear
    # camera places it on the left, away from the map and the local airframe.
    lead.keyboard.down('Period')
    try:
        # The free-flight HUD omits the combat rear button, but the bound
        # keyboard shortcut still moves the camera after a simulation tick.
        lead.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
        image = lead.screenshot(path=shots / 'coop-paint-remote.png')
    finally:
        lead.keyboard.up('Period')
    lead.evaluate("() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
    return lead.evaluate("""async source => {
      const img=new Image();
      img.src='data:image/png;base64,'+source;
      await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=480;canvas.height=370;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(img,-150,-100);
      const data=ctx.getImageData(0,0,480,370).data;
      let orange=0;
      for(let i=0;i<data.length;i+=4){
        const r=data[i],g=data[i+1],b=data[i+2];
        if(r>80 && r>g+38 && g>b+10)orange++;
      }
      return orange;
    }""", b64encode(image).decode('ascii'))


def check(browser):
    lead, wing = [browser.new_page(viewport=dict(width=1440, height=810)) for _ in range(2)]
    errors, snapshots, wingmen = [], [], []

    def receive(raw, kind, frames):
        if isinstance(raw, str):
            msg = json.loads(raw)
            if msg.get('t') == kind:
                frames.append(msg)

    # Observe only what the other pilot actually received from the relay.
    lead.on('websocket', lambda ws: ws.on('framereceived', lambda raw: receive(raw, 'wing', wingmen)))
    wing.on('websocket', lambda ws: ws.on('framereceived', lambda raw: receive(raw, 'snap', snapshots)))
    for page in (lead, wing):
        page.on('pageerror', lambda error: errors.append(str(error)))
    if not live:
        equip(lead, 'lagoon')
    equip(wing, 'rescue')
    lead.goto(url + '/?host=1')
    code = lead.locator('#link-room-code')
    expect(code).to_have_text(re.compile(r'^\d{5}$'))
    expect(lead.locator('#link-access')).to_contain_text('Private')
    wing.goto(url + '/?crew=1&code=' + code.inner_text())
    wing.click('[data-station=wingman]')
    expect(lead.locator('#link-count')).to_have_text('2 / 2 READY')
    lead.bring_to_front()
    lead.click('#link-back')
    choose_sortie(lead, 'free')
    lead.select_option('#pacific-plane', 'catalina')
    lead.select_option('#pacific-map', 'lagoon')
    lead.click('#btn-run')
    for page in (lead, wing):
        expect(page.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
        expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
        page.mouse.move(720, 405)
    for _ in range(150):
        if len(snapshots) >= 4 and len(wingmen) >= 4:
            break
        lead.wait_for_timeout(100)
    assert len(snapshots) >= 4 and len(wingmen) >= 4, (len(snapshots), len(wingmen))
    assert {m['x'].get('livery') for m in snapshots} == ({None} if live else {'lagoon'}), snapshots[-1]['x']
    assert {m.get('livery') for m in wingmen} == {'rescue'}, wingmen[-1]
    assert snapshots[-1]['x']['flightId'] == wingmen[-1]['flightId']
    orange = rear_view(lead)
    lead.screenshot(path=shots / 'coop-paint-lead.jpg')
    wing.screenshot(path=shots / 'coop-paint-wing.jpg')
    print('Stock' if live else 'Lagoon', 'lead, Rescue wing:', len(snapshots), len(wingmen), 'rear-view orange pixels', orange)
    assert orange > 60, 'Rescue livery missing from the lead’s rear view'
    assert not errors, errors


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        check(browser)
    finally:
        browser.close()
