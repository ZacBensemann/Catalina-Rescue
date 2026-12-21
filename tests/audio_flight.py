"""Probe the actual decoded music and voice cues during an isolated carrier sortie."""
import json
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use the isolated local hosted server')
manifest = Path(__file__).resolve().parents[1] / 'src/assets/audio/pilots.json'
cover = json.loads(manifest.read_text(encoding='utf-8-sig'))['cover']
assert cover, 'No Cover acknowledgement in the radio sprite'
expect.set_options(timeout=45000)

# Observe successful calls only. Playback, timing and routing stay native.
probe = """
window.audioTest = {events:[], master:null};
const connect = AudioNode.prototype.connect;
AudioNode.prototype.connect = function(dest, ...rest) {
  const result = connect.call(this, dest, ...rest);
  if (this instanceof GainNode && dest instanceof AudioDestinationNode)
    audioTest.master = this.gain;
  return result;
};
const start = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function(...args) {
  const result = start.apply(this,args);
  if (this.buffer) {
    const duration=this.buffer.duration;
    if (duration > 3 || Math.abs(duration-1.8)<.001) {
      const entry = {duration, loop:this.loop, offset:args[1]??0, length:args[2]??duration,
                     time:this.context.currentTime, ended:false};
      audioTest.events.push(entry);
      this.addEventListener('ended',()=>entry.ended=true,{once:true});
    }
  }
  return result;
};
window.playing = seconds => audioTest.events.filter(e=>
  e.loop && !e.ended && Math.abs(e.duration-seconds)<.15).length;
"""

with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--use-angle=d3d11'])
    page = browser.new_page(viewport=dict(width=1280, height=720))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("Object.defineProperty(navigator,'getGamepads',{value:()=>[]})")
    page.add_init_script(probe)
    try:
        page.goto(url)
        choose_sortie(page, 'dogfight')
        page.wait_for_function('playing(101.05)===1')
        for field, value in [('fight-rules', 'teams'), ('bot-allies', '2'), ('bot-enemies', '1'),
                             ('enemy-skill', 'cadet'), ('pacific-map', 'lagoon'), ('pacific-start', 'carrier')]:
            page.select_option('#' + field, value)
        page.click('#btn-run')
        expect(page.locator('#run-guide')).to_contain_text('DECK READY')
        page.wait_for_function("""playing(101.05)===0 && playing(72)===1 &&
          audioTest.events.some(e=>!e.loop && Math.abs(e.duration-1.8)<.001)""")
        page.click('#squad-toggle')
        mark = page.evaluate('audioTest.events.length')
        page.click('#squad-orders [data-order=cover]')
        expect(page.locator('#squad-toggle')).to_contain_text('Cover me', timeout=10000)
        page.wait_for_function("""([mark,clips])=>audioTest.events.slice(mark).some(e=>
          !e.loop && clips.some(([offset,length])=>
          Math.abs(e.offset-offset)<.001 && Math.abs(e.length-length)<.05))""",
          arg=[mark, cover], timeout=10000)

        mute = page.locator('#btn-hud-mute')
        mute.click()
        expect(mute).to_contain_text('MUTED')
        page.wait_for_function('audioTest.master.value<.001 && playing(72)===0')
        mute.click()
        expect(mute).to_contain_text('AUDIO')
        page.wait_for_function('audioTest.master.value>.1 && playing(72)===1')
        page.click('#btn-hud-lobby')
        expect(page.locator('.resume-note')).to_be_visible()
        page.wait_for_function('playing(72)===0')
        page.click('.resume-note')
        page.wait_for_function('playing(72)===1 && playing(101.05)===0')
        assert page.evaluate('audioTest.events.filter(e=>!e.loop && Math.abs(e.duration-1.8)<.001).length') == 1
        assert not errors, errors
        print('First Light, ignition, Soundings, Cover clip, mute and pause passed')
    finally:
        print('Web Audio starts', page.evaluate('audioTest.events'), 'page errors', errors)
        browser.close()
