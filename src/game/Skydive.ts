// Coordinates use each region's local datum. Negative terrain denotes
// water even when the surface of a second lake sits above that datum.
export const DZ_X=-127,DZ_Z=34,DZ_RADIUS=50,MIN_JUMP=600,MAX_RANGE=1600;
export type DropZone={x:number,y:number,z:number};
export const MOTUEKA:DropZone=Object.freeze({x:DZ_X,y:11,z:DZ_Z});
export const distanceToDZ=(x:number,z:number,zone:DropZone=MOTUEKA)=>Math.hypot(x-zone.x,z-zone.z);
const clamp=(n:number)=>Number.isFinite(n)?Math.max(-1,Math.min(1,n)):0;
const reserve=240,openingTime=2;
const tau=2*Math.PI,g=9.81;
const ramp=(n:number)=>Math.max(0,Math.min(1,n));
const follow=(value:number,target:number,rate:number,h:number)=>
  value+(target-value)*(1-Math.exp(-rate*h));
type Manoeuvre='glide'|'dive'|'spiral'|'roll'|'flare'|'stall'|'recovery';

/** Local coordinates are east, up, south. Heading is clockwise from north. */
export class Skydive {
  x:number;y:number;z:number;yaw:number;
  vy=0;
  agl:number;
  phase:'freefall'|'opening'|'canopy'|'landed'='freefall';
  score=0;
  distance:number;
  safe=false;
  speed=26;
  // Game attitude relative to the neutral glide, radians. Right bank and
  // nose-up pitch are positive. Keep bank unwrapped through a complete roll.
  bank=0;
  pitch=0;
  steering=0;
  drive=0;
  brake=0;
  manoeuvre:Manoeuvre='glide';
  get airspeed(){return Math.hypot(this.speed,this.vy);}
  private fallTime=0;
  // One envelope for the edge grade and the air sweeping past the helmet.
  // Keep it independent of the dive speed reached later under canopy.
  get rush(){
    if(this.phase!=='freefall' && this.phase!=='opening')return 0;
    const exit=this.fallTime*4.5;
    const slipstream=exit*Math.exp(1-exit);
    const unloaded=1-ramp(this.inflation*1.55);
    return ramp(.61*slipstream+.16*ramp(exit)+.84*ramp(-this.vy/48))*unloaded*unloaded;
  }
  flare=0;
  impactSpeed=0;
  private inflation=0;
  private entryVy=0;
  private spiral=0;
  private roll=0;
  private rollRemaining=0;
  private lastRollSide=0;
  private level=0;
  public readonly zone:DropZone;

  constructor(x:number,y:number,z:number,yaw:number,zone:DropZone=MOTUEKA){
    this.x=x;this.y=y;this.z=z;this.yaw=yaw;
    this.zone=zone;
    this.agl=Math.max(0,y-zone.y);
    this.distance=distanceToDZ(x,z,zone);
  }

  private clearance(floor:number,waterLevel?:(x:number,z:number)=>number){
    const surface=floor<0 ? waterLevel?.(this.x,this.z)??0 : floor;
    this.agl=Math.max(0,this.y-surface);
    return surface;
  }

  private fly(h:number){
    const {drive,brake,steering}=this;
    // A spiral needs sustained bank in the direction of the pull. Opposite
    // steering unloads the wing while it crosses level, even at full stick.
    const side=Math.sign(steering);
    const aligned=ramp((side*Math.sin(this.bank-this.level)-.32)/.4);
    const pull=ramp((Math.abs(steering)-.62)/.38)*(1-brake)*aligned;
    this.spiral=follow(this.spiral,pull,pull>this.spiral ? .66 : 2.8,h);
    // Latch only the held direction. A digital reversal can skip neutral
    // entirely and must still be able to initiate an opposite roll.
    if(drive<.65 || Math.abs(steering)<.6)this.lastRollSide=0;
    if(!this.roll && side!==this.lastRollSide && drive>.9 && Math.abs(steering)>.9 &&
       this.airspeed>=21 && this.agl>75 && (this.bank-this.level)*steering>.72){
      this.roll=this.lastRollSide=side;
      this.rollRemaining=tau;
    }
    if(this.roll){
      // Momentum carries the game wing through inverted flight. Bleed
      // speed in the rotation and finish on the same side of level.
      const angle=Math.min(this.rollRemaining,(2.5+this.airspeed*.037)*h);
      this.bank+=angle*this.roll;
      this.rollRemaining-=angle;
      if(!this.rollRemaining){
        this.level+=tau*this.roll;
        this.roll=0;
      }
    }else{
      const target=steering*(.83+.53*this.spiral)*(1-.79*brake);
      // Ease into the slew limit. A hard clamp would make equal opposing
      // taps oscillate between level and the first turn, biasing heading.
      this.bank+=3*h*Math.tanh((this.level+target-this.bank)*1.5);
    }
    const bank=this.bank-this.level;
    const lean=Math.sin(bank);
    const load=1-Math.cos(bank);
    const rate=lean*g*(1.48+.84*this.spiral)/Math.max(5.1,this.speed);
    // A held brake drains horizontal energy. The wing can arrest its
    // descent briefly, then loses pressure and settles into a deep sink.
    const stall=ramp((brake-.74)/.26)*ramp((3.5-this.speed)/3.5);
    const assist=brake*ramp((12-this.agl)/3)*ramp((12-this.speed)/4)*
      ramp((.62-Math.abs(bank))/.34);
    this.flare=assist;
    const trim=7*(1-brake)+13.7*drive;
    const goal=trim+this.spiral*(1-brake)*(12-5*drive);
    // During acceleration, pitch down to pay for the extra kinetic energy.
    // A fast pull-out converts part of that energy back to height. The rest
    // is lost to drag. Keep acceleration bounded even at very low speed.
    const old=this.speed,vertical=this.vy;
    const accel=Math.max(-11,Math.min(5.5,(goal-old)*1.25));
    this.speed=Math.max(0,old+h*(accel-(this.roll?5.5:0)));
    const power=accel*(old+this.speed)*.5/g;
    const lift=power<0?-power*(.36+.55*brake):0;
    const sink=5.5+.9*drive+4.6*stall+this.spiral*14+Math.max(0,power);
    const targetVy=(-sink+lift)*(1-assist)-2*assist;
    const response=(targetVy-this.vy)*2.8-load*g;
    this.vy+=h*Math.max(-.8*g,Math.min(18,response));
    // The vertical response lags the pitch command. Limit acceleration
    // using the actual height lost this step so repeatedly pumping drive
    // and brake can't create energy. Keep a small drag loss in a dive.
    const descent=-(vertical+this.vy)*.5;
    const available=old*old+vertical*vertical-this.vy*this.vy+
      2*h*g*(descent-.08*Math.max(0,descent));
    if(this.speed*this.speed>available)this.speed=Math.sqrt(Math.max(0,available));
    const slope=Math.atan2(this.vy,Math.max(7,this.speed));
    const neutral=Math.atan2(-5.5,Math.max(7,trim));
    const attitude=clamp((slope-neutral)*.83+.26*brake-.14*drive-.17*this.spiral);
    this.pitch=follow(this.pitch,attitude,5,h);
    this.manoeuvre=this.roll?'roll':assist>.35?'flare':stall>.5?'stall':
      pull>.45 && this.spiral>.24?'spiral':brake>.18?'flare':
      drive>.35?'dive':this.spiral>.07 || this.vy< -7 || this.vy> -3?'recovery':'glide';
    return rate;
  }

