import type {CircuitTrial} from './CircuitTrial';
import type {Conditions,Difficulty} from '../types';
import type {PacificMap} from '../world/PacificMaps';
import {itinerary,heading,metres,blend,type Fix,type Passage,type FieldMode} from './NatureRoutes.ts';
import {NatureScene} from '../graphics/NatureScene.ts';
import {Quaternion,Vector3} from 'three';
import {CargoContract} from './CargoContract.ts';

export type NatureMode=FieldMode;
export type NatureHud=Fix & {
  mode:FieldMode;
  phase:'playing'|'success'|'failed';
  crashed?:boolean;
  payloadKg?:number;
  diversion?:{x:number,z:number,name:string,seconds:number};
  title:string;
  objective:string;
  detail:string;
  radius:number;
  progress:number;
  score:number;
  seconds:number;
  rescued:number;
};
type Sample={position:Fix,velocity:Fix,onWater:boolean,bankDeg:number,wave?:number,
  waveAt?:(x:number,z:number)=>number,quaternion?:Quaternion};
const titles={canyon:'Canyon Run',hurricane:'Hurricane Hunter',search:'Search and Rescue',emergency:'Emergency Landing',cargo:'Island Freight'};
const limits={canyon:215,hurricane:260,search:285,emergency:95,cargo:0};
const rules={
  cadet:  {time:1.35,spot:390,strip:82,zone:300,band:115},
  veteran:{time:1,spot:320,strip:68,zone:240,band:90},
  ace:    {time:.82,spot:250,strip:55,zone:185,band:70},
};
const ratio=(v:number)=>Math.max(0,Math.min(1,v));
const knots=(v:Fix)=>Math.hypot(v.x,v.z)*1.94384;
const bankBonus=100;

// FlightDynamics measures positive bank with the right wing down. Sample
// at the same plane crossing as the timer, taking the short arc past ±180°.
function bankMatch(g:Passage,before:number,after:number,fraction:number){
  if(g.maneuver!=='left' && g.maneuver!=='right')return false;
  const delta=(after-before+540)%360-180;
  const angle=((before+delta*fraction+540)%360-180)*(g.maneuver==='right'?1:-1);
  return angle>=30 && angle<=90;
}

/** Mission-specific objectives use aircraft samples only. No changes to thrust,
 * position or the pilot's controls. Each route can be retried from its seed. */
export class NatureMission{
  trial?:CircuitTrial;
  onCross?:(index:number,before:Fix,after:Fix,fraction:number)=>void;
  private racing=false;
  private crossing?:number;
  private readonly trialPosition=new Vector3();
  readonly spawn:Fix & {heading:number};
  readonly hud:NatureHud;
  readonly gates:Passage[];
  readonly group;
  private readonly art:NatureScene;
  private readonly cargo?:CargoContract;
  private readonly previous:Fix;
  private readonly priorRotation=new Quaternion();
  private priorBank=0;
  private bankNoticeUntil=0;
  private readonly rule:typeof rules[Difficulty];
  private elapsed=0;
  private index=0;
  private found=false;
  private held=0;
  private lastSink=0;
  private landed=false;
  private lastSignal=0;
  private nextPing=0;
  private readonly area={x:0,z:0};
  private readonly raft={x:0,y:0,z:0};

