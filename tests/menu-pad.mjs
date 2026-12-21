import test from 'node:test';
import assert from 'node:assert/strict';
import { MenuPad } from '../src/input/MenuPad.ts';

function device(index, id, axes, count, mapping = '') {
  const buttons = Array.from({length:count}, () => ({pressed:false, value:0}));
  return {index, id, connected:true, mapping, axes, buttons};
}

const xbox = (index = 0) => device(index,
  'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', [0,0,0,0], 17, 'standard');
const extreme = (index = 0) => device(index,
  'Logitech Extreme 3D Pro (Vendor: 046d Product: c215)', [0,0,0,0,0,0,1,0,0,3.2857], 12);
const alpha = (index = 0) => device(index,
  'Alpha Flight Controls (STANDARD GAMEPAD Vendor: 294b Product: 1900)', [0,0,3.2857], 35, 'standard');

function press(pad, button, pressed = true) {
  pad.buttons[button] = {pressed, value:Number(pressed)};
}

test('Xbox and DualSense accept, back and start are single presses, not repeating directions', () => {
  const dualSense = device(1,'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    [0,0,0,0], 18, 'standard');
  for (const pad of [xbox(),dualSense]) {
    const menu = new MenuPad();
    const pads = pad.index ? [null,pad] : [pad];
    assert.equal(menu.poll(pads,0), undefined);
    for (const [button, action] of [[0,'accept'],[1,'back'],[9,'start']]) {
      const now = (button+1)*2000;
      press(pad,button);
      assert.deepEqual(menu.poll(pads,now), {action, kind:'pad', index:pad.index});
      assert.equal(menu.poll(pads,now+1200), undefined);
      press(pad,button,false);
      assert.equal(menu.poll(pads,now+1300), undefined);
    }
  }
});

test('D-pad directions repeat after 400 ms and then every 120 ms without a catch-up burst', () => {
  for (const [button, action] of [[12,'up'],[13,'down'],[14,'left'],[15,'right']]) {
    const menu = new MenuPad(), pad = xbox();
    const expected = {action,kind:'pad',index:0};
    menu.poll([pad],0);
    press(pad,button);
    assert.deepEqual(menu.poll([pad],50), expected);
    assert.equal(menu.poll([pad],449), undefined);
    assert.deepEqual(menu.poll([pad],450), expected);
    assert.equal(menu.poll([pad],569), undefined);
    assert.deepEqual(menu.poll([pad],570), expected);
    assert.deepEqual(menu.poll([pad],2200), expected);
    assert.equal(menu.poll([pad],2201), undefined);
    press(pad,button,false);
    assert.equal(menu.poll([pad],2400), undefined);
  }
});

test('an already held trigger cannot activate a menu on connection, reset, reconnect or device swap', () => {
  const menu = new MenuPad();
  let pad = xbox();
  press(pad,0);
  assert.equal(menu.poll([pad],0), undefined);
  assert.equal(menu.poll([pad],600), undefined);
  press(pad,0,false);
  assert.equal(menu.poll([pad],620), undefined);
  press(pad,0);
  assert.equal(menu.poll([pad],640)?.action, 'accept');
  menu.reset();
  assert.equal(menu.poll([pad],660), undefined);
  press(pad,0,false);
  menu.poll([pad],680);
  pad.connected = false;
  press(pad,0);
  assert.equal(menu.poll([pad],700), undefined);
  pad.connected = true;
  assert.equal(menu.poll([pad],720), undefined);
  press(pad,0,false);
  menu.poll([pad],740);
  pad = extreme();
  press(pad,0);
  assert.equal(menu.poll([pad],760), undefined);
  press(pad,0,false);
  menu.poll([pad],780);
  press(pad,0);
  assert.deepEqual(menu.poll([pad],800), {action:'accept',kind:'stick',index:0});
});

test('an unplugged controller loses its queued direction repeat', () => {
  const menu = new MenuPad(), pad = xbox();
  menu.poll([pad],0);
  pad.axes[0] = 1;
  assert.equal(menu.poll([pad],20)?.action, 'right');
  assert.equal(menu.poll([null],420), undefined);
  assert.equal(menu.poll([],540), undefined);
  assert.equal(menu.poll([pad],660), undefined);
  pad.axes[0] = 0;
  menu.poll([pad],680);
  pad.axes[0] = -1;
  assert.equal(menu.poll([pad],700)?.action, 'left');
});

test('two simultaneous button presses generate one event and never replay the losing press', () => {
  const menu = new MenuPad(), pad = xbox(0), stick = extreme(1);
  const pads = [pad,stick];
  menu.poll(pads,0);
  press(pad,1);
  press(stick,0);
  assert.deepEqual(menu.poll(pads,20), {action:'back',kind:'pad',index:0});
  press(pad,1,false);
  assert.equal(menu.poll(pads,40), undefined);
  assert.equal(menu.poll([null,stick],1000), undefined);
  press(stick,0,false);
  menu.poll(pads,1020);
  press(stick,0);
  assert.deepEqual(menu.poll(pads,1040), {action:'accept',kind:'stick',index:1});
});

test('a mapping change in the same slot requires neutral before movement resumes', () => {
  const menu = new MenuPad(), pad = xbox();
  menu.poll([pad],0);
  pad.mapping = '';
  pad.axes[0] = .9;
  assert.equal(menu.poll([pad],20), undefined);
  assert.equal(menu.poll([pad],520), undefined);
  pad.axes[0] = .4;
  menu.poll([pad],540);
  pad.axes[0] = .9;
  assert.equal(menu.poll([pad],560), undefined);
  pad.axes[0] = .1;
  menu.poll([pad],580);
  pad.axes[0] = .9;
  assert.equal(menu.poll([pad],600)?.action, 'right');
});

test('jitter stays quiet, diagonal movement follows the stronger axis and ties prefer vertical', () => {
  for (const pad of [xbox(),extreme(),alpha()]) {
    const menu = new MenuPad();
    let now = 0;
    function move(x,y) {
      pad.axes[0] = x;
      pad.axes[1] = y;
      return menu.poll([pad],now+=20)?.action;
    }
    assert.equal(move(.08,-.12), undefined);
    assert.equal(move(-.59,.59), undefined);
    assert.equal(move(.6,.2), 'right');
    assert.equal(move(.47,.18), undefined);
    assert.equal(move(.65,.2), undefined);
    assert.equal(move(.1,.1), undefined);
    assert.equal(move(-.91,-.73), 'left');
    move(0,0);
    assert.equal(move(-.82,-.82), 'up');
    move(0,0);
    assert.equal(move(.7,.9), 'down');
  }
});

test('opposing D-pad directions do not choose a side or repeat', () => {
  for (const [a,b] of [[12,13],[14,15]]) {
    const menu = new MenuPad(), pad = xbox();
    menu.poll([pad],0);
    press(pad,a);
    press(pad,b);
    assert.equal(menu.poll([pad],20), undefined);
    assert.equal(menu.poll([pad],600), undefined);
  }
});

for (const [name,make,axis] of [['Logitech Extreme 3D Pro',extreme,9],['Honeycomb Alpha',alpha,2]]) {
  test(name + ' decodes Windows POV hats, trigger and thumb, ignoring latched switches', () => {
    const menu = new MenuPad(), pad = make(2);
    const pads = [null,null,pad];
    let time = 0;
    const read = () => menu.poll(pads,time+=20);
    assert.equal(read(), undefined);
    press(pad,9);
    pad.axes[axis] = 0;
    assert.equal(read(), undefined);
    for (const [raw,action] of [[-1,'up'],[-.43,'right'],[.14,'down'],[.71,'left']]) {
      pad.axes[axis] = raw;
      assert.deepEqual(read(), {action,kind:'stick',index:2});
      pad.axes[axis] = 3.2857;
      assert.equal(read(), undefined);
    }
    for (const [button,action] of [[0,'accept'],[1,'back']]) {
      press(pad,button);
      assert.deepEqual(read(), {action,kind:'stick',index:2});
      press(pad,button,false);
      assert.equal(read(), undefined);
    }
  });
}

test('throttles, twist, toe brakes and rudder pedals cannot navigate or steal the yoke', () => {
  const pads = [
    device(0,'Bravo Throttle Quadrant (Vendor: 294b Product: 1901)', [0,0,0,0,0,0], 48),
    alpha(1),
    device(2,'Charlie Rudder Pedal (Vendor: 294b Product: 1903)', [1,1,0], 0),
    device(3,'USB Throttle', [0,0], 2),
    device(4,'USB Rudder Pedals', [0,0], 1),
    extreme(5),
    device(6,'T.16000M (Vendor: 044f Product: b10a)', [0,0,0,1], 16),
  ];
  const menu = new MenuPad();
  assert.equal(menu.poll(pads,0), undefined);
  for (const index of [0,2,3,4]) {
    const pad = pads[index];
    pad.axes.fill(-1);
    if (pad.buttons.length) press(pad,0);
  }
  pads[5].axes[5] = 1;
  pads[5].axes[6] = -1;
  pads[6].axes[2] = -1;
  pads[6].axes[3] = -1;
  assert.equal(menu.poll(pads,20), undefined);
  assert.equal(menu.poll(pads,800), undefined);
  pads[1].axes[1] = -1;
  assert.deepEqual(menu.poll(pads,820), {action:'up',kind:'stick',index:1});
});

test('5-axis packed TCA Airbus POV hat at axis 4 navigates menus', () => {
  const tca = device(3, 'T.A320 Pilot (Vendor: 044f Product: 0405)', [0, 0, 1, 0, 3.2857], 17);
  const menu = new MenuPad();
  let time = 0;
  const read = () => menu.poll([tca], time += 20);
  assert.equal(read(), undefined);
  for (const [raw, action] of [[-1, 'up'], [-0.43, 'right'], [0.14, 'down'], [0.71, 'left']]) {
    tca.axes[4] = raw;
    assert.deepEqual(read(), { action, kind: 'stick', index: 3 });
    tca.axes[4] = 3.2857;
    assert.equal(read(), undefined);
  }
});
