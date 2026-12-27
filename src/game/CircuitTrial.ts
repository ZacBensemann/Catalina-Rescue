import {Group,Mesh,MeshBasicMaterial,Quaternion,Vector3} from 'three';
import {FormationPlane} from '../entities/FormationPlane.ts';
import type {Conditions,MissionConfig} from '../types';
import type {PacificMap} from '../world/PacificMaps';
import {activeProfile,listProfiles,profileKey,profilesSessionOnly} from './Profiles.ts';
import {recordBest} from './PersonalBests.ts';

// Milliseconds, position in decimetres, quaternion components in thousandths.
export type Pose=[number,number,number,number,number,number,number,number];
export type LapTrace={times:number[],poses:Pose[]};
type Lap=LapTrace & {division:string};
type PilotTime={name:string,time:number,own:boolean};
export type TrialHud={
  landmarks?:string[],
  replay?:{best:LapTrace,run:LapTrace},
  times:number[],previous?:number[],leaders:PilotTime[],elapsed:number,
  assisted:boolean,practice:boolean,ghost:boolean,summary:string,conditions:string,sessionOnly:boolean
};

const maxSamples=1800;
const maxEntries=16;
const savedLaps=new Map<string,Lap[]>();
const memoryOnly=new Set<string>();

export function raceTime(ms:number){
  const value=Math.round(ms/10);
  return Math.floor(value/6000)+':'+String(Math.floor(value%6000/100)).padStart(2,'0')+'.'+String(value%100).padStart(2,'0');
}

function valid(lap:Lap,gateCount:number){
  return lap && typeof lap.division==='string' && lap.division.length<=256 &&
    Array.isArray(lap.times) && lap.times.length===gateCount && lap.times.every((n,i)=>
      Number.isSafeInteger(n) && n>(i?lap.times[i-1]:0) && n<=86400000) &&
    Array.isArray(lap.poses) && lap.poses.length<=maxSamples+1 &&
    lap.poses.every((p,i)=>Array.isArray(p) && p.length===8 && p.every(Number.isSafeInteger) &&
      p[0]>(i?lap.poses[i-1][0]:-1) && p[0]<=lap.times[gateCount-1] &&
      Math.max(Math.abs(p[1]),Math.abs(p[2]),Math.abs(p[3]))<=300000 &&
      Math.abs(Math.hypot(p[4],p[5],p[6],p[7])-1000)<3);
}

function load(id:string,count:number){
  if(!memoryOnly.has(id) && !profilesSessionOnly()){
    try{
      const raw=localStorage.getItem(id);
      const parsed=raw && raw.length<=500000?JSON.parse(raw):[];
      if(Array.isArray(parsed))return (parsed as Lap[]).slice(0,maxEntries).filter(lap=>valid(lap,count));
    }catch{ /* Broken or blocked storage must not prevent a flight. */ }
  }
  return savedLaps.get(id)??[];
}

function save(id:string,records:Lap[]){
  // Retain lap times for all recent classes, with full traces for the three
  // most recent personal bests on each map. Keep a session copy on quota errors.
  const laps=records.slice(0,maxEntries).map((lap,i)=>i<3?lap:{...lap,poses:[]});
  savedLaps.set(id,laps);
  if(!profilesSessionOnly()){
    try{localStorage.setItem(id,JSON.stringify(laps));memoryOnly.delete(id);return;}
    catch{ /* The pilot can still race their best in this tab. */ }
  }
  memoryOnly.add(id);
}

function info(c:Conditions|undefined,weather:MissionConfig['weather']){
  const sky={golden_clear:'Clear',dynamic:'Dynamic',tropical_squall:'Squall'}[c?.weather??weather];
  return c?sky+' · '+c.windSpeed+' kt from '+c.windFrom+'°':sky+' · Default winds';
}

function sameConditions(a:Conditions|undefined,b:Conditions|undefined){
  return a?.windFrom===b?.windFrom && a?.windSpeed===b?.windSpeed &&
    a?.hour===b?.hour && a?.timeRate===b?.timeRate && a?.weather===b?.weather;
}

function encode(t:number,p:Vector3,q:Quaternion):Pose{
  return [t,Math.round(p.x*10),Math.round(p.y*10),Math.round(p.z*10),
    Math.round(q.x*1000),Math.round(q.y*1000),Math.round(q.z*1000),Math.round(q.w*1000)];
}

