import test from 'node:test';
import assert from 'node:assert/strict';

const pad={id:'VR pilot stick',index:0,connected:true,mapping:'',axes:[0,0,0,0],
  buttons:Array.from({length:20},()=>({pressed:false,value:0}))};
Object.defineProperty(globalThis,'navigator',{value:{getGamepads:()=>[pad],maxTouchPoints:0},configurable:true});
globalThis.HTMLInputElement=class {};
globalThis.HTMLSelectElement=class {};
globalThis.window=new EventTarget();
globalThis.innerWidth=1280;
globalThis.innerHeight=720;
globalThis.matchMedia=()=>({matches:false});
const {InputManager}=await import('../src/input/InputManager.ts');
const {ACTION_META,DEFAULT_KEYS,createEmptyBindings,deviceKeyForGamepad,buttonConflicts}=await import('../src/input/ControlBindings.ts');
const key=(code,repeat=false)=>window.dispatchEvent(Object.assign(new Event('keydown'),{code,repeat}));
const up=code=>window.dispatchEvent(Object.assign(new Event('keyup'),{code}));

test('F8 recenters once per press and respects custom keys and lost focus',t=>{
  assert.deepEqual(Object.keys(DEFAULT_KEYS).filter(k=>DEFAULT_KEYS[k]==='F8'),['recenterVR']);
  let count=0;
  const input=new InputManager({onRecenterVR:()=>count++});
  t.after(()=>input.dispose());
  assert.equal(input.keyLabel('recenterVR'),'F8');
  key('F8');key('F8',true);key('F8');
  assert.equal(count,1);
  window.dispatchEvent(new Event('blur'));
  key('F8',true);up('F8');
  assert.equal(count,1);
  key('F8');up('F8');
  assert.equal(count,2);
  input.setBindings({...createEmptyBindings(),keys:{recenterVR:'Digit8'}});
  assert.equal(input.keyLabel('recenterVR'),'8');
  key('F8');up('F8');
  assert.equal(count,2);
  key('Digit8');up('Digit8');
  assert.equal(count,3);
});

test('VR recenter controller binding fires on press and participates in conflict detection',t=>{
  assert.ok(ACTION_META.find(row=>row.action==='recenterVR')?.supportsButton);
  const state=createEmptyBindings();
  state.buttons.recenterVR={deviceKey:deviceKeyForGamepad(pad),deviceName:pad.id,buttonIndex:18};
  assert.deepEqual(buttonConflicts(state,'camera',state.buttons.recenterVR),['recenterVR']);
  let count=0;
  const input=new InputManager({onRecenterVR:()=>count++});
  t.after(()=>input.dispose());
  input.setBindings(state);
  const tick=down=>{
    pad.buttons[18]={pressed:down,value:Number(down)};
    input.getPilotInput({role:'pilot',control:'keyboard',gamepadIndex:-1,label:'KB'},true);
  };
  tick(false);tick(true);tick(true);
  assert.equal(count,1);
  tick(false);tick(true);tick(false);
  assert.equal(count,2);
});
