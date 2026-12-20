"""Run python -u tests/photo_arena.py on the current build or local GAME_URL."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

from crash_gallery import hosted
from hangar import drag
from photo_mode import difference, flight, sample


def standings(page):
    return page.evaluate("""() => {
        const read=id=>document.getElementById(id).textContent;
        return {clock:read('arena-clock'),sector:read('arena-sector'),kit:read('arena-kit-current'),
            teams:[...document.querySelectorAll('#arena-team-score [data-team]')].map(el=>el.textContent),
            rows:[...document.querySelectorAll('#arena-scores tbody tr')]
                .map(row=>[row.dataset.team,row.getAttribute('aria-current'),row.textContent])};
    }""")


def logbook(page):
    return page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') || '[]')")


def launch(page, model):
    page.click('[data-sortie=dogfight]')
    for key, value in [('fight-rules','teams'), ('team-limit','rotating'), ('team-minutes','3'),
                       ('bot-enemies','2'), ('bot-allies','1'), ('enemy-skill','cadet'),
                       ('ally-skill','cadet'), ('pacific-plane',model), ('arena-collisions','off')]:
        page.select_option('#'+key, value)
    page.click('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text('ISLAND HOP')
    expect(page.locator('#arena-kit-current')).to_contain_text(model.title())
    expect(page.locator('#arena-scores tr[data-bot=cadet]')).to_have_count(3)
    expect(page.locator('#arena-scores tr[aria-current=true]')).to_have_count(1)
    expect(page.locator('#arena-clock')).to_be_visible()
    expect(page.locator('#arena-sector')).to_contain_text('Sector 1')
    expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')


def check(page, url, prefix):
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('websocket', lambda ws: errors.append(ws.url))
    page.goto(url)
    launch(page, 'corsair')
    clock = page.locator('#arena-clock')
    camera = page.locator('#btn-hud-cam')
    resume = page.locator('.resume-note')
    dialog = page.locator('dialog#photo-mode')
    page.keyboard.press('v')
    expect(camera).to_contain_text('FPV')
    # Pause after a real tick, so a reset to the initial clocks also fails.
    expect(clock).to_have_text(re.compile('02:5[0-9]'))
    page.click('#btn-hud-lobby')
    expect(resume).to_be_visible()
    frozen, plane = standings(page), flight(page)
    assert not logbook(page)
    page.click('#btn-photo')
    expect(dialog).to_be_visible()
    expect(page.locator('#hud-root')).to_be_hidden()
    original = sample(page, page.screenshot())
    drag(page, dialog.locator('#photo-stage'), False)
    page.click('#photo-roll-right')
    # Both the round and the sector should have ticked twice if unpaused.
    page.wait_for_timeout(2200)
    expect(dialog).to_be_visible()
    moved = sample(page, page.screenshot(path=f'{prefix}-orbit.png'))
    assert difference(original, moved) > 1, 'Photo camera did not move'
    assert standings(page) == frozen and flight(page) == plane, 'Battle moved in photo mode'
    page.click('#photo-close')
    expect(dialog).to_be_hidden()
    expect(resume).to_be_visible()
    assert standings(page) == frozen and flight(page) == plane
    assert not logbook(page), 'Photo mode ended or logged the battle'

    resume.click()
    expect(camera).to_contain_text('FPV')
    expect(clock).to_be_visible()
    page.evaluate('async () => {for(let i=0;i<3;i++)await new Promise(requestAnimationFrame)}')
    live = standings(page)
    for field in ('kit','teams','rows'):
        assert live[field] == frozen[field], (field, live, frozen)
    assert abs(flight(page)['alt']-plane['alt']) < 5
    def clocks(state):
        minutes, seconds = map(int, state['clock'].split(':'))
        return minutes*60+seconds, int(re.search(r'Sector 1 · (\d+)s', state['sector'])[1])
    for before, after in zip(clocks(frozen), clocks(live)):
        assert 0 <= before-after <= 1, (frozen, live)
    expect(clock).not_to_have_text(live['clock'])
    expect(page.locator('#arena-sector')).not_to_have_text(live['sector'])
    page.keyboard.press('v')
    expect(camera).to_contain_text('LOCKED')
    page.screenshot(path=f'{prefix}-resumed.png')
    page.click('#btn-hud-lobby')
    page.click('#btn-finish-flight')
    expect(resume).to_be_hidden()
    saved = logbook(page)
    assert len(saved) == 1 and saved[0]['mode'] == 'Island Hop' and saved[0]['result'] == 'Departed', saved

    page.reload()
    expect(page.locator('[data-sortie=dogfight]')).to_be_visible()
    expect(page.locator('#btn-photo')).to_be_hidden()
    expect(resume).to_be_hidden()
    launch(page, 'zero')
    expect(dialog).to_be_hidden()
    expect(clock).not_to_have_text(clock.text_content())
    assert logbook(page) == saved
    assert not errors, errors
    print('Island Hop pause/resume', frozen['clock'], live['clock'], frozen['sector'], live['sector'],
          'one logged battle, fresh Zero launch', flush=True)


if __name__ == '__main__':
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid gallery label')
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    expect.set_options(timeout=15000)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            check(browser.new_page(viewport=dict(width=1280,height=720)), url, shots / f'{label}-photo-arena')
        finally:
            browser.close()
