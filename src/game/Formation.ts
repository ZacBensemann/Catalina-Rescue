import {WingRecovery} from './WingRecovery';
import {FlightScores,escortsId} from './FlightScores';
import {readShot,wingShotAllowed,WingCadence} from './SharedShots';
import {Duel,DuelSeries,hitSection} from './Duel';
import {FriendlyContacts} from './FriendlyContacts';
import {formationEngines} from './FormationEngines.ts';
import {paintRemote,disposeRemotePaint} from './RemotePaint.ts';
import {joinPosition} from './JoinPosition';
import {alpineJoin} from './AlpineJoin';
import type {FjordPursuit} from './FjordPursuit';
import type {AlpinePilot,AlpineRescue} from './AlpineRescue';
import {outside,tagReentry} from './TagRound';
import {Quaternion, Scene, Vector3} from 'three';
import {Mitchell} from '../entities/Mitchell';
import {LandPlane} from '../entities/LandPlane';
import {FormationPlane} from '../entities/FormationPlane';
import type {MissionEntities} from '../entities/MissionEntities';
import type {WeatherSystem} from '../physics/WeatherSystem';
import type {FlightDynamics} from '../physics/FlightDynamics';
import {multiplayer as net} from '../net/MultiplayerClient';
import type {MissionSnapshot, RoomPlayer, ShipPose, WorldSnapshot} from '../net/MultiplayerProtocol';
import {Escorts} from './Escorts';
import type {Difficulty,HudSnapshot,MissionConfig} from '../types';

const idle = {yaw:0,pitch:0,firing:false};
type Mode = 'dogfight'|'free';
type AlpineTerrain=(x:number,z:number)=>number|null;
type AlpineWater=(x:number,z:number)=>number;
const validQueue=(n:unknown):n is number=>typeof n==='number' && Number.isInteger(n) && n>=5 && n<=15;

// Each browser integrates its own aircraft. Only the lead owns the encounter.
export class Formation {
  public livery='stock';
  private get pilotPaint(){return this.duel || this.livery==='stock'?undefined:this.livery;}
  airframe:import('../types').AirframeVariant='rescue';
  fighter?:import('../types').Fighter;
  turret={...idle};
  boats=0;
  breakwater?:import('./Breakwater').Breakwater;
  nature?:import('../types').MissionConfig['nature'];
  natureSeed?:number;
  cloudBase?:number;
  fireCoop?:import('./FireCoop').FireCoop;
  evacCoop?:import('./EvacCoop').EvacCoop;
  airTag?:unknown;
  race?:import('./CanyonRound').RaceFrame & {hostPing:number};
  tasmanArena=false;
  queenstown=false;
  wanaka=false;
  milford=false;
  milfordQueue=15;
  alpineFlight=false;
  alpineRescue?:AlpineRescue;
  fjord?:FjordPursuit;
  private lastWet=-Infinity;
  alpineModel:NonNullable<MissionConfig['model']>='cessna';
  alpineStart:NonNullable<MissionConfig['start']>='air';
  alpineSpawn?:'peaks'|'bay'|'hawea'|'falls';
  get radialCombat():boolean{
    return !this.fighter && !this.tasmanArena && !this.nature && !this.evacCoop &&
      (!!this.duel || this.mode==='dogfight' || this.boats>0 || !!this.breakwater);
  }
  private readonly patrolPilots:{x:number,y:number,z:number}[]=[];
  advancePatrol(time:number,entities:MissionEntities){
    return this.breakwater?.update(time,entities.enemies,this.patrolPilots)??0;
  }
  series?:DuelSeries;
  wrecks?:number[][];
  private broken=[0,0];

  // Freeze the referee's last known pose once, including both pilots in a draw.
  recordLoss(f:FlightDynamics){
    if(!this.duel || this.wrecks || !this.duel.over || this.duel.interruption)return;
    const poses:number[][]=[];
    if(this.duel.lead<=0)poses.push([0,this.broken[0]||this.duel.surfaces.lead.fracture||-1,...f.position.toArray(),...f.quaternion.toArray(),...f.velocity.toArray()]);
    const rival=this.models[0]?.root;
    if(this.duel.rival<=0 && rival)poses.push([1,this.broken[1]||this.duel.surfaces.rival.fracture||1,...rival.position.toArray(),...rival.quaternion.toArray(),...this.rivalVelocity.toArray()]);
    this.wrecks=poses;
  }

