import type { ConnectedGamepadInfo } from '../types';

export const CUSTOM_DRIVERS_KEY = 'mayday.customDrivers.v1';

export type ControllerRole = 'yoke' | 'stick' | 'throttle' | 'pedals' | 'gamepad';

export type BuiltinControllerDriverId =
  | 'honeycomb_alpha'
  | 'honeycomb_bravo'
  | 'honeycomb_charlie'
  | 'xbox_standard'
  | 'playstation_standard'
  | 'logitech_e3d'
  | 'thrustmaster_tca_airbus'
  | 'thrustmaster_tca_quadrant'
  | 'thrustmaster_tca_boeing_yoke'
  | 'thrustmaster_tca_boeing_quadrant'
  | 'thrustmaster_t16000m'
  | 'thrustmaster_twcs'
  | 'thrustmaster_tfrp'
  | 'thrustmaster_hotas'
  | 'saitek_yoke'
  | 'saitek_quadrant'
  | 'saitek_pedals'
  | 'saitek_x52'
  | 'turtlebeach_velocityone_yoke'
  | 'turtlebeach_velocityone_stick'
  | 'winwing_throttle'
  | 'winwing_stick'
  | 'virpil_pedals'
  | 'virpil_throttle'
  | 'virpil_stick'
  | 'vkb_gladiator'
  | 'vkb_rudder'
  | 'ch_yoke'
  | 'ch_pedals'
  | 'generic_stick'
  | 'generic_gamepad';

export type ControllerDriverId = BuiltinControllerDriverId | (string & {});

export interface StickAxisMap {
  roll: number;
  pitch: number;
  yaw?: number;
  throttle?: number;
  hat?: number;
}

export interface StickAxisLayout {
  /** Windows Chromium RawInput layout (typically 7+ axes, usage - 0x30). */
  rawInput?: StickAxisMap;
  /** Compact packed HID / DirectInput / macOS / Linux layout (< 7 axes). */
  packed?: StickAxisMap;
  /** 4-axis WGI/DirectInput/Linux layout [X, Y, Rz, Slider] without POV axis. */
  packed4?: StickAxisMap;
}

export interface StickButtonLayout {
  dropBomb?: number;
  gear?: number;
  groundBrake?: number;
  bail?: number;
  reverseDetentBrake?: number;
}

export interface ControllerDriverSpec {
  id: string;
  name: string;
  shortName: string;
  role: ControllerRole;
  isFlightHardware: boolean;
  controlsHint: string;
  /** Lowercase or uppercase "vid:pid" entries (e.g. "044f:0405"). */
  vidPids?: string[];
  /** Lowercase or uppercase 4-hex vendor IDs (e.g. "3344"). */
  vids?: string[];
  /** Case-insensitive regex source matched against Gamepad.id. */
  namePattern?: string;
  axisLayout?: StickAxisLayout;
  stickButtons?: StickButtonLayout;
}

export interface ControllerProfile {
  id: ControllerDriverId;
  name: string;
  shortName: string;
  role: ControllerRole;
  isFlightHardware: boolean;
  controlsHint: string;
  axisLayout?: StickAxisLayout;
  stickButtons?: StickButtonLayout;
  isGenericFallback?: boolean;
  matches: (id: string, mapping: string, axesLength: number, buttonsLength: number) => boolean;
}

export interface FlightStickSample {
  roll: number;
  pitch: number;
  yaw: number;
  throttle: number | null;
  hatX: number;
  hatY: number;
}

export interface BravoLeversSample {
  lever1: number | null; // axes[0] X  - Speedbrake / GA Lever 1
  lever2: number | null; // axes[1] Y  - Throttle 1 / Lever 2
  lever3: number | null; // axes[5] Rz - Throttle 2 / Prop / Lever 3
  lever4: number | null; // axes[4] Ry - Mixture / Lever 4
  lever5: number | null; // axes[3] Rx - Engine 4 / Lever 5
  lever6: number | null; // axes[2] Z  - Flaps / Lever 6
}

