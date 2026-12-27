import {dispatchFinish} from './DispatchChain';
import {deckAssist} from './DeckAssist';
import {DeckQualification} from './DeckQualification';
import {RecoveryDeck} from '../graphics/RecoveryDeck';
import {CarrierLaunch,carrierSite,teamCarrierSites} from './CarrierLaunch';
import {createCarrier} from '../world/Carrier';
import type {SquadOrder} from './Arena';
import {RearThreat} from './RearThreat';
import {GearContact} from '../graphics/GearContact.ts';
import {BlisterTouch} from '../input/BlisterTouch';
import {BlisterAim} from './BlisterAim';
import { BattleScars } from '../graphics/BattleScars';
import { PhotoEnvironment } from '../graphics/PhotoEnvironment';
import { buildMarineEnvironment } from '../graphics/MarineEnvironment';
import { PositionLights } from '../graphics/PositionLights';
import {advanceGunCooldown,nextGunCooldown} from './GunTiming';
import {arenaWeapon,localBoostXp,type ArenaModelId,type ArenaWeaponId} from '../../server/weapons.mjs';
import {RespawnKit} from '../ui/RespawnKit';
import {readPacificMap} from '../world/PacificMaps';
import {LocalArena} from './LocalArena';
import {PanelGlance} from '../ui/PanelGlance';
import {FormationHold} from './FormationHold';
import {viewport,watchViewport} from '../ui/Viewport';
import {standardPad,touchDevice,type PilotMode,type StartView} from '../input/Devices';
import {TouchPilot} from '../input/TouchPilot';
import type {Graphics} from '../graphics/Graphics';
import { FuelDepot } from '../entities/FuelDepot';
import { CoastalRadar } from '../entities/CoastalRadar';
import { Breakwater, onBombRun } from './Breakwater';
import {formationEngines,formationEngineHint} from './FormationEngines';
import {FormationSmoke} from './FormationSmoke';
import { Formation } from './Formation';
import { FrameBudget } from '../graphics/FrameBudget';
import { AirframeContacts } from '../physics/AirframeContacts';
import { CanyonRace } from './CanyonRace';
import {queenstownTagStart,wanakaTagStart} from './TagRound';
import {alpineLeadStart,milfordQueue} from './AlpineJoin';
import {fjordSight} from './FjordHunters';
import {FjordPursuit} from './FjordPursuit';
import {fjordRoutes} from './FjordRoutes';
import {FjordScene} from '../graphics/FjordScene';
import {AlpineRescue,type AlpinePilot} from './AlpineRescue';
import {alpineRoutes} from './AlpineRoutes';
import {AlpineRescueScene} from '../graphics/AlpineRescueScene';
import { AirTag } from './AirTag';
import { EvacCoop } from './EvacCoop';
import { FireCoop } from './FireCoop';
import { FireMission } from './FireMission';
import { FireScene } from '../graphics/FireScene';
import { FireDisplay } from '../ui/FireDisplay';
import { FormationChallenge } from './FormationChallenge';
import { CircuitTrial } from './CircuitTrial';
import { NatureMission } from './NatureMission';
import { NatureWeather } from '../graphics/NatureWeather';
import { EvacMission } from './EvacMission';
import { dispatchEvac, ashfallAt } from './EvacRoutes';
import { Volcano } from '../graphics/Volcano';
import {prepareFlightChart} from '../ui/ChartTile';
import { FlightVR } from './FlightVR';
import { LagoonCircuit, start as circuitStart } from './LagoonCircuit';
import * as THREE from 'three';
import {
  gunsEnabled,
  AircraftStats,
  CameraMode,
  CockpitRadarBlip,
  CrewRole,
  EnemyHudTarget,
  HudSnapshot,
  MissionConfig,
  ObjectiveMarker,
  computeAircraftStats,
  fighters, isFighter,
} from '../types';
import { SoundEngine } from '../audio/SoundEngine';
import { RadioEvents } from './RadioEvents';
import { InputManager } from '../input/InputManager';
import { PacificWorld } from '../world/PacificWorld';
import { CatalinaAircraft } from '../entities/Catalina';
import { MissionEntities } from '../entities/MissionEntities';
import { CrewAI } from '../ai/CrewAI';
import { WeatherSystem } from '../physics/WeatherSystem';
import {TasmanAssist} from './TasmanAssist';
import {setTasmanGround,setQueenstownGround,setWanakaGround} from '../../server/rescue-ground.mjs';
import {JumpFlight} from './JumpFlight';
import {jumpStart,jumpZone} from './JumpRun';
import {DZ_RADIUS} from './Skydive';
import {TasmanFlight,readyRescuers} from './TasmanFlight';
import {rescueStart,raftX,raftZ,type RescueOrder} from './TasmanContact';
import { TasmanRescue } from './TasmanRescue';
import { TasmanRescueScene } from '../graphics/TasmanRescueScene';
import { TasmanRescuePanel } from '../ui/TasmanRescuePanel';
import {Milford,milfordShore,milfordRelief} from '../world/Milford';
import {milfordLandmarks,milfordStrip,milfordStart,milfordFinal} from '../world/MilfordGrid';
import {Wanaka,wanakaShore,wanakaGround} from '../world/Wanaka';
import {wanakaDatum,wanakaFinal,wanakaLandmarks,wanakaStart,wanakaStrip} from '../world/WanakaGrid';
import {Queenstown,lakeShore,alpineGround} from '../world/Queenstown';
import {lakeDatum,queenstownFinal,queenstownLandmarks,queenstownStart,queenstownStrip} from '../world/QueenstownGrid';
import { Tasman, landmarks, course, strip, runwayPosition } from '../world/Tasman';
import { Mitchell } from '../entities/Mitchell';
import { LandPlane } from '../entities/LandPlane';
import type { Conditions } from '../types';
import { FlightDynamics, landStats, rotationSpeedMs } from '../physics/FlightDynamics';
import { EnemyTacticsAI } from '../ai/EnemyTacticsAI';
import {engineSettings} from './EngineControls';
import { localSeat } from '../ui/FlightSettings';
import { RescueWinchSystem } from '../mechanics/RescueWinchSystem';
import { SeaMineDefusal } from '../mechanics/SeaMineDefusal';
import { pickSpot, projectSpot } from '../coop/Spotter';
import { CoopCrewSystem } from '../coop/CoopCrewSystem';
import { MissionDirector } from '../coop/MissionDirector';
import { CameraRig, ExtendedCameraMode } from '../graphics/CameraRig';
import { PostFX } from '../graphics/PostFX';
import { multiplayer } from '../net/MultiplayerClient';

import {CrewCamera} from '../graphics/CrewCamera';
import {Arena,type ArenaState} from './Arena';
import {Bailout} from './Bailout';
import {TasmanBailPanel} from '../ui/TasmanBailPanel';
import {Breakup} from './Breakup';
import {showCrashFate} from '../ui/CrashFate';
import {CrashReplay} from './CrashReplay';
import {prepareCockpit,prepareArenaCockpit} from '../graphics/PrepareCockpit';
import {FlightService,soleSurvivor} from './FlightService.ts';
import {readCareer,recordFlight} from './PilotLog';
import {activeProfile} from './Profiles';
import {careerRank} from './Career';
import {getLivery,type Livery} from './Livery';
import {aircraftLabel,modeLabel} from './FlightLabels';
import {arenaIntercept,interceptCue,interceptSeconds,sightDirection} from './GunSight';
import {DuelSeries} from './Duel';
import {bombFallTime,predictBoat} from './BombLead';
import type {NavalCue} from '../ui/NavalLead';
import {carrierRoute} from './CarrierRoutes';
import {CrewFlood} from './CrewFlood';
import {BilgeDischarge} from '../graphics/BilgeDischarge';
import {TorpedoRack,torpedoWarning} from './TorpedoRack';
import {torpedoCue} from './TorpedoLead';
import {BombRack,seaImpact} from './BombRack';

export class GameEngine {
  private readonly glance=new PanelGlance(document.getElementById('hud-root')!);
  private inspecting=false;
  private endInspection(){
    this.glance.update(false);
    if(this.inspecting)this.cameraRig.recentrePilot();
    this.inspecting=false;
  }
  private station?:CoastalRadar;
  private depot?:FuelDepot;
  private depotHp=100;
  private readonly tanks=new THREE.Vector3();
  private readonly mast=new THREE.Vector3();
  private radarNoticeUntil=0;
  private stationHealth=100;
  private stationSmoke=0;
  bombLead=true;
  private bombs?:BombRack;
  private torpedoes?:TorpedoRack;
  private torpedoSelected=false;
  private ordnanceHeld=false;

  public toggleOrdnance(){
    if(this.torpedoes && this.canResume() && !this.paused)this.torpedoSelected=!this.torpedoSelected;
  }
  private bombReady=0;
  private bombHeld=false;
  private wingBombs=new Map<string,number>();
  private gunPort=0;

  public dropBomb(){
    if(!this.bombs || !this.canResume() || this.paused || this.simTime<this.bombReady || this.flight.telemetry.isOnWater)return;
    if(this.torpedoSelected && torpedoWarning(this.flight.position,this.flight.velocity))return;
    this.bombReady=this.simTime+(this.torpedoSelected?6:5);
    if(multiplayer.mySeat==='wingman'){
      multiplayer.sendGameEvent('wingBomb',{ordnance:this.torpedoSelected?'torpedo':undefined,flightId:this.formation?.joinedId},multiplayer.room?.hostId);
    }else this.releaseBomb(this.flight.position,this.flight.velocity);
  }

  private releaseBomb(p:THREE.Vector3,v:THREE.Vector3,torpedo=this.torpedoSelected,local=true){
    if(torpedo){
      if(!this.torpedoes?.release(p,v,local))return;
    }else this.bombs?.release(p,v);
    if(multiplayer.isHost)multiplayer.sendGameEvent('flightBomb',{ordnance:torpedo?'torpedo':undefined,flightId:this.formation?.flightId,drop:[...p.toArray(),...v.toArray()]});
  }
  private crewCamera=new CrewCamera();
  private tasman?: Tasman|Queenstown|Wanaka|Milford;
  private get flightLandmarks(){return this.config.milford?milfordLandmarks:this.config.wanaka?wanakaLandmarks:this.config.queenstown?queenstownLandmarks:landmarks;}
  private get chartBoundary(){
    const name=this.config.milford?'Milford Sound':this.config.wanaka?'Wānaka':this.config.queenstown?'Queenstown':'Tasman';
    return 'Outside the '+name+' chart';
  }
  private get fieldDatum(){return this.config.wanaka?wanakaDatum:this.config.queenstown?lakeDatum:0;}
  private fjord?:FjordPursuit;
  private fjordScene?:FjordScene;
  private alpine?:AlpineRescue;
  private alpineScene?:AlpineRescueScene;
  private alpineAssist?:TasmanAssist;
  private readonly alpineTarget=new THREE.Vector3();

  toggleAlpineAssist(){
    if(this.alpine && this.canResume() && !this.paused && this.alpine.snapshot().phase!=='search')
      this.input.approachAssist=!this.input.approachAssist;
  }

  private alpinePilot():AlpinePilot{
    const f=this.flight,{x,y,z}=f.position;
    return {id:multiplayer.playerId??'solo',x,y,z,speed:Math.hypot(f.velocity.x,f.velocity.z),onWater:f.telemetry.isOnWater};
  }

  private fjordHud(){
    if(!this.fjord)return;
    const pilot=this.alpinePilot();
    const v=this.fjord.view(pilot);
    const targetName=v.lockTarget && v.lockTarget!==pilot.id?
      multiplayer.players.find(p=>p.id===v.lockTarget)?.name:undefined;
    const contacts:{x:number,y:number,distance:number}[]=[];
    const terrain=this.tasman?.height;
    if(this.peeking && terrain){
      const eye=this.camera.position;
      const maxRange=.48/(this.sharedSky??this.weatherSystem).getState().visibilityFog;
      this.fjordScene?.visibleContacts(position=>{
        const s=this.projectToScreen(position);
        if(!s.inFront || s.x<0 || s.x>1 || s.y<0 || s.y>1)return;
        const distance=eye.distanceTo(position);
        if(distance<maxRange && fjordSight(terrain,eye,position,distance))
          contacts.push({x:s.x,y:s.y,distance});
      });
    }
    return {...v,pilotId:pilot.id,pilotAsl:pilot.y,targetName,contacts,
      screen:this.projectToScreen(this.alpineTarget.set(v.x,v.y,v.z))};
  }

  private alpineHud(){
    if(!this.alpine)return;
    const v=this.alpine.view(this.alpinePilot());
    const name=(id?:string)=>id==='solo'?'You':id?multiplayer.players.find(p=>p.id===id)?.name:undefined;
    return {...v,scoutName:name(v.scout),pickupName:name(v.by),
      screen:this.projectToScreen(this.alpineTarget.set(v.x,v.y+(v.viaFinal?0:18),v.z))};
  }
  private gearContact?:GearContact;
  private landPlane?: LandPlane|Mitchell;
  private dorsalReady=0;
  private destination=0;
  private parkingBrake=false;
  private braking=false;
  private hasFlown=false;
  private climbCueUntil=0;
  private landing='';
  get chart(){return this.tasman?.chart;}
  get fixedJumpWeather(){return !!this.config?.skydive && this.canResume();}
  setConditions(conditions:Conditions){
    if(this.fixedJumpWeather)return;
    if(this.config)this.config.conditions=conditions;
    this.weatherSystem?.setConditions(conditions);
  }
  get isPaused(){return this.paused;}
  private renderer: THREE.WebGLRenderer;
  private postFX: PostFX;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private cameraRig = new CameraRig();
  private readonly vr:FlightVR;
  private flatMode:ExtendedCameraMode='chase';

  private canEnterVR(){
    return this.canResume() && !this.paused && !multiplayer.inRoom && !multiplayer.joiningRoom &&
      !this.arena && !this.breakup && !this.crashReplay && !this.jump?.state && !this.chute && !this.recovery &&
      !this.sinkingTime && !this.sunkElapsed && this.aircraft.hull>0 &&
      (this.config.sortie==='free' || this.config.sortie==='circuit' || !this.config.sortie) &&
      !this.config.skydive && !this.config.fjord && (!this.config.nature || this.config.nature==='fire') && !this.config.volcano &&
      !this.config.qualification && !this.config.breakwater && !this.hullDrill && !this.config.tasmanDrill;
  }
  private environmentTarget: THREE.WebGLRenderTarget;
  private photoEnvironment?:PhotoEnvironment;
  private skyMap?:THREE.DataTexture;
  private skyUnavailable=false;
  private sound: SoundEngine;
  get audio(){return this.sound;}
  private radioChatter=true;
  private radioEvents?:RadioEvents;
  private heardOrder?:SquadOrder;
  private readonly radioForward=new THREE.Vector3();
  setRadioChatter(enabled:boolean){
    this.radioChatter=enabled;
    if(!enabled)this.stopRadio();
  }
  private stopRadio(){
    if(!this.radioEvents)return;
    this.heardOrder=undefined;
    this.radioEvents=undefined;
    this.sound.stopRadio();
  }
  private input: InputManager;
  private crewAI = new CrewAI();

  private weatherSystem!: WeatherSystem;
  private readonly leadSky=new WeatherSystem();
  private skyTime=0;
  private skyMode:unknown;
  private skyReady=false;

  get sharedSky(){
    return this.formation && multiplayer.mySeat==='wingman' && this.skyReady && this.skyMode===this.config.sortie
      ? this.leadSky : undefined;
  }
  fighterPullLimiter=false;
  setBattleMusic(on:boolean){ this.sound.setMusicEnabled(on); }
  private flight!: FlightDynamics;
  private world!: PacificWorld;
  private aircraft!: CatalinaAircraft;
  private entities!: MissionEntities;
  private formation?: Formation;
  private readonly radialSmoke=new FormationSmoke();
  private deckFlight?:DeckQualification;
  private recoveryDeck?:RecoveryDeck;
  private carrierLaunch?:CarrierLaunch;
  private carrier?:{x:number,z:number};
  private teamCarriers?:ReturnType<typeof teamCarrierSites>;
  issueOrder(order:SquadOrder){
    if(!this.paused && this.missionState==='playing')this.arena?.issueOrder(order);
  }
  private arena?:Arena;
  private localArena?:LocalArena;
  private kitChoice?:{model:ArenaModelId,weapon:ArenaWeaponId};
  private readonly kitPanel=new RespawnKit(document.getElementById('hud-root')!, (model,weapon)=>{
    const row=this.arena?.own;
    if(!row || row.hp || this.paused || this.arena?.state.winner)return;
    this.kitChoice={model,weapon};
    this.arena?.selectKit(model,weapon);
  },(model,weapon)=>{
    if(this.paused || !this.arena || this.arena.state.winner || this.arena.respawnPending)return;
    this.input.suppressMenuButtons();
    this.arena.respawn(model,weapon);
  });
  private readonly scarLayers=new WeakMap<THREE.Object3D,BattleScars>();
  private scars?:BattleScars;

  // Attach to the selected airframe only. A cached fighter can return for
  // another sortie, so never carry a previous life's damage into that view.
  private prepareScars(){
    const root=this.landPlane?.root??this.aircraft.exteriorGroup;
    let layer=this.scarLayers.get(root);
    if(!layer){
      layer=new BattleScars(root,this.config.model??'catalina');
      this.scarLayers.set(root,layer);
    }
    layer.update(0,0,0);
    this.scars=layer;
  }

  private readonly positionLights=new WeakMap<THREE.Object3D,PositionLights>();
  private readonly fightersInUse=new Map<ArenaModelId,LandPlane>();
  private arenaLivery?:Livery;
  private spawnInArena=(pos:THREE.Vector3,heading:number,row:ArenaState['rows'][number])=>{
    this.service.interrupt();
    const model=row.model??'catalina',weapon=arenaWeapon(row.weapon,this.localArena?.boost);
    // Give the solo pilot room for a diving pass. Online pilots and control
    // zone starts keep the common 550 m entry for a level contest.
    if(this.arena?.state.queenstown || this.arena?.state.wanaka)pos.y=Math.max(pos.y,this.world.getIslandCollisionHeight(pos.x,pos.z)+380);
    if(this.localArena && !this.arena?.state.tasmanArena && !this.arena?.state.zone && !this.arena?.state.flags)pos.y=800;
    if(this.landPlane)this.landPlane.root.visible=false;
    this.aircraft.root.visible=model==='catalina';
    this.config.model=model;
    this.landPlane=undefined;
    this.stats=computeAircraftStats(this.config.loadout);
    if(model!=='catalina'){
      this.flight.configureLand(model,'air',pos,heading);
      this.flight.throttle=Math.max(.82,this.flight.throttle);
      this.stats=landStats(model,this.stats);
      let plane=this.fightersInUse.get(model);
      if(!plane){
        plane=new LandPlane(this.scene,model,true,this.arenaLivery);
        this.fightersInUse.set(model,plane);
        // The arena chooses its fighter after initial scene preparation.
        // Prepare this seat once, including the active post-processing target.
        prepareArenaCockpit(this.renderer,this.scene,this.camera,plane.cockpitGroup,
          this.graphics.effects!=='off' && this.budget.allowEffects ? this.postFX.composer.readBuffer : undefined);
      }
      this.landPlane=plane;
      plane.root.visible=true;
      if(['blister_gunner','winch_cam'].includes(this.cameraRig.getMode()))this.cameraRig.setMode('chase');
    }
    if(this.teamCarriers && row.team){
      const base=this.teamCarriers[row.team];
      const other=this.teamCarriers[row.team==='blue'?'red':'blue'];
      this.carrierLaunch=row.deck && model!=='catalina'
        ? new CarrierLaunch(this.flight,model,base.x,base.z,false,base.reverse)
        : new CarrierLaunch(this.flight,model,base.x,base.z,true,base.reverse);
      this.carrierLaunch.watchOther(other);
    }
    this.stats={...this.stats,fireRate:1000/weapon.intervalMs,bulletDamage:weapon.damage,bulletSpeed:weapon.speed,splashRadius:0};
    this.gunPort=0;
    this.cameraRig.eye=this.landPlane?.eye;
    this.cameraRig.compact=!!this.landPlane;
    this.syncAircraftCameraVisibility();
    this.prepareScars();
    this.kitChoice=undefined;
    return model!=='catalina';
  };
  private logged=false;
  private logSeconds=0;
  private service=new FlightService();
  private logDeaths=0;
  private logPilot?:string;
  private logScoreId?:string;
  private careerOwner=activeProfile().id;
  private dispatchResult?:ReturnType<typeof dispatchFinish>;
  private careerChange?:ReturnType<typeof recordFlight>;

  canFinishFreeFlight(){
    return this.canResume() && this.paused && this.logSeconds>0 && !this.logged &&
      this.config.sortie==='free' && !this.alpine && !this.fjord && !this.config.skydive && !this.jump?.state && !this.hullDrill && !this.config.tasmanDrill && !this.sunkElapsed && !this.config.qualification && !this.config.breakwater && !this.config.volcano && !this.config.nature && !this.arena &&
      !this.logPilot && !multiplayer.inRoom && !this.formation?.recovery.seconds;
  }

  finishFreeFlight(){
    if(!this.canFinishFreeFlight())return false;
    this.saveFlight(0,true);
    if(!this.logged)return false;
    this.clearJump();
    this.running=false;
    this.input.resetControls();
    return true;
  }

  logDeparture(){
    if(!this.paused || !this.canResume() || this.arena || multiplayer.inRoom || this.logPilot)return;
    const rescued=this.evacuation?.hud.aboard??this.entities.objectives.filter(o=>o.type==='rescue' && o.completed).length;
    this.saveFlight(rescued,true);
  }

  // The caller tracks room ownership after the relay clears its state.
  // Even a partial log would award flight-time XP and evict older records.
  interruptFlight():boolean {
    if(!this.canResume() || this.arena || this.config.duel)return false;
    this.logged=true;
    this.leaveWingFlight();
    return true;
  }

