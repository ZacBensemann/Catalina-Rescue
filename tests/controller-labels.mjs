import assert from 'node:assert/strict';
import test from 'node:test';
import {createEmptyBindings,deviceKeyForGamepad} from '../src/input/ControlBindings.ts';
import {actionLabel,buttonLabel} from '../src/input/ActionLabels.ts';

let pads=[];
Object.defineProperty(globalThis,'navigator',{value:{getGamepads:()=>pads},configurable:true});
globalThis.HTMLInputElement=class {};
globalThis.HTMLSelectElement=class {};
globalThis.window=new EventTarget();
globalThis.innerWidth=1280;
globalThis.innerHeight=720;
globalThis.matchMedia=()=>({matches:false});
const {InputManager}=await import('../src/input/InputManager.ts');
const seat={control:'keyboard',role:'pilot',gamepadIndex:-1,label:'KB'};
const key=(code,down=true)=>window.dispatchEvent(Object.assign(new Event(down?'keydown':'keyup'),{code}));
function controller(id,index=0,mapping='standard',axes=[0,0,0,0]){
  return {id,index,mapping,axes,connected:true,buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
}

test('pilot prompts follow live controllers, explicit seat, hot swap, chords and keyboard mode',t=>{
  const input=new InputManager();
  t.after(()=>{input.dispose();pads=[];});
  const xbox=controller('Xbox Wireless Controller');
  const ps=controller('DualSense Wireless Controller',1);
  assert.equal(input.keyLabel('fire'),'Space');
  pads=[xbox,ps];
  const label=a=>input.keyLabel(a);
  assert.deepEqual(['fire','throttleUp','groundBrake','pause','camera'].map(label),['X','RT','A','Menu','Y']);
  input.getPilotInput({...seat,control:'gamepad',gamepadIndex:1},true);
  assert.deepEqual(['fire','throttleUp','groundBrake','pause','camera'].map(label),['Square','R2','Cross','Options','Triangle']);
  const state=createEmptyBindings();
  state.buttons.fire={deviceName:'Xbox',deviceKey:deviceKeyForGamepad(xbox),buttonIndex:7,modifier:4};
  state.keys.fire='KeyN';
  input.setBindings(state);
  assert.equal(label('fire'),'LB + RT');
  assert.equal(input.keyboardLabel('fire'),'N');
  pads[0]=null;
  assert.equal(label('fire'),'N');
  pads[0]=xbox;
  assert.equal(label('fire'),'LB + RT');
  input.mode='keyboard';
  assert.equal(label('fire'),'N');
  input.mode='auto';
  input.setBindings(createEmptyBindings());
  assert.equal(label('fire'),'Square');
  pads=[];
  assert.equal(label('fire'),'Space');
});

test('physical button numbers, mapped axes and reassigned triggers match the editor',()=>{
  const stick=controller('Thrustmaster TCA Sidestick Airbus',0,'',[0,0,0,0,3.2857]);
  const bindings=createEmptyBindings();
  const label=a=>actionLabel(a,bindings,'auto',[stick]);
  assert.deepEqual(['fire','camera','groundBrake','bail','pause'].map(label),
    ['Trigger','Btn 6','Btn 15','Btn 16','Btn 10']);
  const device={deviceName:stick.id,deviceKey:deviceKeyForGamepad(stick)};
  bindings.buttons.camera={...device,buttonIndex:0};
  bindings.axes.pitch={...device,axisIndex:2,inverted:false};
  assert.equal(label('pitchUp'),'Axis 2 ↓');
  bindings.axes.pitch.inverted=true;
  assert.equal(label('pitchUp'),'Axis 2 ↑');
  assert.equal(label('fire'),'Space');
  assert.equal(label('camera'),'Trigger');
  assert.equal(buttonLabel(stick,1),'Btn 2');
});

test('a circular gamepad reaches both roll commands without changing aircraft response',t=>{
  const input=new InputManager(),pad=controller('Xbox');
  t.after(()=>{input.dispose();pads=[];});
  pads=[pad];
  for(const dir of [-1,1]){
    pad.axes=[dir*.7,-.7,0,0];
    input.jumpMode=false;
    assert.ok(Math.abs(input.getPilotInput(seat,true).roll)<.7);
    input.jumpMode=true;
    const {pitch,roll}=input.getPilotInput(seat,true);
    assert.equal(roll,dir);
    assert.equal(pitch,-1);
  }
});

test('jump look reads independent axes, hat, rebound keys and rear without changing trim',t=>{
  let cameras=0;
  const input=new InputManager({onToggleCamera:()=>cameras++});
  t.after(()=>{input.dispose();pads=[];});
  input.jumpMode=true;
  input.setTrimPitch(.12);
  const pad=controller('Xbox');
  pads=[pad];
  const tick=()=>{input.getPilotInput(seat,true);return input.getJumpLook();};
  pad.axes=[-.8,.4,1,-1];
  pad.buttons[3].pressed=true;
  assert.deepEqual(tick(),{x:1,y:1,rear:false});
  assert.equal(input.jumpLookLabel(),'Right stick');
  pad.axes=[-.8,.4,.05,-.08];
  assert.deepEqual(tick(),{x:0,y:0,rear:false});
  input.invertPitch=true;
  assert.equal(input.keyLabel('pitchDown'),'Left stick ↑');
  key('KeyE');
  assert.ok(input.getPilotInput(seat,true).roll<-.3);
  assert.equal(input.getJumpLook().x,1);
  key('KeyE',false);
  assert.equal(cameras,1);
  const stick=controller('Logitech Extreme 3D Pro',0,'',[0,0,0,0,0,0,0,0,0,-1]);
  pads=[stick];
  assert.deepEqual(tick(),{x:0,y:1,rear:false});
  assert.equal(input.jumpLookLabel(),'Hat');
  stick.axes[9]=0;
  assert.deepEqual(tick(),{x:0,y:0,rear:false});
  input.mode='keyboard';
  input.setBindings({...createEmptyBindings(),keys:{yawLeft:'KeyN',trimDown:'KeyO'}});
  for(const code of ['KeyN','KeyO','Period'])key(code);
  assert.deepEqual(tick(),{x:-1,y:-1,rear:true});
  assert.equal(input.getTrimPitch(),.12);
  for(const code of ['KeyN','KeyO','Period'])key(code,false);
  assert.deepEqual(tick(),{x:0,y:0,rear:false});
  input.jumpMode=false;
  key('KeyO');
  assert.ok(input.getTrimPitch()<.12);
});