  hideTraffic(){for(const m of this.models)m.root.visible=false;}

  dispose(){
    for(const model of this.models)disposeRemotePaint(model.root);
  }

  readonly duel?:Duel;
  readonly duelist?:string;
  private readonly referee=net.room?.hostId;

  // Bind a round to the original two pilots. A new wingman waits for a rematch.
  duelInterruption(){
    if(!this.duel)return;
    if(!this.referee || net.room?.hostId!==this.referee ||
       (!net.isHost && (net.mySeat!=='wingman' || net.playerId!==this.duelist)))return 'cancelled';
    if(!net.players.some(p=>p.seat==='wingman' && p.id===this.duelist))return 'forfeit';
  }
  private rivalPosition?:Vector3;
  private rivalVelocity=new Vector3();

  readonly scores?:FlightScores;
  readonly recovery=new WingRecovery();

  recoverWing(f:FlightDynamics,terrain:(x:number,z:number)=>number,alpineTerrain?:AlpineTerrain,water?:AlpineWater){
    if(this.milford && !alpineTerrain)return;
    if((!this.alpineFlight && !this.scores && !this.breakwater && !this.fireCoop && !this.evacCoop && this.nature!=='tag') || this.joinedId===undefined || net.mySeat!=='wingman')return;
    const world=net.getLatestSnapshot();
    if(!world || world.extra?.flightId!==this.joinedId || world.extra.sortie!==this.mode)return;
    if(this.alpineFlight && !this.matchesAlpine(world))return;
    if(this.nature==='tag' && !this.matchesTag(world))return;
    const result=this.recovery.update(world.mission.missionTime,world.mission.state);
    this.scores?.sync(world.extra.scores);
    this.breakwater?.sync(world.extra.breakwater);
    this.alpineRescue?.sync(world.extra.alpineRescue);
    this.fjord?.sync(world.extra.fjord);
    this.fireCoop?.read();
    if(world.mission.state!=='playing' && this.evacCoop){
      const {x,y,z}=f.position;
      // The tender pass can complete during a wingman's six-second recovery.
      // Consume the final manifest even though aircraft physics is suspended.
      this.evacCoop.update(0,{x,y,z,speed:0,onWater:false});
    }
    let alpineStart;
    if(result==='rejoin'){
      this.joinedId=undefined;
      alpineStart=this.join(f,world,terrain,alpineTerrain,water);
    }else if(result==='waiting'){
      // Retire the old pose immediately so it cannot attract fire or collide.
      net.sendWingmanState({flightId:this.joinedId,name:this.mode,airframe:this.airframe,livery:this.pilotPaint,pose:this.pose(f,0),turret:idle});
    }
    return {result,mission:world.mission,alpineStart} as const;
  }

  bindCombat(entities:MissionEntities,lead:Vector3,velocity:Vector3,orientation:Quaternion){
    if(this.scores && net.isHost){
      const scores=this.scores;
      const leadScoreId=net.scoreId(net.playerId!);
      entities.onFighterHit=(enemy,shooter,destroyed)=>scores.hit(enemy,shooter??leadScoreId,destroyed);
    }
    const duel=this.duel;
    if(!duel || !net.isHost)return;
    entities.onDuelShot=(shot,dt)=>{
      if(!this.rivalPosition || duel.over)return false;
      const target=shot.rival?lead:this.rivalPosition;
      const part=hitSection(shot.position,shot.velocity,dt,target,shot.rival?velocity:this.rivalVelocity,
        shot.rival?orientation:this.models[0].root.quaternion);
      return !!part && duel.queueShot(shot.rival?'lead':'rival',14,true,part);
    };
  }

  private models: (FormationPlane|LandPlane|Mitchell)[] = [];
  readonly escorts: Escorts;
  private contacts=new FriendlyContacts();
  leadContact=false;
  private smokeDelay=0;
  private scene: Scene;
  private mode: Mode;
  private cadence = new Map<string,WingCadence>();
  private used = 0;
  readonly flightId=Date.now();
  public carrierStart=false;
  joinedId?:number;