  step(dt:number,turn:number,drive:number,deploy:boolean,ground:(x:number,z:number)=>number,
      waterLevel?:(x:number,z:number)=>number):void{
    if(this.phase==='landed' || !Number.isFinite(dt) || dt<0)return;
    turn=clamp(turn);
    drive=clamp(drive);
    this.clearance(ground(this.x,this.z),waterLevel);
    // Short steps keep steering, deployment and the reserve independent of
    // rendering cadence, including a slow frame at the edge of the field.
    while(dt>1e-10){
      const h=Math.min(dt,1/120);
      dt-=h;
      if(this.phase==='freefall' && (deploy || this.agl<=reserve)){
        this.phase='opening';
        this.entryVy=this.vy;
      }
      this.steering=turn;
      this.drive=Math.max(0,drive);
      this.brake=Math.max(0,-drive);
      const lastVy=this.vy;
      const oldSpeed=this.speed;
      let rate:number;
      if(this.phase==='freefall'){
        this.fallTime+=h;
        // Quadratic drag limits a belly-down fall to about 50 m/s.
        this.vy-=g*(1-(this.vy/50)**2)*h;
        this.speed=follow(oldSpeed,4*(1-this.brake)+12*this.drive,1.25,h);
        rate=turn*2.4;
      }else if(this.phase==='opening'){
        this.inflation=Math.min(1,this.inflation+h/openingTime);
        const t=this.inflation;
        const sink=5.5+.9*this.drive;
        this.vy=this.entryVy-(this.entryVy+sink)*t*t*(3-2*t);
        this.speed=follow(oldSpeed,7*(1-this.brake)+13*this.drive,1.25,h);
        rate=turn*1.55;
        if(t>=1-1e-10){
          this.phase='canopy';
          this.vy=-sink;
          // Finish the last fraction of trim during a neutral reserve opening.
          if(!drive && Math.abs(this.speed-7)<.3)this.speed=7;
        }
      }else{
        rate=this.fly(h);
      }
      const angle=rate*h;
      const heading=this.yaw+angle/2;
      this.yaw+=angle;
      const travel=(oldSpeed+this.speed)*.5*h;
      this.x+=Math.sin(heading)*travel;
      this.z-=Math.cos(heading)*travel;
      this.y+=(lastVy+this.vy)*.5*h;
      const floor=ground(this.x,this.z);
      const surface=this.clearance(floor,waterLevel);
      if(this.agl===0){
        this.land(floor,surface);
        return;
      }
    }
    this.distance=distanceToDZ(this.x,this.z,this.zone);
  }

  private land(floor:number,surface:number){
    this.distance=distanceToDZ(this.x,this.z,this.zone);
    this.impactSpeed=-this.vy;
    this.safe=floor>=0 && this.phase==='canopy' && this.impactSpeed<=7 &&
      this.speed<=12 && !this.roll && Math.abs(this.bank-this.level)<.72;
    if(this.safe){
      // A safe arrival earns partial credit out to 250 m. The inner field
      // rewards fine steering, and the final 100 points depend on the flare.
      const field=Math.max(0,1-this.distance/250);
      const aim=Math.max(0,1-this.distance/DZ_RADIUS);
      const flare=Math.max(0,Math.min(1,(5.5+this.vy)/3.5));
      this.score=Math.round(400*field+aim*(500+100*flare));
    }
    this.y=surface;
    this.vy=this.speed=0;
    this.phase='landed';
  }
}
