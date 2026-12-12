import {
  ConnectedGamepadInfo,
  CrewRole,
  GunnerInput,
  OpsInput,
  PilotInput,
  SeatConfig,
} from '../types';

function applyDeadzone(value: number, dz = 0.1): number {
  if (Math.abs(value) < dz) return 0;
  return ((Math.abs(value) - dz) / (1 - dz)) * Math.sign(value);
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

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    this.keys.add(e.code);
    if (e.code === 'KeyV') this.onToggleCamera?.();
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
    if (e.code === 'Escape') this.onPauseToggle?.();
    if (e.code === 'KeyM') this.onMuteToggle?.();
    if (e.code === 'KeyI') this.invertPitch = !this.invertPitch;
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

  private findThrottleQuadrantAxis(): number | null {
    // If a separate Honeycomb Bravo Throttle Quadrant is plugged in, read its first lever axis automatically!
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      const lower = gp.id.toLowerCase();
      if (lower.includes('bravo') || lower.includes('throttle')) {
        if (gp.axes.length > 0) {
          // Typically -1 is full forward or +1 is full forward; normalize 1..-1 -> 0..1
          return Math.max(0, Math.min(1, (1 - gp.axes[0]) * 0.5));
        }
      }
    }
    return null;
  }

  public getPilotInput(seat: SeatConfig, isActiveKeyboardRole: boolean): PilotInput | null {
    if (seat.control === 'ai') return null;

    if (seat.control === 'gamepad') {
      const gp = this.getGamepadByIndex(seat.gamepadIndex);
      if (!gp) {
        return { pitch: 0, roll: 0, yaw: 0, throttle: 0.6, throttleDelta: 0, useAbsoluteThrottle: false };
      }

      const roll = applyDeadzone(gp.axes[0] ?? 0, 0.08);
      // Pulling yoke/stick back (+1 on standard gamepad Y) pitches nose UP (invertable with I)
      const pitchSign = this.invertPitch ? -1 : 1;
      const pitch = applyDeadzone(gp.axes[1] ?? 0, 0.08) * pitchSign;
      // Rudder / yaw on axis 2 or bumpers
      let yaw = applyDeadzone(gp.axes[2] ?? 0, 0.14);
      if (gp.buttons[4]?.pressed) yaw -= 0.7;
      if (gp.buttons[5]?.pressed) yaw += 0.7;

      const bravoThrottle = this.findThrottleQuadrantAxis();
      if (bravoThrottle !== null) {
        return { pitch, roll, yaw, throttle: bravoThrottle, throttleDelta: 0, useAbsoluteThrottle: true };
      }

      // Check flight stick throttle axis (axis 3 on many sticks) vs Xbox triggers (buttons 6 & 7)
      const lower = gp.id.toLowerCase();
      const isXboxStyle = lower.includes('xbox') || lower.includes('xinput') || gp.mapping === 'standard';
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
        };
      }

      // Flight stick / yoke with built-in throttle slider on axis 2 or 3
      const sliderAxis = gp.axes.length > 3 ? gp.axes[3] : gp.axes.length > 2 ? gp.axes[2] : null;
      if (sliderAxis !== null && !lower.includes('alpha')) {
        const throttle = Math.max(0, Math.min(1, (1 - sliderAxis) * 0.5));
        return { pitch, roll, yaw: 0, throttle, throttleDelta: 0, useAbsoluteThrottle: true };
      }

      // Honeycomb Alpha Yoke without Bravo: use yoke buttons or keyboard Shift/Ctrl for throttle
      let throttleDelta = 0;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || gp.buttons[0]?.pressed) throttleDelta += 1;
      if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || gp.buttons[1]?.pressed) throttleDelta -= 1;

      return { pitch, roll, yaw, throttle: 0.65, throttleDelta, useAbsoluteThrottle: false };
    }

    // Keyboard control (works always if seat is keyboard, plus arrow keys even when another seat shares keyboard)
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    let throttleDelta = 0;

    if (isActiveKeyboardRole || seat.control === 'keyboard') {
      const pitchSign = this.invertPitch ? -1 : 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pitch += 1 * pitchSign;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pitch -= 1 * pitchSign;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) roll += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) roll -= 1;
      if (this.keys.has('KeyE')) yaw += 0.85;
      if (this.keys.has('KeyQ')) yaw -= 0.85;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Equal')) throttleDelta += 1;
      if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('Minus')) throttleDelta -= 1;
    }

    return { pitch, roll, yaw, throttle: 0.65, throttleDelta, useAbsoluteThrottle: false };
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
