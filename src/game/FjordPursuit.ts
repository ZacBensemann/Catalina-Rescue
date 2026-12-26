import type {AlpinePilot} from './AlpineRescue.ts';
import {fjordRoutes,fjordLockSeconds} from './FjordRoutes.ts';
import {FjordHunters,type HunterPose} from './FjordHunters.ts';
export type {HunterPose} from './FjordHunters.ts';

export type FjordState={
  phase:'recon'|'escape'|'safe'|'lost',routeIndex:number,point:number,
  seconds:number,score:number,lock:number,lockTarget?:string,
  reason?:'tagged'|'timeout',hunters:HunterPose[]
};
export type FjordView=FjordState & {
  x:number,y:number,z:number,distance:number,bearing:number,name:string,
  radius:number,total:number,routeName:string,hint:string,objective:string
};

const duration=360,ceiling=300;
const done=(s:FjordState)=>s.phase==='safe'||s.phase==='lost';
const bounded=(x:number,min:number,max:number)=>Number.isFinite(x)&&x>=min&&x<=max;
const idOK=(id:unknown):id is string=>typeof id==='string'&&id.length>0&&id.length<=128;
const finishBonus=(seconds:number)=>500+Math.floor(seconds*2);
const poseOK=(h:HunterPose)=>!!h && bounded(h.x,-60000,60000) && bounded(h.z,-60000,60000) &&
  bounded(h.y,0,15000) && bounded(h.heading,-Math.PI,Math.PI) &&
  bounded(h.pitch,-.6,.6) && bounded(h.bank,-1.15,1.15);
const copyPose=({x,y,z,heading,pitch,bank}:HunterPose)=>({x,y,z,heading,pitch,bank});

export function validFjordState(value:unknown):value is FjordState{
  if(!value||typeof value!=='object')return false;
  const s=value as FjordState;
  if(!Number.isInteger(s.routeIndex)||!fjordRoutes[s.routeIndex])return false;
  const last=fjordRoutes[s.routeIndex].points.length-1;
  if(!['recon','escape','safe','lost'].includes(s.phase)||
    !Number.isInteger(s.point)||!bounded(s.point,0,last)||!bounded(s.seconds,0,duration)||
    !Number.isInteger(s.score)||!bounded(s.lock,0,1)||
    !Array.isArray(s.hunters)||s.hunters.length!==(s.point===0?0:2)||
    (s.point!==0 && (!poseOK(s.hunters[0])||!poseOK(s.hunters[1]))))return false;
  const safe=s.phase==='safe',lost=s.phase==='lost',tagged=s.reason==='tagged';
  if(!lost && s.reason!==undefined || lost && !tagged && (s.reason!=='timeout'||s.seconds!==0)||
    s.phase==='recon' && s.point!==0 || s.phase==='escape' && s.point===0 || safe && s.point!==last ||
    !done(s) && s.seconds===0 || tagged!==(s.lock===1) || s.point===0 && s.lock!==0 ||
    (s.lock>0?!idOK(s.lockTarget):s.lockTarget!==undefined))return false;
  const passed=s.point+(safe?1:0);
  return bounded(s.score-(safe?finishBonus(s.seconds):0),passed*100,passed*150);
}

/** A single race against two hunters. Only the host advances time, chooses
 * targets or awards points. Guests steer using the shared course index. */
export class FjordPursuit {
  private readonly route:typeof fjordRoutes[number];
  private readonly terrain:(x:number,z:number)=>number|null;
  private readonly pair:FjordHunters;
  private state:FjordState;
  constructor(routeIndex:number,terrain:(x:number,z:number)=>number|null){
    if(!Number.isInteger(routeIndex)||!fjordRoutes[routeIndex])routeIndex=0;
    this.route=fjordRoutes[routeIndex];
    this.terrain=terrain;
    this.pair=new FjordHunters(terrain,fjordLockSeconds(routeIndex));
    this.state={phase:'recon',routeIndex,point:0,seconds:duration,score:0,lock:0,hunters:[]};
  }

  get routeIndex(){return this.state.routeIndex;}

  snapshot():FjordState{
    return {...this.state,hunters:this.state.hunters.map(copyPose)};
  }