  private saveFlight(rescued:number,leaving=false){
    if(this.logged || !this.running || this.logSeconds<=0)return;
    const arena=this.arena, formation=this.formation, series=formation?.series, duel=formation?.duel;
    if(arena){
      if(!arena.state.winner && !leaving)return;
    }else if((this.missionState==='playing' && !leaving) || formation?.recovery.seconds ||
        (series && !series.complete && !duel?.interruption))return;
    const own=arena?.state.rows.find(row=>row.id===this.logPilot);
    if(arena && !own)return;
    const personal=formation?.scores?.rows.find(r=>r.id===this.logScoreId);
    const soloFighters=this.config.sortie==='dogfight' && !arena && !formation?.scores && !duel && !multiplayer.inRoom;
    const duelKills=series ? (multiplayer.isHost?series.leadKills:series.rivalKills)
      : duel?.kills[multiplayer.isHost?'lead':'rival'];
    const result=arena ? (!arena.state.winner?'Departed':arena.state.winner==='draw'?'Draw'
      : arena.state.winner===own?.team || (arena.state.winner==='ffa' && arena.state.winnerId===this.logPilot)?'Victory':'Defeat')
      : leaving?(this.canFinishFreeFlight()?'Completed':'Departed'):duel?.interruption==='cancelled'?'Interrupted':duel?.interruption==='forfeit'?'Victory'
      : duel?.draw?'Draw':this.missionState==='victory'?'Victory':'Defeat';
    if(!leaving && this.config.dispatchToken && this.config.nature && !multiplayer.inRoom){
      this.dispatchResult=dispatchFinish(this.careerOwner,this.config.dispatchToken,this.missionState==='victory',this.score);
    }
    const pickup=this.tasmanFlight?.order?.status;
    if(pickup?.phase==='saved' && pickup.rescuerId===multiplayer.playerId && result==='Victory')rescued=1;
    const seats=this.logPilot && multiplayer.inRoom && !arena?multiplayer.crewSeats(this.logPilot):undefined;
    const service=this.service.finish({
      emergency:this.config.nature==='emergency' && result==='Victory',
      humanRescue:(own?.rescues??0)>0 || (!!this.logPilot && pickup?.phase==='saved' &&
        pickup.rescuerId===this.logPilot && result==='Victory'),
      fullCrew:result==='Victory' && !!seats && seats.pilot===this.logPilot && !!seats.gunner && !!seats.ops,
      survivor:result==='Victory' && !!arena && !!own && soleSurvivor(own,arena.state.rows)
    });
    this.careerChange=recordFlight({service,at:Date.now(),mode:modeLabel(this.jumpResult || this.jump?.state?{...this.config,skydive:true}:this.config),aircraft:aircraftLabel(this.config),
      match:arena && this.logScoreId ? arena.state.id+':'+this.logScoreId : undefined,
      seconds:this.logSeconds,score:own ? own.kills*1000+(own.assists??0)*250 : this.score,result,
      rescued:own ? own.rescues??0 : this.natureFlight ? (this.missionState==='victory'?this.natureFlight.hud.rescued:0) : this.evacuation?.delivered??rescued,
      kills:own?.kills??duelKills??personal?.kills??(soloFighters?this.entities.personalKills:formation?.scores?0:this.enemiesDestroyed),
      captures:arena?.state.flags && own ? arena.state.flags.captures?.[own.id]??0 : undefined,
      assists:own?.assists??personal?.assists??(soloFighters?this.entities.personalAssists:0),
      deaths:own?.deaths??(this.logDeaths+Number(this.aircraft.hull<=0 && this.recovery?.mission.status.phase!=='saved'))},this.careerOwner);
    this.logged=true;
  }
  vote(choice:number){
    if(!this.paused)this.arena?.vote(choice);
  }
  syncArena(state:ArenaState){
    if(!this.arena || this.arena.state.id!==state.id)return;
    const finished=!!state.winner && !this.arena.state.winner;
    if(finished){
      // Simulation stops at the result, but the replay camera keeps rendering.
      this.entities.tracers.clear();
      this.entities.projectiles.length=0;
    }
    if(state.winner && !this.arena.state.winner && !this.crashReplay){
      const ownLost=this.arena.own?.hp ? state.rows.find(r=>r.id===this.logPilot && !r.hp && !r.bailed) : undefined;
      this.finalCollision=!!this.arena.finalCasualty(state)?.collision;
      if(ownLost && (this.landPlane || ownLost.collision))this.showCrash(ownLost.collision);
      else {
        this.crashReplay=this.arena.finalFighter(state,this.world,this.simTime,this.weatherSystem.getState().seaState);
        if(this.crashReplay){
          (this.landPlane?.root??this.aircraft.root).visible=false;
          this.touch?.reset();
          this.sound.stopContinuous();
          if(!this.paused)this.sound.playExplosion(true);
          this.fate.textContent=(this.finalCollision?'MIDAIR COLLISION':'FINAL KILL')+'  /  '+this.crashReplay.label;
        }else this.breakup=this.arena.finalLoss(state);
      }
      if(this.breakup){
        (this.landPlane?.root??this.aircraft.root).visible=false;
        this.touch?.reset();
        this.sound.stopContinuous();
        this.entities.spawnExplosion(this.breakup.focus.plane.root.position,0xff7622,10,6);
      }else if(!this.crashReplay && this.arena.finalSinking(state,this.camera,this.world,this.entities)){
        this.sinkingTime=3.2;
        (this.landPlane?.root??this.aircraft.root).visible=false;
        this.touch?.reset();
        this.sound.stopContinuous();
        if(!this.paused)this.sound.playSinking();
      }
    }
    if(state.wrecks)this.arena.sites.sync(state.wrecks);
    this.arena.state=state;
    return finished;
  }
  private showArenaTracer(shot:number[]){
    if(this.arena?.state.winner)return;
    this.entities.spawnPlayerProjectile(new THREE.Vector3().fromArray(shot),new THREE.Vector3().fromArray(shot,3),250,0,0,true);
  }
  get playlistFinished(){return !!this.arena?.state.quickPlay && !!this.arena.state.winner;}
  get betaBattleFinished(){return !!this.arena?.state.winner && this.arena.state.betaSeconds===0;}
  get localBattleFinished(){return !!this.localArena && !!this.arena?.state.winner;}
  leaveWingFlight(){
    // A fresh lead snapshot owns the next launch. Pausing alone would leave
    // Escape able to resume a stale copy of the lead's mission offline.
    this.clearJump();
    this.clearTasmanBail();
    this.recovery?.panel.dispose();
    this.tasmanFlight?.dispose();
    this.tasmanFlight=undefined;
    this.recovery=undefined;
    this.running=false;
    this.setPaused(true);
    this.formation?.dispose();
    this.formation=undefined;
    this.leadHold.clear();
    this.holdBanner.textContent='';
    this.clearCrash();
    this.input.resetControls();
  }
  leaveArena(){
    if(!this.arena)return;
    this.saveFlight(0,true);
    this.arena.dispose();
    this.clearCrash();
    this.running=false;
    this.setPaused(true);
    this.arena=undefined;
    this.localArena=undefined;
    this.fightersInUse.clear();
    this.arenaLivery=undefined;
    this.input.resetControls();
  }
  private leadHold = new FormationHold();
  private breakup?:Breakup;
  private crashReplay?:CrashReplay;
  private sinkingTime=0;

  private clearCrash(){
    this.sinkingTime=0;
    this.crashReplay?.dispose();
    this.crashReplay=undefined;
    this.fate.textContent='';
  }

  private finalCollision=false;
  private showCrash(collision=false){
    if(this.crashReplay || this.formation?.duel || this.impactReason.startsWith('Outside the '))return;
    const {position,quaternion,velocity}=this.flight;
    const sky=this.sharedSky;
    const sea=(sky??this.weatherSystem).getState().seaState;
    const waterTime=sky?this.skyTime:this.simTime;
    const ground=(x:number,z:number)=>this.tasman ? this.tasman.height(x,z)??-10 : this.world.getIslandCollisionHeight(x,z);
    const wave=(x:number,z:number)=>this.world.getWaveHeight(x,z,waterTime,sea);
    const {x,z}=position;
    this.crashReplay=new CrashReplay(this.scene,this.landPlane?.root??this.aircraft.exteriorGroup,
      position,quaternion,velocity,(x,z)=>Math.max(ground(x,z),wave(x,z)),wave(x,z)>=ground(x,z));
    (this.landPlane?.root??this.aircraft.root).visible=false;
    this.touch?.reset();
    this.sound.stopContinuous();
    const impact=collision?'MIDAIR COLLISION':this.crashReplay.label;
    // Do not infer fatalities from the hull state. Bailouts have their own camera.
    showCrashFate(this.fate,impact,this.arena
      ?'Aircraft lost · Pilot out of action'
      :'Aircraft lost · Crew status unknown');
  }
  private fate=document.createElement('div');
  private holdBanner = document.createElement('div');

  private announceFlight(){
    if(!multiplayer.isHost || !this.running)return;
    const mode=this.formation?this.config.sortie:'other';
    for(const player of multiplayer.players){
      if(player.seat==='wingman')multiplayer.sendGameEvent('leadFlight',{mode,paused:this.paused},player.id);
    }
  }

  private waitingForLead(){
    const waiting=this.formation && this.missionState==='playing' && multiplayer.mySeat==='wingman'
      ? this.leadHold.message(this.config.sortie!,performance.now()) : '';
    if(this.holdBanner.textContent!==waiting){
      this.holdBanner.textContent=waiting;
      if(waiting){
        this.sound.stopContinuous();
        this.touch?.reset();
      }
    }
    return !!waiting;
  }
  private circuit?: LagoonCircuit;
  private evacuation?:EvacMission;
  private natureFlight?:NatureMission|FormationChallenge;
  private natureWeather?:NatureWeather;
  private wildfire?:FireMission;
  private fireScene?:FireScene;
  private fireDisplay?:FireDisplay;
  private tag?:AirTag;
  private race?:CanyonRace;

