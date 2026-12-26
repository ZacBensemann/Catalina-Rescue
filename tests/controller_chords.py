"""Exercise modifier capture, conflict review and tester feedback on two virtual pads."""
import os
import re
from contextlib import nullcontext
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from volcano_flow import local_game

url=os.environ.get('GAME_URL')
if url and not re.fullmatch(r'http://127\.0\.0\.1:\d+',url):
    raise ValueError('Use a private loopback server only.')
shots=Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=20000)

def exercise(page,url):
    page.set_default_timeout(90000)
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.add_init_script("""
      window.pads=[0,1].map(index=>({id:'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
        mapping:'standard',index,axes:[0,0,0,0],connected:true,timestamp:0,
        buttons:Array.from({length:17},()=>({pressed:false,value:0,touched:false}))}));
      Object.defineProperty(navigator,'getGamepads',{value:()=>pads.map(p=>p.connected?p:null)});
    """)
    page.goto(url,wait_until='commit')
    dialog=page.locator('#control-remapper')
    banner=dialog.locator('#remap-banner')
    review=dialog.locator('#remap-review')
    activity=dialog.locator('#remap-activity')
    def open_menu():
        page.click('#flight-settings-open')
        page.click('#fs-bindings')
        expect(dialog).to_be_visible()
    def press(*ids,index=0):
        page.evaluate("""async ([id,active])=>{
            const pad=pads[id];
            pad.buttons.forEach((b,i)=>{b.pressed=b.touched=active.includes(i);b.value=Number(b.pressed)});
            pad.timestamp=performance.now();
            for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
        }""",[index,ids])
    def read():
        return page.evaluate("JSON.parse(localStorage.getItem('mayday.controlBindings.v1')||'{}').buttons||{}")
    open_menu()
    page.click('[data-bind-combo=gear]')
    press(4)
    expect(banner).to_contain_text('Keep LB held')
    # Even identical controllers must never contribute half a pair each.
    press(4,3,index=1)
    expect(banner).to_contain_text('2 of 2')
    assert not read()
    press(index=1)
    press()
    expect(banner).to_contain_text('Modifier released')
    press(4)
    press(4,3)
    expect(banner).to_be_hidden()
    assert read()['gear']['modifier']==4 and read()['gear']['buttonIndex']==3
    press()
    page.click('[data-bind-combo=camera]')
    press(3)
    press(3,4)
    expect(review).to_contain_text('Landing Gear')
    assert 'camera' not in read()
    press()
    page.click('#remap-keep')
    assert 'camera' not in read() and 'gear' in read()
    page.click('[data-bind-btn=fire]')
    press(4)
    expect(review).to_be_visible()
    press()
    page.screenshot(path=shots/'chord-replace.jpg')
    page.click('#remap-replace')
    assert read()['fire']['buttonIndex']==4 and 'gear' not in read()
    page.click('[data-bind-combo=gear]')
    press(4)
    press(4,3)
    expect(review).to_contain_text('Fire Guns')
    press()
    page.click('#remap-replace')
    assert 'fire' not in read()
    page.reload(wait_until='commit')
    open_menu()
    expect(dialog.locator('.remap-binding-cell').filter(has=page.locator('[data-bind-combo=gear]')).locator('.remap-chip')).to_contain_text('LB + Y')
    page.click('#remap-test')
    press(4)
    press(4,3)
    expect(activity).to_contain_text('LB + Y → Landing Gear')
    page.screenshot(path=shots/'chord-feedback.jpg')
    press()
    expect(activity).to_contain_text('Combo released')
    page.keyboard.press('Escape')
    expect(dialog).to_be_visible()
    # Storage blocked mid-session must not claim a persistent save.
    page.evaluate("()=>{Storage.prototype.setItem=()=>{throw Error('quota')}}")
    page.click('[data-bind-combo=mute]')
    press(4)
    press(4,2)
    expect(dialog.locator('#remap-save')).to_contain_text('session only')
    press()
    assert 'mute' not in read()
    assert not errors,errors
    print('Two-pad isolation, retry, conflict review, tester, reload and session fallback passed')

if __name__=='__main__':
    server=nullcontext(url) if url else local_game()
    with server as game,sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport=dict(width=1366,height=768))
        try:
            exercise(page,game)
        except Exception:
            page.screenshot(path=shots/'chord-failure.jpg')
            raise
        finally:
            browser.close()