export interface RudderPedalsSample {
  rudder: number;
  leftBrakeRaw: number | null;
  rightBrakeRaw: number | null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normLever(raw: number | undefined): number | null {
  if (raw === undefined || !Number.isFinite(raw)) return null;
  return clamp((1 - raw) * 0.5, 0, 1);
}

/**
 * Extracts lowercase 4-hex-digit USB Vendor ID and Product ID from browser Gamepad.id strings:
 * - Windows Chromium: "... (Vendor: 294b Product: 1900)" or "... (STANDARD GAMEPAD Vendor: 045e Product: 0b13)"
 * - Linux / Firefox:  "294b-1900-Alpha Flight Controls"
 * - Windows DirectInput / HID: "VID_294B&PID_1900"
 */
export function extractVidPid(id: string): { vid: string; pid: string } | null {
  const chromium = id.match(/Vendor:\s*([0-9a-f]{4})\s+Product:\s*([0-9a-f]{4})/i);
  if (chromium) return { vid: chromium[1].toLowerCase(), pid: chromium[2].toLowerCase() };

  const firefox = id.match(/^([0-9a-f]{4})-([0-9a-f]{4})-/i);
  if (firefox) return { vid: firefox[1].toLowerCase(), pid: firefox[2].toLowerCase() };

  const winVidPid = id.match(/VID_([0-9a-f]{4}).*?PID_([0-9a-f]{4})/i);
  if (winVidPid) return { vid: winVidPid[1].toLowerCase(), pid: winVidPid[2].toLowerCase() };

  return null;
}

const FLIGHT_ID_KEYWORDS = [
  'honeycomb',
  'alpha flight',
  'bravo throttle',
  'charlie rudder',
  'yoke',
  'throttle',
  'flight',
  'hotas',
  'saitek',
  'thrustmaster',
  't.a320',
  'ta320',
  'tca ',
  'sidestick',
  'logitech',
  'extreme 3d',
  'c215',
  'joystick',
  'sidewinder',
  'vkb',
  'virpil',
  'vpc ',
  'winwing',
  'ursa minor',
  'velocityone',
  't.16000',
  't16000',
  'twcs',
  'tfrp',
  'rudder',
  'pedal',
  'ch products',
];

const FLIGHT_VENDORS = new Set(['294b', '044f', '06a3', '0738', '231d', '3344', '068e', '4098']);
const CONSOLE_GAMEPAD_VENDORS = new Set(['045e', '054c', '057e']);

function isConsoleGamepadLike(id: string, mapping: string): boolean {
  const vp = extractVidPid(id);
  if (vp && CONSOLE_GAMEPAD_VENDORS.has(vp.vid)) return true;
  if (/xbox|xinput|playstation|dualsense|dualshock|nintendo|switch|pro controller/i.test(id)) return true;
  return mapping === 'standard';
}

function compileDriverSpec(spec: ControllerDriverSpec): ControllerProfile {
  const vidPidSet = new Set((spec.vidPids ?? []).map((s) => s.toLowerCase()));
  const vidSet = new Set((spec.vids ?? []).map((s) => s.toLowerCase()));
  let regex: RegExp | null = null;
  if (spec.namePattern) {
    try {
      regex = new RegExp(spec.namePattern, 'i');
    } catch {
      regex = null;
    }
  }
  return {
    id: spec.id,
    name: spec.name,
    shortName: spec.shortName,
    role: spec.role,
    isFlightHardware: spec.isFlightHardware,
    controlsHint: spec.controlsHint,
    axisLayout: spec.axisLayout,
    stickButtons: spec.stickButtons,
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp) {
        if (vidPidSet.has(`${vp.vid}:${vp.pid}`)) return true;
        if (vidSet.has(vp.vid)) return true;
      }
      return regex ? regex.test(id) : false;
    },
  };
}

const customProfiles: ControllerProfile[] = [];
let customLoaded = false;

function ensureCustomProfilesLoaded(): void {
  if (customLoaded) return;
  customLoaded = true;
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(CUSTOM_DRIVERS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    for (const item of parsed) {
      if (item && typeof item.id === 'string' && typeof item.shortName === 'string' && typeof item.role === 'string') {
        customProfiles.push(compileDriverSpec(item as ControllerDriverSpec));
      }
    }
  } catch {
    // Storage is optional (private mode / headless Node).
  }
}

export function loadCustomDriverProfiles(): ControllerProfile[] {
  ensureCustomProfilesLoaded();
  return [...customProfiles];
}

export function registerControllerDriver(spec: ControllerDriverSpec): ControllerProfile {
  ensureCustomProfilesLoaded();
  const profile = compileDriverSpec(spec);
  const existingIdx = customProfiles.findIndex((p) => p.id === profile.id);
  if (existingIdx >= 0) customProfiles[existingIdx] = profile;
  else customProfiles.unshift(profile);
  return profile;
}

export function unregisterControllerDriver(id: string): void {
  ensureCustomProfilesLoaded();
  const idx = customProfiles.findIndex((p) => p.id === id);
  if (idx >= 0) customProfiles.splice(idx, 1);
}

export function saveCustomDriverProfile(spec: ControllerDriverSpec): ControllerProfile {
  const profile = registerControllerDriver(spec);
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(CUSTOM_DRIVERS_KEY);
      const list: ControllerDriverSpec[] = raw ? JSON.parse(raw) : [];
      const next = Array.isArray(list) ? list.filter((d) => d?.id !== spec.id) : [];
      next.unshift(spec);
      localStorage.setItem(CUSTOM_DRIVERS_KEY, JSON.stringify(next));
    }
  } catch {
    // Storage is optional.
  }
  return profile;
}

export function exportDriverSpecSnippet(
  gp: Pick<Gamepad, 'id' | 'mapping' | 'axes' | 'buttons'>
): ControllerDriverSpec {
  const rawName = (gp.id ?? '').split('(')[0].trim() || 'USB Flight Stick';
  const vp = extractVidPid(gp.id ?? '');
  const slug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'custom_stick';
  const axesLen = gp.axes?.length ?? 0;
  const isThrottleLike = /throttle|quadrant|twcs/i.test(rawName);
  const isPedalLike = /pedal|rudder|tfrp/i.test(rawName);
  const isYokeLike = /yoke/i.test(rawName);
  const role: ControllerRole = isPedalLike
    ? 'pedals'
    : isThrottleLike
    ? 'throttle'
    : isYokeLike
    ? 'yoke'
    : isConsoleGamepadLike(gp.id ?? '', gp.mapping ?? '')
    ? 'gamepad'
    : 'stick';

  const spec: ControllerDriverSpec = {
    id: vp ? `custom_${vp.vid}_${vp.pid}` : `custom_${slug}`,
    name: rawName,
    shortName: rawName.slice(0, 28),
    role,
    isFlightHardware: role !== 'gamepad',
    controlsHint:
      role === 'stick'
        ? 'Stick: Roll/Pitch · Twist: Rudder · Slider: Throttle · Trigger: Fire · Hat: Trim/Look'
        : role === 'yoke'
        ? 'Yoke: Roll/Pitch · Trigger: Fire · Hat: Trim/Look'
        : role === 'throttle'
        ? 'Levers: Throttle / Flaps'
        : role === 'pedals'
        ? 'Pedals: Rudder · Toe Brakes: Ground Braking'
        : 'Standard Gamepad',
    vidPids: vp ? [`${vp.vid}:${vp.pid}`] : undefined,
    namePattern: rawName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  };

  if (role === 'stick') {
    spec.axisLayout = {
      rawInput: { roll: 0, pitch: 1, yaw: axesLen > 5 ? 5 : 2, throttle: axesLen > 6 ? 6 : 3, hat: axesLen > 9 ? 9 : undefined },
      packed:
        axesLen >= 5
          ? { roll: 0, pitch: 1, throttle: 2, yaw: 3, hat: 4 }
          : axesLen === 4
          ? { roll: 0, pitch: 1, yaw: 2, throttle: 3 }
          : axesLen === 3
          ? { roll: 0, pitch: 1, throttle: 2 }
          : { roll: 0, pitch: 1 },
    };
  }
  return spec;
}

