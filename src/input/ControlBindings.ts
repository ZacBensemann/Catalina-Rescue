import {
  extractVidPid,
  identifyController,
  type ControllerProfile,
} from './ControllerDrivers.ts';

export const CONTROL_BINDINGS_KEY = 'mayday.controlBindings.v1';
export const CONTROL_BINDINGS_EVENT = 'mayday-bindings-changed';

export type AxisAction =
  | 'roll'
  | 'pitch'
  | 'yaw'
  | 'throttle'
  | 'throttle2'
  | 'propPitchAxis'
  | 'coolingAxis'
  | 'flapsAxis'
  | 'leftBrake'
  | 'rightBrake';

export type ButtonAction = KeyboardFlightAction
  | 'propFiner'
  | 'propCoarser'
  | 'coolingOpen'
  | 'coolingClose'
  | 'ordnance'
  | 'dropBomb'
  | 'bail'
  | 'engine'
  | 'parking'
  | 'destination'
  | 'pilotSeat'
  | 'gunnerSeat'
  | 'opsSeat'
  | 'flare'
  | 'altFire'

  | 'fire'
  | 'interact'
  | 'repair'
  | 'assist'
  | 'camera'
  | 'recenterVR'
  | 'targetLock'
  | 'crewMark'
  | 'rearPeek'
  | 'flapsDown'
  | 'flapsUp'
  | 'trimUp'
  | 'trimDown'
  | 'trimReset'
  | 'gear'
  | 'groundBrake'
  | 'invertPitch'
  | 'pause'
  | 'mute';

export type KeyboardFlightAction =
  | 'pitchUp'
  | 'pitchDown'
  | 'rollLeft'
  | 'rollRight'
  | 'yawLeft'
  | 'yawRight'
  | 'throttleUp'
  | 'throttleDown';

export type KeyAction = ButtonAction | KeyboardFlightAction;

export interface AxisBinding {
  deviceKey: string;
  deviceName: string;
  axisIndex: number;
  inverted: boolean;
  deadzone: number;
  expo: number;
}

export interface ControllerButtonBinding {
  deviceKey: string;
  deviceName: string;
  modifier?: number;
  buttonIndex: number;
}

export interface ControlBindingsState {
  version: 1;
  axes: Partial<Record<AxisAction, AxisBinding>>;
  buttons: Partial<Record<ButtonAction, ControllerButtonBinding>>;
  keys: Partial<Record<KeyAction, string>>;
}

export const DEFAULT_KEYS: Record<KeyAction, string> = {
  ordnance: 'Slash',
  dropBomb: 'KeyZ',
  bail: 'KeyC',
  engine: 'KeyK',
  parking: 'KeyP',
  destination: 'KeyT',
  pilotSeat: 'F1',
  gunnerSeat: 'F2',
  opsSeat: 'F3',
  flare: 'KeyL',
  altFire: 'Backslash',
  pitchUp: 'KeyS',
  pitchDown: 'KeyW',
  rollLeft: 'KeyA',
  rollRight: 'KeyD',
  yawLeft: 'KeyQ',
  yawRight: 'KeyE',
  throttleUp: 'ShiftLeft',
  throttleDown: 'ControlLeft',
  propFiner: 'Digit9',
  propCoarser: 'Digit0',
  coolingOpen: 'Insert',
  coolingClose: 'Delete',
  fire: 'Space',
  interact: 'KeyF',
  repair: 'KeyR',
  assist: 'KeyB',
  camera: 'KeyV',
  recenterVR: 'F8',
  targetLock: 'Comma',
  crewMark: 'Semicolon',
  rearPeek: 'Period',
  flapsDown: 'BracketRight',
  flapsUp: 'BracketLeft',
  trimUp: 'KeyU',
  trimDown: 'KeyJ',
  trimReset: 'KeyH',
  gear: 'KeyG',
  groundBrake: 'KeyX',
  invertPitch: 'KeyI',
  pause: 'Escape',
  mute: 'KeyM',
};

export interface AxisActionMeta {
  action: AxisAction;
  label: string;
  description: string;
  unipolar: boolean;
  defaultDeadzone: number;
  defaultExpo: number;
}

