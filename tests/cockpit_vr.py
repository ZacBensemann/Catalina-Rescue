"""Exercise the real Three stereo renderer with an emulated seated WebXR device."""
from base64 import b64decode
import os
from pathlib import Path
import re

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie


url = os.environ['GAME_URL'].rstrip('/')
shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=30000)

# Only the headset and its display layer are simulated. Expose a side-by-side
# mirror in the normal drawing buffer and sample Three's actual view uniforms.
device = r"""
(() => {
  const d = window.headset = {yaw:0, requests:[], deny:true, frames:0, mono:0};
  const glp = WebGL2RenderingContext.prototype;
  glp.makeXRCompatible = async function() {};
  const views = new WeakSet();
  const locate = glp.getUniformLocation, matrix = glp.uniformMatrix4fv;
  glp.getUniformLocation = function(program,name) {
    const result = locate.call(this,program,name);
    if(result && name==='viewMatrix') views.add(result);
    return result;
  };
  glp.uniformMatrix4fv = function(loc,transpose,m,...args) {
    if(d.draw && views.has(loc)) d.heading = Math.atan2(m[2],m[10]);
    return matrix.call(this,loc,transpose,m,...args);
  };
  const viewport = glp.viewport;
  glp.viewport = function(x,y,w,h) {
    this.eye = w===480 && h===480 ? (x===0 ? 'left':'right') : null;
    return viewport.call(this,x,y,w,h);
  };
  for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
    const draw = glp[name];
    glp[name] = function(...args) {
      if(d.draw && this.eye) d.draw[this.eye]++;
      else if(!d.draw && this === d.gl) d.mono++;
      return draw.apply(this,args);
    };
  }
  window.XRWebGLLayer = class {
    constructor(session, gl) {
      this.framebuffer = null;
      this.framebufferWidth = 960;
      this.framebufferHeight = 480;
      d.gl = gl;
    }
    getViewport(view){return {x:view.eye==='left'?0:480,y:0,width:480,height:480};}
  };
  function transform(offset) {
    const yaw = d.yaw, c = Math.cos(yaw), s = Math.sin(yaw);
    const x = c*offset, z = -s*offset;
    return {position:{x,y:1.25,z,w:1},orientation:{x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},
      matrix:new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,x,1.25,z,1])};
  }
  class Session extends EventTarget {
    visibilityState = 'visible';
    environmentBlendMode = 'opaque';
    inputSources = [];
    enabledFeatures = ['viewer','local'];
    renderState = {depthNear:.1,depthFar:1000};
    updateRenderState(state){Object.assign(this.renderState,state);}
    async requestReferenceSpace(type){d.space=type;return new EventTarget();}
    requestAnimationFrame(callback){
      return requestAnimationFrame(time=>{
        if(this.ended)return;
        const {depthNear:n, depthFar:f} = this.renderState;
        const projectionMatrix = new Float32Array([1,0,0,0,0,1,0,0,0,0,-(f+n)/(f-n),-1,0,0,-2*f*n/(f-n),0]);
        const pose = {transform:transform(0),views:['left','right'].map((eye,i)=>({
          eye,projectionMatrix,transform:transform(i ? .032 : -.032)
        }))};
        d.draw = {left:0,right:0};
        d.heading = null;
        try {
          callback(time,{session:this,getViewerPose:()=>pose});
          if(d.draw.left && d.draw.right && d.heading!==null){
            d.frames++;
            d.last={...d.draw,heading:d.heading,yaw:d.yaw};
            if(d.capture){
              d.image=d.gl.canvas.toDataURL('image/jpeg',.94);
              d.capture=false;
            }
          }
        } finally {d.draw=null;}
      });
    }
    cancelAnimationFrame(id){cancelAnimationFrame(id);}
    async end(){
      if(!this.ended){
        this.ended=true;
        this.dispatchEvent(new Event('end'));
      }
    }
  }
  const xr = new EventTarget();
  xr.isSessionSupported = async mode=>mode==='immersive-vr';
  xr.requestSession = async mode=>{
    const active=navigator.userActivation.isActive;
    d.requests.push({mode,active});
    if(!active || d.deny)throw new DOMException('Denied','NotAllowedError');
    return d.session=new Session();
  };
  Object.defineProperty(navigator,'xr',{value:xr});
})();
"""


