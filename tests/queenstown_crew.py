"""Check paired flight via hosted.py --only queenstown_crew, wanaka_crew or milford_crew.

Run directly with --live for the public build. Add --late for a third pilot
joining the cold-start flight after the original two have loaded.
Use --ops instead for a touch navigator on the airborne C172 flight.
Add --wanaka to fly over Lake Hāwea, then return to NZWF.
Add --milford to fly past Stirling Falls, then return to NZMF.
"""
import json
from math import cos, dist, radians, sin
import sys
from time import monotonic

from playwright.sync_api import expect, sync_playwright
from queenstown_battle import live, lobby, pair, shots, url

wanaka = '--wanaka' in sys.argv
milford = '--milford' in sys.argv
if wanaka and milford:
    raise ValueError('Choose one flight region')
region, airport, spawn, destination = (
    ('milford', 'NZMF', 'falls', 'Stirling Falls') if milford
    else ('wanaka', 'NZWF', 'hawea', 'Lake Hāwea') if wanaka
    else ('queenstown', 'NZQN', 'bay', 'Lake Wakatipu'))
spacing, elevation = {'milford':(22, 3), 'wanaka':(28, 71), 'queenstown':(46, 47)}[region]


class WatchLead:
    """Attach the lead's passive socket observer before pair() opens the room."""
    def __init__(self, browser):
        self.browser = browser
        self.poses = {}
        self.attached = False

    def new_page(self, **options):
        page = self.browser.new_page(**options)
        if not self.attached:
            page.on('websocket', lambda ws: ws.on('framereceived', self.receive))
            self.attached = True
        return page

    def receive(self, raw):
        if isinstance(raw, str):
            msg = json.loads(raw)
            if msg.get('t') == 'wing' and msg.get('flightId') is not None:
                pilots = self.poses.setdefault(msg['flightId'], {})
                pilots.setdefault(msg['from'], []).append(msg['s'][:3])


def capture(page, label):
    suffix = '-live' if live else ''
    page.screenshot(path=shots/f'{region}-crew-{label}{suffix}.jpg', quality=94, scale='css',
                    mask=[page.locator('#link-room-code:visible, #link-invite:visible, '
                                       '#crew-link-open:visible, #link-code:visible')])


def verify_hud(page, model):
    pill = page.locator('#hud-mission-pill')
    expect(pill).to_contain_text(airport, timeout=60000)
    expect(pill).to_contain_text(model)
    expect(pill).to_contain_text('ASL')
    expect(page.locator('.flight-map-bar span').first).to_have_text(airport)
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    expect(page.locator('#crew-link')).to_be_hidden()


def verify_milford_queue(lead, wings):
    # Both paired and late-join runs launch with one wing. The five-slot
    # minimum keeps the lead fixed when a second wing arrives afterwards.
    for slot, (x, _, z) in enumerate([lead]+[w[-1] for w in wings]):
        station = 263+slot*22
        expected = (station*sin(radians(40)), station*cos(radians(40)))
        assert dist((x, z), expected) < 1, (slot, x, z, expected)


def wait_for_poses(page, watch, flights, index, count=1):
    end = monotonic()+20
    while monotonic() < end:
        if len(flights) == index+1:
            current = list(flights)[-1]
            pilots = watch.poses.get(current, {})
            if len(pilots) == count and min(map(len, pilots.values())) >= 5:
                lead = flights[current][-1]
                wings = list(pilots.values())
                if index or dist(wings[0][0], wings[0][-1]) > 3:
                    return lead, wings
        page.wait_for_timeout(100)
    raise AssertionError(('No matching wing motion', len(flights), [len(p) for p in watch.poses.values()]))


