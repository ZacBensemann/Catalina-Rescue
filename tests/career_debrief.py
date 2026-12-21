"""Check earned XP, promotion and solo weapon unlock via hosted.py --only career_debrief."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run through the local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)


def flights(page):
    return page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') || '[]')")


def check_log(page, xp, count):
    page.tap('#btn-pilot-log')
    expect(page.locator('#pilot-log-rank')).to_have_text('Cadet' if xp < 30 else 'Pilot')
    expect(page.locator('#pilot-log-xp')).to_have_text(f'{xp} XP')
    expect(page.locator('#pilot-log-history > li')).to_have_count(count)
    page.tap('#pilot-log-close')


def check_layout(page, summary, name, action):
    # Both the award and the continuation button must fit in short landscape.
    page.set_viewport_size(dict(width=740, height=305))
    expect(summary).to_be_in_viewport(ratio=.98)
    expect(page.locator(action)).to_be_in_viewport(ratio=.98)
    clipped = summary.evaluate("""el => [el,...el.querySelectorAll('*')]
        .filter(n => n.clientWidth && (n.scrollWidth>n.clientWidth+1 ||
                n.scrollHeight>n.clientHeight+1)).map(n=>n.outerHTML.slice(0,100))""")
    assert not clipped, clipped
    page.screenshot(path=shots / f'career-{name}-phone.jpg', scale='css', quality=90)


def check(page):
    errors, sockets = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda ws: sockets.append(ws.url))
    page.goto(url)
    # Only the prior 29 XP are a fixture. The game earns and saves the rest.
    page.evaluate("""() => localStorage.setItem('mayday.pilotLog.v1', JSON.stringify([{
        aircraft:'PBY Catalina',mode:'Free Flight',at:Date.now()-600000,result:'Completed',
        score:0,seconds:299,kills:0,assists:0,deaths:0,rescued:0
    }]))""")
    page.reload()
    check_log(page, 29, 1)
    choose_sortie(page, 'dogfight', touch=True)
    # Loopback only. Keep this replay fixture to one kill using the legacy relay rule.
    page.eval_on_selector('#team-limit', "s => s.add(new Option('First to 1 kill', '1'))")
    for name, value in [('fight-rules','teams'), ('team-limit','1'), ('bot-enemies','3'),
                        ('bot-allies','2'), ('enemy-skill','ace'), ('ally-skill','ace')]:
        page.select_option('#'+name, value)
    page.tap('#btn-run')
    arena = page.locator('#arena-career')
    solo = page.locator('#end-career')
    active = page.locator('#arena-kit-current')
    expect(active).to_contain_text('Catalina')
    expect(active).not_to_contain_text('+15%')
    expect(arena).to_be_hidden()
    expect(page.locator('#arena-results')).to_be_visible(timeout=90000)
    expect(arena).to_be_visible()
    expect(arena).to_contain_text('+1 XP')
    expect(arena).to_contain_text('Promoted · Pilot')
    expect(arena).to_contain_text('30 / 120 XP')
    expect(arena).to_contain_text('Offline weapons +15% unlocked')
    expect(solo).to_be_hidden()
    check_layout(page, arena, 'promotion', '#arena-lobby')
    records = flights(page)
    assert len(records) == 2 and records[0]['mode'] == 'Team Deathmatch', records
    assert records[0]['result'] in ('Victory', 'Defeat'), records
    page.tap('#arena-lobby')
    page.reload()
    check_log(page, 30, 2)
    assert flights(page) == records, 'Reload duplicated the awarded match'
    print('A real one-kill match promoted Cadet to Pilot at 30 XP exactly once', flush=True)

    # A later solo crash gets its own XP summary without replaying the award.
    page.set_viewport_size(dict(width=915, height=360))
    choose_sortie(page, 'free', touch=True)
    page.select_option('#pacific-plane', 'catalina')
    page.tap('#btn-run')
    expect(page.locator('#hud-alt')).to_be_visible()
    expect(solo).to_be_hidden()
    page.keyboard.down('w')
    try:
        expect(page.locator('#duel-fate')).to_contain_text('IMPACT', timeout=75000)
    finally:
        page.keyboard.up('w')
    expect(solo).to_be_visible()
    later = flights(page)
    assert len(later) == 3 and later[1:] == records, later
    assert later[0]['mode'] == 'Free Flight' and later[0]['result'] == 'Defeat', later
    xp = int(round(sum(r['seconds'] for r in later)*1000) // 10000)
    expect(solo).to_contain_text(f'+{xp-30} XP')
    expect(solo).to_contain_text(f'{xp} / 120 XP')
    expect(solo).not_to_contain_text('Promoted')
    expect(solo).not_to_contain_text('unlocked')
    check_layout(page, solo, 'flight', '#btn-end-lobby')
    page.tap('#btn-end-lobby')
    page.reload()
    check_log(page, xp, 3)
    assert flights(page) == later, 'Reload duplicated the crash'
    choose_sortie(page, 'dogfight', touch=True)
    page.select_option('#fight-rules', 'arena')
    page.tap('#btn-run')
    expect(active).to_contain_text('+15%')
    expect(arena).to_be_hidden()
    expect(solo).to_be_hidden()
    assert not sockets, sockets
    assert not errors, errors
    print('Crash XP matched cumulative flight time. The new solo battle equipped the upgrade.')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--enable-gpu', '--use-angle=d3d11', '--enable-unsafe-swiftshader'])
    try:
        check(browser.new_page(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True))
    finally:
        browser.close()
