"""Fly Wānaka → Milford Sound → Wānaka in one room, observing the actual relay frames."""
from playwright.sync_api import expect, sync_playwright
from queenstown_battle import live, lobby, pair

assert not live, 'Run on the local relay with tests/hosted.py --only milford_switch'
expect.set_options(timeout=45000)


def regions(data):
    return tuple(key for key in ('milford', 'wanaka', 'queenstown', 'tasmanArena', 'alpineRescue')
                 if data.get(key))


def check(browser):
    plans = []
    flights = {}

    def inspect(message):
        if message.get('kind') == 'flightPlan':
            plans.append(message['data'])
        if message.get('t') == 'snap':
            x = message.get('x') or {}
            if x.get('flightId') is not None:
                flights.setdefault(x['flightId'], set()).add((
                    regions(x), x.get('alpineFlight'), x.get('alpineModel'),
                    x.get('alpineStart'), x.get('alpineSpawn')))

    host, wing, room, errors = pair(browser, 'coop-wanaka', inspect)
    downloads = {host: [], wing: []}
    for page in downloads:
        page.on('request', lambda request, fired=page: downloads[fired].append(request.url)
                if request.url.endswith('/milford.bin') else None)
    legs = [('wanaka', 'NZWF', 'hawea', 'cessna'),
            ('milford', 'NZMF', 'falls', 'catalina'),
            ('wanaka', 'NZWF', 'air', 'cessna')]
    for index, (region, airport, start, model) in enumerate(legs):
        if index:
            host.click('#link-back')
            if host.locator('#group-multi').get_attribute('aria-expanded') != 'true':
                host.click('#group-multi')
            if region == 'milford':
                # Exercise the hidden battle picker as well as the previous shared flight.
                host.click('#list-multi [data-mode-choice=arena]')
                host.select_option('#pacific-map', 'wanaka')
                expect(host.locator('#map-brief')).to_contain_text('Lake Wānaka')
            host.click(f'#list-multi [data-mode-choice=coop-{region}]')
        host.select_option('#nz-plane', model)
        host.select_option('#nz-start', start)
        expect(wing.locator('#link-briefing')).to_have_attribute('data-map', region)
        wing.click('#link-back')
        for field, value in (('nz-plane', model), ('nz-start', start)):
            control = wing.locator('#' + field)
            expect(control).to_be_visible()
            expect(control).to_have_value(value)
            expect(control).to_be_disabled()
        for page in (host, wing):
            expect(page.locator('#pacific-map')).to_be_hidden()
            expect(page.locator('#lobby-root')).to_have_attribute('data-map', region)
            expect(page.locator('#link-room-code')).to_have_text(room)
        plan = plans[-1]
        assert plan['choice'] == 'coop-' + region and plan['map'] == region, plan
        assert regions(plan) == (region,), plan
        assert plan['wingMode'] == 'locked' and plan['selectable'] is False, plan
        fields = plan['fields']
        assert fields['nz-start'] == start and fields['nz-plane'] == model, fields
        assert fields['pacific-map'] not in ('wanaka', 'queenstown', 'milford', 'tasman'), fields
        if region == 'milford':
            # Both clients should have begun downloading the same terrain while
            # in the lobby. The pilot and chart must reuse that single request.
            for page in downloads:
                page.wait_for_function('''() => performance.getEntriesByType('resource')
                    .some(e => e.name.endsWith('/milford.bin'))''', timeout=15000)
                assert len(downloads[page]) == 1, downloads[page]
        host.click('#btn-run')
        for page in (host, wing):
            expect(page.locator('#hud-mission-pill')).to_contain_text(airport, timeout=60000)
            expect(page.locator('.flight-map-bar span').first).to_have_text(airport)
        expect(wing.locator('.formation-guide')).to_contain_text('Lead ·')
        expect(host.locator('.formation-guide')).to_contain_text('Wing ·')
        lobby(host, wing, room)
        assert len(flights) == index + 1, flights
        expected = ((region,), True, model, 'air', None if start == 'air' else start)
        assert list(flights.values())[-1] == {expected}, flights
        assert not errors, errors
        print(airport, start, model, 'matched on both pilots and relay', flush=True)
    assert all(len(requests) == 1 for requests in downloads.values()), downloads


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=[
        '--mute-audio', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'])
    try:
        check(browser)
    finally:
        browser.close()
