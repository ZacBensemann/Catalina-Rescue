import {decodePovHat, identifyController, povHatAxisIndex} from './ControllerDrivers.ts';

type Direction='up'|'down'|'left'|'right';
export type MenuPadEvent={
  action:Direction|'accept'|'back'|'start';
  kind:'pad'|'stick';
  index:number;
};
type Device={
  id:string;
  mapping:string;
  role:'pad'|'stick'|'yoke'|undefined;
  seen:number;
  armed:boolean;
  pressed:boolean;
  direction?:Direction;
  repeatAt:number;
};

function deviceRole(pad:Gamepad):Device['role']{
  const profile=identifyController(pad);
  if(profile.role==='pedals'||profile.role==='throttle')return;
  if(profile.id==='generic_stick' && /pedal|throttle|rudder|quadrant/i.test(pad.id))return;
  // A yoke can advertise the standard mapping despite its POV axis.
  if(profile.id==='generic_stick' && pad.mapping==='standard' && !/stick|yoke|hotas|flight/i.test(pad.id))return 'pad';
  if(profile.role==='stick'||profile.role==='yoke')return profile.role;
  if(pad.mapping==='standard'||profile.id==='xbox_standard'||profile.id==='playstation_standard')return 'pad';
}

function down(pad:Gamepad,index:number){
  const button=pad.buttons[index];
  return !!button && (button.pressed || button.value>=.5);
}

export {deviceRole as menuDeviceRole, down as menuButtonDown};

/** Sample every device even when another one wins the frame. A held trigger
 * must never turn into a new press after a dialog change or hot swap. */
export class MenuPad {
  private devices=new Map<number,Device>();
  private frame=0;

  reset():void{
    this.devices.clear();
  }

  poll(pads:readonly (Gamepad|null)[],nowMs:number):MenuPadEvent|undefined{
    this.frame++;
    let event:MenuPadEvent|undefined;
    for(const pad of pads){
      if(!pad || pad.connected===false)continue;
      const {id,index,mapping}=pad;
      let device=this.devices.get(index);
      if(!device || device.id!==id || device.mapping!==mapping){
        device={id,mapping,role:deviceRole(pad),seen:0,armed:false,pressed:false,repeatAt:0};
        this.devices.set(index,device);
      }
      device.seen=this.frame;
      if(!device.role)continue;
      const kind=device.role==='pad'?'pad':'stick';
      const action=this.sample(pad,device,nowMs);
      if(action && !event)event={action,kind,index};
    }
    for(const [index,device] of this.devices){
      if(device.seen!==this.frame)this.devices.delete(index);
    }
    return event;
  }

  private sample(pad:Gamepad,device:Device,now:number):MenuPadEvent['action']|undefined{
    const standard=device.role==='pad';
    const button=down(pad,1)?'back':down(pad,0)?'accept':standard && down(pad,9)?'start':undefined;
    let x=0,y=0;
    if(standard){
      x=Number(down(pad,15))-Number(down(pad,14));
      y=Number(down(pad,13))-Number(down(pad,12));
    }else{
      const hatAxis=povHatAxisIndex(pad,identifyController(pad));
      const raw=hatAxis!==undefined?pad.axes[hatAxis]:undefined;
      // Some drivers zero-fill unused axes. Zero isn't a POV detent.
      if(raw){
        const hat=decodePovHat(raw);
        x=hat.x;
        y=-hat.y;
      }
    }
    const analog=!x && !y;
    if(analog){
      x=pad.axes[0]||0;
      y=pad.axes[1]||0;
    }
    const magnitude=Math.max(Math.abs(x),Math.abs(y));
    if(!device.armed){
      device.armed=!button && magnitude<=.35;
      return;
    }
    const edge=button && !device.pressed;
    device.pressed=!!button;
    // A small overlap keeps analog jitter near diagonals from bypassing repeat.
    let vertical=Math.abs(y)>=Math.abs(x);
    if(analog && device.direction && Math.abs(Math.abs(x)-Math.abs(y))<.08){
      vertical=device.direction==='up'||device.direction==='down';
    }
    const direction:Direction=vertical ? (y<0?'up':'down') : (x<0?'left':'right');
    const held=direction===device.direction;
    if(magnitude<(held ? .35 : .6)){
      device.direction=undefined;
      return edge?button:undefined;
    }
    if(!held || now>=device.repeatAt){
      device.direction=direction;
      device.repeatAt=now+(held?120:400);
      if(!button)return direction;
    }
    return edge?button:undefined;
  }
}
