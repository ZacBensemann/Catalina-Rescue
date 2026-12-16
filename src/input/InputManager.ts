import {viewport} from '../ui/Viewport';
import {pads as availablePads,isStandard,standardPad,type PilotMode} from './Devices';
import {
  ConnectedGamepadInfo,
  CrewRole,
  GunnerInput,
  OpsInput,
  PilotInput,
  SeatConfig,
} from '../types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function applyDeadzone(value: number, dz = 0.08): number {
  if (Math.abs(value) < dz) return 0;
  return ((Math.abs(value) - dz) / (1 - dz)) * Math.sign(value);
}

/**
 * IL-2 Sturmovik style non-linear response curve:
 * Fine precision around center for gunnery & formation flying, full aerobatic authority at stops.
 */
function applyFlightExpo(value: number): number {
  const a = clamp(Math.abs(value), 0, 1);
  return Math.sign(value) * (0.45 * a + 0.55 * Math.pow(a, 2.2));
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export function isFlightControllerId(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower.includes('honeycomb') ||
    lower.includes('yoke') ||
    lower.includes('throttle') ||
    lower.includes('flight') ||
    lower.includes('hotas') ||
    lower.includes('saitek') ||
    lower.includes('thrustmaster') ||
    lower.includes('logitech') ||
    lower.includes('extreme 3d') ||
    lower.includes('c215') ||
    lower.includes('joystick') ||
    lower.includes('sidewinder') ||
    lower.includes('vkb') ||
    lower.includes('virpil') ||
    lower.includes('t.16000')
  );
}

export function isLogitechExtreme3D(id: string): boolean {
  const lower = id.toLowerCase();
  return (
    lower.includes('extreme 3d') ||
    (lower.includes('046d') && lower.includes('c215')) ||
    (lower.includes('logitech') && lower.includes('3d'))
  );
}

function shortenGamepadName(id: string): string {
  const lower = id.toLowerCase();
  if (isLogitechExtreme3D(id)) return 'Logitech Extreme 3D Pro';
  if (lower.includes('honeycomb') && lower.includes('alpha')) return 'Honeycomb Alpha Yoke';
  if (lower.includes('honeycomb') && lower.includes('bravo')) return 'Honeycomb Bravo Throttle';
  if (lower.includes('honeycomb')) return 'Honeycomb Flight Control';
  if (lower.includes('xbox')) return 'Xbox Controller';
  if (lower.includes('dualsense') || lower.includes('dualshock')) return 'PlayStation Controller';
  if (
    lower.includes('thrustmaster') ||
    lower.includes('logitech') ||
    lower.includes('saitek') ||
    lower.includes('vkb') ||
    lower.includes('virpil')
  ) {
    return id.split('(')[0].trim().slice(0, 28);
  }
  return id.split('(')[0].trim().slice(0, 26) || 'USB Gamepad';
}

/**
 * Decode Windows Chromium DirectInput 8-way POV hat axis (typically axes[9]).
 * Centered value is usually > 1.2 (e.g. 3.2857).
 * -1.0 = Up, -0.43 = Right, +0.14 = Down, +0.71 = Left.
 */