  constructor(mode:FieldMode,map:PacificMap,seed:number,difficulty:Difficulty,ground:(x:number,z:number)=>number){
    const {origin,gates}=itinerary(mode,map,seed,ground);
    this.gates=gates;
    this.rule=rules[difficulty];
    const first=gates[0];
    this.previous={...origin};
    this.spawn={...origin,heading:heading(origin,first)};
    this.priorRotation.setFromAxisAngle(new Vector3(0,1,0),this.spawn.heading);
    // Extra bends on the mountain maps add about 1.2 km. Preserve the
    // shorter courses' pace requirement in either direction.
    let seconds=limits[mode];
    if(mode==='canyon'){
      const length=gates.reduce((d,g,i)=>d+metres(g,gates[i-1]??origin),0);
      seconds=Math.max(seconds,length/45);
    }
    this.hud={mode,phase:'playing',title:titles[mode],objective:'',detail:'',score:0,progress:0,
      x:first.x,y:first.y,z:first.z,radius:first.radius,seconds:Math.ceil(seconds*this.rule.time),rescued:0};
    if(mode==='search'){
      // Dispatch reports a search area, never a bearing directly to the raft.
      const angle=(seed>>>0)*2.3999632297;
      this.area.x=first.x+Math.sin(angle)*410;
      this.area.z=first.z+Math.cos(angle)*410;
      this.spawn.heading=heading(origin,this.area);
    }
    if(mode==='emergency')first.radius=this.hud.radius=this.rule.strip;
    if(mode==='cargo')this.cargo=new CargoContract(seed,difficulty,origin,gates,this.hud);
    this.art=new NatureScene(mode,gates,this.rule.zone,this.rule.band);
    this.group=this.art.group;
    this.update(0,{position:origin,velocity:{x:0,y:0,z:0},bankDeg:0,onWater:false});
  }

  dispose(){this.art.dispose();}

  waves(time:number,seaState:number,windX=0,windZ=0,daylight=1){
    if(this.hud.mode==='canyon')this.art.waves(time,seaState,windX,windZ,daylight);
  }

  get checkpoint(){return this.index;}

  /** The referee owns race time, placings and the finish. Race laps never
   * write a solo time or ghost, even when the pilot completes every gate. */
  setRace(){
    if(this.hud.mode!=='canyon')return;
    this.racing=true;
    this.trial=undefined;
  }

  raceReset(index:number):Fix & {heading:number}{
    if(!this.racing)throw new Error('Only a Canyon race has checkpoints');
    const count=this.gates.length;
    this.index=Number.isFinite(index)?Math.max(0,Math.min(count-1,Math.trunc(index))):0;
    const gate=this.gates[this.index];
    // Recover at the last cleared throat. Keep the same remaining leg
    // even on a long straight, where crashing must never buy a shortcut.
    const prior=this.gates[this.index-1];
    const start={...this.spawn};
    if(prior){
      start.x=prior.x+45*prior.nx;
      start.z=prior.z+45*prior.nz;
      start.y=prior.y;
      start.heading=heading(start,gate);
    }
    const {x,y,z}=start;
    Object.assign(this.previous,{x,y,z});
    this.priorRotation.setFromAxisAngle(new Vector3(0,1,0),start.heading);
    this.priorBank=this.bankNoticeUntil=0;
    this.crossing=undefined;
    const h=this.hud;
    h.phase='playing';
    h.crashed=false;
    h.progress=this.index/count;
    this.pass({position:this.previous,velocity:{x:0,y:0,z:0},onWater:false,bankDeg:0});
    return start;
  }

  private end(success:boolean,summary:string){
    const h=this.hud;
    h.phase=success?'success':'failed';
    h.objective=summary;
    if(success){
      h.progress=1;
      const bonus=Math.round(h.seconds/this.rule.time)*3;
      h.score+=bonus;
      h.detail='Time bonus +'+bonus+' · '+Math.round(this.elapsed)+' s in flight';
    }else h.detail='Retry to fly the same route';
  }

