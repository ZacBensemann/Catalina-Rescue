"""Run python tests/hosted.py --only tasman_crew against the local game build.
Exercise the full rescue using two actual taps on an emulated mobile Ops station.
"""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated loopback listener from hosted.py')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def check(browser):
    host = browser.new_page(viewport=dict(width=1280, height=720))
    ops = browser.new_page(viewport=dict(width=915, height=412), is_mobile=True, has_touch=True)
    errors = []
    pilot = host.locator('#tasman-rescue')
    station = ops.locator('#link-rescue')
    signal = ops.locator('[data-action=repair]')
    progress = station.locator('progress')

    def capture(step, both=False):
        ops.screenshot(path=shots / f'tasman-crew-ops-{step}.jpg', quality=94, scale='css')
        if both:
            host.screenshot(path=shots / f'tasman-crew-pilot-{step}.jpg', quality=94, scale='css')

    def observe(panel):
        # The saved confirmation is deliberately brief before the debrief opens.
        # Record transitions even when a browser screenshot takes a full second.
        panel.evaluate("""el => {
          window.raftPhases = [];
          const record = () => {
            const phase = el.dataset.phase;
            if (phase && phase !== window.raftPhases.at(-1)) window.raftPhases.push(phase);
          };
          new MutationObserver(record).observe(el, {attributeFilter:['data-phase']});
          record();
        }""")

    def phase(name, timeout):
        expect(pilot).to_have_attribute('data-phase', name, timeout=timeout)
        expect(station).to_have_attribute('data-phase', name, timeout=8000)
        expect(pilot).to_be_visible()
        expect(station).to_be_visible()
        expect(station.locator('#link-rescue-hint')).to_have_text(re.compile(r'\S'))
        expect(host.locator('#hud-end-modal')).to_be_hidden()
        print(name, station.inner_text(), flush=True)

    def tap(label):
        expect(signal).to_have_text(label)
        expect(signal).to_be_enabled()
        signal.scroll_into_view_if_needed()
        expect(signal).to_be_in_viewport(ratio=.98)
        assert signal.evaluate("""el => {
          const b=el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
        }"""), 'Mobile Ops action is covered'
        capture('signal' if label == 'Send SOS' else 'flare', both=True)
        signal.tap()

    for page in (host, ops):
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    try:
        host.goto(url + '/?host=1')
        code = host.locator('#link-room-code')
        expect(code).to_have_text(re.compile(r'^\d{5}$'))
        ops.goto(url + '/?crew=1&code=' + code.inner_text())
        ops.tap('[data-station=ops]')
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#link-back')
        if host.locator('#group-multi').get_attribute('aria-expanded') != 'true':
            host.click('#group-multi')
        host.click('#list-multi [data-mode-choice=coop-tasman]')
        host.select_option('#nz-start', 'rescue')
        expect(host.locator('#nz-plane')).to_have_value('catalina')
        expect(host.locator('#nz-plane')).to_be_disabled()
        expect(ops.locator('#link-plan')).to_contain_text('Liferaft drill')
        host.click('#btn-run')
        phase('signal', 60000)
        expect(ops.locator('#link-instruments')).to_contain_text('Life raft')
        expect(ops.locator('#link-instruments')).not_to_contain_text('kt')
        observe(pilot)
        observe(station)
        tap('Send SOS')

        phase('approach', 8000)
        expect(signal).to_be_disabled()
        expect(host.locator('#raft-signal')).to_be_hidden()
        expect(ops.locator('#link-rescue-range')).to_contain_text(re.compile(r'\d+ m'))
        ops.wait_for_function("document.querySelector('#link-rescue progress').value > 20", timeout=45000)
        capture('approach')
        phase('flare', 90000)
        assert 76 <= progress.evaluate('el=>el.value') <= 79
        # The first tap must not be reused to start pickup.
        expect(host.locator('#raft-signal')).to_be_visible()
        tap('Fire flare')

        phase('pickup', 8000)
        expect(signal).to_be_disabled()
        expect(progress).to_be_visible()
        ops.wait_for_function("document.querySelector('#link-rescue progress').value > 80", timeout=30000)
        capture('pickup')
        expect(host.locator('#end-title')).to_have_text('Crew rescued', timeout=60000)
        expect(host.locator('#hud-end-modal')).to_be_visible()
        expect(ops.locator('#link-result h2')).to_have_text('Crew rescued', timeout=10000)
        phases = ['signal', 'approach', 'flare', 'pickup']
        assert host.evaluate('window.raftPhases') == phases + ['saved']
        assert ops.evaluate('window.raftPhases') in (phases, phases + ['saved'])
        capture('saved', both=True)
        assert not errors, errors
        print('Tasman pilot and mobile Ops completed a two-tap rescue.', flush=True)
    except Exception:
        print('Tasman rescue failure', pilot.all_text_contents(), station.all_text_contents(), errors, flush=True)
        capture('failure', both=True)
        raise


if __name__ == '__main__':
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--mute-audio', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
