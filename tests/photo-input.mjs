import assert from 'node:assert/strict';
import test from 'node:test';
import {bindPhotoInput} from '../src/ui/PhotoInput.ts';

function bind(t){
  globalThis.window=new EventTarget();
  globalThis.Element=class extends EventTarget {closest(){return null;}};
  const stage=Object.assign(new Element(),{
    style:{touchAction:''},dataset:{},clientWidth:900,clientHeight:450,
    focus(){},setPointerCapture(){},hasPointerCapture(){return false;}
  });
  const dialog=Object.assign(new Element(),{open:true,querySelector:s=>s==='#photo-stage'?stage:null});
  const calls=[],orbit={};
  for(const name of ['rotate','zoom','roll','reset'])orbit[name]=(...args)=>calls.push([name,...args]);
  let draws=0;
  const dispose=bindPhotoInput(dialog,orbit,()=>draws++);
  t.after(()=>{
    dispose();
    delete globalThis.Element;
    delete globalThis.window;
    assert.equal(draws,calls.length);
  });
  const send=(target,type,data={})=>!target.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),data));
  return {calls,stage,dialog,send,dispose};
}

test('Photo keys move the camera, roll in both directions and leave dialog navigation alone',t=>{
  const {calls,send,dialog}=bind(t);
  const key=(key,options)=>send(dialog,'keydown',{key,...options});
  for(const k of ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','q','E','R'])assert.ok(key(k));
  assert.ok(calls[0][1]<0 && calls[1][1]>0 && calls[2][2]>0 && calls[3][2]<0);
  assert.ok(calls[4][1]>1 && calls[5][1]<1);
  assert.deepEqual(calls.slice(6),[['roll',Math.PI/36],['roll',-Math.PI/36],['reset']]);
  assert.ok(key('r',{repeat:true}));
  assert.ok(!key('Escape') && !key('Tab') && !key('q',{ctrlKey:true}));
  assert.equal(calls.length,9);
});

test('Photo drag, pinch, wheel and stick redraw only while bound',t=>{
  const {calls,stage,dialog,send,dispose}=bind(t);
  function pointer(type,id,x){
    return send(type==='pointerdown'?stage:window,type,{button:0,pointerId:id,pointerType:'touch',clientX:x,clientY:60});
  }
  pointer('pointerdown',1,100);
  pointer('pointermove',1,150);
  pointer('pointerdown',2,250);
  pointer('pointermove',2,350);
  assert.ok(calls[0][0]==='rotate' && calls[0][1]<0);
  assert.deepEqual(calls[1],['zoom',2]);
  assert.ok(send(stage,'wheel',{deltaMode:0,deltaY:-50}));
  assert.ok(calls[2][1]>1);
  const stick=()=>send(dialog,'photo-orbit',{detail:{x:.015,y:.012}});
  stick();
  assert.deepEqual(calls[3],['rotate',.03,-.024]);
  send(dialog,'photo-orbit',{detail:{x:NaN,y:0}});
  send(dialog,'close');
  pointer('pointermove',1,230);
  stick();
  assert.equal(stage.style.touchAction,'');
  assert.equal(calls.length,4);
  dispose();
});