export const AXIS_META: readonly AxisActionMeta[] = [
  {
    action: 'roll',
    label: 'Roll (Ailerons)',
    description: 'Bank left / right',
    unipolar: false,
    defaultDeadzone: 0.055,
    defaultExpo: 0.55,
  },
  {
    action: 'pitch',
    label: 'Pitch (Elevator)',
    description: 'Nose up / nose down',
    unipolar: false,
    defaultDeadzone: 0.055,
    defaultExpo: 0.55,
  },
  {
    action: 'yaw',
    label: 'Yaw (Rudder)',
    description: 'Pedals / twist rudder',
    unipolar: false,
    defaultDeadzone: 0.06,
    defaultExpo: 0.55,
  },
  {
    action: 'throttle',
    label: 'Throttle 1 (Main Power)',
    description: 'Primary engine power lever',
    unipolar: true,
    defaultDeadzone: 0.02,
    defaultExpo: 0,
  },
  {
    action: 'throttle2',
    label: 'Throttle 2 (Twin Engine)',
    description: 'Right engine lever (averages + diff yaw)',
    unipolar: true,
    defaultDeadzone: 0.02,
    defaultExpo: 0,
  },
  {
    action: 'flapsAxis',
    label: 'Flaps Lever (Analog)',
    description: 'Maps lever travel to 0% / 50% / 100%',
    unipolar: true,
    defaultDeadzone: 0.02,
    defaultExpo: 0,
  },
  {
    action: 'leftBrake',
    label: 'Left Toe Brake',
    description: 'Wheel brake & left ground turn',
    unipolar: true,
    defaultDeadzone: 0.05,
    defaultExpo: 0,
  },
  {
    action: 'rightBrake',
    label: 'Right Toe Brake',
    description: 'Wheel brake & right ground turn',
    unipolar: true,
    defaultDeadzone: 0.05,
    defaultExpo: 0,
  },
  {
    action: 'propPitchAxis',
    label: 'Propeller pitch',
    description: 'Manual engine only · Spare lever, coarse to fine',
    unipolar: true,
    defaultDeadzone: 0,
    defaultExpo: 0,
  },
  {
    action: 'coolingAxis',
    label: 'Engine cooling',
    description: 'Manual engine only · Spare lever, closed to open',
    unipolar: true,
    defaultDeadzone: 0,
    defaultExpo: 0,
  },
];

export interface KeyActionMeta {
  action: KeyAction;
  label: string;
  description: string;
  supportsButton: boolean;
}

