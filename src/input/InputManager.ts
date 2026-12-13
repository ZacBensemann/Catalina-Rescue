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

function shortenGamepadName(id: string): string {
  const lower = id.toLowerCase();
  if (lower.includes('honeycomb') && lower.includes('alpha')) return 'Honeycomb Alpha Yoke';
  if (lower.includes('honeycomb') && lower.includes('bravo')) return 'Honeycomb Bravo Throttle';
  if (lower.includes('honeycomb')) return 'Honeycomb Flight Control';
  if (lower.includes('xbox')) return 'Xbox Controller';
  if (lower.includes('dualsense') || lower.includes('dualshock')) return 'PlayStation Controller';
  if (lower.includes('thrustmaster') || lower.includes('logitech') || lower.includes('saitek') || lower.includes('vkb')) {
    return id.split('(')[0].trim().slice(0, 28);
  }
  return id.split('(')[0].trim().slice(0, 26) || 'USB Gamepad';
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

  // Edge detection for gamepad flap buttons
  private prevGpFlapDown = false;
  private prevGpFlapUp = false;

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
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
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

  public setTrimPitch(value: number): void {
    this.trimPitch = clamp(value, -0.25, 0.25);
  }

  public setInvertPitch(v: boolean): void {
    this.invertPitch = v;
  }

  public resetControls(): void {
    this.flapStageIndex = 0;
    this.trimPitch = 0;
    this.kbPitch = 0;
    this.kbRoll = 0;
    this.kbYaw = 0;
  }

  private stepFlaps(delta: number): void {
    this.flapStageIndex = clamp(this.flapStageIndex + delta, 0, FLAP_STAGES.length - 1);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const isFirstPress = !this.keys.has(e.code);
    this.keys.add(e.code);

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
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    this.mouseNormX = (e.clientX / w) * 2 - 1;
    this.mouseNormY = -((e.clientY / h) * 2 - 1);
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
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const list: ConnectedGamepadInfo[] = [];
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      const lower = gp.id.toLowerCase();
      const isFlightYoke =
        lower.includes('honeycomb') ||
        lower.includes('yoke') ||
        lower.includes('throttle') ||
        lower.includes('flight') ||
        lower.includes('hotas') ||
        lower.includes('saitek') ||
        lower.includes('thrustmaster');
      let pressed = 0;
      for (let b = 0; b < gp.buttons.length; b++) {
        if (gp.buttons[b]?.pressed) pressed++;
      }
      list.push({
        index: gp.index,
        id: gp.id,
        shortName: shortenGamepadName(gp.id),
        axes: Array.from(gp.axes).slice(0, 6).map((a) => Number(a.toFixed(2))),
        buttonsPressed: pressed,
        isFlightYoke,
      });
    }
    return list;
  }

  private getGamepadByIndex(idx: number): Gamepad | null {
    if (idx < 0 || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    return pads[idx] ?? null;
  }

  private findThrottleQuadrant(): Gamepad | null {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      const lower = gp.id.toLowerCase();
      if (lower.includes('bravo') || lower.includes('throttle')) {
        return gp;
      }
    }
    return null;
  }

  private findThrottleQuadrantAxis(): number | null {
    const bravo = this.findThrottleQuadrant();
    if (bravo && bravo.axes.length > 0) {
      // Typically -1 is full forward or +1 is full aft; normalize 1..-1 -> 0..1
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

  public getPilotInput(seat: SeatConfig, isActiveKeyboardRole: boolean): PilotInput | null {
    if (seat.control === 'ai') return null;

    const now = performance.now();
    const dt = clamp((now - this.lastPilotPollTs) / 1000, 0.001, 0.05);
    this.lastPilotPollTs = now;

    if (seat.control === 'gamepad') {
      const gp = this.getGamepadByIndex(seat.gamepadIndex);
      if (!gp) {
        this.updateContinuousTrim(dt);
        return {
          pitch: 0,
          roll: 0,
          yaw: 0,
          throttle: 0.6,
          throttleDelta: 0,
          useAbsoluteThrottle: false,
          flaps: this.getFlaps(),
          trimPitch: this.trimPitch,
        };
      }

      const lower = gp.id.toLowerCase();
      const isXboxStyle = lower.includes('xbox') || lower.includes('xinput') || gp.mapping === 'standard';
      const isAlphaYoke = lower.includes('alpha') || lower.includes('yoke');

      // Apply deadzone + IL-2 Sturmovik non-linear expo curve on primary flight axes
      const roll = applyFlightExpo(applyDeadzone(gp.axes[0] ?? 0, 0.06));
      // Pulling yoke/stick back (+1 on standard gamepad Y) pitches nose UP (invertible with I)
      const pitchSign = this.invertPitch ? -1 : 1;
      const pitch = applyFlightExpo(applyDeadzone(gp.axes[1] ?? 0, 0.06)) * pitchSign;

      // Rudder / yaw on twist axis 2 or shoulder bumpers (with expo on analog axis)
      let yaw = applyFlightExpo(applyDeadzone(gp.axes[2] ?? 0, 0.12));
      if (gp.buttons[4]?.pressed) yaw -= 0.72;
      if (gp.buttons[5]?.pressed) yaw += 0.72;
      yaw = clamp(yaw, -1, 1);

      // Gamepad / Yoke / Bravo trim & flap controls
      let gpTrimDir = 0;
      let gpFlapDown = false;
      let gpFlapUp = false;

      if (isXboxStyle) {
        // D-pad Up/Down = Trim, D-pad Right/Left = Flaps extend/retract
        if (gp.buttons[12]?.pressed) gpTrimDir += 1;
        if (gp.buttons[13]?.pressed) gpTrimDir -= 1;
        gpFlapDown = Boolean(gp.buttons[15]?.pressed);
        gpFlapUp = Boolean(gp.buttons[14]?.pressed);
      } else if (isAlphaYoke) {
        // Honeycomb Alpha left-handle vertical trim rockers (buttons 4/5 or 6/7)
        if (gp.buttons[6]?.pressed) gpTrimDir -= 1;
        if (gp.buttons[7]?.pressed) gpTrimDir += 1;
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
          throttleDelta: rt - lt,
          useAbsoluteThrottle: false,
          flaps,
          trimPitch,
        };
      }

      // Flight stick with built-in throttle slider on axis 3 (or axis 2 if no twist rudder)
      const sliderAxis = gp.axes.length > 3 ? gp.axes[3] : gp.axes.length > 2 ? gp.axes[2] : null;
      if (sliderAxis !== null && !isAlphaYoke) {
        const throttle = clamp((1 - sliderAxis) * 0.5, 0, 1);
        return {
          pitch,
          roll,
          yaw: gp.axes.length > 3 ? yaw : 0,
          throttle,
          throttleDelta: 0,
          useAbsoluteThrottle: true,
          flaps,
          trimPitch,
        };
      }

      // Honeycomb Alpha Yoke without Bravo: use yoke buttons or keyboard Shift/Ctrl for throttle
      let throttleDelta = 0;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || gp.buttons[0]?.pressed) throttleDelta += 1;
      if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || gp.buttons[1]?.pressed) throttleDelta -= 1;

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
      if (this.keys.has('KeyE')) rawYaw += 0.9;
      if (this.keys.has('KeyQ')) rawYaw -= 0.9;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Equal')) throttleDelta += 1;
      if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('Minus')) throttleDelta -= 1;
    }

    this.updateContinuousTrim(dt);

    // Smooth axis ramp-in (~0.18s to full throw) and brisk self-centering (~0.12s back to neutral)
    const pitchRate = rawPitch !== 0 ? 5.6 : 8.0;
    const rollRate = rawRoll !== 0 ? 5.8 : 8.5;
    const yawRate = rawYaw !== 0 ? 5.2 : 7.5;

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
      // Right stick (axes 2, 3) on Xbox or main stick (axes 0, 1) on Joystick
      const hasRightStick = gp.axes.length >= 4 && (Math.abs(gp.axes[2]) > 0.12 || Math.abs(gp.axes[3]) > 0.12);
      const aimX = applyDeadzone(hasRightStick ? gp.axes[2] : gp.axes[0] ?? 0, 0.1);
      const aimY = -applyDeadzone(hasRightStick ? gp.axes[3] : gp.axes[1] ?? 0, 0.1);
      const fire = Boolean(gp.buttons[7]?.pressed || gp.buttons[0]?.pressed || gp.buttons[5]?.pressed);
      const altFire = Boolean(gp.buttons[6]?.pressed || gp.buttons[1]?.pressed);
      return { aimX, aimY, fire, altFire };
    }

    // Mouse + Spacebar
    return {
      aimX: this.mouseNormX,
      aimY: this.mouseNormY,
      fire: this.mouseDownLeft || this.keys.has('Space'),
      altFire: this.mouseDownRight,
    };
  }

  public getOpsInput(seat: SeatConfig): OpsInput | null {
    if (seat.control === 'ai') return null;

    if (seat.control === 'gamepad') {
      const gp = this.getGamepadByIndex(seat.gamepadIndex);
      if (!gp) return { interact: false, repair: false, flare: false };
      return {
        interact: Boolean(gp.buttons[0]?.pressed || gp.buttons[2]?.pressed || gp.buttons[7]?.pressed),
        repair: Boolean(gp.buttons[3]?.pressed || gp.buttons[4]?.pressed),
        flare: Boolean(gp.buttons[1]?.pressed || gp.buttons[5]?.pressed),
      };
    }

    return {
      interact: this.keys.has('KeyF') || this.keys.has('Enter'),
      repair: this.keys.has('KeyR'),
      flare: this.keys.has('KeyG'),
    };
  }
}
