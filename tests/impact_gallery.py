"""python -u tests/impact_gallery.py on local GAME_URL or dist. GALLERY_LABEL tags images.

Use a low Catalina custom sortie and a real mouse burst. Observe the WebGL
spray batch and capture the unobscured scene before, during and after impact.
"""
from base64 import b64decode
import os
from pathlib import Path
import re

from flight_menu import choose_sortie
from playwright.sync_api import expect, sync_playwright

from combat_frames import settings
from crash_gallery import hosted


# CombatPlumes uploads interleaved XYZ, size, RGBA and spin. Retain references
# to the submitted arrays and inspect only the active instances at draw time.
# This distinguishes sea spray from cloud glints, tracers and moving scenery.
observe = """(() => {
    const proto=WebGL2RenderingContext.prototype, buffers=new WeakMap();
    const upload=proto.bufferData, draw=proto.drawElementsInstanced;
    const probe=window.spray={count:0, frames:{}, samples:[], active:false};
    proto.bufferData=function(target,data,usage){
        const result=upload.apply(this,arguments);
        if(target===this.ARRAY_BUFFER && usage===this.DYNAMIC_DRAW &&
           data instanceof Float32Array && data.length%9===0)
            buffers.set(this.getParameter(this.ARRAY_BUFFER_BINDING),data);
        return result;
    };
    proto.drawElementsInstanced=function(mode,count,type,offset,n){
        if(probe.active && count===6 && this.canvas.id==='game-canvas'){
            const program=this.getParameter(this.CURRENT_PROGRAM);
            const attr=this.getAttribLocation(program,'puff');
            if(attr>=0 && this.getAttribLocation(program,'spin')>=0){
                const data=buffers.get(this.getVertexAttrib(attr,this.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING));
                let spray=0;
                if(data)for(let i=0;i<n*9;i+=9){
                    const r=data[i+4],g=data[i+5],b=data[i+6];
                    // Linear RGB for the white jet and 0x83c9df foam base.
                    const jet=r===1 && g===1 && b===1;
                    const foam=Math.abs(r-.227)<.005 && Math.abs(g-.584)<.005 && Math.abs(b-.738)<.005;
                    // The pilot fires to port. Exclude return fire aimed at the flight path.
                    if(data[i]<-12 && data[i]>-160 && Math.abs(data[i+1])<5 &&
                       (jet || foam) && data[i+7]>0)spray++;
                }
                probe.count=Math.max(probe.count,spray);
            }
        }
        return draw.apply(this,arguments);
    };
})()"""


start = """() => {
    const canvas=document.querySelector('#game-canvas'), gl=canvas.getContext('webgl2');
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const sight=document.querySelector('#hud-reticle');
    const altitude=document.querySelector('#hud-alt');
    const p=window.spray;
    p.active=true;
    let last, elapsed=0, after=0;
    function save(key){
        const c=document.createElement('canvas');
        c.width=canvas.width; c.height=canvas.height;
        c.getContext('2d').drawImage(canvas,0,0);
        p.frames[key]=c;
    }
    function frame(now){
        if(document.hidden || gl.isContextLost())throw Error('Lost foreground or WebGL context');
        const dt=last ? Math.min(50,now-last) : 0;
        last=now;
        const firing=sight.classList.contains('is-firing');
        if(!p.frames.idle)save('idle');
        if(firing && !p.released)elapsed+=dt;
        if(p.released)after+=dt;
        p.samples.push({elapsed,after,firing,count:p.count,alt:parseFloat(altitude.textContent)});
        if(!p.released && p.count>0 && !p.frames.contact)save('contact');
        if(!p.released && elapsed>=1100 && p.count>=2 && !p.frames.burst)save('burst');
        if(p.released && after>=180 && !p.frames.trailing)save('trailing');
        if(after>=1750){
            save('calm');
            p.active=false;
            return;
        }
        p.count=0;
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
}"""


def plume_height(rgb):
    """Strongest narrow, pale-blue vertical feature in the port impact area."""
    best = 0
    for x in range(6, len(rgb[0])-6):
        column = []
        for row in rgb:
            r, g, b = row[x][:3]
            # Compare with both shoulders to reject broad wave reflections.
            contrast = r - max(row[x-6][0], row[x+6][0])
            column.append(r > 95 and g > r+4 and b > r+16 and contrast > 34)
            best = max(best, sum(column[-12:]))
    return best


