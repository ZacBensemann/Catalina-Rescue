"""Run python tests/map_gallery.py on a local build. GALLERY_LABEL names the run.

Three offline sorties, one for each saved map preference. Rotate with the
chart expanded so a stale landscape layout is also caught in portrait.
"""
import json
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted


LANDSCAPE = dict(width=915, height=360)
PORTRAIT = dict(width=412, height=892)

measure = """() => {
    const issues=[], controls={}, buttons={};
    const visible=e=>e?.checkVisibility({visibilityProperty:true,opacityProperty:true});
    const box=e=>{
        const {left,top,right,bottom}=e.getBoundingClientRect();
        return [left,top,right,bottom].map(v=>Math.round(v*100)/100);
    };
    const map=document.querySelector('.flight-map');
    const chart=visible(map)?box(map):null;
    if(chart && (chart[0]<-1 || chart[1]<-1 || chart[2]>innerWidth+1 || chart[3]>innerHeight+1))
        issues.push('chart outside viewport');
    for(const el of document.querySelectorAll(
            '#touch-stick,#touch-pilot button,.hud-actions button,#arena-toggle,#arena-bail')){
        if(!visible(el)) continue;
        const name=el.id || el.dataset.input;
        const [l,t,r,b]=controls[name]=box(el);
        if(!chart) continue;
        const dx=Math.min(chart[2],r)-Math.max(chart[0],l);
        const dy=Math.min(chart[3],b)-Math.max(chart[1],t);
        if(dx>0.5 && dy>0.5)
            issues.push(name+' overlaps chart by '+dx.toFixed(1)+' × '+dy.toFixed(1)+' px');
    }
    if(chart) for(const el of map.querySelectorAll('button')){
        const name=el.getAttribute('aria-label');
        const [l,t,r,b]=buttons[name]=box(el);
        if(el.disabled) continue;
        const hit=document.elementFromPoint((l+r)/2,(t+b)/2);
        if(!el.contains(hit)) issues.push(name+' covered by '+(hit?.id || hit?.tagName || 'viewport edge'));
    }
    return {viewport:[innerWidth,innerHeight],chart,buttons,controls,issues};
}"""


def capture(page, prefix, side, orientation, expanded, reports):
    page.wait_for_function("""({width:w,height:h})=>{
        const r=document.querySelector('#hud-root').getBoundingClientRect();
        return Math.abs(r.width-w)<2 && Math.abs(r.height-h)<2;
    }""", arg=LANDSCAPE if orientation == 'landscape' else PORTRAIT, timeout=5000)
    page.wait_for_timeout(300)  # viewport resize, map redraw and CSS transitions
    for selector in ('#touch-fire', '#touch-stick', '#touch-flaps', '#btn-hud-cam', '#arena-toggle'):
        expect(page.locator(selector)).to_be_visible()
    if side == 'off':
        expect(page.locator('.flight-map')).to_be_hidden()
    else:
        expect(page.locator('.flight-map canvas')).to_be_visible()
        expect(page.locator('.flight-map-bar [aria-expanded]')).to_have_attribute(
            'aria-expanded', str(expanded).lower())
    name = f'{orientation}-{side}' + ('-expanded' if expanded else '')
    data = reports[name] = page.evaluate(measure)
    if side != 'off':
        left, _, right, _ = data['chart']
        if (left + right < data['viewport'][0]) != (side == 'left'):
            data['issues'].append('map on wrong side')
    page.screenshot(path=f'{prefix}-{name}.png', scale='css')
    print(name, data['chart'], data['issues'] or 'clear', flush=True)
    return data


def sortie(browser, url, prefix, side, reports):
    page = browser.new_page(viewport=LANDSCAPE, is_mobile=True, has_touch=True, device_scale_factor=3.5)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        page.goto(url)
        page.tap('#flight-settings-open')
        panel = page.locator('#flight-settings')
        for name, value in [('controls', 'touch'), ('view', 'chase'), ('side', side)]:
            panel.locator(f'[name={name}]').select_option(value)
        panel.locator('button[type=submit]').tap()
        expect(page.locator('html')).to_have_attribute('data-map-side', side)
        choose_sortie(page, 'dogfight', touch=True)
        for field, value in [('fight-rules', 'arena'), ('pacific-map', 'lagoon'),
                             ('pacific-plane', 'corsair'), ('bot-enemies', '15'),
                             ('enemy-skill', 'cadet'), ('arena-collisions', 'off')]:
            page.select_option('#'+field, value)
        page.tap('#btn-run')
        expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(15)
        expect(page.locator('#arena-toggle')).to_have_attribute('aria-expanded', 'false')
        def toggle(snapshot):
            # If the button is covered, preserve that failure and use the
            # normal shortcut to continue collecting the remaining layouts.
            if any('Toggle chart size' in issue for issue in snapshot['issues']):
                page.keyboard.press('n')
            else:
                page.locator('.flight-map-bar [aria-expanded]').tap(timeout=3000)

        landscape = capture(page, prefix, side, 'landscape', False, reports)
        if side != 'off':
            toggle(landscape)
            capture(page, prefix, side, 'landscape', True, reports)
        page.set_viewport_size(PORTRAIT)
        if side != 'off':
            portrait = capture(page, prefix, side, 'portrait', True, reports)
            toggle(portrait)
        capture(page, prefix, side, 'portrait', False, reports)
        assert not errors, errors
    finally:
        page.close()


if __name__ == '__main__':
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid gallery label')
    prefix = Path('screenshots') / f'{label}-map'
    prefix.parent.mkdir(exist_ok=True)
    expect.set_options(timeout=10000)
    reports = {}
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            for side in ('right', 'left', 'off'):
                sortie(browser, url, prefix, side, reports)
        finally:
            browser.close()
            prefix.with_suffix('.json').write_text(json.dumps(reports, indent=2), encoding='utf-8')
    failures = {name: row['issues'] for name, row in reports.items() if row['issues']}
    assert not failures, failures
