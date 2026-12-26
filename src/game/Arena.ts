import {flagLaunch} from '../../server/flag-launch.mjs';
import {FlagRun,type FlagState} from './FlagRun.ts';
import {Scene,Vector3,Quaternion,Group,Mesh,BufferAttribute,MeshStandardMaterial,type BufferGeometry,type PerspectiveCamera} from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {ArenaCatalina} from '../graphics/ArenaCatalina.ts';
import {fighterDetail,fighterLOD} from './FighterLOD';
import {DamageContact,damagePoint} from './DamageContact.ts';
import {LandPlane} from '../entities/LandPlane';
import {RemoteMotion,remoteStreamExpired} from './RemoteMotion';
import {paintRemote,disposeRemotePaint} from './RemotePaint.ts';
import type {Livery} from './Livery';
import type {ArenaModelId,ArenaWeaponId} from '../../server/weapons.mjs';
import type {MissionEntities} from '../entities/MissionEntities';
import type {FlightDynamics} from '../physics/FlightDynamics';
import {multiplayer as net} from '../net/MultiplayerClient';
import {ControlRing} from './ControlRing';
import {wingStrike} from './WingStrike';
import {collisionWarning} from './Traffic';
import {SettledWrecks} from './SettledWrecks';
import {ArenaWrecks} from './ArenaWrecks';
import {Bailout} from './Bailout';
import {Breakup} from './Breakup';
import {CrashReplay} from './CrashReplay';
import type {PacificWorld} from '../world/PacificWorld';
import {SurfaceDamage} from './Duel';
import {wanakaArenaCenter} from '../../server/bots.mjs';
import {arenaPosition} from './JoinPosition';
import type {LocalArena} from './LocalArena';
import type {QuickPlayState} from '../../server/playlist.mjs';
import type {Difficulty} from '../types';

type Team='red'|'blue';
export type RescueState={x:number,y:number,z:number,signal:number,progress:number,by?:string,savedBy?:string,onLand?:true};
export type Survivor=RescueState & {id:string,name:string};
export type SquadOrder='cover'|'attack'|'regroup'|'defend'|'auto';
export type SquadStatus={order:SquadOrder,seconds:number,count:number,target?:string,leader?:string};
type ActiveOrder={order:Exclude<SquadOrder,'auto'>,leader:string,seconds:number,target?:string};
type Row={
  livery?:string,
  rescue?:RescueState,rescues?:number,
  // A deck spawn lasts for one life. Launch protection ends separately.
  deck?:boolean,deckProtected?:boolean,
  killerId?:string,
  model?:ArenaModelId,weapon?:ArenaWeaponId,nextModel?:ArenaModelId,nextWeapon?:ArenaWeaponId,
  gunHits?:number,sunk?:boolean,leak?:boolean,flood?:number,graze?:1|2,collision?:boolean,fire?:{mask:number,age:number,idle:number},id:string,slot:number,life:number,hp:number,repair?:number,bailed?:boolean,shotDown?:boolean,engines?:[number,number],surfaces?:number[],kills:number,assists?:number,deaths:number,pose:number[]|null,seconds:number,team?:Team,bot?:boolean,name?:string,skill?:Difficulty
};
type RemotePlane={kind:ArenaModelId,root:Group,motion:RemoteMotion,damage:DamageContact,catalina?:ArenaCatalina,seen?:number};
type Zone={airfield?:Team,claim?:number,lanes?:Record<number,[number,number,number,number]>,rotating?:boolean,sector?:number,remaining?:number,nextX?:number,nextZ?:number,x:number,z:number,radius:number,ceiling:number,red:number,blue:number,goal:number,status:string};
export type ArenaState={
  tasmanArena?:true,
  queenstown?:true,
  wanaka?:true,
  quickPlay?:QuickPlayState,
  manualRespawn?:true,
  carrierStart?:boolean,
  orders?:Partial<Record<Team,ActiveOrder>>,
  clock?:{seconds:number,overtime:boolean},collisions?:boolean,wrecks?:number[][],zone?:Zone,flags?:FlagState,
  id:string,map:string,rows:Row[],feed:string,teams?:Record<Team,number>,killLimit?:number,
  betaSeconds?:number,betaEnded?:boolean,winner?:Team|'draw'|'ffa',winnerId?:string,winnerName?:string
};
const points=(kills:number,assists=0)=>kills*1000+assists*250;

// Older bailout snapshots can animate a local descent without a rescue
// record. A sinking never has that fallback, even after its beacon expires.
function survivor(row:Row){
  return !row.hp && !row.bot && (row.sunk
    ? row.rescue?.y===0 && !row.rescue.onLand
    : !!row.bailed);
}

// Bake the gear-up exterior once per fighter type. Keep painted surfaces,
// canopy and prop blur, but combine all solid trim into a single draw.
function fighterTemplate(scene:Scene,kind:Exclude<ArenaModelId,'catalina'>):Group {
  const plane=new LandPlane(scene,kind,false);
  plane.root.removeFromParent();
  plane.sync(plane.root.position,plane.root.quaternion,0,.86,true,false,false,96,320,0);
  plane.root.updateMatrixWorld(true);
  const group=new Group();
  group.name=kind;
  const parts:BufferGeometry[]=[];
  plane.root.traverseVisible(mesh=>{
    if(!(mesh instanceof Mesh))return;
    const {material,geometry}=mesh;
    if(material.map || material.transparent){
      const painted=mesh.clone(false);
      mesh.matrixWorld.decompose(painted.position,painted.quaternion,painted.scale);
      group.add(painted);
      return;
    }
    const part=geometry.index?geometry.toNonIndexed():geometry.clone();
    part.applyMatrix4(mesh.matrixWorld);
    part.deleteAttribute('uv');
    const colors=new Float32Array(part.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)material.color.toArray(colors,i);
    part.setAttribute('color',new BufferAttribute(colors,3));
    parts.push(part);
  });
  group.add(new Mesh(mergeGeometries(parts),new MeshStandardMaterial({vertexColors:true,roughness:.55})));
  group.visible=false;
  scene.add(group);
  return group;
}

