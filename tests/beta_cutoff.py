"""Run with hosted.py --only beta_cutoff and a real short-lived hosted trial."""
import os
import re

from playwright.sync_api import expect, sync_playwright


url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Run through tests/hosted.py --only beta_cutoff')
duration = int(os.environ['MAYDAY_BETA_SECONDS'])
expect.set_options(timeout=15000)


def flights(page):
    return page.evaluate("JSON.parse(localStorage.getItem('mayday.pilotLog.v1') || '[]')")


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader', '--mute-audio'])
    try:
        page = browser.new_page(viewport=dict(width=1280, height=720))
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        # Observe the actual relay result. Keep the real socket so we can drop
        # the connection after the debrief without rewriting any game messages.
        page.add_init_script("""
          window.WebSocket = class extends WebSocket {
            constructor(...args) {
              super(...args);
              this.addEventListener('message', event => {
                if (typeof event.data !== 'string') return;
                const packet = JSON.parse(event.data);
                if (packet.kind !== 'arenaState' || !packet.data.betaEnded || window.cutoff) return;
                window.cutoff = packet.data;
                window.dropArena = () => this.close(1000, 'End of test round');
                this.addEventListener('close', () => { window.arenaClosed = true; });
              });
            }
          };
        """)
        page.goto(url + '/?host=1')
        expect(page.locator('#link-room-code')).to_have_text(re.compile(r'^\d{5}$'))
        lobby = page.locator('#link-beta-clock')
        expect(lobby).to_be_visible()
        expect(lobby).to_have_text(re.compile(r'^00:[0-5]\d$'))
        first = lobby.text_content()
        assert 0 < int(first[-2:]) <= duration, first
        expect(lobby).not_to_have_text(first, timeout=4000)
        print('Hosted lobby clock started at', first)

        page.click('#link-back')
        page.click('[data-sortie=dogfight]')
        page.select_option('#fight-rules', 'arena')
        page.select_option('#bot-enemies', '2')
        page.select_option('#enemy-skill', 'ace')
        page.click('#btn-run')
        rows = page.locator('#arena-scores tbody tr')
        expect(rows).to_have_count(3, timeout=30000)
        expect(page.locator('#arena-scores tr[data-bot=ace]')).to_have_count(2)
        timer = page.locator('#arena-beta-clock')
        expect(timer).to_be_visible()
        expect(timer).to_have_text(re.compile(r'Beta.*00:[0-5]\d', re.I))
        assert int(timer.text_content()[-2:]) < int(first[-2:])
        assert not flights(page)
        result = page.locator('#arena-results')
        expect(result).to_be_visible(timeout=(duration+15)*1000)
        expect(result.locator('.arena-kicker')).to_contain_text('Free-for-all')
        expect(result.locator('.arena-kicker')).to_contain_text('Final standings')
        expect(timer).to_have_text('Beta ended')
        expect(page.locator('#arena-rematch')).to_be_hidden()
        expect(page.locator('#arena-waiting')).to_be_hidden()
        expect(page.locator('#arena-lobby')).to_have_text('Main menu')
        final = page.evaluate('window.cutoff')
        assert final['betaSeconds'] == 0 and final['betaEnded'] is True
        standings = final['rows']
        human, = [r for r in standings if not r.get('bot')]
        scores = {r['id']: r['kills']*1000 + r['assists']*250 for r in standings}
        leaders = [key for key, score in scores.items() if score == max(scores.values())]
        if len(leaders) == 1:
            assert final['winner'] == 'ffa' and final['winnerId'] == leaders[0], final
            expect(page.locator('#arena-winner')).to_have_text(final['winnerName']+' WINS')
            expect(page.locator('#arena-scores tr[data-winner]')).to_have_count(1)
            outcome = 'Victory' if human['id'] == leaders[0] else 'Defeat'
        else:
            assert final['winner'] == 'draw' and 'winnerId' not in final, final
            expect(page.locator('#arena-winner')).to_have_text('DRAW')
            expect(page.locator('#arena-scores tr[data-winner]')).to_have_count(0)
            outcome = 'Draw'
        saved, = flights(page)
        assert (saved['mode'], saved['result']) == ('Free-for-all', outcome), saved
        assert saved['seconds'] > 0 and saved['score'] == scores[human['id']], saved
        assert all(saved[key] == human[key] for key in ('kills','deaths','assists')), saved
        print('Cutoff standings and logbook agree', outcome, scores)

        before = result.inner_text()
        page.evaluate('window.dropArena()')
        page.wait_for_function('window.arenaClosed === true')
        expect(result).to_be_visible()
        expect(page.locator('#crew-link')).to_be_hidden()
        expect(page.locator('#lobby-root')).to_be_hidden()
        assert result.inner_text() == before
        page.click('#arena-lobby')
        expect(page.locator('#lobby-root')).to_be_visible()
        expect(page.locator('.resume-note')).to_be_hidden()
        page.click('#btn-pilot-log')
        history = page.locator('#pilot-log-history li')
        expect(history).to_have_count(1)
        expect(history).to_contain_text('Free-for-all')
        expect(history).to_contain_text(outcome)
        assert flights(page) == [saved], 'Duplicate or modified flight after disconnect'
        assert not errors, errors
        print('Disconnected debrief retained final standings and one flight')
    finally:
        browser.close()