export const ACTION_META: readonly KeyActionMeta[] = [
  { action: 'pitchUp', label: 'Pitch Up (Pull)', description: 'Digital nose up', supportsButton: true },
  { action: 'pitchDown', label: 'Pitch Down (Push)', description: 'Digital nose down', supportsButton: true },
  { action: 'rollLeft', label: 'Roll Left', description: 'Digital bank left', supportsButton: true },
  { action: 'rollRight', label: 'Roll Right', description: 'Digital bank right', supportsButton: true },
  { action: 'yawLeft', label: 'Rudder Left', description: 'Digital yaw left', supportsButton: true },
  { action: 'yawRight', label: 'Rudder Right', description: 'Digital yaw right', supportsButton: true },
  { action: 'throttleUp', label: 'Throttle Up', description: 'Increase power', supportsButton: true },
  { action: 'throttleDown', label: 'Throttle Down', description: 'Decrease power', supportsButton: true },
  { action: 'ordnance', label: 'Switch ordnance', description: 'Bombs or torpedoes on naval patrols', supportsButton: true },
  { action: 'dropBomb', label: 'Drop bomb', description: 'Release selected ordnance', supportsButton: true },
  { action: 'bail', label: 'Bail out (hold)', description: 'Hold to escape a damaged arena aircraft above 100 m. Tap again to signal for rescue.', supportsButton: true },
  { action: 'engine', label: 'Engine start / stop', description: 'Tasman', supportsButton: true },
  { action: 'propFiner', label: 'Finer propeller pitch', description: 'Manual engine · Hold for higher RPM', supportsButton: true },
  { action: 'propCoarser', label: 'Coarser propeller pitch', description: 'Manual engine · Hold for lower RPM', supportsButton: true },
  { action: 'coolingOpen', label: 'Open cooling', description: 'Manual engine · Hold to increase cooling', supportsButton: true },
  { action: 'coolingClose', label: 'Close cooling', description: 'Manual engine · Hold to reduce cooling', supportsButton: true },
  { action: 'parking', label: 'Parking brake', description: 'Tasman', supportsButton: true },
  { action: 'destination', label: 'Next destination', description: 'Tasman, Queenstown and Wānaka · NAV on touch', supportsButton: true },
  { action: 'pilotSeat', label: 'Pilot seat', description: 'Crew & aircraft', supportsButton: true },
  { action: 'gunnerSeat', label: 'Gunner seat', description: 'Crew & aircraft', supportsButton: true },
  { action: 'opsSeat', label: 'Operations seat', description: 'Crew & aircraft', supportsButton: true },
  { action: 'flare', label: 'Flare', description: 'Crew & aircraft', supportsButton: true },
  { action: 'altFire', label: 'Secondary fire', description: 'Crew & aircraft', supportsButton: true },
  { action: 'fire', label: 'Fire Guns', description: 'Trigger / fire turrets', supportsButton: true },
  { action: 'interact', label: 'Winch / Mine Defuse', description: 'Ops hoist & mine disarm', supportsButton: true },
  { action: 'repair', label: 'Hull Repair', description: 'Emergency field patch', supportsButton: true },
  { action: 'assist', label: 'Flight Assist Toggle', description: 'Coordinated bank & hold', supportsButton: true },
  { action: 'targetLock', label: 'Lock target', description: 'Mark an enemy aircraft or release the mark', supportsButton: true },
  { action: 'crewMark', label: 'Mark for crew', description: 'Share a contact or objective. C also works with default keys during rescue.', supportsButton: true },
  { action: 'recenterVR', label: 'Recenter VR', description: 'Look straight ahead and press to reset your cockpit view in VR.', supportsButton: true },
  { action: 'rearPeek', label: 'Look behind', description: 'Hold for a rear view', supportsButton: true },
  { action: 'camera', label: 'Cycle Camera', description: 'Chase / FPV / Blister / Winch', supportsButton: true },
  { action: 'flapsDown', label: 'Flaps Down', description: 'Extend flaps (0 -> 50 -> 100%)', supportsButton: true },
  { action: 'flapsUp', label: 'Flaps Up', description: 'Retract flaps', supportsButton: true },
  { action: 'trimUp', label: 'Trim Nose Up', description: 'Pitch trim up', supportsButton: true },
  { action: 'trimDown', label: 'Trim Nose Down', description: 'Pitch trim down', supportsButton: true },
  { action: 'trimReset', label: 'Reset Trim', description: 'Center elevator trim', supportsButton: true },
  { action: 'gear', label: 'Landing Gear', description: 'Raise or lower retractable landing gear', supportsButton: true },
  { action: 'groundBrake', label: 'Wheel Brakes / Start', description: 'Brake on runway / release park', supportsButton: true },
  { action: 'invertPitch', label: 'Invert Pitch Toggle', description: 'Flip pitch axis direction', supportsButton: true },
  { action: 'pause', label: 'Pause / Dispatch', description: 'Open crew lobby & pause', supportsButton: true },
  { action: 'mute', label: 'Mute Audio', description: 'Toggle game sound', supportsButton: true },
];

export function formatKeyCode(code: string): string {
  if (!code) return 'Unbound';
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  const map: Record<string, string> = {
    Space: 'Space',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt',
    AltRight: 'R-Alt',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Minus: '-',
    Equal: '=',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Escape: 'Esc',
    Enter: 'Enter',
    Backspace: 'Backspace',
    Tab: 'Tab',
    PageUp: 'PgUp',
    PageDown: 'PgDn',
  };
  return Object.hasOwn(map, code) ? map[code] : code;
}