  private search(dt:number,s:Sample){
    const h=this.hud,p=s.position,q=this.raft,g=this.gates[0];
    // A constrained current keeps the raft within the surveyed water margin.
    q.x=g.x+18*Math.sin(this.elapsed*.035);
    q.z=g.z+14*Math.cos(this.elapsed*.048);
    q.y=s.waveAt?.(q.x,q.z)??s.wave??(.5*Math.sin(this.elapsed*1.6));
    const d=metres(p,q), speed=knots(s.velocity);
    if(!this.found && d<=this.rule.spot && p.y<=180){
      this.found=true;
      h.score=400;
    }
    if(!this.found){
      h.x=this.area.x;h.z=this.area.z;h.y=110;h.radius=650;
      if(this.elapsed>=this.nextPing){
        this.lastSignal=Math.round(100*ratio(1-d/2350));
        this.nextPing=this.elapsed+2;
      }
      const flare=this.elapsed%14;
      h.objective='Sweep below 180 m · Signal '+this.lastSignal+'%';
      h.detail=p.y>180?'Descend to spot the raft':flare<5?'Red flare active · Follow smoke':'Next flare in '+Math.ceil(14-flare)+' s';
    }else{
      h.x=q.x;h.z=q.z;h.y=2;h.radius=g.radius;
      const loading=d<=h.radius && s.onWater && speed<=25;
      if(loading)this.held+=dt;
      else if(d>h.radius || p.y>6 || speed>25)this.held=0;
      h.progress=.5+.5*ratio(this.held/3);
      h.objective=loading?'Boarding · '+Math.floor(100*ratio(this.held/3))+'%':'Survivors spotted · '+g.name;
      h.detail=loading?'Hold steady for 3 survivors':!s.onWater?'Land near the flare · Taxi at ≤25 kt':'Taxi within '+g.radius+' m · '+Math.ceil(speed)+' / 25 kt';
      if(this.held>=3-1e-7){
        h.rescued=3;
        h.score+=900;
        this.end(true,'Three survivors aboard');
      }
    }
    this.art.raft(q,this.elapsed,this.found,s.waveAt);
  }

  private emergency(dt:number,s:Sample){
    const p=s.position,g=this.gates[0],h=this.hud;
    const dx=p.x-g.x,dz=p.z-g.z;
    const along=dx*g.nx+dz*g.nz,cross=Math.abs(dx*g.nz-dz*g.nx);
    if(!this.landed){
      const approach=Math.max(0,Math.round(-along));
      h.objective='Left engine out · Land between buoys';
      h.detail=cross>g.radius?'Correct drift · '+Math.round(cross)+' m off centre':
        approach>500?'Aim for '+Math.round(approach*.052)+' m altitude · Flaps full':'Idle · Wings level · Ease down';
      if(s.onWater){
        if(Math.abs(along)>this.rule.zone || cross>g.radius){
          this.end(false,'Touchdown outside the buoy lane');
          return;
        }
        this.landed=true;
        const precision=ratio(1-.5*(cross/g.radius+Math.abs(along)/this.rule.zone));
        const smooth=ratio(1-this.lastSink/8-Math.abs(s.bankDeg)/30);
        h.score=Math.round(300+precision*700+smooth*600);
      }else if(along>this.rule.zone){
        this.end(false,'Overshot the landing lane');
        return;
      }
      this.lastSink=Math.max(0,-s.velocity.y);
    }
    if(this.landed){
      h.objective='Touchdown · Throttle idle';
      h.detail='Slow to 25 kt · '+Math.round(knots(s.velocity))+' kt';
      this.held=s.onWater && knots(s.velocity)<=25?this.held+dt:0;
      h.progress=.7+.3*ratio(this.held);
      if(this.held>=1-1e-7)this.end(true,'Single-engine landing complete');
    }
    this.art.buoys(this.elapsed,s.waveAt);
  }

