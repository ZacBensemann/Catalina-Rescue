import test from 'node:test';
import assert from 'node:assert/strict';
import {bindHangarInput} from '../src/ui/HangarInput.ts';

class Stage extends EventTarget {
  style={touchAction:'pan-y'};
  dataset={};
  captured=new Set();
  clientWidth=600;
  clientHeight=400;
  closest(){return null;}
  focus(){this.focused=true;}
  setPointerCapture(id){this.captured.add(id);}
  hasPointerCapture(id){return this.captured.has(id);}
  releasePointerCapture(id){this.captured.delete(id);}
}

// Use real EventTarget dispatch and AbortSignal cleanup. Only the stage's
// dimensions, pointer capture and the receiving camera need substitutes.
function setup(t){
  globalThis.window=new EventTarget();
  globalThis.Element=Stage;
  const dialog=new EventTarget(),stage=new Stage(),calls=[];
  dialog.open=true;
  dialog.querySelector=selector=>selector==='#hangar-stage' ? stage : null;
  const dispose=bindHangarInput(dialog,{
    rotate:(x,y)=>calls.push(['rotate',x,y]),
    zoom:f=>calls.push(['zoom',f]),
    reset:()=>calls.push(['reset'])
  });
  t.after(()=>{dispose();delete globalThis.window;delete globalThis.Element;});
  const send=(target,type,data={})=>!target.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),data));
  const pointer=(type,pointerId,clientX,clientY,extra={})=>send(
    type==='pointerdown'||type==='lostpointercapture' ? stage : window,type,
    {pointerId,clientX,clientY,button:0,pointerType:'touch',...extra});
  const key=(key,extra)=>send(dialog,'keydown',{key,...extra});
  const wheel=(deltaY,deltaMode=0)=>send(stage,'wheel',{deltaY,deltaMode});
  return {stage,dialog,calls,dispose,send,pointer,key,wheel};
}

test('primary drag rotates the view and recovers from missed mouse releases',t=>{
  const {stage,calls,pointer}=setup(t);
  const mouse={pointerType:'mouse',buttons:1};
  assert.equal(pointer('pointerdown',1,0,0,{...mouse,button:2}),false);
  assert.ok(pointer('pointerdown',1,0,0,mouse));
  assert.ok(stage.focused && stage.captured.has(1));
  pointer('pointermove',1,150,100,mouse);
  const [[action,yaw,pitch]]=calls;
  assert.equal(action,'rotate');
  assert.ok(Math.abs(yaw+Math.PI/2)<1e-12 && Math.abs(pitch-Math.PI/4)<1e-12);
  pointer('pointermove',1,200,0,{...mouse,buttons:0});
  pointer('pointermove',1,220,0,mouse);
  assert.equal(calls.length,1);
  assert.equal(stage.dataset.dragging,undefined);
});

test('pinching uses distance ratios and either finger can resume a one-pixel drag',t=>{
  const {calls,pointer}=setup(t);
  for(const lift of [1,2]){
    calls.length=0;
    pointer('pointerdown',1,10,10);
    pointer('pointerdown',2,110,10);
    pointer('pointerdown',3,100,0);
    pointer('pointermove',3,10,0);
    pointer('pointermove',2,210,10);
    pointer('pointermove',1,110,10);
    assert.deepEqual(calls,[['zoom',2],['zoom',.5]]);
    pointer('pointerup',lift);
    pointer('pointermove',3-lift,lift===1 ? 211 : 111,10);
    assert.deepEqual(calls[2],['rotate',-2*Math.PI/600,0]);
    pointer('pointercancel',3-lift);
    pointer('pointermove',3-lift,200,200);
    assert.equal(calls.length,3);
  }
});

test('coincident fingers, loss of capture and window blur leave no runaway zoom or drag',t=>{
  const {stage,calls,pointer,send}=setup(t);
  pointer('pointerdown',1,100,100);
  pointer('pointerdown',2,150,100);
  pointer('pointermove',2,100,100);
  pointer('pointermove',2,50,100);
  pointer('lostpointercapture',2);
  pointer('pointermove',2,200,100);
  send(window,'blur');
  pointer('pointermove',1,0,100);
  assert.deepEqual(calls,[]);
  assert.ok(!stage.captured.has(1));
});

test('wheel units, reversible keyboard steps and dialog shortcut scope',t=>{
  const {calls,key,wheel}=setup(t);
  assert.ok(wheel(-16) && wheel(-1,1) && wheel(1,2));
  assert.ok(calls[0][1]>1 && calls[2][1]<1);
  assert.deepEqual(calls[0],calls[1]);
  calls.length=0;
  for(const k of ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','R'])assert.ok(key(k));
  assert.ok(calls[0][1]>0 && calls[1][1]<0 && calls[2][2]<0 && calls[3][2]>0);
  assert.ok(calls[4][1]>1 && Math.abs(calls[4][1]*calls[5][1]-1)<1e-12);
  assert.deepEqual(calls[6],['reset']);
  key('r',{repeat:true});
  assert.ok(!key('r',{ctrlKey:true}) && !key('Escape') && !key('Tab'));
  assert.equal(calls.length,7);
});

test('closing mid-drag releases capture, restores touch scrolling and removes listeners',t=>{
  const {stage,dialog,calls,pointer,key,wheel,send,dispose}=setup(t);
  assert.equal(stage.style.touchAction,'none');
  pointer('pointerdown',1,0,0);
  send(dialog,'close');
  assert.equal(stage.style.touchAction,'pan-y');
  assert.equal(stage.captured.size,0);
  pointer('pointermove',1,50,10);
  assert.ok(!key('r') && !wheel(10) && !pointer('pointerdown',2,0,0));
  assert.deepEqual(calls,[]);
  dispose();
});