export const CONTROLLER_PROFILES: readonly ControllerProfile[] = [
  // --- Honeycomb Aeronautical (VID 294B) ---
  {
    id: 'honeycomb_alpha',
    name: 'Honeycomb Alpha Flight Controls',
    shortName: 'Honeycomb Alpha Yoke',
    role: 'yoke',
    isFlightHardware: true,
    controlsHint: 'Yoke: Roll/Pitch · Trigger: Fire · AP: Assist · Left Top/Bot: Cam/Winch · Trim Sw: Trim · Hat: Look/Trim · Start: Brake/Start',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '294b' && vp.pid === '1900') return true;
      return /honeycomb.*alpha|alpha flight controls/i.test(id);
    },
  },
  {
    id: 'honeycomb_bravo',
    name: 'Honeycomb Bravo Throttle Quadrant',
    shortName: 'Honeycomb Bravo Throttle',
    role: 'throttle',
    isFlightHardware: true,
    controlsHint: 'Levers 1–3: Throttle · Lever 6/Flap Sw: Flaps · Trim Wheel: Trim · AP: Assist · Red Btn: Winch · Gear: Brake',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '294b' && vp.pid === '1901') return true;
      return /honeycomb.*bravo|bravo throttle/i.test(id);
    },
  },
  {
    id: 'honeycomb_charlie',
    name: 'Honeycomb Charlie Rudder Pedals',
    shortName: 'Honeycomb Charlie Pedals',
    role: 'pedals',
    isFlightHardware: true,
    controlsHint: 'Pedals (Z): Rudder · Toe Brakes (X/Y): Wheel Brakes & Differential Ground Steering',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '294b' && vp.pid === '1903') return true;
      return /honeycomb.*charlie|charlie rudder/i.test(id);
    },
  },

  // --- Logitech Flight Hardware (VID 046D) ---
  {
    id: 'logitech_e3d',
    name: 'Logitech Extreme 3D Pro',
    shortName: 'Logitech Extreme 3D Pro',
    role: 'stick',
    isFlightHardware: true,
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Slider: Throttle · Trigger: Fire · Thumb: Winch · 3/4: Flaps · 5: Assist · 6: Cam · Hat: Trim/Look',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '046d' && vp.pid === 'c215') return true;
      const lower = id.toLowerCase();
      return lower.includes('extreme 3d') || (lower.includes('logitech') && lower.includes('3d'));
    },
  },

  // --- Thrustmaster Flight Hardware (VID 044F) ---
  {
    id: 'thrustmaster_tca_airbus',
    name: 'Thrustmaster TCA Sidestick Airbus Edition',
    shortName: 'TCA Airbus Sidestick',
    role: 'stick',
    isFlightHardware: true,
    axisLayout: {
      rawInput: { roll: 0, pitch: 1, yaw: 5, throttle: 6, hat: 9 },
      packed: { roll: 0, pitch: 1, throttle: 2, yaw: 3, hat: 4 },
      packed4: { roll: 0, pitch: 1, yaw: 2, throttle: 3 },
    },
    stickButtons: {
      dropBomb: 12,
      gear: 13,
      groundBrake: 14,
      bail: 15,
      reverseDetentBrake: 16,
    },
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Slider: Throttle (Rev Detent: Brake) · Trigger: Fire · Thumb: Winch · 3/4: Flaps · 5: Assist · 6: Cam · 13: Bomb · 14: Gear · Hat: Trim/Look',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '044f' && vp.pid === '0405') return true;
      return /t\.?a320|tca.*(sidestick|pilot|airbus.*stick)/i.test(id);
    },
  },
  compileDriverSpec({
    id: 'thrustmaster_tca_boeing_quadrant',
    name: 'Thrustmaster TCA Quadrant Boeing Edition',
    shortName: 'TCA Boeing Quadrant',
    role: 'throttle',
    isFlightHardware: true,
    vidPids: ['044f:040a'],
    namePattern: 'tca.*quadrant.*boeing',
    controlsHint: 'Levers: Throttle / Flaps / Gear',
  }),
  compileDriverSpec({
    id: 'thrustmaster_tca_quadrant',
    name: 'Thrustmaster TCA Quadrant Airbus Edition',
    shortName: 'TCA Airbus Quadrant',
    role: 'throttle',
    isFlightHardware: true,
    vidPids: ['044f:0407', '044f:0408'],
    namePattern: 'tca.*quadrant|q-eng',
    controlsHint: 'Levers: Twin Throttle · Switches: Flaps / Gear / Engine',
  }),
  compileDriverSpec({
    id: 'thrustmaster_tca_boeing_yoke',
    name: 'Thrustmaster TCA Yoke Boeing Edition',
    shortName: 'TCA Boeing Yoke',
    role: 'yoke',
    isFlightHardware: true,
    vidPids: ['044f:0409'],
    namePattern: 'tca.*yoke.*boeing',
    controlsHint: 'Yoke: Roll/Pitch · Trigger: Fire · Hat: Trim/Look',
  }),
  {
    id: 'thrustmaster_t16000m',
    name: 'Thrustmaster T.16000M FCS',
    shortName: 'Thrustmaster T.16000M',
    role: 'stick',
    isFlightHardware: true,
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Slider: Throttle · Trigger: Fire · Thumb: Winch · Hat: Trim/Look',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '044f' && (vp.pid === 'b10a' || vp.pid === 'b68d')) return true;
      return /t\.?\s*16000/i.test(id);
    },
  },
  {
    id: 'thrustmaster_twcs',
    name: 'Thrustmaster TWCS Throttle',
    shortName: 'Thrustmaster TWCS',
    role: 'throttle',
    isFlightHardware: true,
    controlsHint: 'Throttle Slide: Power · Rocker: Rudder/Flaps',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '044f' && vp.pid === 'b687') return true;
      return /twcs/i.test(id);
    },
  },
  {
    id: 'thrustmaster_tfrp',
    name: 'Thrustmaster T.Flight Rudder Pedals',
    shortName: 'Thrustmaster TFRP Pedals',
    role: 'pedals',
    isFlightHardware: true,
    controlsHint: 'Pedals: Rudder · Toe Brakes: Ground Braking',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '044f' && vp.pid === 'b679') return true;
      return /tfrp|t\.?flight rudder/i.test(id);
    },
  },
  {
    id: 'thrustmaster_hotas',
    name: 'Thrustmaster T.Flight / Warthog HOTAS',
    shortName: 'Thrustmaster HOTAS',
    role: 'stick',
    isFlightHardware: true,
    controlsHint: 'Stick: Roll/Pitch · Twist/Rocker: Rudder · Throttle: Power · Trigger: Fire · Hat: Trim/Look',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '044f' && ['b108', 'b67b', '0402', '0404'].includes(vp.pid)) return true;
      return /thrustmaster.*(hotas|t\.?flight|warthog)/i.test(id);
    },
  },

  // --- Logitech G / Saitek Pro Flight (VID 06A3 / 0738) ---
  {
    id: 'saitek_yoke',
    name: 'Saitek / Logitech Pro Flight Yoke',
    shortName: 'Pro Flight Yoke',
    role: 'yoke',
    isFlightHardware: true,
    controlsHint: 'Yoke: Roll/Pitch · Trigger: Fire · Rocker: Trim · Hat: Trim/Look',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '06a3' && vp.pid === '0bac') return true;
      return /(saitek|logitech).*flight yoke/i.test(id);
    },
  },
  {
    id: 'saitek_quadrant',
    name: 'Saitek / Logitech Pro Flight Quadrant',
    shortName: 'Flight Throttle Quadrant',
    role: 'throttle',
    isFlightHardware: true,
    controlsHint: 'Levers: Throttle / Power · Rocker Switches: Flaps / Trim',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '06a3' && vp.pid === '0c2d') return true;
      return /(saitek|logitech).*quadrant/i.test(id);
    },
  },
  {
    id: 'saitek_pedals',
    name: 'Saitek / Logitech Pro Flight Rudder Pedals',
    shortName: 'Pro Flight Pedals',
    role: 'pedals',
    isFlightHardware: true,
    controlsHint: 'Pedals: Rudder · Toe Brakes: Wheel Brakes & Differential Steering',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '06a3' && vp.pid === '0763') return true;
      return /(saitek|logitech).*rudder/i.test(id);
    },
  },
  {
    id: 'saitek_x52',
    name: 'Saitek / Logitech X52 / X56 HOTAS',
    shortName: 'Saitek X52/X56 HOTAS',
    role: 'stick',
    isFlightHardware: true,
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Throttle: Power · Trigger: Fire · Hat: Trim/Look',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '06a3' && ['075c', '0762', '0255'].includes(vp.pid)) return true;
      if (vp?.vid === '0738' && ['2221', 'a221'].includes(vp.pid)) return true;
      return /\bx52\b|\bx56\b/i.test(id);
    },
  },

  // --- Turtle Beach VelocityOne (VID 10F5) ---
  compileDriverSpec({
    id: 'turtlebeach_velocityone_stick',
    name: 'Turtle Beach VelocityOne Flightstick',
    shortName: 'VelocityOne Stick',
    role: 'stick',
    isFlightHardware: true,
    vidPids: ['10f5:7009'],
    namePattern: 'velocityone.*stick',
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Lever: Throttle · Trigger: Fire · Hat: Trim/Look',
  }),
  compileDriverSpec({
    id: 'turtlebeach_velocityone_yoke',
    name: 'Turtle Beach VelocityOne Flight Yoke',
    shortName: 'VelocityOne Yoke',
    role: 'yoke',
    isFlightHardware: true,
    vidPids: ['10f5:7005'],
    namePattern: 'velocityone.*(flight\\b|yoke)',
    controlsHint: 'Yoke: Roll/Pitch · Trigger: Fire · Hat: Trim/Look',
  }),

  // --- WinWing (VID 4098) ---
  {
    id: 'winwing_throttle',
    name: 'WinWing Orion / SkyWalker Throttle',
    shortName: 'WinWing Throttle',
    role: 'throttle',
    isFlightHardware: true,
    controlsHint: 'Levers: Throttle · Switches: Flaps / Gear / Trim',
    matches: (id) => {
      const vp = extractVidPid(id);
      const isWinwing = vp?.vid === '4098' || /winwing/i.test(id);
      return isWinwing && /throttle|orion.*throttle/i.test(id);
    },
  },
  compileDriverSpec({
    id: 'winwing_stick',
    name: 'WinWing Ursa Minor / Orion Stick',
    shortName: 'WinWing Stick',
    role: 'stick',
    isFlightHardware: true,
    vids: ['4098'],
    namePattern: 'winwing|ursa minor',
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Slider: Throttle · Trigger: Fire · Hat: Trim/Look',
  }),

  // --- Virpil Controls (VID 3344) ---
  {
    id: 'virpil_pedals',
    name: 'Virpil ACE Rudder Pedals',
    shortName: 'Virpil Pedals',
    role: 'pedals',
    isFlightHardware: true,
    controlsHint: 'Pedals: Rudder · Toe Brakes: Ground Braking',
    matches: (id) => {
      const vp = extractVidPid(id);
      const isVirpil = vp?.vid === '3344' || /virpil|\bvpc\b/i.test(id);
      return isVirpil && /pedal|rudder|\bace\b/i.test(id);
    },
  },
  {
    id: 'virpil_throttle',
    name: 'Virpil MongoosT / CDT Throttle',
    shortName: 'Virpil Throttle',
    role: 'throttle',
    isFlightHardware: true,
    controlsHint: 'Levers: Throttle · Switches: Flaps / Gear / Trim',
    matches: (id) => {
      const vp = extractVidPid(id);
      const isVirpil = vp?.vid === '3344' || /virpil|\bvpc\b/i.test(id);
      return isVirpil && /throttle|cm[23]|cdt/i.test(id);
    },
  },
  compileDriverSpec({
    id: 'virpil_stick',
    name: 'Virpil VPC Flight Stick',
    shortName: 'Virpil Stick',
    role: 'stick',
    isFlightHardware: true,
    vids: ['3344'],
    namePattern: 'virpil|\\bvpc\\b',
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Trigger: Fire · Hat: Trim/Look',
  }),

  // --- VKB Sim (VID 231D) ---
  {
    id: 'vkb_rudder',
    name: 'VKB-Sim T-Rudder Pedals',
    shortName: 'VKB T-Rudder',
    role: 'pedals',
    isFlightHardware: true,
    controlsHint: 'Pedals: Rudder',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '231d' && vp.pid === '011f') return true;
      return /vkb.*rudder/i.test(id);
    },
  },
  {
    id: 'vkb_gladiator',
    name: 'VKB-Sim Gladiator / Gunfighter',
    shortName: 'VKB Gladiator',
    role: 'stick',
    isFlightHardware: true,
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Mini-Throttle: Power · Trigger: Fire · Hat: Trim/Look',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '231d') return true;
      return /\bvkb\b|gladiator/i.test(id);
    },
  },

  // --- CH Products (VID 068E) ---
  {
    id: 'ch_pedals',
    name: 'CH Pro Pedals',
    shortName: 'CH Pro Pedals',
    role: 'pedals',
    isFlightHardware: true,
    controlsHint: 'Pedals: Rudder · Toe Brakes: Ground Braking',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '068e' && vp.pid === '00f2') return true;
      return /ch.*pedal/i.test(id);
    },
  },
  {
    id: 'ch_yoke',
    name: 'CH Flight Sim Yoke',
    shortName: 'CH Flight Yoke',
    role: 'yoke',
    isFlightHardware: true,
    controlsHint: 'Yoke: Roll/Pitch · Throttle Lever: Power · Rocker: Trim',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '068e' && vp.pid === '00ff') return true;
      return /ch.*yoke/i.test(id);
    },
  },

  // --- Generic Flight Hardware Fallback (checked before standard gamepads) ---
  {
    id: 'generic_stick',
    name: 'USB Flight Stick',
    shortName: 'USB Flight Stick',
    role: 'stick',
    isFlightHardware: true,
    isGenericFallback: true,
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Slider: Throttle · Trigger: Fire · Hat: Trim/Look (use Remap to customize unlisted axes)',
    matches: (id, mapping, axesLength) =>
      isFlightControllerId(id) ||
      (mapping !== 'standard' && axesLength >= 2 && !isConsoleGamepadLike(id, mapping)),
  },

  // --- Xbox & PlayStation Standard Gamepads ---
  {
    id: 'xbox_standard',
    name: 'Xbox Wireless / XInput Controller',
    shortName: 'Xbox Controller',
    role: 'gamepad',
    isFlightHardware: false,
    controlsHint: 'L-Stick: Roll/Pitch · R-Stick / LB+RB: Rudder · RT/LT: Power · X: Fire · A: Ground/Winch · B: Assist · Y: Camera · D-Pad: Flaps/Trim',
    matches: (id, mapping) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '045e') return true;
      return /xbox|xinput/i.test(id) || (mapping === 'standard' && !/dualsense|dualshock|playstation|054c/i.test(id));
    },
  },
  {
    id: 'playstation_standard',
    name: 'PlayStation DualSense / DualShock',
    shortName: 'PlayStation Controller',
    role: 'gamepad',
    isFlightHardware: false,
    controlsHint: 'L-Stick: Roll/Pitch · R-Stick / L1+R1: Rudder · R2/L2: Power · Square: Fire · Cross: Ground/Winch · Circle: Assist · Triangle: Camera · D-Pad: Flaps/Trim',
    matches: (id) => {
      const vp = extractVidPid(id);
      if (vp?.vid === '054c') return true;
      return /dualsense|dualshock|playstation/i.test(id);
    },
  },
  {
    id: 'generic_gamepad',
    name: 'USB Gamepad',
    shortName: 'USB Gamepad',
    role: 'gamepad',
    isFlightHardware: false,
    controlsHint: 'L-Stick: Roll/Pitch · R-Stick / Bumpers: Rudder · Triggers: Power · Face Btns: Ground/Assist/Fire/Camera · D-Pad: Flaps/Trim',
    matches: () => true,
  },
];

