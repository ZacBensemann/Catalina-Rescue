import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM/Navigator/Storage shim so InputManager & ControlBindings run cleanly in Node 24
let mockPads = [];
const windowListeners = new Map();
const storageMap = new Map();
globalThis.localStorage = {
  getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
  setItem(k, v) { storageMap.set(k, String(v)); },
  removeItem(k) { storageMap.delete(k); },
};
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  visualViewport: { width: 1280, height: 720, offsetLeft: 0, offsetTop: 0 },
  addEventListener(ev, fn) {
    if (!windowListeners.has(ev)) windowListeners.set(ev, new Set());
    windowListeners.get(ev).add(fn);
  },
  removeEventListener(ev, fn) {
    windowListeners.get(ev)?.delete(fn);
  },
  dispatchEvent(ev) {
    for (const fn of windowListeners.get(ev.type) ?? []) fn(ev);
    return true;
  },
};
globalThis.matchMedia = () => ({ matches: false });
Object.defineProperty(globalThis, 'navigator', {
  value: { maxTouchPoints: 0, getGamepads: () => mockPads },
  configurable: true,
});
globalThis.HTMLInputElement = class {};
globalThis.HTMLSelectElement = class {};

const {
  identifyController,
  extractVidPid,
  summarizeFlightRig,
  sampleFlightStick,
  sampleRudderPedals,
  registerControllerDriver,
  unregisterControllerDriver,
  exportDriverSpecSnippet,
} = await import('../src/input/ControllerDrivers.ts');
const {
  deviceKeyForGamepad,
  buttonConflicts,
  CONTROL_BINDINGS_KEY,
  loadControlBindings,
  saveControlBindings,
  resetControlBindings,
  snapshotGamepadState,
  detectMovedAxis,
  detectNewButtonPress,
} = await import('../src/input/ControlBindings.ts');
const { isStandard } = await import('../src/input/Devices.ts');
const { InputManager } = await import('../src/input/InputManager.ts');

function makePad({
  index = 0,
  id,
  mapping = '',
  axes = [],
  buttonCount = 17,
} = {}) {
  const buttons = Array.from({ length: buttonCount }, () => ({ pressed: false, value: 0 }));
  return { index, id, mapping, connected: true, axes: [...axes], buttons };
}

function setBtn(pad, idx, pressed = true, value = pressed ? 1 : 0) {
  pad.buttons[idx] = { pressed, value };
}