def check(page, url, prefix):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('websocket', lambda socket: errors.append(socket.url))
    page.add_init_script(observe)
    page.goto(url)
    settings(page)
    # Custom starts 36 m over open water. One gunboat enables the weapons,
    # and no opposing fighters are needed for this low pass.
    choose_sortie(page, 'custom')
    for role in ['pilot', 'gunner']:
        page.select_option(f'[data-role={role}]', 'keyboard')
    page.select_option('#sel-turret', 'fifty_cal')
    page.select_option('#sel-weather', 'golden_clear')
    for name, value in [('fighters', '0'), ('gunboats', '1'), ('mines', '0'), ('rescues', '1')]:
        page.locator('#rng-'+name).fill(value)
    page.click('#btn-launch')
    expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
    page.mouse.move(388, 458)
    page.wait_for_function("""() => {
        const r=document.querySelector('#hud-reticle.combat-sight')?.getBoundingClientRect();
        return r && Math.abs(r.x+r.width/2-388)<2 && Math.abs(r.y+r.height/2-458)<2;
    }""")
    renderer = page.evaluate(start)
    print(renderer, flush=True)
    assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
    assert not any(s in renderer.lower() for s in ('swiftshader','warp','basic render')), renderer
    page.wait_for_function('!!spray.frames.idle')
    page.mouse.down()
    try:
        expect(page.locator('#hud-reticle.is-firing')).to_be_visible()
        page.wait_for_function('!!spray.frames.burst', timeout=4500)
        page.screenshot(path=f'{prefix}-hud.png')
    finally:
        page.mouse.up()
        page.evaluate('spray.released=true')
    page.wait_for_function('!!spray.frames.calm', timeout=6000)
    heights = {}
    for key in ['idle', 'contact', 'burst', 'trailing', 'calm']:
        data = page.evaluate("key=>spray.frames[key].toDataURL().split(',')[1]", key)
        Path(f'{prefix}-{key}.png').write_bytes(b64decode(data))
        # The fixed 1280×720 chase camera sees impacts below and to port of
        # the aim point as the pilot overtakes the rounds. Read only this crop,
        # after the timed sequence. Waves and dispersion vary between runs.
        patch = page.evaluate("""key=>{
            const ctx=spray.frames[key].getContext('2d');
            const bytes=ctx.getImageData(304,480,86,50).data;
            return Array.from({length:50},(_,y)=>Array.from({length:86},(_,x)=>{
                const i=(y*86+x)*4;
                return [bytes[i],bytes[i+1],bytes[i+2]];
            }));
        }""", key)
        heights[key] = plume_height(patch)
    gain = max(heights['burst'], heights['trailing']) - max(heights['idle'], heights['calm'])
    print('Spray pixel evidence (out of 12 vertical pixels)', heights, 'gain', gain,
          'review contrast against wave crests' if gain < 2 else '', flush=True)
    samples = page.evaluate('spray.samples')
    peak = max(s['count'] for s in samples)
    first = next(s for s in samples if s['count'])
    tail = max(s['after'] for s in samples if s['count'])
    print(prefix, 'first contact', first, 'peak instances', peak, 'last spray ms after release', round(tail), flush=True)
    assert samples[0]['count'] == 0 and first['elapsed'] > 50 and peak >= 4
    assert tail > 100 and all(not s['count'] and not s['firing'] for s in samples if s['after'] > 1450)
    assert all(8 < s['alt'] < 100 for s in samples)
    expect(page.locator('#duel-fate')).to_have_text('')
    expect(page.locator('#hud-end-modal')).to_be_hidden()
    assert not errors, errors


if __name__ == '__main__':
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid gallery label')
    shots = Path('screenshots')
    shots.mkdir(exist_ok=True)
    expect.set_options(timeout=15000)
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            page = browser.new_page(viewport=dict(width=1280,height=720), device_scale_factor=1)
            try:
                check(page, url, shots / f'{label}-water-impact')
            except Exception:
                print(page.evaluate('window.spray?.samples.slice(-5)'), flush=True)
                page.screenshot(path=shots / f'{label}-water-impact-failure.png', timeout=5000)
                raise
        finally:
            browser.close()
