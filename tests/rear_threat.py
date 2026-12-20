"""Run python tests/rear_threat.py against local dist. Set GALLERY_LABEL for comparisons."""
import json
import math
import os
from pathlib import Path
import re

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


def check(browser, url, prefix, phone):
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
                    rows = packet['data']['rows']
                    pilot = next(row for row in rows if not row.get('bot'))
                    target, decoy = [row for row in rows if row.get('bot')]
                    # Slot zero starts northbound. The second contact stays in
                    # front, so a cleared ring cannot pass on an empty map.
                    x, y, z = (pilot['pose'] or [0, 550, 460])[:3]
                    target.update(name=stage, hp=0 if stage == 'Dead' else 100,
                                  team=pilot['team'] if stage == 'Ally' else 'blue',
                                  pose=[x+dx, y+dy, z+dz, 0, 0, 0, 1, 0, 0, -90])
                    decoy.update(name='Decoy', hp=100, team='blue',
                                 pose=[x+160, y, z-360, 0, 0, 0, 1, 0, 0, -72])
                    raw = json.dumps(packet)
            socket.send(raw)

        server.on_message(deliver)

    try:
        page.route_web_socket(url.replace('http:', 'ws:') + '/**', relay)
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        press = page.tap if phone else page.click
        press('#link-back')
        press('[data-sortie=dogfight]')
        for field, value in [('fight-rules', 'teams'), ('pacific-map', 'lagoon'),
                             ('bot-allies', '0'), ('bot-enemies', '2'),
                             ('enemy-skill', 'cadet'), ('arena-collisions', 'off')]:
            page.select_option('#'+field, value)
        press('#btn-run')
        expect(page.locator('#hud-reticle.combat-sight')).to_be_visible()
        chart = page.locator('.flight-map canvas')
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
        chart.evaluate(MAP_PROBE)
        cue = page.locator('#run-guide.rear-threat')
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
                check(browser, url, f'screenshots/{label}-rear-threat-{device}', device == 'phone')
        finally:
            browser.close()
