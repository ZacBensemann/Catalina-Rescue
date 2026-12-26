import {Vector3} from 'three';
import {multiplayer as net} from '../net/MultiplayerClient';
import type {FlightDynamics} from '../physics/FlightDynamics';
import type {Formation} from './Formation';
import type {NatureMission} from './NatureMission';
import type {Fix} from './NatureRoutes';
import {CanyonRound,type RaceFrame} from './CanyonRound';

const grid=-6000;

/** Race time comes from the lead pilot. Guests predict between snapshots but
 * only an acknowledged gate counts in the results. */
export class CanyonRace {
  private local=net.scoreId(net.playerId!);
  private round?:CanyonRound;
  private last=performance.now();
  private elapsed=grid;
  private previous=grid;
  private waiting=0;
  private pending?:number;
  private received?:RaceFrame;
  private receivedAt=0;
  private paused=false;
  frame:RaceFrame & {local:string};

  constructor(private formation:Formation,private course:NatureMission,private onReset:()=>void){
    const limit=course.hud.seconds*1000;
    course.setRace();
    this.frame={local:this.local,elapsed:grid,limit,rows:[],done:false};
    if(net.isHost){
      const pilots=net.players.filter(p=>p.host || (p.seat==='wingman' && p.ready))
        .map(p=>({id:net.scoreId(p.id),name:p.name}));
      this.round=new CanyonRound(course.gates,pilots,limit);
      this.publish(new Set(pilots.map(p=>p.id)));
    }
    course.onCross=(index,before,after,t)=>{
      const ms=Math.max(0,Math.round(this.previous+(this.frame.elapsed-this.previous)*t));
      if(this.round)this.round.cross(this.local,index,before,after,ms);
      else this.send({action:'cross',index,before,after,ms});
      this.pending=ms;
    };
  }

  private publish(connected:Set<string>){
    const frame=this.round!.step(this.elapsed,connected);
    this.formation.race={...frame,hostPing:Math.round(net.rttMs)};
    this.frame={...frame,local:this.local};
  }

  private send(data:Record<string,unknown>){
    net.sendGameEvent('canyonRace',{...data,flightId:this.formation.joinedId},net.room?.hostId);
  }

  receive(from:string,data:Record<string,unknown>){
    if(!this.round || data.flightId!==this.formation.flightId ||
       !net.players.some(p=>p.id===from && p.seat==='wingman' && p.ready) ||
       typeof data.index!=='number' || !Number.isInteger(data.index))return;
    const id=net.scoreId(from);
    if(data.action==='cross' && typeof data.ms==='number')
      this.round.cross(id,data.index,data.before as Fix,data.after as Fix,data.ms);
    if(data.action==='crash')this.round.crash(id,data.index);
  }

  pause(p:boolean){
    this.paused=p;
    this.last=performance.now();
  }

  private get me(){return this.frame.rows.find(r=>r.id===this.local);}
  get held(){return this.frame.elapsed<0 || this.previous>=this.frame.limit || this.me?.state!=='racing' || this.course.checkpoint>=this.course.gates.length;}
  get finished(){return this.me?.state==='finished';}

  tick(f:FlightDynamics,dt:number){
    const now=performance.now(),delta=this.paused?0:now-this.last;
    this.last=now;
    this.previous=this.frame.elapsed;
    if(this.round){
      const connected=new Set(net.players.filter(p=>p.host || (p.seat==='wingman' && p.ready)).map(p=>net.scoreId(p.id)));
      const flying=new Set([this.local]);
      this.round.pose(this.local,f.position);
      for(const w of net.getInterpolatedWingmen(undefined,500)){
        if(w.flightId!==this.formation.flightId || w.name!=='free')continue;
        const id=net.scoreId(w.id);
        flying.add(id);
        this.round.pose(id,w.pose.pos);
      }
      // Keep sending the initial position while other clients load the world.
      this.waiting+=delta;
      if(this.elapsed===grid){
        if(this.waiting>=15000 || this.frame.rows.every(r=>flying.has(r.id)))this.elapsed=-5000;
      }else this.elapsed+=delta;
      this.publish(connected);
    }else{
      const extra=net.getLatestSnapshot()?.extra;
      if(!extra || extra.flightId!==this.formation.joinedId)return;
      const sample=extra.race as RaceFrame|undefined;
      if(!sample || !Number.isFinite(sample.elapsed) || !Number.isFinite(sample.limit) ||
        !Array.isArray(sample.rows) || sample.rows.length>12 ||
        !sample.rows.every(r=>r && typeof r.name==='string' && Number.isInteger(r.gates) &&
          r.gates>=0 && r.gates<=this.course.gates.length && Number.isFinite(r.ms) &&
          Number.isFinite(r.distance) && Number.isFinite(r.penalty)))return;
      if(this.received!==sample){
        this.received=sample;
        this.receivedAt=now;
      }
      const ping=extra.race as {hostPing?:number};
      const hostPing=Number.isFinite(ping.hostPing)?Math.max(0,ping.hostPing!):0;
      const latency=Math.min(350,(net.rttMs+hostPing)/2);
      const drift=sample.elapsed===grid || sample.done?0:Math.min(800,now-this.receivedAt)+latency;
      this.frame={...sample,elapsed:Math.min(sample.limit,Math.max(this.previous,sample.elapsed+drift)),local:this.local};
    }
    // A pause or late snapshot must not backdate a one-frame crossing.
    this.previous=Math.max(this.previous,this.frame.elapsed-dt*1000);
    this.course.hud.seconds=Math.max(0,this.frame.limit-Math.max(0,this.frame.elapsed))/1000;
    const me=this.me;
    if(!me || me.state!=='racing')return;
    if(me.gates===this.course.checkpoint)this.pending=undefined;
    else if(me.gates>this.course.checkpoint || this.round || (this.received?.elapsed??grid)-(this.pending??0)>2500){
      this.reset(f,me.gates);
      this.pending=undefined;
    }
  }

  private reset(f:FlightDynamics,index:number){
    const p=this.course.raceReset(index);
    f.reset(new Vector3(p.x,p.y,p.z),p.heading);
    f.throttle=.78;
    this.onReset();
  }

  crash(f:FlightDynamics){
    const index=this.course.checkpoint;
    if(this.round)this.round.crash(this.local,index);
    else this.send({action:'crash',index});
    this.reset(f,index);
  }
}