  join(f:FlightDynamics,world:WorldSnapshot,terrain:(x:number,z:number)=>number,alpineTerrain?:AlpineTerrain,water?:AlpineWater){
    const id=world.extra?.flightId;
    if(this.joinedId!==undefined || typeof id!=='number' || !Number.isFinite(id) || world.extra?.sortie!==this.mode)return;
    // Never fall back to Pacific island heights against the fjord walls.
    if(!!world.extra.milford!==this.milford || this.milford && (!this.alpineFlight || !alpineTerrain))return;
    if(!!world.extra.alpineFlight!==this.alpineFlight || (!!world.extra.wanaka && !this.alpineFlight && this.nature!=='tag'))return;
    if((this.nature==='tag' || world.extra.nature==='tag') && !this.matchesTag(world))return;
    if(this.nature==='canyon'){this.joinedId=id;return;}
    if(this.duel){
      const p=new Vector3(30,Math.max(320,terrain(30,-430)+80),-430);
      f.reset(p,Math.PI);
      f.velocity.setLength(72);
      f.throttle=.86;
      this.joinedId=id;
      return;
    }
    const slot=net.players.filter(p=>p.seat==='wingman').findIndex(p=>p.id===net.playerId);
    if(slot<0)return;
    const traffic=net.getInterpolatedWingmen(undefined,500)
      .filter(w=>w.flightId===id && w.pose.hull>0).map(w=>w.pose.pos);
    if(this.alpineFlight){
      if(!this.matchesAlpine(world))return;
      this.fjord?.sync(world.extra.fjord);
      // Remember the lead's original runway layout even if room membership
      // changes before we take over the flight.
      if(this.milford)this.milfordQueue=validQueue(world.extra.milfordQueue)?world.extra.milfordQueue:15;
      const start=alpineJoin(f,world,slot,alpineTerrain??terrain,traffic,this.wanaka?water:undefined);
      this.joinedId=id;
      return start;
    }
    const escorts=world.extra?.escorts;
    if(Array.isArray(escorts))for(const row of escorts.slice(0,3)){
      if(Array.isArray(row)&&row.length===7&&row.every(Number.isFinite))traffic.push(new Vector3().fromArray(row));
    }
    // A chocked lead still supplies a heading. Wingmen stay airborne in
    // echelon (at least 63 m abeam and 75 m ASL), clear of the catapult.
    const spawn=joinPosition(world.ship,slot,terrain,traffic);
    if(this.nature==='tag' && (outside(spawn.pos,this.wanaka) || (this.queenstown || this.wanaka) && outside(world.ship.pos,this.wanaka))){
      // A late wingman can otherwise appear beyond the scoring boundary
      // behind a lead returning from an excursion.
      const entry=tagReentry(slot+1,terrain,[world.ship.pos,...traffic],this.wanaka);
      spawn.pos.copy(entry.pos);
      spawn.heading=entry.heading;
      spawn.velocity.set(-Math.sin(entry.heading)*72,0,-Math.cos(entry.heading)*72);
    }
    if(this.fighter)f.configureLand(this.fighter,'air',spawn.pos,spawn.heading);
    else f.reset(spawn.pos,spawn.heading);
    f.velocity.copy(spawn.velocity);
    f.throttle=Math.max(.65,world.ship.throttle);
    this.joinedId=id;
  }

  readonly allies:NonNullable<HudSnapshot['allies']> = [];
  constructor(scene:Scene,mode:Mode,count:number,position:Vector3,height:(x:number,z:number)=>number,duel=false,private readonly map:import('../world/PacificMaps').PacificMap='lagoon',allySkill?:Difficulty,private readonly difficulty:Difficulty='veteran') {
    this.scene=scene;
    this.mode=mode;
    if(!duel && mode==='dogfight' && net.inRoom){
      this.scores=new FlightScores();
      if(net.isHost && count>0)this.scores.register(escortsId,'AI escorts');
    }
    if(duel){
      this.duel=new Duel();
      this.duelist=net.isHost?net.players.find(p=>p.seat==='wingman')?.id:net.playerId??undefined;
    }
    this.escorts=new Escorts(net.mySeat!=='wingman' && mode==='dogfight'?count:0,position,height,allySkill,duel);
    this.escorts.onWingHit=(id,damage)=>{
      if(this.duel){this.duel.queueShot('rival',damage);return;}
      if(net.isHost)net.sendGameEvent('wingDamage',{flightId:this.flightId,damage},id);
    };
  }

