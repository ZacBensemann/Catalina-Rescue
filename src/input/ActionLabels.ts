import {deviceKeyForGamepad,formatKeyCode,getEffectiveKey,type AxisAction,type ControlBindingsState,type KeyAction} from './ControlBindings.ts';
import {identifyController,sampleFlightStick,type ControllerProfile} from './ControllerDrivers.ts';
import {pads,type PilotMode} from './Devices.ts';

type Devices=readonly (Gamepad|null)[];
type Buttons=Partial<Record<KeyAction,number>>;
const xbox=['A','B','X','Y','LB','RB','LT','RT','View','Menu','LS','RS'];
const sony=['Cross','Circle','Square','Triangle','L1','R1','L2','R2','Share','Options','L3','R3'];
const dpad=['D-pad ↑','D-pad ↓','D-pad ←','D-pad →'];

/** Web Gamepad indices are zero-based. Physical flight controls start at 1. */
export function buttonLabel(pad:Pick<Gamepad,'id'|'mapping'|'axes'|'buttons'>,index:number):string{
  const profile=identifyController(pad);
  if(profile.role==='stick' && index===0)return 'Trigger';
  if(profile.role==='gamepad' && profile.id!=='generic_gamepad'){
    const ps=profile.id==='playstation_standard';
    if(index===16)return ps?'PS':'Guide';
    const label=(ps?sony:xbox)[index]??dpad[index-12];
    if(label)return label;
  }
  return 'Btn '+(index+1);
}

// Mirror the pilot defaults, including shared ground/interaction controls.
const padButtons:Buttons={groundBrake:0,interact:0,assist:1,fire:2,camera:3,yawLeft:4,
  yawRight:5,throttleDown:6,throttleUp:7,repair:8,pause:9,trimReset:10,gear:11,
  trimUp:12,trimDown:13,flapsUp:14,flapsDown:15};
const stickButtons:Buttons={fire:0,interact:1,flapsUp:2,flapsDown:3,assist:4,camera:5,
  repair:6,trimReset:7,invertPitch:8,pause:9,trimDown:10,trimUp:11};
const yokeButtons:Buttons={fire:0,assist:1,camera:2,interact:3,trimDown:6,trimUp:7};
const alphaButtons:Buttons={...yokeButtons,trimDown:4,trimUp:5,trimReset:8,flapsUp:9,
  flapsDown:10,repair:11,groundBrake:34};
const bravoButtons:Buttons={assist:7,flapsDown:14,flapsUp:15,trimDown:21,trimUp:22,interact:28,gear:31};

export function defaultButton(profile:ControllerProfile,action:KeyAction){
  if(profile.role==='gamepad')return padButtons[action];
  if(profile.role==='yoke')return (profile.id==='honeycomb_alpha'?alphaButtons:yokeButtons)[action];
  if(profile.id==='honeycomb_bravo')return bravoButtons[action];
  if(profile.role!=='stick')return;
  const extra=profile.stickButtons;
  if(action==='groundBrake')return extra?.groundBrake??extra?.reverseDetentBrake;
  if(action==='dropBomb'||action==='gear'||action==='bail')return extra?.[action];
  return stickButtons[action];
}

export function pilotPad(devices:Devices,primary?:Gamepad){
  if(primary?.connected){
    const role=identifyController(primary).role;
    if(role!=='pedals' && role!=='throttle')return primary;
  }
  let first:Gamepad|undefined,priority=0;
  for(const pad of devices){
    if(!pad?.connected)continue;
    const profile=identifyController(pad);
    const rank=profile.id==='honeycomb_alpha'?5:profile.role==='yoke'?4:
      profile.role==='stick'?(profile.isGenericFallback?2:3):
      profile.role==='gamepad' && (pad.mapping==='standard'||profile.id==='xbox_standard')?1:0;
    if(rank>priority){priority=rank;first=pad;}
  }
  return first;
}

