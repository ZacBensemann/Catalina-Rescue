import test from 'node:test';
import assert from 'node:assert/strict';

let pads=[];
const listeners=new Map();
globalThis.window={
  visualViewport:{width:1280,height:720,offsetLeft:0,offsetTop:0},
  addEventListener(name,handler){listeners.set(name,handler)},
  removeEventListener(name){listeners.delete(name)},
};
globalThis.HTMLInputElement=class {};
globalThis.HTMLSelectElement=class {};
globalThis.Element=class {
  constructor(selector){this.selector=selector;}
  closest(query){return query.split(',').some(s=>s.trim()===this.selector)?this:null;}
};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>pads}});
const {InputManager}=await import('../src/input/InputManager.ts');
const {deviceKeyForGamepad}=await import('../src/input/ControlBindings.ts');

function setup(t){
  let switches=0;
  const input=new InputManager({onToggleCamera:()=>switches++});
  const poll=()=>input.getPilotInput({role:'pilot',control:'keyboard',gamepadIndex:-1},true);
  const key=(code,down=true,repeat=false)=>listeners.get(down?'keydown':'keyup')({code,repeat,target:null});
  t.after(()=>{input.dispose();pads=[];});
  return {input,poll,key,count:()=>switches};
}

test('A repeating camera key cannot retrigger on focus return',t=>{
  const {key,count}=setup(t);
  key('KeyV');
  listeners.get('blur')();
  key('KeyV',true,true);
  assert.equal(count(),1);
  key('KeyV',false);
  key('KeyV');
  assert.equal(count(),2);
});

test('Remapped destination key, controller button and mobile NAV advance one landmark each',t=>{
  const actions=[];
  const input=new InputManager({onLandAction:action=>actions.push(action)});
  t.after(()=>{input.dispose();pads=[];});
  const pad={id:'Xbox Wireless Controller',mapping:'standard',connected:true,index:0,axes:[0,0,0,0],
    buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  pads=[pad];
  input.setBindings({version:1,keys:{destination:'KeyJ'},axes:{},buttons:{
    destination:{deviceKey:deviceKeyForGamepad(pad),deviceName:pad.id,buttonIndex:3}
  }});
  const key=(code,repeat=false)=>listeners.get('keydown')({code,repeat,target:null});
  key('KeyT');
  assert.deepEqual(actions,[]);
  key('KeyJ');
  key('KeyJ',true);
  assert.deepEqual(actions,['destination']);
  const poll=()=>input.getPilotInput({role:'pilot',control:'keyboard',gamepadIndex:-1},true);
  poll();
  pad.buttons[3]={pressed:true,value:1};
  poll();poll();
  assert.deepEqual(actions,['destination','destination']);
  input.nextDestination();
  assert.deepEqual(actions,['destination','destination','destination']);
});

for(const [id,mapping,button] of [
  ['Xbox Wireless Controller','standard',3],
  ['Alpha Flight Controls (STANDARD GAMEPAD Vendor: 294b Product: 1900)','standard',2],
  ['Logitech Extreme 3D (Vendor: 046d Product: c215)','',5],
]){
  test(id+' cycles once per press even when keyboard takes control of pitch',t=>{
    const {input,key,poll,count}=setup(t);
    const pad={id,mapping,connected:true,index:0,axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    pads=[pad];
    const press=pressed=>{pad.buttons[button]={pressed,value:Number(pressed)};poll();};
    press(true);
    assert.equal(count(),1);
    key('KeyW');poll();
    key('KeyW',false);poll();
    assert.equal(count(),1,'no second activation when keyboard releases');
    key('KeyW');poll();
    press(false);press(true);poll();press(false);
    assert.equal(count(),2,'camera press works during pitch override');
    input.setBindings({version:1,keys:{},axes:{},buttons:{
      trimReset:{deviceKey:deviceKeyForGamepad(pad),deviceName:id,buttonIndex:button},
    }});
    press(true);press(false);
    assert.equal(count(),2,'a reassigned button no longer cycles views');
  });
}

test('Pointer movement over flight controls leaves the gunner aim on the canvas',t=>{
  const {input}=setup(t);
  const move=(selector,clientX,clientY)=>{
    listeners.get('mousemove')({target:new Element(selector),clientX,clientY});
    const {aimX,aimY}=input.getGunnerInput({role:'gunner',control:'keyboard'});
    return [aimX,aimY];
  };
  assert.deepEqual(move('canvas',960,180),[.5,.5]);
  for(const target of ['button','dialog','.flight-map','#touch-pilot']){
    assert.deepEqual(move(target,80,700),[.5,.5],target);
  }
  assert.deepEqual(move('canvas',320,540),[-.5,-.5]);
});
