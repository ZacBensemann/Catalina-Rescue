export const modes = ['auto','touch','gamepad','keyboard'] as const;
export type PilotMode = typeof modes[number];
export const views = ['chase','locked','fpv'] as const;
export type StartView = typeof views[number];

export function pads(): (Gamepad|null)[] {
  try { return navigator.getGamepads?.() ?? []; }
  catch { return []; } // The browser can deny gamepad access on a LAN origin.
}

export function isStandard(pad:Gamepad){
  return pad.mapping==='standard'||/xbox|xinput/i.test(pad.id);
}

export function standardPad(){
  return pads().find((p):p is Gamepad => !!p?.connected && isStandard(p));
}

export function touchDevice(){
  return matchMedia('(pointer:coarse)').matches ||
    (navigator.maxTouchPoints>0 && matchMedia('(any-pointer:coarse)').matches);
}
