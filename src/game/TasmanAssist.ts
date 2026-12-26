import {Vector3} from 'three';
import type {FlightDynamics} from '../physics/FlightDynamics';
import type {PilotInput} from '../types';

const limit=(n:number,max=1)=>Math.max(-max,Math.min(max,n));
const mix=(manual:number,assist:number)=>limit(manual+assist*Math.max(0,1-2*Math.abs(manual)));
export const touchdownOffset=700;

/** Final approach and taxi steering for the Tasman flying boat. */
export class TasmanAssist {
  private readonly forward=new Vector3();
  private water=false;
  private slope=0;

  control(_dt:number,f:FlightDynamics,input:PilotInput,x:number,z:number,wind:Vector3,waveY:number):PilotInput{
    const p=f.position,v=f.velocity,w=f.angularVelocity,t=f.telemetry;
    const dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);
    const nose=f.getForwardVector(this.forward);
    const error=Math.atan2(dx*-nose.z+dz*nose.x,dx*nose.x+dz*nose.z);
    const speed=Math.hypot(v.x,v.z);
    const h=p.y-waveY-2.15;
    let pitch=0,roll=0,yaw=0,throttle=0,flaps=0;
    // Stay in taxi mode when a trough briefly unloads the hull.
    if(t.isOnWater || (h<.25 && speed<16))this.water=true;
    if(h>8)this.water=false;
    if(this.water){
      const target=Math.min(10,Math.max(0,(d-33)*.09));
      throttle=(target-speed)*.2+.023*target;
      // A fast planing hull coasts a long way. If the estimated stopping
      // distance exceeds the remaining run, bleed speed in a gentle arc.
      const arc=Math.min(.78,Math.max(0,(speed*speed*.68+40-d)/145));
      yaw=d<20?0:limit((error+arc)*1.4+w.y*.65,.7);
    }else{
      // Capture a glide from the point of engagement. Aim 90 m short to
      // account for horizontal travel while reducing sink in the flare.
      if(!this.slope)this.slope=Math.min(.17,Math.max(.07,h/Math.max(100,d-touchdownOffset-90)));
      const cross=(v.x*dz-v.z*dx)/Math.max(d,1);
      const bank=limit(cross*3,Math.min(16,2+h*.75));
      roll=limit((bank-t.bankDeg)*.04+w.z*.36,.7);
      yaw=limit(cross*.055+w.y*.35+Math.max(0,1-h/40)*(v.x*-nose.z+v.z*nose.x)*.08,.55);
      const air=Math.hypot(v.x-wind.x,v.z-wind.z);
      const glide=h-Math.max(0,d-touchdownOffset-90)*this.slope;
      const sink=Math.min(Math.max(.7,.6+h*.19),Math.max(1.2,speed*this.slope+glide*.36));
      pitch=limit((-sink-v.y)*.085-w.x*.5+.01,.5);
      throttle=.23+(33-air)*.085;
      flaps=1;
    }
    return {...input,flaps,throttle:Math.max(0,Math.min(1,throttle)),useAbsoluteThrottle:true,throttleDelta:0,
      pitch:mix(input.pitch,pitch),roll:mix(input.roll,roll),yaw:mix(input.yaw,yaw)};
  }
}
