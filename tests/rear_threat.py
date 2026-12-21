"""Run python tests/rear_threat.py against local dist. Set GALLERY_LABEL for comparisons."""
import json
import math
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted


# Observe the real map's draw calls, including the location of the ring relative
# to the two contacts. Only instrument this canvas, after the pilot is airborne.
MAP_PROBE = """canvas => {
    const c = canvas.getContext('2d');
    const {fillRect, beginPath, arc, fill, stroke} = c;
    const m = window.rearMap = {frame:0, rings:[], foes:[]};
    let point;
    c.fillRect = function(...a) {
        if (this.fillStyle === '#123e50') {
            m.frame++; m.rings=[]; m.foes=[]; m.cx=a[2]/2; m.cy=a[3]/2;
        }
        return fillRect.apply(this,a);
    };
    c.beginPath = function() { point=null; return beginPath.call(this); };
    c.arc = function(...a) { point=a.slice(0,3); return arc.apply(this,a); };
    c.fill = function(...a) {
        if (point && this.fillStyle === '#ff4052') m.foes.push(point);
        return fill.apply(this,a);
    };
    c.stroke = function(...a) {
        if (point && this.strokeStyle === '#fff4d7') m.rings.push(point);
        return stroke.apply(this,a);
    };
}"""


def check(browser, url, prefix, phone, island_hop=False):
    page = browser.new_page(viewport=dict(width=915, height=360) if phone else dict(width=1280, height=720),
                            device_scale_factor=3.5 if phone else 1, is_mobile=phone, has_touch=phone)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    stage, dx, dy, dz = 'High', 0, 120, 410

    def relay(socket):
        server = socket.connect_to_server()

        def deliver(raw):
            if isinstance(raw, str):
                packet = json.loads(raw)
                if packet.get('kind') == 'arenaState':
                    state = packet['data']
                    rows = state['rows']
                    pilot = next(row for row in rows if not row.get('bot'))
                    target, decoy = [row for row in rows if row.get('bot')]
                    # Slot zero starts northbound. The second contact stays in
                    # front, so a cleared ring cannot pass on an empty map.
                    x, y, z = (pilot['pose'] or [0, 550, 460])[:3]
                    if island_hop:
                        # Exercise handoff instructions immediately, outside the
                        # current zone so altitude correction doesn't take over.
                        state['zone'].update(x=x+1800, z=z, remaining=7)
                    target.update(name=stage, hp=0 if stage == 'Dead' else 100,
                                  team=pilot['team'] if stage == 'Ally' else 'blue',
                                  pose=[x+dx, y+dy, z+dz, 0, 0, 0, 1, 0, 0, -90])
                    decoy.update(name='Decoy', hp=100, team='blue', model='corsair',
                                 pose=[x+160, y, z-360, 0, 0, 0, 1, 0, 0, -72])
                    if stage == 'Final':
                        state['winner'] = 'red'
                        target.update(hp=0)
                        decoy.update(hp=0, shotDown=True)
                    raw = json.dumps(packet)
            socket.send(raw)

        server.on_message(deliver)

    try:
        page.route_web_socket(url.replace('http:', 'ws:') + '/**', relay)
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        press = page.tap if phone else page.click
        press('#link-back')
        if island_hop:
            press('#flight-settings-open')
            page.select_option('#flight-settings [name=side]', 'off')
            press('#flight-settings button[type=submit]')
            expect(page.locator('html')).to_have_attribute('data-map-side', 'off')
        choose_sortie(page, 'dogfight', touch=phone)
        for field, value in [('fight-rules', 'teams'), ('pacific-map', 'lagoon'),
                             ('bot-allies', '0'), ('bot-enemies', '2'),
                             ('enemy-skill', 'cadet'), ('arena-collisions', 'off')]:
            page.select_option('#'+field, value)
        if island_hop:
            page.select_option('#team-limit', 'rotating')
        press('#btn-run')
        expect(page.locator('#hud-reticle.combat-sight')).to_be_visible()
        chart = page.locator('.flight-map canvas')
        if island_hop:
            expect(page.locator('.flight-map')).to_be_hidden()
        else:
            expect(chart).to_be_visible()
        if phone:
            expect(page.locator('#touch-stick')).to_be_visible()
        renderer = page.evaluate("""() => {
            const gl=document.querySelector('#game-canvas').getContext('webgl2');
            const ext=gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
        }""")
        print(prefix, renderer, flush=True)
        assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
        assert not re.search(r'warp|swiftshader|basic render', renderer, re.I), renderer
        cue = page.locator('#run-guide.rear-threat')
        if island_hop:
            guide = page.locator('#run-guide')
            expect(page.locator('#arena-sector')).to_have_text('Sector 1 · 7s')
            expect(cue).to_have_text(re.compile(r'NEXT 2 · \d{3}° / CHECK 6$'))
            expect(cue).to_be_in_viewport(ratio=1)
            assert cue.evaluate('el => el.scrollWidth <= el.clientWidth + 1'), cue.inner_text()
            print('Island Hop, map off', cue.inner_text(), flush=True)
            page.screenshot(path=f'{prefix}-island-hop.png', scale='css')
            stage = 'Ally'
            expect(page.locator('#arena-scores tr[data-bot]').filter(has_text=stage)).to_have_count(1)
            expect(cue).to_have_count(0)
            expect(guide).to_have_text(re.compile(r'NEXT 2 · \d{3}°$'))
            assert not errors, errors
            return
        chart.evaluate(MAP_PROBE)
        for stage, dx, dy, dz, warning in [
            ('High', 0, 120, 410, 'CHECK 6 · HIGH +120m'),
            ('Low', -210, -120, 410, 'CHECK 7 · LOW −120m'),
            ('Ally', -210, -120, 410, None),
            ('Level', 210, 0, 410, 'CHECK 5 · LEVEL'),
            ('Ahead', -210, 0, -410, None),
            ('Return', 0, 0, 410, 'CHECK 6 · LEVEL'),
            ('Dead', 0, 0, 410, None),
        ]:
            # Wait for this specific update before checking for absence.
            expect(page.locator('#arena-scores tr[data-bot]').filter(has_text=stage)).to_have_count(1)
            frame = page.evaluate('() => window.rearMap.frame')
            page.wait_for_function('f => window.rearMap.frame >= f+3', arg=frame, timeout=5000)
            if warning:
                expect(cue).to_be_in_viewport(ratio=1)
                expect(cue).to_have_text(re.compile('^'+re.escape(warning)+r' · \d+m$'))
                distance = int(cue.inner_text().split(' · ')[-1][:-1])
                assert abs(distance-math.hypot(dx, dy, dz)) < 50, (stage, distance)
            else:
                expect(cue).to_have_count(0)
                expect(page.locator('#run-guide')).not_to_contain_text('CHECK ')
            m = page.evaluate('() => window.rearMap')
            assert len(m['foes']) == (1 if stage in ('Ally', 'Dead') else 2), (stage, m)
            assert len(m['rings']) == int(bool(warning)), (stage, m)
            if warning:
                x, y, radius = m['rings'][0]
                assert y > m['cy'] and (not dx or dx*(x-m['cx']) > 0), (stage, m)
                assert any((x, y) == (u, v) and radius > r for u, v, r in m['foes']), (stage, m)
            if stage in ('High', 'Low', 'Ally'):
                page.screenshot(path=f'{prefix}-{stage.lower()}.png', scale='css')
            print(stage, warning or 'clear', m['rings'], flush=True)
        stage = 'Final'
        expect(page.locator('#duel-fate')).to_contain_text('FINAL KILL  /  AIRFRAME DESTROYED', timeout=6000)
        page.wait_for_timeout(360)
        expect(page.locator('#arena-results')).to_be_hidden()
        page.screenshot(path=f'{prefix}-final.png', scale='css')
        expect(page.locator('#arena-results')).to_be_visible(timeout=8000)
        print('Final Corsair replay before results', flush=True)
        assert not errors, errors
    finally:
        page.close()


if __name__ == '__main__':
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid GALLERY_LABEL')
    Path('screenshots').mkdir(exist_ok=True)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            for device in ('desktop', 'phone'):
                for island_hop in (False, True):
                    check(browser, url, f'screenshots/{label}-rear-threat-{device}', device == 'phone', island_hop)
        finally:
            browser.close()
