import {Quaternion,Vector3} from 'three';
import {CarrierLaunch} from './CarrierLaunch.ts';
import {carrierRoute} from './CarrierRoutes.ts';
import type {PacificMap} from '../world/PacificMaps';
import type {FlightDynamics} from '../physics/FlightDynamics';

type Inputs=Parameters<FlightDynamics['step']>;
export type DeckHud={
  phase:'approach'|'bolter'|'arrest'|'service'|'ready'|'launch'|'success'|'failed';
  shipX:number;shipZ:number;distance:number;line:number;glide:number;
  speed:number;sink:number;bank:number;seconds:number;wire:number;
  attempt:number;score:number;hint:string;
};

const wires=[90,78,66],hook=4,aim=wires[1]-hook,deck=18,wheels=deck+1.5;
const slope=Math.tan(3.5*Math.PI/180);
const clean={terrainDamage:0,splashDamage:0};
const smooth=(t:number)=>t*t*(3-2*t);

/** The ship moves north. Every contact, including a wire crossing, is
 * measured in the ship's frame. Airspeed and sink stay in world units. */
export class DeckQualification {
  readonly hud:DeckHud;
  impactReason?:string;
  private readonly flight:FlightDynamics;
  private readonly route:ReturnType<typeof carrierRoute>;
  private rail?:CarrierLaunch;
  private readonly previous=new Vector3();
  private readonly probe=new Vector3();
  private readonly wind=new Vector3();
  private touchdown=false;
  private run=0;
  private startLine=0;
  private startZ=0;
  private entrySpeed=0;
  private entrySink=0;
  private entryBank=0;
  private clock=0;
  private drift=0;
  private railOrigin=0;
  private railDrift=0;

  constructor(flight:FlightDynamics,map?:PacificMap){
    this.flight=flight;
    this.route=carrierRoute(map);
    this.hud={phase:'approach',shipX:this.route.x,shipZ:this.route.z,distance:826,
      line:0,glide:0,speed:101,sink:2.8,bank:0,seconds:0,wire:0,attempt:0,score:0,hint:''};
    this.final();
  }

  private final(){
    const h=this.hud,f=this.flight;
    h.attempt++;
    h.phase='approach';
    h.shipZ=this.route.z;
    h.wire=h.score=h.seconds=this.clock=0;
    h.hint='ON GLIDE';
    this.touchdown=false;
    f.configureLand('corsair','air',new Vector3(h.shipX-4,wheels+(900-aim)*slope,h.shipZ+900),0,true);
    f.quaternion.setFromAxisAngle(this.probe.set(1,0,0),-.045);
    f.velocity.set(0,-2.8,-52);
    f.flaps=1;
    f.throttle=.27;
    Object.assign(f.telemetry,{airspeedMs:52,airspeedKnots:101,verticalSpeedMs:-2.8,flaps:1,pitchDeg:-2.58});
    this.measure();
  }

  private measure(){
    const h=this.hud,f=this.flight;
    h.distance=f.position.z-h.shipZ-aim;
    h.line=f.position.x-h.shipX+4;
    h.glide=f.position.y-wheels-slope*Math.max(0,h.distance);
    h.speed=f.telemetry.airspeedKnots;
    h.sink=-f.velocity.y;
    h.bank=f.telemetry.bankDeg;
  }

  private fail(reason:string){
    this.impactReason=this.hud.hint=reason;
    this.hud.phase='failed';
    this.hud.score=0;
  }

  private capture(wire:number){
    const h=this.hud,f=this.flight;
    h.wire=wire;
    h.phase='arrest';
    h.hint='WIRE '+wire+' · THROTTLE IDLE';
    this.startLine=h.line;
    this.startZ=f.position.z-h.shipZ;
    this.entrySpeed=-f.velocity.z-this.drift;
    // At 100 kt the arresting gear pays out roughly 52 m.
    this.run=Math.min(92,this.entrySpeed*this.entrySpeed/38);
    this.clock=0;
    h.score=Math.max(100,Math.round(800-55*Math.abs(wire-2)-30*Math.abs(h.line)
      -5*Math.abs(h.speed-100)-30*Math.abs(this.entrySink-2.8)
      -8*Math.abs(this.entryBank)-75*(h.attempt-1)));
  }

