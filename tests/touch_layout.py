"""Run via tests/hosted.py --only touch_layout or directly with local Vite."""
from contextlib import nullcontext
import os
from pathlib import Path
import re
from playwright.sync_api import expect, sync_playwright
from volcano_flow import local_game
from flight_menu import choose_sortie

shots=Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=18000)


def controls(page, url):
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('response',lambda r:print(r.status,r.url,flush=True) if r.status>=400 else None)
    page.set_default_timeout(60000)
    page.goto(url,wait_until='commit')
    editor=page.locator('#touch-editor')
    opener=page.locator('#fs-touch-layout')
    stick=editor.locator('[data-control=stick]')
    session=page.context.new_cdp_session(page)

    def screenshot(name):
        page.screenshot(path=shots/('touch-layout-'+name+'.jpg'),scale='css')

    def finger(target):
        box=target.bounding_box()
        return dict(id=1,x=box['x']+box['width']/2,y=box['y']+box['height']/2)

    def touch(name,*fingers):
        session.send('Input.dispatchTouchEvent',dict(type='touch'+name,touchPoints=list(fingers)))

    def drag(target,x,y):
        touch('Start',finger(target))
        touch('Move',dict(id=1,x=x,y=y))
        touch('End')

    def check_editor():
        expect(editor).to_be_visible()
        expect(editor.locator('[data-control]')).to_have_count(9)
        expect(editor.locator('[data-control=mark]')).to_have_accessible_name('Crew mark / NAV position')
        for button in editor.locator('button').all():
            expect(button).to_be_in_viewport(ratio=.99)
        assert editor.evaluate('e=>e.scrollWidth<=e.clientWidth && e.scrollHeight<=e.clientHeight')

    page.tap('#flight-settings-open')
    page.select_option('[name=view]','locked')
    opener.tap()
    check_editor()
    screenshot('default')
    drag(stick,190,258)
    expect(stick).to_have_attribute('aria-pressed','true')
    page.locator('#te-size').press('ArrowRight')
    page.locator('#te-opacity').press('ArrowLeft')
    position=stick.bounding_box()
    assert abs(position['x']-135)<3,position
    assert position['width']>=115
    assert stick.evaluate("e=>e.style.opacity")=="0.95"
    # A cancelled drag returns to the saved draft.
    touch('Start',finger(stick))
    touch('Move',dict(id=1,x=350,y=130))
    touch('Cancel')
    assert stick.bounding_box()==position
    add=editor.locator('[data-control=add]')
    drag(add,305,150)
    add.press('ArrowRight')
    power=add.bounding_box()
    assert abs(power['x']-279)<2,power
    mark=editor.locator('[data-control=mark]')
    drag(mark,630,155)
    marked=mark.bounding_box()
    assert abs(marked['x']+marked['width']/2-630)<3,marked
    screenshot('landscape')
    page.set_viewport_size(dict(width=360,height=800))
    expect(editor.locator('#te-side')).to_have_text('portrait')
    check_editor()
    drag(stick,84,410)
    portrait=stick.bounding_box()
    assert portrait['x']<40
    screenshot('portrait')
    page.set_viewport_size(dict(width=915,height=360))
    expect(editor.locator('#te-side')).to_have_text('landscape')
    assert stick.bounding_box()==position
    page.tap('#te-save')
    expect(opener).to_be_focused()
    expect(page.locator('[name=view]')).to_have_value('locked')
    page.tap('#fs-close')
    page.reload(wait_until='commit')
    choose_sortie(page,'free',touch=True)
    page.select_option('#pacific-plane','catalina')
    page.tap('#btn-run')
    live=page.locator('#touch-stick')
    expect(page.locator('#touch-pilot.touch-custom')).to_be_visible()
    assert live.bounding_box()==position,(live.bounding_box(),position)
    actual=page.locator('#touch-pilot [data-control=add]')
    assert actual.bounding_box()==power,(actual.bounding_box(),power)
    steer=finger(live)
    steer['x']+=18
    touch('Start',steer)
    touch('Start',steer,{**finger(actual),'id':2})
    page.wait_for_function("document.querySelector('#touch-stick i').style.transform.includes('translate')")
    screenshot('flight')
    touch('End')
    page.wait_for_function("!document.querySelector('#touch-stick i').style.transform")
    # Instrument size is independent of the pilot's saved thumb placement.
    for zoom in [.7,1]:
        page.evaluate("z=>document.documentElement.style.setProperty('--flight-scale',z)",zoom)
        page.wait_for_function("""p=>{
            const r=document.querySelector('#touch-stick').getBoundingClientRect()
            return Math.abs(r.x-p.x)<2 && Math.abs(r.y-p.y)<2 && Math.abs(r.width-p.width)<2
        }""",arg=position,timeout=4000)
    page.tap('#btn-hud-lobby')
    page.tap('#pause-settings')
    opener.tap()
    expect(editor).to_be_visible()
    assert mark.bounding_box()==marked
    page.tap('#te-reset')
    page.tap('#te-cancel')
    opener.tap()
    assert stick.bounding_box()==position
    page.tap('#te-reset')
    page.tap('#te-save')
    page.tap('#fs-close')
    page.tap('.resume-note')
    expect(page.locator('#touch-pilot.touch-custom')).to_have_count(0)
    assert live.bounding_box()['x']>700
    page.set_viewport_size(dict(width=360,height=800))
    expect(page.locator('#touch-pilot.touch-custom')).to_be_visible()
    assert live.bounding_box()==portrait
    assert not errors,errors
    print('Touch drag, keyboard, two orientations, cancel, persistence, steering, pause, reset passed.',flush=True)


if __name__=='__main__':
    override=os.environ.get('GAME_URL')
    if override and not re.fullmatch(r'http://127\.0\.0\.1:\d+',override):
        raise ValueError('Use a local relay only.')
    server=nullcontext(override) if override else local_game()
    with server as url, sync_playwright() as driver:
        b=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
        p=b.new_page(viewport=dict(width=915,height=360),is_mobile=True,has_touch=True)
        try:
            controls(p,url)
        except Exception:
            p.screenshot(path=shots/'touch-layout-failure.jpg',scale='css')
            raise
        finally:
            b.close()
