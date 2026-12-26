import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION_META,AXIS_META,DEFAULT_KEYS,createEmptyBindings,deviceKeyForGamepad,
  saveControlBindings,loadControlBindings,resetControlBindings
} from '../src/input/ControlBindings.ts';

let pads=[];
Object.defineProperty(globalThis,'navigator',{value:{getGamepads:()=>pads,maxTouchPoints:0},configurable:true});
globalThis.window=new EventTarget();
globalThis.HTMLInputElement=class {};
globalThis.HTMLSelectElement=class {};
globalThis.innerWidth=1280;
globalThis.innerHeight=720;
globalThis.matchMedia=()=>({matches:false});
const {InputManager}=await import('../src/input/InputManager.ts');
const key=(code,pressed=true)=>window.dispatchEvent(Object.assign(new Event(pressed?'keydown':'keyup'),{code}));
const seat={role:'pilot',control:'keyboard',gamepadIndex:-1,label:'KB'};
function setup(t){
  const pad={id:'Test flight panel',index:0,connected:true,mapping:'',axes:[0,0,0,0,-.5,.5],
    buttons:Array.from({length:20},()=>({pressed:false,value:0}))};
  pads=[pad];
  const device={deviceKey:deviceKeyForGamepad(pad),deviceName:pad.id};
  const axis=axisIndex=>({...device,axisIndex,inverted:false,deadzone:0,expo:0});
  const button=buttonIndex=>({...device,buttonIndex});
  const input=new InputManager();
  input.setBindings(createEmptyBindings());
  t.after(()=>{input.dispose();pads=[];resetControlBindings();});
  const controls={pitch:.5,cooling:.5};
  return {pad,input,controls,axis,button,tick:dt=>input.adjustEngineControls(dt,controls)};
}

test('Manual keys are distinct, remappable and independent of existing controls',t=>{
  const {input,controls,tick,pad}=setup(t);
  for(const [action,code] of Object.entries({propFiner:'Digit9',propCoarser:'Digit0',coolingOpen:'Insert',coolingClose:'Delete'})){
    assert.equal(DEFAULT_KEYS[action],code);
    assert.deepEqual(Object.keys(DEFAULT_KEYS).filter(k=>DEFAULT_KEYS[k]===code),[action]);
    assert.ok(ACTION_META.find(m=>m.action===action)?.supportsButton);
  }
  pad.buttons[0].pressed=true;
  pad.axes.fill(-1);
  for(const code of ['Digit1','Digit2','Digit3','ShiftLeft','Minus','PageDown'])key(code);
  tick(.5);
  assert.deepEqual(controls,{pitch:.5,cooling:.5});
  assert.equal(input.getFlaps(),1);
  input.setBindings({...createEmptyBindings(),keys:{fire:'Digit9',coolingOpen:'Digit6'}});
  key('Digit9');key('Insert');
  tick(.5);
  assert.deepEqual(controls,{pitch:.5,cooling:.5});
  key('Digit6');tick(.5);
  assert.deepEqual(controls,{pitch:.5,cooling:.75});
});

test('Travel depends on elapsed time, clamps at both stops and clears on blur',t=>{
  const {controls,tick}=setup(t);
  key('Digit9');key('Delete');
  for(const dt of [0,-1,NaN,Infinity])tick(dt);
  assert.deepEqual(controls,{pitch:.5,cooling:.5});
  for(let i=0;i<60;i++)tick(1/120);
  assert.ok(Math.abs(controls.pitch-.75)<1e-10 && Math.abs(controls.cooling-.25)<1e-10);
  tick(2);
  assert.deepEqual(controls,{pitch:1,cooling:0});
  key('Digit0');key('Insert');tick(.5);
  assert.deepEqual(controls,{pitch:1,cooling:0});
  key('Digit9',false);key('Delete',false);tick(2);
  assert.deepEqual(controls,{pitch:0,cooling:1});
  key('Digit9');key('Delete');key('Digit0',false);key('Insert',false);
  window.dispatchEvent(new Event('blur'));tick(.5);
  assert.deepEqual(controls,{pitch:0,cooling:1});
});

test('Controller buttons and chords obey menu suppression and never double keyboard travel',t=>{
  const {controls,tick,input,button,pad}=setup(t);
  const bindings=createEmptyBindings();
  bindings.buttons={propFiner:button(16),coolingClose:{...button(17),modifier:18}};
  saveControlBindings(bindings);
  assert.deepEqual(loadControlBindings(),bindings);
  const press=(n,value)=>{pad.buttons[n]={pressed:value,value:Number(value)};};
  press(16,true);press(17,true);
  input.suppressMenuButtons(true);
  tick(.25);
  assert.deepEqual(controls,{pitch:.5,cooling:.5});
  press(16,false);press(17,false);
  input.getPilotInput(seat,true);
  press(16,true);press(17,true);
  tick(.25);
  assert.deepEqual(controls,{pitch:.625,cooling:.5});
  press(18,true);key('Digit9');tick(.25);
  assert.deepEqual(controls,{pitch:.75,cooling:.375});
  key('Digit0');key('Digit9',false);press(18,false);tick(.25);
  assert.deepEqual(controls,{pitch:.75,cooling:.375});
});

test('Spare analog levers support inversion and release to digital on disconnect or duplicate mapping',t=>{
  const {controls,tick,input,axis,pad}=setup(t);
  const bindings=createEmptyBindings();
  bindings.axes={propPitchAxis:axis(4),coolingAxis:{...axis(5),inverted:true}};
  for(const name of Object.keys(bindings.axes))assert.ok(AXIS_META.find(m=>m.action===name)?.unipolar);
  saveControlBindings(bindings);
  assert.deepEqual(loadControlBindings(),bindings);
  key('Digit0');key('Delete');
  tick(.5);
  assert.deepEqual(controls,{pitch:.75,cooling:.75});
  pad.connected=false;tick(.5);
  assert.deepEqual(controls,{pitch:.5,cooling:.5});
  pad.connected=true;
  bindings.axes.throttle=axis(4);
  input.setBindings(bindings);
  tick(.5);
  assert.deepEqual(controls,{pitch:.25,cooling:.75});
  assert.equal(input.sampleCustomAxisValue('throttle',true),.75);
});

test('Explicit keyboard mode ignores bound hardware and still accepts held keys',t=>{
  const {controls,tick,input,axis,button,pad}=setup(t);
  input.mode='keyboard';
  input.setBindings({...createEmptyBindings(),axes:{propPitchAxis:axis(4)},buttons:{coolingOpen:button(16)}});
  pad.buttons[16].pressed=true;
  tick(.5);
  assert.deepEqual(controls,{pitch:.5,cooling:.5});
  key('Digit0');key('Delete');tick(.5);
  assert.deepEqual(controls,{pitch:.25,cooling:.25});
});