  private crew(dt:number){
    const h=this.hud,f=this.flight;
    const arrest=h.phase==='arrest';
    const duration=arrest?2*this.run/this.entrySpeed:8;
    const t=Math.min(1,this.clock/duration);
    const progress=arrest?1-(1-t)**2:smooth(t);
    const to=arrest?this.startZ-this.run:105;
    f.position.set(h.shipX-4+this.startLine*(1-progress),wheels,h.shipZ+this.startZ+(to-this.startZ)*progress);
    f.velocity.set(0,0,-this.drift+(arrest?-this.entrySpeed*(1-t):(to-this.startZ)*6*t*(1-t)/duration));
    f.angularVelocity.set(0,0,0);
    f.quaternion.rotateTowards(this.neutral,1.5*dt);
    f.grounded=f.onRunway=true;
    f.groundHeight=deck;
    f.throttle=.1;
    f.flaps=arrest?1-progress:0;
    f.telemetry.flaps=f.flaps;
    f.telemetry.bankDeg=0;
    f.telemetry.pitchDeg=0;
    f.telemetry.airspeedMs=f.velocity.length();
    f.telemetry.airspeedKnots=f.telemetry.airspeedMs*1.94384;
    f.telemetry.verticalSpeedMs=0;
    this.measure();
    if(!arrest)h.seconds=Math.max(0,Math.ceil(duration-this.clock));
    if(t<1)return;
    this.clock=0;
    if(arrest){
      h.phase='service';
      h.hint='CREW SERVICING';
      h.seconds=8;
      this.startZ=to;
      this.startLine=0;
    }else{
      this.railOrigin=h.shipZ;
      this.rail=new CarrierLaunch(f,'corsair',h.shipX,h.shipZ);
      this.railDrift=this.drift;
      f.velocity.z=-this.railDrift;
      h.phase='ready';
      h.hint='POWER TO 90%';
      h.seconds=0;
    }
  }
  private readonly neutral=new Quaternion();

  private launch(args:Inputs,priorZ:number){
    const h=this.hud,f=this.flight,rail=this.rail!;
    // Translate to the existing stationary catapult's frame and back.
    f.position.z+=this.railOrigin-priorZ;
    f.velocity.z+=this.railDrift;
    args[4]=this.wind.copy(args[4]);
    args[4].z+=this.drift;
    const hit=rail.step(...args);
    const impact=rail.impactReason;
    f.position.z+=h.shipZ-this.railOrigin;
    this.railDrift=this.drift;
    f.velocity.z-=this.railDrift;
    this.measure();
    if(impact || hit.terrainDamage>=100 || f.telemetry.isOnWater)this.fail(impact??'Launch impact');
    else if(!f.wheelBrake){
      h.phase='launch';
      h.hint=f.grounded?'LAUNCH · HOLD POWER':'CLIMB TO 55 M';
      if(f.position.y>=55 && f.position.z<h.shipZ-135 && f.velocity.y>0){
        h.phase='success';
        h.hint='CARRIER QUALIFIED';
        h.score+=200;
      }
    }
    return hit;
  }

  private collision(z:number){
    const f=this.flight,h=this.hud;
    // Test the Corsair's wingtips, fuselage and nose against the deck
    // and island. At most 50 ms elapse between physics samples.
    for(let i=-3;i<=4;i++){
      const q=this.probe.set(i===4?0:i*6.2/3,0,i===4?-4:-.6).applyQuaternion(f.quaternion);
      const x=h.line-4+q.x,y=f.position.y+q.y,w=z+q.z;
      if(y<=18.4 && Math.abs(x)<=19 && Math.abs(w)<=135)return 'Carrier deck impact';
      const offset=Math.abs(x-16);
      if((offset<4.5 && y<29 && Math.abs(w+9)<24) ||
         (offset<6 && y<36 && Math.abs(w+23)<12) ||
         (offset<3.4 && y<38 && Math.abs(w-3)<6) ||
         (offset<1 && y<53 && Math.abs(w+22)<2))return 'Carrier tower impact';
    }
  }

