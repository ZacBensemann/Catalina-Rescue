import {alpineRoutes} from './AlpineRoutes.ts';

export type AlpinePilot={id:string,x:number,y:number,z:number,speed:number,onWater:boolean};
export type AlpineRescueState={
  routeIndex:number, practice:boolean,
  phase:'search'|'approach'|'pickup'|'saved'|'lost',
  seconds:number, progress:number, by?:string, scout?:string,
  rescued:number, score:number, holds?:[string,number][]
};
export type AlpineRescueView=AlpineRescueState & {
  x:number,y:number,z:number,distance:number,bearing:number,height:number,
  ownProgress:number,hint:string,objective:string,name:string,viaFinal:boolean
};

const duration=360,epsilon=1e-8;
const idOK=(v:unknown):v is string=>typeof v==='string' && v.length>0 && v.length<=128;
const range=(v:number,max:number)=>Number.isFinite(v)&&v>=0&&v<=max;
const done=(s:AlpineRescueState)=>s.phase==='saved'||s.phase==='lost';
const siteRange=(p:{x:number,z:number},t:{x:number,z:number})=>Math.hypot(p.x-t.x,p.z-t.z);

/** A single shared objective. Hold timers belong to pilots, so switching
 * aircraft or arriving mid-rescue cannot inherit another pilot's time. */
export class AlpineRescue {
  private state:AlpineRescueState;
  private readonly route:typeof alpineRoutes[number];
  constructor(routeIndex:number,practice=false){
    if(!Number.isInteger(routeIndex)||!alpineRoutes[routeIndex])routeIndex=0;
    this.route=alpineRoutes[routeIndex];
    this.state={routeIndex,practice,phase:practice?'approach':'search',seconds:duration,progress:0,rescued:0,score:0};
  }

  snapshot():AlpineRescueState{
    const s=this.state;
    return {...s,holds:s.holds?.map(([id,value])=>[id,value])};
  }

  update(dt:number,pilots:readonly AlpinePilot[]):AlpineRescueState{
    const s=this.state;
    if(done(s)||!(dt>0)||!Number.isFinite(dt))return this.snapshot();
    const search=s.phase==='search',target=search?this.route.ridge:this.route.raft;
    const step=Math.min(dt,s.seconds),holdTime=search?2:4;
    let best=0,error=Infinity,by:string|undefined;
    const holds:[string,number][]=[];
    for(const p of pilots){
      if(!idOK(p.id)||!Number.isFinite(p.y)||!Number.isFinite(p.speed)||p.speed<0 ||
        holds.length>=16 || holds.some(row=>row[0]===p.id))continue;
      const d=siteRange(p,target),height=p.y-this.route.ridge.y;
      if(!Number.isFinite(d))continue;
      if(search){
        if(p.onWater!==false || d>400 || height<70 || height>460)continue;
      }else if(p.onWater!==true || d>75 || p.speed>=7 || Math.abs(p.y)>10)continue;
      const previous=s.holds?.find(row=>row[0]===p.id)?.[1]??0;
      const value=previous+step/holdTime;
      holds.push([p.id,value]);
      const miss=search?d/400:(d/75+p.speed/7)*.5;
      if(!by || value>best || value===best && (miss<error || miss===error && p.id<by)){
        best=value;by=p.id;error=miss;
      }
    }
    // If a hold completes on the last tick, grant the pickup first.
    s.seconds=Math.max(0,s.seconds-step);
    s.holds=holds.length?holds:undefined;
    s.progress=best;
    s.by=by;
    if(!search)s.phase=best?'pickup':'approach';
    if(best+epsilon>=1){
      s.holds=undefined;
      if(search){
        s.scout=by;
        s.phase='approach';
        s.progress=0;
        s.by=undefined;
        s.score=300+Math.round(200*(1-error));
      }else{
        s.phase='saved';
        s.progress=1;
        s.rescued=3;
        s.score+=1000+Math.round(s.seconds*2)+Math.round(250*(1-error));
      }
    }
    if(s.seconds<epsilon && s.phase!=='saved'){
      s.seconds=s.progress=0;
      s.phase='lost';
      s.holds=s.by=undefined;
    }
    return this.snapshot();
  }

