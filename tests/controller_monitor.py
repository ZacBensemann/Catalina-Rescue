"""Two simulated USB devices exercise the rendered controller tester and rebinding."""
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright

url = os.environ['GAME_URL'].rstrip('/')
if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
    raise ValueError('Use an isolated local hosted server')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=15000)

# Keep a second source connected throughout capture. The wrong stick moves first.
devices = """
function controller(id,index,mapping,axes,buttons){
  return {id,index,mapping,axes,connected:true,timestamp:0,
    buttons:Array.from({length:buttons},()=>({pressed:false,value:0,touched:false}))};
}
window.pads=[
  controller('Xbox 360 Controller (Vendor: 045e Product: 028e)',0,'standard',[0,0,0,0],17),
  controller('Logitech Extreme 3D Pro (Vendor: 046d Product: c215)',1,'',[0,0,0,0,0,0,0,0,0,3.2857],12)
];
Object.defineProperty(navigator,'getGamepads',{value:()=>pads.map(p=>p.connected?p:null)});
"""


def sample(page, index=1, axes=None, button=None):
    page.evaluate("""async ([index,axes,button])=>{
      const p=pads[index];
      p.axes.fill(0);
      if(index===1)p.axes[9]=3.2857;
      for(const [i,value] of Object.entries(axes))p.axes[i]=value;
      p.buttons.forEach((b,i)=>{b.pressed=b.touched=i===button;b.value=Number(b.pressed)});
      p.timestamp=performance.now();
      for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);
    }""", [index, {str(i):v for i,v in (axes or {}).items()}, button])


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--mute-audio', '--use-angle=d3d11'])
    page = browser.new_page(viewport=dict(width=1440, height=900))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(devices)
    dialog = page.locator('#control-remapper')
    chooser = dialog.locator('#remap-device')
    activity = dialog.locator('#remap-activity')
    monitor = dialog.locator('.joystick-monitor')
    axis = monitor.locator('[data-axis="0"] output')
    button = monitor.locator('[data-button="1"]')
    listening = dialog.locator('#remap-banner')
    yaw = dialog.locator('[data-axis-live=yaw]')
    fire = dialog.locator('.remap-binding-cell').filter(has=page.locator('[data-bind-btn=fire]')).locator('.remap-chip')

    def open_bindings():
        page.click('#flight-settings-open')
        page.click('#fs-bindings')
        expect(dialog).to_be_visible()

    try:
        page.goto(url)
        open_bindings()
        expect(chooser).to_have_value('auto')
        chooser.select_option('1')
        page.click('#remap-test')
        sample(page)
        expect(monitor).to_be_visible()
        dot = monitor.locator('.jm-stick .jm-dot').first
        centre = dot.bounding_box()
        sample(page, axes={0: .75, 1: -.5, 2: .4, 6: -.62})
        expect(axis).to_have_text('+0.75')
        point = dot.bounding_box()
        assert point['x'] > centre['x'] and point['y'] < centre['y'], (centre, point)
        # A joystick's secondary trigger normally backs out of a menu.
        sample(page, axes={0: .75, 1: -.5, 2: .4, 6: -.62}, button=1)
        expect(button).to_have_class(re.compile(r'\bpressed\b'))
        expect(activity).to_contain_text('Btn 1')
        expect(dialog).to_be_visible()
        page.screenshot(path=shots / 'controller-monitor-stick.png')
        sample(page)
        expect(button).not_to_have_class(re.compile(r'\bpressed\b'))
        page.keyboard.press('Escape')
        expect(dialog).to_be_visible()
        expect(chooser).to_have_value('1')

        page.click('[data-bind-axis=yaw]')
        sample(page, 0, {2: .95})
        expect(listening).to_be_visible()
        sample(page, 1, {2: .73})
        expect(listening).to_be_hidden()
        expect(yaw).to_have_text('0.73')
        sample(page, 0)
        sample(page, 1, {2: -.46})
        expect(yaw).to_have_text('-0.46')
        page.screenshot(path=shots / 'controller-monitor-yaw.png')
        sample(page)
        page.click('[data-bind-btn=fire]')
        sample(page, 0, button=5)
        expect(listening).to_be_visible()
        sample(page, 1, button=10)
        expect(listening).to_be_hidden()
        expect(fire).to_contain_text('Btn 10')
        sample(page, 0)
        sample(page)
        page.reload()
        open_bindings()
        expect(fire).to_contain_text('Btn 10')
        sample(page, axes={2: .64})
        expect(yaw).to_have_text('0.64')
        page.evaluate('pads[1].connected=false')
        expect(yaw).to_have_text('Disconnected')
        page.evaluate('pads[1].connected=true')
        expect(yaw).to_have_text('0.64')
        assert not errors, errors
        print('Joystick feedback, test navigation lock, isolated rebinding, reload and reconnect passed')
    except Exception:
        page.screenshot(path=shots / 'controller-monitor-failure.png')
        print('Activity', activity.all_text_contents(), 'browser errors', errors)
        raise
    finally:
        browser.close()