  private startNature(config:MissionConfig){
    const mode=config.nature, seed=config.natureSeed??0, map=config.pacificMap??'lagoon';
    const ground=(x:number,z:number)=>config.wanaka ? wanakaGround.height(x,z)??-10 : this.world.getIslandCollisionHeight(x,z);
    if(config.volcano && this.formation && this.evacuation){
      this.formation.evacCoop=new EvacCoop(this.formation,this.evacuation,config.volcano);
      return;
    }
    if(this.formation && mode){
      this.formation.nature=mode;
      this.formation.natureSeed=seed;
      this.formation.cloudBase=config.cloudBase;
    }
    if(mode || (config.sortie==='free' && !this.tasman && !config.breakwater)){
      this.natureWeather=new NatureWeather(this.scene,{hurricane:mode==='hurricane',seed,cloudBase:config.cloudBase,
        thunder:(distance,pan)=>this.sound.playThunder(distance,pan)});
    }
    if(!mode || !this.formation)return;
    if(mode==='tag'){
      this.tag=new AirTag(this.scene,this.formation,config.difficulty,ground,map,!!config.tasmanArena,!!config.queenstown,!!config.wanaka);
      return;
    }
    if(mode==='fire'){
      this.wildfire=new FireMission(map,seed,config.difficulty,ground);
      this.fireScene=new FireScene(this.scene,ground,this.world.sunDirection);
      this.fireDisplay??=new FireDisplay(document.getElementById('hud-root')!);
      this.formation.fireCoop=new FireCoop(this.formation,this.wildfire);
    }else{
      this.natureFlight=mode==='precision'?new FormationChallenge(map,seed,config.difficulty,ground)
        :new NatureMission(mode,map,seed,config.difficulty,ground);
      if((mode==='canyon'||mode==='hurricane') && this.natureFlight instanceof NatureMission){
        this.world.addMissionRange([this.natureFlight.spawn,...this.natureFlight.gates],mode==='hurricane');
      }
      this.scene.add(this.natureFlight.group);
    }
    const spawn=(this.natureFlight??this.wildfire)!.spawn;
    const pos=new THREE.Vector3(spawn.x,spawn.y,spawn.z);
    const emergency=mode==='emergency' || mode==='cargo';
    this.flight.reset(pos,emergency?0:spawn.heading);
    if(mode==='canyon' && this.natureFlight instanceof NatureMission){
      const course=this.natureFlight;
      if(multiplayer.inRoom){
        this.race=new CanyonRace(this.formation,course,()=>{
          this.aircraft.hull=this.aircraft.maxHull;
          this.impactReason='';
          this.input.resetControls();
          this.touch?.reset();
          this.flight.protectAirStart(this.weatherSystem.getWindAt(this.flight.position,this.simTime,this.world.islands));
          this.cameraRig.reset();
        });
        this.logged=true;
      }else{
        course.trial=new CircuitTrial(map,config,course.gates.length,pos,course.group,this.flight.quaternion);
        course.trial.hud.landmarks=course.gates.map(gate=>gate.name);
      }
    }
    if(emergency){
      const wind=this.weatherSystem.getWindAt(pos,0,this.world.islands);
      const up=new THREE.Vector3(0,1,0);
      this.flight.configureApproach(wind.applyAxisAngle(up,-spawn.heading));
      this.flight.velocity.applyAxisAngle(up,spawn.heading);
      this.flight.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(up,spawn.heading));
      if(mode==='emergency')this.flight.leftEngineDamage=100;
      this.input.resetControls(true);
    }else{
      this.flight.throttle=.78;
      this.flight.protectAirStart(this.weatherSystem.getWindAt(pos,0,this.world.islands));
    }
    this.flight.passengerKg=this.wildfire?.hud.litres??this.natureFlight?.hud.payloadKg??0;
  }

  private recoverRacer(){
    this.service.interrupt();
    this.race!.crash(this.flight);
    this.sound.playExplosion(true);
    this.postFX.triggerDamageFlash(.6);
  }

  private stepNature(dt:number,wind:THREE.Vector3,drop:boolean,waveAt?:(x:number,z:number)=>number){
    if(this.race?.held)return;
    const f=this.flight;
    if(this.tag){
      this.tag.update(dt,f,this.camera);
      this.score=this.tag.score;
      if(this.tag.result)this.missionState=this.tag.result;
      return;
    }
    const {position,velocity,telemetry:{isOnWater:onWater,bankDeg}}=f;
    if(this.wildfire){
      this.wildfire.update(dt,{position,velocity,onWater,windX:wind.x,windZ:wind.z,drop});
      this.formation?.fireCoop?.update(dt);
      f.passengerKg=this.wildfire.hud.litres;
      this.fireScene?.update(this.simTime,this.wildfire.hud,position,velocity);
    }else if(this.natureFlight instanceof NatureMission){
      this.natureFlight.update(dt,{position,velocity,onWater,bankDeg,quaternion:f.quaternion,waveAt},
        this.input.approachAssist,this.config.conditions);
    }else this.natureFlight?.update(dt,{position,velocity,onWater,bankDeg,quaternion:f.quaternion});
    if(this.natureFlight)f.passengerKg=this.natureFlight.hud.payloadKg??0;
    const h=this.wildfire?.hud??this.natureFlight?.hud;
    if(!h)return;
    if(this.race && this.natureFlight?.hud.crashed){this.recoverRacer();return;}
    this.score=h.score;
    if(h.phase==='success')this.missionState='victory';
    if(h.phase==='failed'){
      this.missionState='defeat';
      if(this.natureFlight?.hud.crashed){
        this.impactReason=this.natureFlight.hud.objective;
        this.aircraft.hull=0;
        this.sound.playExplosion(true);
        this.postFX.triggerDamageFlash(1);
      }
    }
  }
  private eruption?:Volcano;
  private vent=new THREE.Vector3();
  private ash=0;
  private surgeActive=false;
  private signalEvacuation(){
    const hud=this.evacuation!.hud;
    // Keep the raft's shared resources in the scene for disposal on retry.
    const raft=this.entities.objectives[0];
    if(hud.phase!=='pickup'){
      if(raft)raft.mesh.visible=false;
      this.entities.objectives.length=0;
      return;
    }
    const id='evac-'+hud.site;
    if(!raft){
      this.entities.createRescueRaft(id,hud.name,new THREE.Vector3(hud.x,0,hud.z),hud.radius);
    }else{
      raft.id=id;
      raft.label=hud.name;
      raft.position.set(hud.x,0,hud.z);
      raft.mesh.position.copy(raft.position);
      raft.progress=raft.smokeTimer=0;
      raft.ringSampleAt=undefined;
    }
    this.entities.setEvacPassengers(hud.group);
  }
  private blast(){
    const p=this.flight.position;
    const range=this.vent.distanceTo(p);
    const right=new THREE.Vector3(1,0,0).applyQuaternion(this.camera.quaternion);
    const pan=this.vent.clone().sub(p).normalize().dot(right);
    this.sound.playEruption(range,pan);
    this.eruption!.burst();
    this.cameraRig.addTrauma(Math.max(0,.23-range/6500));
  }
  private updateEvacuation(dt:number){
    const mission=this.evacuation!;
    const {phase,site,score,groupsSaved}=mission.hud;
    const {position,velocity,telemetry}=this.flight;
    const crew=this.formation?.evacCoop;
    const hud=(crew??mission).update(dt,{x:position.x,y:position.y,z:position.z,onWater:telemetry.isOnWater,
      speed:Math.hypot(velocity.x,velocity.z)*1.94384});
    if(!crew?.guest)this.score+=hud.score-score;
    this.flight.passengerKg=(crew?.passengers??hud.aboard)*75;
    if(hud.condition==='Ashfall'){
      hud.ashfall=ashfallAt(crew?.time??this.simTime,position.x,position.y,position.z,this.config.volcano!.seed);
    }
    if(hud.site!==site || hud.phase!==phase){
      if(hud.groupsSaved>groupsSaved)this.coopCrew.onWinchComplete();
      this.signalEvacuation();
    }
    if(hud.phase==='success')this.missionState='victory';
    if(hud.phase==='failed'){
      this.impactReason=hud.aboard?'Tender rendezvous missed':'All pickup windows closed';
      this.missionState='defeat';
    }
    const obj=this.entities.objectives[0];
    if(obj)obj.progress=hud.loading;
    if(hud.surge>0 && !this.surgeActive)this.blast();
    this.surgeActive=hud.surge>0;
    this.eruption!.update(crew?.time??this.simTime,.5+.1*hud.site+.2*hud.surge);
    this.ash+=(hud.hazard-this.ash)*(1-Math.exp(-dt*1.8));
    this.world.ash=Math.max(this.ash,hud.ashfall??0);
  }
  private contacts = new AirframeContacts();
  private impactReason = '';
  private enemyAI = new EnemyTacticsAI();
  private winchSystem!: RescueWinchSystem;
  private mineDefusal!: SeaMineDefusal;
  private coopCrew!: CoopCrewSystem;
  private director!: MissionDirector;
  private report?:ReturnType<MissionDirector['computeDebrief']>;
  private waveNotice='';
  private waveUntil=0;
  private config!: MissionConfig;
  private stats!: AircraftStats;

  private running = false;
  private paused = false;
  private activeKeyboardRole: CrewRole = 'pilot';
  private simTime = 0;
  private fireCooldown = 0;
  private repairCooldown = 0;
  private bilge?:CrewFlood;
  private discharge?:BilgeDischarge;
  private pumpRequested=false;
  private hullDrill=false;
  private wetGrace=0;
  private sunkElapsed=0;
  private jump?:JumpFlight;
  private jumpResult?:HudSnapshot['jumpResult'];
  private clearJump(){
    if(this.jump)this.input.jumpMode=false;
    this.jump?.dispose();
    this.jump=undefined;
    this.jumpResult=undefined;
  }
  private updateJump(dt:number){
    const jump=this.jump!,f=this.flight;
    const leaving=!jump.state;
    const deploy=jump.poll(dt,this.input,f,this.sound);
    if(!jump.state)return false;
    const plane=this.landPlane??this.aircraft;
    if(leaving){
      this.input.jumpMode=true;
      this.stopRadio();
      this.endInspection();
      this.touch?.reset();
      this.landPlane?.sync(f.position,f.quaternion,0,f.throttle,true,false,this.weatherSystem.night,
        f.telemetry.airspeedMs,f.telemetry.altitudeMeters,f.gearExtension,f.telemetry);
    }
    this.simTime+=dt;
    const control=this.input.getPilotInput(this.config.seats.pilot,true);
    const done=jump.step(dt,control?.roll??0,(control?.pitch??0)*(this.input.invertPitch?1:-1),deploy,plane.root,f);
    const weather=this.weatherSystem.update(dt,this.simTime,f.position);
    this.tasman!.update(this.weatherSystem.night,weather.windX,weather.windZ,this.simTime,f.position);
    this.world.update(this.simTime,dt,false,f.position,undefined,false,weather);
    this.postFX.updateEffects(dt,1,weather.rainIntensity,this.simTime,jump.rush);
    if(done){
      const {score,distance,safe}=jump.state;
      this.jumpResult={score,distance,safe};
      this.score=score;
      this.impactReason=jump.obstacle;
      this.missionState=safe && distance<=DZ_RADIUS?'victory':'defeat';
      jump.dispose();
      this.input.jumpMode=false;
      this.jump=undefined;
      this.emitHud(weather);
    }
    return true;
  }
  private tasmanFlight?:TasmanFlight;
  private bailPanel?:TasmanBailPanel;
  private chute?:Bailout;
  private abandoned?:Breakup;
  private bailTap=false;
  private clearTasmanBail(){
    this.chute?.dispose();
    this.abandoned?.dispose();
    this.bailPanel?.dispose();
    this.chute=this.abandoned=this.bailPanel=undefined;
    this.bailTap=false;
  }
  private canBailTasman(){
    const {x,y,z}=this.flight.position;
    return y>=40 && y<=400 && Math.hypot(x-raftX,z-raftZ)<=1000 && this.tasman?.height(x,z)===null;
  }

  private updateTasmanBail(dt:number){
    const f=this.flight,p=f.position;
    const ready=this.canBailTasman();
    if(!this.chute && ready && (this.bailTap || this.input.bailHeld())){
      const pose=[...p.toArray(),...f.quaternion.toArray(),...f.velocity.toArray()];
      this.chute=new Bailout(this.scene,pose);
      this.abandoned=new Breakup([[0,2,...pose]],this.scene,true);
      this.aircraft.root.visible=false;
      this.aircraft.hull=0;
      this.camera.fov=62;
      this.camera.updateProjectionMatrix();
      this.touch?.reset();
      this.sound.stopContinuous();
      this.stopRadio();
    }
    this.bailTap=false;
    this.bailPanel!.update(p.y,ready,!!this.chute,this.input.keyLabel('bail'));
    if(!this.chute)return false;
    this.simTime+=dt;
    const weather=this.weatherSystem.update(dt,this.simTime,p);
    const stick=this.input.getPilotInput(this.config.seats.pilot,true);
    const turn=this.bailPanel!.turn || stick?.roll || 0;
    // Keep the simulated drop within the surveyed bay, even under extreme
    // custom winds. The final 250 m bring the canopy back toward open water.
    const dx=raftX-p.x,dz=raftZ-p.z,d=Math.hypot(dx,dz);
    const pull=THREE.MathUtils.smoothstep(d,1200,1450);
    const wind=(value:number,offset:number)=>THREE.MathUtils.lerp(THREE.MathUtils.clamp(value,-10,10),offset*10/Math.max(1,d),pull);
    this.abandoned?.update(dt,this.camera,this.world,this.entities,this.simTime,weather.seaState,()=>this.sound.playExplosion(true));
    const landed=this.chute.updateTasman(dt,this.world,this.simTime,weather.seaState,this.camera,turn,
      wind(weather.windX,dx),wind(weather.windZ,dz));
    p.copy(this.chute.root.position);
    this.world.update(this.simTime,dt,false,p,undefined,false,weather);
    this.postFX.updateEffects(dt,1,weather.rainIntensity,this.simTime);
    if(landed){
      this.clearTasmanBail();
      this.beginRecovery();
    }else this.emitHud(weather);
    return true;
  }
  receiveBeacon(order:RescueOrder){
    const current=this.tasmanFlight?.order;
    if(current?.flightId===order.flightId)current.status=order.status;
  }
  private recovery?:{mission:TasmanRescue,scene:TasmanRescueScene,panel:TasmanRescuePanel,signal:boolean,end:number};

  private startSinking(){
    this.clearTasmanBail();
    this.aircraft.hull=0;
    this.impactReason='Hull flooded';
    this.sunkElapsed=.001;
    this.sound.stopContinuous();
    this.stopRadio();
    this.touch?.reset();
    this.fate.textContent='HULL FLOODED  /  AIRCRAFT SINKING';
    this.camera.position.copy(this.flight.position).add(new THREE.Vector3(15,6,21));
    this.camera.lookAt(this.flight.position);
    this.aircraft.exteriorGroup.visible=true;
    this.aircraft.cockpitGroup.visible=false;
    this.crewCamera.bombTarget=undefined;
  }

  private beginRecovery(){
    const origin=this.flight.position.clone();
    origin.y=0;
    // Approach from open water, even if the aircraft ditched next to shore.
    let heading=0, longest=0;
    for(let i=0;i<32;i++){
      const angle=i*Math.PI/16;
      let distance=5;
      for(;distance<=190;distance+=5){
        if(this.tasman!.height(origin.x+Math.sin(angle)*distance,origin.z+Math.cos(angle)*distance)!==null)break;
      }
      if(distance>longest){heading=angle;longest=distance;}
      if(distance>190)break;
    }
    this.aircraft.root.visible=false;
    const scene=new TasmanRescueScene(this.scene,origin,heading);
    scene.waveHeight=(x,z)=>this.world.getWaveHeight(x,z,this.simTime,this.weatherSystem.getState().seaState);
    const panel=new TasmanRescuePanel(()=>{
      if(this.recovery && !this.paused)this.recovery.signal=true;
    });
    const human=!!this.config.tasmanDrill && multiplayer.isHost && readyRescuers().length>0;
    if(human)this.tasmanFlight=new TasmanFlight(this.scene,undefined,origin.x,origin.z);
    this.recovery={mission:new TasmanRescue(human),scene,panel,signal:false,end:0};
  }

  private updateRecovery(dt:number){
    const r=this.recovery!;
    this.simTime+=dt;
    const weather=this.weatherSystem.update(dt,this.simTime);
    const ops=multiplayer.playerId && multiplayer.crewSeats(multiplayer.playerId).ops;
    const remote=ops && multiplayer.getLatestRemoteInputs().ops?.input.repair;
    const rescue=this.tasmanFlight;
    if(rescue && (!multiplayer.isHost || !readyRescuers().length)){
      rescue.dispose();
      this.tasmanFlight=undefined;
      r.mission.fallbackToLaunch();
    }
    const contact=this.tasmanFlight?.contacts(dt);
    r.scene.pilot=this.tasmanFlight?.pilot;
    r.mission.step(dt,r.signal || this.input.bailHeld() || !!remote,contact);
    r.signal=false;
    const status=r.mission.status;
    this.tasmanFlight?.publish(status,!!this.config.tasmanAirRescue,!!this.config.tasmanCover);
    r.scene.update(dt,status,this.camera);
    this.world.update(this.simTime,dt,false,this.camera.position,undefined,false,weather);
    this.postFX.updateEffects(dt,1,weather.rainIntensity,this.simTime);
    r.panel.update(status,this.input.keyLabel('bail'));
    if(status.phase==='lost'||status.phase==='saved'){
      r.end+=dt;
      if(r.end>=1.5){
        r.panel.dispose();
        this.missionState=status.phase==='saved'?'victory':'defeat';
        if(status.phase==='saved'){this.score+=1000;this.impactReason='';}
      }
    }
    this.emitHud(weather);
  }

  public requestPump(){
    if(this.canResume() && !this.paused && this.bilge?.status?.phase==='ready')this.pumpRequested=true;
  }

  private checkBreach(){
    if(this.bilge && this.aircraft.hull>0 && this.aircraft.hull<=this.aircraft.maxHull*.65)this.bilge.breach();
  }
  private enemiesDestroyed = 0;
  private totalEnemies = 0;
  private score = 0;
  private missionState: 'playing' | 'victory' | 'defeat' = 'playing';

  private readonly waistTouch:BlisterTouch;
  private touchWaist=false;
  private readonly rearThreat=new RearThreat();
  private waistActive=false;
  private waistBlocked=false;
  private readonly waist=new BlisterAim();
  private reticleNormX = 0.5;
  private reticleNormY = 0.5;
  private opsStatusText = 'STANDBY';
  private opsActionProgress = 0;
  private opsActionLabel = '';
  private lastAimX = 0;
  private lastAimY = 0;

  private smoothedFps = 60;
  private budget: FrameBudget;
  private graphics: Graphics;
  private touch?: TouchPilot;
  private view:StartView='chase';
  private showTouch=false;
  private nextDevicePoll=0;

  setControls(mode:PilotMode,view?:StartView){
    this.input.mode=mode;
    this.refreshTouch();
    if(!this.vr?.busy && view!==undefined && (this.view!==view || this.cameraRig.getMode()!==view)){
      this.view=view;
      this.cameraRig.setMode(view);
      this.syncAircraftCameraVisibility();
    }
  }

  private refreshTouch(){
    const mode=this.input.mode;
    const active=mode==='touch'||(mode!=='keyboard' && touchDevice() && !standardPad());
    if(active===this.showTouch)return;
    this.showTouch=active;
    this.touch?.reset();
    if(active && !this.touch)this.touch=new TouchPilot(()=>{
      const value=this.input.getFlaps();
      this.input.setFlaps(value===1?0:value+.5);
      return this.input.getFlaps();
    },()=>this.input.nextDestination());
    document.documentElement.classList.toggle('touch-flight',active);
  }
  private touchGroundHeld=false;

  private photoStatus(detail:string){
    window.dispatchEvent(new CustomEvent('mayday-photo-sky',{detail}));
  }

  private releaseSky(){
    if(!this.photoEnvironment && !this.skyUnavailable)return;
    this.skyUnavailable=false;
    this.scene.environment=this.environmentTarget.texture;
    this.world?.setPhotoSky(null);
    this.skyMap=undefined;
    const old=this.photoEnvironment;
    this.photoEnvironment=undefined;
    old?.dispose();
    this.photoStatus('');
  }

  private applySky(){
    if(this.graphics.photoSky!=='on'){
      this.releaseSky();
      return;
    }
    if(this.photoEnvironment || this.skyUnavailable || this.renderer.getContext().isContextLost())return;
    const source=this.photoEnvironment=new PhotoEnvironment(this.renderer);
    this.photoStatus('Loading coastal light…');
    source.enable((texture,target)=>{
      if(this.photoEnvironment!==source)return;
      this.skyMap=texture;
      this.scene.environment=target.texture;
      this.world?.setPhotoSky(texture);
      this.photoStatus('Ready · Coastal sunset');
      this.redrawPause();
    },()=>{
      if(this.photoEnvironment!==source)return;
      this.releaseSky();
      this.skyUnavailable=true;
      this.photoStatus('Photo unavailable · Using standard lighting');
    });
  }

  setGraphics(g:Graphics) {
    this.graphics=g;
    this.applySky();
    const ceiling=Math.min(window.devicePixelRatio,Number(g.detail));
    if (this.budget.ceiling!==ceiling) this.budget=new FrameBudget(ceiling,viewport.width*viewport.height);
    this.budget.configure(g.resolution==='auto');
    this.applyBudget();
  }

  private applyBudget(){
    const g=this.graphics;
    if(this.renderer.getPixelRatio()!==this.budget.ratio) this.resizeTargets();
    this.renderer.shadowMap.enabled=g.shadows==='on' && this.budget.allowShadows;
    this.postFX.setEnabled(g.effects!=='off' && this.budget.allowEffects);
    void this.postFX.setDetail(g.effects!=='off' && this.budget.allowBloom ? g.detailFX ?? 'off' : 'off');
    this.postFX.bloomPass.enabled=g.effects==='bloom' && this.budget.allowBloom;
  }

  private resizeTargets() {
    this.renderer.setPixelRatio(this.budget.ratio);
    this.postFX.setSize(viewport.width, viewport.height);
    this.redrawPause();
  }
  private pointerRear=false;
  private peeking=false;
  private readonly resetTarget:()=>void;
  setRearPeek(held:boolean){ this.pointerRear=held && !this.paused; }
  private lastFrameTs = 0;
  private readonly cockpitProjection=new THREE.Matrix4();
  private onHudUpdate: (snapshot: HudSnapshot, islands: PacificWorld['islands']) => void;
  private onGamepadPoll: (pads: ReturnType<InputManager['getConnectedGamepads']>) => void;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: {
      onTargetLock:()=>void;
      onResetTarget:()=>void;
      onHudUpdate: (snapshot: HudSnapshot, islands: PacificWorld['islands']) => void;
      onGamepadPoll: (pads: ReturnType<InputManager['getConnectedGamepads']>) => void;
      onPauseRequest: () => void;
    },
    graphics:Graphics
  ) {
    this.resetTarget=callbacks.onResetTarget;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onGamepadPoll = callbacks.onGamepadPoll;

    this.graphics=graphics;
    this.budget=new FrameBudget(Math.min(window.devicePixelRatio,Number(graphics.detail)),viewport.width*viewport.height);
    this.budget.configure(graphics.resolution==='auto');
    this.waistTouch=new BlisterTouch(canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.budget.ratio);
    this.renderer.setSize(viewport.width, viewport.height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, viewport.width / viewport.height, 0.22, 4600);
    this.environmentTarget=buildMarineEnvironment(this.renderer);
    this.scene.environment=this.environmentTarget.texture;
    // The renderer survives mission changes. A WebGL context restoration
    // needs a fresh capture because render targets no longer hold pixels.
    this.renderer.domElement.addEventListener('webglcontextlost',()=>this.releaseSky());
    this.renderer.domElement.addEventListener('webglcontextrestored',()=>{
      this.environmentTarget.dispose();
      this.environmentTarget=buildMarineEnvironment(this.renderer);
      this.scene.environment=this.environmentTarget.texture;
      this.applySky();
    });
    window.addEventListener('pagehide',event=>{
      if(!event.persisted){this.releaseSky();this.environmentTarget.dispose();}
    });
    this.scene.environmentIntensity = 0.88;

    this.postFX = new PostFX(this.renderer, this.scene, this.camera);
    this.setGraphics(graphics);
    this.sound = new SoundEngine();
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stopRadio();});

    this.input = new InputManager({
      onLandAction: action=>{
        if(!this.tasman || this.paused || !this.canResume())return;
        if(action==='destination' && !this.alpine && !this.fjord) this.destination=(this.destination+1)%this.flightLandmarks.length;
        if(action==='engine') this.flight.engineRunning=!this.flight.engineRunning;
        if(action==='parking') this.parkingBrake=!this.parkingBrake;
      },
      onToggleGear: down => this.toggleGear(down),
      canCrewMark:()=>this.canMark(),
      onRecenterVR:()=>this.vr.recenter(),
      onCrewMark:()=>this.markContact(this.activeKeyboardRole),
      onTargetLock: () => {
        if(!this.paused && this.missionState==='playing' && !this.peeking && this.aircraft.hull>0)callbacks.onTargetLock();
      },
      onToggleCamera: () => this.toggleCameraMode(),
      onHotSwapRole: (role) => {
        this.activeKeyboardRole = role;
      },
      onPauseToggle: () => this.vr.busy?this.vr.end():callbacks.onPauseRequest(),
      onMuteToggle: () => this.toggleMute(),
    });

    this.vr=new FlightVR(this.renderer,this.scene,active=>{
      this.endInspection();
      this.peeking=this.pointerRear=false;
      if(active)this.flatMode=this.cameraRig.getMode();
      this.cameraRig.setMode(active?'fpv':this.flatMode);
      this.cameraRig.reset();
      this.syncAircraftCameraVisibility();
      this.lastFrameTs=performance.now();
      if(!active)queueMicrotask(()=>this.handleResize());
    });
    this.fate.id='duel-fate';
    this.fate.setAttribute('role','status');
    document.getElementById('hud-root')!.append(this.fate);
    this.holdBanner.id='formation-hold';
    this.holdBanner.setAttribute('role','status');
    document.getElementById('hud-root')!.append(this.holdBanner);
    multiplayer.on('room',()=>{
      if(multiplayer.mySeat!=='wingman')this.leadHold.clear();
      this.announceFlight();
    });
    multiplayer.on('roomClosed',()=>this.leadHold.clear());
    multiplayer.on('snapshot',snap=>{
      this.leadHold.snapshot(snap.extra?.sortie,performance.now());
      const time=this.leadSky.applyFormationSample(snap.extra?.sky);
      this.skyReady=time!==null;
      this.skyMode=snap.extra?.sortie;
      if(time!==null){
        // Smooth small arrival jitter, snap on late joins or a new sortie.
        const delta=time-this.skyTime;
        this.skyTime=Math.abs(delta)>.4?time:this.skyTime+.3*delta;
      }
    });
    window.addEventListener('crew-mark',()=>this.markContact('pilot'));
    multiplayer.on('gameEvent',msg=>{
      if(msg.kind==='canyonRace' && msg.from && msg.data){
        this.race?.receive(msg.from,msg.data);
        return;
      }
      if(msg.kind==='crewMark' && msg.from && multiplayer.playerId && this.canMark()){
        const seats=multiplayer.crewSeats(multiplayer.playerId);
        if(msg.from===seats.gunner)this.markContact('gunner',msg.from);
        else if(msg.from===seats.ops)this.markContact('ops',msg.from);
        return;
      }
      if(msg.kind==='waterDrop' && msg.from && msg.data && this.canResume())this.formation?.fireCoop?.receive(msg.from,msg.data);
      if(msg.from && msg.from===multiplayer.room?.hostId && multiplayer.mySeat==='wingman' &&
        this.formation?.joinedId!==undefined && msg.data?.flightId===this.formation.joinedId && this.canResume()){
        if(!this.config.volcano && !this.config.nature && msg.kind==='friendlyContact')this.friendlyContact();
        const damage=msg.data.damage;
        if(msg.kind==='wingDamage' && this.config.sortie==='dogfight' && typeof damage==='number' &&
          Number.isFinite(damage) && damage>0 && damage<=10)this.enemyDamage(damage);
      }
      if(msg.kind==='arenaTracer' && this.arena && msg.data?.id===this.arena.state.id && !this.paused){
        this.showArenaTracer(msg.data.shot as number[]);
      }
      if(this.bombs && this.formation && msg.from && msg.data && this.canResume() && !this.paused){
        const torpedo=msg.data.ordnance==='torpedo';
        const flightId=multiplayer.mySeat==='wingman'?this.formation.joinedId:this.formation.flightId;
        if(msg.kind==='selectOrdnance' && this.torpedoes && this.crewCamera.bomber && multiplayer.playerId &&
           flightId!==undefined && msg.data.flightId===flightId && (torpedo || msg.data.ordnance==='bomb') &&
           msg.from===multiplayer.crewSeats(multiplayer.playerId).ops)this.torpedoSelected=torpedo;
        const valid=torpedo?!!this.torpedoes:msg.data.ordnance===undefined || msg.data.ordnance==='bomb';
        if(valid && msg.kind==='wingBomb' && multiplayer.isHost && msg.data.flightId===this.formation.flightId &&
           this.simTime>=(this.wingBombs.get(msg.from)??0) && multiplayer.players.some(p=>p.id===msg.from && p.ready && p.seat==='wingman')){
          const pilot=multiplayer.getInterpolatedWingmen(undefined,500).find(w=>w.id===msg.from && w.flightId===this.formation?.flightId);
          if(pilot && pilot.pose.hull>0 && pilot.pose.pos.y>2 && (!torpedo || !torpedoWarning(pilot.pose.pos,pilot.pose.vel))){
            this.wingBombs.set(msg.from,this.simTime+(torpedo?5.8:4.8));
            this.releaseBomb(new THREE.Vector3().copy(pilot.pose.pos),new THREE.Vector3().copy(pilot.pose.vel),torpedo,false);
          }
        }
        const drop=msg.data.drop;
        if(valid && msg.kind==='flightBomb' && msg.from===multiplayer.room?.hostId && multiplayer.mySeat==='wingman' &&
          this.formation.joinedId!==undefined && msg.data.flightId===this.formation.joinedId &&
          Array.isArray(drop) && drop.length===6 && drop.every(Number.isFinite))
          this.releaseBomb(new THREE.Vector3().fromArray(drop),new THREE.Vector3().fromArray(drop,3),torpedo,false);
      }
      if(msg.kind==='duelCrash' && multiplayer.isHost && msg.from && msg.from===this.formation?.duelist &&
        msg.data?.flightId===this.formation.flightId)this.formation.duel?.hit('rival',100);
      if(msg.kind==='leadFlight' && msg.from && msg.from===multiplayer.room?.hostId)
        this.leadHold.announce(msg.data?.mode,msg.data?.paused);
      if(msg.from && msg.data && (msg.kind==='wingShot'||msg.kind==='flightShot') && this.canResume() && !this.paused)
        this.formation?.receiveShot(msg.from,msg.kind,msg.data,this.entities);
      if (!multiplayer.playerId || !this.tasman || this.alpine || this.fjord || this.config.tasmanArena || msg.kind!=='waypoint' || !msg.from ||
          !!this.config.milford!==(msg.data?.milford===true) || !!this.config.wanaka!==(msg.data?.wanaka===true) ||
          !!this.config.queenstown!==(msg.data?.queenstown===true)) return;
      const seats=multiplayer.crewSeats(multiplayer.playerId);
      if (msg.from!==seats?.ops && msg.from!==seats?.gunner) return;
      const value=msg.data?.index;
      if(typeof value==='number' && Number.isInteger(value) && this.flightLandmarks[value]) this.destination=value;
    });
    watchViewport(this.handleResize);
    window.addEventListener('gamepadconnected',()=>this.refreshTouch());
    window.addEventListener('gamepaddisconnected',()=>this.refreshTouch());
    matchMedia('(pointer:coarse)').addEventListener('change',()=>this.refreshTouch());

    this.lastFrameTs = performance.now();
    this.renderer.setAnimationLoop(this.loop);
  }

  // Resizing clears the drawing buffer while simulation and frame updates are stopped.
  private redrawPause(){
    if(this.paused && this.running && !document.querySelector('#photo-mode[open]'))this.postFX.render();
  }

  private handleResize = (): void => {
    if(this.vr?.busy)return;
    this.camera.aspect = viewport.width / viewport.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(viewport.width, viewport.height);
    this.postFX.setSize(viewport.width, viewport.height);
    this.redrawPause();
  };

  public startMission(config: MissionConfig, continuing?:DuelSeries, retained?:LocalArena): void {
    this.resetTarget();
    this.pointerRear=this.peeking=false;
    this.endInspection();
    if(this.arena)this.saveFlight(0,true);
    if(!continuing && !(config.series && this.formation?.series && !this.logged && this.missionState!=='playing')){
      this.service=new FlightService();
      this.logSeconds=0;
      this.logDeaths=0;
    }else if(this.aircraft?.hull<=0)this.logDeaths++;
    this.service.interrupt();
    this.logged=false;
    this.dispatchResult=undefined;
    this.careerChange=undefined;
    this.waistTouch.setActive(false);
    this.touchWaist=this.waistActive=this.waistBlocked=false;
    this.careerOwner=activeProfile().id;
    this.logPilot=multiplayer.inRoom ? multiplayer.playerId??undefined : undefined;
    this.logScoreId=this.logPilot && multiplayer.scoreId(this.logPilot);
    this.stopRadio();
    this.sound.init(config.sortie==='dogfight' || !!config.arena || !!config.duel);
    this.clearCrash();
    this.formation?.dispose();
    this.arena?.dispose(!!retained);
    this.fightersInUse.clear();
    this.kitChoice=undefined;
    // Freeze the pilot's paint at launch. Head-to-head duels use matching stock aircraft.
    // Respawns and aircraft swaps keep it for this round, even after a pause.
    const paintAllowed=!config.duel;
    const pilotXp=paintAllowed ? careerRank(readCareer(this.careerOwner)).xp : 0;
    const livery=paintAllowed ? getLivery(pilotXp,this.careerOwner) : undefined;
    this.arenaLivery=config.localArena || config.arena ? livery : undefined;
    // Local rounds use the same rules and snapshots as a hosted match. The
    // adapter stays out of the serializable mission description and crew relay.
    // A local referee may sample the valley when constructing the bot roster.
    setWanakaGround(config.localArena && config.wanaka?wanakaGround:undefined);
    setQueenstownGround(config.localArena && config.queenstown?alpineGround:undefined);
    this.localArena=retained ?? (config.localArena ? new LocalArena({...config.localArena,localBoost:pilotXp>=localBoostXp},
      state=>this.syncArena(state), data=>this.showArenaTracer(data.shot)) : undefined);
    if(this.localArena){
      config={...config,arena:this.localArena.initial};
      this.logPilot=this.localArena.playerId;
      this.logScoreId=undefined;
    }
    const playlist=config.arena?.quickPlay;
    if(playlist){
      const weather=playlist.weather;
      config={...config,weather,conditions:config.conditions?{...config.conditions,weather}:undefined};
    }
    this.breakup?.dispose();
    this.breakup=undefined;
    this.fate.textContent='';
    this.config = structuredClone(config);
    this.stats = computeAircraftStats(this.config.loadout);
    this.input.setInvertPitch(Boolean(this.config.invertPitch));
    this.input.resetControls(config.rescueRun);
    this.input.suppressMenuButtons();
    this.touch?.reset();
    this.touch?.ground(true,false,false);
    this.touchGroundHeld=false;

    this.recoveryDeck?.dispose();
    this.recoveryDeck=undefined;
    this.deckFlight=undefined;
    this.discharge?.dispose();
    this.discharge=undefined;
    this.clearJump();
    this.clearTasmanBail();
    this.recovery?.panel.dispose();
    this.recovery=undefined;
    this.tasmanFlight?.dispose();
    this.tasmanFlight=undefined;
    this.fjordScene?.dispose();
    this.fjordScene=undefined;
    this.fjord=undefined;
    this.alpineScene?.dispose();
    this.alpineScene=undefined;
    this.alpine=undefined;
    this.alpineAssist=undefined;
    this.bilge=undefined;
    this.pumpRequested=this.hullDrill=false;
    this.wetGrace=this.sunkElapsed=0;
    this.depot?.dispose();
    this.depot=undefined;
    this.depotHp=100;
    this.torpedoes?.dispose();
    this.natureWeather?.dispose();
    this.natureWeather=undefined;
    this.tag?.dispose();
    this.tag=undefined;
    this.race=undefined;
    this.fireScene?.dispose();
    this.fireScene=undefined;
    this.wildfire=undefined;
    this.fireDisplay?.update(undefined,this.camera);
    this.natureFlight?.dispose();
    this.natureFlight=undefined;
    this.eruption?.dispose();
    this.eruption=undefined;
    this.evacuation=undefined;
    this.surgeActive=false;
    this.ash=0;
    // Release mission GPU allocations before rebuilding the world on retry.
    const resources = new Set<{ dispose(): void }>();
    this.scene.traverse(node => {
      if (node instanceof THREE.DirectionalLight || node instanceof THREE.InstancedMesh) resources.add(node);
      if (!(node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points || node instanceof THREE.Sprite)) return;
      if (!(node instanceof THREE.Sprite)) resources.add(node.geometry);
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (resources.has(material)) continue;
        resources.add(material);
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture && value !== this.environmentTarget.texture && value !== this.scene.environment && value !== this.skyMap) resources.add(value);
        }
      }
    });
    resources.forEach(resource => resource.dispose());
    this.scene.clear();

    this.weatherSystem = new WeatherSystem(this.config.weather ?? 'golden_clear', config.conditions);
    // The Tasman airfield simulator has its own control loop. Competitive
    // flights share the terrain but keep their normal referee and aircraft.
    const nz = config.region === 'tasman';
    const alpineFlight=nz && !!(config.queenstown || config.wanaka || config.milford) && config.sortie==='free' && multiplayer.inRoom;
    // Reserve a short line on NZMF for small crews. Freeze the stations at
    // launch so late arrivals cannot shift parked aircraft down the runway.
    const queue=config.milford && alpineFlight && config.start!=='air'
      ? milfordQueue(multiplayer.players.filter(p=>p.seat==='wingman').length) : undefined;
    const useTasman=nz || !!config.tasmanArena;
    this.camera.fov=64;
    this.camera.far = 50000;
    this.camera.near = nz ? 0.12 : 0.22;
    this.camera.updateProjectionMatrix();
    this.scene.environmentIntensity=0.88;
    this.radarNoticeUntil=0;
    this.station=undefined;
    this.stationHealth=100;
    this.stationSmoke=0;
    this.carrierLaunch=undefined;
    this.carrier=undefined;
    this.teamCarriers=config.arena?.carrierStart ? teamCarrierSites(config.pacificMap,!!config.arena.flags) : undefined;
    if(this.teamCarriers){
      for(const base of Object.values(this.teamCarriers)){
        const ship=createCarrier(base===this.teamCarriers.blue?48:47);
        ship.position.set(base.x,0,base.z);
        if(base.reverse)ship.rotation.y=Math.PI;
        this.scene.add(ship);
      }
    }
    const shore=config.milford?milfordShore:config.wanaka?wanakaShore:config.queenstown?lakeShore:undefined;
    this.world = new PacificWorld(this.scene,useTasman,config.pacificMap,shore,config.milford?milfordRelief:undefined);
    if(this.skyMap)this.world.setPhotoSky(this.skyMap);
    if(!useTasman)prepareFlightChart(config.pacificMap??'lagoon');
    const detailedNZ=!this.showTouch && Number(this.graphics.detail)>1;
    const detailedAlps=!this.showTouch && Number(this.graphics.detail)>=1;
    this.tasman = config.milford ? new Milford(this.scene,detailedAlps,this.world.sunDirection)
      : config.wanaka ? new Wanaka(this.scene,detailedAlps)
      : config.queenstown ? new Queenstown(this.scene,detailedAlps)
      : useTasman ? new Tasman(this.scene,detailedNZ) : undefined;
    if(this.tasman instanceof Wanaka)this.world.elevatedWater=this.tasman.waterLevel;
    if(config.tasmanArena)this.world.regionalTerrain=this.tasman;
    setTasmanGround(this.localArena && config.tasmanArena && !config.queenstown && !config.wanaka ? this.tasman : undefined);
    this.gearContact=nz && this.config.model!=='catalina'?new GearContact():undefined;
    if(this.gearContact)this.scene.add(this.gearContact.mesh);
    this.bombs=!nz && !config.qualification && !config.volcano && !config.nature && config.sortie==='free'?new BombRack(this.scene):undefined;
    this.torpedoes=this.bombs && config.enemyGunboats===3?new TorpedoRack(this.scene):undefined;
    this.torpedoSelected=this.ordnanceHeld=false;
    this.bombReady=0;
    this.bombHeld=false;
    this.wingBombs.clear();
    this.landPlane = undefined;
    this.dorsalReady=0;
    this.crewCamera.bomber=config.model==='mitchell' && !nz;
    this.cameraRig.eye=undefined;
    this.cameraRig.compact=false;
    this.flight = new FlightDynamics(new THREE.Vector3(0, 36, 130), 0);
    this.flight.dogfight=config.sortie==='dogfight' || !!config.arena || !!config.duel;
    if (config.rescueRun) this.flight.configureApproach(this.weatherSystem.getWindAt(this.flight.position, 0, this.world.islands));
    this.aircraft = new CatalinaAircraft(this.scene, this.config.loadout, this.stats, livery);
    this.cameraRig.setMode(this.view);
    this.cameraRig.reset();
    this.syncAircraftCameraVisibility();

    this.entities = new MissionEntities(this.scene, this.world, this.enemyAI);
    this.entities.arenaRounds=!!config.arena;
    this.entities.soloDogfight=config.sortie==='dogfight' && !config.arena && !config.duel && !multiplayer.inRoom;
    this.entities.spawnMission(
      config.volcano ? 0 : this.config.rescueCount,
      this.config.mineCount,
      this.config.enemyFighters,
      this.config.enemyGunboats,
      this.config.difficulty
    );

    if(config.volcano){
      const route=dispatchEvac(config.pacificMap??'lagoon',config.volcano.seed,config.volcano.incident);
      // Start each flight lined up toward the first call. Reuse the same
      // crab correction as Orange Smoke, in the approach's own coordinates.
      const first=route.pickups[0];
      const pos=this.flight.position;
      const range=Math.hypot(first.x-pos.x,first.z-pos.z);
      const heading=Math.atan2(pos.x-first.x,pos.z-first.z);
      pos.y=THREE.MathUtils.clamp(range*.056,25,86);
      this.flight.reset(pos,heading);
      const wind=this.weatherSystem.getWindAt(pos,0,this.world.islands);
      const up=new THREE.Vector3(0,1,0);
      this.flight.configureApproach(wind.applyAxisAngle(up,-heading));
      this.flight.velocity.applyAxisAngle(up,heading);
      this.flight.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(up,heading));
      this.input.resetControls(true);
      const peak=route.volcano;
      this.vent.set(peak.x,peak.y,peak.z);
      this.evacuation=new EvacMission(route.pickups,this.world.tenderPosition,peak,config.difficulty,route.name,route.condition);
      this.eruption=new Volcano(this.scene,peak,(x,z)=>this.world.getIslandCollisionHeight(x,z),this.world.sunDirection);
      this.signalEvacuation();
      this.blast();
    }
    this.impactReason = '';
    this.circuit = undefined;
    if (nz) {
      const model=config.model ?? 'cessna', start=config.start ?? 'runway';
      this.stats=landStats(model,this.stats);
      const abel=config.airSpawn==='abel', mapua=config.airSpawn==='mapua';
      const spawn=abel ? new THREE.Vector3(7200,650,-18500) : mapua ? new THREE.Vector3(11200,530,14200)
        : start==='air' ? runwayPosition(0,-3100,230) : runwayPosition(0,-374,12.5);
      if(config.skydive){
        const run=jumpStart(config.wanaka,config.jumpExit);
        this.flight.configureLand('cessna','air',new THREE.Vector3(run.x,run.y,run.z),-run.yaw);
        this.flight.throttle=.88;
        this.input.setFlaps(0);
      }else if(config.milford && config.fjord && this.tasman){
        const route=config.fjord.route;
        const {x,y,z,heading}=fjordRoutes[route].start;
        this.fjord=new FjordPursuit(route,this.tasman.height);
        this.fjordScene=new FjordScene(this.scene,route,detailedAlps);
        this.flight.configureLand('corsair','air',new THREE.Vector3(x,y,z),heading);
        this.input.setFlaps(0);
      }else if(config.milford){
        const entry=alpineFlight && start!=='air'?alpineLeadStart(false,true,queue):milfordStart(start,config.airSpawn);
        this.flight.configureLand(model,start,entry.position,entry.heading,!config.airSpawn);
      }else if(config.wanaka){
        const entry=alpineFlight && start!=='air'?alpineLeadStart(true):wanakaStart(start,config.airSpawn);
        this.flight.configureLand(model,start,entry.position,entry.heading,!config.airSpawn);
      }else if(config.queenstown && config.alpineRescue && this.tasman){
        const {route,practice}=config.alpineRescue;
        this.alpine=new AlpineRescue(route,practice);
        this.alpineScene=new AlpineRescueScene(this.scene,route,this.tasman.height);
        const entry=practice?alpineRoutes[route].final:alpineRoutes[route].start;
        this.flight.configureLand('catalina','air',new THREE.Vector3(entry.x,entry.y,entry.z),entry.heading);
        this.input.setFlaps(0);
      }else if(config.queenstown){
        const entry=alpineFlight && start!=='air'?alpineLeadStart():queenstownStart(start,config.airSpawn);
        this.flight.configureLand(model,start,entry.position,entry.heading,!config.airSpawn);
      }else this.flight.configureLand(model,start,spawn,abel ? Math.PI-0.22 : mapua ? 0.54 : course,!abel && !mapua);
      if(!multiplayer.inRoom && !config.tasmanDrill && !config.tasmanPilot && (this.tasman instanceof Tasman || this.tasman instanceof Wanaka)){
        this.jump=new JumpFlight(this.scene,this.camera,this.tasman,jumpZone(config.wanaka),!!config.skydive,model==='cessna'?2.3:model==='catalina'?6:4);
      }
      this.destination=0;
      this.parkingBrake=start==='cold';
      this.braking=false;
      this.landing='';
      this.hasFlown=start==='air';
      this.climbCueUntil=0;
      if(start!=='air') this.input.setFlaps(0.5);
      if(model!=='catalina'){
        this.aircraft.root.visible=false;
        this.landPlane=model==='mitchell'?new Mitchell(this.scene,true,livery):new LandPlane(this.scene,model,true,livery);
        this.cameraRig.eye=this.landPlane.eye;
        this.cameraRig.compact=model!=='mitchell';
      }
    } else if (config.sortie && !config.volcano) {
      // All airborne Pacific sorties enter with the same clean energy state.
      if (config.sortie === 'circuit') {
        this.circuit = new LagoonCircuit(config.pacificMap,config);
        this.scene.add(this.circuit.group);
      }
      const solo=this.entities.soloDogfight;
      const entryAltitude=config.navalLow && this.torpedoes ? 43 : solo ? 800 : config.sortie === 'free' || config.duel ? 320 : 155;
      this.flight.reset(this.circuit ? circuitStart : new THREE.Vector3(0, entryAltitude, 130));
      this.flight.velocity.setLength(72);
      this.flight.throttle = 0.86;
      if(isFighter(config.model) && !config.duel && (config.sortie==='free'||config.sortie==='dogfight')){
        this.stats={...landStats(config.model,this.stats),fireRate:10,bulletDamage:14,bulletSpeed:250,splashRadius:0};
        if(config.qualification){
          this.input.approachAssist=!!config.glideAssist;
          this.deckFlight=new DeckQualification(this.flight,config.pacificMap);
          this.recoveryDeck=new RecoveryDeck(this.scene);
          const deck=this.deckFlight.hud;
          this.recoveryDeck.update(deck,this.flight.position,0);
          this.carrier={x:deck.shipX,z:deck.shipZ};
          this.input.setFlaps(1);
        }else if(config.carrierStart && config.model!=='mitchell' && config.sortie==='free' && !config.arena && !config.breakwater){
          this.carrier=carrierSite(config.pacificMap);
          const {x,z}=this.carrier;
          const ship=createCarrier();
          ship.position.set(x,0,z);
          this.scene.add(ship);
          const wing=multiplayer.inRoom && multiplayer.mySeat==='wingman';
          this.carrierLaunch=new CarrierLaunch(this.flight,config.model,x,z,wing);
        }else if(config.nature==='tag' && (config.queenstown || config.wanaka)){
          const entry=config.wanaka?wanakaTagStart:queenstownTagStart;
          const {pos,heading}=entry((x,z)=>this.world.getIslandCollisionHeight(x,z));
          this.flight.configureLand(config.model,'air',pos,heading);
        }else this.flight.configureLand(config.model,'air',this.flight.position.clone(),0);
        if(solo)this.flight.throttle=Math.max(.82,this.flight.throttle);
        this.aircraft.root.visible=false;
        this.landPlane=config.model==='mitchell'?new Mitchell(this.scene,true,livery):new LandPlane(this.scene,config.model,true,livery);
        this.cameraRig.eye=this.landPlane.eye;
        this.cameraRig.compact=config.model!=='mitchell';
      }
      this.entities.enemies.forEach((enemy,index) => {
        if(enemy.kind==='gunboat')return;
        enemy.position.set((index - 1) * 95, (solo?680:145) + index * 23, (solo?-490:-235) - index * 75);
        enemy.yaw = Math.PI;
        enemy.mesh.position.copy(enemy.position);
      });
    }
    this.arena=config.arena?new Arena(this.scene,config.arena,this.localArena,livery,this.world.elevatedWater):undefined;
    if(!this.landPlane && !this.arena && !config.duel && !config.volcano && !config.nature &&
       !config.qualification && !config.breakwater && !this.circuit){
      this.bilge=new CrewFlood();
      this.hullDrill=!!config.hullDrill && config.sortie==='free' && !config.enemyGunboats && multiplayer.mySeat!=='wingman';
      if(this.hullDrill){
        this.bombs=undefined;
        // Reuse the verified northbound water runway without spawning a ship.
        const lane=carrierRoute(config.pacificMap);
        this.flight.reset(new THREE.Vector3(lane.x,1.8,lane.z+600));
        this.flight.velocity.set(0,0,0);
        this.flight.throttle=0;
        this.bilge.breach();
      }
    }
    if(config.navalLow && this.torpedoes && !this.carrierLaunch){
      // Retain each aircraft's level cruise trim and keep the approach in the central channel.
      // Split the 63 m formation gap around the tender's 46.8 m mast.
      this.flight.position.x=this.world.tenderPosition.x-32;
      this.flight.position.z=530;
    }
    if(this.arena)this.entities.onShot=(p,d,_speed,kind)=>{if(kind===1)this.arena?.fire(p,d);};
    this.radialSmoke.reset();
    this.formation = !this.arena && (!nz || alpineFlight) && (config.sortie==='free' || config.sortie==='dogfight')
      ? new Formation(this.scene,config.sortie,alpineFlight?0:config.escorts ?? 0,this.flight.position,
          (x,z)=>this.world.getIslandCollisionHeight(x,z),config.duel,alpineFlight?'lagoon':config.pacificMap,config.allySkill,config.difficulty)
      : undefined;
    if(this.formation){
      if(alpineFlight){
        this.formation.alpineFlight=true;
        this.formation.queenstown=!!config.queenstown;
        this.formation.wanaka=!!config.wanaka;
        this.formation.milford=!!config.milford;
        if(queue!==undefined)this.formation.milfordQueue=queue;
        this.formation.alpineRescue=this.alpine;
        this.formation.fjord=this.fjord;
        this.formation.alpineModel=config.model??'cessna';
        this.formation.alpineStart=config.start??'runway';
        const spawn=config.airSpawn;
        this.formation.alpineSpawn=spawn==='bay'||spawn==='peaks'||spawn==='hawea'||spawn==='falls'?spawn:undefined;
      }
      if(config.duel && config.series)this.formation.series=continuing??new DuelSeries();
      this.formation.carrierStart=!!this.carrier;
      this.formation.livery=livery?.id??'stock';
      this.formation.airframe=config.loadout.airframe;
      this.formation.fighter=this.landPlane && isFighter(config.model)?config.model:undefined;
      this.formation.boats=config.enemyGunboats;
      if(config.breakwater && config.sortie==='free' && config.enemyGunboats===3){
        const operation=new Breakwater(config.coastalStrike,config.blackout,config.pacificMap);
        this.formation.breakwater=this.world.coastalDefence=operation;
        const {radarSite,fuelSite,patrols}=operation;
        this.mast.set(radarSite.x,radarSite.y+20,radarSite.z);
        this.tanks.set(fuelSite.x,fuelSite.y+10,fuelSite.z);
        if(config.blackout){
          this.depot=new FuelDepot(this.scene);
          this.depot.root.position.copy(fuelSite);
        }
        this.station=new CoastalRadar(this.scene,new THREE.Vector3().copy(radarSite),config.coastalStrike);
        // A straight 14-second run to the first patrol, independent of cruise speed.
        if(!config.navalLow)this.flight.position.z=14*this.flight.velocity.length()-423;
        this.flight.position.x+=operation.laneX;
        this.entities.enemies.forEach((boat,i)=>{
          boat.position.set(patrols[i][0],0,patrols[i][1]);
          boat.mesh.position.copy(boat.position);
          boat.yaw=0;
        });
      }
    }
    this.startNature(config);
    this.formation?.bindCombat(this.entities,this.flight.position,this.flight.velocity,this.flight.quaternion);
    if(this.formation)this.entities.onShot=(origin,direction,speed,kind)=>this.formation?.fire(origin,direction,speed,kind);
    this.enemyAI.clear();
    this.entities.enemies.forEach((e, idx) => this.enemyAI.registerEnemy(e.id, e.kind, idx));

    this.coopCrew = new CoopCrewSystem(this.config.difficulty);
    this.director = new MissionDirector(this.coopCrew);
    this.report=undefined;
    this.waveNotice='';
    this.waveUntil=0;

    this.winchSystem = new RescueWinchSystem(this.scene, {
      onRescueComplete: (objId, mode, bonus) => {
        const obj = this.entities.objectives.find((o) => o.id === objId);
        if (obj) {
          obj.completed = true;
          obj.progress = 1;
          this.score += Math.round((500 + bonus) * this.coopCrew.getSynergy().scoreMultiplier);
          this.entities.spawnExplosion(obj.position, 0x38f2a6, 8, 3.2);
          this.coopCrew.onWinchComplete();
          if (mode === 'water_rescue') {
            this.coopCrew.say('PILOT', 'Smooth water pickup — survivor safely aboard!', 'success', 'water_pickup', 6);
          }
        }
      },
      onTouchdownGrade: (grade, bonus) => {
        this.evacuation?.markLanding();
        this.score += bonus;
        if (grade.includes('BUTTER') || grade.includes('SOLID')) {
          this.coopCrew.say('PILOT', `${grade}!`, 'success', 'landing_grade', 5);
        }
      },
      onWarning: (msg) => {
        this.coopCrew.say('OPS', msg, 'warn', 'winch_warn', 4);
      },
    });

    this.mineDefusal = new SeaMineDefusal(this.scene, {
      onStageComplete: (stage, mineId) => {
        if (stage >= 3) {
          const obj = this.entities.objectives.find((o) => o.id === mineId);
          if (obj && !obj.completed) {
            obj.completed = true;
            obj.progress = 1;
            this.score += Math.round(450 * this.coopCrew.getSynergy().scoreMultiplier);
            this.entities.spawnExplosion(obj.position, 0x38f2a6, 8, 3.0);
            this.coopCrew.onMineDefused();
          }
        } else {
          this.coopCrew.say('OPS', `Mine stage ${stage}/3 complete!`, 'info', `mine_stg_${stage}`, 3);
        }
      },
      onProximityWarning: () => {
        this.coopCrew.onMineProximity();
      },
      onMineDetonated: (mineId, pos, dmg) => {
        const obj = this.entities.objectives.find((o) => o.id === mineId);
        if (obj) obj.completed = true;
        this.aircraft.hull = Math.max(0, this.aircraft.hull - dmg);
        this.checkBreach();
        this.cameraRig.addTrauma(0.95);
        this.postFX.triggerDamageFlash(0.95);
        this.sound.playExplosion(true);
        this.entities.spawnExplosion(pos, 0xff5a1f, 16, 8.5);
        if (this.aircraft.hull <= 0) this.missionState = 'defeat';
      },
    });

    this.scars=undefined;
    if(this.arena || config.duel)this.prepareScars();
    if (!nz) this.entities.tracers.prepare();
    this.budget.beginFlight();
    prepareCockpit(this.renderer,this.scene,this.camera,(this.landPlane??this.aircraft).cockpitGroup,
      this.graphics.effects!=='off' && this.budget.allowEffects ? this.postFX.composer.readBuffer : undefined);
    this.simTime = 0;
    this.fireCooldown = 0;
    this.repairCooldown = 0;
    this.enemiesDestroyed = 0;
    this.totalEnemies = this.config.enemyFighters + this.config.enemyGunboats;
    this.score = 0;
    this.missionState = 'playing';
    this.running = true;
    this.paused = false;
    if(nz && config.tasmanPilot){
      const {slot,air}=config.tasmanPilot;
      const {x,y,z,heading}=rescueStart(slot,air,config.tasmanPilot.x,config.tasmanPilot.z);
      this.flight.configureLand('catalina','air',new THREE.Vector3(x,y,z),heading);
      if(!air){
        this.flight.velocity.set(0,0,0);
        this.flight.throttle=0;
      }
      this.tasmanFlight=new TasmanFlight(this.scene,config.tasmanPilot,config.tasmanPilot.x,config.tasmanPilot.z,()=>{
        if(this.running && !this.paused && this.missionState==='playing')this.input.approachAssist=!this.input.approachAssist;
      });
    }
    if(this.tasmanFlight)this.tasmanFlight.livery=livery?.id??'stock';
    if(nz && config.tasmanDrill && config.tasmanBailout){
      this.flight.configureLand('catalina','air',new THREE.Vector3(raftX,140,raftZ),0);
      this.bailPanel=new TasmanBailPanel(()=>{if(!this.paused)this.bailTap=true;});
    }else if(nz && config.tasmanDrill && config.model==='catalina'){
      this.flight.position.set(raftX,1.6,raftZ);
      this.flight.velocity.set(0,0,0);
      this.flight.throttle=0;
      this.aircraft.root.position.copy(this.flight.position);
      this.startSinking();
    }
    this.announceFlight();
  }

  private beaconHeld=false;
  private canopyTurn=0;

  public signalSurvivor(){
    if(!this.paused && this.running)this.arena?.signalBail();
  }

  public steerSurvivor(turn:number){
    this.canopyTurn=this.paused?0:turn;
  }

  public setBailHeld(held:boolean){
    if(this.arena)this.arena.pointerBail=held && !this.paused;
  }

  public setPaused(p: boolean): void {
    if(p)this.vr.available(false,'');
    if(p)this.pointerRear=this.peeking=false;
    if(p)this.sound.stopSinking();
    if(p && this.arena){
      this.canopyTurn=0;
      this.beaconHeld=true;
      this.arena.steerBail(0);
      this.arena.pointerBail=false;
      this.arena.holdBail(0,false,'');
    }
    if(!p && this.paused)this.input.suppressMenuButtons();
    if(p)this.kitPanel.update(false,'catalina','fifty_cal',0);
    this.paused = p;
    this.race?.pause(p);
    this.jump?.pause(p);
    if(p)this.stopRadio();
    if(p)this.endInspection();
    this.announceFlight();
    if(p){this.touch?.reset();this.waistTouch.setActive(false);}
    if (p) this.sound.stopContinuous();
  }

  public toggleGear(down?: boolean) {
    if (this.canResume() && !this.paused) this.flight.toggleGear(down);
  }

  public canReturnToMatch():boolean {
    const series=this.formation?.series;
    return this.canResume() || !!(series && !series.complete && !this.formation?.duel?.interruption);
  }

  public canResume(): boolean {
    return this.running && this.missionState === 'playing';
  }

  public isRunning(): boolean {
    return this.running;
  }

  public toggleCameraMode(): void {
    if(this.vr.busy)return;
    if(this.jump?.state){this.jump.toggleCamera();return;}
    this.endInspection();
    if (this.landPlane) {
      const mode=this.cameraRig.getMode();
      this.cameraRig.setMode(mode==='chase'?'fpv':mode==='fpv'?'locked':'chase');
    } else this.cameraRig.cycleMode();
    this.syncAircraftCameraVisibility();
  }

  private syncAircraftCameraVisibility(): void {
    if (!this.aircraft) return;
    const m: ExtendedCameraMode = this.cameraRig.getMode();
    this.aircraft.setCameraMode(m === 'fpv' ? 'fpv' : 'chase');
  }

  canPhotograph(){
    return this.paused && this.running && this.canResume() && !multiplayer.inRoom && !multiplayer.joiningRoom &&
      !this.formation?.duel && !this.formation?.recovery.seconds && (!this.arena || !!this.localArena) &&
      !this.breakup && !this.crashReplay && !this.sinkingTime && this.aircraft.hull>0 &&
      (this.landPlane?.root??this.aircraft.root).visible;
  }

  async photograph(){
    if(!this.canPhotograph())return;
    const {openPhoto}=await import('../ui/FlightPhoto');
    if(!this.canPhotograph() || document.querySelector('dialog[open]'))return;
    const camera=this.camera.clone();
    camera.clearViewOffset();
    const flight=this.flight;
    const sea=this.weatherSystem.getState().seaState;
    const frame=()=>{
      if(this.flight!==flight || !this.canPhotograph())throw Error('Flight changed');
      // Only borrow the exterior for this draw. No scene state survives
      // even if a new flight is launched before the close event runs.
      const plane=this.landPlane, restore=plane?.beginPhoto();
      const mode=this.cameraRig.getMode();
      const lamps=this.positionLights.get(plane?.root??this.aircraft.exteriorGroup);
      const glass=this.postFX.gradePass.uniforms.uGlassLine;
      const original=glass.value;
      try{
        if(!plane)this.aircraft.setCameraMode('chase');
        lamps?.update(this.weatherSystem.night,true,flight.engineRunning);
        this.postFX.setCamera(camera);
        this.postFX.setCockpit(false);
        this.postFX.render();
        return this.renderer.domElement;
      }finally{
        this.postFX.setCamera(this.camera);
        glass.value=original;
        lamps?.update(this.weatherSystem.night,mode==='chase'||mode==='locked',flight.engineRunning);
        if(restore)restore();
        else this.syncAircraftCameraVisibility();
      }
    };
    openPhoto({
      camera,model:this.config.model??'catalina',center:flight.position,attitude:flight.quaternion,frame,
      ground:(x,z)=>Math.max(this.world.getWaveHeight(x,z,this.simTime,sea),
        this.tasman?this.tasman.height(x,z)??0:this.world.getIslandCollisionHeight(x,z)),
      capture:save=>{
        const renderer=this.renderer;
        const {x:w,y:h}=renderer.getSize(new THREE.Vector2());
        const ratio=renderer.getPixelRatio();
        const target=Math.min(Math.sqrt(2073600/(w*h)),renderer.capabilities.maxTextureSize/Math.max(w,h));
        if(target<=ratio)return save();
        try{
          renderer.setPixelRatio(target);
          this.postFX.setSize(w,h);
          // toBlob takes its snapshot synchronously. Restore the flight
          // buffer before the browser starts encoding the download.
          return save();
        }finally{
          renderer.setPixelRatio(ratio);
          this.postFX.setSize(w,h);
          frame();
        }
      }
    });
  }

  public toggleMute(): void {
    this.sound.toggleMute();
    if(this.sound.isMuted())this.stopRadio();
  }

  private loop = (ts: number,frame?:XRFrame): void => {
    if(this.vr.busy && !this.canEnterVR())this.vr.end();
    if(this.vr.waiting || (!!frame!==this.vr.active)){
      this.lastFrameTs=ts;
      return;
    }
    const frameTime = Math.max(0.001, (ts - this.lastFrameTs) / 1000);
    const rawDt = Math.min(0.05, frameTime);
    this.lastFrameTs = ts;
    this.smoothedFps = this.smoothedFps * 0.9 + (1 / frameTime) * 0.1;

    if(ts>=this.nextDevicePoll){
      this.nextDevicePoll=ts+120;
      this.refreshTouch();
      this.onGamepadPoll(this.input.getConnectedGamepads());
    }

    if (!this.running) return;
    const duel=this.formation?.duel;
    const series=this.formation?.series;
    if(duel && !duel.interruption && (this.missionState==='playing' || (series && !series.complete))){
      const interruption=this.formation!.duelInterruption();
      if(interruption){
        duel.interruption=interruption;
        this.missionState=interruption==='forfeit'?'victory':'defeat';
        this.score=interruption==='forfeit'?1000:0;
        this.holdBanner.textContent='';
        this.sound.stopContinuous();
        this.emitHud(this.weatherSystem.update(0,this.simTime));
      }
    }
    if(!this.canResume() || this.waitingForLead() || this.crashReplay || this.breakup)this.endInspection();
    if (this.paused || this.waitingForLead()){this.stopRadio();return;}
    if(series && multiplayer.isHost && !duel?.interruption && this.missionState!=='playing'){
      const ready=multiplayer.players.every(p=>p.ready && p.seat!=='none') &&
        multiplayer.players.filter(p=>p.seat==='wingman').length===1;
      if(series.advance(ts,ready)){
        this.startMission(this.config,series);
        return;
      }
    }
    if(this.formation && multiplayer.mySeat==='wingman'){
      const world=multiplayer.getLatestSnapshot();
      const id=world?.extra?.flightId;
      if(world && typeof id==='number' && world.extra?.sortie===this.config.sortie && !!world.extra?.tasmanArena===!!this.config.tasmanArena &&
          !!world.extra?.queenstown===!!this.config.queenstown && !!world.extra?.wanaka===!!this.config.wanaka &&
          !!world.extra?.milford===!!this.config.milford && !!world.extra?.alpineFlight===this.formation.alpineFlight){
        if(this.formation.joinedId!==undefined && this.formation.joinedId!==id){
          // Recreate objectives, damage state and enemies on a same-mode host retry.
          this.startMission(this.config);
        }
        if(this.formation?.joinedId===undefined){
          const start=this.formation?.join(this.flight,world,(x,z)=>this.world.getIslandCollisionHeight(x,z),this.tasman?.height,this.world.elevatedWater);
          if(start)this.enterAlpineFormation(start);
          this.cameraRig.reset();
        }
      }
    }
    if (!frame && !document.hidden && this.missionState === 'playing' && this.budget.sample(frameTime)) {
      this.applyBudget();
    }
    // After abandonment there are no flight substeps. Keep the beacon and
    // approach clock close to real time on slower devices, without tab jumps.
    this.stepSimulation(this.recovery || this.chute ? Math.min(.2,frameTime) : rawDt);
    const own=this.arena?.own;
    this.kitPanel.update(!!own && !own.hp && !this.arena?.state.winner,
      this.kitChoice?.model??own?.nextModel??own?.model??'catalina',
      this.kitChoice?.weapon??own?.nextWeapon??own?.weapon??'fifty_cal',own?.seconds??0,!!this.arena?.respawnPending,!!this.arena?.state.manualRespawn,!!this.arena?.signalLost);
    if(this.crashReplay && !this.crashReplay.done){
      this.crashReplay.update(frameTime,this.camera);
      if(!this.arena || this.arena.state.winner){
        this.entities.updateEffects(rawDt);
        this.postFX.updateEffects(rawDt,1,this.weatherSystem.getState().rainIntensity,this.simTime);
      }
    }
    if(this.breakup && !this.breakup.done){
      if(this.gearContact)this.gearContact.mesh.visible=false;
      const weather=this.weatherSystem.getState();
      this.breakup.update(Math.min(.15,frameTime),this.camera,this.world,this.entities,this.simTime,weather.seaState,()=>{
        this.sound.playExplosion(true);
        this.postFX.triggerDamageFlash(.7);
      });
      this.postFX.updateEffects(rawDt,1,weather.rainIntensity,this.simTime);
      const who=this.arena?(this.finalCollision?'MIDAIR COLLISION':'FINAL KILL'):this.formation?.duel?.draw?'BOTH AIRCRAFT':this.missionState==='victory'?'OPPONENT':'YOUR AIRCRAFT';
      this.fate.textContent=who+'  /  '+this.breakup.label;
    }
    if(frame){
      if(this.canEnterVR())this.vr.render(this.renderer,this.scene,frame,this.flight.position,this.flight.quaternion,this.landPlane?.eye);
      else this.vr.end();
      return;
    }
    this.world.updateCoast(this.camera.position);
    this.crewCamera.bombTarget=!this.torpedoSelected && this.crewCamera.bomber && this.bombs && this.crewCamera.requestedBelow()?seaImpact(this.flight.position,this.flight.velocity):undefined;
    const hullPhase=this.bilge?.status?.phase;
    this.crewCamera.capture(this.renderer,this.scene,this.flight.position,this.flight.quaternion,
      this.landPlane?.root??this.aircraft.root,(this.breakup || this.crashReplay || this.chute || this.recovery || this.sunkElapsed || this.sinkingTime || (this.arena && !this.aircraft.hull))?this.camera:undefined,
      hullPhase && hullPhase!=='air'?this.aircraft.exteriorGroup:undefined);
    this.postFX.setCockpit(this.cameraRig.getMode()==='fpv' && !this.breakup && !this.crashReplay &&
      !this.jump?.state && !this.chute && !this.recovery && !this.sunkElapsed && !this.sinkingTime && !(this.arena && !this.aircraft.hull),this.inspecting);
    this.postFX.render();
  };

  private enemyDamage(dmg:number){
    this.aircraft.hull = Math.max(0, this.aircraft.hull - dmg);
    this.checkBreach();
    this.cameraRig.addTrauma(0.32);
    this.postFX.triggerDamageFlash(0.65);
    this.sound.playHitWarning();
    this.coopCrew.onHullDamage(dmg, {
      isOnWater: this.flight.telemetry.isOnWater,
      hullRatio: this.aircraft.hull / this.aircraft.maxHull,
      maxHull: this.aircraft.maxHull,
    });
    if (this.aircraft.hull <= 0) {
      this.missionState = 'defeat';
      this.sound.playExplosion(true);
    }
  }

  private syncRadials(){
    const f=this.flight;
    const hull=this.aircraft.hull/this.aircraft.maxHull;
    if(hull>=.65 && !f.leftEngineDamage && !f.rightEngineDamage &&
        !this.aircraft.leftEngineDamage && !this.aircraft.rightEngineDamage)return;
    const loss=formationEngines(hull,multiplayer.mySeat==='wingman');
    this.aircraft.leftEngineDamage=f.leftEngineDamage=loss.left;
    this.aircraft.rightEngineDamage=f.rightEngineDamage=loss.right;
  }

  private radialHint(){
    if(!this.formation?.radialCombat || this.landPlane || this.aircraft.hull<=0 ||
        this.missionState!=='playing')return;
    const ratio=this.aircraft.hull/this.aircraft.maxHull;
    if(ratio>=.65)return;
    const hint=formationEngineHint(ratio,multiplayer.mySeat==='wingman',!!this.formation.duel);
    return this.repairCooldown>0 && !this.formation.duel ? hint+' '+Math.ceil(this.repairCooldown)+'s' : hint;
  }

  private friendlyContact(){
    // A teammate cannot end another pilot's sortie by ramming.
    if(this.aircraft.hull<=0)return;
    this.aircraft.hull=Math.max(1,this.aircraft.hull-.25*this.aircraft.maxHull);
    this.cameraRig.addTrauma(.5);
    this.postFX.triggerDamageFlash(.65);
    this.sound.playHitWarning();
    this.coopCrew.say('PILOT','Aircraft contact! Break formation!', 'warn','friendly_contact',4);
  }

  // A late arrival can join in the air even if the room launched cold.
  private enterAlpineFormation(start:NonNullable<MissionConfig['start']>){
    this.parkingBrake=start==='cold';
    this.braking=false;
    this.landing='';
    this.hasFlown=start==='air';
    this.climbCueUntil=0;
    this.input.setFlaps(start==='air'?0:.5);
  }

  private recoverWing(){
    if(this.aircraft.hull>0 || this.missionState!=='defeat')return;
    this.service.interrupt();
    const recovery=this.formation?.recoverWing(this.flight,(x,z)=>this.world.getIslandCollisionHeight(x,z),this.tasman?.height,this.world.elevatedWater);
    if(!recovery)return;
    const {result,mission}=recovery;
    this.score=mission.score;
    this.enemiesDestroyed=mission.enemiesDestroyed;
    this.simTime=mission.missionTime;
    if(result==='waiting')return;
    this.impactReason='';
    if(result!=='rejoin'){
      this.missionState=result;
      return;
    }
    this.logDeaths++;
    this.aircraft.hull=this.aircraft.maxHull;
    if(this.bilge)this.bilge=new CrewFlood();
    this.sunkElapsed=this.wetGrace=0;
    this.clearCrash();
    (this.landPlane?.root??this.aircraft.root).visible=true;
    this.coopCrew=new CoopCrewSystem(this.config.difficulty);
    this.director=new MissionDirector(this.coopCrew);
    this.input.resetControls();
    this.touch?.reset();
    if(recovery.alpineStart)this.enterAlpineFormation(recovery.alpineStart);
    this.alpineAssist=undefined;
    this.cameraRig.reset();
    if(this.wildfire)this.flight.passengerKg=this.wildfire.hud.litres;
    if(this.formation?.evacCoop)this.flight.passengerKg=this.formation.evacCoop.passengers*75;
    this.fireCooldown=this.repairCooldown=0;
    this.entities.tracers.clear();
    this.scars?.update(0,0,0);
    this.entities.projectiles.length=0;
    this.missionState='playing';
  }

  private stepSimulation(dt: number): void {
    if(this.missionState==='playing' && !this.arena?.state.winner)this.logSeconds+=dt;
    if(this.arena){
      // The solo referee also runs the ballot. Only swap worlds after its tick
      // returns, preserving the referee, roster and round counter.
      const local=this.localArena;
      if(local && (!this.arena.state.winner || this.arena.state.quickPlay)){
        local.update(dt);
        if(local.initial.id!==this.arena.state.id){
          const map=readPacificMap(local.initial.map);
          this.startMission({...this.config,pacificMap:map,arena:local.initial,
            localArena:{...this.config.localArena!,map}},undefined,local);
          return;
        }
      }
      this.score=this.arena.score;
      if(this.arena.state.winner){
        if(this.sinkingTime>0){
          // Play the eight-second descent before the shared result screen.
          const elapsed=Math.min(dt,this.sinkingTime);
          this.sinkingTime-=elapsed;
          this.simTime+=elapsed;
          const weather=this.weatherSystem.update(elapsed,this.simTime);
          this.world.update(this.simTime,elapsed,false,this.camera.position,undefined,false,weather);
          this.arena.sites.update(elapsed*2.5,this.world,this.entities,this.simTime,weather.seaState,this.camera.position);
          this.entities.updateEffects(elapsed);
          this.fate.textContent='FINAL KILL  /  HULL SUNK';
          if(this.sinkingTime>0)return;
          this.fate.textContent='';
        }
        // Hold the last scene while the roster and host role can still change.
        this.sound.stopContinuous();
        this.emitHud(this.weatherSystem.getState());
        return;
      }
      const state=this.arena.update(dt,this.flight,this.entities,this.spawnInArena);
      if(!state)return;
      this.aircraft.leftEngineDamage=this.flight.leftEngineDamage;
      this.aircraft.rightEngineDamage=this.flight.rightEngineDamage;
      const sea=this.weatherSystem.getState().seaState;
      this.arena.wrecks.update(dt,this.world,this.entities,this.simTime,sea);
      this.arena.sites.update(dt,this.world,this.entities,this.simTime,sea,this.camera.position);
      this.arena.updateChutes(dt,this.world,this.simTime+dt,sea,this.camera);
      // A held bailout command must be released before it can toggle the beacon.
      // Poll the assigned stick even when the regular flight simulation is stopped.
      const survivor=(state.bailed || state.sunk) && this.arena.own?.rescue;
      const canopy=survivor ? this.input.getPilotInput(this.config.seats.pilot,true) : null;
      const bailHeld=this.input.bailHeld();
      if(survivor && !survivor.savedBy){
        if(bailHeld && !this.beaconHeld)this.arena.signalBail();
        if(state.bailed && survivor.y>0)this.arena.steerBail(this.canopyTurn || canopy?.roll || 0);
      }else this.canopyTurn=0;
      this.beaconHeld=bailHeld;
      this.arena.holdBail(dt,bailHeld,this.input.keyLabel('bail'));
      const hull=state.hp*this.aircraft.maxHull/100;
      if(state.spawn){
        this.sound.stopSinking();
        this.input.suppressMenuButtons();
        this.clearCrash();
        this.cameraRig.reset();
        this.contacts.begin(this.flight.position,this.flight.quaternion);
        (this.landPlane?.root??this.aircraft.root).visible=true;
        this.fireCooldown=0;
        this.touch?.reset();
        this.impactReason='';
        this.coopCrew=new CoopCrewSystem(this.config.difficulty);
        this.director=new MissionDirector(this.coopCrew);
      }
      if(state.scrape)this.sound.playWingStrike();
      if(this.aircraft.hull>hull+.001)this.postFX.triggerDamageFlash(.6);
      this.aircraft.hull=hull;
      if(hull<=0){
        this.endInspection();
        const root=this.landPlane?.root??this.aircraft.root;
        if(root.visible){
          if((this.landPlane || this.arena.own?.collision) && !state.bailed)this.showCrash(this.arena.own?.collision);
          if(state.sunk){
            this.entities.spawnWaterSplash(this.flight.position,1.2);
            this.sound.playSinking();
          }else if(!state.bailed){
            this.entities.spawnExplosion(this.flight.position,0xff7622,18,10);
            this.sound.playExplosion(true);
          }
          root.visible=false;
        }
        this.simTime+=dt;
        const weather=this.weatherSystem.update(dt,this.simTime);
        // The nearby ocean mesh follows the survivor after the aircraft is lost.
        this.world.update(this.simTime,dt,false,survivor && !survivor.savedBy?this.camera.position:this.flight.position,undefined,false,weather);
        if(!this.crashReplay || this.crashReplay.done)this.arena.lossCamera(dt,this.camera,this.world,this.entities,this.simTime,weather.seaState,()=>{
          this.sound.playExplosion(true);
          this.postFX.triggerDamageFlash(.5);
        });
        this.entities.updateArenaProjectiles(dt,this.simTime,weather);
        this.entities.updateEffects(dt);
        this.postFX.updateEffects(dt,1,weather.rainIntensity,this.simTime);
        this.sound.stopContinuous();
        this.emitHud(weather);
        return;
      }
    }
    if(this.jump && this.missionState==='playing' && !this.sunkElapsed && !this.recovery && !this.breakup && !this.crashReplay && this.updateJump(dt))return;
    if(this.bailPanel && this.missionState==='playing' && this.updateTasmanBail(dt))return;
    if(this.sunkElapsed>0 && this.sunkElapsed<4){
      const elapsed=Math.min(dt,4-this.sunkElapsed);
      this.sunkElapsed+=elapsed;
      this.simTime+=elapsed;
      const weather=this.weatherSystem.update(elapsed,this.simTime);
      this.world.update(this.simTime,elapsed,false,this.camera.position,undefined,false,weather);
      const root=this.aircraft.root;
      root.position.y-=elapsed*(.6+this.sunkElapsed*.85);
      root.rotateZ(.22*elapsed);
      root.rotateX(-.09*elapsed);
      if(this.sunkElapsed<4)return;
      this.fate.textContent='';
      if(this.tasman && !this.config.tasmanPilot)this.beginRecovery();
      else this.missionState='defeat';
    }
    if(this.recovery && this.missionState==='playing'){
      this.updateRecovery(dt);
      return;
    }
    if(this.race && this.missionState==='playing'){
      this.race.tick(this.flight,dt);
      if(this.race.frame.done)this.missionState=this.race.finished?'victory':'defeat';
    }
    if(!this.race && this.missionState==='defeat')this.recoverWing();
    if (this.missionState !== 'playing') {
      const sky=this.sharedSky;
      const wState = sky?.getState()??this.weatherSystem.update(dt, this.simTime);
      this.world.update(sky?this.skyTime:this.simTime, dt, false, this.flight.position, undefined, false, wState);
      this.sound.stopContinuous();
      this.emitHud(wState);
      return;
    }

    this.simTime += dt;
    this.fireCooldown = advanceGunCooldown(this.fireCooldown,dt);
    this.repairCooldown = Math.max(0, this.repairCooldown - dt);

    const sharedSky=this.sharedSky;
    if(sharedSky)this.skyTime+=dt;
    const environmentTime=sharedSky?this.skyTime:this.simTime;
    const atmosphere=sharedSky??this.weatherSystem;
    let weather=sharedSky?.getState()??this.weatherSystem.update(dt,this.simTime,this.flight.position);
    const clock=sharedSky?sharedSky.sharedClock:!!(this.config.conditions||this.tasman);
    this.world.setHour(clock?atmosphere.hour:undefined);
    const rescued = this.evacuation?.hud.aboard ?? this.entities.objectives.filter((o) => o.type === 'rescue' && o.completed).length;
    const defused = this.entities.objectives.filter((o) => o.type === 'mine' && o.completed).length;
    const extractionReady = this.evacuation ? this.evacuation.hud.phase==='extract' : !this.config.sortie && rescued >= this.config.rescueCount && defused >= this.config.mineCount;

    // 1. Pilot Input (Remote LAN > Local Human > AI Crewmate Backfill)
    const remoteInputs = multiplayer.getLatestRemoteInputs();
    const humanPilot =
      remoteInputs.pilot?.input ??
      this.input.getPilotInput(this.config.seats.pilot, this.activeKeyboardRole === 'pilot');
    if(humanPilot && !remoteInputs.pilot) this.touch?.blend(humanPilot,!!this.config.invertPitch);
    const pilotInput =
      humanPilot ??
      this.crewAI.computePilotInput(this.aircraft, this.entities.objectives, this.world, extractionReady, this.flight);

    const windAtCraft = atmosphere.getWindAt(this.flight.position, environmentTime, this.world.islands);
    if(this.natureWeather){
      weather=this.natureWeather.update(environmentTime,this.flight.position,weather,windAtCraft,this.camera);
      this.flight.icing=this.natureWeather.icing??0;
    }
    if(this.ash>0 && !this.flight.telemetry.isOnWater){
      // Crosswind on the edge of the blast, with less vertical gust on final.
      const t=this.simTime;
      windAtCraft.x+=this.ash*(4*Math.sin(t*2)+1.3*Math.sin(t*5.3));
      windAtCraft.y+=this.ash*Math.min(1,Math.max(0,this.flight.position.y)/35)*2.2*Math.cos(t*1.6);
    }
    const waveAt=this.tasman instanceof Milford || this.natureFlight instanceof NatureMission
      ? (x:number,z:number)=>this.world.getWaveHeight(x,z,environmentTime,weather.seaState)
      : undefined;
    const waveH = this.world.getWaveHeight(this.flight.position.x, this.flight.position.z, environmentTime, weather.seaState);
    const waveN = this.world.getWaveNormal(this.flight.position.x, this.flight.position.z, environmentTime, weather.seaState);
    const wasGrounded=this.flight.grounded;
    this.tasman?.contacts.begin(this.flight.position,this.flight.quaternion);
    if(this.tasman && !this.config.tasmanArena){
      const {x,z}=this.flight.position;
      const r=this.config.milford?milfordStrip(x,z):this.config.wanaka?wanakaStrip(x,z):this.config.queenstown?queenstownStrip(x,z):strip(x,z);
      this.flight.groundHeight=this.tasman.height(x,z);
      this.flight.onRunway=r.sealed || r.grass;
      const ground=this.touch?.ground(this.flight.engineRunning,this.parkingBrake,this.flight.grounded) || this.input.padGround;
      if(ground && !this.touchGroundHeld){
        if(!this.flight.engineRunning)this.flight.engineRunning=true;
        else if(this.parkingBrake)this.parkingBrake=false;
      }
      this.touchGroundHeld=ground;
      this.braking=this.input.brakeKeyPressed();
      this.flight.wheelBrake=this.parkingBrake || this.braking || ground;
    }
    this.contacts.begin(this.flight.position, this.flight.quaternion);

    // Keep AI, remote pilot inputs and recorded circuit times on the same governor.
    const manualEngine=engineSettings.manual && humanPilot && !remoteInputs.pilot && !this.circuit;
    this.flight.engineControls=manualEngine?engineSettings:undefined;
    if(manualEngine && this.activeKeyboardRole==='pilot')this.input.adjustEngineControls(dt,engineSettings);
    this.flight.pitchLimiter=this.fighterPullLimiter && !!humanPilot && !this.input.approachAssist;
    const pickup=this.tasmanFlight?.order?this.tasmanFlight:undefined;
    if(pickup && !this.input.approachAssist)pickup.assist=undefined;
    const raft=this.alpine && alpineRoutes[this.config.alpineRescue!.route].raft;
    if(this.alpine && this.alpine.snapshot().phase==='search')this.input.approachAssist=false;
    if(!this.input.approachAssist)this.alpineAssist=undefined;
    const controls = !humanPilot || !this.input.approachAssist ? pilotInput :
      raft ? (this.alpineAssist??=new TasmanAssist()).control(dt,this.flight,pilotInput,raft.x,raft.z,windAtCraft,waveH) :
      pickup ? (pickup.assist??=new TasmanAssist()).control(dt,this.flight,pilotInput,pickup.x,pickup.z,windAtCraft,waveH) :
      this.deckFlight ? deckAssist(this.flight,this.deckFlight.hud,pilotInput) :
      this.flight.assistApproach(pilotInput, this.circuit ? 76 : 22);
    const radialCombat=this.formation?.radialCombat && !this.landPlane;
    if(radialCombat)this.syncRadials();
    const damage=this.arena?.damage ?? this.formation?.duel?.surfaces[multiplayer.isHost?'lead':'rival'];
    const previousAttempt=this.deckFlight?.hud.attempt;
    const previousPhase=this.deckFlight?.hud.phase;
    const physHit = this.race?.held ? {terrainDamage:0,splashDamage:0} : (this.deckFlight ?? this.carrierLaunch ?? this.flight).step(dt, damage?.controls(controls)??controls, this.stats, weather, windAtCraft, waveH, waveN, -10);
    if(this.deckFlight && this.recoveryDeck && this.carrier){
      const h=this.deckFlight.hud;
      this.carrier.x=h.shipX;
      this.carrier.z=h.shipZ;
      this.recoveryDeck.update(h,this.flight.position,environmentTime,windAtCraft,weather.seaState);
      if(previousAttempt!==h.attempt){
        this.input.setFlaps(1);
        this.cameraRig.reset();
        this.contacts.begin(this.flight.position,this.flight.quaternion);
      }
      if(previousPhase!==h.phase && (h.phase==='arrest'||h.phase==='launch'))this.sound.playDeckGear(h.phase);
      if(previousPhase!=='ready' && h.phase==='ready')this.input.setFlaps(.5);
    }
    if(this.tasman && !this.config.tasmanArena){
      const {x,y,z}=this.flight.position;
      this.impactReason = Math.abs(x)>23900 || z< -39900 || z>23900 ? this.chartBoundary
        : physHit.terrainDamage>=100 ? (this.flight.grounded && this.flight.gearExtension < 1 ? 'Landing gear not locked down' : 'Hard ground impact')
        : this.landPlane && this.flight.telemetry.isOnWater ? 'Water impact'
        : this.tasman.contacts.check(this.flight.position,this.flight.quaternion,this.config.model ?? 'cessna');
      if(wasGrounded && !this.flight.grounded && this.flight.onRunway)this.climbCueUntil=this.simTime+5;
      if(!this.flight.grounded && this.flight.telemetry.altitudeMeters>10){this.hasFlown=true;this.landing='';}
      if(wasGrounded===false && this.hasFlown && this.flight.grounded && !this.impactReason && this.flight.onRunway){
        this.hasFlown=false;this.score+=500;this.landing='LANDED +500';
      }
    } else this.impactReason = this.contacts.check(this.flight.position, this.flight.quaternion, this.world,
      environmentTime, weather.seaState, this.entities.enemies,isFighter(this.config.model) && this.config.model!=='spitfire'?this.config.model:!!this.landPlane);
    if(this.tasman && this.config.tasmanArena){
      const {x,z}=this.flight.position;
      this.impactReason ||= Math.abs(x)>23900 || z< -39900 || z>23900 ? this.chartBoundary
        : this.tasman.contacts.check(this.flight.position,this.flight.quaternion,this.config.model??'catalina');
    }
    if(this.deckFlight)this.impactReason ||= this.deckFlight.impactReason ?? '';
    if(this.carrierLaunch)this.impactReason ||= this.carrierLaunch.impactReason ?? '';
    if((!this.tasman || this.config.tasmanArena) && this.landPlane && physHit.terrainDamage>=100)this.impactReason='Water impact';
    if (this.impactReason || physHit.splashDamage >= 25) {
      this.service.interrupt();
      if(this.race){this.recoverRacer();return;}
      if((this.wildfire || this.formation?.evacCoop) && multiplayer.isHost && multiplayer.inRoom &&
          multiplayer.players.some(p=>p.seat==='wingman')){
        // The host keeps running the shared simulation while the replacement
        // Catalina flies back from the tender. The mission clock never resets.
        const origin=this.world.tenderPosition,target=this.wildfire?.hud??this.evacuation!.hud;
        this.sound.playExplosion(true);
        this.postFX.triggerDamageFlash(.8);
        this.flight.reset(new THREE.Vector3(origin.x,145,origin.z),Math.atan2(origin.x-target.x,origin.z-target.z));
        this.flight.passengerKg=this.wildfire?.hud.litres??(this.formation?.evacCoop?.passengers??0)*75;
        this.input.resetControls();
        this.touch?.reset();
        this.cameraRig.reset();
        this.aircraft.hull=this.aircraft.maxHull;
        this.impactReason='';
        this.coopCrew.say('OPS','Replacement Catalina · Take over at the tender','warn','replacement',4);
        return;
      }
      if(this.tag){
        this.tag.crash(this.flight);
        this.aircraft.hull=this.aircraft.maxHull;
        this.impactReason='';
        return;
      }
      if(this.arena){
        this.arena.crash();
        this.showCrash();
        this.sound.playExplosion(true);
        this.postFX.triggerDamageFlash(.75);
        return;
      }
      if(this.formation?.duel)this.score=0;
      if(this.formation?.duel && multiplayer.mySeat==='wingman')
        multiplayer.sendGameEvent('duelCrash',{flightId:this.formation.joinedId},multiplayer.room?.hostId);
      this.impactReason ||= 'Hard water impact';
      this.aircraft.hull = 0;
      this.missionState = 'defeat';
      this.sound.playExplosion(true);
      this.postFX.triggerDamageFlash(1);
      this.recoverWing();
      this.emitHud(weather);
      return;
    }
    const totalImpact = physHit.terrainDamage + physHit.splashDamage;
    if (totalImpact > 0.2) {
      this.aircraft.hull = Math.max(1, this.aircraft.hull - totalImpact);
      this.checkBreach();
      if(this.tasman && physHit.splashDamage>=10)this.bilge?.breach();
      if (physHit.splashDamage > 2) this.cameraRig.addTrauma(0.38);
    }

    if(!this.logged && this.aircraft.hull>0 && !this.race?.held){
      const f=this.flight,p=f.position;
      const phase=this.deckFlight?.hud.phase;
      const stopped=phase==='service'||phase==='ready';
      const contact=stopped?'deck':this.deckFlight && (phase==='arrest'||phase==='bolter')?'taxi':
        f.grounded?f.onRunway&&!this.carrierLaunch&&!this.deckFlight?'runway':'taxi':
        f.telemetry.isOnWater?'water':'air';
      const ground=this.tasman?f.groundHeight??this.tasman.height(p.x,p.z)??-10:
        this.world.getIslandCollisionHeight(p.x,p.z);
      const disabled=f.leftEngineDamage>=100 && f.rightEngineDamage>=100 &&
        (!this.landPlane || this.config.model==='mitchell');
      this.service.sample(dt,{
        altitude:p.y+this.fieldDatum,clearance:p.y-Math.max(waveH,ground),speed:Math.hypot(f.velocity.x,f.velocity.z),
        contact,disabled,idle:!f.engineRunning||disabled||f.throttle<=.02,
        wing:damage?Math.max(damage.left,damage.right):0,storm:this.natureWeather?.field.localStorm??0
      });
    }

    if(this.landPlane){
      this.landPlane.sync(this.flight.position,this.flight.quaternion,dt,this.flight.throttle,this.flight.engineRunning,
        this.cameraRig.getMode()==='fpv',atmosphere.night,this.flight.telemetry.airspeedMs,this.flight.telemetry.altitudeMeters,this.flight.gearExtension,this.flight.telemetry,this.flight.engineControls?.pitch);
    } else this.aircraft.syncFromFlight(
      this.flight.position,
      this.flight.quaternion,
      this.flight.velocity,
      this.flight.throttle,
      this.flight.engineHeat,
      this.flight.telemetry,
      dt,
      waveH,
      this.buildCockpitRadarBlips,
      this.flight.engineControls?.pitch
    );

    // Arena respawns may switch to a cached airframe. Lights stay on
    // their original parent and inherit its visibility and disposal.
    const airframe=this.landPlane?.root??this.aircraft.exteriorGroup;
    const view=this.cameraRig.getMode();
    let lamps=this.positionLights.get(airframe);
    if (!lamps && atmosphere.night) {
      lamps=new PositionLights(airframe,this.config.model??'catalina');
      this.positionLights.set(airframe,lamps);
    }
    lamps?.update(atmosphere.night,view==='locked'||view==='chase',this.flight.engineRunning);

    // 2. Ops / Rescue Winch & Sea-Mine Defusal
    // Occupied seats stay neutral during packet gaps. AI may resume only on release.
    const crewSeats = multiplayer.playerId ? multiplayer.crewSeats(multiplayer.playerId) : undefined;
    const humanOps = crewSeats?.ops
      ? remoteInputs.ops?.input ?? {interact:false,repair:false,flare:false}
      : this.input.getOpsInput(localSeat(this.config.seats.ops));
    const opsInput = humanOps ?? this.crewAI.computeOpsInput(this.aircraft, this.entities.objectives, this.repairCooldown);
    if (this.input.isPilotInteractPressed()) opsInput.interact = true;
    const pilotRepair=this.input.isPilotRepairPressed();
    if(this.bilge){
      const f=this.flight,t=f.telemetry;
      // A wave trough can briefly unload the hull during an otherwise stable repair.
      this.wetGrace=t.isOnWater ? .35 : Math.max(0,this.wetGrace-dt);
      const wet=this.wetGrace>0 && f.position.y-waveH<3;
      this.bilge.step(dt,wet,Math.hypot(f.velocity.x,f.velocity.z)*1.94384,
        !t.isInverted && Math.abs(t.bankDeg)<28 && Math.abs(f.velocity.y)<=4,f.throttle<=.1,
        this.pumpRequested || pilotRepair || !!humanOps?.repair);
      this.pumpRequested=false;
      const flood=this.bilge.status;
      f.hullFlood=flood?.water??0;
      const pumping=flood?.phase==='pumping';
      if(pumping)this.discharge??=new BilgeDischarge(this.scene);
      this.discharge?.update(f.position,f.quaternion,environmentTime,pumping && wet,waveH,waveN);
      if(flood?.phase==='sunk'){
        this.startSinking();
        return;
      }
      if(this.hullDrill && (!flood || flood.phase==='sealed') && !wet && f.position.y>=55){
        this.missionState='victory';
        this.score=1000;
      }
    }

    if (!this.arena && !this.config.duel && (pilotRepair || opsInput.repair) && this.repairCooldown <= 0 && this.aircraft.hull < this.aircraft.maxHull) {
      this.aircraft.hull = Math.min(this.aircraft.maxHull, this.aircraft.hull + this.aircraft.maxHull * 0.28);
      this.repairCooldown = 12;
      this.coopCrew.onRepair();
    }

    const synergy = this.coopCrew.getSynergy();
    const winchState = this.winchSystem.update(dt, {
      gradeLanding: this.evacuation?.canGradeLanding,
      position: this.flight.position,
      velocity: this.flight.velocity,
      quaternion: this.flight.quaternion,
      isOnWater: this.flight.telemetry.isOnWater,
      airspeedKnots: this.flight.telemetry.airspeedKnots,
      verticalSpeedMs: this.flight.telemetry.verticalSpeedMs,
      altitudeMeters: this.flight.telemetry.altitudeMeters,
      bankDeg: this.flight.telemetry.bankDeg,
      gForce: this.flight.telemetry.gForce,
      interact: opsInput.interact,
      winchSpeed: this.stats.winchSpeed,
      opsRateScale: synergy.opsRateScale,
      windVector: windAtCraft,
      waveHeight: waveH,
      objectives: this.evacuation ? [] : this.entities.objectives,
      tenderPosition: this.tasman || this.evacuation ? undefined : this.world.tenderPosition,
      extractionReady,
      time: this.simTime,
    });

    const mineState = this.mineDefusal.update(dt, {
      position: this.flight.position,
      quaternion: this.flight.quaternion,
      altitudeMeters: this.flight.telemetry.altitudeMeters,
      interact: opsInput.interact,
      defuseSpeed: this.stats.defuseSpeed,
      opsRateScale: synergy.opsRateScale,
      objectives: this.entities.objectives,
      time: this.simTime,
    });

    if (winchState.active) {
      this.opsActionProgress = winchState.progress;
      this.opsActionLabel = winchState.mode === 'water_rescue' ? 'WATER HOIST RESCUE' : 'AIR WINCH RESCUE';
      this.opsStatusText = winchState.statusText;
    } else if (mineState.active) {
      this.opsActionProgress = mineState.progress;
      this.opsActionLabel = `MINE DEFUSAL: ${mineState.stageLabel}`;
      this.opsStatusText = mineState.statusText;
    } else {
      this.opsActionProgress = 0;
      this.opsActionLabel = '';
      this.opsStatusText =
        winchState.landingGradeTimer > 0 && winchState.lastLandingGrade
          ? winchState.lastLandingGrade
          : this.repairCooldown > 0
          ? `REPAIR CD ${Math.ceil(this.repairCooldown)}s`
          : winchState.statusText !== 'STANDBY'
          ? winchState.statusText
          : mineState.statusText;
    }

    // 3. AAA 4-Station Camera Rig update BEFORE projecting gunner aim
    const inspecting=this.glance.update(!this.vr.active && this.cameraRig.getMode()==='fpv' && this.canResume() &&
      !this.crashReplay && !this.breakup && !this.arena?.state.winner );
    // A local Catalina gun uses the camera ray. Restore that ray immediately on release.
    if(this.inspecting && !inspecting)this.cameraRig.recentrePilot();
    this.inspecting=inspecting;
    const freeLook = this.input.getFreeLook();
    const twin=this.landPlane instanceof Mitchell;
    const trainer=this.config.model==='cessna';
    const localGunner = localSeat(this.config.seats.gunner);
    this.waistBlocked=false;
    const wasAtWaist=this.waistActive;
    this.waistActive=view==='blister_gunner' && !this.landPlane && !crewSeats?.gunner && (!this.tasman || !!this.arena);
    if(wasAtWaist && !this.waistActive)this.aircraft.setWaistAim(null);
    const touchWaist=this.touchWaist=this.waistActive && this.showTouch && localGunner.control!=='gamepad';
    this.waistTouch.setActive(touchWaist);
    const localAim = crewSeats?.gunner || (this.tasman && !this.arena) ? null : this.input.getGunnerInput(
      (this.waistActive || this.activeKeyboardRole==='gunner') && localGunner.control==='ai'
        ? {...localGunner,control:'keyboard'} : localGunner);
    const modeForPeek=this.cameraRig.getMode();
    this.peeking=!this.vr.active && !inspecting && (modeForPeek==='chase' || modeForPeek==='locked' || modeForPeek==='fpv') &&
      (this.pointerRear || this.input.rearPeekHeld());
    this.cameraRig.update(this.camera, dt, {
      peekBehind:this.peeking,
      terrain: this.tasman,
      position: this.flight.position,
      quaternion: this.flight.quaternion,
      speed: this.flight.telemetry.airspeedMs,
      cruiseSpeed: this.stats.cruiseSpeed,
      maxSpeed: this.stats.maxSpeed,
      gForce: this.flight.telemetry.gForce,
      altitudeMeters: this.flight.telemetry.altitudeMeters,
      verticalSpeedMs: this.flight.telemetry.verticalSpeedMs,
      isOnWater: this.flight.telemetry.isOnWater,
      isStalling: this.flight.telemetry.isStalling,
      stallMargin: this.flight.telemetry.stallMargin,
      turbulence: weather.turbulence,
      aimX: touchWaist ? this.waistTouch.x : localAim?.aimX ?? this.lastAimX,
      aimY: touchWaist ? this.waistTouch.y : localAim?.aimY ?? this.lastAimY,
      freeLookX: inspecting ? (!this.landPlane ? .124 : twin ? .146 : trainer ? .118 : 0) : freeLook.x,
      freeLookY: inspecting ? (!this.landPlane ? -.501 : twin ? -.34 : trainer ? -.36 : -.418) : freeLook.y,
      winchTarget: winchState.active ? winchState.basketPos : null,
      winchExtension: winchState.cableExtension01,
    });

    if(this.tasman && !this.config.tasmanArena){
      const f=this.flight;
      if(this.formation?.alpineFlight){
        const lead=this.formation.update(dt,f,this.aircraft.hull/this.aircraft.maxHull,this.entities);
        if(lead && lead.mission.state!=='playing' && this.aircraft.hull>0){
          this.missionState=lead.mission.state;
          if(lead.mission.state==='defeat')this.impactReason='Lead flight ended';
        }
      }
      if(this.fjord){
        const visibility=THREE.MathUtils.clamp((.00062-weather.visibilityFog)/.00036,0,1);
        const state=multiplayer.mySeat==='wingman'?this.fjord.snapshot():
          this.fjord.update(dt,[this.alpinePilot(),...this.formation?.pursuitPilots()??[]],visibility);
        this.fjordScene?.update(dt,state,f.position,waveAt);
        this.score=state.score;
        if(state.phase==='safe'||state.phase==='lost'){
          this.missionState=state.phase==='safe'?'victory':'defeat';
          this.impactReason=state.reason==='tagged'?'Fighter lock':state.reason==='timeout'?'Time expired':'';
          this.sound.stopContinuous();
        }
      }
      if(this.alpine){
        const state=multiplayer.mySeat==='wingman'?this.alpine.snapshot():
          this.alpine.update(dt,[this.alpinePilot(),...this.formation?.rescuePilots(this.tasman.height)??[]]);
        const site=alpineRoutes[state.routeIndex].raft;
        this.alpineScene?.update(dt,environmentTime,state.phase,
          this.world.getWaveHeight(site.x,site.z,environmentTime,weather.seaState));
        this.score=state.score;
        if(state.phase==='saved' || state.phase==='lost'){
          this.missionState=state.phase==='saved'?'victory':'defeat';
          this.sound.stopContinuous();
        }
      }
      const rescue=this.tasmanFlight;
      if(rescue?.order){
        rescue.fly(dt,f,this.aircraft.hull/this.aircraft.maxHull,this.world.getWaveHeight(rescue.x,rescue.z,environmentTime,weather.seaState),this.input.approachAssist,this.input.keyLabel('assist'));
        const phase=rescue.order.status.phase;
        if(rescue.finished){
          rescue.dispose();
          this.missionState=phase==='saved'?'victory':'defeat';
          this.score=phase==='saved'?1000:0;
          this.sound.stopContinuous();
        }
      }
      this.gearContact?.update(this.config.model??'cessna',f.position,f.quaternion,f.gearExtension);
      this.tasman.update(atmosphere.night,weather.windX,weather.windZ,environmentTime,this.flight.position,weather.cloudCover,waveAt);
      this.world.update(environmentTime,dt,false,f.position,f.quaternion,f.telemetry.isOnWater,weather,this.config.model);
      this.postFX.updateEffects(dt,f.telemetry.gForce,weather.rainIntensity,this.simTime);
      if(f.engineRunning && this.missionState==='playing') this.sound.updateContinuous(f.throttle,f.telemetry.isOnWater,f.telemetry.airspeedMs/this.stats.maxSpeed,0,false,f.telemetry.isStalling,weather.rainIntensity,f.telemetry.gForce,f.leftEngineDamage,f.rightEngineDamage,f.preStall,f.engineControls?.pitch);
      else this.sound.stopContinuous();
      this.emitHud(weather);
      return;
    }

    // 4. Gunner Input (Remote LAN > Local Human > AI Crewmate Backfill, plus Pilot Joystick Trigger!)
    const armed=gunsEnabled(this.config);
    const touchFire=this.wildfire ? this.touch?.trigger(true,'Drop') : this.touch?.trigger(armed && (!crewSeats?.gunner || this.crewCamera.bomber) && localGunner.control!=='gamepad');
    const forwardFire=touchFire || this.input.isPilotTriggerPressed() ||
      (localGunner.control==='ai' && this.input.pilotFireKey());
    const humanGunner = crewSeats?.gunner
      ? remoteInputs.gunner?.input ?? {aimX:this.lastAimX,aimY:this.lastAimY,fire:false,altFire:false}
      : localAim;
    const remoteRay=remoteInputs.gunner && this.crewCamera.aim(remoteInputs.gunner.playerId,remoteInputs.gunner.input.aimX,remoteInputs.gunner.input.aimY,this.flight.position,this.flight.quaternion,!!this.landPlane && !this.crewCamera.bomber);
    let fireDir: THREE.Vector3 | null = null;
    let wantsFire = false;

    if(!armed){
      this.lastAimX=this.lastAimY=0;
    } else if(this.landPlane){
      this.lastAimX=this.lastAimY=0;
      fireDir=this.flight.getForwardVector();
      const sight=this.projectToScreen(this.flight.position.clone().addScaledVector(fireDir,250));
      this.reticleNormX=sight.inFront?sight.x:-1;
      this.reticleNormY=sight.inFront?sight.y:-1;
      wantsFire=!!forwardFire || this.input.pilotFireKey() || (!!humanGunner?.fire && !remoteRay?.blocked && !(this.crewCamera.bomber && crewSeats?.gunner));
      if(this.landPlane instanceof Mitchell && this.formation){
        const turret=this.formation.turret;
        turret.firing=false;
        if(crewSeats?.gunner && humanGunner){
          const q=this.flight.quaternion;
          // Controls-only clients use the same forward field of view as the camera.
          const dir=remoteRay?.direction ?? new THREE.Vector3(humanGunner.aimX*1.292,humanGunner.aimY*.727,-1).normalize().applyQuaternion(q);
          const body=dir.clone().applyQuaternion(q.clone().invert());
          turret.yaw=Math.atan2(body.x,-body.z);
          turret.pitch=Math.max(0,Math.asin(THREE.MathUtils.clamp(body.y,-1,1)));
          if(humanGunner.fire && !remoteRay?.blocked && body.y>=-.001 && this.simTime>=this.dorsalReady){
            this.dorsalReady=this.simTime+.125;
            turret.firing=true;
            const origin=new THREE.Vector3(0,1.63,-1.3).applyQuaternion(q).add(this.flight.position).addScaledVector(dir,1.56);
            this.entities.spawnPlayerProjectile(origin,dir,250,14,0,true);
            this.formation.fire(origin,dir,250,1,true);
            multiplayer.sendGameEvent('stationBurst',{yaw:turret.yaw,pitch:turret.pitch},crewSeats.gunner);
            this.sound.playGunshot(false);
          }
        }else turret.yaw=turret.pitch=0;
        this.landPlane.aim(turret.yaw,turret.pitch);
      }
    } else if(this.waistActive){
      // In this seat the trigger belongs to the waist guns. The touch
      // trigger is a button, so its screen position must not steer the guns.
      this.lastAimX=touchWaist?this.waistTouch.x:localAim?.aimX??0;
      this.lastAimY=touchWaist?this.waistTouch.y:localAim?.aimY??0;
      this.reticleNormX=THREE.MathUtils.clamp(.5+.5*this.lastAimX,.05,.95);
      this.reticleNormY=THREE.MathUtils.clamp(.5-.5*this.lastAimY,.05,.95);
      this.waist.update(this.camera,this.flight.position,this.flight.quaternion,this.reticleNormX,this.reticleNormY);
      this.waistBlocked=this.waist.blocked;
      this.aircraft.setWaistAim(this.waist.local);
      if(!this.waistBlocked)fireDir=this.waist.direction;
      wantsFire=!this.waistBlocked && (!!forwardFire || !!localAim?.fire || this.input.pilotFireKey());
    } else if(!crewSeats?.gunner && localGunner.control!=='gamepad' &&
        (forwardFire || (this.showTouch && localGunner.control==='keyboard'))){
      // A pilot can steer and fire with opposite thumbs. Project the bore at 250 m.
      this.lastAimX=this.lastAimY=0;
      fireDir=this.flight.getForwardVector();
      const sight=this.projectToScreen(this.flight.position.clone().addScaledVector(fireDir,250));
      this.reticleNormX=sight.inFront?sight.x:-1;
      this.reticleNormY=sight.inFront?sight.y:-1;
      wantsFire=!!forwardFire || this.input.pilotFireKey();
    } else if (humanGunner) {
      this.lastAimX = humanGunner.aimX;
      this.lastAimY = humanGunner.aimY;
      this.reticleNormX = THREE.MathUtils.clamp((humanGunner.aimX + 1) * 0.5, 0.05, 0.95);
      this.reticleNormY = THREE.MathUtils.clamp((1 - humanGunner.aimY) * 0.5, 0.05, 0.95);
      wantsFire = humanGunner.fire && !remoteRay?.blocked && (!inspecting || !!remoteRay);
      if(remoteRay){
        fireDir=remoteRay.direction;
        const sight=this.projectToScreen(remoteRay.origin.clone().addScaledVector(fireDir,250));
        this.reticleNormX=sight.inFront?sight.x:-1;
        this.reticleNormY=sight.inFront?sight.y:-1;
      }else if(wantsFire && this.fireCooldown<=0){
        const muzzle=this.flight.position.clone().addScaledVector(this.flight.getForwardVector(),4.5);
        fireDir=sightDirection(this.camera,muzzle,this.reticleNormX,this.reticleNormY);
      }
    } else {
      const aiGun = this.crewAI.computeGunnerAimAndFire(
        this.aircraft,
        this.entities.enemies,
        this.stats,
        this.camera
      );
      this.lastAimX = aiGun.input.aimX;
      this.lastAimY = aiGun.input.aimY;
      this.reticleNormX = THREE.MathUtils.clamp((aiGun.input.aimX + 1) * 0.5, 0.1, 0.9);
      this.reticleNormY = THREE.MathUtils.clamp((1 - aiGun.input.aimY) * 0.5, 0.1, 0.9);
      wantsFire = aiGun.input.fire;
      fireDir = aiGun.worldTargetDir ?? null;
    }

    if(this.arena?.own?.deckProtected)wantsFire=false;
    if (wantsFire && fireDir && this.fireCooldown <= 0) {
      const spread = (this.landPlane?.root ? .004 : 0.012) * synergy.turretDispersionScale;
      fireDir.x += (Math.random() - 0.5) * spread;
      fireDir.y += (Math.random() - 0.5) * spread;
      fireDir.z += (Math.random() - 0.5) * spread;
      fireDir.normalize();

      let muzzlePos:THREE.Vector3;
      if(this.landPlane){
        const model=this.config.model;
        const ports=fighters[isFighter(model)?model:'spitfire'].ports;
        const [x,y,z]=ports[Math.floor(this.gunPort/2)];
        muzzlePos=new THREE.Vector3(this.gunPort%2?x:-x,y,z).applyQuaternion(this.flight.quaternion);
        this.gunPort=(this.gunPort+1)%(2*ports.length);
        // Multiple gun banks converge on the HUD sight.
        fireDir.multiplyScalar(250).sub(muzzlePos).normalize();
        muzzlePos.add(this.flight.position);
      }else if(this.waistActive)muzzlePos=this.waist.muzzle.clone();
      else muzzlePos=remoteRay?.origin ?? this.flight.position.clone().addScaledVector(this.flight.getForwardVector(),4.5);
      this.entities.spawnPlayerProjectile(
        muzzlePos,
        fireDir,
        this.stats.bulletSpeed,
        this.stats.bulletDamage,
        this.stats.splashRadius,false,false,undefined,this.waistActive
      );
      const gun=this.arena?.own?.weapon??this.config.loadout.turret;
      this.cameraRig.addRecoil(gun==='fifty_cal' ? .05 : .11);
      this.sound.playGunshot(gun!=='fifty_cal',gun==='heavy');
      this.fireCooldown = nextGunCooldown(this.fireCooldown,this.stats.fireRate);
    }

    // 5. Co-Op Crew Synergy, Radio Chatter & 3-Act Mission Director
    const fwd = this.flight.getForwardVector();
    this.coopCrew.update(dt, {
      time: this.simTime,
      pos: this.flight.position,
      forwardX: fwd.x,
      forwardZ: fwd.z,
      bankDeg: this.flight.telemetry.bankDeg,
      gForce: this.flight.telemetry.gForce,
      isStalling: this.flight.telemetry.isStalling,
      isOnWater: this.flight.telemetry.isOnWater,
      verticalSpeedMs: this.flight.telemetry.verticalSpeedMs,
      hullRatio: this.aircraft.hull / this.aircraft.maxHull,
      maxHull: this.aircraft.maxHull,
      gunnerFiring: wantsFire,
      opsWinching: winchState.active,
      opsDefusing: mineState.active,
      opsRepairing: opsInput.repair,
      bandits: this.entities.enemies.map((e) => ({
        id: e.id,
        kind: e.kind,
        x: e.position.x,
        y: e.position.y,
        z: e.position.z,
      })),
      objectives: this.entities.objectives
        .filter((o): o is typeof o & { type: 'rescue' | 'mine' } => o.type === 'rescue' || o.type === 'mine')
        .map((o) => ({
          id: o.id,
          type: o.type,
          x: o.position.x,
          y: o.position.y,
          z: o.position.z,
          completed: o.completed,
        })),
    });

    const dmgCtrl = this.coopCrew.getDamageControlState();
    if (dmgCtrl.engineFire) {
      this.aircraft.hull = Math.max(1, this.aircraft.hull - dmgCtrl.fireDamagePerSec * dt);
    }

    if (!this.config.sortie && !this.evacuation) this.director.update(dt, {
      time: this.simTime,
      pos: this.flight.position,
      home: this.world.tenderPosition,
      rescued,
      totalRescues: this.config.rescueCount,
      defused,
      totalMines: this.config.mineCount,
      enemiesDestroyed: this.enemiesDestroyed,
      totalEnemies: this.totalEnemies,
      hullRatio: this.aircraft.hull / this.aircraft.maxHull,
      difficulty: this.config.difficulty,
      weather: this.config.conditions?.weather ?? this.config.weather,
      enemies: this.entities.enemies.map((e) => ({
        id: e.id,
        x: e.position.x,
        y: e.position.y,
        z: e.position.z,
      })),
    });

    for (const ev of this.director.consumeEvents()) {
      if(ev.type==='spawn_reinforcements'){
        const count=this.entities.reinforce(ev.wave,ev.fighters,ev.gunboats,this.flight.position);
        this.totalEnemies+=count;
        if(count){
          this.waveNotice=count===1?'1 reinforcement inbound':count+' reinforcements inbound';
          this.waveUntil=this.simTime+7;
        }
      }else if(ev.type==='weather_shift' && !this.config.rescueRun &&
               (this.config.conditions?.weather??this.config.weather)==='dynamic'){
        this.weatherSystem.setPreset(ev.to);
      }else if (ev.type === 'flak_burst') {
        this.entities.spawnFlakBurst(new THREE.Vector3(ev.x, ev.y, ev.z));
        if (ev.hit && ev.targetId) {
          const tEnemy = this.entities.enemies.find((e) => e.id === ev.targetId);
          if (tEnemy) {
            tEnemy.hp -= ev.damage;
            this.enemyAI.notifyDamaged(tEnemy.id, this.world.tenderPosition);
          }
        }
      }
    }

    // Extraction check near Seaplane Tender
    if (extractionReady && !this.config.sortie && !this.evacuation) {
      const distTender = Math.hypot(
        this.flight.position.x - this.world.tenderPosition.x,
        this.flight.position.z - this.world.tenderPosition.z
      );
      if (distTender < this.world.tenderRadius && this.flight.position.y < 65) {
        this.missionState = 'victory';
        this.score += 1000;
      }
    }

    this.tasman?.update(atmosphere.night,weather.windX,weather.windZ,environmentTime,this.flight.position,weather.cloudCover,waveAt);
    // 6. Update World, Enemies & VFX
    if(this.natureFlight instanceof NatureMission)
      this.natureFlight.waves(environmentTime,weather.seaState,weather.windX,weather.windZ,this.world.daylight);
    this.world.update(
      environmentTime,
      dt,
      extractionReady,
      this.flight.position,
      this.flight.quaternion,
      this.flight.telemetry.isOnWater,
      weather,
      this.config.model
    );

    const shared = this.formation?.update(dt,this.flight,this.aircraft.hull/this.aircraft.maxHull,this.entities);
    if(!this.config.volcano && !this.config.nature && this.formation?.leadContact)this.friendlyContact();
    if(this.bombs){
      const switchHeld=this.input.ordnancePressed();
      if(switchHeld && !this.ordnanceHeld)this.toggleOrdnance();
      this.ordnanceHeld=switchHeld;
      this.torpedoes?.step(dt,this.world,this.entities,environmentTime,weather.seaState,multiplayer.mySeat!=='wingman',()=>this.sound.playExplosion(true));
      const held=this.input.dropBombPressed() || !!(this.crewCamera.bomber && crewSeats?.ops && remoteInputs.ops?.input.interact);
      if(held && !this.bombHeld)this.dropBomb();
      this.bombHeld=held;
      this.bombs.step(dt,this.world,this.entities,environmentTime,weather.seaState,multiplayer.mySeat!=='wingman',()=>this.sound.playExplosion(true));
    }
    this.entities.coastalAuthority=multiplayer.mySeat!=='wingman';
    this.entities.update(
      dt,
      environmentTime,
      this.flight.position,
      this.flight.velocity,
      this.config.difficulty,
      dmg=>{
        if(this.formation?.duel)this.formation.duel.queueShot('lead',dmg);
        else this.enemyDamage(dmg);
      },
      (enemy) => {
        this.enemiesDestroyed++;
        this.score += Math.round(250 * this.coopCrew.getSynergy().scoreMultiplier);
        this.enemyAI.unregisterEnemy(enemy.id);
        this.cameraRig.addTrauma(0.45);
        this.sound.playExplosion(true);
        this.coopCrew.onBanditSplash(enemy.kind);
      },
      weather,
      shared ? {enemies:shared.enemies} : undefined,
      shared ? undefined : this.formation?.escorts
    );

    if(this.depot && this.world.coastalDefence){
      const hp=this.world.coastalDefence.state.fuelHp??100;
      this.depot.update(dt,hp);
      if(!hp && this.depotHp>0){
        this.entities.spawnExplosion(this.tanks,0xff9229,40,24);
        this.sound.playExplosion(true);
        this.coopCrew.say('OPS','Fuel depot destroyed. No more fighters can launch.', 'info','depot_down',5);
      }
      this.depotHp=hp;
    }
    if(this.station && this.world.coastalDefence){
      const {radarSite}=this.world.coastalDefence;
      const hp=this.world.coastalDefence.state.radarHp;
      this.station.sync(dt,hp,this.flight.position);
      if(!hp && this.stationHealth>0){
        this.radarNoticeUntil=this.simTime+4;
        const base=new THREE.Vector3(radarSite.x,radarSite.y+4,radarSite.z);
        this.entities.spawnExplosion(base,0xff8329,30,16);
        this.sound.playExplosion(true);
        this.coopCrew.say('OPS',this.config.coastalStrike?'Shore gun silenced! Gunboats on visual range only.':'Radar offline! Gunboats on visual range only.', 'info','radar_down',5);
      }
      this.stationHealth=hp;
      if(hp<60 && (this.stationSmoke-=dt)<=0){
        const base=new THREE.Vector3(radarSite.x,radarSite.y+4,radarSite.z);
        this.stationSmoke=hp ? .44 : .22;
        this.entities.spawnSoftSmoke(base,0x28272a,6,25,4,.68);
      }
    }
    if(this.formation?.breakwater && multiplayer.mySeat!=='wingman' && this.aircraft.hull>0){
      const op=this.formation.breakwater;
      const previous=op.state.stage;
      const dispatched=op.state.scrambled;
      this.score+=this.formation.advancePatrol(this.simTime,this.entities);
      if(op.state.scrambled>dispatched){
        this.entities.scramblePatrol(op.state.scrambled);
        this.coopCrew.say('OPS',dispatched?'Two more fighters inbound!':
          op.state.blackout?'Fighters inbound! Hit the fuel tanks to stop reinforcements.':
          op.state.radarHp?'Fighters inbound! Knock out the radar to stop reinforcements.':'Two fighters inbound! Radar down, no reinforcements.',
          'warn','patrol_scramble',5);
      }
      if(previous!==op.state.stage && op.state.stage==='complete')this.missionState='victory';
    }
    const patrol=this.formation?.breakwater;
    if(patrol)this.totalEnemies=this.config.enemyGunboats+patrol.state.scrambled;
    const duel=this.formation?.duel;
    if(duel){
      const lead=multiplayer.isHost;
      if(lead)duel.resolveShots();
      const remaining=lead?duel.lead:duel.rival;
      const opponent=lead?duel.rival:duel.lead;
      const nextHull=this.aircraft.maxHull*remaining/100;
      if(nextHull<this.aircraft.hull-.001)this.enemyDamage(this.aircraft.hull-nextHull);
      this.aircraft.hull=nextHull;
      const resolved=lead?duel.over:shared && shared.mission.state!=='playing';
      if(resolved){
        const won=!duel.draw && (lead?remaining>0:shared?.mission.state==='defeat');
        this.missionState=won?'victory':'defeat';
        this.score=won?1000:0;
      }else this.score=Math.round(100-opponent);
    }else if(shared && !this.config.nature){
      this.score=shared.mission.score;
      this.enemiesDestroyed=shared.mission.enemiesDestroyed;
      if(this.aircraft.hull>0 && !this.formation?.evacCoop)this.missionState=shared.mission.state;
    } else if (!this.arena && this.config.sortie === 'dogfight' && !this.entities.enemies.length && this.aircraft.hull > 0) {
      this.missionState = 'victory';
      this.score += 1000;
    }

    // Resolve repairs and authoritative duel shots before audio and the next pose.
    if(radialCombat){
      this.syncRadials();
      if(this.aircraft.hull>0)this.radialSmoke.update(dt,this.flight,this.entities);
    }
    // Only arena and duel simulations report actual wing and tail hits.
    // Read current damage each frame so a full or partial repair also shows.
    if(damage)this.scars?.update(damage.left,damage.right,damage.tail);

    if(this.deckFlight && this.missionState==='playing' && this.aircraft.hull>0){
      const h=this.deckFlight.hud;
      this.score=h.score;
      if(h.phase==='success')this.missionState='victory';
      if(h.phase==='failed')this.missionState='defeat';
    }
    if (this.circuit) {
      const points = this.circuit.advance(this.flight.position,this.simTime,this.flight.quaternion,this.input.approachAssist,this.config.conditions);
      if (points) {
        this.score += points;
        if (this.circuit.index === this.circuit.gates.length) this.missionState = 'victory';
      }
    }

    if(this.config.nature && this.missionState==='playing' && this.aircraft.hull>0){
      this.stepNature(dt,windAtCraft,!!(forwardFire || this.input.pilotFireKey() || this.input.dropBombPressed()),waveAt);
    }
    if(this.evacuation && this.missionState==='playing' && this.aircraft.hull>0)this.updateEvacuation(dt);

    // 7. Audio & Cinematic PostFX updates
    const wetness = Math.max(weather.rainIntensity, this.flight.telemetry.isOnWater ? 0.55 : 0);
    this.postFX.updateEffects(dt, this.flight.telemetry.gForce, wetness, this.simTime);
    this.sound.setEngineFire(!!this.arena?.own?.fire);
    this.sound.updateContinuous(
      this.flight.throttle,
      this.flight.telemetry.isOnWater,
      this.flight.telemetry.airspeedMs / this.stats.maxSpeed,
      this.opsActionProgress,
      this.opsActionProgress > 0.01,
      this.flight.telemetry.isStalling,
      weather.rainIntensity,
      this.flight.telemetry.gForce,
      this.flight.leftEngineDamage,
      this.flight.rightEngineDamage,
      this.flight.preStall,
      this.flight.engineControls?.pitch
    );

    this.emitHud(weather);
  }

  private readonly buildCockpitRadarBlips=(): CockpitRadarBlip[]=>{
    const range = 950;
    const hdg = this.flight.getHeadingRad();
    const cos = Math.cos(hdg);
    const sin = Math.sin(hdg);
    const blips: CockpitRadarBlip[] = [];

    const pushBlip = (wx: number, wz: number, kind: CockpitRadarBlip['kind'], radius?: number) => {
      const dx = wx - this.flight.position.x;
      const dz = wz - this.flight.position.z;
      const nx = (dx * cos - dz * sin) / range;
      const nz = (dx * sin + dz * cos) / range;
      if (nx * nx + nz * nz <= 1.15) {
        blips.push({ nx, nz, kind, radius: radius ? radius / range : undefined });
      }
    };

    for (const isl of this.world.islands) pushBlip(isl.x, isl.z, 'island', isl.radius);
    for (const obj of this.entities.objectives) {
      if (!obj.completed) pushBlip(obj.position.x, obj.position.z, obj.type);
    }
    if(!this.tasman) pushBlip(this.world.tenderPosition.x, this.world.tenderPosition.z, 'extract');
    for (const en of this.entities.enemies) pushBlip(en.position.x, en.position.z, 'enemy');
    return blips;
  };

  private canMark(){
    return this.canResume() && !this.paused && !this.config.sortie && !this.evacuation && !this.arena && this.aircraft.hull>0;
  }

  private markContact(role:CrewRole,remoteId?:string){
    if(!this.canMark())return;
    const position=this.flight.position;
    const contacts=this.entities.objectives.filter(o=>!o.completed).map(o=>({position:o.position,label:o.label}));
    const home={position:this.world.tenderPosition,label:'Tender'};
    let spot;
    if(role==='ops'){
      spot=contacts.sort((a,b)=>position.distanceToSquared(a.position)-position.distanceToSquared(b.position))[0]??home;
    }else{
      contacts.push(home);
      for(const e of this.entities.enemies)if(e.hp>0)contacts.push({position:e.position,label:e.kind==='gunboat'?'Gunboat':'Fighter'});
      if(remoteId){
        const input=multiplayer.getLatestRemoteInputs().gunner?.input;
        const ray=this.crewCamera.aim(remoteId,input?.aimX??0,input?.aimY??0,position,this.flight.quaternion);
        spot=pickSpot(contacts,ray.origin,ray.direction);
      }else{
        const aim=role==='gunner'||this.waistActive;
        const dir=aim?sightDirection(this.camera,this.camera.position,this.reticleNormX,this.reticleNormY):this.camera.getWorldDirection(new THREE.Vector3());
        spot=pickSpot(contacts,this.camera.position,dir);
      }
    }
    this.coopCrew.triggerPing(spot.position,spot.label,role);
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; inFront: boolean } {
    const p = worldPos.clone().project(this.camera);
    return {
      x: (p.x + 1) * 0.5,
      y: (1 - p.y) * 0.5,
      inFront: p.z >= -1 && p.z <= 1,
    };
  }

  private computeBearingDeg(targetX: number, targetZ: number): number {
    const dx = targetX - this.flight.position.x;
    const dz = targetZ - this.flight.position.z;
    const rad = Math.atan2(dx, -dz);
    return ((rad * 180) / Math.PI + 360) % 360;
  }

  private fieldStatus(){
    const f=this.flight, mins=Math.floor((this.sharedSky??this.weatherSystem).hour*60);
    const model=this.config.model==='cessna'?'C172':isFighter(this.config.model)?fighters[this.config.model].label.toUpperCase():'PBY';
    const clock=String(Math.floor(mins/60)).padStart(2,'0')+':'+String(mins%60).padStart(2,'0');
    const [destination,x,z]=this.flightLandmarks[this.destination];
    const rotation=rotationSpeedMs[this.config.model??'cessna'];
    const takeoff=f.telemetry.airspeedMs>=rotation?(this.showTouch?'ROTATE':this.input.keyLabel('pitchUp')+' ROTATE')+' / 10° NOSE UP':
      (this.showTouch?'POWER':this.input.keyLabel('throttleUp')+' POWER')+' / ROTATE AT '+Math.ceil(rotation*1.94384)+' KT';
    const hint=this.fjord?this.fjord.view(this.alpinePilot()).hint:!f.engineRunning?'ENGINE OFF / '+this.input.keyLabel('engine')+' TO START':this.parkingBrake?'PARKING BRAKE / '+this.input.keyLabel('parking')+' TO RELEASE':
      f.grounded?this.landing?this.landing+' / X BRAKE':this.braking?'BRAKING':(this.config.milford?'RWY 29':this.config.wanaka?'RWY 11':this.config.queenstown?'RWY 05':'RWY 02')+' / '+takeoff:
      this.simTime<this.climbCueUntil?'EASE TO 10° NOSE UP / BUILD SPEED':
      f.gearState && f.gearState!=='DOWN' && f.telemetry.altitudeMeters<75 && f.velocity.y < -1 ? 'CHECK LANDING GEAR' :
      (this.config.milford && !this.destination && milfordFinal(f.position,f.velocity)) ||
      (this.config.wanaka && !this.destination && wanakaFinal(f.position,f.velocity)) ||
      (this.config.queenstown && !this.destination && queenstownFinal(f.position,f.velocity)) ||
      destination+'  '+(Math.hypot(f.position.x-x,f.position.z-z)/1000).toFixed(1)+' KM / '+Math.round(this.computeBearingDeg(x,z))+String.fromCharCode(176)+'  /  '+Math.round(f.velocity.y)+' M/S';
    return {model,clock,hint,milford:this.config.milford,wanaka:this.config.wanaka,queenstown:this.config.queenstown,asl:this.fieldDatum || this.config.milford?Math.round(f.position.y+this.fieldDatum):undefined,gear:f.gearState,destination:this.destination,grounded:f.grounded,brake:f.wheelBrake,running:f.engineRunning};
  }

  private emitHud(weather: ReturnType<WeatherSystem['getState']>): void {
    const rescued = this.evacuation?.hud.aboard ?? this.entities.objectives.filter((o) => o.type === 'rescue' && o.completed).length;
    const defused = this.entities.objectives.filter((o) => o.type === 'mine' && o.completed).length;
    const extractionReady = this.evacuation ? this.evacuation.hud.phase==='extract' : !this.config.sortie && rescued >= this.config.rescueCount && defused >= this.config.mineCount;

    const objectives: ObjectiveMarker[] = this.entities.objectives.map((o) => {
      const proj = this.projectToScreen(o.position.clone().add(new THREE.Vector3(0, 6, 0)));
      return {
        id: o.id,
        type: o.type,
        label: o.label,
        x: o.position.x,
        y: o.position.y,
        z: o.position.z,
        progress: o.progress,
        completed: o.completed,
        distance: this.flight.position.distanceTo(o.position),
        bearingDeg: this.computeBearingDeg(o.position.x, o.position.z),
        screenX: proj.x,
        screenY: proj.y,
        inFront: proj.inFront,
      };
    });

    const tenderProj = this.projectToScreen(this.world.tenderPosition.clone().add(new THREE.Vector3(0, 22, 0)));
    if(!this.tasman) objectives.push({
      id: 'extract-tender',
      type: 'extract',
      label: extractionReady ? 'EXTRACT: TENDER' : 'HOME TENDER',
      x: this.world.tenderPosition.x,
      y: 12,
      z: this.world.tenderPosition.z,
      progress: 0,
      completed: false,
      distance: this.flight.position.distanceTo(this.world.tenderPosition),
      bearingDeg: this.computeBearingDeg(this.world.tenderPosition.x, this.world.tenderPosition.z),
      screenX: tenderProj.x,
      screenY: tenderProj.y,
      inFront: tenderProj.inFront,
    });

    const gunOrigin=this.waistActive ? this.waist.pivot : this.flight.position.clone().addScaledVector(this.flight.getForwardVector(),4.5);
    const impact=this.bombs?seaImpact(this.flight.position,this.flight.velocity):undefined;
    const seconds=impact && !this.torpedoSelected && this.bombLead && this.missionState==='playing' && !this.flight.telemetry.isOnWater &&
      !this.breakup && !this.crashReplay ? bombFallTime(this.flight.position,this.flight.velocity) : 0;
    const leads:NavalCue[]|undefined=seconds?[]:undefined;
    const crewLeads=seconds && this.crewCamera.bomber && this.crewCamera.requestedBelow() ?
      [] as {from:THREE.Vector3,to:THREE.Vector3,miss:number,seconds:number}[] : undefined;
    this.crewCamera.bombLeads=crewLeads;
    this.crewCamera.bombReady=this.simTime>=this.bombReady;
    const enemies: EnemyHudTarget[] = this.entities.enemies.map((e) => {
      const dist = this.flight.position.distanceTo(e.position);
      const proj = this.projectToScreen(e.position);
      if(leads && impact && e.kind==='gunboat' && e.hp>0){
        const future=predictBoat(e,seconds);
        const to=new THREE.Vector3(future.x,0,future.z);
        const miss=impact.distanceTo(to);
        crewLeads?.push({from:e.position,to,miss,seconds});
        const aim=this.projectToScreen(to);
        if(proj.inFront && aim.inFront)leads.push({id:e.id,x:aim.x,y:aim.y,fromX:proj.x,fromY:proj.y,seconds,miss});
      }
      const intercept=interceptSeconds(gunOrigin,e.position,e.velocity,this.stats.bulletSpeed,this.stats.splashRadius>0?1.75:2.3);
      const hit=intercept===undefined?undefined:e.position.clone().addScaledVector(e.velocity,intercept);
      const leadProj=hit && (!this.waistActive || this.waist.allows(hit,this.flight.quaternion)) ? this.projectToScreen(this.waistActive ? interceptCue(this.camera.position,gunOrigin,hit) : hit) : undefined;
      return {
        id: e.id,
        kind: e.kind,
        x: e.position.x,
        y: e.position.y,
        z: e.position.z,
        hpRatio: e.hp / e.maxHp,
        distance: dist,
        screenX: proj.x,
        screenY: proj.y,
        leadScreenX: leadProj?.inFront?leadProj.x:-1,
        leadScreenY: leadProj?.inFront?leadProj.y:-1,
        inFront: proj.inFront,
      };
    });

    const latestRadio = this.coopCrew.getLatestMessage();
    const radio=latestRadio && this.simTime-latestRadio.time<5.5?latestRadio:undefined;
    const marking=this.canMark();
    this.touch?.markAvailable(marking,!!this.tasman && !this.alpine && !this.fjord && !this.config.tasmanArena && !this.config.skydive && !this.config.tasmanDrill && !this.config.tasmanPilot);
    const crewSignals=marking?{
      radio:radio && {id:radio.id,speaker:radio.speaker,text:radio.text,priority:radio.priority},
      marks:this.coopCrew.getActivePings().map(p=>{
        const point=new THREE.Vector3(p.x,p.y,p.z);
        const {x,y,inFront}=this.projectToScreen(point);
        return {...projectSpot(x,y,inFront),role:p.senderRole,label:p.label,life:p.life01,distance:Math.round(this.flight.position.distanceTo(point))};
      })
    }:undefined;
    const statusBanner = !marking && radio ? radio.formatted : this.opsStatusText;
    const camMode: CameraMode = this.cameraRig.getMode();

    // The chart uses contacts for both teams. The gun sight needs a 3D
    // intercept for enemy aircraft only, using the referee's shot speed.
    if(this.arena && !this.arena.state.winner && this.arena.own?.hp){
      const own=this.arena.own;
      const solution=new THREE.Vector3(),rtt=this.arena.aimRttMs;
      for(const row of this.arena.state.rows){
        if(!row.pose || !row.hp || row.bailed || row.id===own.id || (own.team && row.team===own.team))continue;
        const motion=this.arena.motionFor(row.id);
        // Suppressed contacts (including stale network poses) must lose their sight too.
        if(!motion)continue;
        const target=motion.position;
        const distance=gunOrigin.distanceTo(target);
        if(distance>3000)continue;
        const proj=this.projectToScreen(target);
        const intercept=proj.inFront && distance<=900 ? arenaIntercept(gunOrigin,target,motion.velocity,rtt,solution) : undefined;
        const lead=intercept && (!this.waistActive || this.waist.allows(intercept,this.flight.quaternion)) ? this.projectToScreen(this.landPlane ? intercept :
          interceptCue(this.camera.position,gunOrigin,intercept)) : undefined;
        enemies.push({id:row.id,kind:'fighter',x:target.x,y:target.y,z:target.z,hpRatio:row.hp/100,
          distance,screenX:proj.x,screenY:proj.y,inFront:proj.inFront,leadScreenX:lead?.inFront?lead.x:-1,leadScreenY:lead?.inFront?lead.y:-1});
      }
    }
    const stickLabel = this.input.getActiveStickLabel();
    const crewSeats = multiplayer.playerId ? multiplayer.crewSeats(multiplayer.playerId) : undefined;
    const hudSeats = stickLabel
      ? {
          ...this.config.seats,
          pilot: {
            ...this.config.seats.pilot,
            label: stickLabel.includes('Extreme 3D') ? '3D PRO' : stickLabel.slice(0, 12).toUpperCase(),
          },
        }
      : this.config.seats;

    const series=this.formation?.series;
    const lead=multiplayer.isHost;
    const formation=this.formation;
    const radarScreen=this.station?this.projectToScreen(this.mast):undefined;
    const fuelScreen=this.depot?this.projectToScreen(this.tanks):undefined;
    const patrol=formation?.breakwater && radarScreen ? {
      fuel:fuelScreen?{x:this.tanks.x,z:this.tanks.z,distance:this.flight.position.distanceTo(this.tanks),
        screenX:fuelScreen.x,screenY:fuelScreen.y,visible:fuelScreen.inFront}:undefined,
      ...formation.breakwater.guide(this.entities.enemies,this.flight.position),
      radar:{x:this.mast.x,z:this.mast.z,distance:this.flight.position.distanceTo(this.mast),
        screenX:radarScreen.x,screenY:radarScreen.y,visible:radarScreen.inFront}
    }:undefined;
    if(patrol && !patrol.coastalStrike && !patrol.blackout && this.simTime<this.radarNoticeUntil && patrol.stage!=='complete'){
      patrol.order='Radar down +350 · Gunboat range 260 m';
      patrol.target=undefined;
    }
    if(patrol?.blackout && patrol.stage==='opening' && !this.torpedoSelected && this.simTime>=this.bombReady){
      const run=formation?.breakwater?.approach(this.flight.position,this.flight.velocity);
      if(run){
        const off=Math.round(Math.abs(run.lateral));
        const aim=off>18?(run.lateral<0?'Left ':'Right ')+off+' m':'On line';
        patrol.order=run.name+' · '+aim+' · Release in '+Math.ceil(run.seconds)+' s';
        patrol.target=undefined;
      }
    }
    if(patrol && this.simTime>=this.bombReady && formation?.breakwater?.radarRun(this.flight.position,this.flight.velocity)){
      patrol.order=this.torpedoSelected?'Switch to bombs for radar':'DROP NOW · Coastal radar';
      patrol.target=undefined;
    }
    if(patrol?.blackout && this.simTime>=this.bombReady && formation?.breakwater?.fuelRun(this.flight.position,this.flight.velocity)){
      patrol.order=this.torpedoSelected?'Switch to bombs for fuel depot':'DROP NOW · Fuel depot';
      patrol.target=undefined;
    }
    if(patrol && !(patrol.blackout && patrol.stage==='opening') && !patrol.coastalSunk && !this.torpedoSelected && (patrol.stage==='opening'||patrol.stage==='strike') && this.simTime>=this.bombReady &&
       onBombRun(this.flight.position,this.flight.velocity,this.entities.enemies))patrol.order='DROP NOW · Bomb run';
    if(formation?.duel && !formation.duel.interruption && this.missionState!=='playing' && !this.breakup){
      if(lead)formation.recordLoss(this.flight);
      const latest=multiplayer.getLatestSnapshot()?.extra;
      const wrecks=lead ? formation.wrecks : latest && latest.flightId===formation.joinedId ? latest.wrecks : undefined;
      if(Array.isArray(wrecks) && wrecks.length){
        const replay=new Breakup(wrecks,this.scene,lead);
        if(replay.focus){
          this.breakup=replay;
          this.aircraft.root.visible=false;
          formation.hideTraffic();
          this.entities.tracers.clear();
          this.camera.fov=58;
          this.camera.updateProjectionMatrix();
          this.touch?.reset();
          this.sound.stopContinuous();
          this.entities.spawnExplosion(replay.focus.plane.root.position,0xff7e25,10,6);
        }
      }
    }
    if(this.tasmanFlight?.order && this.missionState!=='playing' && !this.tasmanFlight.finished){
      this.tasmanFlight.dispose();
      if(this.missionState==='defeat' && this.tasmanFlight.order.status.phase!=='lost'){
        this.tasmanFlight=undefined;
        if(multiplayer.mySeat==='wingman')multiplayer.setReady(false);
      }
    }
    if(this.jump && (this.missionState!=='playing' || this.recovery || this.sunkElapsed))this.clearJump();
    if(this.bailPanel && this.missionState!=='playing')this.clearTasmanBail();
    if(!this.arena && !this.sunkElapsed && !this.recovery && this.missionState==='defeat' && this.aircraft.hull<=0)this.showCrash();
    const falling=(this.breakup && !this.breakup.done) || (this.crashReplay && !this.crashReplay.done);
    if(series && !this.formation?.duel?.interruption){
      if(lead && this.missionState!=='playing' && !falling){
        series.finish(performance.now(),this.missionState==='victory',!!this.formation?.duel?.draw,this.formation?.duel?.kills);
      }else if(!lead){
        const extra=multiplayer.getLatestSnapshot()?.extra;
        if(extra && extra.flightId===this.formation?.joinedId)series.sync(extra.series);
      }
      this.score=1000*(lead?series.lead:series.rival);
    }
    this.fireDisplay?.update(this.missionState==='playing'?this.wildfire?.hud:undefined,this.camera);
    this.formation?.publish(this.flight,this.aircraft.hull/this.aircraft.maxHull,this.entities,{
      state:this.missionState,missionTime:this.simTime,score:this.score,rescued:0,defused:0,enemiesDestroyed:this.enemiesDestroyed
    },this.weatherSystem);
    if(falling){this.stopRadio();return;}
    const rearThreat=this.arena ? this.rearThreat.update(this.arena,this.flight.position,this.flight.getHeadingRad()) : undefined;
    const voice=multiplayer.inRoom ? document.getElementById('voice-chat')?.classList : undefined;
    if(this.radioChatter && this.flight.dogfight && !document.hidden && !this.sound.isMuted() &&
       !this.paused && this.missionState==='playing' && !this.arena?.state.winner &&
       (this.arena ? !this.arena.signalLost && this.arena.own?.hp && !this.arena.own.bailed : this.aircraft.hull>0) &&
       !voice?.contains('live') && !voice?.contains('receiving')){
      this.radioEvents??=new RadioEvents();
      const kills=formation?.scores?.rows.find(r=>r.id===this.logScoreId)?.kills??this.entities.personalKills;
      const call=this.radioEvents.update(this.arena,this.aircraft.hull,kills,!!rearThreat,
        enemies,this.flight.position,this.flight.getForwardVector(this.radioForward));
      const order=this.arena?.squadron?.order;
      const reply=this.heardOrder && this.heardOrder!==order?order:undefined;
      this.heardOrder=order;
      this.sound.updateRadio(call==='tracking' && reply ? reply : call??reply);
    }else this.stopRadio();
    this.saveFlight(this.alpine?.snapshot().rescued??rescued);
    const rescue=!this.config.sortie && !this.evacuation;
    if(rescue && this.missionState!=='playing' && !this.report){
      this.report=this.director.computeDebrief({
        victory:this.missionState==='victory',missionTime:this.simTime,difficulty:this.config.difficulty,
        score:this.score,rescued,defused,totalRescues:this.config.rescueCount,totalMines:this.config.mineCount,
        enemiesDestroyed:this.enemiesDestroyed,totalEnemies:this.totalEnemies,
        hullRatio:this.aircraft.hull/this.aircraft.maxHull,crew:this.coopCrew.getCrewStats()
      });
    }
    const act=rescue && !this.config.rescueRun && this.missionState==='playing'?this.director.getActInfo():undefined;
    this.fate.textContent='';
    if(camMode==='fpv'){
      // The HUD updates before WebGLRenderer refreshes the scene graph.
      const root=this.landPlane?.root??this.aircraft.root;
      root.updateWorldMatrix(true,false);
      this.cockpitProjection.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse)
        .multiply(root.matrixWorld);
    }
    const snapshot:HudSnapshot={
        peekBehind:this.peeking && this.aircraft.hull>0 && !this.arena?.state.winner,
        standings:this.formation && (this.formation.scores || this.formation.recovery.seconds || (patrol && multiplayer.inRoom)) ? {
          rejoin:this.formation.recovery.seconds, rows:this.formation.scores?.rows??[], pilot:multiplayer.playerId && multiplayer.scoreId(multiplayer.playerId), lead:multiplayer.isHost
        }:undefined,
        duel:this.formation?.duel?{
          lead:multiplayer.isHost,
          series:series && !this.formation.duel.interruption ? {
            kills:lead?series.leadKills:series.rivalKills,
            own:lead?series.lead:series.rival,other:lead?series.rival:series.lead,
            round:series.round,seconds:series.seconds,complete:series.complete
          }:undefined,
          damage:this.formation.duel.surfaces[lead?'lead':'rival'].warning,
          hits:multiplayer.isHost?this.formation.duel.hits.lead:this.formation.duel.hits.rival,
          result:this.formation.duel.interruption ?? (this.formation.duel.draw?'draw':undefined),
          opponent:multiplayer.players.find(p=>p.id===(multiplayer.isHost?this.formation?.duelist:multiplayer.room?.hostId))?.name??'Rival',
          hull:Math.round(multiplayer.isHost?this.formation.duel.rival:this.formation.duel.lead)
        }:undefined,
        breakwater:patrol,
        arena:this.arena?.hud,
        carrier:this.carrier,teamCarriers:this.teamCarriers,
        launchHint:this.carrierLaunch?.hint || (this.arena?.own?.deckProtected?'LAUNCH SHIELD / GUNS SAFE':undefined),
        rearThreat,
        dispatchResult:this.dispatchResult,
        careerChange:this.careerChange,
        debrief:this.report,
        director:act?{act:act.act,title:act.title,hint:act.objectiveHint,cover:this.director.isAAActive(),
          notice:this.simTime<this.waveUntil?this.waveNotice:''}:undefined,
        allies:this.arena?.contacts??this.formation?.allies,
        torpedo:this.torpedoes?torpedoCue(this.flight.position,this.flight.velocity,this.entities.enemies,
          this.bombLead && this.torpedoSelected,p=>this.projectToScreen(p),(x,z)=>this.world.getIslandCollisionHeight(x,z)):undefined,
        torpedoSelected:this.torpedoSelected,
        ordnanceKey:this.input.keyLabel('ordnance'),dropKey:this.input.keyLabel('dropBomb'),
        ordnanceNote:this.torpedoes?.feedback,ordnanceCooldown:Math.max(0,this.bombReady-this.simTime),
        bombs:impact?{...this.projectToScreen(impact),leads,
          ordnance:this.torpedoes?(this.torpedoSelected?'torpedo':'bomb'):undefined,
          flightId:this.torpedoes?(multiplayer.mySeat==='wingman'?this.formation?.joinedId:this.formation?.flightId):undefined,
          reload:Math.max(0,Math.ceil(this.bombReady-this.simTime)),boats:this.entities.enemies.reduce((count,e)=>count+Number(e.kind==='gunboat'),0)}:undefined,
        flightGear:this.flight.gearState,
        milford:this.config.milford,wanaka:this.config.wanaka,queenstown:this.config.queenstown,
        airfield: this.tasman && !this.config.tasmanArena ? this.fieldStatus() : undefined,
        alpineRescue:this.alpineHud(),
        fjord:this.fjordHud(),
        fps: this.smoothedFps,
        speedKnots: this.flight.telemetry.airspeedKnots,
        groundSpeedMs:Math.hypot(this.flight.velocity.x,this.flight.velocity.z),
        altitudeMeters: this.carrierLaunch && this.flight.groundHeight!==null ? Math.max(0,this.flight.position.y-1.5) : this.flight.telemetry.altitudeMeters,
        verticalSpeedMs: this.flight.telemetry.verticalSpeedMs,
        headingDeg: this.flight.telemetry.headingDeg,
        throttlePct: this.flight.throttle * 100,
        flaps: this.flight.flaps,
        aoaDeg: this.flight.telemetry.aoaDeg,
        gForce: this.flight.telemetry.gForce,
        hullRatio: this.aircraft.hull / this.aircraft.maxHull,
        engineHeat: this.flight.engineHeat,
        formationEngineHint:this.radialHint(),
        engineControls:this.flight.engineControls,
        isOnWater: this.flight.telemetry.isOnWater,
        isPlaning: this.flight.telemetry.isPlaning,
        isStalling: this.flight.telemetry.isStalling,
        stallRatio:this.flight.stallRatio,
        limitingPitch:this.flight.limitingPitch,
        isInverted: this.flight.telemetry.isInverted,
        invertPitch: this.input.invertPitch,
        weather,
        cameraMode: camMode,
        pilotModel:this.config.model??'catalina',
        pilotView:camMode==='fpv'?this.cockpitProjection:undefined,
        activeKeyboardRole: this.activeKeyboardRole,
        seats: {
          ...hudSeats,
          gunner:crewSeats?.gunner ? {...hudSeats.gunner,label:'REMOTE'} : localSeat(hudSeats.gunner),
          ops:crewSeats?.ops ? {...hudSeats.ops,label:'REMOTE'} : localSeat(hudSeats.ops),
        },
        crewSignals,
        opsStatusText: statusBanner,
        opsActionProgress: this.opsActionProgress,
        opsActionLabel: this.opsActionLabel,
        repairCooldown: this.repairCooldown,
        jumpResult:this.jumpResult,
        tasmanBail:this.bailPanel?{altitude:this.flight.position.y,ready:this.canBailTasman(),descending:!!this.chute}:undefined,
        tasmanRescue:this.recovery?.mission.status??this.tasmanFlight?.order?.status,
        crewFlood:this.recovery?undefined:this.bilge?.status,hullDrill:this.hullDrill,
        rescued,
        totalRescues: this.evacuation?.hud.total ?? this.config.rescueCount,
        defused,
        totalMines: this.config.mineCount,
        enemiesDestroyed: this.enemiesDestroyed,
        totalEnemies: this.totalEnemies,
        extractionReady,
        missionState: this.missionState,
        missionTime: this.simTime,
        pacificMap:this.config.pacificMap,
        armed:gunsEnabled(this.config),
        inspection:this.inspecting,
        fixedGuns:!!this.landPlane && !this.crewCamera.bomber,
        mitchell:this.crewCamera.bomber,
        nature:this.config.nature,
        rangeChart:this.world.rangeChart,
        canyonRace:this.race?.frame,
        canyonRoute:this.natureFlight instanceof NatureMission && (this.natureFlight.trial || this.race)?this.natureFlight.gates:undefined,
        natureFlight:this.natureFlight?.hud,
        wildfire:this.wildfire?.hud,
        icing:this.flight.icing,
        volcano: this.evacuation?.hud,
        rescueRun: this.config.rescueRun,
        sortie: this.config.sortie,
        deckFlight:this.deckFlight?.hud,
        trial:this.circuit?.trial??(this.natureFlight instanceof NatureMission?this.natureFlight.trial?.hud:undefined),
        gate: this.circuit?.guidance(this.flight.position),
        impactReason: this.impactReason,
        approachAssist: this.input.approachAssist,
        trimPitch: this.flight.trimPitch,
        score: this.score,
        objectives,
        enemies,
        shipX: this.flight.position.x,
        shipZ: this.flight.position.z,
        shipHeadingRad: this.flight.getHeadingRad(),
        reticleX: this.reticleNormX,
        gunHits:this.arena ? this.arena.own?.gunHits : this.formation?.duel
          ? (multiplayer.isHost?this.formation.duel.hits.lead:this.formation.duel.hits.rival)
          : this.entities.gunHits,
        touchWaist:this.touchWaist,
        gunBlocked:this.waistBlocked,
        gunFiring:this.fireCooldown>0 && this.aircraft.hull>0,
        reticleY: this.reticleNormY,
        muted: this.sound.isMuted(),
      };
    this.vr.available(this.canEnterVR(),this.input.keyLabel('recenterVR'));
    if(this.vr.active)this.vr.instruments(snapshot);
    else this.onHudUpdate(snapshot,this.world.islands);
  }
}
