import test from 'node:test';
import assert from 'node:assert/strict';
import {BlisterTouch} from '../src/input/BlisterTouch.ts';

function setup(t){
  globalThis.window=new EventTarget();
  globalThis.document=new EventTarget();
  const held=new Set();
  const canvas=Object.assign(new EventTarget(),{
    style:{touchAction:'manipulation'},
    getBoundingClientRect:()=>({width:915,height:360}),
    setPointerCapture(id){held.add(id);},
    hasPointerCapture:id=>held.has(id),
    releasePointerCapture(id){held.delete(id);}
  });
  const aim=new BlisterTouch(canvas);
  t.after(()=>{aim.dispose();delete globalThis.window;delete globalThis.document;});
  function send(type,pointerId,x,y,at=0,pointerType='touch',target=canvas){
    const event=Object.assign(new Event(type,{cancelable:true}),{
      pointerId,clientX:x,clientY:y,pointerType,isPrimary:false
    });
    Object.defineProperty(event,'timeStamp',{value:at});
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return {canvas,held,aim,send};
}

test('Relative blister drag keeps aim on release, ignores nearby flight controls and other pointers',t=>{
  const {canvas,held,aim,send}=setup(t);
  assert.equal(send('pointerdown',1,40,40),false);
  aim.setActive(true);
  assert.equal(canvas.style.touchAction,'none');
  assert.equal(send('pointerdown',1,40,40,0,'mouse'),false);
  assert.equal(send('pointerdown',2,40,40,0,'pen'),false);
  const fire=new EventTarget();
  assert.equal(send('pointerdown',3,40,40,0,'touch',fire),false);
  send('pointermove',3,120,120);
  assert.equal(send('pointerdown',4,320,275),true);
  assert.deepEqual([aim.x,aim.y],[0,0]);
  send('pointermove',4,410,230);
  aim.setActive(true);
  send('pointerdown',5,100,100);
  send('pointermove',5,10,25);
  send('pointerup',5,10,25);
  assert.deepEqual([...held],[4]);
  send('pointerup',4,410,230);
  assert.deepEqual([aim.x,aim.y],[.5,.25]);
  assert.equal(held.size,0);
  send('pointerdown',6,465,110);
  send('pointermove',6,850,350);
  assert.deepEqual([aim.x,aim.y],[1,-1]);
  send('pointermove',6,805,305);
  assert.deepEqual([aim.x,aim.y],[.75,-.75]);
});

test('Only two nearby short taps recenter, even after normal capture release',t=>{
  const {aim,send}=setup(t);
  aim.setActive(true);
  send('pointerdown',1,340,160);
  send('pointerup',1,250,160,40);
  const tap=(x,time,duration=70)=>{
    send('pointerdown',2,x,240,time);
    send('pointerup',2,x+2,241,time+duration);
    send('lostpointercapture',2,x+2,241,time+duration);
  };
  tap(250,80);
  tap(250,600); // too late
  tap(310,740); // too far apart
  tap(310,860,325); // held
  tap(310,1210);
  assert.equal(aim.x,-.5);
  tap(318,1320);
  assert.deepEqual([aim.x,aim.y],[0,0]);
});

test('Cancelled drags, blur, view exit and disposal cannot leave stale controls',t=>{
  const {canvas,held,aim,send}=setup(t);
  aim.setActive(true);
  for(const end of ['pointercancel','lostpointercapture']){
    send('pointerdown',4,250,150);
    send('pointermove',4,295,150);
    send(end,4,295,150);
    const previous=aim.x;
    send('pointermove',4,650,300);
    assert.equal(aim.x,previous);
    assert.equal(held.size,0);
  }
  for(const reset of [()=>window.dispatchEvent(new Event('blur')),
    ()=>document.dispatchEvent(new Event('visibilitychange')),()=>aim.setActive(false)]){
    send('pointerdown',1,340,130);
    send('pointermove',1,430,40);
    reset();
    assert.deepEqual([aim.x,aim.y,held.size],[0,0,0]);
  }
  assert.equal(canvas.style.touchAction,'manipulation');
  aim.setActive(true);
  canvas.setPointerCapture=()=>{throw new Error('gone');};
  send('pointerdown',2,120,140);
  send('pointermove',2,300,60);
  assert.deepEqual([aim.x,aim.y],[0,0]);
  aim.dispose();
  assert.equal(send('pointerdown',3,80,20),false);
  assert.equal(canvas.style.touchAction,'manipulation');
});
