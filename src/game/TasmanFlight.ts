import * as T from 'three';
import {multiplayer as net} from '../net/MultiplayerClient';
import type {FlightDynamics} from '../physics/FlightDynamics';
import {disposeRemotePaint,paintRemote} from './RemotePaint.ts';
import {FormationPlane} from '../entities/FormationPlane';
import {createTasmanRaft} from '../graphics/TasmanRescueScene';
import {TasmanAssist} from './TasmanAssist';
import {TasmanPilotPanel} from '../ui/TasmanRescuePanel';
import type {TasmanRescueStatus} from './TasmanRescue';
import {pickupRank,raftX,raftZ,rescueContact,type RescueOrder} from './TasmanContact';

export const readyRescuers=()=>net.players.filter(p=>p.seat==='wingman'&&p.ready);

/** The host owns survivor clocks. Wingmen only fly and publish normal aircraft poses. */
export class TasmanFlight {
  livery='stock';
  private readonly planes=new Map<string,FormationPlane>();
  private slots=new Map<string,number>();
  private lastSend=0;
  private boardingPilot?:string;
  private resultTime=0;
  get finished(){return this.resultTime>=1.5;}
  private lastPhase='';
  private panel?:TasmanPilotPanel;
  assist?:TasmanAssist;
  private raft?:ReturnType<typeof createTasmanRaft>;
  private flightId:number;
  pilot?:T.Vector3;
  constructor(private scene:T.Scene,readonly order?:RescueOrder,readonly x=order?.x??raftX,readonly z=order?.z??raftZ,toggleAssist?:()=>void){
    this.flightId=order?.flightId??Date.now();
    if(order){
      this.raft=createTasmanRaft(scene,new T.Vector3(x,0,z));
      this.panel=new TasmanPilotPanel(toggleAssist!,net.playerId??undefined);
    }
  }
  dispose(){
    this.panel?.dispose();
    for(const model of this.planes.values()){
      disposeRemotePaint(model.root);
      model.root.removeFromParent();
    }
    this.planes.clear();
  }

  publish(status:TasmanRescueStatus,air:boolean,cover:boolean){
    const now=performance.now();
    if(!net.isHost || (this.lastPhase===status.phase && now-this.lastSend<125))return;
    this.lastSend=now;
    this.lastPhase=status.phase;
    const crew=readyRescuers();
    for(const id of this.slots.keys())if(!crew.some(p=>p.id===id))this.slots.delete(id);
    for(const p of crew){
      if(!this.slots.has(p.id)){
        let slot=0;
        const occupied=new Set(this.slots.values());
        while(occupied.has(slot))slot++;
        this.slots.set(p.id,slot);
      }
      const slot=this.slots.get(p.id)!;
      net.sendGameEvent('tasmanBeacon',{flightId:this.flightId,slot,x:this.x,z:this.z,air:air||(cover && slot>0),status},p.id);
    }
  }

  contacts(dt:number){
    for(const plane of this.planes.values())plane.root.visible=false;
    let best:ReturnType<typeof rescueContact>;
    let rank=Infinity;
    this.pilot=undefined;
    for(const w of net.getInterpolatedWingmen(performance.now(),750)){
      const contact=rescueContact(w,this.flightId,this.x,this.z);
      if(!contact || !net.players.some(p=>p.id===w.id&&p.seat==='wingman'&&p.ready))continue;
      let model=this.planes.get(w.id);
      if(!model){
        model=new FormationPlane();
        this.planes.set(w.id,model);
        this.scene.add(model.root);
      }
      paintRemote(model.root,w.livery);
      model.root.visible=true;
      const {pos,quat,throttle}=w.pose;
      model.root.position.set(pos.x,pos.y,pos.z);
      model.root.quaternion.set(quat.x,quat.y,quat.z,quat.w).normalize();
      model.update(dt,throttle);
      // A second arriving Catalina cannot interrupt a valid pickup.
      const priority=pickupRank(contact)-(contact.id===this.boardingPilot && pickupRank(contact)<0?100:0);
      if(priority<rank){
        rank=priority;
        this.pilot=model.root.position;
        best=contact;
      }
    }
    for(const [id,plane] of this.planes)if(!plane.root.visible && !net.players.some(p=>p.id===id)){
      disposeRemotePaint(plane.root);
      plane.root.removeFromParent();
      this.planes.delete(id);
    }
    this.boardingPilot=rank<0?best?.id:undefined;
    if(best){
      const id=best.id;
      return {...best,name:net.players.find(p=>p.id===id)?.name};
    }
  }

  fly(dt:number,f:FlightDynamics,hull:number,waveY:number,assisted:boolean,key:string){
    const status=this.order!.status;
    if(status.phase==='saved'||status.phase==='lost')this.resultTime+=dt;
    const {position:pos,velocity:vel,quaternion:quat,throttle,flaps}=f;
    const wet=f.telemetry.isOnWater;
    net.sendWingmanState({name:'tasman',livery:this.livery,airframe:'rescue',flightId:this.flightId,onWater:wet,
      pose:{pos,quat,vel,throttle,flaps,hull},turret:{yaw:0,pitch:0,firing:false}});
    this.contacts(dt);
    this.raft!.update(dt,status,waveY);
    const dx=this.x-pos.x,dz=this.z-pos.z;
    const bearing=Math.atan2(dx,-dz)+f.getHeadingRad();
    this.panel!.update(status,Math.hypot(dx,dz),Math.atan2(Math.sin(bearing),Math.cos(bearing))*180/Math.PI,
      Math.hypot(vel.x,vel.z)*1.94384,wet,f.telemetry.altitudeMeters,vel.y,assisted,key);
  }
}