  /** Accept a first snapshot at any stage (late join), then only move
   * forward in mission time. No untrusted position controls the route. */
  sync(value:unknown):boolean{
    if(!value||typeof value!=='object'||done(this.state))return false;
    const s=value as AlpineRescueState;
    if(s.routeIndex!==this.state.routeIndex || s.practice!==this.state.practice ||
      !['search','approach','pickup','saved','lost'].includes(s.phase) ||
      !range(s.seconds,this.state.seconds) || !range(s.progress,1) ||
      !Number.isInteger(s.score)||!range(s.score,2470) ||
      s.rescued!==(s.phase==='saved'?3:0) ||
      s.by!==undefined&&!idOK(s.by) || s.scout!==undefined&&!idOK(s.scout))return false;
    if(s.practice && (s.scout || s.phase==='search') ||
       s.phase==='search' && s.scout || this.state.scout && this.state.scout!==s.scout ||
       !s.practice && s.phase!=='search' && s.phase!=='lost' && !s.scout ||
       s.phase==='lost' && s.seconds!==0 || !done(s) && s.seconds===0)return false;
    if(s.holds!==undefined && (!Array.isArray(s.holds)||s.holds.length>16))return false;
    const holds:[string,number][]=[];
    for(const row of s.holds??[]){
      if(!Array.isArray(row)||row.length!==2||!idOK(row[0])||!range(row[1],s.progress)||
        row[1]===0 || row[1]>=1 || holds.some(h=>h[0]===row[0]))return false;
      holds.push([row[0],row[1]]);
    }
    if(s.phase==='saved'){
      if(s.progress!==1||!s.by||holds.length||s.score<1000)return false;
    }else{
      if(s.score>500 || !s.scout && s.score!==0 || s.progress>=1 ||
         s.phase==='pickup' && !s.progress ||
         s.progress>0 && !['pickup','search'].includes(s.phase) ||
         s.progress>0 && !holds.some(([id,v])=>id===s.by && v===s.progress) ||
         !s.progress && s.by!==undefined)return false;
    }
    const {routeIndex,practice,phase,seconds,progress,by,scout,rescued,score}=s;
    this.state={routeIndex,practice,phase,seconds,progress,by,scout,rescued,score,holds:holds.length?holds:undefined};
    return true;
  }

  view(p:AlpinePilot):AlpineRescueView{
    const s=this.state,{ridge,raft,final,name}=this.route;
    const search=s.phase==='search'||s.phase==='lost'&&!s.practice&&!s.scout;
    // The final waypoint is advisory. A wingman already at the raft can
    // pick up directly, and flying past the turn never sends a pilot back.
    const viaFinal=!search&&!done(s)&&!p.onWater&&siteRange(p,final)>450 &&
      (p.x-final.x)*(raft.x-final.x)+(p.z-final.z)*(raft.z-final.z)<0;
    const target=search?ridge:viaFinal?final:raft;
    const x=target.x,z=target.z,y=search?ridge.y:viaFinal?final.y:0;
    const distance=siteRange(p,target),height=p.y-(search?ridge.y:0);
    const bearing=(Math.atan2(x-p.x,p.z-z)*180/Math.PI+360)%360;
    const ownProgress=s.phase==='saved'&&s.by===p.id?1:s.holds?.find(row=>row[0]===p.id)?.[1]??0;
    const objective=s.phase==='saved'?'3 hikers rescued':s.phase==='lost'?'Rescue timed out':
      search?'Search the ridge':viaFinal?'Line up over the lake':p.onWater?'Recover the hikers':'Land near the raft';
    const glide=Math.max(0,distance-790)*final.y/(siteRange(final,raft)-790);
    const error=p.y-glide-2;
    const path=Math.abs(error)<Math.max(6,.09*glide)?'On slope':(error>0?'High ':'Low ')+Math.round(Math.abs(error))+' m';
    const hint=done(s)?s.score+' points':
      search?ownProgress?'Hold the search pass · '+((1-ownProgress)*2).toFixed(1)+' s':
      height<70?'Climb '+Math.ceil(70-height)+' m to the search band':
      height>460?'Descend '+Math.ceil(height-460)+' m to the search band':'Pass within 400 m · Hold 2 s':
      viaFinal?'Descend to '+Math.round(final.y)+' m above the lake':
      !p.onWater?height<10?'Ease the nose up · Settle on the lake':
        distance<790?'Fly past and circle for another approach':path+' · Land short of the raft':
      distance>75?'Taxi within 75 m of the raft':p.speed>=7?'Slow below 13 kt':
      'Hold alongside · '+((1-ownProgress)*4).toFixed(1)+' s';
    return {...this.snapshot(),x,y,z,distance,bearing,height,objective,hint,ownProgress,name,viaFinal};
  }
}
