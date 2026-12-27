import {viewport} from '../ui/Viewport.ts';
import {TALK_HOLD_MS,voicePad} from './VoicePad.ts';
import {menuButtonDown, menuDeviceRole} from './MenuPad.ts';
import {actionLabel,defaultButton,pilotPad} from './ActionLabels.ts';
import {
  connectedDrivers,
  pads as availablePads,
  isStandard,
  standardPad,
  type PilotMode,
} from './Devices.ts';
import {
  CONTROL_BINDINGS_EVENT,
  DEFAULT_KEYS,
  deviceKeyForGamepad,
  formatKeyCode,
  getEffectiveKey,
  loadControlBindings,
  type AxisAction,
  type ButtonAction,
  type ControlBindingsState,
  type KeyAction,
} from './ControlBindings.ts';
import {
  decodePovHat,
  formatControllerTelemetry,
  identifyController,
  isFlightControllerId,
  isLogitechExtreme3D,
  povHatAxisIndex,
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

function povHeld(raw: number | undefined): boolean {
  // Match MenuPad: zero-filled axes and out-of-range neutral are both centred.
  if (!raw) return false;
  const hat = decodePovHat(raw);
  return !!(hat.x || hat.y);
}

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
  private prevGearBtn = false;
  private gearTap?:{index:number;start:number};
  private onToggleGear?: (down?: boolean) => void;
  private onTargetLock?: () => void;
  private onCrewMark?: () => void;
  private onRecenterVR?: () => void;
  private canCrewMark?: () => boolean;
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
  private prevStickGear = false;
  private lastActiveStickIndex: number | null = null;
  private menuButtons = new Map<number, {id:string; mapping:string; held:Map<number,'menu'|'fire'>; povAxis?:number}>();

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

  // User-customizable keyboard, axis & button bindings (persisted in localStorage)
  public bindings: ControlBindingsState = loadControlBindings();
  private prevCustomBtn: Partial<Record<ButtonAction, boolean>> = {};
  private customBrakeBaselines: Partial<Record<'leftBrake' | 'rightBrake', { key: string; rest: number }>> = {};
  private waitingForCentre = new Set<AxisAction>();
  private handleBindingsChanged = (): void => {
    this.reloadBindings();
    this.releaseControls();
    if(typeof document==='undefined' || !document.querySelector?.('#control-remapper[open]'))return;
    // A captured button may now operate an engine, gear or another switch.
    // Require release even if the remapper closes with the button held.
    this.suppressMenuButtons(true);
    for(const action of ['pitch','roll','yaw'] as const){
      const binding=this.bindings.axes[action];
      if(!binding)continue;
      const raw=this.findConnectedByDeviceKey(binding.deviceKey)?.axes[binding.axisIndex]??0;
      if(Math.abs(raw)>.25)this.waitingForCentre.add(action);
    }
  };

  // Exposed pilot-stick hotkeys for solo stick gameplay (Fire, Winch/Defuse, Repair, Free-look)
  private pilotStickFire = false;
  private pilotStickInteract = false;
  private pilotStickRepair = false;
  private pilotStickFlare = false;
  private pilotStickBomb = false;
  private pilotStickBail = false;
  private pilotFreeLookX = 0;
  private pilotFreeLookY = 0;
  public mode:PilotMode='auto';
  public jumpMode=false;
  private pilotPadIndex=-1;
  public padGround=false;
  private activeStickLabel: string | null = null;

  private onLandAction?: (action:'engine'|'parking'|'destination')=>void;
  public nextDestination(){this.onLandAction?.('destination');}
  constructor(callbacks?: {
    onLandAction?: (action:'engine'|'parking'|'destination')=>void;
    onToggleGear?: (down?: boolean) => void;
    onTargetLock?: () => void;
    onCrewMark?: () => void;
    onRecenterVR?: () => void;
    canCrewMark?: () => boolean;
    onToggleCamera?: () => void;
    onHotSwapRole?: (role: CrewRole) => void;
    onPauseToggle?: () => void;
    onMuteToggle?: () => void;
  }) {
    this.onLandAction = callbacks?.onLandAction;
    this.onToggleGear = callbacks?.onToggleGear;
    this.onTargetLock = callbacks?.onTargetLock;
    this.onCrewMark = callbacks?.onCrewMark;
    this.onRecenterVR = callbacks?.onRecenterVR;
    this.canCrewMark = callbacks?.canCrewMark;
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
    window.addEventListener(CONTROL_BINDINGS_EVENT, this.handleBindingsChanged);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('blur', this.releaseControls);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener(CONTROL_BINDINGS_EVENT, this.handleBindingsChanged);
  }

  public reloadBindings(): void {
    this.bindings = loadControlBindings();
    this.waitingForCentre.clear();
    this.heldChord.clear();
    this.prevCustomBtn = {};
    this.customBrakeBaselines = {};
  }

  public setBindings(next: ControlBindingsState): void {
    this.waitingForCentre.clear();
    this.bindings = {
      version: 1,
      axes: { ...next.axes },
      buttons: { ...next.buttons },
      keys: { ...next.keys },
    };
    this.heldChord.clear();
    this.prevCustomBtn = {};
    this.customBrakeBaselines = {};
  }

  private keyCode(action: KeyAction): string {
    return getEffectiveKey(this.bindings, action);
  }

  private isKeyReassignedElsewhere(code: string, expected: KeyAction): boolean {
    for (const [act, bound] of Object.entries(this.bindings.keys)) {
      if (act !== expected && bound === code) return true;
    }
    return false;
  }

  private isAutoBtn(action: ButtonAction): boolean {
    return !this.bindings.buttons[action];
  }

  /** A menu press belongs to the menu until that particular button comes up. */
  public suppressMenuButtons(capturing=false): void {
    this.gearTap=undefined;
    this.releaseMenuButtons();
    const prior=new Map(this.menuButtons);
    this.menuButtons.clear();
    this.pilotStickFire = this.pilotStickInteract = this.padGround = false;
    this.mouseDownLeft = this.mouseDownRight = false;
    this.keys.delete(this.keyCode('fire'));
    this.keys.delete(this.keyCode('altFire'));
    for (const pad of availablePads()) {
      if (!pad?.connected) continue;
      const role = menuDeviceRole(pad);
      const buttons = role === 'pad' ? [0,1,9,12,13,14,15] : role ? [0,1] : [];
      // Any button can be bound to fire. Outside the menu controls, gate
      // only its weapons use: e.g. a held RT must still operate throttle.
      const held = new Map<number,'menu'|'fire'>();
      for(let i=0;i<pad.buttons.length;i++){
        if(menuButtonDown(pad,i)){
          const gated=capturing || buttons.includes(i) || prior.get(pad.index)?.held.get(i)==='menu';
          held.set(i,gated?'menu':'fire');
        }
      }
      const axis = role && role !== 'pad' ? povHatAxisIndex(pad, identifyController(pad)) : undefined;
      const povAxis = axis !== undefined && povHeld(pad.axes[axis]) ? axis : undefined;
      if (held.size || povAxis !== undefined) this.menuButtons.set(pad.index, {id:pad.id, mapping:pad.mapping, held, povAxis});
    }
  }

  private releaseMenuButtons(): void {
    if (!this.menuButtons.size) return;
    const pads = availablePads();
    for (const [index, entry] of this.menuButtons) {
      const pad = pads[index];
      if (!pad?.connected || pad.id !== entry.id || pad.mapping !== entry.mapping) {
        this.menuButtons.delete(index);
        continue;
      }
      for (const i of entry.held.keys()) if (!menuButtonDown(pad,i)) entry.held.delete(i);
      if (entry.povAxis !== undefined && !povHeld(pad.axes[entry.povAxis])) entry.povAxis = undefined;
      if (!entry.held.size && entry.povAxis === undefined) this.menuButtons.delete(index);
    }
  }

  private pressed(gp:Gamepad, index:number, firing=false):boolean {
    if(!gp.buttons[index]?.pressed)return false;
    const gate=this.menuButtons.get(gp.index)?.held.get(index);
    return !gate || (gate==='fire' && !firing);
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

  public rearPeekHeld(){
    return this.keys.has(this.keyCode('rearPeek')) || this.isCustomButtonPressed('rearPeek');
  }

  // Preserve a short keyboard tap between render frames for single actions.
  private firePress=0;
  get fireSequence(){return this.firePress;}

  public pilotFireKey(){
    return this.keys.has(this.keyCode('fire'));
  }

  public isPilotInteractPressed(): boolean {
    return this.pilotStickInteract;
  }

  public isPilotRepairPressed(): boolean {
    return this.pilotStickRepair || this.keys.has(this.keyCode('repair')) || this.isCustomButtonPressed('repair');
  }

  public isPilotFlarePressed(): boolean {
    return this.pilotStickFlare;
  }

  public getFreeLook(): { x: number; y: number } {
    return { x: this.pilotFreeLookX, y: this.pilotFreeLookY };
  }

  private lookPad(){
    if(this.mode==='keyboard'||this.mode==='touch')return;
    const devices=availablePads();
    return pilotPad(devices,devices[this.pilotPadIndex]??undefined);
  }

  public jumpLookLabel():string{
    const pad=this.lookPad();
    if(pad){
      const profile=identifyController(pad);
      if(profile.role==='gamepad' && pad.axes.length>=4)return 'Right stick';
      if(povHatAxisIndex(pad,profile)!==undefined)return 'Hat';
    }
    if(this.mode==='touch')return 'Drag';
    return this.keyboardLabel('yawLeft')+'/'+this.keyboardLabel('yawRight')+' '+
      this.keyboardLabel('trimUp')+'/'+this.keyboardLabel('trimDown');
  }

  public getJumpLook(){
    const held=(action:KeyAction)=>Number(this.keys.has(this.keyCode(action)) ||
      (this.mode!=='keyboard' && this.isCustomButtonPressed(action)));
    let x=held('yawRight')-held('yawLeft'),y=held('trimUp')-held('trimDown');
    const pad=this.lookPad();
    if(pad){
      const profile=identifyController(pad);
      if(profile.role==='gamepad'){
        x+=applyDeadzone(pad.axes[2]??0,.18);
        y-=applyDeadzone(pad.axes[3]??0,.18);
      }else if(this.menuButtons.get(pad.index)?.povAxis===undefined){
        const axis=povHatAxisIndex(pad,profile);
        const raw=axis===undefined?undefined:pad.axes[axis];
        const hat=decodePovHat(raw||undefined);
        x+=hat.x;
        y+=hat.y;
      }
    }
    return {x:clamp(x,-1,1),y:clamp(y,-1,1),rear:this.rearPeekHeld()};
  }

  public getActiveStickLabel(): string | null {
    return this.activeStickLabel;
  }

  private releaseControls = (): void => {
    this.gearTap=undefined;
    this.keys.clear();
    this.kbPitch = this.kbRoll = this.kbYaw = 0;
    this.mouseDownLeft = this.mouseDownRight = false;
    this.pilotStickFire = false;
    this.pilotStickInteract = false;
    this.pilotStickRepair = false;
    this.pilotStickFlare = false;
    this.pilotStickBomb = false;
    this.pilotStickBail = false;
  };

  public resetControls(onFinal = false): void {
    this.releaseControls();
    this.pilotPadIndex=-1;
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
    this.prevStickGear = false;
    this.lastActiveStickIndex = null;
    this.pedalDeviceKey = '';
    this.pedalBaselineL = null;
    this.pedalBaselineR = null;
    this.heldChord.clear();
    this.prevCustomBtn = {};
    this.customBrakeBaselines = {};
  }

  private stepFlaps(delta: number): void {
    this.flapStageIndex = clamp(this.flapStageIndex + delta, 0, FLAP_STAGES.length - 1);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const isFirstPress = !this.keys.has(e.code);
    // A key first seen on repeat belongs to a previous menu or dialog.
    if (isFirstPress && e.repeat) return;
    // Rescue borrows C only with stock keys. Never carry a mark into a held bailout.
    if (isFirstPress && e.code===DEFAULT_KEYS.bail && this.keyCode('bail')===e.code &&
        this.keyCode('crewMark')===DEFAULT_KEYS.crewMark && !this.isKeyReassignedElsewhere(e.code,'bail') &&
        this.onCrewMark && this.canCrewMark?.()) {
      this.onCrewMark();
      return;
    }
    this.keys.add(e.code);
    if(isFirstPress && e.code===this.keyCode('fire'))this.firePress++;

    if (e.code === this.keyCode('assist') && isFirstPress) this.approachAssist = !this.approachAssist;
    if (e.code === this.keyCode('gear') && isFirstPress && !e.repeat) this.onToggleGear?.();
    if (e.code === this.keyCode('targetLock') && isFirstPress && !e.repeat) this.onTargetLock?.();
    if (e.code === this.keyCode('crewMark') && isFirstPress && !e.repeat) this.onCrewMark?.();
    if (e.code === this.keyCode('recenterVR') && isFirstPress && !e.repeat) this.onRecenterVR?.();
    if (e.code === this.keyCode('camera') && isFirstPress && !e.repeat) this.onToggleCamera?.();
    if(isFirstPress && !e.repeat){
      for(const action of ['engine','parking','destination'] as const){
        if(e.code===this.keyCode(action))this.onLandAction?.(action);
      }
    }
    if (e.code === this.keyCode('pilotSeat')) {
      e.preventDefault();
      this.onHotSwapRole?.('pilot');
    }
    if (e.code === this.keyCode('gunnerSeat')) {
      e.preventDefault();
      this.onHotSwapRole?.('gunner');
    }
    if (e.code === this.keyCode('opsSeat')) {
      e.preventDefault();
      this.onHotSwapRole?.('ops');
    }
    if (e.code === this.keyCode('pause') && isFirstPress) this.onPauseToggle?.();
    if (e.code === this.keyCode('mute') && isFirstPress) this.onMuteToggle?.();
    if (e.code === this.keyCode('invertPitch') && isFirstPress) this.invertPitch = !this.invertPitch;

    // 3-Stage Flaps: bound keys (default [ / ]) to step, or 1 / 2 / 3 for 0% / 50% / 100%
    if (isFirstPress) {
      if (e.code === this.keyCode('flapsDown')) this.stepFlaps(1);
      if (e.code === this.keyCode('flapsUp')) this.stepFlaps(-1);
      if (e.code === 'Digit1' && !this.isKeyReassignedElsewhere('Digit1', 'flapsUp')) this.flapStageIndex = 0;
      if (e.code === 'Digit2' && !this.isKeyReassignedElsewhere('Digit2', 'flapsUp')) this.flapStageIndex = 1;
      if (e.code === 'Digit3' && !this.isKeyReassignedElsewhere('Digit3', 'flapsUp')) this.flapStageIndex = 2;

      // Elevator Trim reset & quick nudge on tap
      if(this.jumpMode)return;
      if (e.code === this.keyCode('trimReset')) this.trimPitch = 0;
      if (e.code === this.keyCode('trimUp') || (e.code === 'PageUp' && !this.isKeyReassignedElsewhere('PageUp', 'trimUp'))) {
        e.preventDefault();
        this.trimPitch = clamp(this.trimPitch + 0.015, -0.25, 0.25);
      }
      if (e.code === this.keyCode('trimDown') || (e.code === 'PageDown' && !this.isKeyReassignedElsewhere('PageDown', 'trimDown'))) {
        e.preventDefault();
        this.trimPitch = clamp(this.trimPitch - 0.015, -0.25, 0.25);
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private overControl(target: EventTarget | null): boolean {
    return target instanceof Element && !!target.closest('button,select,input,dialog,.flight-map,#touch-pilot');
  }

  private handleMouseMove = (e: MouseEvent): void => {
    // A tap can emit a compatibility mousemove before the HUD button click.
    // Keep the previous aim through a view switch, even with a mouse attached.
    if (this.overControl(e.target)) return;
    const w = viewport.width || 1;
    const h = viewport.height || 1;
    this.mouseNormX = ((e.clientX-viewport.left) / w) * 2 - 1;
    this.mouseNormY = -(((e.clientY-viewport.top) / h) * 2 - 1);
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.overControl(e.target)) return;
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
   * Finds the primary plugged-in flight stick or yoke (Honeycomb Alpha, Thrustmaster TCA Airbus,
   * Logitech Extreme 3D Pro, VKB, unlisted sticks, etc.) excluding standalone throttle quadrants
   * and rudder pedals. Supports seamless dual-stick switching: moving or clicking a second stick
   * promotes it to the active pilot stick without unplugging the first.
   */
  public findPrimaryFlightStick(): Gamepad | null {
    const candidates = connectedDrivers().filter(
      ({ profile }) => profile.role === 'yoke' || profile.role === 'stick'
    );
    if (candidates.length === 0) {
      this.lastActiveStickIndex = null;
      return null;
    }

    // 1. Prefer any stick/yoke currently deflected by the pilot
    for (const { pad: gp } of candidates) {
      if (Math.abs(gp.axes[0] ?? 0) > 0.12 || Math.abs(gp.axes[1] ?? 0) > 0.12) {
        this.lastActiveStickIndex = gp.index;
        return gp;
      }
    }

    // 2. Otherwise promote a stick/yoke with an active momentary button (first 12 buttons, skipping latched toggles)
    for (const { pad: gp } of candidates) {
      const limit = Math.min(12, gp.buttons.length);
      for (let i = 0; i < limit; i++) {
        if (gp.buttons[i]?.pressed && !this.menuButtons.get(gp.index)?.held.has(i)) {
          this.lastActiveStickIndex = gp.index;
          return gp;
        }
      }
    }

    // 3. Keep the last active stick while still connected
    if (this.lastActiveStickIndex !== null) {
      const sticky = candidates.find(({ pad }) => pad.index === this.lastActiveStickIndex);
      if (sticky) return sticky.pad;
    }

    // 4. Deterministic initial priority: Honeycomb Alpha > named yokes/sticks > generic unlisted stick
    const alpha = candidates.find(({ profile }) => profile.id === 'honeycomb_alpha');
    if (alpha) return alpha.pad;
    const namedYoke = candidates.find(({ profile }) => profile.role === 'yoke' && !profile.isGenericFallback);
    if (namedYoke) return namedYoke.pad;
    const namedStick = candidates.find(({ profile }) => profile.role === 'stick' && !profile.isGenericFallback);
    if (namedStick) return namedStick.pad;
    return candidates[0].pad;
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
      this.prevBravoAssist = this.autoPressed(bravo,7);
      this.prevBravoGearDown = this.autoPressed(bravo,31);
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
        flapUp: this.autoPressed(bravo,15),
        flapDown: this.autoPressed(bravo,14),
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
    if (!this.bindings.axes.throttle && !this.bindings.axes.throttle2) {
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
    }

    // Lever 6 (axes[2]) analog 3-stage flaps once moved > 6% from rest
    if (!this.bindings.axes.flapsAxis && sample.lever6 !== null) {
      if (this.bravoFlapRest === null) this.bravoFlapRest = sample.lever6;
      else if (Math.abs(sample.lever6 - this.bravoFlapRest) > 0.06) this.bravoFlapLeverActive = true;
      if (this.bravoFlapLeverActive) {
        // Forward (1.0) = Flaps Up (0), Middle = 50%, Aft (0.0) = Landing (100%)
        this.setFlaps(1 - sample.lever6);
      }
    }

    // Physical Flap Rocker, Trim Wheel, AP Button, TO/GA Red Button, Gear Lever
    const flapDown = this.isAutoBtn('flapsDown') && this.autoPressed(bravo,14);
    const flapUp = this.isAutoBtn('flapsUp') && this.autoPressed(bravo,15);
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
    if (this.isAutoBtn('trimDown') && this.autoPressed(bravo,21)) trimDir -= 1; // Nose Down
    if (this.isAutoBtn('trimUp') && this.autoPressed(bravo,22)) trimDir += 1; // Nose Up

    const assistBtn = this.isAutoBtn('assist') && this.autoPressed(bravo,7);
    if (assistBtn && !this.prevBravoAssist) this.approachAssist = !this.approachAssist;
    this.prevBravoAssist = assistBtn;

    if (this.isAutoBtn('interact') && this.autoPressed(bravo,28)) this.pilotStickInteract = true;

    const gearDown = this.autoPressed(bravo,31);
    if (this.isAutoBtn('gear') && gearDown !== this.prevBravoGearDown) this.onToggleGear?.(gearDown);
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
      // Recalibrate if Chromium reported an uninitialized [0, 0] wake-up frame before real resting polarity.
      if (
        this.pedalBaselineL === 0 &&
        this.pedalBaselineR === 0 &&
        sample.leftBrakeRaw !== null &&
        sample.rightBrakeRaw !== null &&
        Math.abs(sample.leftBrakeRaw) >= 0.92 &&
        Math.abs(sample.rightBrakeRaw) >= 0.92 &&
        Math.sign(sample.leftBrakeRaw) === Math.sign(sample.rightBrakeRaw)
      ) {
        this.pedalBaselineL = sample.leftBrakeRaw;
        this.pedalBaselineR = sample.rightBrakeRaw;
      }
    }

    const yawRaw = !this.bindings.axes.yaw ? applyDeadzone(sample.rudder, 0.06) : 0;
    const yaw = yawRaw !== 0 ? applyFlightExpo(yawRaw) : null;

    let braking = false;
    let diffBrakeYaw = 0;
    if (!this.bindings.axes.leftBrake && !this.bindings.axes.rightBrake) {
      const leftBrake = computeBrakeDepression(sample.leftBrakeRaw, this.pedalBaselineL);
      const rightBrake = computeBrakeDepression(sample.rightBrakeRaw, this.pedalBaselineR);
      braking = leftBrake > 0.28 || rightBrake > 0.28;
      diffBrakeYaw =
        (leftBrake > 0.08 || rightBrake > 0.08) && Math.abs(rightBrake - leftBrake) > 0.06
          ? clamp((rightBrake - leftBrake) * 0.35, -0.35, 0.35)
          : 0;
    }

    return { yaw, diffBrakeYaw, braking, label: profile.id === 'honeycomb_charlie' ? 'Charlie' : profile.shortName };
  }

  private findConnectedByDeviceKey(deviceKey: string): Gamepad | null {
    for (const gp of availablePads()) {
      if (gp && gp.connected && deviceKeyForGamepad(gp) === deviceKey) {
        return gp;
      }
    }
    return null;
  }

  public sampleCustomAxisValue(action: AxisAction, unipolar: boolean): number | null {
    const binding = this.bindings.axes[action];
    if (!binding) return null;
    const gp = this.findConnectedByDeviceKey(binding.deviceKey);
    if (!gp) return null;
    const raw = gp.axes?.[binding.axisIndex];
    if (raw === undefined || !Number.isFinite(raw)) return null;
    if(this.waitingForCentre.has(action)){
      if(Math.abs(raw)>Math.max(.12,binding.deadzone))return 0;
      this.waitingForCentre.delete(action);
    }

    if (unipolar) {
      if (action === 'leftBrake' || action === 'rightBrake') {
        const bKey = `${binding.deviceKey}:${binding.axisIndex}`;
        let base = this.customBrakeBaselines[action];
        if (!base || base.key !== bKey) {
          base = { key: bKey, rest: raw };
          this.customBrakeBaselines[action] = base;
        }
        const dep = binding.inverted
          ? computeBrakeDepression(-raw, -base.rest)
          : computeBrakeDepression(raw, base.rest);
        return applyDeadzone(dep, binding.deadzone);
      }
      return binding.inverted ? clamp((1 + raw) * 0.5, 0, 1) : clamp((1 - raw) * 0.5, 0, 1);
    }

    const directed = binding.inverted ? -raw : raw;
    const dz = applyDeadzone(directed, binding.deadzone);
    const a = Math.abs(dz);
    const expo = clamp(binding.expo, 0, 1);
    return Math.sign(dz) * ((1 - expo) * a + expo * Math.pow(a, 2.2));
  }

  public brakeKeyPressed():boolean {
    return this.keys.has(this.keyCode('groundBrake'));
  }

  public ordnancePressed():boolean {
    return this.keys.has(this.keyCode('ordnance')) || this.isCustomButtonPressed('ordnance');
  }

  public dropBombPressed():boolean {
    return this.keys.has(this.keyCode('dropBomb')) || this.pilotStickBomb || this.isCustomButtonPressed('dropBomb');
  }

  public bailHeld():boolean {
    return this.keys.has(this.keyCode('bail')) || this.pilotStickBail || this.isCustomButtonPressed('bail');
  }

  public keyboardLabel(action:KeyAction):string {
    return formatKeyCode(this.keyCode(action));
  }

  public keyLabel(action:KeyAction,invertPitch=!this.jumpMode && this.invertPitch):string{
    if(this.mode==='keyboard'||this.mode==='touch')return this.keyboardLabel(action);
    const devices=availablePads();
    return actionLabel(action,this.bindings,this.mode,devices,devices[this.pilotPadIndex]??undefined,invertPitch);
  }

  // Called by the pilot only in manual engine mode. Neither lever has a
  // factory axis: throttle, flaps and flight controls keep their assignments.
  public adjustEngineControls(dt:number,controls:{pitch:number,cooling:number}):void {
    if(!Number.isFinite(dt) || dt<=0)return;
    controls.pitch=this.engineLever(controls.pitch,dt,'propPitchAxis','propFiner','propCoarser');
    controls.cooling=this.engineLever(controls.cooling,dt,'coolingAxis','coolingOpen','coolingClose');
  }

  private engineLever(value:number,dt:number,axis:'propPitchAxis'|'coolingAxis',up:ButtonAction,down:ButtonAction):number {
    const hardware=this.mode!=='keyboard';
    const binding=this.bindings.axes[axis];
    if(hardware && binding){
      // A duplicated channel must not couple propeller pitch to the throttle.
      // Keep digital adjustment available if the spare lever is unavailable.
      let spare=true;
      for(const key in this.bindings.axes){
        const other=this.bindings.axes[key as AxisAction];
        if(key!==axis && other?.deviceKey===binding.deviceKey && other.axisIndex===binding.axisIndex){
          spare=false;
          break;
        }
      }
      const absolute=spare?this.sampleCustomAxisValue(axis,true):null;
      if(absolute!==null)return absolute;
    }
    const increase=this.keys.has(this.keyCode(up)) || (hardware && this.isCustomButtonPressed(up));
    const decrease=this.keys.has(this.keyCode(down)) || (hardware && this.isCustomButtonPressed(down));
    return clamp(value+(Number(increase)-Number(decrease))*dt*.5,0,1);
  }

  public bailKeyLabel():string {
    return this.keyLabel('bail');
  }

  // Reserve modifiers so that pressing the first button never toggles its
  // factory action. The second button is still available on its own.
  private heldChord=new Set<ButtonAction>();

  private updateChords(){
    for(const action in this.bindings.buttons){
      const key=action as ButtonAction;
      const binding=this.bindings.buttons[key];
      if(binding?.modifier===undefined)continue;
      const gp=this.findConnectedByDeviceKey(binding.deviceKey);
      if(!gp || !this.pressed(gp,binding.buttonIndex))this.heldChord.delete(key);
      else if(this.pressed(gp,binding.modifier))this.heldChord.add(key);
    }
  }

  private reserved(gp:Gamepad, index:number, single=false):boolean {
    let key:string|undefined;
    for(const action in this.bindings.buttons){
      const b=this.bindings.buttons[action as ButtonAction];
      if(!b || (b.modifier!==index && b.buttonIndex!==index))continue;
      key??=deviceKeyForGamepad(gp);
      if(b.deviceKey!==key)continue;
      if(b.modifier===index)return true;
      if(b.modifier===undefined ? !single : this.heldChord.has(action as ButtonAction) || this.pressed(gp,b.modifier))return true;
    }
    return false;
  }

  private autoPressed(gp:Gamepad,index:number):boolean {
    return this.pressed(gp,index) && !this.reserved(gp,index);
  }

  private triggerPressed(gp:Gamepad,index:number):boolean {
    return this.pressed(gp,index,true) && !this.reserved(gp,index);
  }

  private isCustomButtonPressed(action: ButtonAction): boolean {
    const binding = this.bindings.buttons[action];
    if (!binding) return false;
    const gp = this.findConnectedByDeviceKey(binding.deviceKey);
    if(!gp || !this.pressed(gp,binding.buttonIndex,action==='fire' || action==='altFire'))return false;
    return binding.modifier===undefined ? !this.reserved(gp,binding.buttonIndex,true)
      : this.pressed(gp,binding.modifier);
  }

  private applyCustomButtons(): number {
    let extraTrimDir = 0;
    const entries = Object.entries(this.bindings.buttons) as [ButtonAction, NonNullable<ControlBindingsState['buttons'][ButtonAction]>][];
    for (const [action] of entries) {
      const pressed = this.isCustomButtonPressed(action);
      const prev = Boolean(this.prevCustomBtn[action]);
      const rising = pressed && !prev;
      this.prevCustomBtn[action] = pressed;

      switch (action) {
        case 'engine': case 'parking': case 'destination': if(rising)this.onLandAction?.(action);break;
        case 'pilotSeat': if(rising)this.onHotSwapRole?.('pilot');break;
        case 'gunnerSeat': if(rising)this.onHotSwapRole?.('gunner');break;
        case 'opsSeat': if(rising)this.onHotSwapRole?.('ops');break;
        case 'fire': if (pressed) this.pilotStickFire = true; break;
        case 'interact': if (pressed) this.pilotStickInteract = true; break;
        case 'repair': if (pressed) this.pilotStickRepair = true; break;
        case 'gear': if (rising) this.onToggleGear?.(); break;
        case 'groundBrake': if (pressed) this.padGround = true; break;
        case 'trimUp': if (pressed) extraTrimDir += 1; break;
        case 'trimDown': if (pressed) extraTrimDir -= 1; break;
        case 'assist': if (rising) this.approachAssist = !this.approachAssist; break;
        case 'targetLock': if (rising) this.onTargetLock?.(); break;
        case 'crewMark': if (rising) this.onCrewMark?.(); break;
        case 'recenterVR': if (rising) this.onRecenterVR?.(); break;
        case 'camera': if (rising) this.onToggleCamera?.(); break;
        case 'flapsDown': if (rising) this.stepFlaps(1); break;
        case 'flapsUp': if (rising) this.stepFlaps(-1); break;
        case 'trimReset': if (rising && !this.jumpMode) this.trimPitch = 0; break;
        case 'invertPitch': if (rising) this.invertPitch = !this.invertPitch; break;
        case 'pause': if (rising) this.onPauseToggle?.(); break;
        case 'mute': if (rising) this.onMuteToggle?.(); break;
      }
    }
    return extraTrimDir;
  }

  private updateContinuousTrim(dt: number, extraTrimDir = 0): void {
    if(this.jumpMode)return;
    let trimDir = extraTrimDir;
    if (this.keys.has(this.keyCode('trimUp')) || (this.keys.has('PageUp') && !this.isKeyReassignedElsewhere('PageUp', 'trimUp'))) {
      trimDir += 1;
    }
    if (this.keys.has(this.keyCode('trimDown')) || (this.keys.has('PageDown') && !this.isKeyReassignedElsewhere('PageDown', 'trimDown'))) {
      trimDir -= 1;
    }
    if (trimDir !== 0) {
      this.trimPitch = clamp(this.trimPitch + trimDir * dt * 0.16, -0.25, 0.25);
    }
  }

  private hasActiveKeyboardFlightInput(): boolean {
    const k = (action: KeyAction, secondary: string) =>
      this.keys.has(this.keyCode(action)) ||
      (this.keys.has(secondary) && !this.isKeyReassignedElsewhere(secondary, action));
    return (
      k('pitchDown', 'ArrowUp') ||
      k('pitchUp', 'ArrowDown') ||
      k('rollLeft', 'ArrowLeft') ||
      k('rollRight', 'ArrowRight') ||
      (!this.jumpMode && (this.keys.has(this.keyCode('yawLeft')) ||
        this.keys.has(this.keyCode('yawRight'))))
    );
  }

  private pollCameraButton(gp: Gamepad, profile: ControllerProfile): void {
    this.pilotPadIndex=gp.index;
    const index=defaultButton(profile,'camera');
    const pressed = index!==undefined && this.isAutoBtn('camera') && this.autoPressed(gp,index);
    if (pressed && !this.prevStickCam) this.onToggleCamera?.();
    this.prevStickCam = pressed;
  }

  private readGamepadPilotInput(gp: Gamepad, dt: number): PilotInput {
    const profile = identifyController(gp);
    this.pollCameraButton(gp,profile);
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
    this.pilotStickBomb = false;
    this.pilotStickBail = false;

    if (isStick) {
      const s = sampleFlightStick(gp, profile);
      roll = applyFlightExpo(applyDeadzone(s.roll, 0.055));
      // Pulling flight stick back (+1 on Y axis) pitches nose UP (invertible with I / Btn 9)
      pitch = applyFlightExpo(applyDeadzone(s.pitch, 0.055)) * pitchSign;
      yaw = applyFlightExpo(applyDeadzone(s.yaw, 0.1));
      stickThrottle = s.throttle;

      // POV Hat Switch: Up/Down = Elevator Trim, Left/Right = Cockpit Free-Look
      // Treat exact 0 on the hat axis as neutral (some Logitech/HID drivers emit 0 instead of 3.2857 at rest).
      const hatAxisIdx = povHatAxisIndex(gp, profile);
      const hatRaw = hatAxisIdx !== undefined ? gp.axes[hatAxisIdx] : undefined;
      const hatActive = !!hatRaw && (s.hatX !== 0 || s.hatY !== 0) && this.menuButtons.get(gp.index)?.povAxis === undefined;
      if (hatActive) gpTrimDir += s.hatY;
      this.pilotFreeLookX = moveToward(this.pilotFreeLookX, hatActive ? s.hatX * 0.85 : 0, dt * 5.5);
      this.pilotFreeLookY = moveToward(this.pilotFreeLookY, 0, dt * 5.5);

      // Logitech Extreme 3D Pro / Thrustmaster TCA / Standard 12+ button Flight Stick layout:
      if (this.isAutoBtn('fire')) this.pilotStickFire = this.triggerPressed(gp,0);
      if (this.isAutoBtn('interact')) this.pilotStickInteract = this.autoPressed(gp,1);
      if (this.isAutoBtn('flapsUp')) gpFlapUp = this.autoPressed(gp,2);
      if (this.isAutoBtn('flapsDown')) gpFlapDown = this.autoPressed(gp,3);

      const assistBtn = this.isAutoBtn('assist') && this.autoPressed(gp,4);
      if (assistBtn && !this.prevStickAssist) this.approachAssist = !this.approachAssist;
      this.prevStickAssist = assistBtn;

      if (this.isAutoBtn('repair')) this.pilotStickRepair = this.autoPressed(gp,6);

      const trimResetBtn = this.isAutoBtn('trimReset') && this.autoPressed(gp,7);
      if (trimResetBtn && !this.prevStickTrimReset && !this.jumpMode) this.trimPitch = 0;
      this.prevStickTrimReset = trimResetBtn;

      const invertBtn = this.isAutoBtn('invertPitch') && this.autoPressed(gp,8);
      if (invertBtn && !this.prevStickInvert) this.invertPitch = !this.invertPitch;
      this.prevStickInvert = invertBtn;

      const pauseBtn = this.isAutoBtn('pause') && this.autoPressed(gp,9);
      if (pauseBtn && !this.prevStickPause) this.onPauseToggle?.();
      this.prevStickPause = pauseBtn;

      if (this.isAutoBtn('trimDown') && this.autoPressed(gp,10)) gpTrimDir -= 1;
      if (this.isAutoBtn('trimUp') && this.autoPressed(gp,11)) gpTrimDir += 1;

      const sb = profile.stickButtons;
      if (sb) {
        if (sb.dropBomb !== undefined && this.isAutoBtn('dropBomb') && this.autoPressed(gp, sb.dropBomb)) {
          this.pilotStickBomb = true;
        }
        if (sb.bail !== undefined && this.isAutoBtn('bail') && this.autoPressed(gp, sb.bail)) {
          this.pilotStickBail = true;
        }
        const gearBtn = sb.gear !== undefined && this.isAutoBtn('gear') && this.autoPressed(gp, sb.gear);
        if (gearBtn && !this.prevStickGear) this.onToggleGear?.();
        this.prevStickGear = gearBtn;
        if (this.isAutoBtn('groundBrake')) {
          if (sb.groundBrake !== undefined && this.autoPressed(gp, sb.groundBrake)) this.padGround = true;
          if (sb.reverseDetentBrake !== undefined && this.autoPressed(gp, sb.reverseDetentBrake)) this.padGround = true;
        }
      } else {
        this.prevStickGear = false;
      }
    } else if (isYoke) {
      roll = applyFlightExpo(applyDeadzone(gp.axes[0] ?? 0, 0.055));
      pitch = applyFlightExpo(applyDeadzone(gp.axes[1] ?? 0, 0.055)) * pitchSign;

      // Keyboard Q/E yaw fallback if flying yoke without pedals
      if (this.keys.has(this.keyCode('yawRight'))) yaw += 1;
      if (this.keys.has(this.keyCode('yawLeft'))) yaw -= 1;

      const hatAxisIdx = povHatAxisIndex(gp, profile);
      const hatRaw = hatAxisIdx !== undefined ? gp.axes[hatAxisIdx] : undefined;
      const hat = decodePovHat(hatRaw && this.menuButtons.get(gp.index)?.povAxis === undefined ? hatRaw : undefined);
      if (hat.y !== 0) gpTrimDir += hat.y;
      this.pilotFreeLookX = moveToward(this.pilotFreeLookX, hat.x * 0.85, dt * 5.5);
      this.pilotFreeLookY = moveToward(this.pilotFreeLookY, 0, dt * 5.5);

      // Honeycomb Alpha (VID_294B PID_1900) & Yoke button bindings
      if (this.isAutoBtn('fire')) this.pilotStickFire = this.triggerPressed(gp,0);

      const assistBtn = this.isAutoBtn('assist') && this.autoPressed(gp,1);
      if (assistBtn && !this.prevStickAssist) this.approachAssist = !this.approachAssist;
      this.prevStickAssist = assistBtn;

      if (this.isAutoBtn('interact')) this.pilotStickInteract = this.autoPressed(gp,3);

      if (profile.id === 'honeycomb_alpha') {
        if (this.isAutoBtn('trimDown') && (this.autoPressed(gp,4) || this.autoPressed(gp,6))) gpTrimDir -= 1;
        if (this.isAutoBtn('trimUp') && (this.autoPressed(gp,5) || this.autoPressed(gp,7))) gpTrimDir += 1;
        const trimResetBtn = this.isAutoBtn('trimReset') && this.autoPressed(gp,8);
        if (trimResetBtn && !this.prevStickTrimReset && !this.jumpMode) this.trimPitch = 0;
        this.prevStickTrimReset = trimResetBtn;
        if (this.isAutoBtn('flapsUp')) gpFlapUp = this.autoPressed(gp,9);
        if (this.isAutoBtn('flapsDown')) gpFlapDown = this.autoPressed(gp,10);
        if (this.isAutoBtn('repair')) this.pilotStickRepair = this.autoPressed(gp,11);
        if (this.isAutoBtn('groundBrake') && this.autoPressed(gp,34)) this.padGround = true;
      } else {
        if (this.isAutoBtn('trimDown') && this.autoPressed(gp,6)) gpTrimDir -= 1;
        if (this.isAutoBtn('trimUp') && this.autoPressed(gp,7)) gpTrimDir += 1;
      }
    } else if (isXboxStyle) {
      // Xbox / PlayStation / Standard Gamepad (never run on throttle or pedal hardware!)
      const x=gp.axes[0]??0,y=gp.axes[1]??0;
      // On a circular thumbstick the forward corners only reach ~0.71
      // on each axis. Expand those corners before applying the flight
      // curve so the full drive + turn command is reachable on a pad.
      const corner=this.jumpMode && y<0 && !this.bindings.axes.pitch && !this.bindings.axes.roll
        ? Math.max(1,Math.min(1.59,(Math.hypot(x,y)-.64)/.22)):1;
      roll = applyFlightExpo(applyDeadzone(x*corner, 0.06));
      pitch = applyFlightExpo(applyDeadzone(y*corner, 0.06)) * pitchSign;
      yaw = applyFlightExpo(applyDeadzone(gp.axes[2] ?? 0, 0.12));
      if (this.isAutoBtn('yawLeft') && this.autoPressed(gp,4)) yaw -= 0.72;
      if (this.isAutoBtn('yawRight') && this.autoPressed(gp,5)) yaw += 0.72;
      yaw = clamp(yaw, -1, 1);

      this.pilotFreeLookX = 0;
      this.pilotFreeLookY = moveToward(this.pilotFreeLookY, applyDeadzone(gp.axes[3] ?? 0, 0.18) * -0.55, dt * 5.5);

      if (this.isAutoBtn('groundBrake')) this.padGround = this.autoPressed(gp,0);
      if (this.isAutoBtn('interact')) this.pilotStickInteract = this.autoPressed(gp,0);
      if (this.isAutoBtn('fire')) this.pilotStickFire = this.triggerPressed(gp,2);
      if (this.isAutoBtn('repair')) this.pilotStickRepair = this.autoPressed(gp,8);

      const assist = this.isAutoBtn('assist') && this.autoPressed(gp,1);
      if (assist && !this.prevStickAssist) this.approachAssist = !this.approachAssist;
      this.prevStickAssist = assist;

      const pauseBtn = this.isAutoBtn('pause') && this.autoPressed(gp,9);
      if (pauseBtn && !this.prevStickPause) this.onPauseToggle?.();
      this.prevStickPause = pauseBtn;

      const gearBtn = this.isAutoBtn('gear') && this.autoPressed(gp,11);
      if(gearBtn && !this.prevGearBtn){
        if(voicePad.index===gp.index)this.gearTap={index:gp.index,start:performance.now()};
        else this.onToggleGear?.();
      }
      if(this.gearTap && !gearBtn){
        if(this.gearTap.index===gp.index && voicePad.index===gp.index && !voicePad.consumed &&
           !gp.buttons[11]?.pressed && performance.now()-this.gearTap.start<TALK_HOLD_MS)this.onToggleGear?.();
        this.gearTap=undefined;
      }
      this.prevGearBtn = gearBtn;

      const trimResetBtn = this.isAutoBtn('trimReset') && this.autoPressed(gp,10);
      if (trimResetBtn && !this.prevStickTrimReset && !this.jumpMode) this.trimPitch = 0;
      this.prevStickTrimReset = trimResetBtn;

      if (this.isAutoBtn('trimUp') && this.autoPressed(gp,12)) gpTrimDir += 1;
      if (this.isAutoBtn('trimDown') && this.autoPressed(gp,13)) gpTrimDir -= 1;
      if (this.isAutoBtn('flapsDown')) gpFlapDown = this.autoPressed(gp,15);
      if (this.isAutoBtn('flapsUp')) gpFlapUp = this.autoPressed(gp,14);
    }

    if (gpFlapDown && !this.prevGpFlapDown) this.stepFlaps(1);
    if (gpFlapUp && !this.prevGpFlapUp) this.stepFlaps(-1);
    this.prevGpFlapDown = gpFlapDown;
    this.prevGpFlapUp = gpFlapUp;

    // Allow keyboard Shift/Ctrl (or bound keys) throttle adjustment even while flying on joystick
    let kbThrottleDelta = Number(this.isCustomButtonPressed('throttleUp')) - Number(this.isCustomButtonPressed('throttleDown'));
    if (this.keys.has(this.keyCode('throttleUp')) || (this.keys.has('Equal') && !this.isKeyReassignedElsewhere('Equal', 'throttleUp'))) {
      kbThrottleDelta += 1;
    }
    if (this.keys.has(this.keyCode('throttleDown')) || (this.keys.has('Minus') && !this.isKeyReassignedElsewhere('Minus', 'throttleDown'))) {
      kbThrottleDelta -= 1;
    }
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

    // Apply user custom controller axis & button bindings (take precedence over auto profiles)
    const customRoll = this.sampleCustomAxisValue('roll', false);
    if (customRoll !== null) roll = customRoll;
    const customPitch = this.sampleCustomAxisValue('pitch', false);
    if (customPitch !== null) pitch = customPitch * pitchSign;
    const customYaw = this.sampleCustomAxisValue('yaw', false);
    if (customYaw !== null) yaw = customYaw;

    const customFlaps = this.sampleCustomAxisValue('flapsAxis', true);
    if (customFlaps !== null) this.setFlaps(1 - customFlaps);

    const customLB = this.sampleCustomAxisValue('leftBrake', true);
    const customRB = this.sampleCustomAxisValue('rightBrake', true);
    if (customLB !== null || customRB !== null) {
      const lb = customLB ?? 0;
      const rb = customRB ?? 0;
      if (lb > 0.28 || rb > 0.28) this.padGround = true;
      if (lb > 0.08 || rb > 0.08) yaw = clamp(yaw + clamp((rb - lb) * 0.35, -0.35, 0.35), -1, 1);
    }

    const pitchButton=Number(this.isCustomButtonPressed('pitchUp'))-Number(this.isCustomButtonPressed('pitchDown'));
    const rollButton=Number(this.isCustomButtonPressed('rollRight'))-Number(this.isCustomButtonPressed('rollLeft'));
    const yawButton=Number(this.isCustomButtonPressed('yawRight'))-Number(this.isCustomButtonPressed('yawLeft'));
    if(pitchButton)pitch=pitchButton*pitchSign;
    if(rollButton)roll=rollButton;
    if(yawButton)yaw=yawButton;
    gpTrimDir += this.applyCustomButtons();
    if (this.keys.has(this.keyCode('groundBrake'))) this.padGround = true;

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

    const customT1 = this.sampleCustomAxisValue('throttle', true);
    const customT2 = this.sampleCustomAxisValue('throttle2', true);
    if (customT1 !== null || customT2 !== null) {
      const thr = customT1 !== null && customT2 !== null
        ? 0.5 * (customT1 + customT2)
        : (customT1 ?? customT2)!;
      if (customT1 !== null && customT2 !== null) {
        yaw = clamp(yaw + clamp((customT1 - customT2) * 0.18, -0.18, 0.18), -1, 1);
      }
      return {
        pitch,
        roll,
        yaw,
        throttle: thr,
        throttleDelta: 0,
        useAbsoluteThrottle: true,
        flaps,
        trimPitch,
      };
    }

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
      const rt = this.isAutoBtn('throttleUp') && !this.reserved(gp,7) ? gp.buttons[7]?.value ?? 0 : 0;
      const lt = this.isAutoBtn('throttleDown') && !this.reserved(gp,6) ? gp.buttons[6]?.value ?? 0 : 0;
      return {
        pitch,
        roll,
        yaw,
        throttle: 0.6,
        throttleDelta: clamp(rt - lt + kbThrottleDelta,-1,1),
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
      if (this.autoPressed(gp,0)) throttleDelta += 1;
      if (this.autoPressed(gp,1)) throttleDelta -= 1;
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
    this.releaseMenuButtons();
    this.padGround = false;
    this.updateChords();
    if (seat.control === 'ai') {
      this.pilotStickFire = false;
      this.pilotStickInteract = false;
      this.pilotStickRepair = false;
      this.pilotStickBomb = false;
      this.pilotStickBail = false;
      this.activeStickLabel = null;
      return null;
    }

    const now = performance.now();
    const dt = clamp((now - this.lastPilotPollTs) / 1000, 0.001, 0.05);
    this.lastPilotPollTs = now;

    if (this.mode === 'gamepad') {
      const pad = this.findPrimaryFlightStick() ?? standardPad();
      if (pad) {
        this.kbPitch = this.kbRoll = this.kbYaw = 0;
        return this.readGamepadPilotInput(pad, dt);
      }
    }
    if (this.mode === 'auto' && seat.control === 'gamepad') {
      let gp = this.getGamepadByIndex(seat.gamepadIndex);
      if (gp) {
        const role = identifyController(gp).role;
        // Root-cause guard: never route standalone throttle quadrants or rudder pedals into Roll/Pitch!
        if (role === 'throttle' || role === 'pedals') gp = null;
      }
      gp ??= this.findPrimaryFlightStick() ?? standardPad() ?? null;
      if (gp) {
        this.kbPitch = this.kbRoll = this.kbYaw = 0;
        return this.readGamepadPilotInput(gp, dt);
      }
    }

    // Seamless Plug-and-Play Hybrid: if Pilot is on keyboard, automatically fly with a plugged-in
    // USB flight yoke/stick or Xbox pad whenever keyboard flight keys aren't held!
    const autoStick = this.mode === 'auto' ? (this.findPrimaryFlightStick() ?? standardPad()) : null;
    if (autoStick && !this.hasActiveKeyboardFlightInput()) {
      this.kbPitch = this.kbRoll = this.kbYaw = 0;
      return this.readGamepadPilotInput(autoStick, dt);
    }

    this.pilotStickFire = false;
    this.pilotStickInteract = false;
    this.pilotStickRepair = false;
    this.pilotStickFlare = false;
    this.pilotStickBomb = false;
    this.pilotStickBail = false;
    this.pilotFreeLookX = 0;
    this.pilotFreeLookY = 0;
    this.activeStickLabel = null;

    // Holding a keyboard flight axis overrides steering, not the camera button.
    if (autoStick) this.pollCameraButton(autoStick,identifyController(autoStick));
    else this.prevStickCam = false;
    this.prevStickAssist = this.prevGpFlapUp = this.prevGpFlapDown = false;
    // Keyboard control with IL-2 style smooth ramp-in / ramp-out so flight feels weighty & precise
    let rawPitch = 0;
    let rawRoll = 0;
    let rawYaw = 0;
    let throttleDelta = 0;

    if (isActiveKeyboardRole || seat.control === 'keyboard') {
      const pitchSign = this.invertPitch ? -1 : 1;
      const k = (action: KeyAction, secondary: string) =>
        this.keys.has(this.keyCode(action)) ||
        (this.keys.has(secondary) && !this.isKeyReassignedElsewhere(secondary, action));
      if (k('pitchUp', 'ArrowDown')) rawPitch += 1 * pitchSign;
      if (k('pitchDown', 'ArrowUp')) rawPitch -= 1 * pitchSign;
      if (k('rollRight', 'ArrowRight')) rawRoll += 1;
      if (k('rollLeft', 'ArrowLeft')) rawRoll -= 1;
      if (this.keys.has(this.keyCode('yawRight'))) rawYaw += 1;
      if (this.keys.has(this.keyCode('yawLeft'))) rawYaw -= 1;
      if (
        this.keys.has(this.keyCode('throttleUp')) ||
        (this.keys.has('ShiftRight') && !this.isKeyReassignedElsewhere('ShiftRight', 'throttleUp')) ||
        (this.keys.has('Equal') && !this.isKeyReassignedElsewhere('Equal', 'throttleUp'))
      ) {
        throttleDelta += 1;
      }
      if (
        this.keys.has(this.keyCode('throttleDown')) ||
        (this.keys.has('ControlRight') && !this.isKeyReassignedElsewhere('ControlRight', 'throttleDown')) ||
        (this.keys.has('Minus') && !this.isKeyReassignedElsewhere('Minus', 'throttleDown'))
      ) {
        throttleDelta -= 1;
      }
      if (this.keys.has(this.keyCode('groundBrake'))) this.padGround = true;
    }

    if(this.mode!=='keyboard'){
      const sign=this.invertPitch?-1:1;
      if(this.isCustomButtonPressed('pitchUp'))rawPitch=sign;
      if(this.isCustomButtonPressed('pitchDown'))rawPitch=-sign;
      if(this.isCustomButtonPressed('rollLeft'))rawRoll=-1;
      if(this.isCustomButtonPressed('rollRight'))rawRoll=1;
      if(this.isCustomButtonPressed('yawLeft'))rawYaw=-1;
      if(this.isCustomButtonPressed('yawRight'))rawYaw=1;
      if(this.isCustomButtonPressed('throttleUp'))throttleDelta=1;
      if(this.isCustomButtonPressed('throttleDown'))throttleDelta=-1;
    }
    const pitchRate = rawPitch !== 0 ? 7.8 : 11;
    const rollRate = rawRoll !== 0 ? 9 : 12;
    const yawRate = rawYaw !== 0 ? 6 : 9;

    this.kbPitch = moveToward(this.kbPitch, rawPitch, dt * pitchRate);
    this.kbRoll = moveToward(this.kbRoll, rawRoll, dt * rollRate);
    this.kbYaw = moveToward(this.kbYaw, rawYaw, dt * yawRate);

    let kbPitchOut = this.kbPitch;
    let kbRollOut = this.kbRoll;
    let kbYawOut = this.kbYaw;
    let extraTrim = 0;
    let kbThrottle = 0.65;
    let kbAbsThrottle = false;

    // Apply companion hardware (Bravo/pedals) and custom bindings only when not in explicit keyboard mode
    if (this.mode !== 'keyboard') {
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

      const pitchSign = this.invertPitch ? -1 : 1;
      const customRoll = this.sampleCustomAxisValue('roll', false);
      if (customRoll !== null && rawRoll === 0) kbRollOut = customRoll;
      const customPitch = this.sampleCustomAxisValue('pitch', false);
      if (customPitch !== null && rawPitch === 0) kbPitchOut = customPitch * pitchSign;
      const customYaw = this.sampleCustomAxisValue('yaw', false);
      if (customYaw !== null && rawYaw === 0) kbYawOut = customYaw;

      const customFlaps = this.sampleCustomAxisValue('flapsAxis', true);
      if (customFlaps !== null) this.setFlaps(1 - customFlaps);

      const customLB = this.sampleCustomAxisValue('leftBrake', true);
      const customRB = this.sampleCustomAxisValue('rightBrake', true);
      if (customLB !== null || customRB !== null) {
        const lb = customLB ?? 0;
        const rb = customRB ?? 0;
        if (lb > 0.28 || rb > 0.28) this.padGround = true;
        if (lb > 0.08 || rb > 0.08) kbYawOut = clamp(kbYawOut + clamp((rb - lb) * 0.35, -0.35, 0.35), -1, 1);
      }

      const customT1 = this.sampleCustomAxisValue('throttle', true);
      const customT2 = this.sampleCustomAxisValue('throttle2', true);
      if (customT1 !== null || customT2 !== null) {
        kbThrottle = customT1 !== null && customT2 !== null
          ? 0.5 * (customT1 + customT2)
          : (customT1 ?? customT2)!;
        kbAbsThrottle = true;
        if (customT1 !== null && customT2 !== null) {
          kbYawOut = clamp(kbYawOut + clamp((customT1 - customT2) * 0.18, -0.18, 0.18), -1, 1);
        }
      }

      extraTrim += this.applyCustomButtons();
    }
    this.updateContinuousTrim(dt, extraTrim);

    return {
      pitch: kbPitchOut,
      roll: kbRollOut,
      yaw: kbYawOut,
      throttle: kbThrottle,
      throttleDelta: kbAbsThrottle ? 0 : throttleDelta,
      useAbsoluteThrottle: kbAbsThrottle,
      flaps: this.getFlaps(),
      trimPitch: this.trimPitch,
    };
  }

  public getGunnerInput(seat: SeatConfig): GunnerInput | null {
    this.releaseMenuButtons();
    if (seat.control === 'ai') return null;

    if (seat.control === 'gamepad') {
      const gp = this.getGamepadByIndex(seat.gamepadIndex);
      if (!gp) return { aimX: 0, aimY: 0, fire: false, altFire: false };
      const isStick = isFlightControllerId(gp.id);
      const hasRightStick = !isStick && gp.axes.length >= 4 && (Math.abs(gp.axes[2]) > 0.12 || Math.abs(gp.axes[3]) > 0.12);
      const aimX = applyDeadzone(hasRightStick ? gp.axes[2] : gp.axes[0] ?? 0, 0.1);
      const aimY = -applyDeadzone(hasRightStick ? gp.axes[3] : gp.axes[1] ?? 0, 0.1);
      const fire = this.isAutoBtn('fire') && Boolean(this.triggerPressed(gp,7) || this.triggerPressed(gp,0) || this.triggerPressed(gp,5)) || this.isCustomButtonPressed('fire');
      const altFire = this.isAutoBtn('altFire') && Boolean(this.triggerPressed(gp,6) || this.triggerPressed(gp,1)) || this.isCustomButtonPressed('altFire');
      return { aimX, aimY, fire, altFire };
    }

    // Mouse + bound fire key (default Space) + pilot joystick / custom fire button
    return {
      aimX: this.mouseNormX,
      aimY: this.mouseNormY,
      fire: this.mouseDownLeft || this.keys.has(this.keyCode('fire')) || this.pilotStickFire || this.isCustomButtonPressed('fire'),
      altFire: this.mouseDownRight || this.keys.has(this.keyCode('altFire')) || this.isCustomButtonPressed('altFire'),
    };
  }

  public getOpsInput(seat: SeatConfig): OpsInput | null {
    this.releaseMenuButtons();
    if (seat.control === 'ai') return null;

    if (seat.control === 'gamepad') {
      const gp = this.getGamepadByIndex(seat.gamepadIndex);
      if (!gp) return { interact: false, repair: false, flare: false };
      return {
        interact: this.isAutoBtn('interact') && Boolean(this.autoPressed(gp,0) || this.autoPressed(gp,1) || this.autoPressed(gp,2) || this.autoPressed(gp,7)) || this.isCustomButtonPressed('interact'),
        repair: this.isAutoBtn('repair') && Boolean(this.autoPressed(gp,3) || this.autoPressed(gp,4) || this.autoPressed(gp,6)) || this.isCustomButtonPressed('repair'),
        flare: this.isAutoBtn('flare') && this.autoPressed(gp,5) || this.isCustomButtonPressed('flare'),
      };
    }

    return {
      interact:
        this.keys.has(this.keyCode('interact')) ||
        (this.keys.has('Enter') && !this.isKeyReassignedElsewhere('Enter', 'interact')) ||
        this.pilotStickInteract ||
        this.isCustomButtonPressed('interact'),
      repair:
        this.keys.has(this.keyCode('repair')) ||
        this.pilotStickRepair ||
        this.isCustomButtonPressed('repair'),
      flare: this.keys.has(this.keyCode('flare')) || this.isCustomButtonPressed('flare') || this.pilotStickFlare,
    };
  }
}