  update(dt:number,pilots:readonly AlpinePilot[],visibility:number):FjordState{
    const s=this.state;
    if(done(s)||!Number.isFinite(dt)||dt<=0)return this.snapshot();
    const active:AlpinePilot[]=[];
    for(const p of pilots){
      if(!idOK(p.id)||p.onWater!==false||!bounded(p.speed,0,500)||
        !bounded(p.x,-24000,24000)||!bounded(p.z,-40000,24000)||!bounded(p.y,0,15000)||
        p.y<=(this.terrain(p.x,p.z)??0)||active.some(a=>a.id===p.id))continue;
      active.push(p);
      if(active.length===16)break;
    }
    const step=Math.min(dt,s.seconds),mist=bounded(visibility,0,1)?1-visibility:0;
    s.seconds=Math.max(0,s.seconds-step);
    if(s.phase==='escape'){
      // The AI integrates at most one second per call. Don't lose pursuit
      // time on a long simulation tick or combine two simultaneous locks.
      for(let left=step;left>1e-9;left-=1){
        if(this.pair.step(Math.min(1,left),active,mist)){
          s.phase='lost';s.reason='tagged';
          break;
        }
      }
      s.lock=this.pair.lock;
      s.lockTarget=this.pair.lockTarget;
    }
    const target=this.route.points[s.point];
    let passer:AlpinePilot|undefined,error=Infinity;
    if(s.phase!=='lost')for(const p of active){
      if(p.y>ceiling || Math.hypot(p.x-target.x,p.z-target.z)>target.radius)continue;
      const miss=Math.abs(p.y-target.y);
      if(miss<error || miss===error && passer && p.id<passer.id){
        passer=p;error=miss;
      }
    }
    if(passer){
      // Every aircraft first enters at the rim. Reward matching the marker
      // altitude rather than the distance to its centre on that frame.
      s.score+=100+Math.round(Math.max(0,50-error*.5));
      if(s.phase==='recon'){
        this.pair.step(0,[passer],mist,this.route.start.heading);
        s.hunters=this.pair.hunters;
        s.phase='escape';
      }
      if(s.point===this.route.points.length-1){
        s.phase='safe';s.score+=finishBonus(s.seconds);
      }else s.point++;
    }
    if(s.seconds<1e-8&&!done(s)){
      s.phase='lost';s.reason='timeout';s.seconds=0;
    }
    return this.snapshot();
  }

  sync(value:unknown):boolean{
    if(!validFjordState(value)||done(this.state))return false;
    const s=value,prev=this.state,safe=s.phase==='safe';
    if(s.routeIndex!==prev.routeIndex||s.point<prev.point||s.seconds>prev.seconds)return false;
    const passed=s.point-prev.point+(safe?1:0);
    const gain=s.score-prev.score-(safe?finishBonus(s.seconds):0);
    if(!bounded(gain,passed*100,passed*150))return false;
    this.state={phase:s.phase,routeIndex:s.routeIndex,point:s.point,seconds:s.seconds,
      score:s.score,lock:s.lock,lockTarget:s.lockTarget,reason:s.reason,hunters:s.hunters.map(copyPose)};
    return true;
  }

  view(p:AlpinePilot):FjordView{
    const s=this.state,total=this.route.points.length;
    const {x,y,z,radius,name}=this.route.points[s.point];
    const distance=Math.hypot(x-p.x,z-p.z);
    const bearing=(Math.atan2(x-p.x,p.z-z)*180/Math.PI+360)%360;
    const objective=s.phase==='safe'?'Escaped':s.phase==='lost'?(s.reason==='tagged'?'Tagged':'Time up'):
      s.phase==='recon'?'Buzz the scout boat':s.point===total-1?'Escape the pursuit':'Reach the next marker';
    const hint=done(s)?s.score+' points':
      s.lock>0?s.lockTarget===p.id?'Break hard · Hide behind a ridge':'Wingman tracked · Keep moving':
      p.y>ceiling?'Descend below 300 m ASL over water':
      'Pass within '+radius+' m · Aim for '+y+' m ASL';
    return {...this.snapshot(),x,y,z,radius,name,total,routeName:this.route.name,distance,bearing,objective,hint};
  }
}
