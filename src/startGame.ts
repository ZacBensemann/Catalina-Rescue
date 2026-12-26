import {nextEvacSeed} from './game/EvacRoutes';
import {installRoomRoster} from './ui/RoomRoster';
import {installDispatchPreview} from './ui/DispatchPreview';
import {prepareScore} from './audio/SampledScore';
import {prepareRadio} from './audio/RadioChatter';
import pilots from './assets/audio/pilots.json';
import {SquadronPanel} from './ui/SquadronPanel';
import {multiplayer as net} from './net/MultiplayerClient';
import { MissionConfig, isFighter } from './types';
import { GameEngine } from './game/GameEngine';
import { LobbyUI } from './ui/LobbyUI';
import { HudUI } from './ui/HudUI';

import {validFjordState} from './game/FjordPursuit';
import {fjordRoutes} from './game/FjordRoutes';
import {loadMilford,milfordReady} from './world/Milford';
import {loadAlpineGrid} from './world/AlpineChart';
import {loadWanaka,wanakaReady} from './world/Wanaka';
import {loadQueenstown,queenstownReady} from './world/Queenstown';
import { loadTerrain, terrainReady } from './world/Tasman';
import type { CrewLink } from './ui/CrewLink';
import {readRescueOrder,type RescueOrder} from './game/TasmanContact';
import { FlightMap } from './ui/FlightMap';
import { FlightSettings } from './ui/FlightSettings';

import {readPacificMap} from './world/PacificMaps';

import {wingKit} from './game/WingKits';
import type {RaceFrame} from './game/CanyonRound';

// Reuse the formation flight path, but give all pilots the same unarmed
// aircraft and weather preset. Menu kits and remembered weather must not
// change the handling or the storm between a launch and a retry.
function prepareFlight(cfg:MissionConfig,settings:FlightSettings){
  cfg.conditions=settings.conditions;
  // Give the precision run the same calm approach for every pilot and retry.
  if(cfg.skydive){
    cfg.conditions={weather:'golden_clear',hour:16,timeRate:0,windSpeed:0,windFrom:0};
  }
  if(cfg.volcano && cfg.sortie==='free'){
    cfg.loadout=wingKit();
    cfg.model='catalina';
    cfg.carrierStart=cfg.blackout=cfg.coastalStrike=cfg.breakwater=false;
    cfg.rescueCount=3;
    cfg.enemyGunboats=cfg.enemyFighters=cfg.mineCount=cfg.escorts=0;
  }
  if(!cfg.nature){
    if(cfg.blackout && cfg.sortie==='free'){
      cfg.breakwater=true;
      cfg.coastalStrike=cfg.carrierStart=false;
      cfg.enemyGunboats=3;
      cfg.model??='mitchell';
      cfg.navalLow??=false;
    }
    if(cfg.conditions)cfg.weather=cfg.conditions.weather;
    return;
  }
  cfg.weather=cfg.nature==='hurricane'?'tropical_squall':cfg.nature==='cargo' && cfg.weather!=='dynamic'?'golden_clear':'dynamic';
  if(cfg.conditions)cfg.conditions={...cfg.conditions,weather:cfg.weather};
  const racing=cfg.nature==='canyon' && net.inRoom;
  if(racing){
    cfg.ghost=false;
    cfg.conditions=undefined;
    cfg.natureSeed=(cfg.natureSeed??0)>>>0;
    cfg.cloudBase??=350;
  }
  if(cfg.nature==='fire' || cfg.nature==='tag' || racing){
    cfg.model=cfg.nature==='tag'?'corsair':'catalina';
    cfg.loadout=wingKit();
    cfg.carrierStart=cfg.blackout=cfg.coastalStrike=cfg.breakwater=cfg.duel=cfg.series=false;
    cfg.mineCount=cfg.rescueCount=cfg.escorts=cfg.enemyGunboats=cfg.enemyFighters=0;
  }
}

function formationAllowed(cfg:MissionConfig){
  if(cfg.tasmanDrill)return true;
  if(cfg.region==='tasman' && (cfg.queenstown || cfg.wanaka || cfg.milford) && cfg.sortie==='free')return true;
  if(cfg.nature)return cfg.nature==='fire' || cfg.nature==='tag' || (cfg.nature==='canyon' && net.inRoom);
  return cfg.region!=='tasman' && (cfg.sortie==='dogfight'||cfg.sortie==='free');
}

