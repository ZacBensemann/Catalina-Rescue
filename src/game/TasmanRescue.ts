export type TasmanRescueStatus={
  phase:'signal'|'approach'|'flare'|'pickup'|'saved'|'lost';
  seconds:number;
  distance:number;
  progress:number;
};

const start=180,standOff=40,approachTime=12,pickupTime=6;
const epsilon=1e-9;

/** Two distinct calls guide the rescue launch. A held control at the
 * instant of sinking, or during the approach, cannot fire the next flare. */
export class TasmanRescue {
  private phase:TasmanRescueStatus['phase']='signal';
  private remaining=30;
  private distance=start;
  private held=true;

  step(dt:number,signal:boolean):void{
    if(!Number.isFinite(dt) || dt<0 || this.phase==='saved' || this.phase==='lost')return;
    const pressed=signal && !this.held;
    this.held=signal;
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

  get status():TasmanRescueStatus{
    return {phase:this.phase,seconds:Math.max(0,Math.ceil(this.remaining-epsilon)),
      distance:this.distance,progress:(start-this.distance)/start};
  }
}