// Visual only. The projection has no simulation identity, collision probes,
// audio, wake or radar signal. Fade it when our cockpit would clip its hull.
class Projection {
  readonly aircraft=new FormationPlane();
  private material=new MeshBasicMaterial({color:0x71fff2,transparent:true,depthWrite:false,toneMapped:false});
  private q=new Quaternion();
  private cursor=0;
  constructor(group:Group){
    const root=this.aircraft.root;
    root.name='Personal best · Catalina';
    root.visible=false;
    for(const mesh of root.children)if(mesh instanceof Mesh)mesh.material=this.material;
    group.add(root);
  }
  reset(){
    this.cursor=0;
    this.aircraft.root.visible=false;
  }
  draw(samples:Pose[],ms:number,own:Vector3,dt:number){
    const root=this.aircraft.root;
    while(this.cursor+1<samples.length && samples[this.cursor+1][0]<ms)this.cursor++;
    const a=samples[this.cursor],b=samples[this.cursor+1];
    if(!a || !b || ms<a[0]){root.visible=false;return;}
    const u=(ms-a[0])/(b[0]-a[0]);
    root.position.set(a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u,a[3]+(b[3]-a[3])*u).multiplyScalar(.1);
    const separation=root.position.distanceTo(own);
    root.visible=separation>11;
    if(!root.visible)return;
    // Reach useful contrast within one Catalina wingspan, including turns
    // where the ghost has only just pulled ahead of the player's nose.
    this.material.opacity=Math.min(.55,(separation-11)/36);
    this.q.fromArray(b,4).normalize();
    root.quaternion.fromArray(a,4).normalize().slerp(this.q,u);
    this.aircraft.update(dt,.72);
  }
}

export class CircuitTrial {
  readonly hud:TrialHud;
  private readonly owner=activeProfile().id;
  private readonly initial?:Conditions;
  private readonly prefix:string;
  private readonly key:string;
  private readonly records:Lap[];
  private division='';
  private samples:Pose[];
  private reference?:Lap;
  private projection?:Projection;
  private period=125;
  private next=125;
  private before=0;
  private readonly priorPosition:Vector3;
  private readonly priorRotation=new Quaternion();

  private readonly region:PacificMap;
  private readonly canyon:boolean;
  private readonly config:MissionConfig;
  private readonly count:number;
  private readonly group:Group;
  constructor(region:PacificMap,config:MissionConfig,count:number,start:Vector3,group:Group,initialRotation?:Quaternion){
    this.region=region;
    this.canyon=config.nature==='canyon';
    this.config=config;
    this.count=count;
    this.group=group;
    this.initial=config.conditions && {...config.conditions};
    const sky=this.initial;
    const kit=config.loadout;
    const division:(string|number|undefined)[]=[config.model??'catalina',kit.airframe,kit.engines,kit.opsGear,config.difficulty,
      sky?.weather??config.weather,sky?.windFrom,sky?.windSpeed,sky?.hour,sky?.timeRate];
    // Preserve the original circuit division exactly. Canyon courses reverse
    // on odd seeds and use the same cloud-base limits as CloudField.
    // Keep earlier records on disk but never chase a ghost through a
    // different course layout just because it also had fourteen splits.
    if(this.canyon)division.push('mixed-1',(config.natureSeed??0)&1,Math.min(1900,Math.max(75,config.cloudBase??350)));
    this.prefix=JSON.stringify(division);
    this.key=(this.canyon?'mayday.canyon.v1.':'mayday.trial.v1.')+region;
    this.records=load(profileKey(this.key,this.owner),count);
    this.priorPosition=start.clone();
    if(initialRotation)this.priorRotation.copy(initialRotation);
    this.samples=[encode(0,start,this.priorRotation)];
    this.hud={times:[],leaders:[],elapsed:0,assisted:false,ghost:false,summary:'',
      practice:false,conditions:info(sky,config.weather)+(this.canyon
        ? ' · '+(((config.natureSeed??0)&1)?'Reverse':'Forward')+' · Cloud base '+(config.cloudBase??350)+' m'
        : ''),sessionOnly:false};
  }