def navigate(ops, host, wing):
    ops.bring_to_front()
    grid = ops.locator(f'#link-destinations[data-map={region}]')
    expect(grid).to_be_visible(timeout=60000)
    view = ops.locator('#link-view')
    chart = ops.locator('canvas#link-alpine-chart')
    video = ops.locator('#link-video')
    expect(view).to_be_visible()
    expect(view.locator('option[value=chart]')).to_have_count(1)
    expect(view).to_have_value('chart')
    expect(chart).to_be_visible()
    expect(chart).to_have_attribute('data-map', region)
    expect(chart).to_have_attribute('data-destination', airport)
    expect(video).to_be_hidden()
    buttons = grid.locator('button')
    expect(buttons).to_have_count(9)
    for button in buttons.all():
        button.scroll_into_view_if_needed()
        expect(button).to_be_in_viewport(ratio=.95)
        button.tap(trial=True)
    runway = buttons.first
    expect(runway).to_have_text(airport)
    expect(runway).to_have_attribute('aria-pressed', 'true')
    waypoint = grid.get_by_role('button', name=destination, exact=True)
    expect(waypoint).to_have_text(destination)
    expect(waypoint).to_have_attribute('aria-pressed', 'false')
    waypoint.scroll_into_view_if_needed()
    expect(waypoint).to_be_in_viewport(ratio=.95)
    waypoint.tap()
    expect(host.locator('#run-guide')).to_contain_text(destination)
    expect(chart).to_have_attribute('data-destination', destination)
    expect(waypoint).to_have_attribute('aria-pressed', 'true')
    expect(runway).to_have_attribute('aria-pressed', 'false')
    expect(grid.locator('button[aria-pressed=true]')).to_have_count(1)
    expect(wing.locator('#run-guide')).to_contain_text(airport)
    expect(wing.locator('#run-guide')).not_to_contain_text(destination)
    grid.evaluate("element=>element.scrollIntoView({block:'center'})")
    capture(ops, spawn+'-ops')
    for element in [chart,view,buttons.first,buttons.last]:
        expect(element).to_be_in_viewport(ratio=.97,timeout=2500)
    capture(host, spawn+'-waypoint')
    view.select_option('nose')
    expect(chart).to_be_hidden()
    expect(video).to_be_visible()
    view.select_option('chart')
    expect(view).to_have_value('chart')
    expect(video).to_be_hidden()
    expect(chart).to_be_visible()
    expect(chart).to_have_attribute('data-map', region)
    expect(chart).to_have_attribute('data-destination', destination)
    expect(grid.locator('button[aria-pressed=true]')).to_have_text(destination)
    expect(host.locator('#run-guide')).to_contain_text(destination)
    chart.scroll_into_view_if_needed()
    capture(ops, spawn+'-chart')
    print(f'Touch Ops selected {destination} on the lead C172. Wing remained on {airport}.', flush=True)


def return_three(host, wing, third, room):
    host.bring_to_front()
    host.click('#btn-hud-lobby')
    host.click('#pause-end-match')
    for page in (host, wing, third):
        expect(page.locator('#crew-link.room-docked[open]')).to_be_visible()
        expect(page.locator('#link-room-code')).to_have_text(room)
        expect(page.locator('#link-names > div')).to_have_count(3)
        expect(page.locator('#hud-root')).to_be_hidden()