export function deviceKeyForGamepad(gp: Pick<Gamepad, 'id'>): string {
  const vp = extractVidPid(gp.id ?? '');
  if (vp) return `vid:${vp.vid}:${vp.pid}`;
  return `id:${(gp.id ?? '').trim().toLowerCase()}`;
}

export function createEmptyBindings(): ControlBindingsState {
  return { version: 1, axes: {}, buttons: {}, keys: {} };
}

/** A modifier is dedicated on its own controller. A shared second button
 * can still be used by itself. Reversed pairs activate together at runtime
 * so they also require a deliberate reassignment. */
export function buttonConflicts(state:ControlBindingsState,action:ButtonAction,next:ControllerButtonBinding){
  const conflicts:ButtonAction[]=[];
  for(const meta of ACTION_META){
    if(meta.action===action)continue;
    const old=state.buttons[meta.action];
    if(!old || old.deviceKey!==next.deviceKey)continue;
    if((old.buttonIndex===next.buttonIndex && old.modifier===next.modifier)
      || (old.modifier===undefined && old.buttonIndex===next.modifier)
      || (next.modifier===undefined && old.modifier===next.buttonIndex)
      || (old.buttonIndex===next.modifier && old.modifier===next.buttonIndex)){
      conflicts.push(meta.action);
    }
  }
  return conflicts;
}

function validDevice(device:{deviceKey:string;deviceName:string}){
  return typeof device.deviceKey==='string' && device.deviceKey.length>0 && device.deviceKey.length<=1024
    && typeof device.deviceName==='string' && device.deviceName.length<=512;
}

function validIndex(index:number){return Number.isInteger(index) && index>=0 && index<1024;}

// A partial or old browser save must not disable unrelated flight controls.
// Only retain supported actions. Never replace missing buttons with index 0.
function validatedBindings(data:Partial<ControlBindingsState>):ControlBindingsState {
  const result=createEmptyBindings();
  if(data?.version!==1)return result;
  for(const {action} of AXIS_META){
    const b=data.axes?.[action];
    if(!b || !validDevice(b) || !validIndex(b.axisIndex) || typeof b.inverted!=='boolean'
      || !Number.isFinite(b.deadzone) || b.deadzone<0 || b.deadzone>=1
      || !Number.isFinite(b.expo) || b.expo<0 || b.expo>1)continue;
    result.axes[action]=b;
  }
  for(const {action} of ACTION_META){
    const key=data.keys?.[action];
    if(typeof key==='string')result.keys[action]=key;
    const b=data.buttons?.[action];
    if(!b || !validDevice(b) || !validIndex(b.buttonIndex)
      || (b.modifier!==undefined && (!validIndex(b.modifier)||b.modifier===b.buttonIndex))
      || buttonConflicts(result,action,b).length)continue;
    result.buttons[action]=b;
  }
  return result;
}

// Keep this session's mapping available to live listeners if browser storage
// is blocked or full. Use a serialized copy so UI edits stay isolated.
let sessionBindings:string|undefined;

export function loadControlBindings(): ControlBindingsState {
  const fallback = createEmptyBindings();
  try {
    const raw = sessionBindings ?? (typeof localStorage === 'undefined' ? null : localStorage.getItem(CONTROL_BINDINGS_KEY));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ControlBindingsState>;
    return validatedBindings(parsed);
  } catch {
    return fallback;
  }
}

export function saveControlBindings(state: ControlBindingsState): boolean {
  try {
    sessionBindings=JSON.stringify(validatedBindings(state));
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CONTROL_BINDINGS_KEY, sessionBindings);
      sessionBindings=undefined;
    }
  } catch {
    // Storage is optional (e.g. private mode or Node tests).
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof Event !== 'undefined') {
      window.dispatchEvent(new Event(CONTROL_BINDINGS_EVENT));
    }
  } catch {
    // Ignore event dispatch failure in headless test shims.
  }
  return sessionBindings===undefined;
}