export function startGame(crew: CrewLink) {
  function canLaunch(cfg:MissionConfig){
    if(cfg.fjord && (!cfg.milford || net.room?.fjordBlocked || cfg.model!=='corsair' ||
        cfg.start!=='air' || cfg.airSpawn || !Number.isInteger(cfg.fjord.route) || !fjordRoutes[cfg.fjord.route]))return false;
    if(cfg.milford && (net.joiningRoom || net.room?.milfordBlocked || net.room?.alpineFlightBlocked ||
        cfg.wanaka || cfg.queenstown || cfg.skydive || cfg.nature || cfg.alpineRescue ||
        cfg.tasmanArena || cfg.region!=='tasman' || cfg.sortie!=='free'))return false;
    if(cfg.skydive && (net.inRoom || net.joiningRoom || cfg.queenstown || cfg.region!=='tasman' || cfg.sortie!=='free'))return false;
    if(cfg.wanaka){
      if(net.joiningRoom || cfg.queenstown)return false;
      if(cfg.tasmanArena){
        if(net.room?.wanakaBattleBlocked || (cfg.sortie!=='dogfight' && cfg.nature!=='tag'))return false;
      }else if(net.room?.wanakaBlocked || cfg.region!=='tasman' || cfg.sortie!=='free')return false;
    }
    if(cfg.queenstown && net.room?.queenstownBlocked)return false;
    if(cfg.queenstown && cfg.region==='tasman' && net.room?.alpineFlightBlocked)return false;
    if(cfg.alpineRescue && net.room?.alpineRescueBlocked)return false;
    return crew.canLaunch(formationAllowed(cfg),cfg.duel,cfg.nature==='tag',cfg.nature==='canyon' && net.inRoom);
  }
  void prepareRadio(new URL('./assets/audio/pilots.mp3',import.meta.url).href,pilots);
  const defaultConfig: MissionConfig = {
    seats: {
      pilot: { role: 'pilot', control: 'keyboard', gamepadIndex: -1, label: 'KB' },
      gunner: { role: 'gunner', control: 'keyboard', gamepadIndex: -1, label: 'MOUSE' },
      ops: { role: 'ops', control: 'ai', gamepadIndex: -1, label: 'AI' },
    },
    loadout: wingKit(),
    enemyFighters: 3,
    enemyGunboats: 1,
    rescueCount: 2,
    mineCount: 2,
    difficulty: 'veteran',
    weather: 'golden_clear',
    invertPitch: false,
  };

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const lobbyRoot = document.getElementById('lobby-root') as HTMLElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;

  let lastConfig = structuredClone(defaultConfig);
  let hostedFlight:typeof lastConfig|undefined;

  const hud = new HudUI(hudRoot, {
    onRearPeek: held => engine.setRearPeek(held),
    onPump:()=>engine.requestPump(),
    onAlpineAssist:()=>engine.toggleAlpineAssist(),
    onOrdnance:()=>engine.toggleOrdnance(),
    onDropBomb: () => engine.dropBomb(),
    onBailHeld: held => engine.setBailHeld(held),
    onSignalSurvivor: ()=>engine.signalSurvivor(),
    onSteerSurvivor: turn=>engine.steerSurvivor(turn),
    onToggleGear: () => engine.toggleGear(),
    onToggleCam: () => engine.toggleCameraMode(),
    onLeaveMatch: leaveMatch,
    onEndMatch: endMatch,
    onCrewLobby: ()=>{
      const arena=lastConfig.arena;
      if(!arena || !net.inRoom)return;
      // Retain the finished round id until a new launch, so late snapshots
      // cannot re-open the debrief while the pilots edit their next kit.
      engine.setPaused(true);
      squadron.update(undefined);
      hud.hide();
      lobby.show(false);
      const multi=lobbyRoot.querySelector<HTMLButtonElement>('#group-multi')!;
      if(multi.getAttribute('aria-expanded')!=='true')multi.click();
      crew.prepareNextFlight(!!arena.carrierStart);
    },
    onOpenLobby: () => {
      if(net.inRoom && !lastConfig.arena && !engine.canReturnToMatch()){
        if(net.isHost)endMatch();
        else{
          engine.setPaused(true);
          hud.hide();
          lobby.show(false);
          crew.returnToLobby();
        }
        return;
      }
      if(lastConfig.arena?.quickPlay && engine.playlistFinished){
        net.leaveRoom();
        exitArena();
        return;
      }
      if(engine.localBattleFinished || engine.betaBattleFinished){
        if(engine.betaBattleFinished)net.leaveRoom();
        exitArena();
        return;
      }
      squadron.update(undefined);
      engine.setPaused(true);
      hud.hide();
      lobby.show(engine.canReturnToMatch(),engine.canFinishFreeFlight(),!!lastConfig.localArena);
    },
    onToggleMute: () => engine.toggleMute(),
    onArenaVote: choice=>engine.vote(choice),
    onArenaRematch: () => {
      if(lastConfig.localArena && engine.localBattleFinished){
        engine.startMission(lastConfig);
        return;
      }
      if(net.isHost && lastConfig.arena)net.sendGameEvent('arenaRematch',{id:lastConfig.arena.id});
    },
    onNewEvacRoute: ()=>{
      if(!lastConfig.volcano || net.inRoom || engine.canResume())return;
      const seed=nextEvacSeed(lastConfig.pacificMap??'lagoon',lastConfig.volcano.seed);
      lastConfig={...lastConfig,volcano:{...lastConfig.volcano,seed},conditions:settings.conditions};
      engine.startMission(lastConfig);
    },
    onRestart: () => {
      if(!canLaunch(lastConfig))return;
      const retry={...lastConfig};
      prepareFlight(retry,settings);
      hostedFlight=net.isHost?lastConfig:undefined;
      engine.startMission(retry);
    },
  });

  const squadron=new SquadronPanel(hudRoot,order=>engine.issueOrder(order));
  const flightMap = new FlightMap(hudRoot);
  const settings = FlightSettings.shared(c=>engine.setConditions(c));
  if(settings.battleMusic)void prepareScore(new URL('./assets/audio/soundings.mp3',import.meta.url).href);
  const lobby = new LobbyUI(lobbyRoot, defaultConfig, async (cfg) => {
    if(!canLaunch(cfg))return;
    if(launching)return;
    if(cfg.region==='tasman' || cfg.tasmanArena){
      const button=lobbyRoot.querySelector<HTMLButtonElement>('#btn-run')!;
      const label=button.textContent;
      const room=net.roomCode;
      launching=true;
      button.disabled=true;button.textContent=cfg.milford?'Loading Milford Sound…':cfg.wanaka?'Loading Wānaka…':cfg.queenstown?'Loading Queenstown…':'Loading Tasman...';
      try {await (cfg.milford?loadMilford():cfg.wanaka?loadWanaka():cfg.queenstown?loadQueenstown():loadTerrain());}
      catch {button.textContent='Retry terrain download';button.disabled=false;return;}
      finally{launching=false;}
      button.disabled=false;button.textContent=label;
      if(room!==net.roomCode || !lobby.isVisible() || !canLaunch(cfg))return;
    }
    if(net.isHost && lastConfig.arena)net.sendGameEvent('arenaStop');
    prepareFlight(cfg,settings);
    // Only offline flights can wait for ignition. Network snapshots must be
    // applied immediately so nobody loses control while the room is running.
    if(!net.inRoom && !net.joiningRoom && !engine.audio.isMuted()){
      launching=true;
      lobbyRoot.inert=true;
      const curtain=document.createElement('div');
      curtain.style.cssText='position:fixed;inset:0;background:#030608;z-index:2147483647';
      document.body.append(curtain);
      try{
        engine.audio.leaveLobby(true);
        curtain.animate([{opacity:0},{opacity:1}],{duration:1100,easing:'ease-in'});
        await new Promise(resolve=>setTimeout(resolve,1380));
      }finally{
        curtain.remove();
        lobbyRoot.inert=false;
        launching=false;
      }
      if(net.inRoom || net.joiningRoom || !lobby.isVisible())return;
      engine.audio.holdIdle();
    }else engine.audio.leaveLobby(true);
    hostedFlight=net.isHost?cfg:undefined;
    lastConfig = cfg;
    lobby.hide();
    hud.show();
    engine.startMission(cfg);
  },leaveMatch,endMatch);

  const engine = new GameEngine(canvas, {
    onTargetLock: () => hud.toggleTargetLock(),
    onResetTarget: () => hud.resetTargetLock(),
    onHudUpdate: (snap, islands) => {
      settings.liveView=snap.missionState==='playing' ? snap.cameraMode : undefined;
      // A disconnect can finish a duel while its pause menu hides the HUD.
      // Reveal the result without restarting simulation or closing the main lobby.
      const result=snap.duel?.result;
      if((result==='forfeit' || result==='cancelled') && snap.missionState!=='playing' &&
          engine.isPaused && lobby.isVisible() && lobbyRoot.classList.contains('paused')){
        lobby.hide();
        hud.show();
      }
      // The relay handles arena results. Other flights are led by the host.
      const finished=net.isHost && !snap.arena && snap.missionState!=='playing' &&
        !snap.standings?.rejoin && (!snap.duel?.series || snap.duel.series.complete || !!result);
      if(finished && returnTimer===undefined){
        const room=net.roomCode, flight=lastConfig;
        returnTimer=window.setTimeout(()=>{
          returnTimer=undefined;
          if(net.roomCode===room && lastConfig===flight && !engine.canResume())endMatch();
        },12000);
      }else if(!finished && returnTimer!==undefined)cancelReturn();
      hud.update(snap,islands);
      squadron.update(snap.missionState==='playing' && !engine.isPaused ? snap.arena?.squadron : undefined);
      flightMap.update(snap,islands,engine.chart);
      crew.signals=snap.crewSignals;
      crew.update(snap);
    },
    onGamepadPoll: (pads) => lobby.updateGamepads(pads),
    onPauseRequest: () => {
      if(launching)return;
      if (!engine.canReturnToMatch() || document.querySelector('dialog[open],#btn-photo[aria-busy=true],#btn-hangar[aria-busy=true]')) return;
      if (lobby.isVisible()) {
        lobby.hide();
        hud.show();
        engine.setPaused(false);
      } else {
        squadron.update(undefined);
        engine.setPaused(true);
        hud.hide();
        lobby.show(true,engine.canFinishFreeFlight(),!!lastConfig.localArena);
      }
    },
  },settings.graphics);
  let launching=false;
  const audio=engine.audio;
  settings.previewAudio=(enabled,volume)=>{
    audio.setVolume(volume);
    audio.setMuted(!enabled);
  };
  settings.previewAudio(settings.gameAudio,settings.gameVolume);
  audio.onMuteChange=muted=>settings.syncGameAudio(!muted);
  // Browsers unlock sound on a real user gesture, including a touch release.
  const unlock=()=>audio.unlock();
  for(const event of ['pointerup','keydown','click'])window.addEventListener(event,unlock,true);
  let menuTimer:number|undefined;
  function syncMenuAudio(){
    if(!launching && lobby.isVisible() && !lobbyRoot.classList.contains('paused') && settings.lobbyMusic && !document.hidden){
      if(menuTimer===undefined)menuTimer=window.setInterval(()=>{
        if(!launching)audio.lobbyTick();
      },100);
    }else{
      clearInterval(menuTimer);
      menuTimer=undefined;
      if(!launching)audio.leaveLobby();
    }
    if(document.hidden)audio.stopRadio();
  }
  new MutationObserver(syncMenuAudio).observe(lobbyRoot,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',syncMenuAudio);
  syncMenuAudio();
  lobbyRoot.addEventListener('room-open',()=>lobby.roomView(false));
  lobbyRoot.addEventListener('room-setup',()=>lobby.roomView(true));
  lobbyRoot.addEventListener('room-browse',()=>crew.showInMenu(lobbyRoot));
  lobbyRoot.addEventListener('room-dismiss',()=>crew.dismissMenu());
  installDispatchPreview(lobbyRoot,lobby);
  lobby.canPhotograph=()=>engine.canPhotograph();
  lobbyRoot.addEventListener('keydown',event=>{
    if(event.repeat && event.key==='Enter' && event.target instanceof Element &&
      event.target.closest('#btn-photo,#btn-hangar'))event.preventDefault();
  });
  lobbyRoot.addEventListener('click',async event=>{
    const button=event.target instanceof Element && event.target.closest<HTMLButtonElement>('#btn-photo');
    if(!button || button.ariaBusy==='true')return;
    button.ariaBusy='true';
    try{
      await engine.photograph();
      button.textContent='Photo mode';
    }catch{
      button.textContent='Retry photo mode';
    }finally{
      button.ariaBusy='false';
    }
  });
  engine.fighterPullLimiter=settings.fighterPullLimiter;
  engine.setBattleMusic(settings.battleMusic);
  engine.setRadioChatter(settings.radioChatter);
  engine.bombLead=settings.bombLead;
  engine.setControls(settings.controls,settings.view);

  // A complete snapshot also covers pilots who load the 3D bundle after launch.
  let joined:number|undefined,retired:number|undefined;
  let returnTimer:number|undefined;
  let pendingRescue:RescueOrder|undefined;
  let rescueHost:string|undefined;
  async function joinRescue(order:RescueOrder,host:string){
    if(joined===order.flightId && lastConfig.tasmanPilot){
      engine.receiveBeacon(order);
      return;
    }
    if(pendingRescue?.flightId===order.flightId && host===rescueHost){
      pendingRescue.status=order.status;
      return;
    }
    if(order.status.phase==='saved'||order.status.phase==='lost')return;
    pendingRescue=order;
    rescueHost=host;
    try{await loadTerrain();}
    catch{if(pendingRescue===order)pendingRescue=undefined;return;}
    if(pendingRescue!==order)return;
    pendingRescue=undefined;
    if(net.room?.hostId!==host || net.mySeat!=='wingman' || lastConfig.arena ||
       !net.players.some(p=>p.id===net.playerId && p.ready))return;
    joined=order.flightId;
    const cfg:MissionConfig={...structuredClone(defaultConfig),region:'tasman',sortie:'free',model:'catalina',
      tasmanPilot:order,start:'air',enemyFighters:0,enemyGunboats:0,rescueCount:0,mineCount:0,escorts:0};
    prepareFlight(cfg,settings);
    lastConfig=cfg;
    engine.audio.leaveLobby(true);
    crew.enterFlight();
    lobby.hide();
    hud.show();
    engine.startMission(cfg);
  }
  function cancelReturn(){
    pendingRescue=undefined;
    clearTimeout(returnTimer);
    returnTimer=undefined;
  }
  function endMatch(){
    if(net.inRoom && net.isHost)net.sendGameEvent('returnToLobby',{});
  }
  function returnToRoom(){
    cancelReturn();
    if(joined!==undefined)retired=joined;
    joined=undefined;
    const alreadyBrowsing=!!lastConfig.arena && lobby.isVisible() && !lobbyRoot.classList.contains('paused');
    if(lastConfig.arena)engine.leaveArena();
    else if(engine.isRunning()){
      engine.logDeparture();
      engine.leaveWingFlight();
    }
    lastConfig=structuredClone(defaultConfig);
    settings.liveView=undefined;
    resumeAfterSettings=false;
    squadron.update(undefined);
    hud.hide();
    if(alreadyBrowsing)return;
    lobbyRoot.classList.remove('custom');
    lobby.show(false);
    crew.returnToLobby();
  }
  function leaveMatch(){
    // A voluntary departure is final for this pilot, including a host in a
    // shared flight. Do not leave a resumable offline copy behind.
    const arena=!!(lastConfig.arena || lastConfig.localArena);
    joined=undefined;
    if(!net.inRoom && !arena)engine.logDeparture();
    net.leaveRoom();
    if(arena){
      exitArena(); // May already have run via the synchronous status event.
      return;
    }
    lastConfig=structuredClone(defaultConfig);
    engine.leaveWingFlight();
    settings.liveView=undefined;
    resumeAfterSettings=false;
    squadron.update(undefined);
    hud.hide();
    lobby.show(false);
  }
  function exitWingFlight(){
    if(joined===undefined || lastConfig.duel)return false;
    joined=undefined;
    engine.leaveWingFlight();
    settings.liveView=undefined;
    resumeAfterSettings=false;
    hud.hide();
    lobby.show(false);
    return true;
  }
  function exitArena(){
    if(!lastConfig.arena && !lastConfig.localArena)return;
    lastConfig=structuredClone(defaultConfig);
    engine.leaveArena();
    settings.liveView=undefined;
    resumeAfterSettings=false;
    hud.hide();
    lobby.show(false);
  }
  // The relay sends continuous snapshots. During the first download only the
  // next current packet may start a flight, so leaving never replays a stale launch.
  const terrainSources={
    milford:{ready:milfordReady,load:loadMilford,label:'Milford Sound',retryAt:0},
    wanaka:{ready:wanakaReady,load:loadWanaka,label:'Wānaka',retryAt:0},
    queenstown:{ready:queenstownReady,load:loadQueenstown,label:'Queenstown',retryAt:0},
    tasman:{ready:terrainReady,load:loadTerrain,label:'Motueka',retryAt:0}
  };
  // Warm only the shared raster while the pilots are choosing their start.
  // A launch still checks readiness and never depends on a speculative fetch.
  let terrainTimer:number|undefined;
  function warmCrewTerrain(){
    window.clearTimeout(terrainTimer);
    if(!net.inRoom || !lobby.isVisible() ||
       (navigator as Navigator & {connection?:{saveData?:boolean}}).connection?.saveData)return;
    const map=lobbyRoot.dataset.map;
    if(map!=='milford' && map!=='wanaka' && map!=='queenstown')return;
    terrainTimer=window.setTimeout(()=>{
      if(net.inRoom && lobby.isVisible() && map===lobbyRoot.dataset.map && !terrainSources[map].ready())
        void loadAlpineGrid(map==='wanaka',map==='milford').catch(()=>{});
    },450);
  }
  lobbyRoot.addEventListener('flight-selection',warmCrewTerrain);
  let loadingTerrain='';
  const waiting=document.createElement('output');
  waiting.className='terrain-loading';
  waiting.style.cssText='position:fixed;bottom:12%;left:50%;transform:translateX(-50%);padding:12px 18px;background:#071e2f;color:white;z-index:1000;pointer-events:none';
  function readyForRegion(region:keyof typeof terrainSources){
    const source=terrainSources[region];
    if(source.ready())return true;
    if(loadingTerrain!==region && performance.now()>=source.retryAt){
      loadingTerrain=region;
      waiting.textContent='Loading '+source.label+' terrain…';
      document.body.append(waiting);
      void source.load().then(()=>{
        if(loadingTerrain===region)waiting.remove();
      },()=>{
        source.retryAt=performance.now()+3000;
        if(loadingTerrain===region)waiting.textContent='Terrain download failed · Retrying…';
      }).finally(()=>{if(loadingTerrain===region)loadingTerrain='';});
    }
    return false;
  }
  lobbyRoot.addEventListener('change',event=>{
    if(!(event.target instanceof HTMLSelectElement) || event.target.id!=='pacific-map')return;
    if(event.target.value==='tasman')void loadTerrain().catch(()=>{});
    if(event.target.value==='wanaka')void loadWanaka().catch(()=>{});
    if(event.target.value==='queenstown')void loadQueenstown().catch(()=>{});
  });
  const arenaPilot=()=>net.isHost || (net.mySeat==='wingman' && net.players.some(p=>p.id===net.playerId && p.ready));
  // A relay close resets the room and emits status before roomClosed.
  // Keep just this transition's context, never a previous room's role.
  let leftArena=false, leftWing=false;
  function showInterruption(host:boolean,closed:boolean){
    const flight=lastConfig;
    const reveal=()=>{
      if(net.inRoom || lastConfig!==flight || engine.canResume())return;
      const overlay=document.querySelector('dialog[open]:not(#crew-link)');
      if(overlay)overlay.addEventListener('close',reveal,{once:true});
      else crew.showInterrupted(host,closed);
    };
    reveal();
  }
  net.on('status',status=>{
    leftArena=leftWing=false;
    if(!net.inRoom && status==='connected')hostedFlight=undefined;
    if(!net.inRoom){cancelReturn();waiting.remove();}
    // Leaving voluntarily keeps the socket connected without a roomClosed event.
    if(!net.inRoom && status==='connected')leftWing=exitWingFlight();
    if(!lastConfig.arena || net.inRoom || engine.betaBattleFinished)return;
    leftArena=true;
    exitArena();
  });
  net.on('room',()=>{
    warmCrewTerrain();
    if(net.mySeat!=='wingman'){
      exitWingFlight();
      joined=undefined;
    }
    if(!arenaPilot())waiting.remove();
    if(!arenaPilot() || (net.inRoom && lastConfig.localArena))exitArena();
  });
  net.on('gameEvent',msg=>{
    if(msg.kind==='tasmanBeacon' && net.mySeat==='wingman' && msg.from && msg.from===net.room?.hostId &&
       net.players.some(p=>p.id===net.playerId && p.ready)){
      const order=readRescueOrder(msg.data);
      if(order)void joinRescue(order,msg.from);
      return;
    }
    if(msg.kind==='arenaClosed' || (msg.kind==='returnToLobby' && msg.from===net.room?.hostId))waiting.remove();
    if(msg.kind==='returnToLobby' && net.inRoom && msg.from===net.room?.hostId){
      returnToRoom();
      return;
    }
    if(msg.kind==='arenaClosed' && msg.data?.id===lastConfig.arena?.id){exitArena();return;}
    if(msg.kind!=='arenaState' || !arenaPilot())return;
    const state=msg.data as unknown as import('./game/Arena').ArenaState;
    if(lastConfig.arena?.id===state.id){
      // The relay keeps running under the pause screen. Reveal the ballot
      // once at full time without ejecting pilots from settings or setup.
      if(engine.syncArena(state) && lobbyRoot.classList.contains('pause-only')){
        const showResults=()=>{
          if(lastConfig.arena?.id!==state.id || !lobbyRoot.classList.contains('pause-only'))return;
          const dialog=document.querySelector('dialog[open]');
          if(dialog){
            dialog.addEventListener('close',showResults,{once:true});
            return;
          }
          lobby.hide();
          hud.show();
          engine.setPaused(false);
        };
        showResults();
      }
      return;
    }
    const cfg=structuredClone(defaultConfig);
    if(state.wanaka && (!state.tasmanArena || state.queenstown || state.map!=='lagoon'))return;
    if(state.tasmanArena && !readyForRegion(state.wanaka?'wanaka':state.queenstown?'queenstown':'tasman'))return;
    cfg.wanaka=state.tasmanArena && state.wanaka;
    cfg.queenstown=state.tasmanArena && state.queenstown;
    waiting.remove();
    cfg.tasmanArena=state.tasmanArena;
    cfg.arena=state;
    cfg.sortie='dogfight';
    cfg.pacificMap=readPacificMap(state.map);
    cfg.enemyFighters=cfg.enemyGunboats=cfg.mineCount=cfg.rescueCount=cfg.escorts=0;
    cfg.model='catalina';
    lastConfig=cfg;
    joined=undefined;
    engine.audio.leaveLobby(true);
    crew.enterFlight();
    lobby.hide();
    hud.show();
    engine.startMission(cfg);
  });
  net.on('roomClosed',reason=>{
    if(engine.betaBattleFinished)return;
    const lost=reason==='connection_lost';
    const closed=reason==='host_disconnected';
    const host=lost && net.lastLostHost && hostedFlight===lastConfig;
    hostedFlight=undefined;
    const arena=leftArena || !!lastConfig.arena;
    exitArena();
    const wing=leftWing || exitWingFlight();
    joined=undefined;
    if(host && !arena && engine.interruptFlight()){
      lastConfig=structuredClone(defaultConfig);
      settings.liveView=undefined;
      resumeAfterSettings=false;
      squadron.update(undefined);
      hud.hide();
      lobby.show(false);
      showInterruption(true,false);
    }else if((lost || closed) && (arena || wing)){
      // A surviving arena can migrate to another pilot. Keep its invite.
      showInterruption(false,closed);
    }
  });
  net.on('snapshot',world=>{
    const mode=world.extra?.sortie,id=world.extra?.flightId;
    if(lastConfig.arena||net.mySeat!=='wingman'||typeof id!=='number'||joined===id||retired===id||
      !net.players.find(p=>p.id===net.playerId)?.ready || (mode!=='dogfight'&&mode!=='free'))return;
    const cfg=structuredClone(defaultConfig);
    cfg.sortie=mode;
    cfg.carrierStart=mode==='free' && world.extra?.carrierStart===true;
    const nature=world.extra?.nature;
    const alpine=world.extra?.alpineFlight===true;
    const pursuit=world.extra?.fjord;
    if(pursuit!==undefined){
      if(!alpine || world.extra?.milford!==true || world.extra.alpineModel!=='corsair' ||
         world.extra.alpineStart!=='air' || world.extra.alpineSpawn!==undefined ||
         !validFjordState(pursuit) || pursuit.phase==='safe' || pursuit.phase==='lost')return;
      cfg.fjord={route:pursuit.routeIndex};
    }
    if(alpine){
      if(world.mission.state!=='playing'){waiting.remove();return;}
      const {alpineModel:model,alpineStart:start,alpineSpawn:spawn}=world.extra!;
      const wanaka=world.extra?.wanaka===true, milford=world.extra?.milford===true;
      const queenstown=world.extra?.queenstown===true;
      if(mode!=='free' || nature!==undefined || !world.extra || [wanaka,milford,queenstown].filter(Boolean).length!==1 ||
          (!queenstown && world.extra.alpineRescue!==undefined) || world.extra.tasmanArena ||
          world.extra.map!=='lagoon' || cfg.carrierStart || world.extra.volcano || world.extra.duelist ||
          (model!=='cessna' && model!=='catalina' && !isFighter(model)) ||
          (start!=='air' && start!=='cold' && start!=='runway') ||
          (spawn!==undefined && (start!=='air' || (spawn!=='bay' && spawn!=='peaks' &&
            !(wanaka && spawn==='hawea') && !(milford && spawn==='falls')))) ||
          !readyForRegion(milford?'milford':wanaka?'wanaka':'queenstown'))return;
      cfg.region='tasman';
      cfg.milford=milford || undefined;
      cfg.wanaka=wanaka || undefined;
      cfg.queenstown=queenstown || undefined;
      cfg.model=model;
      cfg.start=start;
      cfg.airSpawn=spawn;
      const rescue=world.extra?.alpineRescue;
      if(rescue!==undefined){
        if(typeof rescue==='object' && rescue && 'phase' in rescue && (rescue.phase==='saved'||rescue.phase==='lost'))return;
        if(model!=='catalina'|| start!=='air'|| !rescue || typeof rescue!=='object' ||
           !('routeIndex' in rescue) || !('practice' in rescue) ||
           typeof rescue.routeIndex!=='number' || !Number.isInteger(rescue.routeIndex) ||
           rescue.routeIndex<0 || rescue.routeIndex>=3 || typeof rescue.practice!=='boolean')return;
        cfg.alpineRescue={route:rescue.routeIndex,practice:rescue.practice};
      }
    }else if(world.extra?.milford)return;
    else if(world.extra?.wanaka){
      if(nature!=='tag' || world.extra.queenstown || world.extra.map!=='lagoon' || world.extra.tasmanArena!==true)return;
    }else if(world.extra?.queenstown && nature!=='tag')return;
    if(nature!==undefined){
      if(mode!=='free' || (nature!=='fire' && nature!=='tag' && nature!=='canyon'))return;
      cfg.nature=nature;
      if(nature==='tag' && world.extra?.tasmanArena===true){
        cfg.wanaka=world.extra.wanaka===true;
        cfg.queenstown=world.extra.queenstown===true;
        if(!readyForRegion(cfg.wanaka?'wanaka':cfg.queenstown?'queenstown':'tasman'))return;
        cfg.tasmanArena=true;
      }
      const seed=world.extra?.natureSeed,base=world.extra?.cloudBase;
      if(nature==='canyon'){
        // The grid closes at launch. Only a pilot still racing may reconnect.
        const race=world.extra?.race as RaceFrame|undefined;
        if(!net.playerId || world.mission.state!=='playing' || race?.done!==false ||
          !Number.isFinite(race.elapsed) || !Array.isArray(race.rows) ||
          race.rows.length<2 || race.rows.length>12 || !Number.isSafeInteger(seed) || !Number.isFinite(base))return;
        const pilot=net.scoreId(net.playerId);
        if(!race.rows.some(row=>row?.id===pilot && row.state==='racing'))return;
      }
      if(typeof seed==='number' && Number.isSafeInteger(seed))cfg.natureSeed=seed>>>0;
      if(typeof base==='number' && Number.isFinite(base))cfg.cloudBase=Math.max(0,Math.min(5000,base));
    }
    const volcano=world.extra?.volcano as MissionConfig['volcano'];
    if(volcano!==undefined){
      if(nature || mode!=='free' || !Number.isSafeInteger(volcano?.seed) ||
        !['Random','Standard','Ashfall','Aftershocks','Heavy lift'].includes(volcano.incident??'Random'))return;
      cfg.volcano={seed:volcano.seed>>>0,incident:volcano.incident};
    }
    cfg.pacificMap=readPacificMap(world.extra?.map);
    cfg.duel=mode==='dogfight' && world.extra?.duelist===net.playerId;
    if(world.extra?.duelist && !cfg.duel)return;
    waiting.remove();
    pendingRescue=undefined;
    joined=id;
    cfg.series=cfg.duel && Array.isArray(world.extra?.series);
    const skill=world.extra?.difficulty;
    if(skill==='cadet' || skill==='veteran' || skill==='ace')cfg.difficulty=skill;
    cfg.enemyFighters=mode==='dogfight'?Math.min(6,world.enemies.length+world.mission.enemiesDestroyed):0;
    if(!alpine)cfg.model=cfg.duel?'catalina':isFighter(world.extra?.fighter)?world.extra.fighter
      :world.extra?.spitfire===true?'spitfire':'catalina';
    if(!alpine && !cfg.duel && cfg.model==='catalina'){
      cfg.loadout=wingKit(net.players.find(p=>p.id===net.playerId)?.wingKit);
    }
    cfg.enemyGunboats=!alpine && mode==='free' && world.extra?.boats===3 ? 3 : 0;
    const patrol=world.extra?.breakwater as {coastalStrike?:boolean,blackout?:boolean}|undefined;
    cfg.breakwater=cfg.enemyGunboats===3 && !!patrol;
    cfg.coastalStrike=cfg.breakwater && patrol?.coastalStrike===true;
    cfg.blackout=cfg.breakwater && !cfg.coastalStrike && patrol?.blackout===true;
    cfg.mineCount=cfg.rescueCount=cfg.escorts=0;
    prepareFlight(cfg,settings);
    lastConfig=cfg;
    engine.audio.leaveLobby(true);
    crew.enterFlight();
    lobby.hide();
    hud.show();
    engine.startMission(cfg);
  });

  hud.hide();
  lobby.show();
  installRoomRoster(lobbyRoot);
  crew.menuReady();

  lobbyRoot.addEventListener('click',event=>{
    if(event.target instanceof Element && event.target.closest('#pause-settings'))settings.open();
  });
  document.querySelector('#btn-hud-settings')?.addEventListener('click',()=>settings.open());
  lobbyRoot.addEventListener('click',event=>{
    if(!(event.target instanceof Element) || !event.target.closest('#btn-finish-flight'))return;
    if(lastConfig.localArena){
      exitArena();
      lobbyRoot.querySelector<HTMLButtonElement>('#btn-pilot-log')?.focus();
      return;
    }
    if(!engine.finishFreeFlight())return;
    settings.liveView=undefined;
    lobby.show(false);
    lobbyRoot.querySelector<HTMLButtonElement>('#btn-pilot-log')?.focus();
  });
  lobbyRoot.addEventListener('click',event=>{
    if(!(event.target instanceof Element) || !event.target.closest('.resume-note') || !engine.canReturnToMatch())return;
    lobby.hide();
    hud.show();
    engine.setPaused(false);
  });

  let resumeAfterSettings=false;
  window.addEventListener('settings-open',()=>{
    const sky=engine.sharedSky;
    if(sky){
      const weather=sky.getState();
      const label={golden_clear:'Clear sky',dynamic:'Random fronts',tropical_squall:'Storm'}[weather.preset];
      const minutes=Math.floor(sky.hour*60);
      const clock=sky.sharedClock?String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0'):'Mission time';
      settings.leadWeather('Following lead weather / '+label+' / '+clock+' / '+Math.round(weather.windSpeedKnots)+' kt');
    } else if(engine.fixedJumpWeather)settings.leadWeather('Skydive · Clear sky · 16:00 · Calm wind');
    else settings.leadWeather(net.inRoom && !net.isHost?'The host sets flight conditions.':'');
    resumeAfterSettings=engine.canResume() && !engine.isPaused;
    if(resumeAfterSettings)engine.setPaused(true);
  });
  window.addEventListener('settings-close',()=>{
    settings.previewAudio?.(settings.gameAudio,settings.gameVolume);
    engine.setGraphics(settings.graphics);
    if(settings.applied){
      engine.fighterPullLimiter=settings.fighterPullLimiter;
      engine.setBattleMusic(settings.battleMusic);
      engine.setRadioChatter(settings.radioChatter);
      engine.bombLead=settings.bombLead;
      syncMenuAudio();
      engine.setControls(settings.controls,settings.appliedView);
    }
    if(resumeAfterSettings)engine.setPaused(false);
    resumeAfterSettings=false;
  });
  window.addEventListener('keydown',e=>{
    if(e.code!=='KeyO' || e.repeat || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey)return;
    if(e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.matches('input,textarea,select')))return;
    if(settings.shortcutEnabled && !document.querySelector('dialog[open]'))settings.open();
  });
}
