"""Check opt-in HDR lighting and offline fallback on the hosted production build."""
from base64 import b64encode
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run through tests/hosted.py --only photo_sky')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=45000)


def launch(page):
    choose_sortie(page, 'free')
    page.select_option('#pacific-map', 'lagoon')
    page.select_option('#pacific-plane', 'catalina')
    page.click('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
    expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
    page.mouse.move(720, 405)


def capture(page, name):
    expect(page.locator('#game-canvas')).to_be_visible()
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    page.wait_for_timeout(650)
    image = page.screenshot(path=shots / f'photo-sky-{name}.jpg', quality=95)
    # Sample the aircraft and horizon without the HUD corners. A working
    # heads-up display alone must not let a black WebGL framebuffer pass.
    stats = page.evaluate("""async src=>{
      const image=new Image();
      image.src='data:image/jpeg;base64,'+src;
      await image.decode();
      const c=document.createElement('canvas');
      c.width=100; c.height=60;
      const ctx=c.getContext('2d');
      ctx.drawImage(image,320,155,800,480,0,0,c.width,c.height);
      const data=ctx.getImageData(0,0,c.width,c.height).data;
      let lit=0;
      const colors=new Set();
      for(let i=0;i<data.length;i+=4){
        if(data[i]+data[i+1]+data[i+2]>75)lit++;
        colors.add((data[i]>>4)*256+(data[i+1]>>4)*16+(data[i+2]>>4));
      }
      return {lit,colors:colors.size};
    }""", b64encode(image).decode('ascii'))
    print(name, stats, page.evaluate('window.skyTimeline'), flush=True)
    assert stats['lit'] > 1500 and stats['colors'] > 16, (name, stats)


def check(page, fail):
    requests, responses, errors = [], [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:500])
            if 'Shader Error' in m.text or 'CONTEXT_LOST_WEBGL' in m.text else None)
    page.add_init_script("""window.skyEvents=[]; window.skyTimeline=[];
        window.addEventListener('mayday-photo-sky',e=>{
          window.skyEvents.push(e.detail);
          window.skyTimeline.push([Math.round(performance.now()),e.detail]);
        });""")

    def download(route):
        requests.append(route.request.url)
        if fail:
            route.abort('failed')
        else:
            route.continue_()

    page.route('**/lighting/*.hdr', download)
    page.on('response', lambda r: responses.append(r.status)
            if '/lighting/' in r.url and r.url.endswith('.hdr') else None)
    page.goto(url)
    settings = page.locator('#flight-settings')
    option = settings.locator('select[name=photoSky]')
    submit = settings.locator('button[type=submit]')
    status = settings.locator('#fs-photo-status')
    page.click('#flight-settings-open')
    expect(option).to_have_value('off')
    expect(status).to_be_hidden()
    # Keep the light angle, weather and resolution fixed across captures.
    for key, value in (('preset','high'), ('resolution','full'), ('detail','1'),
                       ('weather','golden_clear'), ('timeRate','0')):
        settings.locator(f'[name={key}]').select_option(value)
    settings.locator('[name=minutes]').fill('960')
    settings.locator('[name=windSpeed]').press('Home')
    expect(settings.locator('#fs-clock')).to_have_text('16:00')
    expect(option).to_have_value('off')
    if not fail:
        submit.click()
        launch(page)
        capture(page,'off')
        page.reload()
        page.click('#flight-settings-open')
    assert not requests, ('Unexpected HDR download before opt-in',requests)
    preset = settings.locator('[name=preset]').input_value()
    option.select_option('on')
    expect(settings.locator('[name=preset]')).to_have_value(preset)
    submit.click()
    expect(settings).to_be_hidden()
    page.reload()
    page.click('#flight-settings-open')
    expect(option).to_have_value('on')
    expect(settings.locator('#fs-clock')).to_have_text('16:00')
    expect(settings.locator('[name=timeRate]')).to_have_value('0')
    settings.locator('#fs-close').click()
    expected = 'unavailable' if fail else 'ready'
    page.wait_for_function("""match=>window.skyEvents.some(s=>
        typeof s==='string' && s.toLowerCase().includes(match))""", arg=expected, timeout=90000)
    launch(page)
    assert requests, 'No HDR asset requested'
    if not fail:
        assert 200 in responses, responses
    else:
        assert not responses and not any('ready' in str(s).lower() for s in page.evaluate('window.skyEvents'))
    capture(page,'fallback' if fail else 'ready')
    page.click('#btn-hud-settings')
    expect(status).to_be_visible()
    expect(status).to_contain_text(re.compile(expected,re.I))
    status.scroll_into_view_if_needed()
    page.screenshot(path=shots / f'photo-sky-{expected}-settings.jpg',quality=92)
    option.select_option('off')
    expect(status).to_be_hidden()
    count = len(requests)
    checkpoint = page.evaluate('window.skyEvents.length')
    submit.click()
    expect(settings).to_be_hidden()
    page.wait_for_function("n=>window.skyEvents.slice(n).includes('')",arg=checkpoint)
    # A failed optional fetch must leave the camera and flight usable too.
    page.click('#btn-hud-cam')
    expect(page.locator('#btn-hud-cam')).to_contain_text('FPV')
    page.reload()
    page.click('#flight-settings-open')
    expect(option).to_have_value('off')
    settings.locator('#fs-close').click()
    launch(page)
    page.wait_for_timeout(650)
    assert len(requests) == count, ('Disabled lighting kept downloading', requests)
    assert not errors, errors


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio','--enable-unsafe-swiftshader'])
    try:
        for fail in (False, True):
            page = browser.new_page(viewport=dict(width=1440,height=810))
            try:
                check(page,fail)
            except Exception:
                print('Photo events',page.evaluate('window.skyTimeline'),flush=True)
                page.screenshot(path=shots/'photo-sky-failure.jpg')
                raise
            finally:
                page.close()
    finally:
        browser.close()
