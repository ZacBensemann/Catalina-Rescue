import {deviceKeyForGamepad, type ControlBindingsState} from './ControlBindings.ts';

export const TALK_HOLD_MS=320;
export function availableTalkButton(pad:Gamepad,bindings:ControlBindingsState){
  if(!pad.buttons[11])return false;
  const key=deviceKeyForGamepad(pad);
  return !Object.values(bindings.buttons).some(b=>b?.deviceKey===key && (b.buttonIndex===11 || b.modifier===11));
}

// R3 normally toggles gear immediately. Only defer it on the pad offering
// push-to-talk. A consumed hold stays consumed until the next press.
export const voicePad = {index:-1, consumed:false};
