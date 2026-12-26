import type {MissionConfig} from '../types';
import type {EvacAircraft,EvacHud,EvacMission} from './EvacMission';
import type {Formation} from './Formation';
import {multiplayer} from '../net/MultiplayerClient';

type Link=Pick<typeof multiplayer,'players'|'mySeat'|'playerId'|'getLatestSnapshot'|'getInterpolatedWingmen'>;
type Flight=Pick<Formation,'flightId'|'joinedId'>;
type Stop=[owner:string,seconds:number,delivered:boolean];
type Frame={t:number,p:EvacHud['phase'],s:number,w:number,b:number,pilot:string,stops:Stop[]};
const round=(n:number)=>Math.round(n*1000)/1000;
const player=(id:unknown)=>typeof id==='string' && id.length<100;
const positive=(n:unknown)=>typeof n==='number' && Number.isFinite(n) && n>=0 && n<10000;

function valid(frame:Frame){
  if(!frame || !positive(frame.t) || !positive(frame.s) || !positive(frame.w) || frame.w<1 ||
    frame.s>frame.w || !positive(frame.b) || frame.b>1 || !player(frame.pilot) ||
    !Array.isArray(frame.stops) || frame.stops.length>3 ||
    !frame.stops.every(s=>Array.isArray(s) && s.length===3 && player(s[0]) &&
      positive(s[1]) && typeof s[2]==='boolean' && (!s[2] || !!s[0])))return false;
  if(frame.stops.length<3)return frame.p==='pickup';
  return frame.p==='failed' || frame.p==='extract' ||
    (frame.p==='success' && frame.stops.some(s=>s[2]) && frame.stops.every(s=>!s[0] || s[2]));
}

/** The host owns the clock and three groups. Each group boards one aircraft,
 * keeps its weight until its own tender pass, and can only be delivered once.
 * No requests to award points, load a raft or complete the sortie are sent. */
export class EvacCoop{
  readonly guest:boolean;
  private readonly own:string;
  private stops:Stop[]=[];
  private boarding='';
  private previous?:Frame;
  private planes=new Map<string,EvacAircraft>();
  private local:{own:number,delivered:number,boarding?:string}={own:0,delivered:0};
  constructor(private flight:Flight,private mission:EvacMission,
    readonly config:NonNullable<MissionConfig['volcano']>,private net:Link=multiplayer){
    this.guest=net.mySeat==='wingman';
    this.own=net.playerId??'lead';
    mission.hud.team=this.local;
  }

  get passengers(){return this.local.own;}
  get time(){return this.mission.time;}

  snapshot():Frame{
    const h=this.mission.hud;
    return {t:round(this.time),p:h.phase,s:round(h.seconds),w:h.window,b:round(h.loading),
      pilot:this.boarding,stops:this.stops};
  }

  private read(own:EvacAircraft){
    const id=this.flight.joinedId;
    const extra=this.net.getLatestSnapshot()?.extra;
    const frame=extra?.evac as Frame;
    if(id===undefined || extra?.flightId!==id || !frame || frame===this.previous){
      this.mission.update(0,own);
      return;
    }
    if(!valid(frame) || frame.t<this.time || frame.stops.length<this.stops.length)return;
    this.previous=frame;
    this.boarding=frame.pilot;
    this.stops=frame.stops;
    this.mission.follow(own,frame.t,frame.p,frame.s,frame.w,frame.b,
      this.stops.map(([owner,seconds])=>({saved:!!owner,seconds})));
  }

  private lead(dt:number,own:EvacAircraft){
    const h=this.mission.hud,planes=this.planes;
    planes.clear();
    planes.set(this.own,own);
    const wing=(id:string)=>this.net.players.some(p=>p.id===id && p.ready && p.seat==='wingman');
    for(const w of this.net.getInterpolatedWingmen(undefined,350)){
      if(w.flightId!==this.flight.flightId || w.name!=='free' || w.pose.hull<=0 || !wing(w.id))continue;
      const {pos,vel}=w.pose;
      planes.set(w.id,{x:pos.x,y:pos.y,z:pos.z,speed:Math.hypot(vel.x,vel.z)*1.94384,
        onWater:w.onWater===true && pos.y<9 && pos.y>=-5});
    }
    // A pilot leaving the room must not make extraction impossible. Never
    // transfer passengers merely because a position packet arrived late.
    for(const stop of this.stops)if(stop[0] && !stop[2] && stop[0]!==this.own && !wing(stop[0]))stop[0]=this.own;
    const inside=(plane:EvacAircraft)=>Math.hypot(plane.x-h.x,plane.z-h.z)<=h.radius;
    let acting=own,allow=false;
    if(h.phase==='pickup'){
      const eligible=(p:EvacAircraft)=>inside(p) && p.onWater && p.speed<=h.speedLimit;
      const current=planes.get(this.boarding);
      let next='';
      if(current && eligible(current))next=this.boarding;
      else for(const [id,p] of planes)if(eligible(p)){next=id;break;}
      if(next && next!==this.boarding)this.mission.resetBoarding();
      if(next)this.boarding=next;
      acting=planes.get(this.boarding)??own;
    }else if(h.phase==='extract'){
      for(const stop of this.stops){
        const p=planes.get(stop[0]);
        if(!stop[2] && p && inside(p) && p.y<100 && p.y>=-5){
          stop[2]=true;
          acting=p;
        }
      }
      allow=this.stops.every(s=>!s[0] || s[2]);
    }
    this.mission.update(dt,acting,allow);
    if(acting!==own)this.mission.update(0,own);
    if(this.stops.length<h.log.length){
      for(const row of h.log.slice(this.stops.length))this.stops.push([row.saved?this.boarding:'',round(row.seconds),false]);
      // Earlier pickups may be on the far side of the chart at extraction.
      if(this.mission.hud.phase==='extract'){
        for(const [id,p] of planes)if(this.stops.some(s=>s[0]===id)){
          const crossing=Math.ceil(Math.hypot(p.x-h.x,p.z-h.z)/42);
          h.window=h.seconds=Math.max(h.window,Math.min(360,crossing+70));
        }
      }
    }
    if(!h.loading)this.boarding='';
  }

  update(dt:number,own:EvacAircraft){
    if(this.guest)this.read(own);
    else this.lead(dt,own);
    const h=this.mission.hud;
    this.local.own=this.local.delivered=0;
    for(let i=0;i<this.stops.length;i++){
      const [id,,delivered]=this.stops[i];
      if(delivered)this.local.delivered+=h.log[i].people;
      else if(id===this.own)this.local.own+=h.log[i].people;
    }
    this.local.boarding=this.boarding && this.boarding!==this.own
      ?this.net.players.find(p=>p.id===this.boarding)?.name??'Wingman':undefined;
    return h;
  }
}
