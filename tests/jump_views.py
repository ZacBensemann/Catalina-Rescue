"""Verify real jump inputs and capture the same Wānaka jump in both builds."""
from datetime import timedelta
from pathlib import Path
import argparse
from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie
from history_capture import SEED, START
from queenstown import graphics_error, verify_image
import volcano_flow

def run(browser, url, args):
    mobile = args.touch
    w,h = (915,412) if mobile else (1440,900)
    page = browser.new_page(viewport=dict(width=w,height=h),device_scale_factor=1,
                            is_mobile=mobile,has_touch=mobile)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text[:300]) if graphics_error.search(m.text) or 'Optional detail unavailable' in m.text else None)
    page.add_init_script(SEED + """
      window.pad={id:'Xbox Wireless Controller',mapping:'standard',index:0,axes:[0,0,0,0],connected:false,
        buttons:Array.from({length:17},()=>({pressed:false,value:0,touched:false}))};
      Object.defineProperty(navigator,'getGamepads',{value:()=>pad.connected?[pad]:[]});
    """)
    page.clock.install(time=START)
    page.clock.pause_at(START+timedelta(minutes=1))
    step=page.clock.run_for
    press=page.tap if mobile else page.click
    def photo(scene):
        frame=page.screenshot(path=args.folder/(scene+('-touch' if mobile else '')+'.jpg'),quality=96)
        print(scene,verify_image(page,frame),flush=True)
        assert not errors,errors
    panel=page.locator('#skydive-panel')
    try:
        page.goto(url,timeout=100000)
        page.evaluate("""async()=>{
          const {GameEngine}=await import('/src/game/GameEngine.ts');
          const start=GameEngine.prototype.startMission;
          GameEngine.prototype.startMission=function(...a){window.engine=this;return start.apply(this,a)}
        }""")
        step(512)
        if not args.source:
            expect(page.locator('#group-solo')).to_have_attribute('aria-expanded','true')
        photo('solo')
        choose_sortie(page,'skydive',mobile)
        page.select_option('#jump-zone','wanaka')
        page.select_option('#jump-start','exit')
        step(512)
        photo('skydive-menu')
        press('#btn-run')
        expect(page.locator('#lobby-root[inert], #hud-root:not(.hidden)')).to_have_count(1)
        if page.locator('#lobby-root[inert]').count(): page.clock.fast_forward(1380)
        step(560)
        press('#jump-action')
        page.mouse.move(w/2,h/2)
        step(1200)
        expect(panel).to_have_attribute('data-phase','freefall')
        photo('freefall')
        if not args.source:
            assert page.evaluate('engine.postFX.gradePass.uniforms.uFreefall.value > .3')
            page.wait_for_function("()=>!!engine.scene.getObjectByName('Blender jumper')",polling=50,timeout=12000)
            press('#jump-camera') if mobile else page.keyboard.press('v')
        step(320)
        if not args.source:
            expect(panel).to_have_attribute('data-view','chase')
            assert page.evaluate("engine.scene.getObjectByName('Skydiver').visible")
            photo('jumper')
            if not mobile:
                page.keyboard.press('v')
                step(4016)
                assert page.evaluate('engine.postFX.gradePass.uniforms.uFreefall.value > .8')
                photo('rush')
                page.keyboard.press('v')
        elif not mobile:
            step(4016)
            photo('rush')
        press('#jump-action') if mobile else page.keyboard.press('Space')
        step(2208)
        expect(panel).to_have_attribute('data-phase','canopy')
        photo('canopy')
        if args.source: return
        assert page.evaluate('engine.postFX.gradePass.uniforms.uFreefall.value === 0')
        assert page.evaluate("engine.scene.getObjectByName('Jump wing').visible")
        heading=page.evaluate('engine.jump.state.yaw')
        if mobile:
            session=page.context.new_cdp_session(page)
            for event,x in [('touchStart',300),('touchMove',560)]:
                session.send('Input.dispatchTouchEvent',dict(type=event,touchPoints=[dict(x=x,y=234)]))
        else:
            page.mouse.down()
            page.mouse.move(1110,410,steps=4)
        step(320)
        look=page.evaluate('[engine.jump.look.yaw,engine.jump.state.yaw]')
        assert look[0]>1 and abs(look[1]-heading)<.01,look
        photo('orbit')
        if mobile:
            session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
        else: page.mouse.up()
        press('#jump-camera')
        step(192)
        expect(panel).to_have_attribute('data-view','first-person')
        if mobile: return
        page.evaluate("pad.connected=true;window.dispatchEvent(new Event('gamepadconnected'))")
        step(192)
        expect(page.locator('#jump-camera kbd')).to_have_text('Y')
        expect(page.locator('#jump-look')).to_contain_text('Right stick')
        page.evaluate("pad.axes[3]=-1")
        step(800)
        photo('lookup')
        page.evaluate("pad.axes[3]=0;pad.buttons[3].pressed=true;pad.buttons[3].value=1")
        step(176)
        expect(panel).to_have_attribute('data-view','chase')
        page.evaluate("pad.connected=false;window.dispatchEvent(new Event('gamepaddisconnected'))")
        step(160)
        expect(page.locator('#jump-camera kbd')).to_have_text('V')
        page.keyboard.down('w')
        page.keyboard.down('d')
        for i in range(32):
            step(160)
            if page.evaluate("engine.jump.state.manoeuvre==='roll'"): break
        assert page.evaluate("engine.jump.state.manoeuvre==='roll'"),page.evaluate('engine.jump.state')
        step(448)
        photo('roll')
        page.keyboard.up('d')
        page.keyboard.up('w')
        step(2208)
        assert abs(page.evaluate('engine.jump.state.bank')-6.283)<.1
        press('#btn-hud-lobby')
        press('#pause-leave-match')
        step(512)
        expect(page.locator('#group-solo')).to_have_attribute('aria-expanded','true')
        assert page.evaluate("!engine.input.jumpMode && !engine.scene.getObjectByName('Skydiver')")
        photo('return')
    finally:
        if errors: print(errors[:4],flush=True)
        page.close()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('folder',type=Path)
    p.add_argument('--source',type=Path)
    p.add_argument('--touch',action='store_true')
    args=p.parse_args()
    args.folder.mkdir(parents=True,exist_ok=True)
    if args.source: volcano_flow.root=args.source.resolve()
    expect.set_options(timeout=7000)
    with volcano_flow.local_game() as origin, sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',args=['--mute-audio','--enable-gpu','--use-angle=d3d11'])
        run(browser,origin,args)
        browser.close()
