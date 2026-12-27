import test from 'node:test';
import assert from 'node:assert/strict';
import {JumpLook} from '../src/game/JumpLook.ts';

function advance(look,seconds,input,hz=60){
  for(let i=0;i<Math.round(seconds*hz);i++)look.update(1/hz,input);
}

test('head turns independently to see the canopy, ground and rear in dive and glide',()=>{
  const look=new JumpLook();
  for(const base of [-1.28,-.44,.08]){
    look.reset();
    assert.equal(look.pitch(base),base);
    advance(look,1.5,{x:1,y:1});
    assert.ok(look.yaw>3.14 && look.yaw<=Math.PI);
    assert.ok(look.pitch(base)>1.54 && look.pitch(base)<Math.PI/2);
    advance(look,2.5,{x:-1,y:-1});
    assert.ok(look.yaw< -3.14 && look.yaw>=-Math.PI);
    assert.ok(look.pitch(base)< -1.54 && look.pitch(base)>-Math.PI/2);
    advance(look,.2);
    assert.ok(look.yaw< -3);
    advance(look,.35);
    assert.ok(look.yaw> -2 && look.yaw< -.1);
    advance(look,1.5);
    assert.ok(Math.abs(look.yaw)<.001 && Math.abs(look.pitch(base)-base)<.001);
  }
});

test('partial stick travel remains proportional across frame rates and rear peek levels the horizon',()=>{
  const slow=new JumpLook(),fast=new JumpLook();
  advance(slow,.6,{x:-.4,y:.2},30);
  advance(fast,.6,{x:-.4,y:.2},120);
  assert.ok(Math.abs(slow.yaw-fast.yaw)<.025 && Math.abs(slow.pitch(-.9)-fast.pitch(-.9))<.02);
  assert.ok(fast.yaw<-.65 && fast.yaw>-.9);
  advance(fast,1,{x:0,y:0,rear:true});
  assert.ok(fast.yaw< -3.14 && Math.abs(fast.pitch(-1.2))<.001);
  advance(fast,2);
  assert.ok(Math.abs(fast.yaw)<.001 && Math.abs(fast.pitch(-1.2)+1.2)<.001);
});

function stageFixture(){
  const view=new EventTarget();
  const doc=Object.assign(new EventTarget(),{defaultView:view});
  const captures=new Set();
  const stage=Object.assign(new EventTarget(),{
    style:{touchAction:'pan-y'},clientWidth:800,clientHeight:400,ownerDocument:doc,
    closest:()=>null,
    setPointerCapture:id=>captures.add(id),
    releasePointerCapture:id=>captures.delete(id),
    hasPointerCapture:id=>captures.has(id)
  });
  function send(type,id,x,y,pointerType='touch',buttons=1){
    const event=Object.assign(new Event(type,{cancelable:true}),{
      pointerType,pointerId:id,clientX:x,clientY:y,buttons,button:0,isPrimary:id===1
    });
    (type==='pointerdown'?stage:view).dispatchEvent(event);
    return event.defaultPrevented;
  }
  return {look:new JumpLook(stage),stage,view,send,captures};
}

test('touch steering keeps its pointer, a second finger can look around, and pause clears capture',()=>{
  const {look,stage,send,captures}=stageFixture();
  stage.closest=()=>stage;
  assert.equal(send('pointerdown',1,100,350),false);
  stage.closest=()=>null;
  assert.ok(send('pointerdown',2,230,300));
  assert.deepEqual([...captures],[2]);
  send('pointermove',2,630,115);
  send('pointermove',1,200,0);
  send('pointerup',1,200,0);
  advance(look,1);
  assert.ok(look.yaw>3.14 && look.pitch(-1)>1.54);
  look.reset();
  assert.equal(captures.size,0);
  send('pointermove',2,0,100);
  advance(look,.1);
  assert.equal(look.yaw,0);
  assert.equal(look.pitch(-1),-1);
  look.dispose();
  assert.equal(stage.style.touchAction,'pan-y');
  assert.equal(send('pointerdown',2,100,100),false);
});

test('short drag between frames is retained, then recentres even after missing mouseup or blur',()=>{
  const {look,send,view,captures}=stageFixture();
  send('pointerdown',1,600,100,'mouse');
  send('pointermove',1,350,250,'mouse');
  send('pointermove',1,350,250,'mouse',0);
  advance(look,.25);
  assert.ok(look.yaw< -1.8 && look.pitch(-.4)< -1.45);
  assert.equal(captures.size,0);
  advance(look,2);
  assert.ok(Math.abs(look.yaw)<.001);
  send('pointerdown',1,100,120,'mouse');
  send('pointermove',1,200,270,'mouse');
  advance(look,.1);
  view.dispatchEvent(new Event('blur'));
  assert.equal(captures.size,0);
  assert.equal(look.yaw,0);
  look.dispose();
});