export function isFlightControllerId(id: string): boolean {
  const vp = extractVidPid(id);
  if (vp && FLIGHT_VENDORS.has(vp.vid)) {
    // Logitech VID 046D makes mice/gamepads too; only match known Logitech flight sticks by PID/name.
    return true;
  }
  const lower = id.toLowerCase();
  return FLIGHT_ID_KEYWORDS.some((kw) => lower.includes(kw));
}

export function isLogitechExtreme3D(id: string): boolean {
  const vp = extractVidPid(id);
  if (vp?.vid === '046d' && vp.pid === 'c215') return true;
  const lower = id.toLowerCase();
  return lower.includes('extreme 3d') || (lower.includes('logitech') && lower.includes('3d'));
}

export function identifyController(
  gp: Pick<Gamepad, 'id' | 'mapping' | 'axes' | 'buttons'>
): ControllerProfile {
  ensureCustomProfilesLoaded();
  const axesLength = gp.axes?.length ?? 0;
  const buttonsLength = gp.buttons?.length ?? 0;
  const id = gp.id ?? '';
  const mapping = gp.mapping ?? '';

  for (const profile of customProfiles) {
    if (profile.matches(id, mapping, axesLength, buttonsLength)) {
      return profile;
    }
  }
  for (const profile of CONTROLLER_PROFILES) {
    if (profile.matches(id, mapping, axesLength, buttonsLength)) {
      if (profile.id === 'generic_stick') {
        const customShort = id.split('(')[0].trim().slice(0, 28) || profile.shortName;
        return { ...profile, shortName: customShort, name: customShort };
      }
      return profile;
    }
  }
  return CONTROLLER_PROFILES[CONTROLLER_PROFILES.length - 1];
}

