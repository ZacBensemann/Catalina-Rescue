import test from 'node:test';
import assert from 'node:assert/strict';

let pads = [];
const events = {};
globalThis.window = {
  visualViewport:{width:1280,height:720},
  addEventListener(name,handler){events[name]=handler;}, removeEventListener(){},
};
globalThis.HTMLInputElement = class {};
globalThis.HTMLSelectElement = class {};
globalThis.Element = class {};
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>pads}});
const {InputManager} = await import('../src/input/InputManager.ts');
const {deviceKeyForGamepad} = await import('../src/input/ControlBindings.ts');

const seat = {role:'pilot',control:'gamepad',gamepadIndex:0};
function device(id = 'Xbox Wireless Controller', mapping = 'standard', index = 0) {
  return {id,mapping,index,connected:true,axes:[0,0,0,0],
    buttons:Array.from({length:36},()=>({pressed:false,value:0}))};
}
function hold(pad,...indices) {
  pad.buttons.forEach((button,index) => {
    button.pressed = indices.includes(index);
    button.value = Number(button.pressed);
  });
}

test('Start cannot immediately pause a launch or resume, and only the next press pauses', () => {
  const pad = device();
  pads = [pad];
  let pauses = 0;
  const input = new InputManager({onPauseToggle:()=>pauses++});
  input.resetControls();
  for (const count of [0,1]) {
    hold(pad,9);
    input.suppressMenuButtons();
    for (let i = 0; i < 120; i++) input.getPilotInput(seat,true);
    assert.equal(pauses,count);
    hold(pad);
    input.getPilotInput(seat,true);
    hold(pad,9);
    input.getPilotInput(seat,true);
    input.getPilotInput(seat,true);
    assert.equal(pauses,count+1);
  }
});

test('held A, B and D-pad cannot brake, assist, trim, flap or activate other seats', () => {
  const pad = device();
  pads = [pad];
  const input = new InputManager();
  hold(pad,0,1,12,15);
  input.suppressMenuButtons();
  pad.axes[0] = 1;
  const flight = input.getPilotInput(seat,true);
  assert.equal(flight.roll,1);
  assert.equal(flight.trimPitch,0);
  assert.equal(flight.flaps,0);
  assert.equal(input.approachAssist,false);
  assert.equal(input.padGround,false);
  assert.equal(input.isPilotInteractPressed(),false);
  assert.equal(input.getOpsInput(seat).interact,false);
  const gun = input.getGunnerInput(seat);
  assert.equal(gun.fire || gun.altFire,false);
  hold(pad,1,12,15);
  input.getPilotInput(seat,true);
  hold(pad,0,1,12,15);
  input.getPilotInput(seat,true);
  assert.equal(input.padGround,true);
  assert.equal(input.getGunnerInput(seat).fire,true);
  assert.equal(input.getGunnerInput(seat).altFire,false);
  hold(pad);
  input.getPilotInput(seat,true);
  hold(pad,1,12,15);
  const next = input.getPilotInput(seat,true);
  assert.equal(input.approachAssist,true);
  assert.equal(next.flaps,.5);
  assert.ok(next.trimPitch>0);
});

test('both joystick and yoke triggers stay safe while independent switches remain live', () => {
  for (const [pad,camera] of [
    [device('Logitech Extreme 3D Pro (Vendor: 046d Product: c215)',''),5],
    [device('Alpha Flight Controls (STANDARD GAMEPAD Vendor: 294b Product: 1900)'),2],
  ]) {
    pads = [pad];
    let views = 0;
    const input = new InputManager({onToggleCamera:()=>views++});
    hold(pad,0,1,camera);
    input.suppressMenuButtons();
    input.getPilotInput(seat,true);
    assert.equal(views,1);
    assert.equal(input.isPilotTriggerPressed(),false);
    assert.equal(input.isPilotInteractPressed(),false);
    assert.equal(input.approachAssist,false);
    hold(pad);
    input.getPilotInput(seat,true);
    hold(pad,0,1);
    input.getPilotInput(seat,true);
    assert.ok(input.isPilotTriggerPressed());
    assert.ok(input.isPilotInteractPressed() || input.approachAssist);
  }
});

