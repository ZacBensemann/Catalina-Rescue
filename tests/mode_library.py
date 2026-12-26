"""Browse flight presets on an isolated hosted build without starting a flight."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the local loopback hosted listener')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)


def check(browser, mobile):
    name = 'mobile' if mobile else 'desktop'
    page = browser.new_page(is_mobile=mobile, has_touch=mobile,
                            viewport=dict(width=844, height=390) if mobile else dict(width=1440, height=900))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    press = page.tap if mobile else page.click
    choices = page.locator('[data-mode-choice]:visible')
    solo = page.locator('#lobby-root.solo-browse')
    modes = solo.locator('#list-solo')
    setup = solo.locator('#solo-setup')
    room = page.locator('#crew-link')
    dock = page.locator('#crew-link.room-docked[open]')
    scene = page.locator('#dispatch-scene')
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    launch = page.locator('#btn-run')

    def preview(sortie, **attrs):
        for key, value in {'preview-sortie': sortie, **attrs}.items():
            expect(scene).to_have_attribute('data-' + key, value, timeout=18000)
        expect(page.locator('#lobby-root.scene-ready')).to_be_visible()

    def open_group(group):
        selector = f'[data-mode-group="{group}"]'
        press(selector)
        expect(page.locator(selector)).to_have_attribute('aria-expanded', 'true')
        expect(choices).to_have_count({'solo': 34, 'multi': 23}[group])
        if group == 'multi':
            expect(solo).to_have_count(0)
            expect(page.locator('#list-solo')).to_be_hidden()
            expect(dock).to_be_visible()
            expect(page.locator('[data-mode-choice=quick]')).to_be_focused()
        else:
            expect(room).to_be_hidden()
            expect(modes).to_be_visible()
            expect(setup).to_be_visible()
            if not mobile:
                left, right = modes.bounding_box(), setup.bounding_box()
                assert left['x'] + left['width'] <= right['x'] + 1, (left, right)

    def select(group, mode):
        if not page.locator('#list-'+group).is_visible():
            open_group(group)
        press(f'[data-mode-choice="{mode}"]')
        if group == 'solo' and mode != 'custom':
            expect(modes).to_be_visible()
            expect(setup).to_be_visible()
            expect(modes.locator(f'[data-mode-choice="{mode}"]')).to_have_attribute('aria-pressed', 'true')
            expect(page.locator('#group-solo')).to_have_attribute('aria-expanded', 'true')
        elif group == 'multi':
            panel = page.locator('#lobby-root.multi-browse #solo-setup')
            expect(panel).to_be_visible()
            left = page.locator('#group-multi').bounding_box()
            right = panel.bounding_box()
            assert left['x'] + left['width'] <= right['x'] and abs(left['y']-right['y']) <= 1, (left, right)
            expect(page.locator('#list-multi')).to_be_visible()
            expect(launch).to_have_text('Host / Join')
            if mode == 'quick':
                page.screenshot(path=shots / f'mode-multi-quick-{name}.png')
        else:
            expect(choices).to_have_count(0)
            expect(solo).to_have_count(0)
        expect(dock).to_have_count(0)

    def choose(group, mode, sortie, **fields):
        select(group, mode)
        expect(room).to_be_hidden()
        preview('tasman' if sortie in ('queenstown', 'alpine', 'wanaka', 'milford', 'fjord', 'skydive') else sortie)
        if 'fight_rules' in fields:
            expect(scene).to_have_attribute('data-rules', fields['fight_rules'])
        if 'pacific_start' in fields:
            expect(scene).to_have_attribute('data-start', fields['pacific_start'])
        expect(page.locator('[data-sortie][aria-pressed=true]')).to_have_attribute('data-sortie', sortie)
        for key, value in fields.items():
            expect(page.locator('#' + key.replace('_', '-'))).to_have_value(value)
        expect(launch).to_be_visible()
        expect(launch).to_be_enabled()

    try:
        page.goto(url)
        preview('run')
        expect(page.locator('[data-mode-group]:visible')).to_have_count(2)
        expect(page.locator('#group-solo')).to_have_attribute('aria-expanded', 'true')
        expect(modes).to_be_visible()
        expect(choices).to_have_count(34)
        expect(setup).to_be_visible()
        expect(room).to_be_hidden()
        expect(solo.locator(':focus')).to_have_count(0)
        page.screenshot(path=shots / f'mode-library-{name}.png')
        modes.locator('[data-mode-choice=run]').focus()
        page.keyboard.press('Escape')
        expect(choices).to_have_count(0)
        expect(solo).to_have_count(0)
        expect(page.locator('[data-mode-group=solo]')).to_have_attribute('aria-expanded', 'false')
        open_group('multi')
        expect(page.locator('[data-mode-choice=room]')).to_have_count(0)
        for control in ('#link-host', '#link-code', '#link-join'):
            expect(dock.locator(control)).to_be_visible()
        page.screenshot(path=shots / f'mode-multiplayer-{name}.png')
        page.keyboard.press('Escape')
        expect(choices).to_have_count(0)
        expect(room).to_be_hidden()
        expect(page.locator('[data-mode-group=multi]')).to_have_attribute('aria-expanded', 'false')
        expect(page.locator('[data-sortie="run"]')).to_have_attribute('aria-pressed', 'true')
        choose('solo', 'tasman', 'tasman')
        expect(scene).to_have_attribute('data-map', 'tasman')
        expect(page.locator('#nz-start')).to_be_visible()
        starts = page.locator('#nz-start')
        motueka = starts.evaluate('s => Array.from(s.options, o => o.value)')
        starts.select_option('rescue')
        expect(page.locator('#nz-plane')).to_be_disabled()
        choose('solo', 'queenstown', 'queenstown', nz_plane='cessna', nz_start='runway')
        expect(scene).to_have_attribute('data-map', 'queenstown')
        expect(page.locator('#nz-plane')).to_be_enabled()
        expect(page.locator('#nz-raft-entry')).to_be_hidden()
        expect(page.locator('.dispatch h2')).to_contain_text('NZQN')
        expect(launch).to_contain_text('Fly NZQN')
        assert starts.evaluate('s => Array.from(s.options, o => o.value)') == ['runway','cold','air','bay','peaks']
        for start in ('bay', 'peaks'):
            starts.select_option(start)
            preview('tasman', start=start)
        page.screenshot(path=shots / f'mode-queenstown-{name}.png')
        choose('solo', 'wanaka', 'wanaka', nz_plane='cessna', nz_start='runway')
        expect(page.locator('#list-multi [data-mode-choice=coop-wanaka]')).to_have_count(1)
        expect(page.locator('#nz-raft-entry')).to_be_hidden()
        expect(page.locator('.dispatch h2')).to_have_text('Wānaka · NZWF')
        expect(launch).to_have_text('Fly NZWF')
        wanaka=['runway','cold','air','bay','peaks','hawea']
        assert starts.evaluate('s => Array.from(s.options, o => o.value)') == wanaka
        for start in wanaka:
            starts.select_option(start)
            preview('tasman', map='wanaka', model='cessna', start=start)
        page.screenshot(path=shots / f'mode-wanaka-{name}.png')
        choose('solo', 'milford', 'milford', nz_plane='cessna', nz_start='bay')
        expect(page.locator('#list-multi [data-mode-choice=coop-milford]')).to_have_count(1)
        expect(page.locator('#pacific-map [value=milford]')).to_have_count(0)
        expect(page.locator('.dispatch h2')).to_have_text('Milford Sound · NZMF')
        expect(page.locator('#nz-start option:checked')).to_contain_text('Piopiotahi')
        preview('tasman', map='milford', model='cessna', start='bay')
        page.screenshot(path=shots / f'mode-milford-{name}.png')
        milford=['bay','peaks','falls','air','cold','runway']
        assert starts.evaluate('s => Array.from(s.options, o => o.value)') == milford
        for start in milford:
            starts.select_option(start)
            preview('tasman', map='milford', model='cessna', start=start)
        starts.select_option('falls')
        choose('multi','coop-milford','milford',nz_start='falls',nz_plane='cessna')
        expect(page.locator('[data-mode-choice=coop-milford]')).to_have_attribute('aria-pressed','true')
        expect(page.locator('#match-fields > p').first).to_contain_text('Wingman')
        for control in ('pacific-map','nz-raft-entry','arena-weapon','alpine-options','battle-options'):
            expect(page.locator('#'+control)).to_be_hidden()
        assert starts.evaluate('s => Array.from(s.options, o => o.value)') == milford
        for start in milford:
            starts.select_option(start)
            preview('tasman',map='milford',model='cessna',start=start)
        page.screenshot(path=shots / f'mode-milford-shared-{name}.png')
        choose('solo','milford','milford',nz_start='runway',nz_plane='cessna')
        expect(page.locator('#match-fields > p').first).not_to_contain_text('Wingman')
        choose('multi','coop-wanaka','wanaka',nz_start='hawea',nz_plane='cessna')
        expect(page.locator('[data-mode-choice=coop-wanaka]')).to_have_attribute('aria-pressed','true')
        expect(page.locator('#match-fields > p').first).to_contain_text('Wingman')
        for control in ('pacific-map','nz-raft-entry','arena-weapon','alpine-options','battle-options'):
            expect(page.locator('#'+control)).to_be_hidden()
        assert starts.evaluate('s => Array.from(s.options, o => o.value)') == wanaka
        for start in wanaka:
            starts.select_option(start)
            preview('tasman',map='wanaka',model='cessna',start=start)
        choose('multi','coop-queenstown','queenstown',nz_start='peaks')
        expect(starts.locator('[value=hawea]')).to_have_count(0)
        choose('solo','wanaka','wanaka',nz_start='hawea')
        expect(page.locator('#match-fields > p').first).not_to_contain_text('Wingman')
        choose('solo','queenstown','queenstown',nz_start='peaks')
        expect(starts.locator('[value=hawea]')).to_have_count(0)
        preview('tasman',map='queenstown',start='peaks')
        for group, mode in [('solo','fjord'), ('multi','coop-fjord')]:
            choose(group, mode, 'fjord', fjord_route='0')
            preview('tasman', map='milford', model='corsair', start='air')
            expect(page.locator('.dispatch h2')).to_have_text('Fjord Pursuit')
            expect(page.locator('#match-fields > p').first).to_contain_text('below 300 m')
            for control in ('nz-options','pacific-options','aircraft-options','escort-options','naval-options','alpine-options'):
                expect(page.locator('#'+control)).to_be_hidden()
            expect(page.locator('#fjord-route option')).to_have_text(['Sound to Sea','Homeward Run','Stirling Switchback'])
            for route, finish in enumerate(('Tasman Sea','Bowen approach','Open channel')):
                page.select_option('#fjord-route',str(route))
                expect(page.locator('#fjord-route-note')).to_contain_text(finish)
            if group=='solo':
                expect(launch).to_have_text('Start pursuit')
            page.screenshot(path=shots / f'mode-{mode}-{name}.png')
            page.select_option('#fjord-route','0')
        for group, mode in [('solo','alpine'), ('multi','coop-alpine')]:
            choose(group, mode, 'alpine', alpine_route='0', alpine_entry='search')
            expect(page.locator('#fjord-options')).to_be_hidden()
            preview('tasman', map='queenstown', model='catalina', start='air')
            expect(page.locator('.dispatch h2')).to_have_text('Mountain Rescue')
            expect(page.locator('#alpine-route option')).to_have_count(3)
            for control in ('nz-options','pacific-options','aircraft-options','escort-options','naval-options'):
                expect(page.locator('#'+control)).to_be_hidden()
            note=page.locator('#alpine-route-note')
            seen=set()
            for route in ('0','1','2'):
                page.select_option('#alpine-route',route)
                seen.add(note.inner_text())
            assert len(seen)==3 and all(seen)
            page.select_option('#alpine-entry','final')
            expect(note).to_contain_text('Skip the ridge')
            if group=='solo':
                expect(launch).to_have_text('Practise pickup')
            page.select_option('#alpine-entry','search')
            page.select_option('#alpine-route','0')
            page.screenshot(path=shots / f'mode-{mode}-{name}.png')
        choose('multi', 'coop-queenstown', 'queenstown', nz_plane='cessna', nz_start='peaks')
        expect(page.locator('#alpine-options')).to_be_hidden()
        expect(page.locator('[data-mode-choice=coop-queenstown]')).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('#pacific-map')).to_be_hidden()
        expect(page.locator('#arena-weapon')).to_be_hidden()
        expect(page.locator('#nz-raft-entry')).to_be_hidden()
        expect(page.locator('#nz-plane')).to_be_enabled()
        for start in ('cold', 'air', 'bay', 'peaks', 'runway'):
            starts.select_option(start)
            preview('tasman', map='queenstown', start=start)
        choose('multi', 'coop-tasman', 'tasman')
        assert starts.evaluate('s => Array.from(s.options, o => o.value)') == motueka
        choose('solo', 'tasman', 'tasman')
        expect(scene).to_have_attribute('data-map', 'tasman')
        assert starts.evaluate('s => Array.from(s.options, o => o.value)') == motueka
        starts.select_option('abel')
        preview('tasman', start='abel')
        expect(page.locator('#nz-plane')).to_be_enabled()
        starts.select_option('runway')
        choose('solo', 'free', 'free', pacific_start='air', naval_count='0')
        choose('solo', 'deck', 'free', pacific_start='carrier')
        expect(page.locator('#pacific-plane')).to_have_value(re.compile(r'^(corsair|spitfire|zero|mustang)$'))
        choose('solo', 'naval', 'free', naval_count='3', pacific_start='air')
        choose('solo', 'breakwater', 'free', naval_count='breakwater')
        expect(page.locator('#pacific-start')).to_be_hidden()
        for group, mode in [('solo','coastal'), ('multi','coop-coastal')]:
            choose(group,mode,'free',naval_count='coastal',pacific_plane='mitchell',naval_entry='high',pacific_start='air')
            expect(page.locator('#pacific-start')).to_be_hidden()
            expect(page.locator('.dispatch h2')).to_have_text('Coastal Strike')
        for group, prefix in [('solo', 'solo-'), ('multi', '')]:
            choose(group, prefix + 'quick', 'dogfight', fight_rules='quick')
            expect(page.locator('#quick-play-plan')).to_be_visible()
            sections = ['battle-options', 'pacific-options', 'aircraft-options', 'escort-options']
            panel = setup if group == 'solo' else page
            controls = panel.locator(', '.join('#' + section + ':visible' for section in sections))
            expect(controls).to_have_count(len(sections))
            assert controls.evaluate_all('nodes => nodes.map(node => node.id)') == sections
            if group == 'solo':
                setup.locator('#pacific-map').select_option('rift')
                preview('dogfight', rules='quick', map='rift')
                expect(modes).to_be_visible()
                page.screenshot(path=shots / f'mode-solo-quick-{name}.png')
            choose(group, prefix + 'control', 'dogfight', fight_rules='teams', team_limit='control', round_end='kills')
            choose(group, prefix + 'flags', 'dogfight', fight_rules='teams', team_limit='flags')
            expect(page.locator('.dispatch h2')).to_have_text('Flag Run')
            for field in ('round-end', 'ffa-limit', 'team-minutes', 'quick-play-plan'):
                expect(page.locator('#' + field)).to_be_hidden()
            orders = page.locator('#battle-brief p')
            expect(orders).to_contain_text('10–1000 m')
            expect(orders).to_contain_text('First to 3 captures')
            expect(orders).to_contain_text('5 minutes')
            expect(orders).not_to_contain_text('overtime')
            choose(group, prefix + 'hop', 'dogfight', fight_rules='teams', team_limit='rotating', round_end='kills')
            choose(group, prefix + 'teams', 'dogfight', fight_rules='teams')
            expect(page.locator('#team-limit')).to_have_value(re.compile(r'^(10|15|20|30)$'))
            area=page.locator('#pacific-map')
            option=area.locator('[value=wanaka]')
            expect(option).to_have_js_property('disabled',False)
            expect(option).to_have_js_property('hidden',False)
            area.select_option('wanaka')
            preview('dogfight', rules='teams', map='wanaka', start='air')
            expect(page.locator('#map-brief')).to_contain_text('Glendhu Bay, Lake Wānaka')
            expect(page.locator('#pacific-start')).to_be_hidden()
            choose(group, prefix + 'arena', 'dogfight', fight_rules='arena', pacific_map='wanaka')
            preview('dogfight', rules='arena', map='wanaka', start='air')
            tag='tag' if group=='solo' else 'coop-tag'
            choose(group, tag, tag, pacific_map='wanaka')
            preview(tag, map='wanaka', model='corsair', start='air')
            expect(page.locator('#map-brief')).to_contain_text('Lake Wānaka')
            page.screenshot(path=shots / f'mode-wanaka-tag-{group}-{name}.png')
            choose(group, prefix + 'flags', 'dogfight', fight_rules='teams', team_limit='flags')
            expect(option).to_have_js_property('disabled',True)
            expect(option).to_have_js_property('hidden',True)
            expect(area).to_have_value('rift')
            preview('dogfight', rules='teams', map='rift')
        choose('solo', 'bots', 'dogfight', fight_rules='coop')
        choose('solo','qualification','qualification',deck_assist='manual')
        choose('solo','skydive','skydive',jump_zone='motueka',jump_start='run')
        preview('tasman',map='tasman',model='cessna',start='air')
        expect(page.locator('#nz-options')).to_be_hidden()
        expect(page.locator('#pacific-options')).to_be_hidden()
        expect(page.locator('#list-multi [data-sortie=skydive]')).to_have_count(0)
        for field in ('jump-zone','jump-start'):
            item=page.locator('#'+field)
            expect(item).to_be_visible()
            assert item.bounding_box()['height']>=44
        page.select_option('#jump-zone','wanaka')
        preview('tasman',map='wanaka',model='cessna',start='air')
        expect(page.locator('.dispatch h2')).to_have_text('Wānaka Skydive')
        expect(page.locator('#match-fields > p').first).to_contain_text('600 m')
        page.select_option('#jump-start','exit')
        expect(page.locator('#match-fields > p').first).to_contain_text('780 m')
        expect(launch).to_have_text('Start skydive')
        assert setup.evaluate('node => node.scrollWidth <= node.clientWidth+1')
        page.screenshot(path=shots / f'mode-skydive-wanaka-{name}.png')
        page.select_option('#jump-zone','motueka')
        preview('tasman',map='tasman',model='cessna',start='air')
        expect(page.locator('#jump-start')).to_have_value('exit')
        expect(page.locator('.dispatch h2')).to_have_text('Motueka Skydive')
        page.select_option('#jump-zone','wanaka')
        choose('solo','tasman','tasman')
        preview('tasman',map='tasman')
        expect(page.locator('#skydive-orders')).to_be_hidden()
        for mode in ('fire','hurricane','canyon','search','emergency','tag','cargo','precision'):
            choose('solo',mode,mode,nature_cloud='350')
        for mode in ('coop-fire','coop-tag','coop-volcano'):
            choose('multi',mode,mode)
        choose('solo', 'volcano', 'volcano', volcano_difficulty='veteran')
        expect(page.locator('#volcano-difficulty')).to_be_visible()
        expect(page.locator('#aircraft-options')).to_be_hidden()
        page.select_option('#volcano-difficulty', 'ace')
        expect(launch).to_have_text('Launch rescue')
        choose('solo', 'run', 'run')
        expect(page.locator('#volcano-difficulty')).to_be_hidden()
        expect(launch).to_contain_text('Fly rescue run')
        choose('solo', 'circuit', 'circuit')
        expect(launch).to_contain_text('Race the circuit')
        select('solo', 'custom')
        preview('custom')
        expect(page.locator('#btn-launch')).to_be_visible()
        press('#btn-back')
        for mode in ('formation', 'duel', 'series', 'coop'):
            select('multi', mode)
            press('#btn-run')
            expect(dock).to_be_visible()
            expect(page.locator('#crew-link:modal')).to_have_count(0)
            press('#link-close')
            expect(room).to_be_hidden()
            if mode == 'formation':
                preview('free')
            else:
                expect(page.locator('#fight-rules')).to_have_value(mode)
        expect(page.locator('#hud-root')).to_be_hidden()
        assert not errors, errors
        print(name, 'Room dock, Escape, previews and mode choices passed', flush=True)
    finally:
        page.close()


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio'])
    for mobile in (False, True):
        check(browser, mobile)
    browser.close()