/**
 * Decode Windows Chromium DirectInput 8-way POV hat axis (typically axes[9], or axes[2] on 3-axis yokes).
 * Centered value is usually > 1.2 (e.g. 3.2857).
 * -1.0 = Up, -0.43 = Right, +0.14 = Down, +0.71 = Left.
 */
export function decodePovHat(raw: number | undefined): { x: number; y: number } {
  if (raw === undefined || !Number.isFinite(raw) || Math.abs(raw) > 1.15) return { x: 0, y: 0 };
  const step = Math.round(((raw + 1) / 2) * 7);
  switch (step) {
    case 0: return { x: 0, y: 1 };   // N (Up)
    case 1: return { x: 1, y: 1 };   // NE
    case 2: return { x: 1, y: 0 };   // E (Right)
    case 3: return { x: 1, y: -1 };  // SE
    case 4: return { x: 0, y: -1 };  // S (Down)
    case 5: return { x: -1, y: -1 }; // SW
    case 6: return { x: -1, y: 0 };  // W (Left)
    case 7: return { x: -1, y: 1 };  // NW
    default: return { x: 0, y: 0 };
  }
}

/**
 * Resolves the POV hat axis index for a yoke or flight stick across RawInput,
 * 5-axis packed HID, and 3-axis yoke layouts.
 */