test('menu POV waits for centre before trimming or looking, independently of the trigger', () => {
  for (const [id,axis,neutral] of [
    ['Logitech Extreme 3D Pro (Vendor: 046d Product: c215)',9,3.2857],
    ['Logitech Extreme 3D Pro',9,0],
    ['T.A320 Pilot (Vendor: 044f Product: 0405)',4,3.2857],
    ['Alpha Flight Controls (STANDARD GAMEPAD Vendor: 294b Product: 1900)',2,3.2857],
  ]) {
    const pad=device(id,'');
    pads=[pad];
    pad.axes=Array(axis+1).fill(0);
    const input=new InputManager();
    const poll=()=>input.getPilotInput(seat,true);
    input.setTrimPitch(.1);
    pad.axes[axis]=-1;
    input.suppressMenuButtons();
    assert.equal(poll().trimPitch,.1);
    pad.axes[axis]=-.43;
    poll();
    assert.equal(input.getFreeLook().x,0);
    pad.axes[axis]=neutral;
    assert.equal(poll().trimPitch,.1);
    pad.axes[axis]=-1;
    assert.ok(poll().trimPitch>.1);
    hold(pad,0);
    input.suppressMenuButtons();
    const trim=input.getTrimPitch();
    hold(pad);
    assert.equal(poll().trimPitch,trim);
    hold(pad,0);
    assert.equal(poll().trimPitch,trim);
    assert.ok(input.isPilotTriggerPressed());
    pad.axes[axis]=neutral;
    poll();
    pad.axes[axis]=-.43;
    poll();
    assert.ok(input.getFreeLook().x>0);
  }
});

test('custom bindings and modifiers observe release before arming', () => {
  const pad = device();
  pads = [pad];
  const input = new InputManager();
  const bind = (buttonIndex,modifier) => ({deviceKey:deviceKeyForGamepad(pad),deviceName:pad.id,buttonIndex,modifier});
  input.setBindings({version:1,keys:{},axes:{},buttons:{fire:bind(0),bail:bind(4,1),dropBomb:bind(9)}});
  hold(pad,0,1,9);
  input.suppressMenuButtons();
  hold(pad,0,1,4,9);
  input.getPilotInput(seat,true);
  assert.equal(input.isPilotTriggerPressed() || input.bailHeld() || input.dropBombPressed(),false);
  hold(pad);
  input.getPilotInput(seat,true);
  hold(pad,0,1,4,9);
  input.getPilotInput(seat,true);
  assert.ok(input.isPilotTriggerPressed() && input.bailHeld() && input.dropBombPressed());
});

test('a gate is local to its controller and clears on device change or disconnect', () => {
  const a = device(), b = device('DualSense Wireless Controller','standard',1);
  pads = [a,b];
  const input = new InputManager();
  hold(a,0);
  input.suppressMenuButtons();
  hold(b,0);
  assert.equal(input.getGunnerInput(seat).fire,false);
  assert.equal(input.getGunnerInput({...seat,gamepadIndex:1}).fire,true);
  pads = [null,b];
  input.getPilotInput(seat,true);
  pads = [a,b];
  assert.equal(input.getGunnerInput(seat).fire,true);
  input.suppressMenuButtons();
  pads[0] = device('Logitech Extreme 3D Pro','');
  hold(pads[0],0);
  assert.equal(input.getGunnerInput(seat).fire,true);
});

