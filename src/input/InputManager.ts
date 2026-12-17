import {viewport} from '../ui/Viewport.ts';
import {
  connectedDrivers,
  pads as availablePads,
  isStandard,
  standardPad,
  type PilotMode,
} from './Devices.ts';
import {
  decodePovHat,
  formatControllerTelemetry,
  identifyController,
  isFlightControllerId,
  isLogitechExtreme3D,
  sampleBravoLevers,
  sampleFlightStick,
  sampleRudderPedals,
  summarizeFlightRig,
  type ControllerProfile,
  type FlightStickSample,
} from './ControllerDrivers.ts';
import type {
  ConnectedGamepadInfo,
  CrewRole,
  GunnerInput,
  OpsInput,
  PilotInput,
  SeatConfig,
} from '../types.ts';

export { isFlightControllerId, isLogitechExtreme3D, sampleFlightStick, type FlightStickSample };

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

function computeBrakeDepression(raw: number | null, rest: number | null): number {
  if (raw === null || rest === null) return 0;
  if (Math.abs(rest) < 0.25) return clamp(Math.abs(raw - rest), 0, 1);
  if (rest >= 0.25) return clamp((rest - raw) / (rest + 1), 0, 1);
  return clamp((raw - rest) / (1 - rest), 0, 1);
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

  // Honeycomb Bravo multi-lever & switch state
  private bravoDeviceKey = '';
  private bravoRestLevers: (number | null)[] = [null, null, null, null, null, null];
  private bravoActiveLevers: boolean[] = [false, false, false, false, false, false];
  private bravoFlapRest: number | null = null;
  private bravoFlapLeverActive = false;
  private prevBravoAssist = false;
  private prevBravoGearDown = false;
  private prevBravoFlapDown = false;
  private prevBravoFlapUp = false;

  // Rudder pedals & auto-calibrating toe brakes
  private pedalDeviceKey = '';
  private pedalBaselineL: number | null = null;
  private pedalBaselineR: number | null = null;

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
    this.bravoDeviceKey = '';
    this.bravoRestLevers = [null, null, null, null, null, null];
    this.bravoActiveLevers = [false, false, false, false, false, false];
    this.bravoFlapRest = null;
    this.bravoFlapLeverActive = false;
    this.prevBravoAssist = false;
    this.prevBravoGearDown = false;
    this.prevBravoFlapDown = false;
    this.prevBravoFlapUp = false;
    this.pedalDeviceKey = '';
    this.pedalBaselineL = null;
    this.pedalBaselineR = null;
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
    const list: ConnectedGamepadInfo[] = [];
    for (const { pad: gp, profile } of connectedDrivers()) {
      let pressed = 0;
      for (let b = 0; b < gp.buttons.length; b++) {
        if (gp.buttons[b]?.pressed) pressed++;
      }
      list.push({
        index: gp.index,
        id: gp.id,
        shortName: profile.shortName,
        axes: Array.from(gp.axes).slice(0, 10).map((a) => Number(a.toFixed(2))),
        buttonsPressed: pressed,
        isFlightYoke: profile.isFlightHardware,
        standard: isStandard(gp),
        driverId: profile.id,
        deviceRole: profile.role,
        telemetryText: formatControllerTelemetry(gp, profile),
        controlsHint: profile.controlsHint,
      });
    }
    return list;
  }

  private getGamepadByIndex(idx: number): Gamepad | null {
    if (idx < 0) return null;
    const pads = availablePads();
    return pads[idx] ?? null;
  }

  /**
   * Finds the primary plugged-in flight stick or yoke (Honeycomb Alpha, Logitech Extreme 3D Pro,
   * Thrustmaster, VKB, etc.) excluding standalone throttle quadrants and rudder pedals.
   */
  public findPrimaryFlightStick(): Gamepad | null {
    let fallback: Gamepad | null = null;
    for (const { pad: gp, profile } of connectedDrivers()) {
      if (profile.role !== 'yoke' && profile.role !== 'stick') continue;
      if (profile.id === 'honeycomb_alpha' || profile.id === 'logitech_e3d') return gp;
      if (!fallback || profile.role === 'yoke') fallback = gp;
    }
    return fallback;
  }

  private findThrottleQuadrant(): { pad: Gamepad; profile: ControllerProfile } | null {
    for (const entry of connectedDrivers()) {
      if (entry.profile.role === 'throttle') {
        return { pad: entry.pad, profile: entry.profile };
      }
    }
    return null;
  }

  private findRudderPedals(): { pad: Gamepad; profile: ControllerProfile } | null {
    for (const entry of connectedDrivers()) {
      if (entry.profile.role === 'pedals') {
        return { pad: entry.pad, profile: entry.profile };
      }
    }
    return null;
  }

  private readBravoControls(
    kbThrottleDelta: number
  ): {
    throttle: number | null;
    diffYaw: number;
    trimDir: number;
    flapUp: boolean;
    flapDown: boolean;
    label: string;
  } | null {
    const found = this.findThrottleQuadrant();
    if (!found) return null;
    const { pad: bravo, profile } = found;
    const key = `${bravo.index}:${bravo.id}`;
    if (this.bravoDeviceKey !== key) {
      this.bravoDeviceKey = key;
      this.bravoRestLevers = [null, null, null, null, null, null];
      this.bravoActiveLevers = [false, false, false, false, false, false];
      this.bravoFlapRest = null;
      this.bravoFlapLeverActive = false;
      this.prevBravoAssist = Boolean(bravo.buttons[7]?.pressed);
      this.prevBravoGearDown = Boolean(bravo.buttons[31]?.pressed);
    }

    if (kbThrottleDelta !== 0) {
      this.bravoActiveLevers = [false, false, false, false, false, false];
      const s = sampleBravoLevers(bravo);
      this.bravoRestLevers = [s.lever1, s.lever2, s.lever3, s.lever4, s.lever5, s.lever6];
    }

    if (profile.id !== 'honeycomb_bravo') {
      const raw = bravo.axes[2] ?? bravo.axes[0];
      const val = raw !== undefined ? clamp((1 - raw) * 0.5, 0, 1) : null;
      if (val !== null) {
        if (this.bravoRestLevers[0] === null) this.bravoRestLevers[0] = val;
        else if (Math.abs(val - this.bravoRestLevers[0]) > 0.03) this.bravoActiveLevers[0] = true;
      }
      return {
        throttle: this.bravoActiveLevers[0] ? val : null,
        diffYaw: 0,
        trimDir: 0,
        flapUp: Boolean(bravo.buttons[15]?.pressed),
        flapDown: Boolean(bravo.buttons[14]?.pressed),
        label: profile.shortName,
      };
    }

    const sample = sampleBravoLevers(bravo);
    const levers = [sample.lever1, sample.lever2, sample.lever3, sample.lever4, sample.lever5, sample.lever6];
    for (let i = 0; i < 6; i++) {
      const v = levers[i];
      if (v === null) continue;
      if (this.bravoRestLevers[i] === null) {
        this.bravoRestLevers[i] = v;
      } else if (Math.abs(v - this.bravoRestLevers[i]!) > 0.03) {
        this.bravoActiveLevers[i] = true;
      }
    }

    // Throttle calculation: twin-lever (L2+L3) averages thrust + differential yaw; else active single lever
    let throttle: number | null = null;
    let diffYaw = 0;
    const t1Active = this.bravoActiveLevers[1] && sample.lever2 !== null;
    const t2Active = this.bravoActiveLevers[2] && sample.lever3 !== null;
    const l1Active = this.bravoActiveLevers[0] && sample.lever1 !== null;
    if (t1Active && t2Active) {
      throttle = 0.5 * (sample.lever2! + sample.lever3!);
      diffYaw = clamp((sample.lever2! - sample.lever3!) * 0.18, -0.18, 0.18);
    } else if (t1Active) {
      throttle = sample.lever2!;
    } else if (l1Active) {
      throttle = sample.lever1!;
    } else if (t2Active) {
      throttle = sample.lever3!;
    }

    // Lever 6 (axes[2]) analog 3-stage flaps once moved > 6% from rest
    if (sample.lever6 !== null) {
      if (this.bravoFlapRest === null) this.bravoFlapRest = sample.lever6;
      else if (Math.abs(sample.lever6 - this.bravoFlapRest) > 0.06) this.bravoFlapLeverActive = true;
      if (this.bravoFlapLeverActive) {
        // Forward (1.0) = Flaps Up (0), Middle = 50%, Aft (0.0) = Landing (100%)
        this.setFlaps(1 - sample.lever6);
      }
    }

    // Physical Flap Rocker, Trim Wheel, AP Button, TO/GA Red Button, Gear Lever
    const flapDown = Boolean(bravo.buttons[14]?.pressed);
    const flapUp = Boolean(bravo.buttons[15]?.pressed);
    if (flapDown && !this.prevBravoFlapDown) {
      this.bravoFlapLeverActive = false;
      this.stepFlaps(1);
    }
    if (flapUp && !this.prevBravoFlapUp) {
      this.bravoFlapLeverActive = false;
      this.stepFlaps(-1);
    }
    this.prevBravoFlapDown = flapDown;
    this.prevBravoFlapUp = flapUp;

    let trimDir = 0;
    if (bravo.buttons[21]?.pressed) trimDir -= 1; // Nose Down
    if (bravo.buttons[22]?.pressed) trimDir += 1; // Nose Up

    const assistBtn = Boolean(bravo.buttons[7]?.pressed);
    if (assistBtn && !this.prevBravoAssist) this.approachAssist = !this.approachAssist;
    this.prevBravoAssist = assistBtn;

    if (bravo.buttons[28]?.pressed) this.pilotStickInteract = true;

    const gearDown = Boolean(bravo.buttons[31]?.pressed);
    if (gearDown !== this.prevBravoGearDown) this.padGround = true;
    this.prevBravoGearDown = gearDown;

    return { throttle, diffYaw, trimDir, flapUp: false, flapDown: false, label: 'Bravo' };
  }

  private readPedalControls(): { yaw: number | null; diffBrakeYaw: number; braking: boolean; label: string } | null {
    const found = this.findRudderPedals();
    if (!found) return null;
    const { pad, profile } = found;
    const key = `${pad.index}:${pad.id}`;
    const sample = sampleRudderPedals(pad, profile);
    if (this.pedalDeviceKey !== key) {
      this.pedalDeviceKey = key;
      this.pedalBaselineL = sample.leftBrakeRaw;
      this.pedalBaselineR = sample.rightBrakeRaw;
    } else {
      if (this.pedalBaselineL === null && sample.leftBrakeRaw !== null) this.pedalBaselineL = sample.leftBrakeRaw;
      if (this.pedalBaselineR === null && sample.rightBrakeRaw !== null) this.pedalBaselineR = sample.rightBrakeRaw;
    }

    const yawRaw = applyDeadzone(sample.rudder, 0.06);
    const yaw = yawRaw !== 0 ? applyFlightExpo(yawRaw) : null;

    const leftBrake = computeBrakeDepression(sample.leftBrakeRaw, this.pedalBaselineL);
    const rightBrake = computeBrakeDepression(sample.rightBrakeRaw, this.pedalBaselineR);
    const braking = leftBrake > 0.28 || rightBrake > 0.28;
    const diffBrakeYaw = leftBrake > 0.08 || rightBrake > 0.08
      ? clamp((rightBrake - leftBrake) * 0.35, -0.35, 0.35)
      : 0;

    return { yaw, diffBrakeYaw, braking, label: profile.id === 'honeycomb_charlie' ? 'Charlie' : profile.shortName };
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
    const profile = identifyController(gp);
    const isXboxStyle = profile.role === 'gamepad';
    const isYoke = profile.role === 'yoke';
    const isStick = profile.role === 'stick';

    const pitchSign = this.invertPitch ? -1 : 1;
    let roll = 0;
    let pitch = 0;
    let yaw = 0;
    let gpTrimDir = 0;
    let gpFlapDown = false;
    let gpFlapUp = false;
    let stickThrottle: number | null = null;

    this.pilotStickFire = false;
    this.pilotStickInteract = false;
    this.pilotStickRepair = false;
    this.pilotStickFlare = false;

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
    } else if (isYoke) {
      roll = applyFlightExpo(applyDeadzone(gp.axes[0] ?? 0, 0.055));
      pitch = applyFlightExpo(applyDeadzone(gp.axes[1] ?? 0, 0.055)) * pitchSign;

      // Keyboard Q/E yaw fallback if flying yoke without pedals
      if (this.keys.has('KeyE')) yaw += 1;
      if (this.keys.has('KeyQ')) yaw -= 1;

      const hatRaw = gp.axes.length > 9 ? gp.axes[9] : gp.axes.length === 3 ? gp.axes[2] : undefined;
      const hat = decodePovHat(hatRaw);
      if (hat.y !== 0) gpTrimDir += hat.y;
      this.pilotFreeLookX = moveToward(this.pilotFreeLookX, hat.x * 0.85, dt * 5.5);
      this.pilotFreeLookY = moveToward(this.pilotFreeLookY, 0, dt * 5.5);

      // Honeycomb Alpha (VID_294B PID_1900) & Yoke button bindings
      this.pilotStickFire = Boolean(gp.buttons[0]?.pressed);

      const assistBtn = Boolean(gp.buttons[1]?.pressed);
      if (assistBtn && !this.prevStickAssist) this.approachAssist = !this.approachAssist;
      this.prevStickAssist = assistBtn;

      const camBtn = Boolean(gp.buttons[2]?.pressed);
      if (camBtn && !this.prevStickCam) this.onToggleCamera?.();
      this.prevStickCam = camBtn;

      this.pilotStickInteract = Boolean(gp.buttons[3]?.pressed);

      if (profile.id === 'honeycomb_alpha') {
        if (gp.buttons[4]?.pressed || gp.buttons[6]?.pressed) gpTrimDir -= 1;
        if (gp.buttons[5]?.pressed || gp.buttons[7]?.pressed) gpTrimDir += 1;
        const trimResetBtn = Boolean(gp.buttons[8]?.pressed);
        if (trimResetBtn && !this.prevStickTrimReset) this.trimPitch = 0;
        this.prevStickTrimReset = trimResetBtn;
        gpFlapUp = Boolean(gp.buttons[9]?.pressed);
        gpFlapDown = Boolean(gp.buttons[10]?.pressed);
        this.pilotStickRepair = Boolean(gp.buttons[11]?.pressed);
        if (gp.buttons[34]?.pressed) this.padGround = true;
      } else {
        if (gp.buttons[6]?.pressed) gpTrimDir -= 1;
        if (gp.buttons[7]?.pressed) gpTrimDir += 1;
      }
    } else {
      // Xbox / PlayStation / Standard Gamepad
      roll = applyFlightExpo(applyDeadzone(gp.axes[0] ?? 0, 0.06));
      pitch = applyFlightExpo(applyDeadzone(gp.axes[1] ?? 0, 0.06)) * pitchSign;
      yaw = applyFlightExpo(applyDeadzone(gp.axes[2] ?? 0, 0.12));
      if (gp.buttons[4]?.pressed) yaw -= 0.72;
      if (gp.buttons[5]?.pressed) yaw += 0.72;
      yaw = clamp(yaw, -1, 1);

      this.pilotFreeLookX = 0;
      this.pilotFreeLookY = moveToward(this.pilotFreeLookY, applyDeadzone(gp.axes[3] ?? 0, 0.18) * -0.55, dt * 5.5);

      this.padGround = Boolean(gp.buttons[0]?.pressed);
      this.pilotStickInteract = Boolean(gp.buttons[0]?.pressed);
      this.pilotStickFire = Boolean(gp.buttons[2]?.pressed);
      this.pilotStickRepair = Boolean(gp.buttons[8]?.pressed);

      const assist = Boolean(gp.buttons[1]?.pressed);
      if (assist && !this.prevStickAssist) this.approachAssist = !this.approachAssist;
      this.prevStickAssist = assist;

      const camBtn = Boolean(gp.buttons[3]?.pressed); // Y button cycles camera
      if (camBtn && !this.prevStickCam) this.onToggleCamera?.();
      this.prevStickCam = camBtn;

      const pauseBtn = Boolean(gp.buttons[9]?.pressed);
      if (pauseBtn && !this.prevStickPause) this.onPauseToggle?.();
      this.prevStickPause = pauseBtn;

      const trimResetBtn = Boolean(gp.buttons[10]?.pressed);
      if (trimResetBtn && !this.prevStickTrimReset) this.trimPitch = 0;
      this.prevStickTrimReset = trimResetBtn;

      if (gp.buttons[12]?.pressed) gpTrimDir += 1;
      if (gp.buttons[13]?.pressed) gpTrimDir -= 1;
      gpFlapDown = Boolean(gp.buttons[15]?.pressed);
      gpFlapUp = Boolean(gp.buttons[14]?.pressed);
    }

    if (gpFlapDown && !this.prevGpFlapDown) this.stepFlaps(1);
    if (gpFlapUp && !this.prevGpFlapUp) this.stepFlaps(-1);
    this.prevGpFlapDown = gpFlapDown;
    this.prevGpFlapUp = gpFlapUp;

    // Allow keyboard Shift/Ctrl throttle adjustment even while flying on joystick
    let kbThrottleDelta = 0;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Equal')) kbThrottleDelta += 1;
    if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('Minus')) kbThrottleDelta -= 1;
    if (kbThrottleDelta !== 0) {
      this.sliderActive = false;
    }

    // Fuse Honeycomb Bravo Throttle Quadrant & Honeycomb Charlie Rudder Pedals
    const bravo = this.readBravoControls(kbThrottleDelta);
    if (bravo) {
      gpTrimDir += bravo.trimDir;
      if (bravo.diffYaw !== 0) yaw = clamp(yaw + bravo.diffYaw, -1, 1);
    }

    const pedals = this.readPedalControls();
    if (pedals) {
      if (pedals.yaw !== null && Math.abs(pedals.yaw) > 0.04) {
        yaw = clamp(pedals.yaw + (bravo?.diffYaw ?? 0), -1, 1);
      }
      if (pedals.diffBrakeYaw !== 0) {
        yaw = clamp(yaw + pedals.diffBrakeYaw, -1, 1);
      }
      if (pedals.braking) {
        this.padGround = true;
      }
    }

    this.updateContinuousTrim(dt, gpTrimDir);

    const rig = summarizeFlightRig(this.getConnectedGamepads());
    this.activeStickLabel =
      rig.primary && (rig.throttle || rig.pedals)
        ? [
            profile.id === 'honeycomb_alpha' ? 'ALPHA' : profile.shortName.toUpperCase(),
            rig.throttle?.driverId === 'honeycomb_bravo' ? 'BRAVO' : rig.throttle?.shortName.toUpperCase(),
            rig.pedals?.driverId === 'honeycomb_charlie' ? 'CHARLIE' : rig.pedals?.shortName.toUpperCase(),
          ]
            .filter(Boolean)
            .join(' + ')
        : profile.shortName;

    const flaps = this.getFlaps();
    const trimPitch = this.trimPitch;

    if (bravo && bravo.throttle !== null) {
      return {
        pitch,
        roll,
        yaw,
        throttle: bravo.throttle,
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

    if (stickThrottle !== null && !isYoke) {
      // Re-engage physical throttle slider as soon as the pilot moves it (>3% travel)
      if (this.lastSliderValue === null) {
        this.lastSliderValue = stickThrottle;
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

    // Yoke without Bravo throttle: use keyboard Shift/Ctrl (or non-Alpha yoke buttons 0/1)
    let throttleDelta = kbThrottleDelta;
    if (profile.id !== 'honeycomb_alpha') {
      if (gp.buttons[0]?.pressed) throttleDelta += 1;
      if (gp.buttons[1]?.pressed) throttleDelta -= 1;
    }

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
    this.padGround = false;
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

    if (this.mode === 'gamepad') {
      const pad = this.findPrimaryFlightStick() ?? standardPad();
      if (pad) return this.readGamepadPilotInput(pad, dt);
    }
    if (this.mode === 'auto' && seat.control === 'gamepad') {
      const gp = this.getGamepadByIndex(seat.gamepadIndex) ?? this.findPrimaryFlightStick();
      if (gp) {
        return this.readGamepadPilotInput(gp, dt);
      }
    }

    // Seamless Plug-and-Play Hybrid: if Pilot is on keyboard, automatically fly with a plugged-in
    // USB flight yoke/stick or Xbox pad whenever keyboard flight keys aren't held!
    const autoStick = this.mode === 'auto' ? (this.findPrimaryFlightStick() ?? standardPad()) : null;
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

    this.prevStickCam = this.prevStickAssist = this.prevGpFlapUp = this.prevGpFlapDown = false;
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

    const pitchRate = rawPitch !== 0 ? 7.8 : 11;
    const rollRate = rawRoll !== 0 ? 9 : 12;
    const yawRate = rawYaw !== 0 ? 6 : 9;

    this.kbPitch = moveToward(this.kbPitch, rawPitch, dt * pitchRate);
    this.kbRoll = moveToward(this.kbRoll, rawRoll, dt * rollRate);
    this.kbYaw = moveToward(this.kbYaw, rawYaw, dt * yawRate);

    let kbYawOut = this.kbYaw;
    let extraTrim = 0;
    let kbThrottle = 0.65;
    let kbAbsThrottle = false;

    const bravo = this.readBravoControls(throttleDelta);
    if (bravo) {
      extraTrim += bravo.trimDir;
      if (bravo.diffYaw !== 0) kbYawOut = clamp(kbYawOut + bravo.diffYaw, -1, 1);
      if (bravo.throttle !== null) {
        kbThrottle = bravo.throttle;
        kbAbsThrottle = true;
      }
    }

    const pedals = this.readPedalControls();
    if (pedals) {
      if (pedals.yaw !== null && Math.abs(pedals.yaw) > 0.04) {
        kbYawOut = clamp(pedals.yaw + (bravo?.diffYaw ?? 0), -1, 1);
      }
      if (pedals.diffBrakeYaw !== 0) kbYawOut = clamp(kbYawOut + pedals.diffBrakeYaw, -1, 1);
      if (pedals.braking) this.padGround = true;
    }

    this.updateContinuousTrim(dt, extraTrim);

    return {
      pitch: this.kbPitch,
      roll: this.kbRoll,
      yaw: kbYawOut,
      throttle: kbThrottle,
      throttleDelta: kbAbsThrottle ? 0 : throttleDelta,
      useAbsoluteThrottle: kbAbsThrottle,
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