  private draw(dt:number,position:{x:number,y:number,z:number},q:{x:number,y:number,z:number,w:number},power:number,integrity=100,gear=0,turret=idle,livery?:unknown,role?:'lead'|'wing',speed=96,running=true){
    if(this.models.length===this.used){
      const type=this.alpineFlight?this.alpineModel:this.fighter;
      const model=type==='mitchell'?new Mitchell(this.scene,false):type && type!=='catalina'?new LandPlane(this.scene,type,false):new FormationPlane();
      this.scene.add(model.root);
      this.models.push(model);
    }
    const model=this.models[this.used++];
    // The same slot may represent a different wingman or an AI escort next frame.
    paintRemote(model.root,!this.duel && typeof livery==='string'?livery:undefined);
    model.root.visible=true;
    model.root.position.copy(position);
    model.root.quaternion.copy(q).normalize();
    if(model instanceof Mitchell)model.aim(turret.yaw,turret.pitch);
    if(model instanceof LandPlane || model instanceof Mitchell)model.sync(model.root.position,model.root.quaternion,dt,power,running,false,false,speed,position.y,gear);
    else {
      // Pooled slots also fly AI escorts. Reset both sides before each prop step.
      const loss=role && this.radialCombat ? formationEngines(integrity/100,role==='wing') : undefined;
      model.leftEngineDamage=loss?.left??0;
      model.rightEngineDamage=loss?.right??0;
      model.update(running?dt:0,power);
    }
    this.allies.push({x:position.x,z:position.z,integrity});
  }

  fire(origin:Vector3,direction:Vector3,speed:number,kind:number,dorsal=false){
    if(!net.inRoom || this.nature || this.evacCoop || this.alpineFlight)return;
    const shot=[origin.x,origin.y,origin.z,direction.x,direction.y,direction.z,speed,kind];
    if(net.isHost)this.distribute(shot);
    else if(net.mySeat==='wingman' && this.joinedId!==undefined && kind===1)
      net.sendGameEvent('wingShot',{flightId:this.joinedId,shot,dorsal,stamp:performance.now()},net.room?.hostId);
  }

  private distribute(shot:number[],shooter?:string){
    for(const p of net.players)if(p.seat==='wingman' && p.ready)
      net.sendGameEvent('flightShot',{flightId:this.flightId,shot,shooter},p.id);
  }

  receiveShot(from:string,kind:string,data:Record<string,unknown>,entities:MissionEntities){
    if(this.nature || this.evacCoop || this.alpineFlight)return;
    if(net.isHost && kind==='wingShot'){
      if(this.duel && from!==this.duelist)return;
      const shot=readShot(data.shot,this.flightId,data.flightId);
      if(!shot || !net.players.some(p=>p.id===from && p.seat==='wingman' && p.ready))return;
      const pilot=net.getInterpolatedWingmen(undefined,500).find(w=>w.id===from && w.name===this.mode && w.flightId===this.flightId);
      if(!pilot || pilot.pose.hull<=0 || !wingShotAllowed(shot,pilot.pose.pos))return;
      const dorsal=data.dorsal===true && this.fighter==='mitchell' && net.crewSeats(from).gunner;
      const key=dorsal?from+'/dorsal':from;
      const clock=this.cadence.get(key)??new WingCadence();
      if(!clock.accept(performance.now(),data.stamp))return;
      this.cadence.set(key,clock);
      entities.spawnPlayerProjectile(shot.origin,shot.direction,250,14,0,true,true,net.scoreId(from));
      this.distribute(data.shot as number[],from);
      return;
    }
    if(kind!=='flightShot'||net.mySeat!=='wingman'||from!==net.room?.hostId||data.shooter===net.playerId)return;
    const shot=readShot(data.shot,this.joinedId,data.flightId);
    if(!shot)return;
    // Visual replicas never apply damage. Health arrives from lead snapshots and hit events.
    if(shot.kind===0)entities.spawnEnemyProjectile(shot.origin,shot.direction,shot.speed,0,true);
    else entities.spawnPlayerProjectile(shot.origin,shot.direction,shot.speed,0,shot.kind===2?20:0,true);
  }

  // Free flights share the scenery, clock and aircraft type, not the lead's
  // controls. A cold parked peer keeps its prop still until engine start.
  private drawAlpine(dt:number,pose:ShipPose,pilot:RoomPlayer,livery:unknown,running?:boolean){
    if(pose.hull<=0)return;
    const speed=Math.hypot(pose.vel.x,pose.vel.y,pose.vel.z);
    this.draw(dt,pose.pos,pose.quat,pose.throttle,pose.hull*100,pose.gear,idle,livery,undefined,
      speed,running??(pose.throttle>0 || speed>1));
    const contact=this.allies[this.allies.length-1];
    contact.pilotId=pilot.id;
    contact.pilotName=pilot.name;
    contact.y=pose.pos.y;
    contact.lead=pilot.host;
  }

