"""Hosted Edge voice check with synthetic microphone input and real WebRTC."""
import os
import re
from time import monotonic

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Voice checks require the isolated local hosted server')

# Observe the browser's actual tracks and connections without replacing media,
# SDP, ICE or signaling. Keep references after leaving to check teardown.
observe = """
window.calls = [];
window.mics = [];
window.links = [];
window.senders = [];
const devices = navigator.mediaDevices;
const capture = devices.getUserMedia.bind(devices);
devices.getUserMedia = async constraints => {
    calls.push(constraints);
    const stream = await capture(constraints);
    mics.push(...stream.getAudioTracks());
    return stream;
};
window.RTCPeerConnection = class extends RTCPeerConnection {
    constructor(...args) {
        super(...args);
        links.push(this);
    }
    addTrack(track, ...streams) {
        senders.push(track);
        return super.addTrack(track, ...streams);
    }
};
window.received = async () => {
    const reports = await Promise.all(links.map(pc => pc.getStats()));
    return reports.flatMap(report => [...report.values()])
        .filter(r => r.type === 'inbound-rtp' && r.kind === 'audio')
        .map(r => ({bytes:r.bytesReceived, packets:r.packetsReceived,
                    energy:r.totalAudioEnergy}));
};
"""


def open_voice(page):
    page.click('#voice-toggle')
    expect(page.locator('#voice-panel')).to_be_visible()
    assert page.evaluate('calls.length === 0 && links.length === 0')


def opt_in(page):
    page.click('#voice-enable')
    page.wait_for_function("""mics.length === 1 && mics[0].readyState === 'live' &&
                              !mics[0].enabled""")
    assert page.evaluate('calls.length === 1 && !!calls[0].audio && !calls[0].video')


def connected(page, count):
    expect(page.locator('#voice-status')).to_contain_text(f'{count} connected')
    expect(page.locator('audio[data-voice-peer]')).to_have_count(count)
    page.wait_for_function(
        "n => links.filter(pc => pc.connectionState === 'connected').length === n",
        arg=count)


def energy(reports):
    return sum(r.get('energy') or 0 for r in reports)


def audible(page, baseline=0):
    deadline = monotonic() + 15
    while monotonic() < deadline:
        reports = page.evaluate('received()')
        # A disabled Chromium track can accumulate tiny amounts of codec noise.
        if energy(reports) - baseline > 1e-5:
            return reports
        page.wait_for_timeout(100)
    raise AssertionError(f'No decoded audio energy: {reports}')


def released(page):
    page.wait_for_function("""mics[0].readyState === 'ended' &&
                              senders.length && senders.every(track => track.readyState === 'ended') &&
                              links.every(pc => pc.signalingState === 'closed')""")
    expect(page.locator('audio[data-voice-peer]')).to_have_count(0)