export function povHatAxisIndex(
  gp: Pick<Gamepad, 'axes'>,
  profile: ControllerProfile
): number | undefined {
  const len = gp.axes?.length ?? 0;
  let idx: number | undefined;
  if (profile.role === 'yoke') {
    idx = len > 9 ? 9 : len === 3 ? 2 : undefined;
  } else if (profile.role === 'stick') {
    if (profile.axisLayout) {
      idx =
        len >= 7
          ? profile.axisLayout.rawInput?.hat
          : len === 4 && profile.axisLayout.packed4
          ? profile.axisLayout.packed4.hat
          : profile.axisLayout.packed?.hat;
    } else {
      idx = len > 9 ? 9 : len === 5 ? 4 : undefined;
    }
  }
  return idx !== undefined && idx < len ? idx : undefined;
}

/**
 * Reads primary Roll, Pitch, Twist Rudder, Throttle Slider, and POV Hat
 * honoring declarative `profile.axisLayout` (both Windows Chromium RawInput
 * and compact packed HID layouts) with smart fallback for unlisted sticks.
 */
export function sampleFlightStick(
  gp: Pick<Gamepad, 'id' | 'axes'> & Partial<Pick<Gamepad, 'mapping' | 'buttons'>>,
  profile?: ControllerProfile
): FlightStickSample {
  const axes = gp.axes ?? [];
  const resolved = profile ?? identifyController({
    id: gp.id ?? '',
    mapping: gp.mapping ?? '',
    axes: gp.axes ?? [],
    buttons: gp.buttons ?? [],
  });

  if (resolved.axisLayout) {
    const map =
      axes.length >= 7
        ? (resolved.axisLayout.rawInput ?? resolved.axisLayout.packed)
        : axes.length === 4 && resolved.axisLayout.packed4
        ? resolved.axisLayout.packed4
        : (resolved.axisLayout.packed ?? resolved.axisLayout.rawInput);
    if (map) {
      const roll = axes[map.roll] ?? 0;
      const pitch = axes[map.pitch] ?? 0;
      const rawYaw = map.yaw !== undefined ? (axes[map.yaw] ?? 0) : 0;
      const rawThrottle = map.throttle !== undefined && axes.length > map.throttle ? axes[map.throttle] : null;
      const hat = map.hat !== undefined && axes.length > map.hat ? decodePovHat(axes[map.hat]) : { x: 0, y: 0 };
      const throttle = rawThrottle !== null ? clamp((1 - rawThrottle) * 0.5, 0, 1) : null;
      return { roll, pitch, yaw: rawYaw, throttle, hatX: hat.x, hatY: hat.y };
    }
  }

  const roll = axes[0] ?? 0;
  const pitch = axes[1] ?? 0;

  let rawYaw = 0;
  let rawThrottle: number | null = null;
  let hat = { x: 0, y: 0 };

  if (isLogitechExtreme3D(gp.id) || axes.length >= 7) {
    const ax5 = axes[5] ?? 0;
    const ax2 = axes[2] ?? 0;
    rawYaw = Math.abs(ax5) > 0.02 || axes.length >= 7 ? ax5 : ax2;
    if (axes.length > 6) {
      rawThrottle = axes[6];
    } else if (axes.length > 3) {
      rawThrottle = axes[3];
    }
    if (axes.length > 9) {
      hat = decodePovHat(axes[9]);
    }
  } else if (axes.length === 6) {
    const ax5 = axes[5] ?? 0;
    const ax2 = axes[2] ?? 0;
    rawYaw = Math.abs(ax5) > 0.02 && Math.abs(ax2) <= 0.02 ? ax5 : ax2;
    rawThrottle = axes[3] ?? null;
  } else if (axes.length === 5) {
    // Keep yaw/throttle mapping stable regardless of POV hat state.
    // Named sticks with [X, Y, Slider, Rz, Hat] use profile.axisLayout.packed above.
    rawYaw = axes[2] ?? 0;
    rawThrottle = axes[3] ?? null;
    hat = decodePovHat(axes[4]);
  } else if (axes.length >= 4) {
    rawYaw = axes[2] ?? 0;
    rawThrottle = axes[3] ?? 0;
  } else if (axes.length === 3) {
    rawYaw = 0;
    rawThrottle = axes[2] ?? 0;
  }

  const throttle = rawThrottle !== null ? clamp((1 - rawThrottle) * 0.5, 0, 1) : null;
  return { roll, pitch, yaw: rawYaw, throttle, hatX: hat.x, hatY: hat.y };
}

