import {BufferGeometry, Camera, Mesh, Euler, LineBasicMaterial, LineSegments, Scene, Vector3} from 'three';
import {LandPlane} from '../entities/LandPlane';
import {multiplayer as net} from '../net/MultiplayerClient';
import type {ShipPose} from '../net/MultiplayerProtocol';
import type {FlightDynamics} from '../physics/FlightDynamics';
import type {Difficulty} from '../types';
import type {PacificMap} from '../world/PacificMaps';
import type {Formation} from './Formation';
import {TagBot, TagRound, arenaRadius, arenaCeiling, order, outside, readTagFrame, tagBoundary, tagDistance, tagReentry, tagTime, type TagPose, type TagFrame} from './TagRound';
import './air-tag.css';

const names=['Kestrel','Swift','Osprey'];
const clock=(s:number)=>Math.floor(Math.ceil(s)/60)+':'+String(Math.ceil(s)%60).padStart(2,'0');
function write(node:HTMLElement,value:string){
  if(node.textContent!==value)node.textContent=value;
}
function distance(m:number){return m<1000?Math.round(m)+' m':(m/1000).toFixed(1)+' km';}
function tags(n:number){return n+(n===1?' tag':' tags');}

function boundary(height?:(x:number,z:number)=>number,wanaka=false){
  const line=new LineSegments(new BufferGeometry().setFromPoints(tagBoundary(height,wanaka)),
    new LineBasicMaterial({color:0xffbd4b,transparent:true,opacity:.56,depthWrite:false}));
  line.name='Air Tag boundary';
  return line;
}

export class AirTag {
  private readonly round:TagRound;
  // A rejoined wing receives a fresh socket ID. Standings and the role are
  // keyed to the stable score ID granted by the relay's return ticket.
  private readonly local=net.playerId ? net.scoreId(net.playerId) : 'local';
  private readonly bots:{pilot:TagBot,plane:LandPlane}[]=[];
  private readonly poses:TagPose[]=[];
  private readonly marks:HTMLDivElement[]=[];
  private readonly panel=document.createElement('section');
  private readonly standings=document.createElement('section');
  private readonly p=new Vector3();
  private readonly around:ReturnType<typeof boundary>;
  private readonly attitude=new Euler(0,0,0,'YXZ');
  private readonly world=new Vector3();
  private readonly last=new Map<string,Vector3>();
  private readonly remote=new Map<string,TagPose>();
  private time=0;
  private announced='';
  private notice='';
  private until=0;
  private excursion=0;
  private readonly mode:HTMLElement;
  private readonly timer:HTMLElement;
  private readonly rank:HTMLElement;
  private readonly info:HTMLElement;
  private readonly guide:HTMLElement;
  private readonly fill:HTMLElement;
  private readonly host=net.isHost;
  private readonly online=net.inRoom;
  score=0;
  result?:'victory'|'defeat';

  constructor(scene:Scene,private formation:Formation,difficulty:Difficulty,
      private height:(x:number,z:number)=>number,map:PacificMap='lagoon',tasmanArena=false,queenstown=false,wanaka=false){
    this.formation.tasmanArena=tasmanArena;
    this.formation.queenstown=tasmanArena && queenstown;
    this.formation.wanaka=tasmanArena && wanaka;
    this.round=new TagRound(this.formation.wanaka);
    this.around=boundary(tasmanArena?height:undefined,this.formation.wanaka);
    this.panel.id='air-tag';
    this.panel.dataset.map=this.formation.wanaka?'wanaka':this.formation.queenstown?'queenstown':tasmanArena?'tasman':map;
    this.panel.setAttribute('aria-label','Air Tag');
    this.panel.innerHTML='<header><strong></strong><b></b></header><div></div><p></p><i><span></span></i><small></small>';
    this.mode=this.panel.querySelector('strong')!;
    this.timer=this.panel.querySelector('b')!;
    this.rank=this.panel.querySelector('div')!;
    this.info=this.panel.querySelector('p')!;
    this.fill=this.panel.querySelector('span')!;
    this.guide=this.panel.querySelector('small')!;
    document.getElementById('hud-root')!.append(this.panel);
    this.standings.id='air-tag-results';
    this.standings.hidden=true;
    document.getElementById('end-summary')!.after(this.standings);
    scene.add(this.around);
    if(!this.online){
      for(let i=0;i<names.length;i++){
        const plane=new LandPlane(scene,'corsair',false);
        this.bots.push({pilot:new TagBot(i,difficulty,height,this.formation.queenstown,this.formation.wanaka),plane});
      }
    }
  }