  private compare(assisted:boolean){
    this.division=this.prefix+(assisted?'assist':'manual');
    this.hud.assisted=assisted;
    this.reference=this.records.find(l=>l.division===this.division);
    this.hud.previous=this.reference?.times;
    this.projection?.reset();
    this.hud.ghost=this.config.ghost!==false && !!this.reference?.poses.length;
    if(this.hud.ghost)this.projection??=new Projection(this.group);
  }

  private sample(ms:number,position:Vector3,rotation:Quaternion){
    const last=this.samples.length-1;
    // A crossing can round to the same millisecond as a periodic sample.
    // The exact gate pose takes precedence, with no zero-duration interval.
    if(this.samples[last][0]===ms){
      this.samples[last]=encode(ms,position,rotation);
      return;
    }
    if(this.samples.length>=maxSamples){
      const gates=new Set(this.hud.times);
      this.samples=this.samples.filter(([time],i)=>i%2===0 || gates.has(time));
      this.period*=2;
    }
    this.samples.push(encode(ms,position,rotation));
  }

  step(seconds:number,position:Vector3,rotation:Quaternion,assisted:boolean,
      conditions:Conditions|undefined,crossing?:number){
    const h=this.hud;
    if(h.summary || !Number.isFinite(seconds) || seconds*1000<=this.before)return;
    if(!sameConditions(this.initial,conditions)){
      h.practice=true;
      h.ghost=false;
      h.previous=undefined;
      this.projection?.reset();
    }
    // An assist used for any portion of a run keeps that run in assisted.
    if(!h.practice && (!this.division || assisted && !h.assisted))this.compare(assisted);
    const dt=seconds*1000-this.before;
    const now=seconds*1000;
    const gateTime=crossing===undefined?undefined:Math.round(this.before+dt*crossing);
    if(gateTime!==undefined)h.times.push(gateTime);
    const finished=h.times.length===this.count;
    h.elapsed=finished?h.times[h.times.length-1]:Math.round(now);
    if(!h.practice){
      if(this.projection && this.reference && h.ghost)this.projection.draw(this.reference.poses,now,position,dt*.001);
      if(gateTime!==undefined){
        this.sample(gateTime,this.priorPosition.lerp(position,crossing!),this.priorRotation.slerp(rotation,crossing!));
      }
      if(!finished && now>=this.next){
        if(h.elapsed!==gateTime)this.sample(h.elapsed,position,rotation);
        this.next=now+this.period;
      }
    }
    this.priorPosition.copy(position);
    this.priorRotation.copy(rotation);
    this.before=now;
    if(finished)this.finish();
  }

  private finish(){
    const h=this.hud;
    this.projection?.reset();
    if(h.practice){
      h.summary=raceTime(h.elapsed)+' · Conditions changed · Practice';
      return;
    }
    const id=profileKey(this.key,this.owner);
    const records=load(id,this.count);
    const best=records.find(l=>l.division===this.division);
    const faster=!best || best.times[this.count-1]>h.elapsed;
    const lap={division:this.division,times:h.times,poses:this.samples};
    if(!valid(lap,this.count)){
      h.summary=raceTime(h.elapsed)+' · Unranked';
      return;
    }
    if(faster)save(id,[lap,...records.filter(l=>l.division!==this.division)]);
    const run={times:lap.times,poses:lap.poses};
    // Old divisions may retain only split times. Never draw an invented line
    // for a faster lap whose recording is no longer available.
    if(faster)h.replay={best:run,run};
    else if(best.poses.length>=2 && best.poses[0][0]===0 && best.poses.at(-1)?.[0]===best.times.at(-1)){
      h.replay={best:{times:best.times,poses:best.poses},run};
    }
    recordBest(this.canyon?'canyon':'circuit',this.region,h.elapsed/1000,this.owner);
    h.sessionOnly=memoryOnly.has(id);
    h.summary=raceTime(h.elapsed)+(faster?' · Personal best':' · Best '+raceTime(best!.times[this.count-1]));
    for(const profile of listProfiles()){
      const personal=load(profileKey(this.key,profile.id),this.count).find(l=>l.division===this.division);
      if(personal)h.leaders.push({name:profile.name,time:personal.times[this.count-1],own:profile.id===this.owner});
    }
    h.leaders.sort((a,b)=>a.time-b.time);
  }
}