test('Logitech standard pads and analog button thresholds match the menu sampler', () => {
  const pad = device('Logitech Gamepad F310 (STANDARD GAMEPAD Vendor: 046d Product: c21d)');
  pads = [pad];
  let pauses = 0;
  const input = new InputManager({onPauseToggle:()=>pauses++});
  pad.buttons[9].value = .5;
  input.suppressMenuButtons();
  hold(pad,9);
  input.getPilotInput(seat,true);
  assert.equal(pauses,0);
  hold(pad);
  input.getPilotInput(seat,true);
  hold(pad,9);
  input.getPilotInput(seat,true);
  assert.equal(pauses,1);
});

test('held Xbox fire stays safe through relaunch and spawn without losing throttle or yaw', () => {
  const pad=device();
  pads=[pad];
  const input=new InputManager();
  const poll=()=>input.getPilotInput(seat,true);
  const gun=()=>input.getGunnerInput(seat);
  hold(pad,2,5,7); // pilot X, gunner RB and RT
  poll();
  assert.ok(input.isPilotTriggerPressed() && gun().fire);
  input.resetControls(); // leave arena
  input.resetControls(); // next launch
  input.suppressMenuButtons();
  input.suppressMenuButtons(); // arena spawn
  for(let i=0;i<60;i++){
    const controls=poll();
    assert.equal(controls.throttleDelta,1);
    assert.ok(controls.yaw>0);
    assert.equal(input.isPilotTriggerPressed() || gun().fire,false);
  }
  hold(pad,5,7);
  poll();
  hold(pad,2,5,7);
  poll();
  assert.ok(input.isPilotTriggerPressed());
  assert.equal(gun().fire,false);
  hold(pad,2,5);
  poll();
  hold(pad,2,5,7);
  for(let i=0;i<120;i++){
    poll();
    assert.ok(input.isPilotTriggerPressed() && gun().fire);
  }
  hold(pad,6);
  input.suppressMenuButtons(); // resume
  assert.equal(poll().throttleDelta,-1);
  assert.equal(gun().altFire,false);
  hold(pad);
  gun();
  hold(pad,6);
  assert.ok(gun().altFire);
});

test('remapped triggers wait for release on a device with no menu bindings', () => {
  const pad=device('Generic Throttle Quadrant','');
  pads=[pad];
  const input=new InputManager();
  const bind=buttonIndex=>({deviceKey:deviceKeyForGamepad(pad),deviceName:pad.id,buttonIndex});
  input.setBindings({version:1,keys:{},axes:{},buttons:{fire:bind(8),altFire:bind(10)}});
  const gun=()=>input.getGunnerInput({control:'keyboard'});
  hold(pad,8,10);
  input.suppressMenuButtons();
  assert.equal(gun().fire || gun().altFire,false);
  hold(pad);
  gun();
  hold(pad,8,10);
  assert.ok(gun().fire && gun().altFire);
});

test('keyboard repeats and held mouse buttons cannot restart firing after launch or resume', () => {
  pads=[];
  const input=new InputManager();
  const gun=()=>input.getGunnerInput({control:'keyboard'});
  const key=(code,repeat=false)=>events.keydown({code,repeat});
  for(const code of ['Space','KeyJ']){
    input.setBindings({version:1,keys:{fire:code},axes:{},buttons:{}});
    key(code);
    key('Backslash');
    assert.ok(input.pilotFireKey() && gun().altFire);
    input.suppressMenuButtons();
    for(let i=0;i<10;i++){
      key(code,true);
      key('Backslash',true);
      assert.equal(input.pilotFireKey() || gun().fire || gun().altFire,false);
    }
    events.keyup({code});
    key(code);
    key(code,true);
    assert.ok(input.pilotFireKey() && gun().fire);
    input.resetControls();
    key(code,true);
    assert.equal(gun().fire,false);
  }
  events.mousedown({button:0});
  events.mousedown({button:2});
  assert.ok(gun().fire && gun().altFire);
  input.suppressMenuButtons();
  assert.equal(gun().fire || gun().altFire,false);
  events.mouseup({button:0});
  events.mousedown({button:0});
  assert.ok(gun().fire);
});
