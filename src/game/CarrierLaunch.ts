import { Vector3 } from 'three';
import type { CarrierSite } from '../../server/carrier-sites.mjs';
export { teamCarrierSites } from '../../server/carrier-sites.mjs';
import type { FlightDynamics } from '../physics/FlightDynamics';
import type { Fighter } from '../types';

type DeckFighter=Exclude<Fighter,'mitchell'>;
const deck=18, bow=135, sternStart=105;

// The reef and the transverse valley need different open-water approaches.
export function carrierSite(map?:string):{x:number,z:number}{
  return {x:map==='coral'?-290:0,z:map==='rift'?520:map==='coral'?1120:1380};
}

/** A chocked, engine-running fighter on the port launch rail.
 * The rail only adds forward impulse. Tyre contact, rotation and lift
 * all come from the same aerodynamic model as a runway departure. */
export class CarrierLaunch {
  private readonly flight:FlightDynamics;
  private readonly x:number;
  private readonly z:number;
  private readonly side:number;
  private other?:CarrierSite;
  private readonly previous=new Vector3();
  private readonly probe=new Vector3();
  private readonly span:number;
  private rotating=true;
  private airTime=0;
  private readonly localWind=new Vector3();
  private launched=false;
  private clear=false;

  constructor(flight:FlightDynamics,model:DeckFighter,x:number,z:number,airborne?:boolean,reverse?:boolean);
  constructor(flight:FlightDynamics,model:Fighter|'catalina',x:number,z:number,airborne:true,reverse?:boolean);
  constructor(flight:FlightDynamics,model:Fighter|'catalina',x:number,z:number,airborne=false,reverse=false){
    this.flight=flight;
    this.side=reverse?-1:1;
    this.z=z;
    this.x=x;
    this.span=model==='catalina'?15.85:model==='mitchell'?10.3:model==='corsair'?6.2:model==='zero'?6:5.6;
    if(airborne){
      // Wingmen spawn off the lead's wing, never on the launch shuttle.
      this.launched=this.clear=true;
    }else{
      flight.configureLand(model,'runway',new Vector3(x-4*this.side,deck+1.5,z+sternStart*this.side),reverse?Math.PI:0);
      flight.wheelBrake=true;
    }
    this.previous.copy(flight.position);
  }

  get hint(){
    if(this.clear)return '';
    if(!this.launched)return 'DECK READY / POWER TO 90%';
    if(this.flight.grounded)return 'LAUNCH / HOLD POWER';
    return 'CLIMB / GEAR UP';
  }

  watchOther(site:CarrierSite){
    this.other=site;
  }

  get impactReason():string|undefined {
    const other=this.other;
    return this.checkShip(this.x,this.z,this.side) ??
      (other && this.checkShip(other.x,other.z,other.reverse?-1:1));
  }

  // Probe the fuselage, nose and wings at metre intervals. Sweeping the
  // last physics step prevents a fast return pass tunnelling through the mast.
  private checkShip(cx:number,cz:number,side:number):string|undefined {
    const f=this.flight, p=f.position, d=this.previous.distanceTo(p);
    if(p.y>54+this.span+d || Math.abs(p.x-cx)>23+this.span+d || Math.abs(p.z-cz)>136+this.span+d)return;
    const n=Math.max(1,Math.ceil(Math.min(d,30)));
    for(let i=0;i<=n;i++){
      const t=i/n, x=this.previous.x+(p.x-this.previous.x)*t-cx;
      const y=this.previous.y+(p.y-this.previous.y)*t;
      const z=this.previous.z+(p.z-this.previous.z)*t-cz;
      for(let j=-3;j<=4;j++){
        const q=this.probe.set(j===4?0:j*this.span/3,0,j===4?-4:-.6).applyQuaternion(f.quaternion);
        const u=(x+q.x)*side, v=y+q.y, w=(z+q.z)*side;
        if(v<=deck+.5 && Math.abs(u)<=19 && Math.abs(w)<=bow)return 'Carrier deck impact';
        const offset=Math.abs(u-16);
        if((offset<4.5 && v<29 && Math.abs(w+9)<24) ||
           (offset<6 && v<36 && Math.abs(w+23)<12) ||
           (offset<3.4 && v<38 && Math.abs(w-3)<6) ||
           (offset<1 && v<53 && Math.abs(w+22)<1))return 'Carrier tower impact';
      }
    }
  }

  step(...args:Parameters<FlightDynamics['step']>){
    const f=this.flight;
    this.previous.copy(f.position);
    if(this.clear)return f.step(...args);
    const [dt,input,,,wind]=args;
    const run=sternStart+(this.z-f.position.z)*this.side;
    if(!this.launched && f.throttle>=.90 && f.engineRunning){
      this.launched=true;
      f.wheelBrake=false;
    }
    // A catapult shuttle drives the first 160 m of the roll. Rotation
    // starts before the end of the stroke and the pilot takes over in flight.
    if(this.launched && run<160 && f.onRunway && f.grounded){
      f.velocity.z-=this.side*16*Math.min(.05,dt);
    }
    // Wind across the shielded launch lane blends into the local weather.
    if(!f.grounded)this.airTime+=dt;
    args[4]=this.localWind.copy(wind).multiplyScalar(Math.min(1,Math.max(this.airTime/4,(run-160)/220)));
    // Hand off once. Never re-engage rotation while flying back to the ship.
    if(!f.grounded && (f.position.y>=deck+10 || input.pitch<0 || input.roll || input.yaw))this.rotating=false;
    if(this.rotating){
      args[1]={...input,pitch:run>90?1:0,roll:0,yaw:0,flaps:Math.min(.35,Math.max(.15,input.flaps))};
    }
    const hit=f.step(...args);
    if(!this.launched){
      f.velocity.set(0,0,0);
      f.position.z=this.z+sternStart*this.side;
    }
    const ahead=(this.z-f.position.z)*this.side;
    if(ahead>bow || f.position.y>deck+6){
      f.onRunway=false;
      f.groundHeight=null;
    }
    if(ahead>275 || this.airTime>=4)this.clear=true;
    return hit;
  }
}