const axes:Partial<Record<KeyAction,AxisAction[]>>={
  pitchUp:['pitch'],pitchDown:['pitch'],rollLeft:['roll'],rollRight:['roll'],yawLeft:['yaw'],yawRight:['yaw'],
  throttleUp:['throttle','throttle2'],throttleDown:['throttle','throttle2'],groundBrake:['leftBrake','rightBrake'],
  propFiner:['propPitchAxis'],propCoarser:['propPitchAxis'],coolingOpen:['coolingAxis'],coolingClose:['coolingAxis'],
  flapsUp:['flapsAxis'],flapsDown:['flapsAxis']
};

/** Resolve against the live devices rather than the names saved on capture.
 * A missing custom button disables that action's factory button in flight. */
export function actionLabel(action:KeyAction,bindings:ControlBindingsState,mode:PilotMode='auto',
  devices:Devices=pads(),primary?:Gamepad,invertPitch=false):string{
  const keyboard=()=>formatKeyCode(getEffectiveKey(bindings,action));
  if(mode==='keyboard'||mode==='touch')return keyboard();
  const device=(key:string)=>devices.find(p=>p?.connected && deviceKeyForGamepad(p)===key);
  const binding=bindings.buttons[action];
  if(binding){
    const {buttonIndex,modifier}=binding;
    const pad=device(binding.deviceKey);
    if(!pad?.buttons[buttonIndex] || (modifier!==undefined && !pad.buttons[modifier]))return keyboard();
    return (modifier===undefined?'':buttonLabel(pad,modifier)+' + ')+buttonLabel(pad,buttonIndex);
  }
  for(const axis of axes[action]??[]){
    const custom=bindings.axes[axis];
    if(custom && Number.isFinite(device(custom.deviceKey)?.axes[custom.axisIndex])){
      const label='Axis '+custom.axisIndex;
      if(axis==='pitch')return label+(((action==='pitchUp')!==invertPitch)!==custom.inverted?' ↓':' ↑');
      if(axis==='roll'||axis==='yaw')return label+(action.endsWith('Left')!==custom.inverted?' ←':' →');
      return label;
    }
  }
  const active=pilotPad(devices,primary);
  const companion=(role:string)=>devices.find(p=>p?.connected && identifyController(p).role===role);
  const factory=(pad:Gamepad,profile:ControllerProfile)=>{
    const index=defaultButton(profile,action);
    if(index===undefined||!pad.buttons[index])return;
    // A chord's second button can still be pressed alone. Its modifier cannot.
    for(const b of Object.values(bindings.buttons)){
      if(b && (b.modifier===index || (b.modifier===undefined && b.buttonIndex===index)) &&
         b.deviceKey===deviceKeyForGamepad(pad))return;
    }
    return buttonLabel(pad,index);
  };
  if(active){
    const profile=identifyController(active);
    const label=factory(active,profile);
    if(label)return label;
    const axis=axes[action]?.[0];
    const stick=profile.role==='gamepad'?'Left stick':profile.role==='yoke'?'Yoke':'Stick';
    if(axis==='pitch' && active.axes.length>=2)return stick+((action==='pitchUp')!==invertPitch?' ↓':' ↑');
    if(axis==='roll' && active.axes.length>=1)return stick+(action==='rollLeft'?' ←':' →');
    if(axis==='yaw' && profile.role==='gamepad' && active.axes.length>=3)
      return 'Right stick'+(action==='yawLeft'?' ←':' →');
    if(axis==='throttle' && profile.role==='stick' && sampleFlightStick(active,profile).throttle!==null)
      return 'Throttle';
  }
  if(action==='groundBrake' && companion('pedals'))return 'Toe brakes';
  const quadrant=companion('throttle');
  if(quadrant){
    if(action==='throttleUp'||action==='throttleDown')return 'Throttle';
    return factory(quadrant,identifyController(quadrant))??keyboard();
  }
  return keyboard();
}