def fly(page):
    page.goto(url)
    choose_sortie(page, 'free')
    page.select_option('#pacific-plane', 'catalina')
    page.click('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
    expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')


def capture(page, name):
    page.evaluate('headset.capture=true')
    page.wait_for_function('!headset.capture')
    image = page.evaluate('headset.image')
    (shots / f'cockpit-vr-{name}.jpg').write_bytes(b64decode(image.split(',')[1]))
    frame = page.evaluate('headset.last')
    print(name, frame, flush=True)
    return frame['heading']


def check(page):
    page.add_init_script(device)
    fly(page)
    enter = page.locator('#btn-hud-vr')
    brief = page.locator('#cockpit-vr-brief')
    canvas = page.locator('#game-canvas')
    original = canvas.evaluate('el=>[el.width,el.height]')
    for deny in (True, False):
        if not brief.is_visible():
            enter.click()
        expect(brief).to_be_visible()
        expect(brief.locator('#cockpit-vr-recenter')).to_contain_text('F8')
        page.evaluate('deny=>headset.deny=deny', deny)
        page.click('#cockpit-vr-enter')
        if deny:
            expect(page.locator('#cockpit-vr-status')).to_contain_text(re.compile('denied', re.I))
            expect(enter).to_have_attribute('data-vr','idle')
            expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
    expect(enter).to_have_attribute('data-vr','active')
    assert page.evaluate('headset.requests') == [dict(mode='immersive-vr', active=True)] * 2
    assert page.evaluate('headset.space') == 'local'
    page.wait_for_function('headset.frames>=3')
    center = capture(page, 'forward')
    page.evaluate('headset.yaw=.62')
    page.wait_for_function('headset.last.yaw===.62')
    turned = capture(page, 'turned')
    assert abs(turned-center) > .4, (center, turned)
    page.keyboard.press('F8')
    page.wait_for_function('initial=>Math.abs(headset.last.heading-initial)<.14', arg=center)
    capture(page, 'recentered')
    page.keyboard.press('Escape')
    expect(enter).to_have_attribute('data-vr','idle')
    expect(enter).to_be_visible()
    expect(page.locator('#btn-hud-cam')).to_contain_text('CHASE')
    expect(page.locator('#pause-screen')).to_be_hidden()
    assert page.evaluate('headset.session.ended')
    assert canvas.evaluate('el=>[el.width,el.height]') == original
    page.evaluate('headset.mono=0')
    page.wait_for_function('headset.mono>10')
    page.click('#btn-hud-cam')
    expect(page.locator('#btn-hud-cam')).to_contain_text('FPV')


def sortie(page, mode, plane):
    page.add_init_script(device)
    page.goto(url)
    choose_sortie(page, mode)
    if plane:
        page.select_option('#pacific-plane',plane)
    page.click('#btn-run')
    page.evaluate('headset.deny=false')
    page.click('#btn-hud-vr')
    page.click('#cockpit-vr-enter')
    page.wait_for_function('headset.frames>=4')
    capture(page,plane or mode)
    page.evaluate("headset.session.end()")
    expect(page.locator('#btn-hud-vr')).to_have_attribute('data-vr','idle')
    page.wait_for_function('headset.mono>10')


with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader','--mute-audio'])
    errors = []
    try:
        for supported in (False, True):
            page = browser.new_page(viewport=dict(width=1280,height=720))
            page.on('pageerror',lambda e:errors.append(str(e)))
            if supported:
                page.on('pageerror',lambda e:print('Error',e,flush=True))
                try:
                    check(page)
                except Exception:
                    page.screenshot(path=shots/'cockpit-vr-failed.jpg')
                    print(page.evaluate("({phase:document.getElementById('btn-hud-vr')?.dataset.vr,last:headset.last,frames:headset.frames,requests:headset.requests})"))
                    raise
            else:
                page.add_init_script("Object.defineProperty(navigator,'xr',{value:undefined})")
                fly(page)
                expect(page.locator('#btn-hud-vr')).to_be_hidden()
                page.click('#btn-hud-cam')
                expect(page.locator('#btn-hud-cam')).to_contain_text('FPV')
            assert not errors, errors
            page.close()
        for mode, model in [('free','corsair'),('circuit',None),('fire',None),('run',None),('tasman',None)]:
            page = browser.new_page(viewport=dict(width=1280,height=720))
            page.on('pageerror',lambda e:errors.append(str(e)))
            print('Testing',mode,model,flush=True)
            try:
                sortie(page,mode,model)
            except Exception:
                page.screenshot(path=shots/'cockpit-vr-failed.jpg')
                raise
            assert not errors, errors
            page.close()
    finally:
        browser.close()