expect.set_options(timeout=30000)
with sync_playwright() as p:
    def launch():
        return p.chromium.launch(channel='msedge', args=[
        '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
        '--enable-unsafe-swiftshader', '--mute-audio',
        ])
    browser = launch()
    errors = []

    def player(name, code=None, instance=browser):
        page = instance.new_page(viewport={'width': 1024, 'height': 720})
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script(observe)
        page.goto(url + ('/?crew=1' if code else '/'))
        if not code:
            page.click('#crew-link-open')
        page.fill('#link-name', name)
        if code:
            page.fill('#link-code', code)
            page.click('#link-join')
        else:
            page.click('#link-host')
        expect(page.locator('#link-room-code')).to_be_visible()
        open_voice(page)
        return page

    host = player('Kea')
    room = host.locator('#link-room-code').inner_text()
    guest = player('Tui', room)
    opt_in(host)
    expect(host.locator('#voice-status')).to_contain_text('Waiting for others')
    # Simulate autoplay policy for one receiver, then require actual playback.
    guest.evaluate('''() => {
      window.realPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function(...args){
        if (this.matches('audio[data-voice-peer]')) return Promise.reject(new DOMException('Blocked','NotAllowedError'));
        return realPlay.apply(this,args);
      };
    }''')
    opt_in(guest)
    connected(host, 1)
    connected(guest, 1)
    expect(guest.locator('#voice-status')).to_contain_text('Playback blocked')
    guest.evaluate('() => {HTMLMediaElement.prototype.play = window.realPlay}')
    guest.click('#voice-resume')
    expect(guest.locator('#voice-resume')).to_be_hidden()
    guest.wait_for_function("!document.querySelector('audio[data-voice-peer]').paused")
    tui_audio = host.locator('audio[data-voice-peer]').get_attribute('data-voice-peer')
    print('Two opted-in microphones connected, both silent by default')

    host.bring_to_front()
    hold = host.locator('#voice-hold')
    hold.hover()
    host.mouse.down()
    try:
        expect(hold).to_have_attribute('aria-pressed', 'true')
        host.wait_for_function('mics[0].enabled')
        # Disabled tracks can still send silent RTP. Require decoded signal.
        print('Push-to-talk audio received', audible(guest))
        expect(host.locator('#voice-input')).to_have_text('Mic signal detected', timeout=6000)
    finally:
        host.mouse.up()
    expect(hold).to_have_attribute('aria-pressed', 'false')
    host.wait_for_function('!mics[0].enabled')

    guest.bring_to_front()
    guest.keyboard.down('y')
    try:
        guest.wait_for_function('mics[0].enabled')
        print('Return audio received', audible(host))
    finally:
        guest.keyboard.up('y')
    guest.wait_for_function('!mics[0].enabled')
    print('Keyboard push-to-talk delivered return audio and released')
    guest.evaluate("""() => {
        window.pad = {id:'Xbox Wireless Controller',index:0,mapping:'standard',connected:true,
            axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
        Object.defineProperty(navigator,'getGamepads',{configurable:true,get:()=>()=>[pad]});
    }""")
    expect(guest.locator('#voice-hold')).to_contain_text('R3')
    guest.evaluate('pad.buttons[11].pressed=true')
    guest.wait_for_timeout(100)
    assert not guest.evaluate('mics[0].enabled')
    guest.wait_for_function('mics[0].enabled',timeout=4000)
    guest.keyboard.down('y')
    guest.evaluate('pad.buttons[11].pressed=false')
    guest.wait_for_timeout(120)
    assert guest.evaluate('mics[0].enabled')
    guest.keyboard.up('y')
    guest.wait_for_function('!mics[0].enabled')
    guest.evaluate('pad.buttons[11].pressed=true')
    guest.wait_for_function('mics[0].enabled',timeout=4000)
    guest.evaluate('pad.connected=false')
    guest.wait_for_function('!mics[0].enabled',timeout=2000)
    print('R3 hold, keyboard overlap and controller disconnect passed')

    # Surface a failed connection, then rebuild the real voice pair in place.
    guest.evaluate('''() => {
      const pc = links[0];
      Object.defineProperty(pc,'connectionState',{value:'failed'});
      pc.onconnectionstatechange();
    }''')
    expect(guest.locator('#voice-status')).to_contain_text('Voice connection failed')
    guest.click('#voice-retry')
    for page in (host, guest):
        page.wait_for_function('links.length === 2 && links[0].signalingState === "closed"')
        connected(page, 1)
        assert page.evaluate('calls.length===1 && !mics[0].enabled')
    guest.evaluate('''() => document.querySelector('audio[data-voice-peer]').pause()''')
    expect(guest.locator('#voice-resume')).to_be_visible()
    guest.click('#voice-toggle')
    guest.wait_for_function("!document.querySelector('audio[data-voice-peer]').paused")
    expect(guest.locator('#voice-resume')).to_be_hidden()
    print('Playback recovery and voice reconnect verified')
    third = player('Kiwi', room)
    opt_in(third)
    for page in (host, guest, third):
        connected(page, 2)
    if os.environ.get('VOICE_FULL_ROOM') == '1':
        # No extra WebGL scenes. Exercise the real room and audio controls
        # for all 120 pairs, then return to the three-person mute checks.
        others = []
        instances = [browser]
        for n in range(4,17):
            if n % 4 == 1:
                instances.append(launch())
            peer = player(f'Radio {n}', room, instances[-1])
            opt_in(peer)
            others.append(peer)
            if n % 4 == 0:
                print('Voice clients joined', n)
        try:
            for peer in [host,guest,third,*others]:
                connected(peer, 15)
        except Exception:
            for peer in [host,guest,third,*others]:
                print(peer.evaluate('links.map(pc => pc.iceConnectionState).join(",")'))
            raise
        listeners = [guest, third, *others]
        before = [energy(peer.evaluate('received()')) for peer in listeners]
        host.bring_to_front()
        host.keyboard.down('y')
        try:
            for peer, baseline in zip(listeners, before):
                audible(peer, baseline)
        finally:
            host.keyboard.up('y')
        print('All 120 voice pairs connected and full-room transmission checked')
        for peer in reversed(others):
            peer.close()
        for instance in instances[1:]:
            instance.close()
        for peer in (host,guest,third):
            connected(peer, 2)
    mute = host.get_by_role('button', name='Mute Tui', exact=True)
    mute.click()
    expect(mute).to_have_attribute('aria-pressed', 'true')
    expect(host.locator('audio[data-voice-peer]')).to_have_count(2)
    assert host.evaluate("""[...document.querySelectorAll('audio[data-voice-peer]')]
                             .filter(a => a.muted).map(a => a.dataset.voicePeer)""") == [tui_audio]
    mute.click()
    expect(mute).to_have_attribute('aria-pressed', 'false')
    assert host.evaluate("""[...document.querySelectorAll('audio[data-voice-peer]')]
                             .every(a => !a.muted)""")
    print('Three-way voice connected and per-user mute isolated one stream')

    third.click('#voice-open')
    third.wait_for_function('mics[0].enabled')
    third.click('#voice-leave')
    released(third)
    expect(third.locator('#link-room-code')).to_have_text(room)
    connected(host, 1)
    connected(guest, 1)
    guest.click('#voice-toggle')
    guest.click('#link-leave')
    released(guest)
    expect(host.locator('audio[data-voice-peer]')).to_have_count(0)
    host.click('#voice-leave')
    released(host)
    assert not errors, errors
    print('Voice opt-out and room departure stopped capture and closed connections')
    browser.close()