  private pass(s:Sample){
    const h=this.hud,p=s.position,a=this.previous;
    const g=this.gates[this.index],canyon=h.mode==='canyon';
    let cleared=false,precision=0;
    if(canyon){
      const rotation=s.quaternion??this.priorRotation;
      for(const obstacle of this.art.obstacles){
        if(obstacle.intersects(a,p,this.priorRotation,rotation)){
          h.crashed=true;
          if(this.racing)h.objective='Clipped a stone arch';
          else this.end(false,'Clipped a stone arch');
          return;
        }
      }
      this.priorRotation.copy(rotation);
      const da=(a.x-g.x)*g.nx+(a.z-g.z)*g.nz;
      const db=(p.x-g.x)*g.nx+(p.z-g.z)*g.nz;
      if(da<0 && db>=0){
        const f=da/(da-db);
        const x=blend(a.x,p.x,f)-g.x,z=blend(a.z,p.z,f)-g.z,y=blend(a.y,p.y,f);
        const dx=x*g.nz-z*g.nx;
        if(this.art.inOpening(g,dx,y) && y>3 && !s.onWater){
          this.crossing=f;
          cleared=true;
          precision=ratio(1-Math.hypot(dx/g.radius,(y-g.y)/g.y));
        }
      }
    }else{
      // A weather reading is collected anywhere within the requested
      // cylinder. Successive stations cannot be farmed by circling the eye.
      const d=metres(g,p),dy=Math.abs(g.y-p.y);
      cleared=d<=g.radius && dy<=this.rule.band && !s.onWater;
      precision=ratio(1-dy/this.rule.band);
    }
    if(cleared){
      if(!this.racing)h.score+=Math.round(150+150*precision);
      // Style points are solo-only. The race referee and ghost recorder
      // receive the same validated crossing irrespective of the bank.
      if(canyon && !this.racing && bankMatch(g,this.priorBank,s.bankDeg,this.crossing!)){
        h.score+=bankBonus;
        this.bankNoticeUntil=this.elapsed+1.5;
      }
      h.progress=++this.index/this.gates.length;
      if(canyon && this.onCross){
        const {x,y,z}=p;
        this.onCross(this.index-1,{...a},{x,y,z},this.crossing!);
      }
      if(this.index===this.gates.length){
        if(this.racing){
          h.objective='All gates cleared';
          h.detail='Awaiting results';
          this.art.pass(this.index,this.elapsed);
          return;
        }
        this.end(true,canyon?'All gates cleared':'Both storm transects complete');
        if(canyon && this.bankNoticeUntil>this.elapsed)h.detail='Bank +'+bankBonus+' · '+h.detail;
        return;
      }
    }
    const next=this.gates[this.index];
    h.x=next.x;h.y=next.y;h.z=next.z;h.radius=next.radius;
    const suffix=' · '+(this.index+1)+'/'+this.gates.length;
    if(canyon){
      const past=(p.x-next.x)*next.nx+(p.z-next.z)*next.nz>0;
      h.objective=(past?'Missed · Turn back':next.name)+suffix;
      const correction=p.y>next.y+9?'Descend to':p.y<next.y-9?'Climb to':'Hold';
      const roll=next.maneuver==='left' || next.maneuver==='right';
      const cue=!this.racing && !past && this.bankNoticeUntil>this.elapsed?'Bank +'+bankBonus:
        !this.racing && !past && roll?'Bank '+next.maneuver+' 30–90° +'+bankBonus:
        Math.round(knots(s.velocity))+' kt ground';
      h.detail=correction+' '+next.y+' m · '+cue;
    }else{
      h.objective=next.name+suffix;
      const action=p.y<next.y-this.rule.band?'Climb':p.y>next.y+this.rule.band?'Descend':'Hold';
      h.detail=action+' · '+(next.y-this.rule.band)+'–'+(next.y+this.rule.band)+' m';
    }
    this.art.pass(this.index,this.elapsed);
  }

  update(dt:number,s:Sample,assisted=false,conditions?:Conditions):NatureHud{
    const h=this.hud;
    if(h.phase!=='playing'||!Number.isFinite(dt)||dt<0)return h;
    if(this.racing && (h.crashed || this.index===this.gates.length))return h;
    if(!this.racing)dt=Math.min(dt,h.seconds);
    this.crossing=undefined;
    this.elapsed+=dt;
    if(!this.racing)h.seconds-=dt;
    if(this.cargo){
      const summary=this.cargo.step(dt,s);
      if(summary)this.end(true,summary);
      this.art.cargo(this.elapsed,h.progress>=.5,!!h.diversion,s.waveAt);
    }else if(h.mode==='search')this.search(dt,s);
    else if(h.mode==='emergency')this.emergency(dt,s);
    else this.pass(s);
    if(!this.racing && h.seconds<=1e-7 && h.phase==='playing')this.end(false,'Time expired');
    if(!this.racing && this.trial && !h.crashed){
      // Record only validated crossings. The exact intersection fraction
      // keeps splits independent of render rate, even on a skipped frame.
      const {x,y,z}=s.position;
      this.trial.step(this.elapsed,this.trialPosition.set(x,y,z),s.quaternion??this.priorRotation,
        assisted,conditions,this.crossing);
    }
    this.previous.x=s.position.x;
    this.previous.y=s.position.y;
    this.previous.z=s.position.z;
    this.priorBank=s.bankDeg;
    return h;
  }
}