  private validTagRegion(){
    return this.nature==='tag' && this.mode==='free' && !this.milford && !this.alpineFlight && !this.alpineRescue &&
      !(this.queenstown && this.wanaka) && (!(this.queenstown || this.wanaka) || this.tasmanArena && this.map==='lagoon');
  }

  matchesTag(world:WorldSnapshot){
    const x=world.extra;
    return this.validTagRegion() && x?.nature==='tag' && x.sortie==='free' && x.map===this.map &&
      !!x.tasmanArena===this.tasmanArena && !!x.queenstown===this.queenstown && !!x.wanaka===this.wanaka &&
      !x.milford && !x.alpineFlight && !x.alpineRescue && !x.volcano && !x.duelist && !x.carrierStart;
  }

  private validAlpineSpawn(spawn:unknown){
    return spawn===undefined || spawn==='bay' || spawn==='peaks' ||
      (this.wanaka && spawn==='hawea') || (this.milford && spawn==='falls');
  }

  private validAlpineRegion(){
    return Number(this.queenstown)+Number(this.wanaka)+Number(this.milford)===1 && !this.tasmanArena && this.mode==='free' &&
      !this.nature && !this.evacCoop && !this.duel && !this.carrierStart &&
      (!this.fjord || this.milford && this.alpineModel==='corsair' && this.alpineStart==='air' && this.alpineSpawn===undefined) &&
      (this.queenstown || !this.alpineRescue) && this.validAlpineSpawn(this.alpineSpawn) &&
      (this.alpineSpawn===undefined || this.alpineStart==='air');
  }

  private matchesAlpine(world:WorldSnapshot){
    const x=world.extra;
    return this.validAlpineRegion() && x?.alpineFlight===true && x.map==='lagoon' && x.sortie==='free' &&
      !x.tasmanArena && !x.nature && !x.volcano && !x.duelist && !x.carrierStart &&
      (this.fjord ? !!x.fjord && typeof x.fjord==='object' && 'routeIndex' in x.fjord &&
        x.fjord.routeIndex===this.fjord.routeIndex : x.fjord===undefined) &&
      this.validAlpineSpawn(x.alpineSpawn) &&
      (this.queenstown?x.queenstown===true:!x.queenstown && x.alpineRescue===undefined) &&
      (this.wanaka?x.wanaka===true:!x.wanaka) &&
      (this.milford?x.milford===true && x.alpineStart===this.alpineStart && x.alpineSpawn===this.alpineSpawn &&
        (x.milfordQueue===undefined || validQueue(x.milfordQueue)):!x.milford) &&
      x.alpineModel===this.alpineModel && !!x.alpineRescue===!!this.alpineRescue;
  }

  /** Only the lead may credit a rescue. A dry pass can spot the raft but
   * pulling alongside also requires a wet hull at lake level. */
  rescuePilots(terrain?:AlpineTerrain):AlpinePilot[]{
    if(this.wanaka || this.milford || !this.alpineRescue || !net.isHost || this.alpineModel!=='catalina')return [];
    return this.livePilots(terrain);
  }

  pursuitPilots():AlpinePilot[]{
    return this.fjord && net.isHost?this.livePilots():[];
  }

  private livePilots(terrain?:AlpineTerrain):AlpinePilot[]{
    const crew:AlpinePilot[]=[];
    for(const w of net.getInterpolatedWingmen(undefined,500)){
      if(w.flightId!==this.flightId || w.name!==this.mode || !(w.pose.hull>0) ||
        !net.players.some(p=>p.id===w.id && !p.host && p.seat==='wingman' && p.ready))continue;
      const {x,y,z}=w.pose.pos;
      const speed=Math.hypot(w.pose.vel.x,w.pose.vel.z);
      if(!Number.isFinite(x+y+z+speed))continue;
      const onWater=w.onWater===true && Math.abs(y-2.15)<=4 && (terrain?.(x,z)??0)<=0;
      crew.push({id:w.id,x,y,z,speed,onWater});
    }
    return crew;
  }