export function resetControlBindings(): ControlBindingsState {
  const empty = createEmptyBindings();
  sessionBindings=JSON.stringify(empty);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(CONTROL_BINDINGS_KEY);
      sessionBindings=undefined;
    }
  } catch {
    // Storage is optional.
  }
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof Event !== 'undefined') {
      window.dispatchEvent(new Event(CONTROL_BINDINGS_EVENT));
    }
  } catch {
    // Ignore.
  }
  return empty;
}

export function getEffectiveKey(state: ControlBindingsState, action: KeyAction): string {
  const key = state.keys[action] ?? DEFAULT_KEYS[action];
  // A custom key takes precedence over the previous automatic assignment.
  if (!state.keys[action]) {
    for (const a in state.keys) if (state.keys[a as KeyAction] === key) return '';
  }
  return key;
}

export interface GamepadCaptureSnapshot {
  axesByKey: Map<string, number[]>;
  pressedByKey: Map<string, Set<number>>;
}

export function snapshotGamepadState(pads: readonly (Gamepad | null)[]): GamepadCaptureSnapshot {
  const axesByKey = new Map<string, number[]>();
  const pressedByKey = new Map<string, Set<number>>();
  for (const gp of pads) {
    if (!gp || !gp.connected) continue;
    const key = deviceKeyForGamepad(gp);
    axesByKey.set(key, Array.from(gp.axes ?? []));
    const pressed = new Set<number>();
    const buttons = gp.buttons ?? [];
    for (let i = 0; i < buttons.length; i++) {
      if (buttons[i]?.pressed) pressed.add(i);
    }
    pressedByKey.set(key, pressed);
  }
  return { axesByKey, pressedByKey };
}

export interface CapturedAxis {
  pad: Gamepad;
  profile: ControllerProfile;
  deviceKey: string;
  axisIndex: number;
  delta: number;
}

export function detectMovedAxis(
  pads: readonly (Gamepad | null)[],
  baseline: GamepadCaptureSnapshot,
  threshold = 0.32
): CapturedAxis | null {
  let best: CapturedAxis | null = null;
  for (const gp of pads) {
    if (!gp || !gp.connected) continue;
    const key = deviceKeyForGamepad(gp);
    let baseAxes = baseline.axesByKey.get(key);
    if (!baseAxes) {
      // Newly awakened device during capture: record baseline first so initial resting values aren't misread
      baseline.axesByKey.set(key, Array.from(gp.axes ?? []));
      continue;
    }
    const axes = gp.axes ?? [];
    for (let i = 0; i < axes.length; i++) {
      const val = axes[i];
      if (!Number.isFinite(val)) continue;
      // Ignore unpressed POV hat resting sentinels (> 1.15) unless moved into [-1..1] cleanly
      const base = baseAxes[i] ?? 0;
      if (Math.abs(val) > 1.15 || Math.abs(base) > 1.15) continue;
      const delta = Math.abs(val - base);
      if (delta >= threshold && (!best || delta > best.delta)) {
        best = {
          pad: gp,
          profile: identifyController(gp),
          deviceKey: key,
          axisIndex: i,
          delta,
        };
      }
    }
  }
  return best;
}

export interface CapturedButton {
  pad: Gamepad;
  profile: ControllerProfile;
  deviceKey: string;
  buttonIndex: number;
}

export function detectNewButtonPress(
  pads: readonly (Gamepad | null)[],
  baseline: GamepadCaptureSnapshot
): CapturedButton | null {
  for (const gp of pads) {
    if (!gp || !gp.connected) continue;
    const key = deviceKeyForGamepad(gp);
    let held = baseline.pressedByKey.get(key);
    if (!held) {
      held = new Set<number>();
      baseline.pressedByKey.set(key, held);
    }
    const buttons = gp.buttons ?? [];
    for (let i = 0; i < buttons.length; i++) {
      const pressed = Boolean(buttons[i]?.pressed);
      if (!pressed) {
        // Once a switch is turned off, allow it to be captured if turned back on!
        held.delete(i);
      } else if (!held.has(i)) {
        return {
          pad: gp,
          profile: identifyController(gp),
          deviceKey: key,
          buttonIndex: i,
        };
      }
    }
  }
  return null;
}
