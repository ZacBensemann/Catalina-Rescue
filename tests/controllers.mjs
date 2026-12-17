import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM/Navigator shim so InputManager & Viewport can run cleanly in Node 24
let mockPads = [];
const windowListeners = new Map();
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
globalThis.window = {
  innerWidth: 1280,
  innerHeight: 720,
  visualViewport: { width: 1280, height: 720, offsetLeft: 0, offsetTop: 0 },
  addEventListener(ev, fn) { windowListeners.set(ev, fn); },
  removeEventListener(ev) { windowListeners.delete(ev); },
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
} = await import('../src/input/ControllerDrivers.ts');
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
  const input = new InputManager({ onToggleCamera: () => { camToggles++; } });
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

  // Bravo gear lever transition pulses padGround once and releases next poll
  setBtn(bravo, 31, true);
  input.getPilotInput(seat, true);
  assert.equal(input.padGround, true);
  input.getPilotInput(seat, true);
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
  const input = new InputManager({ onToggleCamera: () => { camToggles++; } });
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

  const gunOut = input.getGunnerInput(gunnerSeat);
  assert.ok(gunOut.aimX > 0.2);
  assert.equal(gunOut.fire, true);

  const opsOut = input.getOpsInput(opsSeat);
  assert.equal(opsOut.interact, true);
});