  private updateAlpine(dt:number,f:FlightDynamics,hull:number){
    const guest=net.mySeat==='wingman';
    const id=guest?this.joinedId:this.flightId;
    const latest=guest?net.getLatestSnapshot():null;
    const shared=latest && id!==undefined && latest.extra?.flightId===id && this.matchesAlpine(latest)?latest:null;
    if(shared){
      this.alpineRescue?.sync(shared.extra?.alpineRescue);
      this.fjord?.sync(shared.extra?.fjord);
      const smooth=net.getInterpolatedSnapshot();
      const lead=smooth?.extra?.flightId===id && smooth && this.matchesAlpine(smooth)?smooth:shared;
      const pilot=net.players.find(p=>p.host);
      if(pilot)this.drawAlpine(dt,lead.ship,pilot,lead.extra?.livery,lead.extra?.alpineRunning!==false);
      if(shared.mission.state==='playing'){
        // Briefly bridge bobbing over a wave crest during a water pickup.
        const now=this.alpineRescue?performance.now():0;
        if(this.alpineRescue && f.telemetry.isOnWater)this.lastWet=now;
        net.sendWingmanState({flightId:id,name:this.mode,airframe:this.airframe,livery:this.pilotPaint,
          onWater:this.alpineRescue && now-this.lastWet<250,pose:this.pose(f,hull),turret:idle});
      }
    }
    if(net.isHost || shared){
      for(const w of net.getInterpolatedWingmen(undefined,500)){
        if(w.flightId!==id || w.name!==this.mode)continue;
        const pilot=net.players.find(p=>p.id===w.id && p.seat==='wingman' && p.ready);
        if(pilot)this.drawAlpine(dt,w.pose,pilot,w.livery);
      }
    }
    // Do not collide with other pilots, including when two clients overlap
    // briefly on a reconnect or respawn. Suppress an intersecting silhouette.
    for(let i=0;i<this.models.length;i++){
      const root=this.models[i].root;
      if(i>=this.used){
        disposeRemotePaint(root);
        root.visible=false;
      }else if(root.position.distanceToSquared(f.position)<12**2)root.visible=false;
    }
    return shared;
  }