export class Arena {
  private models=new Map<string,RemotePlane>();
  private modelFrame=0;
  private templates=new Map<ArenaModelId,Group>();
  private target=new Vector3();
  private nextPoseAt=0;
  private retryDelayMs=0;
  private life=0;
  private crashed=false;
  damage=new SurfaceDamage();
  private smokeClock=0;
  private readonly strikes=new Uint8Array(16);
  private readonly strikeLives=new Float64Array(16);
  // Hit feedback stays on the wire for two seconds. Emit only on transition.
  private scrape(row:Row,pos:Vector3,q:Quaternion,entities:MissionEntities){
    const slot=row.slot;
    const side=row.graze;
    const fresh=this.strikeLives[slot]!==row.life || this.strikes[slot]!==side;
    this.strikeLives[slot]=row.life;
    this.strikes[slot]=side??0;
    if(!side || !fresh || !row.hp)return false;
    wingStrike(pos,q,side,entities);
    return true;
  }
  private readonly source=new Vector3();
  private readonly flameVelocity=new Vector3();
  private readonly drift=new Vector3(1,3,0);

  private trail(row:Row,pos:Vector3,q:Quaternion,entities:MissionEntities){
    if(!row.hp)return;
    if(row.engines){
      for(let i=0;i<2;i++){
        const damage=row.engines[i];
        if(!damage)continue;
        this.source.set(i?4.66:-4.66,3.02,-2.095).applyQuaternion(q).add(pos);
        const fire=row.fire;
        if(fire && (fire.mask & (1<<i))){
          // Short-lived embers carry most of the aircraft's momentum.
          const spread=fire.age>=12;
          if(spread)this.source.set((i?1:-1)*(5+Math.random()*2.8),3.2,-1).applyQuaternion(q).add(pos);
          if(row.pose)this.flameVelocity.fromArray(row.pose,7).multiplyScalar(.84);
          else this.flameVelocity.set(0,0,0);
          this.flameVelocity.y+=3;
          entities.spawnEngineFlame(this.source,this.flameVelocity,spread);
          const local=row.id===this.playerId;
          entities.spawnSoftSmoke(this.source,0x211b19,local?3.2:1.8,spread?10:7,1.65,local?.55:.8,this.drift);
          continue;
        }
        const failed=damage>=100;
        entities.spawnSoftSmoke(this.source,failed?0x282422:0x716b62,1.1,failed?6:4,
          failed?1.5:.9,failed?.68:.4,this.drift);
      }
      return;
    }
    if(row.hp>58 || !row.surfaces)return;
    const [left,right,tail]=row.surfaces;
    if(!(left || right || tail))return;
    const part=tail>=Math.max(left,right)?2:left>=right?0:1;
    damagePoint(row.model??'catalina',part,this.source);
    this.source.applyQuaternion(q).add(pos);
    entities.spawnSoftSmoke(this.source,0x322e30,1.6,7,1.35,.6,this.drift);
  }
  readonly contacts:{x:number,z:number,integrity:number,slot:number,friendly:boolean}[]=[];
  readonly wrecks:ArenaWrecks;
  readonly sites:SettledWrecks;
  private replay?:Breakup;
  private watching?:string;
  private lossTime=0;
  private attacker?:{id:string;life:number};
  private view='';
  private repairHint='';
  private previousHP=100;
  private chutes=new Map<string,{life:number,chute:Bailout,tracked:boolean}>();
  private nextSteerAt=0;
  private steering=false;
  private hold=0;
  private keyLabel='';
  pointerBail=false;