  private name(id:string){
    if(id===this.local)return 'You';
    const bot=this.bots.findIndex(b=>b.pilot.id===id);
    if(bot>=0)return names[bot];
    return net.players.find(p=>(p.scoreId??p.id)===id)?.name??'Pilot';
  }

  private remotePose(id:string,data:ShipPose){
    let pilot=this.remote.get(id);
    if(!pilot){
      pilot={id,position:new Vector3(),velocity:new Vector3()};
      this.remote.set(id,pilot);
    }
    pilot.position.copy(data.pos);
    pilot.velocity.copy(data.vel);
    this.poses.push(pilot);
  }

  // Bring a pilot back into play without terminating a shared round.
  crash(flight:FlightDynamics){
    const slot=net.players.findIndex(p=>p.id===net.playerId)+1;
    const {pos,heading}=tagReentry(slot,this.height,this.poses.filter(p=>p.id!==this.local).map(p=>p.position),this.formation.wanaka);
    flight.configureLand(this.formation.fighter??'corsair','air',pos,heading);
    this.excursion=0;
    this.round.crash(this.local);
    this.notice='Rejoining · 5 s scoring pause';
    this.until=this.time+5;
  }

  update(dt:number,flight:FlightDynamics,camera:Camera){
    if(this.result || !Number.isFinite(dt) || dt<=0)return;
    this.time+=dt;
    // A conventional landing on the Tasman runway is possible. Returning
    // to the air avoids collecting survival points while parked.
    if(this.formation.tasmanArena && flight.grounded)this.crash(flight);
    else if(outside(flight.position,this.formation.wanaka)){
      this.excursion+=dt;
      if(this.excursion>=6)this.crash(flight);
    }else this.excursion=0;
    const poses=this.poses;
    poses.length=0;
    poses.push({id:this.local,position:flight.position,velocity:flight.velocity});
    let frame:TagFrame|undefined;
    if(this.online){
      const id=this.host?this.formation.flightId:this.formation.joinedId;
      if(!this.host){
        const snapshot=net.getLatestSnapshot();
        const remote=net.getInterpolatedSnapshot();
        if(snapshot && id!==undefined && snapshot.extra?.flightId===id && net.room && this.formation.matchesTag(snapshot)){
          frame=readTagFrame(snapshot.extra.airTag);
          const pose=remote?.extra?.flightId===id && this.formation.matchesTag(remote)?remote.ship:snapshot.ship;
          this.remotePose(net.scoreId(net.room.hostId),pose);
        }
      }
      for(const w of net.getInterpolatedWingmen(undefined,500)){
        if(id===undefined || w.flightId!==id || w.name!=='free' ||
           !net.players.some(p=>p.id===w.id && p.seat==='wingman' && p.ready))continue;
        const pilotId=net.scoreId(w.id);
        if(this.host){
          const prev=this.last.get(w.id);
          if(w.pose.hull<=0 || prev && prev.distanceTo(w.pose.pos)>330)this.round.crash(pilotId);
          if(prev)prev.copy(w.pose.pos);
          else this.last.set(w.id,new Vector3().copy(w.pose.pos));
        }
        if(w.pose.hull>0)this.remotePose(pilotId,w.pose);
      }
    }else{
      this.formation.allies.length=0;
      for(const {pilot} of this.bots)poses.push(pilot);
      for(const {pilot,plane} of this.bots){
        pilot.step(dt,this.time,this.round.frame.it || this.local,poses);
        this.formation.allies.push({x:pilot.position.x,z:pilot.position.z,integrity:100});
        this.attitude.set(pilot.pitch,Math.atan2(-pilot.velocity.x,-pilot.velocity.z),-pilot.bank);
        plane.root.quaternion.setFromEuler(this.attitude);
        plane.sync(pilot.position,plane.root.quaternion,dt,.85,true,false,false,pilot.velocity.length(),pilot.position.y,0);
      }
    }
    if(this.host || !this.online){
      this.round.advance(dt,poses,this.height);
      frame=this.round.frame;
      this.formation.airTag=frame;
    }
    if(!frame || frame.rows.length<2 && frame.time>0){
      write(this.mode,'Air Tag');
      write(this.timer,clock(frame?.time??180));
      write(this.rank,'');
      write(this.info,'Waiting for another pilot');
      write(this.guide,frame?.waiting?'Win by forfeit in '+Math.ceil(frame.waiting)+' s':'Clock paused · Stay nearby');
      for(const m of this.marks)m.hidden=true;
      this.fill.style.transform='scaleX(0)';
      return;
    }
    const me=frame.rows.find(row=>row.id===this.local);
    this.score=me?.points??this.score;
    const better=frame.rows.reduce((n,r)=>n+Number(!!me && order(r,me)<0),0);
    if(frame.time<=0){
      this.result=better===0 && me?'victory':'defeat';
      this.finish(frame);
      return;
    }
    const it=frame.it===this.local;
    // A small chase power boost, gated by forward thrust, helps close gaps
    // between identical aircraft without removing the need to match speed.
    if(it && flight.throttle>.75 && flight.velocity.lengthSq()<140*140 && !frame.target){
      flight.velocity.addScaledVector(flight.getForwardVector(),3*dt);
    }
    if(this.announced!==frame.it){
      if(this.announced){
        this.notice=!frame.rows.some(r=>r.id===this.announced)?'Hunter left · '+(it?'You’re IT':this.name(frame.it)+' is IT')
          : this.announced===this.local?'Tagged '+this.name(frame.it)+' · +10 pts'
          : it?'Tagged by '+this.name(this.announced)+' · You’re IT':this.name(frame.it)+' is IT';
        this.until=this.time+3;
      }
      this.announced=frame.it;
    }
    let closest=Infinity, focus:TagPose|undefined;
    for(const p of poses){
      if(p.id===this.local)continue;
      if(!it && p.id!==frame.it || it && frame.target && p.id!==frame.target)continue;
      const d=flight.position.distanceTo(p.position);
      if(d<closest){focus=p;closest=d;}
    }
    this.panel.classList.toggle('hunter',it);
    write(this.mode,it?'Air Tag · You’re IT':'Air Tag · Evade');
    write(this.timer,clock(frame.time));
    write(this.rank,'#'+(better+1)+'/'+frame.rows.length+'   ·   '+this.score+' pts   ·   '+tags(me?.tags??0));
    let cue='';
    if(focus){
      this.p.subVectors(focus.position,flight.position);
      const yaw=Math.atan2(this.p.x,-this.p.z)+flight.getHeadingRad();
      const turn=Math.round(Math.atan2(Math.sin(yaw),Math.cos(yaw))*180/Math.PI);
      const lift=this.p.y>50?' ↗':this.p.y< -50?' ↘':'';
      cue=(Math.abs(turn)<6?'↑':(turn>0?'→ ':'← ')+Math.abs(turn)+'°')+' '+this.name(focus.id)+lift+' · '+distance(closest);
    }
    const locked=frame.target===this.local || (it && !!frame.target);
    const radius=tagDistance(flight.position,this.formation.wanaka);
    const lowReturn=flight.position.y>arenaCeiling;
    const warning=this.excursion>0?(lowReturn?'Descend below 1,200 m':'Return inside 2 km')+' · '+Math.ceil(6-this.excursion)+' s'
      : radius>1650?'Turn back · '+Math.ceil(arenaRadius-radius)+' m to edge'
      : flight.position.y>1060?'Ceiling · '+Math.ceil(arenaCeiling-flight.position.y)+' m left':'';
    write(this.info,warning || (this.time<this.until?this.notice:cue || 'Locating pilots…'));
    const text=locked?(it?'Stay close':'Break away')+' · '+(tagTime-frame.hold).toFixed(1)+' s'
      : me?.penalty?'Rejoining · '+Math.ceil(me.penalty)+' s'
      : frame.grace?'Tag opens in '+Math.ceil(frame.grace)+' s'
      : it?'Stay within 150 m for 2 s · +10 pts':'Avoid IT · +1 point per second';
    write(this.guide,text);
    this.panel.classList.toggle('warning',!!warning || locked && !it);
    this.fill.style.transform='scaleX('+(locked?frame.hold/tagTime:0)+')';
    this.mark(camera,flight,frame,focus);
  }

