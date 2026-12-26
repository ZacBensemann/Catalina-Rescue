"""Fly each Pacific region and inspect its menu thumbnail and enlarged chart."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)
regions = {'lagoon': 2, 'spires': 2, 'coral': 2, 'reach': 4, 'fjord': 8, 'rift': 8}

# Measure the actual chart backing store. Exclude the pilot, compass and border.
# Count land abutting water across several samples instead of counting bright
# HUD icons as islands. Allow antialiasing and shaded relief in both palettes.
survey = """canvas => {
  const w=canvas.width, h=canvas.height;
  const data=canvas.getContext('2d').getImageData(0,0,w,h).data;
  let land=0,sea=0,coast=0;
  const tones=new Set();
  for(let y=3;y<h-3;y++){
    let previous=0;
    for(let x=3;x<w-3;x++){
      if((x<w*.15 && y<h*.28) || (Math.abs(x-w/2)<w*.08 && Math.abs(y-h/2)<h*.18)){
        previous=0;
        continue;
      }
      const i=(y*w+x)*4, r=data[i], g=data[i+1], b=data[i+2];
      const kind = g>b+5 && r>42 ? 1 : b>r+20 && g>r+15 ? 2 : 0;
      if(kind===1){
        land++;
        tones.add((r>>2)*4096+(g>>2)*64+(b>>2));
      }
      if(kind===2)sea++;
      if(kind && previous && previous!==kind)coast++;
      if(kind)previous=kind;
    }
  }
  return {w,h,land,sea,coast,tones:tones.size};
}"""


def check(page, touch):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    press = page.tap if touch else page.click
    device = 'mobile' if touch else 'desktop'
    thumbs = set()
    page.goto(url)
    for region, km in regions.items():
        name = f'pacific-{region}-{device}'
        choose_sortie(page, 'free', touch=touch)
        page.select_option('#pacific-map', region)
        page.select_option('#pacific-plane', 'catalina')
        expect(page.locator('#lobby-root')).to_have_attribute('data-map', region)
        thumb = page.locator('#pacific-options svg')
        expect(thumb).to_be_visible()
        expect(thumb.locator('circle')).to_have_count(8)
        shores = thumb.locator('g:has(> circle) > path:nth-of-type(2)').evaluate_all(
            "paths => paths.map(path => path.getAttribute('d'))")
        assert len(shores) == 8 and all(path and 'Z' in path for path in shores), (name, shores)
        assert len(set(shores)) > 1, name
        thumb.scroll_into_view_if_needed()
        thumbs.add(thumb.screenshot(path=shots / f'{name}-thumb.png'))
        page.screenshot(path=shots / f'{name}-menu.jpg')
        press('#btn-run')
        expect(page.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
        chart = page.locator('.flight-map')
        canvas = chart.locator('canvas')
        bar = chart.locator('.flight-map-bar')
        scale = bar.locator('span').last
        toggle = bar.locator('[aria-expanded]')
        expect(canvas).to_be_visible()
        expect(bar.locator('span').first).to_have_text('PACIFIC' if region == 'lagoon' else region.upper())
        expect(scale).to_have_text(f'{km} km')
        initial = canvas.bounding_box()['width']

        def expand():
            if touch:
                toggle.tap()
            else:
                page.keyboard.press('n')

        expand()
        expect(toggle).to_have_attribute('aria-expanded', 'true')
        expect(page.locator('.flight-map.expanded')).to_be_visible()
        assert canvas.bounding_box()['width'] > initial, name
        for view, distance in (('detail', km), ('overview', km*2)):
            if view == 'overview':
                press('.flight-map-bar [aria-label="Zoom out"]')
            expect(scale).to_have_text(f'{distance} km')
            # ResizeObserver updates the backing store on the next chart tick.
            page.wait_for_function("""() => {
              const c=document.querySelector('.flight-map canvas');
              return Math.abs(c.width-c.clientWidth*Math.min(2,devicePixelRatio))<=2;
            }""")
            pixels = canvas.evaluate(survey)
            print(name, distance, 'km', pixels, flush=True)
            chart.screenshot(path=shots / f'{name}-{view}.png')
            if view == 'detail':
                page.screenshot(path=shots / f'{name}-flight.jpg')
            area = pixels['w'] * pixels['h']
            assert pixels['sea'] > area*.1, (name, pixels)
            assert pixels['land'] > area*.003 and pixels['coast'] >= 10, (name, pixels)
            assert pixels['tones'] >= 8, (name, pixels)
        press('.flight-map-bar [aria-label="Zoom in"]')
        expect(scale).to_have_text(f'{km} km')
        expand()
        expect(toggle).to_have_attribute('aria-expanded', 'false')
        expect(page.locator('#hud-end-modal')).to_be_hidden()
        assert not errors, errors
        press('#btn-hud-lobby')
        expect(page.locator('#pause-setup')).to_be_visible()
    assert len(thumbs) == len(regions), f'{device} duplicated a map thumbnail'


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader','--mute-audio'])
    try:
        for mobile in (False, True):
            size = dict(width=915, height=412) if mobile else dict(width=1440, height=900)
            page = browser.new_page(viewport=size, has_touch=mobile, is_mobile=mobile,
                                    device_scale_factor=2 if mobile else 1)
            try:
                check(page, mobile)
            finally:
                page.close()
    finally:
        browser.close()