test('Auto-detects Honeycomb Alpha/Bravo/Charlie, Xbox, PlayStation, Logitech, Thrustmaster, Saitek, and VKB', () => {
  const cases = [
    ['Alpha Flight Controls (STANDARD GAMEPAD Vendor: 294b Product: 1900)', 'standard', 'honeycomb_alpha', 'yoke', true],
    ['Bravo Throttle Quadrant (Vendor: 294b Product: 1901)', '', 'honeycomb_bravo', 'throttle', true],
    ['Charlie Rudder Pedal (Vendor: 294b Product: 1903)', '', 'honeycomb_charlie', 'pedals', true],
    ['Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', 'standard', 'xbox_standard', 'gamepad', false],
    ['DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'standard', 'playstation_standard', 'gamepad', false],
    ['Logitech Extreme 3D (Vendor: 046d Product: c215)', '', 'logitech_e3d', 'stick', true],
    ['T.16000M (Vendor: 044f Product: b10a)', '', 'thrustmaster_t16000m', 'stick', true],
    ['TWCS Throttle (Vendor: 044f Product: b687)', '', 'thrustmaster_twcs', 'throttle', true],
    ['T-Rudder (Vendor: 044f Product: b679)', '', 'thrustmaster_tfrp', 'pedals', true],
    ['T.Flight Hotas X (Vendor: 044f Product: b108)', '', 'thrustmaster_hotas', 'stick', true],
    ['Saitek Pro Flight Yoke (Vendor: 06a3 Product: 0bac)', '', 'saitek_yoke', 'yoke', true],
    ['Saitek Pro Flight Quadrant (Vendor: 06a3 Product: 0c2d)', '', 'saitek_quadrant', 'throttle', true],
    ['Saitek Pro Flight Rudder Pedals (Vendor: 06a3 Product: 0763)', '', 'saitek_pedals', 'pedals', true],
    ['231d-0200-VKBsim Gladiator NXT', '', 'vkb_gladiator', 'stick', true],
    ['VKB-Sim T-Rudder (Vendor: 231d Product: 011f)', '', 'vkb_rudder', 'pedals', true],
  ];

  for (const [id, mapping, expectedId, expectedRole, expectedFlight] of cases) {
    const pad = makePad({ id, mapping });
    const profile = identifyController(pad);
    assert.equal(profile.id, expectedId, id);
    assert.equal(profile.role, expectedRole, id);
    assert.equal(profile.isFlightHardware, expectedFlight, id);
    assert.equal(isStandard(pad), !expectedFlight, `isStandard(${id})`);
  }

  assert.deepEqual(extractVidPid('VID_294B&PID_1903'), { vid: '294b', pid: '1903' });
});

test('Honeycomb Alpha + Bravo + Charlie rig in Windows enumeration order [Bravo, Alpha, Charlie]', () => {
  let camToggles = 0;
  const lever = [];
  const input = new InputManager({ onToggleCamera: () => { camToggles++; }, onToggleGear: down => lever.push(down) });
  const seat = { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' };

  const bravo = makePad({
    index: 0,
    id: 'Bravo Throttle Quadrant (Vendor: 294b Product: 1901)',
    axes: [0, 0, 0, 0, 0, 0], // all axes at midpoint 0 (0.5 normalized)
    buttonCount: 48,
  });
  const alpha = makePad({
    index: 1,
    id: 'Alpha Flight Controls (STANDARD GAMEPAD Vendor: 294b Product: 1900)',
    mapping: 'standard',
    axes: [0, 0, 3.2857], // 3-axis layout with centered hat
    buttonCount: 35,
  });
  const charlie = makePad({
    index: 2,
    id: 'Charlie Rudder Pedal (Vendor: 294b Product: 1903)',
    axes: [1, 1, 0], // brakes resting at +1.0, rudder centered at 0
    buttonCount: 0,
  });

  mockPads = [bravo, alpha, charlie];

  // Primary selection must pick Alpha, never Bravo or Charlie
  assert.equal(input.findPrimaryFlightStick()?.index, 1);

  const infoList = input.getConnectedGamepads();
  assert.equal(infoList.length, 3);
  const rig = summarizeFlightRig(infoList);
  assert.equal(rig.label, 'HONEYCOMB RIG READY (ALPHA + BRAVO + CHARLIE)');
  assert.equal(rig.primary?.driverId, 'honeycomb_alpha');
  assert.equal(rig.throttle?.driverId, 'honeycomb_bravo');
  assert.equal(rig.pedals?.driverId, 'honeycomb_charlie');

  // Initial poll: Bravo levers unmoved -> does NOT override throttle; Charlie brakes at rest -> padGround false
  let out = input.getPilotInput(seat, true);
  assert.equal(out.useAbsoluteThrottle, false);
  assert.equal(input.padGround, false);
  assert.equal(input.getActiveStickLabel(), 'ALPHA + BRAVO + CHARLIE');

  // Alpha trim switches btn 4/5 adjust pitch trim and MUST NOT inject Xbox bumper yaw!
  setBtn(alpha, 5, true);
  out = input.getPilotInput(seat, true);
  assert.equal(out.yaw, 0);
  assert.ok(out.trimPitch > 0);
  setBtn(alpha, 5, false);

  // Alpha primary buttons: trigger fire, assist toggle, camera, winch, flaps, ignition start
  setBtn(alpha, 0, true);
  setBtn(alpha, 1, true);
  setBtn(alpha, 2, true);
  setBtn(alpha, 3, true);
  setBtn(alpha, 10, true);
  setBtn(alpha, 34, true);
  alpha.axes[0] = 0.6; // roll right
  alpha.axes[1] = 0.5; // pull back
  out = input.getPilotInput(seat, true);
  assert.ok(out.roll > 0.25);
  assert.ok(out.pitch > 0.2);
  assert.equal(input.isPilotTriggerPressed(), true);
  assert.equal(input.approachAssist, true);
  assert.equal(camToggles, 1);
  assert.equal(input.isPilotInteractPressed(), true);
  assert.equal(out.flaps, 0.5);
  assert.equal(input.padGround, true);
  setBtn(alpha, 0, false);
  setBtn(alpha, 1, false);
  setBtn(alpha, 2, false);
  setBtn(alpha, 3, false);
  setBtn(alpha, 10, false);
  setBtn(alpha, 34, false);

  // Alpha 3-axis POV hat right -> cockpit free-look
  alpha.axes[2] = -0.43;
  input.getPilotInput(seat, true);
  assert.ok(input.getFreeLook().x > 0);
  alpha.axes[2] = 3.2857;

  // Bravo twin levers (L2=axes[1] -> 100%, L3=axes[5] -> 60%) average 80% + differential yaw
  bravo.axes[1] = -1.0; // 1.0
  bravo.axes[5] = -0.2; // 0.6
  out = input.getPilotInput(seat, true);
  assert.equal(out.useAbsoluteThrottle, true);
  assert.ok(Math.abs(out.throttle - 0.8) < 1e-6);
  assert.ok(out.yaw > 0.05); // L2 > L3 -> positive differential yaw

  // Gear changes request the lever position once without applying brakes.
  setBtn(bravo, 31, true);
  input.getPilotInput(seat, true);
  assert.equal(input.padGround, false);
  input.getPilotInput(seat, true);
  setBtn(bravo, 31, false);
  input.getPilotInput(seat, true);
  assert.deepEqual(lever, [true, false]);
  assert.equal(input.padGround, false);

  // Charlie rudder (axes[2]) + toe brake (axes[0] depressed from +1 to -1)
  charlie.axes[2] = -0.8;
  charlie.axes[0] = -1.0; // full left toe brake
  out = input.getPilotInput(seat, true);
  assert.ok(out.yaw < -0.5);
  assert.equal(input.padGround, true);
});

test('Charlie toe brakes auto-calibrate across -1 and 0 resting polarities without false braking', () => {
  const input = new InputManager();
  const seat = { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' };

  // Polarity -1 resting
  const charlieNeg = makePad({
    index: 0,
    id: 'Charlie Rudder Pedal (Vendor: 294b Product: 1903)',
    axes: [-1, -1, 0],
    buttonCount: 0,
  });
  mockPads = [charlieNeg];
  input.getPilotInput(seat, true);
  assert.equal(input.padGround, false);

  charlieNeg.axes[1] = 0.5; // right brake depressed toward +1
  const outNeg = input.getPilotInput(seat, true);
  assert.equal(input.padGround, true);
  assert.ok(outNeg.yaw > 0.1);

  // Polarity 0 resting (WinMM centered default)
  input.resetControls(false);
  const charlieZero = makePad({
    index: 1,
    id: 'Charlie Rudder Pedal (Vendor: 294b Product: 1903)',
    axes: [0, 0, 0],
    buttonCount: 0,
  });
  mockPads = [charlieZero];
  input.getPilotInput(seat, true);
  assert.equal(input.padGround, false);

  charlieZero.axes[0] = 0.7;
  input.getPilotInput(seat, true);
  assert.equal(input.padGround, true);
});

test('Xbox controller pilot, gunner, and ops controls work seamlessly', () => {
  let camToggles = 0;
  let gearToggles = 0;
  const input = new InputManager({ onToggleCamera: () => { camToggles++; }, onToggleGear: () => gearToggles++ });
  const pilotSeat = { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' };
  const gunnerSeat = { role: 'gunner', control: 'gamepad', gamepadIndex: 0, label: 'XBOX' };
  const opsSeat = { role: 'ops', control: 'gamepad', gamepadIndex: 0, label: 'XBOX' };

  const xbox = makePad({
    index: 0,
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    mapping: 'standard',
    axes: [0.5, -0.5, 0.4, 0],
    buttonCount: 17,
  });
  setBtn(xbox, 0, true);  // A -> ground / interact
  setBtn(xbox, 1, true);  // B -> assist
  setBtn(xbox, 2, true);  // X -> fire
  setBtn(xbox, 3, true);  // Y -> camera
  setBtn(xbox, 7, true, 0.8); // RT -> throttle up
  setBtn(xbox, 6, true, 0.2); // LT -> throttle down
  setBtn(xbox, 15, true); // D-Pad Right -> flaps down

  setBtn(xbox, 11, true); // right stick press
  mockPads = [xbox];
  const pilotOut = input.getPilotInput(pilotSeat, true);
  assert.ok(pilotOut.roll > 0.2);
  assert.ok(pilotOut.pitch < -0.2);
  assert.ok(pilotOut.yaw > 0.1);
  assert.ok(Math.abs(pilotOut.throttleDelta - 0.6) < 1e-6);
  assert.equal(pilotOut.flaps, 0.5);
  assert.equal(input.padGround, true);
  assert.equal(input.approachAssist, true);
  assert.equal(input.isPilotTriggerPressed(), true);
  assert.equal(camToggles, 1);

  input.getPilotInput(pilotSeat, true);
  assert.equal(gearToggles, 1);
  const gunOut = input.getGunnerInput(gunnerSeat);
  assert.ok(gunOut.aimX > 0.2);
  assert.equal(gunOut.fire, true);

  const opsOut = input.getOpsInput(opsSeat);
  assert.equal(opsOut.interact, true);
});

test('Voice R3 distinguishes tap gear from hold talk and respects custom chords', async () => {
  const {voicePad,availableTalkButton}=await import('../src/input/VoicePad.ts');
  const {deviceKeyForGamepad}=await import('../src/input/ControlBindings.ts');
  const pad=makePad({index:0,id:'Xbox Wireless Controller',mapping:'standard',axes:[0,0,0,0],buttonCount:17});
  const deviceKey=deviceKeyForGamepad(pad);
  assert.ok(availableTalkButton(pad,{buttons:{}}));
  assert.ok(!availableTalkButton(pad,{buttons:{fire:{deviceKey,buttonIndex:11}}}));
  assert.ok(!availableTalkButton(pad,{buttons:{fire:{deviceKey,buttonIndex:2,modifier:11}}}));
  let gear=0;
  const input=new InputManager({onToggleGear:()=>gear++});
  const step=down=>{
    setBtn(pad,11,down);
    input.getPilotInput({role:'pilot', control:'keyboard', gamepadIndex:-1, label:'KB'},true);
  };
  mockPads=[pad];
  voicePad.index=0;
  try{
    step(true);
    assert.equal(gear,0);
    step(false);
    assert.equal(gear,1);
    step(true);
    voicePad.consumed=true;
    step(false);
    assert.equal(gear,1);
  }finally{
    voicePad.index=-1;
    voicePad.consumed=false;
  }
});

test('Bravo Throttle at index 0 NEVER drives Pitch or Roll even if assigned to Pilot seat', () => {
  const input = new InputManager();
  const bravoSeat = { role: 'pilot', control: 'gamepad', gamepadIndex: 0, label: 'BRAVO' };

  const bravo = makePad({
    index: 0,
    id: 'Bravo Throttle Quadrant (Vendor: 294b Product: 1901)',
    axes: [0.9, -0.95, 0, 0, 0, 0], // hard axis deflections on Bravo axes[0] & axes[1]
    buttonCount: 48,
  });
  mockPads = [bravo];

  // With only Bravo connected, Pitch & Roll MUST remain 0
  let out = input.getPilotInput(bravoSeat, true);
  assert.equal(out.pitch, 0);
  assert.equal(out.roll, 0);

  // With Alpha at index 1 and Bravo still at index 0 assigned to seat, Pitch & Roll come from Alpha
  const alpha = makePad({
    index: 1,
    id: 'Alpha Flight Controls (Vendor: 294b Product: 1900)',
    axes: [0.4, 0.5, 3.2857],
    buttonCount: 35,
  });
  mockPads = [bravo, alpha];
  out = input.getPilotInput(bravoSeat, true);
  assert.ok(out.roll > 0.1);
  assert.ok(out.pitch > 0.15);
});

test('ControlBindings persistence, axis capture, and switch-safe button capture', () => {
  resetControlBindings();
  const bravo = makePad({
    index: 0,
    id: 'Bravo Throttle Quadrant (Vendor: 294b Product: 1901)',
    axes: [0.0, 0.0, 0.0, 0.0, 0.0, 0.0],
    buttonCount: 48,
  });
  const alpha = makePad({
    index: 1,
    id: 'Alpha Flight Controls (Vendor: 294b Product: 1900)',
    axes: [0.0, 0.0, 3.2857],
    buttonCount: 35,
  });
  // Simulate latching toggle switches already held ON before capture starts
  setBtn(alpha, 20, true);
  setBtn(bravo, 32, true);
  mockPads = [bravo, alpha];

  assert.equal(deviceKeyForGamepad(alpha), 'vid:294b:1900');

  const snap = snapshotGamepadState(mockPads);
  // Held toggle switches must NOT trigger button capture
  assert.equal(detectNewButtonPress(mockPads, snap), null);
  assert.equal(detectMovedAxis(mockPads, snap), null);

  // Moving Bravo axis 0 past threshold captures Bravo Axis 0
  bravo.axes[0] = -0.75;
  const axCap = detectMovedAxis(mockPads, snap);
  assert.equal(axCap?.deviceKey, 'vid:294b:1901');
  assert.equal(axCap?.axisIndex, 0);

  // Pressing a new button (Alpha btn 15) captures Alpha Btn 15
  setBtn(alpha, 15, true);
  const btnCap = detectNewButtonPress(mockPads, snap);
  assert.equal(btnCap?.deviceKey, 'vid:294b:1900');
  assert.equal(btnCap?.buttonIndex, 15);

  // Persistence round-trip
  const state = loadControlBindings();
  state.keys.camera = 'KeyC';
  state.axes.pitch = {
    deviceKey: 'vid:294b:1900',
    deviceName: 'Honeycomb Alpha Yoke',
    axisIndex: 1,
    inverted: true,
    deadzone: 0.05,
    expo: 0.55,
  };
  saveControlBindings(state);
  const reloaded = loadControlBindings();
  assert.equal(reloaded.keys.camera, 'KeyC');
  assert.equal(reloaded.axes.pitch?.inverted, true);

  resetControlBindings();
});

test('Custom axis, keyboard key, and controller button remaps override defaults in InputManager', () => {
  resetControlBindings();
  let camCount = 0;
  const input = new InputManager({ onToggleCamera: () => { camCount++; } });
  const seat = { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' };

  const bravo = makePad({
    index: 0,
    id: 'Bravo Throttle Quadrant (Vendor: 294b Product: 1901)',
    axes: [-0.8, 0.0, 0.0, 0.0, 0.0, 0.0], // Axis 0 pushed forward (90%)
    buttonCount: 48,
  });
  const alpha = makePad({
    index: 1,
    id: 'Alpha Flight Controls (Vendor: 294b Product: 1900)',
    axes: [0.0, 0.8, 3.2857],
    buttonCount: 35,
  });
  mockPads = [bravo, alpha];

  // Bind inverted pitch -> Alpha axis 1, throttle -> Bravo axis 0, fire -> Bravo btn 12, camera -> Alpha btn 15,
  // plus custom keys: camera -> KeyC, fire -> KeyZ, pitchUp -> KeyK
  saveControlBindings({
    version: 1,
    axes: {
      pitch: {
        deviceKey: 'vid:294b:1900',
        deviceName: 'Honeycomb Alpha Yoke',
        axisIndex: 1,
        inverted: true,
        deadzone: 0.05,
        expo: 0.55,
      },
      throttle: {
        deviceKey: 'vid:294b:1901',
        deviceName: 'Honeycomb Bravo Throttle',
        axisIndex: 0,
        inverted: false,
        deadzone: 0.02,
        expo: 0,
      },
    },
    buttons: {
      fire: { deviceKey: 'vid:294b:1901', deviceName: 'Honeycomb Bravo Throttle', buttonIndex: 12 },
      camera: { deviceKey: 'vid:294b:1900', deviceName: 'Honeycomb Alpha Yoke', buttonIndex: 15 },
    },
    keys: {
      camera: 'KeyC',
      fire: 'KeyZ',
      pitchUp: 'KeyK',
    },
  });

  // Verify live reload via window event: inverted pitch is negative for +0.8, throttle is 0.90 from Bravo Axis 0
  setBtn(bravo, 12, true);
  setBtn(alpha, 15, true);
  let out = input.getPilotInput(seat, true);
  assert.ok(out.pitch < -0.4);
  assert.equal(out.useAbsoluteThrottle, true);
  assert.ok(Math.abs(out.throttle - 0.9) < 1e-6);
  assert.equal(input.isPilotTriggerPressed(), true);
  assert.equal(camCount, 1);

  // Release controller buttons and test remapped keyboard keys (KeyC -> camera, KeyZ -> fire, KeyK -> pitchUp)
  setBtn(bravo, 12, false);
  setBtn(alpha, 15, false);
  const keydown = [...windowListeners.get('keydown')].at(-1);
  const keyup = [...windowListeners.get('keyup')].at(-1);

  keydown({ code: 'KeyC', target: null, preventDefault() {} });
  assert.equal(camCount, 2);
  keyup({ code: 'KeyC' });

  keydown({ code: 'KeyZ', target: null, preventDefault() {} });
  const gun = input.getGunnerInput({ role: 'gunner', control: 'keyboard', gamepadIndex: -1, label: 'MOUSE' });
  assert.equal(gun.fire, true);
  keyup({ code: 'KeyZ' });

  keydown({ code: 'KeyK', target: null, preventDefault() {} });
  alpha.axes[1] = 0; // neutral yoke while testing KeyK override
  out = input.getPilotInput(seat, true);
  assert.ok(out.pitch > 0);
  keyup({ code: 'KeyK' });

  resetControlBindings();
});

test('Bailout tracks keyboard holds, conflicts, focus loss and both buttons of an Xbox chord',()=>{
  resetControlBindings();
  const input=new InputManager({});
  const xbox=makePad({id:'Xbox Wireless Controller',mapping:'standard',axes:[0,0,0,0]});
  mockPads=[xbox];
  const down=code=>[...windowListeners.get('keydown')].at(-1)({code,target:null,preventDefault(){}});
  const up=code=>[...windowListeners.get('keyup')].at(-1)({code});
  assert.equal(input.bailKeyLabel(),'C');
  down('KeyC');
  assert.equal(input.bailHeld(),true);
  [...windowListeners.get('blur')].at(-1)();
  assert.equal(input.bailHeld(),false);
  input.setBindings({version:1,keys:{camera:'KeyC'},axes:{},buttons:{}});
  assert.equal(input.bailKeyLabel(),'Unbound');
  down('KeyC');
  assert.equal(input.bailHeld(),false);
  up('KeyC');
  input.setBindings({version:1,keys:{bail:'Digit6'},axes:{},buttons:{
    bail:{deviceKey:deviceKeyForGamepad(xbox),deviceName:'Xbox',buttonIndex:3,modifier:4}
  }});
  assert.equal(input.bailKeyLabel(),'LB + Y');
  assert.equal(input.keyboardLabel('bail'),'6');
  down('Digit6');
  assert.equal(input.bailHeld(),true);
  up('Digit6');
  setBtn(xbox,3,true);
  assert.equal(input.bailHeld(),false);
  setBtn(xbox,4,true);
  assert.equal(input.bailHeld(),true);
  setBtn(xbox,3,false);
  assert.equal(input.bailHeld(),false);
  input.dispose();
  resetControlBindings();
});

test('Xbox throttle and combo bindings suppress conflicting defaults and work after release', () => {
  let cameras=0;
  const input=new InputManager({onToggleCamera:()=>cameras++});
  const seat={role:'pilot',control:'keyboard',gamepadIndex:-1,label:'KB'};
  const xbox=makePad({id:'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',mapping:'standard',axes:[0,0,0,0]});
  mockPads=[xbox];
  const button=(buttonIndex,modifier)=>({deviceKey:deviceKeyForGamepad(xbox),deviceName:'Xbox',buttonIndex,modifier});
  input.setBindings({version:1,keys:{},axes:{},buttons:{
    throttleUp:button(0),throttleDown:button(2),flapsDown:button(12,3),rollLeft:button(4),dropBomb:button(7),
  }});
  const poll=()=>input.getPilotInput(seat,true);
  setBtn(xbox,0,true);
  assert.equal(poll().throttleDelta,1);
  assert.equal(input.padGround,false);
  setBtn(xbox,0,false);
  setBtn(xbox,2,true);
  assert.equal(poll().throttleDelta,-1);
  assert.equal(input.isPilotTriggerPressed(),false);
  setBtn(xbox,2,false);
  setBtn(xbox,3,true);
  const before=poll();
  assert.equal(cameras,0);
  setBtn(xbox,12,true);
  const down=poll();
  assert.ok(down.flaps>before.flaps);
  assert.equal(poll().flaps,down.flaps);
  setBtn(xbox,3,false);
  assert.equal(poll().trimPitch,before.trimPitch);
  setBtn(xbox,12,false);
  poll();
  setBtn(xbox,12,true);
  assert.ok(poll().trimPitch>before.trimPitch);
  setBtn(xbox,4,true);
  setBtn(xbox,7,true);
  const bank=poll();
  assert.equal(bank.roll,-1);
  assert.equal(bank.yaw,0);
  assert.equal(bank.throttleDelta,0);
  assert.equal(input.dropBombPressed(),true);
  input.dispose();
  resetControlBindings();
});

test('Live remap consumes held inputs until release and preserves engine bindings on resume', t=>{
  resetControlBindings();
  const actions=[];
  const input=new InputManager({onLandAction:action=>actions.push(action)});
  const pad=makePad({id:'Xbox Wireless Controller',mapping:'standard',axes:[0,.9,0,0]});
  mockPads=[pad];
  globalThis.document={querySelector:selector=>selector==='#control-remapper[open]'};
  t.after(()=>{input.dispose();delete globalThis.document;mockPads=[];resetControlBindings();});
  const seat={role:'pilot',control:'keyboard',gamepadIndex:-1,label:'KB'};
  const poll=()=>input.getPilotInput(seat,true);
  const down=(code,repeat=false)=>[...windowListeners.get('keydown')].at(-1)({code,repeat});
  const up=code=>[...windowListeners.get('keyup')].at(-1)({code});
  const device={deviceName:pad.id,deviceKey:deviceKeyForGamepad(pad)};
  down('Space');
  setBtn(pad,3,true);
  saveControlBindings({version:1,keys:{engine:'KeyN'},
    axes:{pitch:{...device,axisIndex:1,inverted:false,deadzone:.06,expo:0}},
    buttons:{engine:{...device,buttonIndex:3}}});
  delete globalThis.document;
  assert.equal(input.pilotFireKey(),false);
  input.suppressMenuButtons();
  assert.equal(input.keyLabel('engine'),'Y');
  assert.equal(input.keyboardLabel('engine'),'N');
  down('KeyN',true);
  down('KeyK');
  up('KeyK');
  assert.equal(poll().pitch,0);
  assert.deepEqual(actions,[]);
  setBtn(pad,3,false);
  pad.axes[1]=0;
  poll();
  setBtn(pad,3,true);
  pad.axes[1]=.9;
  assert.ok(poll().pitch>.7);
  poll();
  up('KeyN');
  down('KeyN');
  down('KeyN',true);
  up('KeyN');
  assert.deepEqual(actions,['engine','engine']);
});

test('Chord conflicts preserve ordinary use of the second button and isolate each controller',t=>{
  const state=resetControlBindings();
  t.after(()=>resetControlBindings());
  const button=(buttonIndex,modifier,deviceKey='id:stick')=>({deviceKey,deviceName:'Stick',buttonIndex,modifier});
  state.buttons={fire:button(2),camera:button(1),mute:button(1,undefined,'id:pad')};
  assert.deepEqual(buttonConflicts(state,'gear',button(2,1)),['camera']);
  delete state.buttons.camera;
  state.buttons.gear=button(2,1);
  assert.deepEqual(buttonConflicts(state,'rearPeek',button(1,2)),['fire','gear']);
  assert.deepEqual(buttonConflicts(state,'targetLock',button(3,1)),[]);
  assert.deepEqual(buttonConflicts(state,'targetLock',button(2,1)),['gear']);
  assert.deepEqual(buttonConflicts(state,'camera',button(1)),['gear']);
  assert.deepEqual(buttonConflicts(state,'gear',button(2,1)),[]);
  assert.equal(saveControlBindings(state),true);
  assert.equal(loadControlBindings().buttons.gear.modifier,1);
});

test('Malformed stored chords, axes and keys cannot disable unrelated bindings',t=>{
  resetControlBindings();
  t.after(()=>resetControlBindings());
  const device={deviceName:'Stick',deviceKey:'id:stick'};
  localStorage.setItem(CONTROL_BINDINGS_KEY,JSON.stringify({
    version:1,
    keys:{pitchUp:9,gear:'KeyJ',fire:'<button>',unexpected:'KeyB'},
    buttons:{camera:{...device,buttonIndex:9,modifier:9},pause:{...device,buttonIndex:-1},
      bail:{...device,buttonIndex:2,modifier:'0'},gear:{...device,buttonIndex:3,modifier:0}},
    axes:{throttle:{...device,axisIndex:2,deadzone:1,inverted:true,expo:0}}
  }));
  assert.deepEqual(loadControlBindings(),{version:1,keys:{gear:'KeyJ',fire:'<button>'},axes:{},
    buttons:{gear:{...device,buttonIndex:3,modifier:0}}});
});

test('Storage failure keeps isolated live bindings and allows reset to the default engine key',t=>{
  resetControlBindings();
  const storage=globalThis.localStorage;
  const input=new InputManager();
  t.after(()=>{input.dispose();globalThis.localStorage=storage;resetControlBindings();});
  const state=loadControlBindings();
  globalThis.localStorage={...storage,setItem(){throw Error('quota');},removeItem(){throw Error('blocked');}};
  state.keys.engine='KeyN';
  assert.equal(saveControlBindings(state),false);
  state.keys.engine='KeyX';
  assert.equal(input.keyLabel('engine'),'N');
  assert.equal(loadControlBindings().keys.engine,'KeyN');
  resetControlBindings();
  assert.equal(input.keyLabel('engine'),'K');
});

test('Thrustmaster TCA Sidestick Airbus (044f:0405) supports RawInput, packed 5-axis HID, and 17-button bindings', (t) => {
  resetControlBindings();
  let gearToggles = 0;
  const input = new InputManager({ onToggleGear: () => { gearToggles++; } });
  t.after(() => { input.dispose(); resetControlBindings(); });
  const seat = { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' };

  // 10-axis Chromium RawInput layout
  const tcaRaw = makePad({
    index: 0,
    id: 'T.A320 Pilot (Vendor: 044f Product: 0405)',
    mapping: '',
    axes: [0.5, -0.4, 0, 0, 0, 0.35, -0.6, 0, 0, 3.2857],
    buttonCount: 17,
  });
  const profile = identifyController(tcaRaw);
  assert.equal(profile.id, 'thrustmaster_tca_airbus');
  assert.equal(profile.role, 'stick');
  assert.equal(profile.isFlightHardware, true);
  assert.equal(isStandard(tcaRaw), false);

  mockPads = [tcaRaw];
  setBtn(tcaRaw, 12, true); // dropBomb
  setBtn(tcaRaw, 13, true); // gear
  setBtn(tcaRaw, 14, true); // groundBrake
  setBtn(tcaRaw, 15, true); // bail
  let out = input.getPilotInput(seat, true);
  assert.ok(out.roll > 0.2);
  assert.ok(out.pitch < -0.15);
  assert.ok(out.yaw > 0.1);
  assert.equal(out.useAbsoluteThrottle, true);
  assert.ok(Math.abs(out.throttle - 0.8) < 1e-6);
  assert.equal(input.dropBombPressed(), true);
  assert.equal(gearToggles, 1);
  assert.equal(input.padGround, true);
  assert.equal(input.bailHeld(), true);

  // Gear is edge-triggered while reverse detent (btn 16) also brakes
  setBtn(tcaRaw, 14, false);
  setBtn(tcaRaw, 16, true);
  input.getPilotInput(seat, true);
  assert.equal(gearToggles, 1);
  assert.equal(input.padGround, true);

  // 5-axis packed HID layout: [X=0, Y=1, Slider=2, Rz=3, Hat=4]
  const tcaPacked = makePad({
    index: 1,
    id: 'T.A320 Pilot (Vendor: 044f Product: 0405)',
    mapping: '',
    axes: [0.3, 0.2, -0.8, -0.5, -0.43], // throttle 90%, rudder -0.5, hat right
    buttonCount: 17,
  });
  const packed = sampleFlightStick(tcaPacked, profile);
  assert.ok(Math.abs(packed.throttle - 0.9) < 1e-6);
  assert.equal(packed.yaw, -0.5);
  assert.equal(packed.hatX, 1);
});

test('Auto-detects sister TCA, Turtle Beach, WinWing, and Virpil flight controllers', () => {
  const cases = [
    ['TCA Q-Eng 1&2 (Vendor: 044f Product: 0407)', '', 'thrustmaster_tca_quadrant', 'throttle'],
    ['TCA Yoke Boeing (Vendor: 044f Product: 0409)', '', 'thrustmaster_tca_boeing_yoke', 'yoke'],
    ['TCA Quadrant Boeing (Vendor: 044f Product: 040a)', '', 'thrustmaster_tca_boeing_quadrant', 'throttle'],
    ['VelocityOne Flight (Vendor: 10f5 Product: 7005)', '', 'turtlebeach_velocityone_yoke', 'yoke'],
    ['VelocityOne Flightstick (Vendor: 10f5 Product: 7009)', '', 'turtlebeach_velocityone_stick', 'stick'],
    ['WinWing Orion Throttle (Vendor: 4098 Product: be62)', '', 'winwing_throttle', 'throttle'],
    ['WinWing Ursa Minor (Vendor: 4098 Product: bc27)', '', 'winwing_stick', 'stick'],
    ['VPC ACE Rudder Pedals (Vendor: 3344 Product: 01f8)', '', 'virpil_pedals', 'pedals'],
    ['VPC MongoosT-50CM3 Throttle (Vendor: 3344 Product: 0194)', '', 'virpil_throttle', 'throttle'],
    ['VPC Constellation Alpha (Vendor: 3344 Product: 40cc)', '', 'virpil_stick', 'stick'],
  ];

  for (const [id, mapping, expectedId, expectedRole] of cases) {
    const pad = makePad({ id, mapping });
    const profile = identifyController(pad);
    assert.equal(profile.id, expectedId, id);
    assert.equal(profile.role, expectedRole, id);
    assert.equal(profile.isFlightHardware, true, id);
  }
});

test('Dual-stick active switching promotes whichever stick the pilot moves', (t) => {
  resetControlBindings();
  const input = new InputManager();
  t.after(() => { input.dispose(); resetControlBindings(); });

  const logi = makePad({
    index: 0,
    id: 'Logitech Extreme 3D (Vendor: 046d Product: c215)',
    axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3.2857],
    buttonCount: 12,
  });
  const tca = makePad({
    index: 1,
    id: 'T.A320 Pilot (Vendor: 044f Product: 0405)',
    axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3.2857],
    buttonCount: 17,
  });

  mockPads = [logi, tca];
  // At rest, picks first named stick (index 0)
  assert.equal(input.findPrimaryFlightStick()?.index, 0);

  // Moving TCA promotes it immediately and keeps it sticky when returned to center
  tca.axes[0] = 0.65;
  assert.equal(input.findPrimaryFlightStick()?.index, 1);
  tca.axes[0] = 0;
  assert.equal(input.findPrimaryFlightStick()?.index, 1);
});

test('Unlisted non-standard USB joystick auto-classifies as flight stick and supports custom registration', (t) => {
  resetControlBindings();
  const input = new InputManager();
  t.after(() => {
    unregisterControllerDriver('custom_1234_5678');
    input.dispose();
    resetControlBindings();
  });

  const unknownStick = makePad({
    index: 0,
    id: 'SkyHawk Mark II (Vendor: 1234 Product: 5678)',
    mapping: '',
    axes: [0.5, -0.2, 0.4, -0.6],
    buttonCount: 12,
  });
  mockPads = [unknownStick];

  // Auto-fallback recognizes unknown non-standard device as a flight stick (not generic_gamepad)
  const fallback = identifyController(unknownStick);
  assert.equal(fallback.id, 'generic_stick');
  assert.equal(fallback.role, 'stick');
  assert.equal(fallback.isFlightHardware, true);
  assert.equal(fallback.shortName, 'SkyHawk Mark II');
  assert.equal(isStandard(unknownStick), false);

  const seat = { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' };
  const out = input.getPilotInput(seat, true);
  assert.ok(out.roll > 0.2);
  assert.ok(Math.abs(out.throttle - 0.8) < 1e-6);

  // Export snippet & register custom driver profile
  const snippet = exportDriverSpecSnippet(unknownStick);
  assert.equal(snippet.id, 'custom_1234_5678');
  assert.equal(snippet.role, 'stick');
  assert.deepEqual(snippet.vidPids, ['1234:5678']);

  registerControllerDriver({ ...snippet, shortName: 'SkyHawk MkII Pro' });
  const custom = identifyController(unknownStick);
  assert.equal(custom.id, 'custom_1234_5678');
  assert.equal(custom.shortName, 'SkyHawk MkII Pro');

  unregisterControllerDriver('custom_1234_5678');
  assert.equal(identifyController(unknownStick).id, 'generic_stick');
});

test('Rudder bug fixes: TCA 4-axis packed4, 5-axis hat stability, 6-axis stick & pedal Rz', () => {
  // Bug 1a: TCA Airbus 4-axis WGI/DirectInput [X, Y, Rz, Slider] must NOT route resting Slider (+1) to rudder
  const tca4 = makePad({
    id: 'T.A320 Pilot (Vendor: 044f Product: 0405)',
    axes: [0, 0, 0, 1],
    buttonCount: 17,
  });
  const s4 = sampleFlightStick(tca4);
  assert.equal(s4.yaw, 0);
  assert.equal(s4.throttle, 0);
  tca4.axes[2] = -0.45;
  tca4.axes[3] = -1;
  const s4Moved = sampleFlightStick(tca4);
  assert.equal(s4Moved.yaw, -0.45);
  assert.equal(s4Moved.throttle, 1);

  // Bug 1b: Generic 5-axis stick must NOT swap yaw and throttle when POV hat is pressed
  const generic5 = makePad({
    id: 'SkyHawk 5Axis (Vendor: 1234 Product: 5679)',
    axes: [0, 0, 0.12, -0.8, 3.2857],
    buttonCount: 12,
  });
  const neutral5 = sampleFlightStick(generic5);
  assert.equal(neutral5.yaw, 0.12);
  assert.ok(Math.abs(neutral5.throttle - 0.9) < 1e-6);
  generic5.axes[4] = -1.0; // hat Up
  const pressed5 = sampleFlightStick(generic5);
  assert.equal(pressed5.yaw, 0.12);
  assert.ok(Math.abs(pressed5.throttle - 0.9) < 1e-6);
  assert.equal(pressed5.hatY, 1);

  // Bug 1c: 6-axis RawInput stick reads Rz (axes[5]) when Z (axes[2]) is idle
  const generic6 = makePad({
    id: 'SkyHawk 6Axis (Vendor: 1234 Product: 5680)',
    axes: [0, 0, 0, -0.4, 0, 0.65],
    buttonCount: 12,
  });
  const s6 = sampleFlightStick(generic6);
  assert.equal(s6.yaw, 0.65);
  assert.ok(Math.abs(s6.throttle - 0.7) < 1e-6);

  // Bug 2: 6-axis RawInput rudder pedals (Saitek/TFRP) read Rz (axes[5]) when Z (axes[2]) is zero-filled
  const pedals6 = makePad({
    id: 'Saitek Pro Flight Rudder Pedals (Vendor: 06a3 Product: 0763)',
    axes: [0, 0, 0, 0, 0, 0.7],
    buttonCount: 0,
  });
  const p6 = sampleRudderPedals(pedals6, identifyController(pedals6));
  assert.equal(p6.rudder, 0.7);
});

test('Hybrid kbYaw clears when stick takes over, and explicit keyboard mode isolates hardware', (t) => {
  resetControlBindings();
  const input = new InputManager();
  t.after(() => { input.dispose(); resetControlBindings(); });
  const seat = { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' };

  const stick = makePad({
    index: 0,
    id: 'T.A320 Pilot (Vendor: 044f Product: 0405)',
    axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3.2857],
    buttonCount: 17,
  });
  const pedals = makePad({
    index: 1,
    id: 'Charlie Rudder Pedal (Vendor: 294b Product: 1903)',
    axes: [1, 1, 0.8],
    buttonCount: 0,
  });
  const bravo = makePad({
    index: 2,
    id: 'Bravo Throttle Quadrant (Vendor: 294b Product: 1901)',
    axes: [0, 0, 0, 0, 0, 0],
    buttonCount: 48,
  });
  mockPads = [stick, pedals, bravo];
  const keydown = [...windowListeners.get('keydown')].at(-1);
  const keyup = [...windowListeners.get('keyup')].at(-1);

  // Bug 3: ramp kbYaw with KeyQ, release back to stick, then press KeyW -> stale kbYaw must be 0
  mockPads = [stick];
  keydown({ code: 'KeyQ', target: null, preventDefault() {} });
  for (let i = 0; i < 5; i++) input.getPilotInput(seat, true);
  keyup({ code: 'KeyQ' });
  // Poll once with stick active (no keyboard flight key held)
  const stickOut = input.getPilotInput(seat, true);
  assert.equal(stickOut.yaw, 0);
  // Press KeyW only -> yaw must remain 0 (no stale kbYaw leak)
  keydown({ code: 'KeyW', target: null, preventDefault() {} });
  const pitchOnly = input.getPilotInput(seat, true);
  assert.equal(pitchOnly.yaw, 0);
  keyup({ code: 'KeyW' });

  // Bug 4: explicit keyboard mode ignores pedals, Bravo levers, and custom controller buttons
  mockPads = [stick, pedals, bravo];
  saveControlBindings({
    version: 1,
    axes: {},
    buttons: { groundBrake: { deviceKey: deviceKeyForGamepad(bravo), deviceName: 'Bravo', buttonIndex: 12 } },
    keys: {},
  });
  setBtn(bravo, 12, true);
  input.mode = 'keyboard';
  input.getPilotInput(seat, true); // baseline Bravo
  bravo.axes[1] = -0.9; // move throttle lever
  const kbOut = input.getPilotInput(seat, true);
  assert.equal(kbOut.yaw, 0);
  assert.equal(kbOut.useAbsoluteThrottle, false);
  assert.equal(input.padGround, false);
  input.mode = 'auto';
  setBtn(bravo, 12, false);
});

test('Pedal wake-up recalibrates from initial [0,0] report and deadbands symmetric brake yaw', (t) => {
  resetControlBindings();
  const input = new InputManager();
  t.after(() => { input.dispose(); resetControlBindings(); });
  const seat = { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' };

  const charlie = makePad({
    index: 0,
    id: 'Charlie Rudder Pedal (Vendor: 294b Product: 1903)',
    axes: [0, 0, 0], // uninitialized Chromium wake-up frame
    buttonCount: 0,
  });
  mockPads = [charlie];
  input.getPilotInput(seat, true);
  assert.equal(input.padGround, false);

  // Real HID resting polarity arrives: [+1, +1, 0]
  charlie.axes[0] = 1.0;
  charlie.axes[1] = 1.0;
  let out = input.getPilotInput(seat, true);
  assert.equal(input.padGround, false);
  assert.equal(out.yaw, 0);

  // Symmetric toe braking with slight 4% sensor asymmetry -> brakes ON, NO spurious diffBrakeYaw
  charlie.axes[0] = 0.0;   // 0.50 depressed
  charlie.axes[1] = 0.08;  // 0.46 depressed (diff = 0.04 <= 0.06)
  out = input.getPilotInput(seat, true);
  assert.equal(input.padGround, true);
  assert.equal(out.yaw, 0);

  // Deliberate asymmetric right brake -> positive yaw
  charlie.axes[0] = 0.9;   // 0.05 depressed
  charlie.axes[1] = -0.5;  // 0.75 depressed
  out = input.getPilotInput(seat, true);
  assert.ok(out.yaw > 0.15);
});
