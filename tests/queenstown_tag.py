"""Fly both Air Tag roles over Queenstown or --wanaka, then switch to Tasman."""
import re
from time import monotonic

from playwright.sync_api import expect
from queenstown_battle import lobby, pair, regions, run, settings, shot, verify_wanaka


def check(browser):
    flights = {}
    starts = {}

    def observe_host(msg):
        if msg.get('t') == 'wing':
            starts.setdefault(msg['flightId'], {}).setdefault('wing', msg['s'][:3])

    def inspect(msg):
        if msg.get('t') != 'snap':
            return
        extra = msg.get('x') or {}
        if extra.get('nature') != 'tag':
            return
        starts.setdefault(extra['flightId'], {}).setdefault('lead', msg['s'][:3])
        flags, times = flights.setdefault(extra['flightId'], (set(), set()))
        flags.add((extra.get('map'), extra.get('tasmanArena'), bool(extra.get('queenstown')),
                   bool(extra.get('wanaka')), bool(extra.get('alpineFlight'))))
        frame = extra.get('airTag') or {}
        if len(frame.get('rows', [])) == 2:
            times.add(frame['time'])

    host, guest, room, errors = pair(browser, 'coop-tag', inspect, observe_host)
    for index, (region, chart) in enumerate(regions):
        if index:
            host.click('#link-back')
        host.select_option('#pacific-map', region)
        if region == 'wanaka':
            verify_wanaka(host)
        host.select_option('#nature-cloud', '700')
        settings(guest, region, ('nature-cloud', '700'))
        expect(host.locator('#link-count')).to_have_text('2 / 2 READY')
        host.click('#btn-run')
        roles = []
        for page, seat in ((host, 'lead'), (guest, 'wing')):
            tag = page.locator(f'#air-tag[data-map="{region}"]')
            expect(tag).to_be_visible(timeout=60000)
            expect(tag.locator('div')).to_contain_text(re.compile(r'#[12]/2\b'), timeout=45000)
            expect(tag).not_to_contain_text('Waiting for another pilot')
            expect(page.locator('.flight-map-bar span').first).to_have_text(chart)
            expect(page.locator('.flight-map canvas')).to_be_visible()
            roles.append(tag.locator('strong').inner_text().lower())
            print(chart, seat, tag.inner_text().replace('\n', ' / '), flush=True)
            if not index:
                shot(page, 'tag-'+seat)
        assert sum('evade' in role for role in roles) == 1 and sum(role.endswith(' it') for role in roles) == 1, roles
        deadline = monotonic()+12
        while monotonic() < deadline:
            if len(flights) == index+1:
                flags, times = list(flights.values())[-1]
                positions = starts.get(list(flights)[-1], {})
                if len(times) >= 2 and (region != 'wanaka' or len(positions) == 2):
                    break
            guest.wait_for_timeout(100)
        else:
            raise AssertionError([(f, len(t)) for f, t in flights.values()])
        assert flags == {('lagoon', True, region == 'queenstown', region == 'wanaka', False)}, flags
        if region == 'wanaka':
            for x, y, z in positions.values():
                assert (x+14400)**2+(z+8750)**2 < 1500**2 and y > 100, (x, y, z)
            print('Lake Wānaka tag starts', positions, flush=True)
        lobby(host, guest, room)
        for page in (host, guest):
            expect(page.locator('#air-tag')).to_be_hidden()
        assert not errors, errors


if __name__ == '__main__':
    run(check, 'tag')