  private get canBail(){
    const r=this.own;
    return !!r && !this.state.winner && !this.crashed && r.hp>0 && r.hp<100 && !!r.pose && r.pose[1]>=100+(this.lakeLevel?.(r.pose[0],r.pose[2])??0);
  }
  holdBail(dt:number,pressed:boolean,keyLabel:string){
    this.keyLabel=keyLabel;
    if(!this.canBail || !(pressed || this.pointerBail)){
      this.hold=0;
      if(!this.canBail)this.pointerBail=false;
      return;
    }
    if(this.hold>=1)return;
    this.hold=Math.min(1,this.hold+dt);
    if(this.hold>=1)this.send('arenaBail');
  }
  private get canSignal(){
    const row=this.own;
    return !!row && survivor(row) && !!row.rescue && !row.rescue.savedBy && !row.rescue.onLand &&
      !this.pendingLaunch && !this.contactsExpired && !this.state.winner;
  }
  signalBail(){
    const own=this.own;
    if(!this.canSignal || this.local || !own)return false;
    // Match the SOS button for keyboard and stick pilots. A pilot can
    // still cancel a live signal if the final potential rescuer leaves.
    if(!own.rescue?.signal && !this.state.rows.some(r=>r.id!==own.id && !r.bot && r.team===own.team))return false;
    return this.send('arenaSignal',{life:own.life});
  }
  steerBail(turn:number){
    const row=this.own;
    if(!this.canSignal || !row?.bailed || row.sunk || !row.rescue || row.rescue.y<=1){
      this.steering=false;
      this.nextSteerAt=0;
      return;
    }
    const now=performance.now();
    const value=Number.isFinite(turn)&&Math.abs(turn)>.05?Math.max(-1,Math.min(1,turn)):0;
    // Refresh a held turn well within the referee's 500 ms expiry. Release
    // immediately and never queue stale stick positions behind a slow link.
    if(!value?!this.steering:now<this.nextSteerAt)return;
    if(this.send('arenaSteer',{life:row.life,turn:value})){
      this.steering=!!value;
      this.nextSteerAt=value?now+100:0;
    }else this.nextSteerAt=now+50;
  }
  updateChutes(dt:number,world:PacificWorld,time:number,sea:number,camera:PerspectiveCamera){
    // Reconcile by life, not just by death edges. Live joins can receive a
    // parachutist without ever seeing the pilot's preceding aircraft.
    const rows=this.state.rows;
    for(const [id,entry] of this.chutes){
      const row=rows.find(r=>r.id===id);
      if(!row || !survivor(row) || row.life!==entry.life || row.rescue?.savedBy){
        entry.chute.dispose();
        this.chutes.delete(id);
      }
    }
    for(const row of rows){
      if(!survivor(row) || row.rescue?.savedBy)continue;
      const rescue=row.rescue;
      let entry=this.chutes.get(row.id);
      if(!entry){
        const pose=row.pose??(rescue?[rescue.x,rescue.y,rescue.z,0,0,0,1,0,0,0]:null);
        if(!pose)continue;
        entry={life:row.life,chute:new Bailout(this.scene,pose),tracked:!!rescue};
        this.chutes.set(row.id,entry);
      }
      if(rescue)entry.tracked=true;
      // A retired beacon must not restart the old local descent at expiry.
      entry.chute.root.visible=!entry.tracked || !!rescue;
      if(!entry.chute.root.visible)continue;
      entry.chute.update(dt,world,time,sea,row.id===this.playerId?camera:undefined,rescue);
    }
  }
  private ring?:ControlRing;
  private flagRun?:FlagRun;
  private flagTime=0;
  private get playerId(){return this.local?.playerId ?? net.playerId;}
  get aimRttMs(){return this.local ? 0 : net.aimRttMs;}
  private snapshot:ArenaState;
  private sentPaint=false;
  private stopPaintWatch?:()=>void;
  private publishPaint(){
    if(this.sentPaint || !this.paint || this.local || this.state.winner || !net.inRoom)return;
    const row=this.own;
    if(!row || row.bot || !row.life)return;
    // Use the same unlocked paint as the local aircraft. Retry a blocked
    // send only on a fresh snapshot, never on a render tick or respawn.
    const livery=this.paint.id;
    this.sentPaint=(row.livery??'stock')===livery || this.send('arenaLivery',{life:row.life,livery});
  }
  private pendingLaunch?:{id:string,pilot:string,life:number,model:ArenaModelId,weapon:ArenaWeaponId,retryAt:number};
  private receivedAt=performance.now();
  private lastFrame=this.receivedAt;
  private contactsExpired=false;
  get signalLost(){return this.contactsExpired;}
  get state(){return this.snapshot;}
  set state(state:ArenaState){
    this.snapshot=state;
    this.receivedAt=performance.now();
    this.publishPaint();
    const pending=this.pendingLaunch;
    if(pending){
      const row=this.own;
      if(!state.manualRespawn || state.winner || state.id!==pending.id ||
         !row || row.id!==pending.pilot || row.hp || row.life!==pending.life){
        this.pendingLaunch=undefined;
      }else if(this.receivedAt>=pending.retryAt && !row.seconds){
        // Retry only after a fresh snapshot confirms the same pilot is still
        // waiting. The referee rejects duplicate requests for a previous life.
        pending.retryAt=this.receivedAt+1500;
        this.send('arenaRespawn',{life:pending.life,model:pending.model,weapon:pending.weapon});
      }
    }
  }
  constructor(private scene:Scene,state:ArenaState,private readonly local?:LocalArena,private readonly paint?:Livery,
      private readonly lakeLevel?:(x:number,z:number)=>number){
    this.snapshot=state;
    if(paint && !local && !state.winner){
      this.stopPaintWatch=net.on('status',status=>{if(status!=='in_room')this.sentPaint=false;});
      this.publishPaint();
    }
    this.wrecks=new ArenaWrecks(scene);
    this.sites=new SettledWrecks(scene);
    if(state.wrecks)this.sites.sync(state.wrecks);
    if(state.zone)this.ring=new ControlRing(scene);
    if(state.flags)this.flagRun=new FlagRun(scene);
    // Human pilots can change airframes at respawn. Bake their shared exteriors
    // during loading so a new silhouette doesn't stall the live render loop.
    if(!local && !state.winner && state.rows.filter(row=>!row.bot).length>1){
      for(const kind of ['spitfire','zero','corsair','mustang'] as const)this.fighterExterior(kind);
    }
  }
  dispose(keepLocal=false){
    this.stopPaintWatch?.();
    for(const model of this.models.values())disposeRemotePaint(model.root);
    if(!keepLocal)this.local?.dispose();
    this.disposeReplay();
    this.ring?.dispose();
    this.flagRun?.dispose();
    this.sites.dispose();
    for(const entry of this.chutes.values())entry.chute.dispose();
    this.chutes.clear();
  }

