import {
  CONTROL_BINDINGS_EVENT, formatKeyCode, getEffectiveKey, loadControlBindings, type KeyAction,
} from '../input/ControlBindings.ts';
import {actionLabel} from '../input/ActionLabels.ts';
import {pads,type PilotMode} from '../input/Devices.ts';

// InputManager also accepts these keys unless another action claims them.
const alternatives: Partial<Record<KeyAction, string[]>> = {
  pitchDown: ['ArrowUp'], pitchUp: ['ArrowDown'],
  rollLeft: ['ArrowLeft'], rollRight: ['ArrowRight'],
  throttleUp: ['Equal', 'ShiftRight'], throttleDown: ['Minus', 'ControlRight'],
};

// The lobby polls the controller inventory even when no pad is attached.
let hints = '';
if (typeof window !== 'undefined') {
  window.addEventListener(CONTROL_BINDINGS_EVENT, () => { hints = ''; });
}

export function briefingKeys(bindings=loadControlBindings()) {
  const claimed = new Set(Object.values(bindings.keys));
  return function key(action: KeyAction) {
    const code = getEffectiveKey(bindings, action) ||
      alternatives[action]?.find(candidate => !claimed.has(candidate));
    let label = typeof code === 'string' ? formatKeyCode(code) : 'Unbound';
    // Only the default throttle bindings allow either side interchangeably.
    if (!bindings.keys[action]) {
      if (action === 'throttleUp' && code === 'ShiftLeft' && !claimed.has('ShiftRight')) label = 'Shift';
      if (action === 'throttleDown' && code === 'ControlLeft' && !claimed.has('ControlRight')) label = 'Ctrl';
    }
    return label;
  };
}

/** Take one consistent snapshot for a complete set of pilot instructions.
 * A seat selection only overrides the automatic device in Auto mode. */
export function flightKeys(mode:PilotMode='auto',seat?:number,inverted=false,devices:readonly (Gamepad|null)[]=pads()){
  const bindings=loadControlBindings();
  const keyboard=briefingKeys(bindings);
  const primary=mode==='auto' && seat!==undefined?devices[seat]??undefined:undefined;
  if(mode==='keyboard' || mode==='touch' || !devices.some(p=>p?.connected))return keyboard;
  return (action:KeyAction)=>{
    const label=actionLabel(action,bindings,mode,devices,primary,inverted);
    return label==='Unbound'?keyboard(action):label;
  };
}

export function directions(first:string,second:string){
  if(first===second)return first;
  if(first.slice(0,-1)===second.slice(0,-1) && / [←→↑↓]$/.test(first) && / [←→↑↓]$/.test(second))
    return first+second.slice(-1);
  return first+' / '+second;
}

export function controllerHints(key:ReturnType<typeof flightKeys>){
  return [
    directions(key('pitchDown'),key('pitchUp'))+' pitch',
    directions(key('rollLeft'),key('rollRight'))+' roll',
    directions(key('yawLeft'),key('yawRight'))+' rudder',
    directions(key('throttleUp'),key('throttleDown'))+' power',
    key('fire')+' fire',key('camera')+' camera',key('groundBrake')+' brake',key('assist')+' assist',
    directions(key('flapsUp'),key('flapsDown'))+' flaps',directions(key('trimUp'),key('trimDown'))+' trim'
  ].join(' · ');
}

export function keyboardHints(): string {
  if (hints) return hints;
  const labelFor = briefingKeys();
  function key(action: KeyAction) {
    const label = labelFor(action);
    const safe = label
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return `<kbd>${safe}</kbd>`;
  }
  function hint(name: string, ...keys: KeyAction[]) {
    return `<span class="key-hint">${keys.map(key).join(' ')} ${name}</span>`;
  }
  hints = [
    [hint('Pitch', 'pitchDown', 'pitchUp'), hint('Bank', 'rollLeft', 'rollRight'), hint('Rudder', 'yawLeft', 'yawRight')],
    [hint('Power', 'throttleUp', 'throttleDown'), hint('Assist', 'assist'), hint('Camera', 'camera'), hint('Pause', 'pause')],
  ].map(row => `<span class="key-row">${row.join(' ')}</span>`).join('<br>');
  return hints;
}
