import type { ConnectedGamepadInfo } from '../types';

export type ControllerRole = 'yoke' | 'stick' | 'throttle' | 'pedals' | 'gamepad';

export type ControllerDriverId =
  | 'honeycomb_alpha'
  | 'honeycomb_bravo'
  | 'honeycomb_charlie'
  | 'xbox_standard'
  | 'playstation_standard'
  | 'logitech_e3d'
  | 'thrustmaster_t16000m'
  | 'thrustmaster_twcs'
  | 'thrustmaster_tfrp'
  | 'thrustmaster_hotas'
  | 'saitek_yoke'
  | 'saitek_quadrant'
  | 'saitek_pedals'
  | 'saitek_x52'
  | 'vkb_gladiator'
  | 'vkb_rudder'
  | 'ch_yoke'
  | 'ch_pedals'
  | 'generic_stick'
  | 'generic_gamepad';

export interface ControllerProfile {
  id: ControllerDriverId;
  name: string;
  shortName: string;
  role: ControllerRole;
  isFlightHardware: boolean;
  controlsHint: string;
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
  'logitech',
  'extreme 3d',
  'c215',
  'joystick',
  'sidewinder',
  'vkb',
  'virpil',
  't.16000',
  't16000',
  'twcs',
  'tfrp',
  'rudder',
  'pedal',
  'ch products',
];

const FLIGHT_VENDORS = new Set(['294b', '044f', '06a3', '0738', '231d', '3344', '068e']);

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
    controlsHint: 'Stick: Roll/Pitch · Twist: Rudder · Slider: Throttle · Trigger: Fire · Hat: Trim/Look',
    matches: (id) => isFlightControllerId(id),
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
  const axesLength = gp.axes?.length ?? 0;
  const buttonsLength = gp.buttons?.length ?? 0;
  for (const profile of CONTROLLER_PROFILES) {
    if (profile.matches(gp.id ?? '', gp.mapping ?? '', axesLength, buttonsLength)) {
      if (profile.id === 'generic_stick') {
        const customShort = (gp.id ?? '').split('(')[0].trim().slice(0, 28) || profile.shortName;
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
 * Reads primary Roll, Pitch, Twist Rudder, Throttle Slider, and POV Hat
 * across Windows DirectInput 10-axis sticks (Logitech Extreme 3D Pro:
 * X=0, Y=1, Rz=5, Slider=6, Hat=9) and 4-axis sticks (X=0, Y=1, Rz=2, Slider=3).
 */
export function sampleFlightStick(gp: Pick<Gamepad, 'id' | 'axes'>): FlightStickSample {
  const axes = gp.axes ?? [];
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
  const rudder = axes[2] ?? axes[5] ?? (axes.length === 1 ? axes[0] : 0) ?? 0;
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

  const s = sampleFlightStick(gp);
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