  update(dt:number,f:FlightDynamics,hull:number,entities:MissionEntities):WorldSnapshot|null{
    this.leadContact=false;
    this.rivalPosition=undefined;
    this.used=this.allies.length=0;
    if(this.alpineFlight)return this.updateAlpine(dt,f,hull);
    this.smokeDelay-=dt;
    const smoke=this.smokeDelay<=0;
    if(smoke)this.smokeDelay=.095;
    const guest=net.mySeat==='wingman';
    const world=guest?net.getInterpolatedSnapshot():null;
    // A rematch can begin before the interpolator retires the last wreck.
    // Never apply an earlier round's hull, hits or result to a fresh duel.
    const shared=world?.extra?.sortie===this.mode && (!(this.duel || this.breakwater || this.nature || this.evacCoop) || world.extra.flightId===this.joinedId)
      && (this.nature!=='tag' || this.matchesTag(world))?world:null;
    if(this.scores && net.isHost){
      for(const player of net.players){
        if(player.host || (player.seat==='wingman' && player.ready))this.scores.register(player.scoreId??player.id,player.name);
      }
    }
    if(this.breakwater){
      this.patrolPilots.length=0;
      if(!guest && hull>0)this.patrolPilots.push(f.position);
      if(shared)this.breakwater.sync(shared.extra?.breakwater);
    }
    if(guest && shared){
      if(shared.extra?.flightId===this.joinedId)entities.syncWrecks(shared.extra?.sunkBoats,shared.mission.missionTime);
      if(shared.extra?.flightId===this.joinedId)this.scores?.sync(shared.extra?.scores);
      if(this.duel && typeof shared.extra?.rivalHull==='number'){
        // Mission results are discrete, but pose interpolation can leave the
        // referee's hull above zero on the first terminal snapshot.
        this.duel.lead=shared.mission.state==='defeat'?0:shared.ship.hull*100;
        this.duel.rival=shared.extra.rivalHull;
        this.duel.surfaces.rival.sync(shared.extra.rivalSurfaces);
        this.duel.surfaces.lead.sync(shared.extra.leadSurfaces);
        const hits=shared.extra.rivalHits;
        if(typeof hits==='number' && Number.isSafeInteger(hits) && hits>=0)this.duel.hits.rival=hits;
        const kills=shared.extra.rivalKills;
        if(kills===0 || kills===1)this.duel.kills.rival=kills;
      }
      this.draw(dt,shared.ship.pos,shared.ship.quat,shared.ship.throttle,this.duel?.lead??shared.ship.hull*100,shared.ship.gear,shared.turret,shared.extra?.livery,'lead');
      const poses=shared.extra?.escorts;
      const health=shared.extra?.escortHealth;
      if(Array.isArray(poses)) for(const [index,row] of poses.slice(0,3).entries()){
        if(!Array.isArray(row)||row.length!==7||!row.every(Number.isFinite))continue;
        const hp=Array.isArray(health)&&Number.isFinite(health[index])?health[index]:100;
        this.draw(dt,new Vector3().fromArray(row),new Quaternion().fromArray(row,3),.75,hp);
      }
      net.sendWingmanState({flightId:this.joinedId,name:this.mode,airframe:this.airframe,livery:this.pilotPaint,pose:this.pose(f,hull),turret:this.turret,
        onWater:this.evacCoop && f.telemetry.isOnWater});
    } else if(!guest){
      this.escorts.update(dt,f.position,f.quaternion,entities);
      if(!this.nature && !this.evacCoop)this.contacts.record('lead',f);
      this.escorts.ships.forEach((ship,i)=>{
        if(ship.integrity>0)this.contacts.record('ai'+i,ship);
      });
    }
    if(net.isHost || shared){
      for(const w of net.getInterpolatedWingmen(undefined,500)){
        if(w.flightId!==(guest?this.joinedId:this.flightId) || w.name!==this.mode || !net.players.some(p=>p.id===w.id && p.seat==='wingman'))continue;
        if(w.pose.hull<=0 || (this.duel && w.id!==this.duelist))continue;
        if(this.breakwater && !guest && net.players.some(p=>p.id===w.id && p.ready))this.patrolPilots.push(w.pose.pos);
        this.draw(dt,w.pose.pos,w.pose.quat,w.pose.throttle,this.duel?.rival ?? w.pose.hull*100,w.pose.gear,w.turret,w.livery,'wing');
        if(!guest && this.mode==='dogfight'){
          this.rivalVelocity.copy(w.pose.vel);
          this.rivalPosition=this.models[this.used-1].root.position;
          this.escorts.trackWing(w.id,this.models[this.used-1].root.position,w.pose.vel,w.pose.hull);
        }
        if(!guest && !this.nature && !this.evacCoop)this.contacts.record('wing'+w.id,this.models[this.used-1].root);
      }
    }
    if(!guest && !this.nature && !this.evacCoop){
      this.contacts.resolve((id,part,other)=>{
        if(this.duel){
          // FriendlyContacts calls once per participant.
          if(id==='lead' && !this.duel.over){
            if(part || other){
              this.broken=[part || -1,other || 1];
              this.duel.lead=this.duel.rival=0;
            }else this.duel.collide();
          }
          return;
        }
        if(id==='lead')this.leadContact=true;
        else if(id.startsWith('wing'))net.sendGameEvent('friendlyContact',{flightId:this.flightId},id.slice(4));
        else {
          const ship=this.escorts.ships[Number(id.slice(2))];
          if(ship.integrity<=0)return;
          ship.integrity=Math.max(0,ship.integrity-35);
          if(!ship.integrity)entities.spawnExplosion(ship.position.clone(),0xff7835,22,8);
          else entities.spawnFireFlash(ship.position,0xffbe69,2.5,.18);
        }
      });
      for(const ship of this.escorts.ships)if(ship.integrity>0)this.draw(dt,ship.position,ship.quaternion,.75,ship.integrity);
    }
    if(smoke)this.allies.forEach((ally,index)=>{
      if(ally.integrity<=50){
        const model=this.models[index],root=model.root;
        const right=model instanceof FormationPlane && model.rightEngineDamage>0;
        const part=index===0 && this.duel ? this.duel.surfaces[guest?'lead':'rival'].fracture : 0;
        const source=part===2 ? new Vector3(0,3.4,7.5)
          : part ? new Vector3(part*3.9,3.24,-1) : new Vector3(right?3.6:-3.6,1.7,1);
        source.applyQuaternion(root.quaternion).add(root.position);
        entities.spawnSoftSmoke(source,0x28262b,1.8,9,1.6,0.66,new Vector3(1,3,0));
      }
    });
    // Coincident grid starts and passes are non-contact.
    if(this.nature==='canyon')for(let i=0;i<this.used;i++){
      const root=this.models[i].root;
      if(root.position.distanceToSquared(f.position)<28**2)root.visible=false;
    }
    for(let i=this.used;i<this.models.length;i++){
      const {root}=this.models[i];
      if(root.visible)disposeRemotePaint(root);
      root.visible=false;
    }
    // Interpolate the lead aircraft visually, but consume the exact mission
    // score from the same packet as the passenger manifest. The final tender
    // bonus otherwise arrives one frame after the wingman's debrief freezes.
    if(guest && this.evacCoop && this.joinedId!==undefined){
      const latest=net.getLatestSnapshot();
      if(latest?.extra?.flightId===this.joinedId && latest.extra.evac)return latest;
    }
    return shared;
  }