  private sinkCamera(camera:PerspectiveCamera,world:PacificWorld,pose:number[]){
    const [x,,z]=pose;
    const level=this.lakeLevel?.(x,z)??0;
    camera.position.set(x+21,Math.max(level+9,world.getIslandCollisionHeight(x+21,z+23)+4),z+23);
    camera.up.set(0,1,0);
    camera.lookAt(x,level,z);
    camera.updateMatrixWorld();
  }
  // A casualty in the same packet as a capture or clock expiry did not
  // necessarily decide the match. Keep personal crash playback independent.
  private canReplayFinalKill(next:ArenaState){
    return !this.state.winner && !!next.winner && !next.flags && !next.zone &&
      next.clock?.seconds!==0 && !next.betaEnded;
  }
  finalSinking(next:ArenaState,camera:PerspectiveCamera,world:PacificWorld,fx:MissionEntities){
    if(!this.canReplayFinalKill(next))return false;
    const casualty=next.rows.find(row=>row.sunk && !row.hp && row.pose &&
      this.state.rows.some(old=>old.id===row.id && old.life===row.life && old.hp>0));
    if(!casualty?.pose)return false;
    this.disposeReplay();
    for(const model of this.models.values())model.root.visible=false;
    this.sinkCamera(camera,world,casualty.pose);
    fx.spawnWaterSplash(this.source.set(casualty.pose[0],this.lakeLevel?.(casualty.pose[0],casualty.pose[2])??0,casualty.pose[2]),1.2);
    return true;
  }
  // Only the wreck runs on compressed time. The room and other aircraft stay live.
  lossCamera(dt:number,camera:PerspectiveCamera,world:PacificWorld,fx:MissionEntities,time:number,sea:number,impact:()=>void){
    const casualty=this.own;
    if(!casualty || casualty.hp>0 || this.state.winner)return;
    if(this.playerId && this.chutes.get(this.playerId)?.chute.root.visible){
      this.view=casualty.rescue?.onLand?'LANDED':casualty.rescue && casualty.rescue.y<=1?'AWAITING RESCUE':'PARACHUTE';
      return;
    }
    const rows=this.state.rows;
    const attacker=this.attacker;
    const killer=attacker && rows.find(r=>r.id===attacker.id && r.life===attacker.life);
    // A manual respawn can wait on the attacker until the pilot is ready.
    // Older matches reserve their final 1.5 s. Never skip a Catalina impact.
    const chaseAt=this.state.manualRespawn?3:3.5;
    if(this.replay?.focus && !this.replay.done && !(killer && this.lossTime>=chaseAt && this.replay.focus.impacted)){
      this.replay.update(killer && !this.replay.focus.impacted ? dt*1.6 : dt,camera,world,fx,time,sea,impact,true);
      this.view=this.replay.label;
      return;
    }
    if(killer && this.lossTime<chaseAt){
      // Fighter destruction ends at 3.2 s. Hold that last shot briefly
      // instead of flashing a teammate on screen before the attacker.
      this.view=this.replay?.label??'SHOT DOWN';
      return;
    }
    if(killer && this.replay)this.disposeReplay();
    const eligible=(r:Row)=>r.id!==casualty.id && r.hp && (!casualty.team || r.team===casualty.team)
      && this.models.get(r.id)?.root.visible;
    const rescuer=casualty.rescue?.savedBy;
    const target=killer || (rescuer && rows.find(r=>r.id===rescuer && eligible(r))) ||
      rows.find(r=>r.id===this.watching && eligible(r)) || rows.find(eligible);
    if(!target){
      if(casualty.sunk && casualty.pose){
        this.sinkCamera(camera,world,casualty.pose);
        this.view='HULL SUNK';
        return;
      }
      this.view=this.replay?.focus?this.replay.label:'';
      return;
    }
    if(!killer)this.watching=target.id;
    const root=this.models.get(target.id)!.root;
    this.target.set(0,0,1).applyQuaternion(root.quaternion).setY(0).normalize().multiplyScalar(34);
    if(this.target.lengthSq()<1)this.target.set(0,0,34);
    camera.position.copy(root.position).add(this.target);
    camera.position.y=Math.max(root.position.y+10,world.getIslandCollisionHeight(camera.position.x,camera.position.z)+6);
    camera.up.set(0,1,0);
    camera.lookAt(root.position);
    camera.updateMatrixWorld();
    this.view=(killer?'KILL CAM · ':target.id===rescuer?'RESCUED BY ':'WATCHING ')+this.pilotName(target);
  }
  private ownIndex=-1;
  get own(){
    const rows=this.state.rows,id=this.playerId;
    if(!id)return;
    if(rows[this.ownIndex]?.id!==id)this.ownIndex=rows.findIndex(r=>r.id===id);
    return rows[this.ownIndex];
  }
  motionFor(id:string):RemoteMotion|undefined {
    const model=this.models.get(id);
    return model?.root.visible ? model.motion : undefined;
  }
  private remotePlane(kind:ArenaModelId):RemotePlane {
    const motion=new RemoteMotion();
    if(kind==='catalina'){
      const catalina=new ArenaCatalina();
      return {kind,catalina,root:catalina.root,motion,damage:new DamageContact()};
    }
    return {kind,root:fighterLOD(this.fighterExterior(kind)),motion,damage:new DamageContact()};
  }
  private fighterExterior(kind:Exclude<ArenaModelId,'catalina'>):Group {
    // Late joins can introduce fighters to an initially bot-only match.
    // Hidden templates stay in the scene for normal mission disposal.
    let template=this.templates.get(kind);
    if(!template){
      template=fighterTemplate(this.scene,kind);
      this.templates.set(kind,template);
    }
    return template;
  }
  // Only transition into a replay on the winning update. Late arrivals go
  // directly to results, and a pilot who bailed out is never shown dying.
  finalCasualty(next:ArenaState){
    if(this.state.id!==next.id || !this.canReplayFinalKill(next))return;
    return next.rows.find(r=>!r.hp && r.shotDown && !r.bailed && r.pose &&
      this.state.rows.some(old=>old.id===r.id && old.hp>0 && old.life===r.life));
  }
  finalFighter(next:ArenaState,world:PacificWorld,time=0,sea=1):CrashReplay|undefined{
    const lost=this.finalCasualty(next);
    if(!lost?.pose || lost.id===this.playerId || !lost.model || lost.model==='catalina')return;
    // The last snapshot may arrive before a new airframe has been rendered.
    const model=this.models.get(lost.id);
    const source=model?.kind===lost.model ? fighterDetail(model.root) : this.fighterExterior(lost.model);
    const position=new Vector3().fromArray(lost.pose);
    const rotation=new Quaternion().fromArray(lost.pose,3).normalize();
    const velocity=new Vector3().fromArray(lost.pose,7);
    const wave=(x:number,z:number)=>world.getWaveHeight(x,z,time,sea);
    const ground=(x:number,z:number)=>world.getIslandCollisionHeight(x,z);
    const replay=new CrashReplay(this.scene,source,position,rotation,velocity,
      (x,z)=>Math.max(ground(x,z),wave(x,z)),wave(position.x,position.z)>=ground(position.x,position.z));
    this.disposeReplay();
    for(const plane of this.models.values())plane.root.visible=false;
    return replay;
  }
  finalLoss(next:ArenaState){
    const lost=this.finalCasualty(next);
    // Only the Catalina uses the detachable wings and hull in Breakup.
    if(!lost?.pose || (lost.model && lost.model!=='catalina'))return;
    const parts=lost.surfaces;
    const section=parts && parts[2]>Math.max(parts[0],parts[1]) ? 2 :
      parts && parts[1]>parts[0] ? 1 : -1;
    const replay=new Breakup([[lost.slot,section,...lost.pose]],this.scene,true);
    if(!replay.focus)return;
    this.disposeReplay();
    for(const model of this.models.values())model.root.visible=false;
    return replay;
  }
  get score(){const own=this.own;return own?points(own.kills,own.assists):0;}
  private engineWarning(engines?:[number,number]){
    if(!engines)return '';
    const [left,right]=engines;
    if(left>=100 && right>=100)return 'BOTH ENGINES OUT';
    if(left===right)return left?'BOTH ENGINES DAMAGED':'';
    return (left>right?'LEFT':'RIGHT')+' ENGINE '+(Math.max(left,right)>=100?'OUT':'DAMAGED');
  }
  private readonly playerIndices=new Int8Array(16).fill(-1);
  private pilotName(row:Row){
    if(row.bot)return row.name || 'AI '+(row.slot+1);
    if(this.local)return row.name || 'You';
    // Cache only an index, never the player or callsign. The room may mutate
    // or reorder its players while the arena slot remains occupied.
    const players=net.players;
    let index=this.playerIndices[row.slot];
    if(players[index]?.id!==row.id){
      index=players.findIndex(p=>p.id===row.id);
      this.playerIndices[row.slot]=index;
    }
    return players[index]?.name || 'Pilot '+(row.slot+1);
  }
  private captures(id:string){
    const flags=this.state.flags;
    return flags ? flags.captures?.[id]??0 : undefined;
  }
  private makeRank(row:Row){
    const {id,slot,kills,assists=0,deaths,team,bot,skill}=row;
    return {id,slot,kills,assists,deaths,team,captures:this.captures(id),rescues:row.rescues??0,skill:bot?skill:undefined,points:points(kills,assists),
      mine:id===this.playerId,name:this.pilotName(row)};
  }
  private squadCache?:SquadStatus;
  get squadron():SquadStatus|undefined{
    const state=this.state;
    if(!state.teams || state.winner || state.betaEnded || this.crashed || this.contactsExpired)return;
    const own=this.own;
    if(!own?.team || !own.hp || own.bailed || own.life!==this.life)return;
    const active=state.orders?.[own.team];
    // Check live rows, including wingmen waiting for their next life.
    let count=0,target:string|undefined,leader:string|undefined;
    for(const row of state.rows){
      if(row.team===own.team && row.bot)count++;
      if(active?.target===row.id)target=this.pilotName(row);
      if(active?.leader===row.id && row.team===own.team)leader=row===own?'You':this.pilotName(row);
    }
    if(!count)return;
    const order=active?.order??'auto',seconds=Math.ceil(active?.seconds??0);
    const old=this.squadCache;
    if(old && old.order===order && old.seconds===seconds && old.count===count && old.target===target && old.leader===leader)return old;
    return this.squadCache={order,seconds,count,target,leader};
  }
  issueOrder(order:SquadOrder):void{
    // The referee chooses the target and confirms changes through snapshots.
    if(this.squadron)this.send('arenaOrder',{order});
  }
  private rankCache?:{byKills:boolean,roster:ReturnType<Arena['makeRank']>[],sorted:ReturnType<Arena['makeRank']>[]};
  private standings(){
    // Network poses change at 20 Hz. Scores, seats and callsigns change much less often.
    const rows=this.state.rows,cache=this.rankCache,playerId=this.playerId;
    // Limited free-for-all is decided by kills. Assists remain in the points
    // column but cannot displace a pilot with more kills.
    const byKills=!this.state.teams && !!(this.state.killLimit || this.state.clock);
    if(cache && cache.byKills===byKills && rows.length===cache.roster.length){
      let i=0;
      for(;i<rows.length;i++){
        const row=rows[i],old=cache.roster[i];
        if(row.id!==old.id || row.slot!==old.slot || row.team!==old.team || (row.id===playerId)!==old.mine ||
          this.captures(row.id)!==old.captures || row.kills!==old.kills || row.deaths!==old.deaths || (row.assists??0)!==old.assists || (row.rescues??0)!==old.rescues ||
          (row.bot?row.skill:undefined)!==old.skill || this.pilotName(row)!==old.name)break;
      }
      if(i===rows.length)return cache.sorted;
    }
    const roster=rows.map(row=>this.makeRank(row));
    const sorted=roster.slice().sort((a,b)=>(b.captures??0)-(a.captures??0) || (byKills?b.kills-a.kills:b.points-a.points) || a.deaths-b.deaths || a.slot-b.slot);
    this.rankCache={byKills,roster,sorted};
    return sorted;
  }
  get hud(){
    const own=this.own;
    const ranks=this.standings();
    const traffic=this.state.collisions && own && !this.state.winner && !this.contactsExpired?collisionWarning(own,this.state.rows):'';
    const {id,betaSeconds,betaEnded,winner,winnerId}=this.state;
    // This measures the stream of arena snapshots, independent of ping
    // replies and other crew messages that may still be arriving.
    const signal:'lost'|'delayed'|undefined=this.local || winner ? undefined :
      this.contactsExpired ? 'lost' : this.lastFrame-this.receivedAt>=400 ? 'delayed' : undefined;
    const winnerName=winner==='ffa' ? this.state.winnerName ?? ranks.find(r=>r.id===winnerId)?.name : undefined;
    const survivors:Survivor[]=[];
    if(own && !winner && !this.contactsExpired)for(const row of this.state.rows){
      const r=row.rescue;
      if(!r || r.onLand || !survivor(row) || (own.team && row.team!==own.team) || (!r.signal && !r.savedBy))continue;
      survivors.push({...r,id:row.id,name:this.pilotName(row)});
    }
    return {leak:own?.leak,flood:own?.flood??0,graze:own?.graze,clock:this.state.clock,traffic,collision:own?.collision,collisions:this.state.collisions,sites:this.sites.markers,fire:own?.fire,engineWarning:this.engineWarning(own?.engines),zone:this.state.zone,flags:this.state.flags,canBail:this.canBail,bailKey:this.keyLabel,bailProgress:this.hold,view:this.view,repair:this.repairHint,damage:this.damage.warning,kills:own?.kills??0,deaths:own?.deaths??0,feed:this.state.feed,seconds:own?.seconds??0,
      id,local:!!this.local,assists:own?.assists??0,killLimit:this.state.killLimit??0,
      sunk:!!own?.sunk,rescue:own && survivor(own)?own.rescue:undefined,rescues:own?.rescues??0,canSignal:this.canSignal,survivors,
      quickPlay:this.state.quickPlay,playerId:this.playerId,
      manualRespawn:!!this.state.manualRespawn,respawnPending:this.respawnPending,
      waitingForRespawn:!!own && !own.hp && !winner,
      model:own?.model,weapon:own?.weapon,nextModel:own?.nextModel,nextWeapon:own?.nextWeapon,boost:!!this.local?.boost,
      signal,betaSeconds,betaEnded,winner,winnerId,winnerName,squadron:this.squadron,
      teams:this.state.teams,team:own?.team,ranks,leader:ranks[0]?.name??'',best:ranks[0]?.kills??0,count:ranks.length};
  }
  vote(index:number):void{
    const vote=this.state.quickPlay?.vote;
    if(!this.state.winner || !vote || vote.seconds<=0 || !Number.isInteger(index) ||
        index<0 || index>=vote.options.length)return;
    const packet={id:this.state.id,choice:index};
    if(this.local)this.local.send('arenaVote',packet);
    else net.sendGameEvent('arenaVote',packet);
  }
  private send(kind:string,data={}){
    const payload={id:this.state.id,life:this.life,...data};
    if(!this.local)return net.sendGameEvent(kind,payload);
    this.local.send(kind,payload);
    return true;
  }
  selectKit(model:ArenaModelId,weapon:ArenaWeaponId){
    const row=this.own;
    if(row && !row.hp && !this.pendingLaunch && !this.state.winner)
      this.send('arenaKit',{life:row.life,model,weapon});
  }
  get respawnPending(){return !!this.pendingLaunch;}
  respawn(model:ArenaModelId,weapon:ArenaWeaponId):boolean{
    const row=this.own;
    if(!this.state.manualRespawn || this.state.winner || this.pendingLaunch || this.contactsExpired ||
      !row || row.bot || row.hp || !row.deaths || row.seconds>0)return false;
    const life=row.life;
    if(!this.send('arenaRespawn',{life,model,weapon}))return false;
    this.pendingLaunch={id:this.state.id,pilot:row.id,life,model,weapon,retryAt:performance.now()+1500};
    return true;
  }
  crash(){
    this.crashed=true;
    this.send('arenaCrash');
  }
  disposeReplay(){
    this.replay?.dispose();
    this.replay=undefined;
  }
  fire(origin:Vector3,direction:Vector3){
    const own=this.own;
    if(own?.hp && !own.deckProtected && !this.crashed)this.send('arenaShot',{shot:[...origin.toArray(),...direction.toArray()]});
  }
  update(dt:number,f:FlightDynamics,entities:MissionEntities,onSpawn?:(position:Vector3,heading:number,row:Row)=>boolean){
    // Physics caps frame time. Use real elapsed time for network silence
    // while keeping local bot matches on their own simulation clock.
    const now=performance.now();
    const elapsed=this.local?dt:(now-this.lastFrame)/1000;
    this.lastFrame=now;
    this.contactsExpired=!this.local && !this.state.winner && remoteStreamExpired(this.receivedAt,now);
    this.ring?.update(this.state.zone);
    const own=this.own;
    const frame=++this.modelFrame,playerId=this.playerId;
    let contactCount=0,seen=0;
    // Spread emitters across four frames of the smoke clock, including in full rooms.
    const previous=Math.floor(this.smokeClock);
    this.smokeClock+=dt*24;
    const phase=Math.floor(this.smokeClock);
    const slot=phase===previous ? -1 : phase%4;
    for(const row of this.state.rows){
      if(row.id===playerId)continue;
      let model=this.models.get(row.id);
      if(!row.hp || !row.pose || this.contactsExpired){
        if(model?.root.visible && !row.hp){
          if(row.sunk)entities.spawnWaterSplash(model.root.position,1.2);
          else if((row.shotDown || row.bailed) && row.pose && model.root.position.distanceToSquared(f.position)<2000*2000){
            this.wrecks.add(row.slot,row.pose,row.surfaces,row.model??model.kind);
            if(!row.bailed)entities.spawnExplosion(model.root.position,0xff7432,8,4);
          }else if(!row.bailed)entities.spawnExplosion(model.root.position,0xff7432,16,10);
        }
        if(model){
          model.seen=frame;
          seen++;
          model.root.visible=false;
          model.motion.reset();
          model.damage.reset();
        }
        continue;
      }
      const kind=row.model??'catalina';
      if(!model || model.kind!==kind){
        if(model){
          disposeRemotePaint(model.root);
          model.root.removeFromParent();
        }
        model=this.remotePlane(kind);
        this.scene.add(model.root);
        this.models.set(row.id,model);
      }
      model.seen=frame;
      seen++;
      const {root,motion,catalina}=model;
      motion.step(dt,row.pose,row.life,!!this.state.winner,elapsed);
      root.visible=motion.hasPose;
      if(!root.visible)continue;
      root.position.copy(motion.position);
      root.quaternion.copy(motion.quaternion);
      if(catalina){
        catalina.leftEngineDamage=row.engines?.[0]??0;
        catalina.rightEngineDamage=row.engines?.[1]??0;
        catalina.update(dt,.86,row.team,row.bot && own?.hp ? root.position.distanceToSquared(f.position) : 0);
      }
      paintRemote(root,row.bot?undefined:row.livery,row.team);
      // Snapshot deltas give a confirmed section, not an exact bullet hole.
      // Place the spark on that section of the interpolated visible plane.
      const struck=model.damage.update(row);
      if(struck>=0 && root.position.distanceToSquared(f.position)<850*850){
        damagePoint(kind,struck,this.source).applyQuaternion(root.quaternion).add(root.position);
        entities.spawnFireFlash(this.source,0xffce84,kind==='catalina'?3.5:2.4,.095,.88);
      }
      if(this.state.collisions)this.scrape(row,root.position,root.quaternion,entities);
      if(row.slot%4===slot && root.position.distanceToSquared(f.position)<900*900)
        this.trail(row,root.position,root.quaternion,entities);
      const contact=this.contacts[contactCount++] ??= {x:0,z:0,integrity:0,slot:0,friendly:false};
      contact.x=root.position.x;
      contact.z=root.position.z;
      contact.integrity=row.hp;
      contact.slot=row.slot;
      contact.friendly=!!row.team && row.team===own?.team;
    }
    this.contacts.length=contactCount;
    // Every row has a unique pilot id. Only scan the models on a departure.
    if(seen!==this.models.size)for(const [id,model] of this.models)if(model.seen!==frame){
      disposeRemotePaint(model.root);
      this.scene.remove(model.root);
      this.models.delete(id);
    }
    if(this.flagRun && this.state.flags){
      this.flagTime+=dt;
      this.flagRun.update(this.state.flags,this.models,this.flagTime,this.contactsExpired?undefined:playerId,f.position);
    }
    if(!own)return;
    const spawn=own.life!==this.life;
    if(spawn){
      this.nextSteerAt=0;
      this.steering=false;
      this.disposeReplay();
      this.lossTime=0;
      this.attacker=undefined;
      this.watching=undefined;
      this.view='';
      this.crashed=false;
      this.damage=new SurfaceDamage();
      this.life=own.life;
      const {pos,heading}=arenaPosition(own.slot);
      if(this.state.wanaka){
        pos.x+=wanakaArenaCenter.x;
        pos.z+=wanakaArenaCenter.z;
      }
      // Break the head-on deadlock if both pilots respawn at the same instant.
      const flag=this.state.flags && own.team && flagLaunch(this.state.flags.bases,own.team,own.slot);
      if(flag)pos.set(flag.x,flag.y,flag.z);
      const raw=this.state.zone?.lanes?.[own.slot];
      const lane=Array.isArray(raw) && raw.length===4 && raw.every(Number.isFinite) &&
        Math.abs(raw[0])<=10000 && Math.abs(raw[2])<=10000 && raw[1]>=400 && raw[1]<=1200 ? raw:undefined;
      if(lane)pos.set(lane[0],lane[1],lane[2]);
      const yaw=flag?.yaw??lane?.[3]??(heading+(this.state.collisions && own.deaths>0 ? .16 : 0));
      if(!onSpawn?.(pos,yaw,own)){
        f.reset(pos,yaw);
        f.velocity.setLength(72);
        f.throttle=.86;
      }
    }
    // Count through the fighter replay too, while GameEngine owns the
    // camera. Bind the attacker to this life, never their next aircraft.
    const manual=this.state.manualRespawn;
    if(!own.hp && (manual || own.seconds>0) && !own.bailed && !own.sunk && !own.collision && own.killerId){
      const killer=this.state.rows.find(r=>r.id===own.killerId);
      if(!this.lossTime && killer)this.attacker={id:killer.id,life:killer.life};
      this.lossTime=Math.max(this.lossTime+dt,(manual?3:5)-own.seconds);
      if((!manual && this.lossTime>=5) || !killer?.hp || killer.id===own.id || killer.id!==this.attacker?.id ||
          killer.life!==this.attacker.life || (own.team && own.team===killer.team) || !killer.pose ||
          killer.bailed || !this.models.get(killer.id)?.root.visible)this.attacker=undefined;
    }else this.attacker=undefined;
    // A repair can complete between two render ticks, even if another
    // shot arrives before the next frame. Use ordered relay surface totals.
    const repaired=!spawn && own.hp===100 && this.previousHP>0 && this.previousHP<100;
    if(!spawn && this.previousHP>0 && own.bailed && own.pose){
      this.wrecks.add(own.slot,own.pose,own.surfaces,own.model);
    }
    this.previousHP=own.hp;
    f.hullFlood=own.flood??0;
    f.leftEngineDamage=own.engines?.[0]??0;
    f.rightEngineDamage=own.engines?.[1]??0;
    const parts=own.surfaces;
    if(!parts || parts[0]<this.damage.left || parts[1]<this.damage.right || parts[2]<this.damage.tail){
      if(this.damage.left || this.damage.right || this.damage.tail)this.damage=new SurfaceDamage();
    }
    this.damage.sync(parts);
    const moor=own.hp<100 && f.telemetry.isOnWater
      ? 'IDLE ≤10%  /  GS '+Math.round(Math.hypot(f.velocity.x,f.velocity.z)*1.94384)+' KT · TARGET ≤15' : '';
    this.repairHint=own.repair===0?'REPAIRED  /  READY FOR TAKEOFF'
      : own.repair?(f.hullFlood>0?'PUMPING '+Math.ceil(f.hullFlood)+'%':'REPAIRING')+'  /  HOLD IDLE '+own.repair+' S'
      : moor?(own.leak?'FLOODING '+Math.ceil(f.hullFlood)+'%':'REPAIR')+'  /  '+moor
      : '';
    if(!own.hp && !own.bailed && !own.collision && own.shotDown && !this.replay && !this.crashed && own.pose && this.lossTime<3.5 &&
        (!own.model || own.model==='catalina')){
      const section=this.damage.fracture || (own.slot%2?1:-1);
      this.replay=new Breakup([[own.slot,section,...own.pose]],this.scene,true);
    }
    if(!this.crashed && (own.fire?slot>=0:own.slot%4===slot))this.trail(own,f.position,f.quaternion,entities);
    if(own.hp && !this.crashed && (spawn || now>=this.nextPoseAt)){
      const onWater=own.leak?f.telemetry.isOnWater:(!own.model || own.model==='catalina') && f.telemetry?.isOnWater || undefined;
      const sent=this.send('arenaPose',{onWater,throttle:own.fire?f.throttle:undefined,moored:own.hp<100 && f.moored || undefined,pose:[...f.position.toArray(),...f.quaternion.toArray(),...f.velocity.toArray()]});
      // Retry with a fresh pose on the next 60 Hz frame. Back off to the
      // normal cadence if the uplink stays blocked. Never queue old poses.
      this.retryDelayMs=sent?0:spawn?15:Math.min(45,this.retryDelayMs+15);
      this.nextPoseAt=now+(this.retryDelayMs || 45);
    }
    const scrape=this.scrape(own,f.position,f.quaternion,entities);
    return {spawn,repaired,scrape,sunk:own.sunk,bailed:own.bailed,hp:this.crashed?0:own.hp};
  }
}