def check(browser):
    flights = {}
    launch = {}

    def snapshots(msg):
        if msg.get('t') == 'snap':
            extra = msg.get('x') or {}
            if extra.get('flightId') is not None:
                launch.setdefault(extra['flightId'], set()).add((
                    bool(extra.get('queenstown')), bool(extra.get('wanaka')), bool(extra.get('milford')),
                    extra.get('alpineFlight'), bool(extra.get('tasmanArena')),
                    extra.get('alpineModel'), extra.get('alpineStart'), extra.get('alpineSpawn')))
                flights.setdefault(extra['flightId'], []).append(msg['s'][:3])

    watch = WatchLead(browser)
    host, wing, room, errors = pair(watch, 'coop-'+region, snapshots)
    ops = None
    if '--ops' in sys.argv:
        ops = browser.new_page(viewport=dict(width=915, height=412), is_mobile=True, has_touch=True)
        ops.on('pageerror', lambda e: errors.append(('ops', str(e))))
        ops.goto(url+'/?crew=1&code='+room)
        ops.tap('[data-station=ops]')
        expect(host.locator('#link-count')).to_have_text('3 / 3 READY')
        host.bring_to_front()
    for index, (start, plane, model) in enumerate([(spawn, 'cessna', 'C172'), ('cold', 'catalina', 'PBY')]):
        if index:
            host.click('#link-back')
        host.select_option('#nz-plane', plane)
        host.select_option('#nz-start', start)
        expect(wing.locator('#link-briefing')).to_have_attribute('data-map', region)
        wing.click('#link-back')
        for selector, value in [('#nz-plane', plane), ('#nz-start', start)]:
            field = wing.locator(selector)
            expect(field).to_be_visible()
            expect(field).to_have_value(value)
            expect(field).to_be_disabled()
        expect(wing.locator('#pacific-map')).to_be_hidden()
        expect(host.locator('#link-count')).to_have_text('3 / 3 READY' if ops else '2 / 2 READY')
        host.click('#btn-run')
        for page in (host, wing):
            verify_hud(page, model)
            expect(page.locator('#run-guide')).to_contain_text('ENGINE OFF' if index else airport)
        lead, wings = wait_for_poses(host, watch, flights, index)
        expected = (region == 'queenstown', wanaka, milford, True, False, plane,
                    'cold' if index else 'air', None if index else spawn)
        assert list(launch.values())[-1] == {expected}, list(launch.values())[-1]
        guide = wing.locator('.formation-guide')
        expect(guide).to_contain_text('Lead ·')
        expect(guide).to_contain_text('°')
        expect(host.locator('.formation-guide')).to_contain_text('Wing ·')
        guide.click()
        expect(guide).to_contain_text('Bearing off')
        guide.click()
        expect(guide).to_contain_text('Lead ·')
        remote = wings[0][-1]
        separation = dist(lead, remote)
        if index:
            assert abs(separation-spacing) < (3 if region == 'queenstown' else 1), (lead, remote)
            assert abs(lead[1]-remote[1]) < 2, (lead, remote)
            assert all(elevation-1 < p[1] < elevation+5 for p in (lead, remote)), (lead, remote)
            if milford:
                verify_milford_queue(lead, wings)
        elif milford:
            # Check real airborne positions close to the Stirling Falls
            # spawn, including the first wing pose before either can turn.
            first = [list(flights.values())[-1][0], wings[0][0]]
            assert all(dist((x, z), (-5140, -7050)) < 1000 and y > 180 for x, y, z in first), first
        elif wanaka:
            # NZWF Hāwea start is at (1800, 510, -15800) over the upper lake.
            assert all(500 < p[0] < 3300 and p[2] < -14900 and p[1] > 350
                       for p in (lead, remote)), (lead, remote)
        else:
            assert lead[0] < -6000 and remote[0] < -6000 and min(lead[1], remote[1]) > 250, (lead, remote)
        print(start, model, 'lead and wing metres apart', round(separation, 1), flush=True)
        for page, seat in ((host, 'lead'), (wing, 'wing')):
            page.mouse.move(720, 450)
            capture(page, start+'-'+seat)
        if ops:
            navigate(ops, host, wing)
            return_three(host, wing, ops, room)
            expect(ops.locator('#link-navigation')).to_be_hidden()
            assert not errors, errors
            return
        wing.bring_to_front()
        wing.keyboard.press('Escape')
        expect(wing.locator('#pause-leave-match')).to_be_visible()
        expect(wing.locator('#pause-end-match')).to_be_hidden()
        expect(host.locator('#pause-screen')).to_be_hidden()
        wing.click('#pause-screen .resume-note')
        expect(wing.locator('#pause-screen')).to_be_hidden()
        verify_hud(wing, model)
        if index and '--late' in sys.argv:
            late = browser.new_page(viewport=dict(width=1280, height=720))
            late.on('pageerror', lambda e: errors.append(('late', str(e))))
            late.goto(url+'/?crew=1&code='+room)
            late.click('[data-station=wingman]')
            verify_hud(late, model)
            expect(late.locator('#run-guide')).to_contain_text('ENGINE OFF')
            lead, wings = wait_for_poses(host, watch, flights, index, count=2)
            gap = dist(wings[0][-1], wings[1][-1])
            if wanaka or milford:
                assert abs(gap-spacing) < 1, (wings[0][-1], wings[1][-1])
                assert all(elevation-1 < w[-1][1] < elevation+5 for w in wings), wings[-1][-1]
                assert abs(dist(lead, wings[1][-1])-2*spacing) < 1, (lead, wings[1][-1])
                if milford:
                    verify_milford_queue(lead, wings)
            else:
                assert gap > 32, wings[1][-1]
            capture(late, 'cold-late')
            return_three(host, wing, late, room)
        else:
            lobby(host, wing, room)
        assert not errors, errors


if __name__ == '__main__':
    expect.set_options(timeout=30000)
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=[
            '--enable-unsafe-swiftshader', '--mute-audio', '--disable-renderer-backgrounding',
            '--disable-background-timer-throttling'])
        try:
            check(browser)
        finally:
            browser.close()