  private pose(f:FlightDynamics,hull:number){
    return {pos:f.position,quat:f.quaternion,vel:f.velocity,throttle:this.alpineFlight&&!f.engineRunning?0:f.throttle,
      flaps:f.flaps,hull,gear:this.fighter||this.alpineFlight?f.gearExtension:undefined};
  }

  publish(f:FlightDynamics,hull:number,entities:MissionEntities,mission:MissionSnapshot,weather:WeatherSystem){
    if(this.milford && !this.alpineFlight)return;
    if(!net.isHost || this.duelInterruption() || this.duel?.interruption || (!this.alpineFlight && !net.players.some(p=>p.seat==='wingman')))return;
    if((this.nature==='tag' || this.wanaka && !this.alpineFlight) && !this.validTagRegion())return;
    if(this.alpineFlight){
      if(!this.validAlpineRegion())return;
      net.broadcastWorldSnapshot({
        ship:this.pose(f,hull),turret:idle,mission,objectives:[],enemies:[],
        extra:{flightId:this.flightId,sortie:'free',map:'lagoon',queenstown:this.queenstown||undefined,
          wanaka:this.wanaka||undefined,milford:this.milford||undefined,alpineFlight:true,
          fjord:this.fjord?.snapshot(),
          milfordQueue:this.milford && !this.fjord?(validQueue(this.milfordQueue)?this.milfordQueue:15):undefined,
          alpineModel:this.alpineModel,alpineStart:this.alpineStart,alpineSpawn:this.alpineSpawn,
          alpineRescue:this.alpineRescue?.snapshot(),
          alpineRunning:f.engineRunning,livery:this.pilotPaint,difficulty:this.difficulty,
          sky:weather.formationSample(mission.missionTime)}
      });
      return;
    }
    const survivors=this.escorts.ships.filter(s=>s.integrity>0);
    const finished=mission.state!=='playing';
    const fire=this.fireCoop?.snapshot(finished);
    const sent=net.broadcastWorldSnapshot({
      ship:this.pose(f,hull),turret:this.turret,mission,objectives:[],
      enemies:entities.enemies.map(e=>({id:e.id,kind:e.kind,pos:e.position,yaw:e.yaw,hpRatio:e.hp/e.maxHp,
        vel:e.velocity,pitch:e.pitch,bank:e.bank})),
      extra:{carrierStart:this.carrierStart || undefined,livery:this.pilotPaint,
        nature:this.nature,natureSeed:this.natureSeed,cloudBase:this.cloudBase,fire,airTag:this.airTag,race:this.race,
        tasmanArena:this.tasmanArena || undefined,queenstown:this.queenstown || undefined,wanaka:this.wanaka || undefined,
        volcano:this.evacCoop?.config,evac:this.evacCoop?.snapshot(),
        sunkBoats:entities.sunkBoats.length?entities.sunkBoats:undefined,
        sortie:this.mode,map:this.map,difficulty:this.difficulty,spitfire:this.fighter==='spitfire',fighter:this.fighter,boats:this.boats,breakwater:this.breakwater?.state,scores:this.scores?.rows,flightId:this.flightId,duelist:this.duelist,wrecks:this.wrecks,series:this.series?.wire(),rivalHull:this.duel?.rival,leadSurfaces:this.duel?.surfaces.lead.wire(),rivalSurfaces:this.duel?.surfaces.rival.wire(),rivalHits:this.duel?.hits.rival,rivalKills:this.duel?.kills.rival,sky:weather.formationSample(mission.missionTime),escortHealth:survivors.map(s=>s.integrity),escorts:survivors.map(s=>[...s.position.toArray(),...s.quaternion.toArray()])}
    });
    if(sent && fire)this.fireCoop?.sent(finished);
  }
}
