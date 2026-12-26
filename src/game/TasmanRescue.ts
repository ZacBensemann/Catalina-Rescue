export type TasmanRescueStatus={
  phase:'signal'|'approach'|'flare'|'pickup'|'saved'|'lost';
  seconds:number;
  distance:number;
  progress:number;
  human?:boolean;
  hold?:number;
  rescuerId?:string;
  rescuer?:string;
  speedKnots?:number;
};
type PilotContact={id?:string,name?:string,distance:number,speed:number,wet:boolean};

const start=180,standOff=40,approachTime=12,pickupTime=6;
const epsilon=1e-9;

/** Two distinct calls guide the rescue launch. A held control at the
 * instant of sinking, or during the approach, cannot fire the next flare. */
export class TasmanRescue {
  private phase:TasmanRescueStatus['phase']='signal';
  private remaining=30;
  private distance=start;
  private held=true;
  private human:boolean;
  private hold=0;
  private pilot?:string;
  private callsign?:string;
  private speedKnots?:number;
  private progress=0;

  constructor(human=false){
    this.human=human;
    if(human){
      this.remaining=60;
      this.distance=99999;
    }
  }

  fallbackToLaunch():void{
    if(!this.human || this.phase==='saved' || this.phase==='lost')return;
    this.human=false;
    this.distance=start;
    this.hold=0;
    this.pilot=undefined;
    if(this.phase==='signal')this.remaining=Math.min(30,this.remaining);
    else{
      // The SOS reached the launch too. A replacement crew still needs
      // to approach and see a fresh flare, even after a partial pickup.
      this.phase='approach';
      this.remaining=approachTime;
    }
  }

  step(dt:number,signal:boolean,contact?:PilotContact):void{
    if(!Number.isFinite(dt) || dt<0 || this.phase==='saved' || this.phase==='lost')return;
    const pressed=signal && !this.held;
    this.held=signal;
    if(this.human){
      this.stepPilot(dt,pressed,contact);
      return;
    }
    if(pressed && this.phase==='signal'){
      this.phase='approach';
      this.remaining=approachTime;
    }else if(pressed && this.phase==='flare'){
      this.phase='pickup';
      this.remaining=pickupTime;
    }

    this.remaining-=dt;
    if(this.phase==='approach'){
      this.distance=standOff+(start-standOff)*Math.max(0,this.remaining)/approachTime;
      if(this.remaining>epsilon)return;
      this.phase='flare';
      this.distance=standOff;
      this.remaining+=18;
    }else if(this.phase==='pickup'){
      this.distance=standOff*Math.max(0,this.remaining)/pickupTime;
      if(this.remaining>epsilon)return;
      this.phase='saved';
      this.distance=this.remaining=0;
      return;
    }
    if(this.remaining<=epsilon){
      this.phase='lost';
      this.remaining=0;
    }
  }

  private stepPilot(dt:number,pressed:boolean,contact?:PilotContact){
    this.speedKnots=contact && Number.isFinite(contact.speed) && contact.speed>=0?Math.round(contact.speed*1.94384):undefined;
    this.distance=contact && Number.isFinite(contact.distance) && contact.distance>=0?contact.distance:99999;
    if(pressed && this.phase==='signal'){
      this.phase='approach';
      this.remaining=180;
    }else if(pressed && this.phase==='flare'){
      this.phase='pickup';
      this.remaining=90;
    }
    if(this.phase==='approach'){
      if(this.distance<=100){
        this.phase='flare';
        this.remaining=45;
        this.progress=.6;
      }else{
        this.progress=this.distance===99999?0:60/this.distance;
      }
    }else if(this.phase==='pickup'){
      // A missing sample, another aircraft, or a broken water contact
      // invalidates the previous hold. Never credit time after the deadline.
      const eligible=contact?.wet && this.distance<=60 && contact.speed>=0 && contact.speed<=12;
      if(!eligible || contact.id!==this.pilot)this.hold=0;
      this.pilot=eligible?contact.id:undefined;
      this.callsign=eligible?contact.name:undefined;
      if(eligible)this.hold+=Math.min(dt,this.remaining);
      if(this.hold>=3-epsilon){
        this.phase='saved';
        this.hold=3;
        this.remaining=0;
        this.progress=1;
        return;
      }
      this.progress=.6+.4*this.hold/3;
    }
    this.remaining-=dt;
    if(this.remaining<=epsilon){
      this.phase='lost';
      this.remaining=this.hold=0;
    }
  }

  get status():TasmanRescueStatus{
    const common={phase:this.phase,seconds:Math.max(0,Math.ceil(this.remaining-epsilon)),distance:this.distance};
    return this.human?{...common,human:true,hold:this.hold,progress:this.progress,
      ...(this.hold && this.pilot?{rescuerId:this.pilot,...(this.callsign?{rescuer:this.callsign}:{})}:{}),
      ...(this.speedKnots!==undefined?{speedKnots:this.speedKnots}:{})}
      :{...common,progress:(start-this.distance)/start};
  }
}