function decodePovHat(raw: number | undefined): { x: number; y: number } {
  if (raw === undefined || Math.abs(raw) > 1.15) return { x: 0, y: 0 };
  // Map [-1 .. +1] around the compass rose in 45-deg steps (0 = Up, clockwise)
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

export interface FlightStickSample {
  roll: number;
  pitch: number;
  yaw: number;
  throttle: number | null;
  hatX: number;
  hatY: number;
}

/**
 * Reads primary Roll, Pitch, Twist Rudder, Throttle Slider, and POV Hat
 * cleanly across Windows DirectInput 10-axis sticks (Logitech Extreme 3D Pro:
 * X=0, Y=1, Rz=5, Slider=6, Hat=9) and 4-axis sticks (X=0, Y=1, Rz=2, Slider=3).
 */
export function sampleFlightStick(gp: Gamepad): FlightStickSample {
  const roll = gp.axes[0] ?? 0;
  const pitch = gp.axes[1] ?? 0;

  let rawYaw = 0;
  let rawThrottle: number | null = null;
  let hat = { x: 0, y: 0 };

  if (isLogitechExtreme3D(gp.id) || gp.axes.length >= 7) {
    // Windows Chromium DirectInput layout for Logitech Extreme 3D Pro (VID_046D PID_C215)
    // axes[5] = Twist Rz, axes[6] = Throttle Slider (-1 full forward .. +1 idle), axes[9] = POV Hat
    const ax5 = gp.axes[5] ?? 0;
    const ax2 = gp.axes[2] ?? 0;
    rawYaw = Math.abs(ax5) > 0.02 || gp.axes.length >= 7 ? ax5 : ax2;
    if (gp.axes.length > 6) {
      rawThrottle = gp.axes[6];
    } else if (gp.axes.length > 3) {
      rawThrottle = gp.axes[3];
    }
    if (gp.axes.length > 9) {
      hat = decodePovHat(gp.axes[9]);
    }
  } else if (gp.axes.length >= 4) {
    // 4-axis USB flight stick (X=0, Y=1, Rz=2, Throttle=3)
    rawYaw = gp.axes[2] ?? 0;
    rawThrottle = gp.axes[3] ?? 0;
  } else if (gp.axes.length === 3) {
    // 3-axis stick without twist rudder (X=0, Y=1, Throttle=2)
    rawYaw = 0;
    rawThrottle = gp.axes[2] ?? 0;
  }

  const throttle = rawThrottle !== null ? clamp((1 - rawThrottle) * 0.5, 0, 1) : null;
  return { roll, pitch, yaw: rawYaw, throttle, hatX: hat.x, hatY: hat.y };
}

const FLAP_STAGES = [0, 0.5, 1.0] as const;

export class InputManager {
  private keys = new Set<string>();
  private mouseNormX = 0; // -1..1
  private mouseNormY = 0; // -1..1
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private onToggleCamera?: () => void;
  private onHotSwapRole?: (role: CrewRole) => void;
  private onPauseToggle?: () => void;
  private onMuteToggle?: () => void;
  public invertPitch = false;

  // Aircraft secondary flight controls (flaps & elevator trim)
  private flapStageIndex = 0; // 0 = 0% clean, 1 = 50% takeoff, 2 = 100% landing
  private trimPitch = 0; // -0.25..0.25

  // Smooth keyboard axis ramp states for weighty IL-2 style keyboard control
  private kbPitch = 0;
  private kbRoll = 0;
  private kbYaw = 0;
  private lastPilotPollTs = performance.now();

  // Edge detection for gamepad/joystick buttons
  private prevGpFlapDown = false;
  private prevGpFlapUp = false;
  private prevStickAssist = false;
  private prevStickCam = false;
  private prevStickInvert = false;
  private prevStickPause = false;
  private prevStickTrimReset = false;

  // Physical throttle slider latching so keyboard Shift/Ctrl works until slider moves again
  private lastSliderValue: number | null = null;
  private sliderActive = true;

  // Exposed pilot-stick hotkeys for solo stick gameplay (Fire, Winch/Defuse, Repair, Free-look)
  private pilotStickFire = false;
  private pilotStickInteract = false;
  private pilotStickRepair = false;
  private pilotStickFlare = false;
  private pilotFreeLookX = 0;
  private pilotFreeLookY = 0;
  public mode:PilotMode='auto';
  public padGround=false;
  private activeStickLabel: string | null = null;

  constructor(callbacks?: {
    onToggleCamera?: () => void;
    onHotSwapRole?: (role: CrewRole) => void;
    onPauseToggle?: () => void;
    onMuteToggle?: () => void;
  }) {
    this.onToggleCamera = callbacks?.onToggleCamera;
    this.onHotSwapRole = callbacks?.onHotSwapRole;
    this.onPauseToggle = callbacks?.onPauseToggle;
    this.onMuteToggle = callbacks?.onMuteToggle;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('blur', this.releaseControls);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('blur', this.releaseControls);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
  }

  public getFlaps(): number {
    return FLAP_STAGES[this.flapStageIndex];
  }

  public setFlaps(value: number): void {
    if (value >= 0.75) {
      this.flapStageIndex = 2;
    } else if (value >= 0.25) {
      this.flapStageIndex = 1;
    } else {
      this.flapStageIndex = 0;
    }
  }

  public getTrimPitch(): number {
    return this.trimPitch;
  }

  public setTrimPitch(value: number): number {
    this.trimPitch = clamp(value, -0.25, 0.25);
    return this.trimPitch;
  }

  public setInvertPitch(v: boolean): void {
    this.invertPitch = v;
  }

  public approachAssist = false;

  public isPilotTriggerPressed(): boolean {
    return this.pilotStickFire;
  }

  public isPilotInteractPressed(): boolean {
    return this.pilotStickInteract;
  }

  public isPilotRepairPressed(): boolean {
    return this.pilotStickRepair;
  }

  public isPilotFlarePressed(): boolean {
    return this.pilotStickFlare;
  }

  public getFreeLook(): { x: number; y: number } {
    return { x: this.pilotFreeLookX, y: this.pilotFreeLookY };
  }

  public getActiveStickLabel(): string | null {
    return this.activeStickLabel;
  }

  private releaseControls = (): void => {
    this.keys.clear();
    this.kbPitch = this.kbRoll = this.kbYaw = 0;
    this.mouseDownLeft = this.mouseDownRight = false;
    this.pilotStickFire = false;
    this.pilotStickInteract = false;
    this.pilotStickRepair = false;
    this.pilotStickFlare = false;
  };

  public resetControls(onFinal = false): void {
    this.releaseControls();
    // Always start in true manual 6-DOF flight; Flight Assist is strictly opt-in (B or Joystick Btn 5)
    this.approachAssist = false;
    this.flapStageIndex = onFinal ? 2 : 0;
    this.trimPitch = 0;
    this.lastSliderValue = null;
    this.sliderActive = true;
  }

  private stepFlaps(delta: number): void {
    this.flapStageIndex = clamp(this.flapStageIndex + delta, 0, FLAP_STAGES.length - 1);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const isFirstPress = !this.keys.has(e.code);
    this.keys.add(e.code);

    if (e.code === 'KeyB' && isFirstPress) this.approachAssist = !this.approachAssist;
    if (e.code === 'KeyV' && isFirstPress) this.onToggleCamera?.();
    if (e.code === 'F1') {
      e.preventDefault();
      this.onHotSwapRole?.('pilot');
    }
    if (e.code === 'F2') {
      e.preventDefault();
      this.onHotSwapRole?.('gunner');
    }
    if (e.code === 'F3') {
      e.preventDefault();
      this.onHotSwapRole?.('ops');
    }
    if (e.code === 'Escape' && isFirstPress) this.onPauseToggle?.();
    if (e.code === 'KeyM' && isFirstPress) this.onMuteToggle?.();
    if (e.code === 'KeyI' && isFirstPress) this.invertPitch = !this.invertPitch;

    // 3-Stage Flaps: [ / ] to step, or 1 / 2 / 3 for 0% / 50% / 100%
    if (isFirstPress) {
      if (e.code === 'BracketRight') this.stepFlaps(1);
      if (e.code === 'BracketLeft') this.stepFlaps(-1);
      if (e.code === 'Digit1') this.flapStageIndex = 0;
      if (e.code === 'Digit2') this.flapStageIndex = 1;
      if (e.code === 'Digit3') this.flapStageIndex = 2;

      // Elevator Trim reset (H) & quick nudge on tap (PageUp/U = nose up, PageDown/J = nose down)
      if (e.code === 'KeyH') this.trimPitch = 0;
      if (e.code === 'PageUp' || e.code === 'KeyU') {
        e.preventDefault();
        this.trimPitch = clamp(this.trimPitch + 0.015, -0.25, 0.25);
      }
      if (e.code === 'PageDown' || e.code === 'KeyJ') {
        e.preventDefault();
        this.trimPitch = clamp(this.trimPitch - 0.015, -0.25, 0.25);
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    const w = viewport.width || 1;
    const h = viewport.height || 1;
    this.mouseNormX = ((e.clientX-viewport.left) / w) * 2 - 1;
    this.mouseNormY = -(((e.clientY-viewport.top) / h) * 2 - 1);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDownLeft = true;
    if (e.button === 2) this.mouseDownRight = true;
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDownLeft = false;
    if (e.button === 2) this.mouseDownRight = false;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  public getConnectedGamepads(): ConnectedGamepadInfo[] {
    const pads = availablePads();
    const list: ConnectedGamepadInfo[] = [];
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      const isFlightYoke = isFlightControllerId(gp.id);
      let pressed = 0;
      for (let b = 0; b < gp.buttons.length; b++) {
        if (gp.buttons[b]?.pressed) pressed++;
      }
      list.push({
        index: gp.index,
        id: gp.id,
        shortName: shortenGamepadName(gp.id),
        axes: Array.from(gp.axes).slice(0, 10).map((a) => Number(a.toFixed(2))),
        buttonsPressed: pressed,
        isFlightYoke,
        standard:isStandard(gp),
      });
    }
    return list;
  }

  private getGamepadByIndex(idx: number): Gamepad | null {
    if (idx < 0 || !navigator.getGamepads) return null;
    const pads = availablePads();
    return pads[idx] ?? null;
  }

  /**
   * Finds the primary plugged-in flight stick or yoke (Logitech Extreme 3D Pro,
   * Honeycomb Alpha, Thrustmaster, etc.) excluding standalone throttle quadrants.
   */
  public findPrimaryFlightStick(): Gamepad | null {
    const pads = availablePads();
    let fallback: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      const lower = gp.id.toLowerCase();
      if (lower.includes('bravo') || (lower.includes('throttle') && !lower.includes('hotas'))) continue;
      if (isLogitechExtreme3D(gp.id)) return gp;
      if (isFlightControllerId(gp.id)) fallback = gp;
    }
    return fallback;
  }

  private findThrottleQuadrant(): Gamepad | null {
    const pads = availablePads();
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      const lower = gp.id.toLowerCase();
      if (lower.includes('bravo') || (lower.includes('throttle') && !lower.includes('hotas'))) {
        return gp;
      }
    }
    return null;
  }

  private findThrottleQuadrantAxis(): number | null {
    const bravo = this.findThrottleQuadrant();
    if (bravo && bravo.axes.length > 0) {
      return clamp((1 - bravo.axes[0]) * 0.5, 0, 1);
    }
    return null;
  }

  private updateContinuousTrim(dt: number, extraTrimDir = 0): void {
    let trimDir = extraTrimDir;
    if (this.keys.has('PageUp') || this.keys.has('KeyU')) trimDir += 1;
    if (this.keys.has('PageDown') || this.keys.has('KeyJ')) trimDir -= 1;
    if (trimDir !== 0) {
      this.trimPitch = clamp(this.trimPitch + trimDir * dt * 0.16, -0.25, 0.25);
    }
  }

  private hasActiveKeyboardFlightInput(): boolean {
    return (
      this.keys.has('KeyW') ||
      this.keys.has('KeyS') ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD') ||
      this.keys.has('KeyQ') ||
      this.keys.has('KeyE') ||
      this.keys.has('ArrowUp') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('ArrowLeft') ||
      this.keys.has('ArrowRight')
    );
  }

  private readGamepadPilotInput(gp: Gamepad, dt: number): PilotInput {
    const lower = gp.id.toLowerCase();
    const isXboxStyle =
      (lower.includes('xbox') || lower.includes('xinput') || gp.mapping === 'standard') &&
      !isFlightControllerId(gp.id);
    const isAlphaYoke = lower.includes('alpha') || lower.includes('yoke');
    const isStick = !isXboxStyle && !isAlphaYoke;

    this.activeStickLabel = shortenGamepadName(gp.id);

    const pitchSign = this.invertPitch ? -1 : 1;
    let roll = 0;
    let pitch = 0;
    let yaw = 0;
    let gpTrimDir = 0;
    let gpFlapDown = false;
    let gpFlapUp = false;
    let stickThrottle: number | null = null;

    if (isStick) {
      const s = sampleFlightStick(gp);
      roll = applyFlightExpo(applyDeadzone(s.roll, 0.055));
      // Pulling flight stick back (+1 on Y axis) pitches nose UP (invertible with I / Btn 9)
      pitch = applyFlightExpo(applyDeadzone(s.pitch, 0.055)) * pitchSign;
      yaw = applyFlightExpo(applyDeadzone(s.yaw, 0.1));
      stickThrottle = s.throttle;

      // POV Hat Switch: Up/Down = Elevator Trim, Left/Right = Cockpit Free-Look
      if (s.hatY !== 0) gpTrimDir += s.hatY;
      this.pilotFreeLookX = moveToward(this.pilotFreeLookX, s.hatX * 0.85, dt * 5.5);
      this.pilotFreeLookY = moveToward(this.pilotFreeLookY, 0, dt * 5.5);

      // Logitech Extreme 3D Pro / Standard 12-button Flight Stick layout:
      // Btn 0 (Trigger) = Fire Guns
      // Btn 1 (Thumb #2) = Winch / Mine Defuse Interact
      // Btn 2 (Top-Left #3) = Flaps Up, Btn 3 (Top-Right #4) = Flaps Down
      // Btn 4 (Upper-Left #5) = Flight Assist Toggle (B)
      // Btn 5 (Upper-Right #6) = Cycle Camera (V)
      // Btn 6 (Base #7) = Hull Repair (R)
      // Btn 7 (Base #8) = Reset Trim (H)
      // Btn 8 (Base #9) = Invert Pitch Toggle (I)
      // Btn 9 (Base #10) = Pause / Dispatch (Esc)
      // Btn 10 / 11 (Base #11 / #12) = Trim Down / Trim Up
      this.pilotStickFire = Boolean(gp.buttons[0]?.pressed);
      this.pilotStickInteract = Boolean(gp.buttons[1]?.pressed);
      gpFlapUp = Boolean(gp.buttons[2]?.pressed);
      gpFlapDown = Boolean(gp.buttons[3]?.pressed);

      const assistBtn = Boolean(gp.buttons[4]?.pressed);
      if (assistBtn && !this.prevStickAssist) this.approachAssist = !this.approachAssist;
      this.prevStickAssist = assistBtn;

      const camBtn = Boolean(gp.buttons[5]?.pressed);
      if (camBtn && !this.prevStickCam) this.onToggleCamera?.();
      this.prevStickCam = camBtn;

      this.pilotStickRepair = Boolean(gp.buttons[6]?.pressed);

      const trimResetBtn = Boolean(gp.buttons[7]?.pressed);
      if (trimResetBtn && !this.prevStickTrimReset) this.trimPitch = 0;
      this.prevStickTrimReset = trimResetBtn;

      const invertBtn = Boolean(gp.buttons[8]?.pressed);
      if (invertBtn && !this.prevStickInvert) this.invertPitch = !this.invertPitch;
      this.prevStickInvert = invertBtn;

      const pauseBtn = Boolean(gp.buttons[9]?.pressed);
      if (pauseBtn && !this.prevStickPause) this.onPauseToggle?.();
      this.prevStickPause = pauseBtn;

      if (gp.buttons[10]?.pressed) gpTrimDir -= 1;
      if (gp.buttons[11]?.pressed) gpTrimDir += 1;
      this.pilotStickFlare = false;
    } else {
      // Xbox Controller or Honeycomb Alpha Yoke
      this.pilotStickFire = false;
      this.pilotStickInteract = false;
      this.pilotStickRepair = false;
      this.pilotStickFlare = false;
      this.pilotFreeLookX = 0;
      this.pilotFreeLookY = 0;

      roll = applyFlightExpo(applyDeadzone(gp.axes[0] ?? 0, 0.06));
      pitch = applyFlightExpo(applyDeadzone(gp.axes[1] ?? 0, 0.06)) * pitchSign;
      yaw = applyFlightExpo(applyDeadzone(gp.axes[2] ?? 0, 0.12));
      if (gp.buttons[4]?.pressed) yaw -= 0.72;
      if (gp.buttons[5]?.pressed) yaw += 0.72;
      yaw = clamp(yaw, -1, 1);

      if (isXboxStyle) {
        this.padGround=!!gp.buttons[0]?.pressed;
        const assist=!!gp.buttons[1]?.pressed;
        if(assist && !this.prevStickAssist)this.approachAssist=!this.approachAssist;
        this.prevStickAssist=assist;
        if (gp.buttons[12]?.pressed) gpTrimDir += 1;
        if (gp.buttons[13]?.pressed) gpTrimDir -= 1;
        gpFlapDown = Boolean(gp.buttons[15]?.pressed);
        gpFlapUp = Boolean(gp.buttons[14]?.pressed);
        const camBtn = Boolean(gp.buttons[3]?.pressed); // Y button cycles camera
        if (camBtn && !this.prevStickCam) this.onToggleCamera?.();
        this.prevStickCam = camBtn;
      } else if (isAlphaYoke) {
        if (gp.buttons[6]?.pressed) gpTrimDir -= 1;
        if (gp.buttons[7]?.pressed) gpTrimDir += 1;
      }
    }

    // Check Honeycomb Bravo flap toggle switch & trim wheel if connected
    const bravo = this.findThrottleQuadrant();
    if (bravo) {
      if (bravo.buttons[14]?.pressed) gpFlapDown = true;
      if (bravo.buttons[15]?.pressed) gpFlapUp = true;
      if (bravo.buttons[21]?.pressed) gpTrimDir += 1;
      if (bravo.buttons[22]?.pressed) gpTrimDir -= 1;
    }

    if (gpFlapDown && !this.prevGpFlapDown) this.stepFlaps(1);
    if (gpFlapUp && !this.prevGpFlapUp) this.stepFlaps(-1);
    this.prevGpFlapDown = gpFlapDown;
    this.prevGpFlapUp = gpFlapUp;

    this.updateContinuousTrim(dt, gpTrimDir);

    // Allow keyboard Shift/Ctrl throttle adjustment even while flying on joystick
    let kbThrottleDelta = 0;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Equal')) kbThrottleDelta += 1;
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('Minus')) kbThrottleDelta -= 1;
    if (kbThrottleDelta !== 0) {
      this.sliderActive = false;
    }

    const flaps = this.getFlaps();
    const trimPitch = this.trimPitch;

    const bravoThrottle = this.findThrottleQuadrantAxis();
    if (bravoThrottle !== null) {
      return {
        pitch,
        roll,
        yaw,
        throttle: bravoThrottle,
        throttleDelta: 0,
        useAbsoluteThrottle: true,
        flaps,
        trimPitch,
      };
    }

    if (isXboxStyle) {
      const rt = gp.buttons[7]?.value ?? 0;
      const lt = gp.buttons[6]?.value ?? 0;
      return {
        pitch,
        roll,
        yaw,
        throttle: 0.6,
        throttleDelta: rt - lt + kbThrottleDelta,
        useAbsoluteThrottle: false,
        flaps,
        trimPitch,
      };
    }

    if (stickThrottle !== null && !isAlphaYoke) {
      // Re-engage physical throttle slider as soon as the pilot moves it (>3% travel)
      if (this.lastSliderValue === null) {
        this.lastSliderValue = stickThrottle;
        // On initial spawn, only latch absolute slider immediately if not sitting dead-zero on desk;
        // once moved even slightly, absolute slider takes over smoothly!
        this.sliderActive = stickThrottle > 0.12;
      } else if (Math.abs(stickThrottle - this.lastSliderValue) > 0.03) {
        this.sliderActive = true;
        this.lastSliderValue = stickThrottle;
      }

      if (this.sliderActive) {
        return {
          pitch,
          roll,
          yaw,
          throttle: stickThrottle,
          throttleDelta: 0,
          useAbsoluteThrottle: true,
          flaps,
          trimPitch,
        };
      }
      return {
        pitch,
        roll,
        yaw,
        throttle: 0.65,
        throttleDelta: kbThrottleDelta,
        useAbsoluteThrottle: false,
        flaps,
        trimPitch,
      };
    }

    // Honeycomb Alpha Yoke without Bravo: use yoke buttons or keyboard Shift/Ctrl for throttle
    let throttleDelta = kbThrottleDelta;
    if (gp.buttons[0]?.pressed) throttleDelta += 1;
    if (gp.buttons[1]?.pressed) throttleDelta -= 1;

    return {
      pitch,
      roll,
      yaw,
      throttle: 0.65,
      throttleDelta,
      useAbsoluteThrottle: false,
      flaps,
      trimPitch,
    };
  }

  public getPilotInput(seat: SeatConfig, isActiveKeyboardRole: boolean): PilotInput | null {
    this.padGround=false;
    if (seat.control === 'ai') {
      this.pilotStickFire = false;
      this.pilotStickInteract = false;
      this.pilotStickRepair = false;
      this.activeStickLabel = null;
      return null;
    }

    const now = performance.now();
    const dt = clamp((now - this.lastPilotPollTs) / 1000, 0.001, 0.05);
    this.lastPilotPollTs = now;

    if(this.mode==='gamepad'){
      const pad=standardPad();
      if(pad)return this.readGamepadPilotInput(pad,dt);
    }
    if (this.mode==='auto' && seat.control === 'gamepad') {
      const gp = this.getGamepadByIndex(seat.gamepadIndex) ?? this.findPrimaryFlightStick();
      if (gp) {
        return this.readGamepadPilotInput(gp, dt);
      }
    }

    // Seamless Plug-and-Play Hybrid: if Pilot is on keyboard, automatically fly with a plugged-in
    // USB flight stick (e.g. Logitech Extreme 3D Pro) whenever keyboard flight keys aren't held!
    const autoStick = this.mode==='auto' ? (this.findPrimaryFlightStick() ?? standardPad()) : null;
    if (autoStick && !this.hasActiveKeyboardFlightInput()) {
      return this.readGamepadPilotInput(autoStick, dt);
    }

    this.pilotStickFire = false;
    this.pilotStickInteract = false;
    this.pilotStickRepair = false;
    this.pilotStickFlare = false;
    this.pilotFreeLookX = 0;
    this.pilotFreeLookY = 0;
    this.activeStickLabel = null;

    this.prevStickCam=this.prevStickAssist=this.prevGpFlapUp=this.prevGpFlapDown=false;
    // Keyboard control with IL-2 style smooth ramp-in / ramp-out so flight feels weighty & precise
    let rawPitch = 0;
    let rawRoll = 0;
    let rawYaw = 0;
    let throttleDelta = 0;

    if (isActiveKeyboardRole || seat.control === 'keyboard') {
      const pitchSign = this.invertPitch ? -1 : 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) rawPitch += 1 * pitchSign;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) rawPitch -= 1 * pitchSign;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rawRoll += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rawRoll -= 1;
      if (this.keys.has('KeyE')) rawYaw += 1;
      if (this.keys.has('KeyQ')) rawYaw -= 1;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Equal')) throttleDelta += 1;
      if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('Minus')) throttleDelta -= 1;
    }

    this.updateContinuousTrim(dt);

    const pitchRate = rawPitch !== 0 ? 7.8 : 11;
    const rollRate = rawRoll !== 0 ? 9 : 12;
    const yawRate = rawYaw !== 0 ? 6 : 9;

    this.kbPitch = moveToward(this.kbPitch, rawPitch, dt * pitchRate);
    this.kbRoll = moveToward(this.kbRoll, rawRoll, dt * rollRate);
    this.kbYaw = moveToward(this.kbYaw, rawYaw, dt * yawRate);

    return {
      pitch: this.kbPitch,
      roll: this.kbRoll,
      yaw: this.kbYaw,
      throttle: 0.65,
      throttleDelta,
      useAbsoluteThrottle: false,
      flaps: this.getFlaps(),
      trimPitch: this.trimPitch,
    };
  }

  public getGunnerInput(seat: SeatConfig): GunnerInput | null {
    if (seat.control === 'ai') return null;

    if (seat.control === 'gamepad') {
      const gp = this.getGamepadByIndex(seat.gamepadIndex);
      if (!gp) return { aimX: 0, aimY: 0, fire: false, altFire: false };
      const isStick = isFlightControllerId(gp.id);
      const hasRightStick = !isStick && gp.axes.length >= 4 && (Math.abs(gp.axes[2]) > 0.12 || Math.abs(gp.axes[3]) > 0.12);
      const aimX = applyDeadzone(hasRightStick ? gp.axes[2] : gp.axes[0] ?? 0, 0.1);
      const aimY = -applyDeadzone(hasRightStick ? gp.axes[3] : gp.axes[1] ?? 0, 0.1);
      const fire = Boolean(gp.buttons[7]?.pressed || gp.buttons[0]?.pressed || gp.buttons[5]?.pressed);
      const altFire = Boolean(gp.buttons[6]?.pressed || gp.buttons[1]?.pressed);
      return { aimX, aimY, fire, altFire };
    }

    // Mouse + Spacebar (+ pilot joystick trigger!)
    return {
      aimX: this.mouseNormX,
      aimY: this.mouseNormY,
      fire: this.mouseDownLeft || this.keys.has('Space') || this.pilotStickFire,
      altFire: this.mouseDownRight,
    };
  }

  public getOpsInput(seat: SeatConfig): OpsInput | null {
    if (seat.control === 'ai') return null;

    if (seat.control === 'gamepad') {
      const gp = this.getGamepadByIndex(seat.gamepadIndex);
      if (!gp) return { interact: false, repair: false, flare: false };
      return {
        interact: Boolean(gp.buttons[0]?.pressed || gp.buttons[1]?.pressed || gp.buttons[2]?.pressed || gp.buttons[7]?.pressed),
        repair: Boolean(gp.buttons[3]?.pressed || gp.buttons[4]?.pressed || gp.buttons[6]?.pressed),
        flare: Boolean(gp.buttons[5]?.pressed),
      };
    }

    return {
      interact: this.keys.has('KeyF') || this.keys.has('Enter') || this.pilotStickInteract,
      repair: this.keys.has('KeyR') || this.pilotStickRepair,
      flare: this.keys.has('KeyG') || this.pilotStickFlare,
    };
  }
}
