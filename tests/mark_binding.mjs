import test from 'node:test';
import assert from 'node:assert/strict';

const pad={id:'Test Flight Stick',index:0,connected:true,mapping:'',axes:[0,0,0,0],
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

test('default mark key is unique and C doubles as a rescue-only shortcut without starting a bailout',t=>{
  assert.deepEqual(Object.keys(DEFAULT_KEYS).filter(k=>DEFAULT_KEYS[k]==='Semicolon'),['crewMark']);
  let marks=0,rescue=false;
  const input=new InputManager({onCrewMark:()=>marks++,canCrewMark:()=>rescue});
  t.after(()=>input.dispose());
  assert.equal(input.keyLabel('crewMark'),';');
  key('KeyC');
  assert.ok(input.bailHeld());
  up('KeyC');
  assert.equal(marks,0);
  rescue=true;
  key('KeyC');key('KeyC',true);
  assert.equal(marks,1);
  assert.equal(input.bailHeld(),false);
  rescue=false;
  key('KeyC',true);
  assert.equal(input.bailHeld(),false);
  up('KeyC');
  rescue=true;
  key('Semicolon');key('Semicolon',true);up('Semicolon');
  assert.equal(marks,2);
});

test('remapping either action disables the default C shortcut',t=>{
  let marks=0;
  const input=new InputManager({onCrewMark:()=>marks++,canCrewMark:()=>true});
  t.after(()=>input.dispose());
  input.setBindings({...createEmptyBindings(),keys:{crewMark:'Digit8'}});
  key('KeyC');
  assert.ok(input.bailHeld());
  up('KeyC');key('Semicolon');up('Semicolon');
  assert.equal(marks,0);
  key('Digit8');up('Digit8');
  assert.equal(marks,1);
  input.setBindings({...createEmptyBindings(),keys:{bail:'Digit9'}});
  key('KeyC');up('KeyC');
  assert.equal(marks,1);
  key('Digit9');
  assert.ok(input.bailHeld());
  up('Digit9');
});

test('crew mark accepts a controller binding and emits once per press',t=>{
  assert.ok(ACTION_META.find(row=>row.action==='crewMark')?.supportsButton);
  const state=createEmptyBindings();
  state.buttons.crewMark={deviceKey:deviceKeyForGamepad(pad),deviceName:pad.id,buttonIndex:18};
  assert.deepEqual(buttonConflicts(state,'bail',state.buttons.crewMark),['crewMark']);
  let marks=0;
  const input=new InputManager({onCrewMark:()=>marks++,canCrewMark:()=>true});
  t.after(()=>input.dispose());
  input.setBindings(state);
  const tick=down=>{
    pad.buttons[18]={pressed:down,value:Number(down)};
    input.getPilotInput({role:'pilot',control:'keyboard',gamepadIndex:-1,label:'KB'},true);
  };
  tick(false);tick(true);tick(true);
  assert.equal(marks,1);
  tick(false);tick(true);tick(false);
  assert.equal(marks,2);
});