  step(...args:Inputs){
    const h=this.hud,f=this.flight;
    if(h.phase==='success'||h.phase==='failed')return clean;
    const dt=Math.min(.05,args[0]),priorZ=h.shipZ;
    if(dt<=0)return clean;
    this.clock+=dt;
    h.shipZ=Math.max(this.route.z-this.route.distance,priorZ-this.route.speed*dt);
    this.drift=(priorZ-h.shipZ)/dt;
    if(this.rail)return this.launch(args,priorZ);
    if(h.phase==='arrest'||h.phase==='service'){
      this.crew(dt);
      return clean;
    }
    this.previous.copy(f.position);
    let before=this.previous.z-priorZ;
    const sink=-f.velocity.y;
    if(h.phase==='approach')args[1]={...args[1],trimPitch:args[1].trimPitch+.06};
    const hit=f.step(...args);
    const p=f.position,z=p.z-h.shipZ;
    this.measure();
    const impact=this.collision(z);
    if(impact || hit.terrainDamage>=100 || f.telemetry.isOnWater){
      this.fail(impact??(f.groundHeight===null?'Water impact':'Hard deck landing'));
      return hit;
    }
    const over=Math.abs(z)<=135 && Math.abs(p.x-h.shipX)<=19;
    if(!over || p.y>wheels+1){
      f.groundHeight=null;
      f.onRunway=f.grounded=false;
    }
    if(over && p.y<=wheels && !this.touchdown){
      const slip=Math.abs(f.velocity.dot(f.getRightVector(this.probe)));
      if(f.gearState!=='DOWN')this.fail('Landing gear not locked down');
      else if(Math.max(sink,h.sink)>5.5 || Math.abs(h.bank)>9 || slip>8 ||
        f.telemetry.pitchDeg< -8 || p.y<wheels-.4)this.fail('Hard deck landing');
      if(this.impactReason)return hit;
      // If the wheels touched part way through the frame, skip cables
      // crossed in the air even at 20 Hz.
      if(this.previous.y>wheels)before+=(z-before)*(this.previous.y-wheels)/(this.previous.y-p.y);
      this.touchdown=true;
      this.entrySink=h.sink;
      this.entryBank=h.bank;
      p.y=wheels;
      f.velocity.y=0;
      f.groundHeight=deck;
      f.onRunway=f.grounded=true;
      if(h.speed<78 || h.speed>125 || Math.abs(h.line)>5 || -f.velocity.z<this.drift+25)h.phase='bolter';
    }
    if(h.phase==='approach' && this.touchdown && over && p.y<=wheels+.15 && Math.abs(h.line)<=5){
      const wire=wires.findIndex(w=>before+hook>=w && z+hook<=w);
      if(wire>=0){
        this.capture(wire+1);
        return hit;
      }
    }
    if(h.phase==='bolter' || z+hook<wires[2] || h.distance>1200 || this.clock>=60){
      h.phase='bolter';
      h.hint=f.throttle<.9?'BOLTER · FULL POWER':'CLIMB TO 55 M';
      if(p.y>=55 && (z< -135 || Math.abs(h.line)>45 || h.distance>1200 || this.clock>=60))this.final();
    }else{
      const band=Math.max(1.5,h.distance*.009);
      h.hint=f.gearState!=='DOWN'?'GEAR DOWN': Math.abs(h.bank)>9?'LEVEL WINGS':
        Math.abs(h.line)>5?(h.line>0?'CORRECT LEFT':'CORRECT RIGHT'):
        h.speed<78?'SLOW · ADD POWER':h.speed>125?'FAST · REDUCE POWER':
        h.glide< -band || h.sink>5.5?'LOW · ADD POWER':h.glide>band?'HIGH · REDUCE POWER':'ON GLIDE';
    }
    return hit;
  }
}