/**
 * Samples all 6 analog levers on Honeycomb Bravo Throttle Quadrant (VID_294B PID_1901).
 * Verified Windows HID report order: X(0)=L1, Y(1)=L2, Z(2)=L6, Rx(3)=L5, Ry(4)=L4, Rz(5)=L3.
 * Forward (-1) -> 1.0, Aft (+1) -> 0.0.
 */
export function sampleBravoLevers(gp: Pick<Gamepad, 'axes'>): BravoLeversSample {
  const axes = gp.axes ?? [];
  return {
    lever1: normLever(axes[0]),
    lever2: normLever(axes[1]),
    lever3: normLever(axes[5]),
    lever4: normLever(axes[4]),
    lever5: normLever(axes[3]),
    lever6: normLever(axes[2]),
  };
}

/**
 * Samples Rudder and Toe Brakes across Honeycomb Charlie (X=L, Y=R, Z=Rudder),
 * Saitek/Thrustmaster pedals, and single-axis VKB T-Rudder.
 */
export function sampleRudderPedals(
  gp: Pick<Gamepad, 'axes'>,
  profile: ControllerProfile
): RudderPedalsSample {
  const axes = gp.axes ?? [];
  if (profile.id === 'vkb_rudder') {
    return {
      rudder: axes[2] ?? axes[0] ?? 0,
      leftBrakeRaw: null,
      rightBrakeRaw: null,
    };
  }
  const ax2 = axes[2];
  const ax5 = axes[5];
  const rudder =
    axes.length >= 6 && ax5 !== undefined && Math.abs(ax5) > 0.02 && Math.abs(ax2 ?? 0) <= 0.02
      ? ax5
      : (ax2 ?? ax5 ?? (axes.length === 1 ? axes[0] : 0) ?? 0);
  const leftBrakeRaw = axes.length >= 2 ? (axes[0] ?? null) : null;
  const rightBrakeRaw = axes.length >= 2 ? (axes[1] ?? null) : null;
  return { rudder, leftBrakeRaw, rightBrakeRaw };
}