  private mark(camera:Camera,flight:FlightDynamics,frame:TagFrame,focus?:TagPose){
    let used=0;
    camera.updateMatrixWorld();
    for(const p of this.poses){
      if(p.id===this.local)continue;
      const v=this.world.copy(p.position).project(camera);
      if(Math.abs(v.x)>.96 || v.y> .8 || v.y<-.94 || v.z>1 || v.z< -1)continue;
      if(!this.marks[used]){
        const marker=document.createElement('div');
        marker.className='tag-marker';
        this.marks.push(marker);
        this.panel.after(marker);
      }
      const m=this.marks[used++];
      m.hidden=false;
      // Keep the name clear of the compass and camera controls near the horizon.
      m.classList.toggle('below',(1-v.y)*innerHeight*.5<100);
      m.classList.toggle('it',p.id===frame.it);
      m.classList.toggle('target',frame.it===this.local && focus===p);
      m.style.setProperty('--tag-x',(50+v.x*50)+'vw');
      m.style.top=(50-v.y*50)+'%';
      write(m,(p.id===frame.it?'IT · ':'')+this.name(p.id)+' · '+distance(p.position.distanceTo(flight.position)));
    }
    for(let i=used;i<this.marks.length;i++)this.marks[i].hidden=true;
  }

  private finish(frame:TagFrame){
    this.panel.hidden=true;
    for(const m of this.marks)m.hidden=true;
    const sorted=frame.rows.slice().sort(order);
    const heading=document.createElement('strong');
    heading.textContent=frame.rows.length<2?'Air Tag · Round decided by forfeit':'Air Tag · Final standings';
    this.standings.append(heading);
    for(const [i,r] of sorted.entries()){
      const row=document.createElement('div');
      const tied=i>0 && !order(sorted[i-1],r);
      const rank=tied?sorted.findIndex(v=>!order(r,v)):i;
      row.textContent=(rank+1)+'. '+this.name(r.id)+' · '+tags(r.tags)+' · '+r.points+' pts';
      if(r.id===this.local)row.className='own';
      this.standings.append(row);
    }
    this.standings.hidden=false;
  }

  dispose(){
    this.panel.remove();
    this.standings.remove();
    for(const m of this.marks)m.remove();
    this.around.removeFromParent();
    this.around.geometry.dispose();
    this.around.material.dispose();
    const resources=new Set<{dispose():void}>();
    for(const {plane} of this.bots){
      plane.root.removeFromParent();
      plane.root.traverse(child=>{
        if(!(child instanceof Mesh))return;
        const mesh=child;
        resources.add(mesh.geometry);
        for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])resources.add(m);
      });
    }
    for(const resource of resources)resource.dispose();
  }
}