export function formatControllerTelemetry(
  gp: Pick<Gamepad, 'id' | 'mapping' | 'axes' | 'buttons'>,
  profile: ControllerProfile
): string {
  const axes = gp.axes ?? [];
  const pressed = (gp.buttons ?? []).reduce((n, b) => n + (b?.pressed ? 1 : 0), 0);

  if (profile.role === 'yoke') {
    const roll = (axes[0] ?? 0).toFixed(2);
    const pitch = (axes[1] ?? 0).toFixed(2);
    const hatRaw = axes.length > 9 ? axes[9] : axes.length === 3 ? axes[2] : undefined;
    const hat = decodePovHat(hatRaw);
    const hatText = hat.x || hat.y ? `Hat (${hat.x},${hat.y})` : 'Hat 0';
    return `Roll ${roll} · Pitch ${pitch} · ${hatText} | Btns: ${pressed}`;
  }

  if (profile.role === 'throttle') {
    if (profile.id === 'honeycomb_bravo') {
      const b = sampleBravoLevers(gp);
      const pct = (v: number | null) => (v === null ? '--' : `${Math.round(v * 100)}%`);
      return `L1 ${pct(b.lever1)} · T1 ${pct(b.lever2)} · T2 ${pct(b.lever3)} · Mix ${pct(b.lever4)} · Flaps ${pct(b.lever6)} | Btns: ${pressed}`;
    }
    const thr = normLever(axes[2] ?? axes[0]);
    return `Throttle ${thr === null ? '--' : `${Math.round(thr * 100)}%`} | Btns: ${pressed}`;
  }

  if (profile.role === 'pedals') {
    const p = sampleRudderPedals(gp, profile);
    const lb = p.leftBrakeRaw !== null ? p.leftBrakeRaw.toFixed(2) : '--';
    const rb = p.rightBrakeRaw !== null ? p.rightBrakeRaw.toFixed(2) : '--';
    return `Rudder ${p.rudder.toFixed(2)} · Toe Brakes L ${lb} / R ${rb}`;
  }

  if (profile.role === 'gamepad') {
    const lx = (axes[0] ?? 0).toFixed(2);
    const ly = (axes[1] ?? 0).toFixed(2);
    const rx = (axes[2] ?? 0).toFixed(2);
    const ry = (axes[3] ?? 0).toFixed(2);
    const lt = Math.round((gp.buttons?.[6]?.value ?? 0) * 100);
    const rt = Math.round((gp.buttons?.[7]?.value ?? 0) * 100);
    return `L(${lx},${ly}) · R(${rx},${ry}) · LT ${lt}% / RT ${rt}% | Btns: ${pressed}`;
  }

  const s = sampleFlightStick(gp, profile);
  const thrPct = s.throttle !== null ? Math.round(s.throttle * 100) : 0;
  return `Roll ${s.roll.toFixed(2)} · Pitch ${s.pitch.toFixed(2)} · Rudder ${s.yaw.toFixed(2)} · Thr ${thrPct}% | Btns: ${pressed}`;
}

export function roleBadge(role: ControllerRole | undefined): string {
  switch (role) {
    case 'yoke': return 'YOKE';
    case 'throttle': return 'THROTTLE';
    case 'pedals': return 'PEDALS';
    case 'stick': return 'STICK';
    default: return 'PAD';
  }
}

export function summarizeFlightRig(gamepads: ConnectedGamepadInfo[]): {
  label: string;
  hint: string;
  primary?: ConnectedGamepadInfo;
  throttle?: ConnectedGamepadInfo;
  pedals?: ConnectedGamepadInfo;
} {
  const primary =
    gamepads.find((g) => g.deviceRole === 'yoke' || g.deviceRole === 'stick') ??
    gamepads.find((g) => g.isFlightYoke && g.deviceRole !== 'throttle' && g.deviceRole !== 'pedals') ??
    gamepads[0];
  const throttle = gamepads.find((g) => g.deviceRole === 'throttle');
  const pedals = gamepads.find((g) => g.deviceRole === 'pedals');

  if (!primary) {
    return {
      label: '',
      hint: '',
    };
  }

  const isHoneycombRig =
    [primary, throttle, pedals].some((d) => d?.driverId?.startsWith('honeycomb_')) &&
    [primary, throttle, pedals].filter(Boolean).length >= 2;

  if (isHoneycombRig) {
    const parts = [
      primary.driverId === 'honeycomb_alpha' ? 'ALPHA' : primary.shortName.toUpperCase(),
      throttle?.driverId === 'honeycomb_bravo' ? 'BRAVO' : throttle?.shortName.toUpperCase(),
      pedals?.driverId === 'honeycomb_charlie' ? 'CHARLIE' : pedals?.shortName.toUpperCase(),
    ].filter(Boolean);
    return {
      label: `HONEYCOMB RIG READY (${parts.join(' + ')})`,
      hint: 'Alpha: Roll/Pitch, Trigger Fire, AP Assist, Cam/Winch/Trim/Flaps · Bravo: Twin Throttles, Flaps, Trim Wheel, Gear · Charlie: Rudder & Toe Brakes',
      primary,
      throttle,
      pedals,
    };
  }

  const extras = [throttle?.shortName, pedals?.shortName].filter(Boolean);
  const label = extras.length
    ? `${primary.shortName.toUpperCase()} + ${extras.map((e) => e!.toUpperCase()).join(' + ')} READY`
    : `${primary.shortName.toUpperCase()} READY`;

  return {
    label,
    hint: primary.controlsHint ?? 'Plug & Play flight controls active.',
    primary,
    throttle,
    pedals,
  };
}
