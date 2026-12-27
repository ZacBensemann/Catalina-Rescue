import {carrierSite,teamCarrierSites} from '../game/CarrierLaunch';
import {CONTROL_BINDINGS_EVENT} from '../input/ControlBindings';
import {briefingKeys,controllerHints,flightKeys,keyboardHints} from './ControlHints';
import {squadronMark} from './SquadronMark';
import {alpineBrief, arenaTimePlan, dispatchBrief, fjordBrief, incidentBriefs, milfordBrief, wanakaBrief} from './DispatchBrief';
import {alpineRoutes} from '../game/AlpineRoutes';
import {fjordRoutes,fjordLockSeconds} from '../game/FjordRoutes';
import {dispatchPlate} from './DispatchPlate';
import {drawDispatchMap} from './DispatchMap';
import {sortieIcon} from './SortieIcons';
import {bindSortieKeys} from './SortieKeys';
import {bindBotRoster,botRosterHtml} from './BotRoster';
import './dispatch-tools.css';
import './dispatch.css';
import './solo-setup.css';
import './volcano-options.css';
import './nature.css';
import {OperationPanel} from './OperationPanel';
import {natureNames} from '../game/FlightLabels';

const natureOrders={
  cargo:'Land at two depots and taxi within 80 m at 25 kt or less. A relief stop after the first delivery earns extra time and points.',
  precision:'Follow the smoke. Cross gold gates in sync with the leader and match the bank markers.',
  fire:'Protect the village. Line up the drop sight and press Fire or tap Drop. Skim the sea below 9 m at 20–110 kt to refill.',
  hurricane:'Fly through the eyewall, sample the eye and escape through the far side. Match each altitude band.',
  search:'Sweep the search area below 180 m. Follow the flare and taxi up to the raft at 25 kt or less.',
  emergency:'Left engine out. Land between the orange buoys and slow below 25 kt.',
  canyon:'Follow the gold gates. Bank 30° or more with the tilted guides for bonus points. Fastest time wins.',
  tag:'Stay free for points. If tagged, stay within 150 m of another pilot for 2 seconds. Stay inside the 2 km arena. Highest score after 3 minutes wins.'
};
import './pause.css';
import { canyonPilotLimit, canyonRaceIssue, closeModes, installModeLibrary, markMode, modeLibrary, natureMode, openSolo } from './ModeLibrary';
import {multiplayer as net} from '../net/MultiplayerClient';
import {openPilotLog} from './PilotLogUI';
import {activeProfile} from '../game/Profiles';
import {readCareer} from '../game/PilotLog';
import {readPilotKit,savePilotKit} from '../game/PilotKit';
import {careerRank} from '../game/Career';
import {liveries,getLivery} from '../game/Livery';
import {FlightSettings} from './FlightSettings';
import './quick-play.css';
import {arenaKitLabel} from './RespawnKit';
import {arenaWeapon,arenaWeapons,isArenaModelId,isArenaWeaponId,localBoostXp,type ArenaModelId,type ArenaWeaponId} from '../../server/weapons.mjs';
import {MAX_ROOM_PLAYERS} from '../net/MultiplayerProtocol';
import {kitLabel,wingKit} from '../game/WingKits';
import {courses} from '../game/LagoonCircuit';
import {itinerary,metres} from '../game/NatureRoutes';
import {pacificMaps,readPacificMap,type PacificMap} from '../world/PacificMaps';
import { roleBadge, summarizeFlightRig } from '../input/ControllerDrivers';
import { sharedControlRemapper } from './ControlRemapper';
import {
  fighters as fighterCatalog, isFighter, AirframeVariant,
  ConnectedGamepadInfo,
  CrewRole,
  Difficulty,
  EngineVariant,
  MissionConfig,
  OpsGearVariant,
  TurretVariant,
  WeatherPreset,
  computeAircraftStats,
} from '../types';
function nzFlight(mode?:string){
  return mode==='tasman'||mode==='queenstown'||mode==='wanaka'||mode==='milford';
}
function hintText(text:string){
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
// Shared variants have a distinct coop- choice. Never mirror the solo choice in a room.
function soloChoice(id=''){
  return ['milford','fjord','wanaka','alpine','queenstown','qualification','skydive','operation','volcano'].includes(id)
    || (!id.startsWith('coop-') && !!natureMode(id));
}
const fighterOptions=Object.entries(fighterCatalog).map(([id,f])=>`<option value="${id}">${f.label}</option>`).join('');
const hullDrillBrief='Start on the water. You have 20 seconds before sinking. Idle below 15 kt and tap Pump to seal the leak. Take off and climb to 55 m.';
const raftBrief='Send an SOS from the raft. Fire a flare when the rescue boat arrives.';
const raftCrew='Pilot or Ops can signal. Gunner observes.';
function raftPickup(start:string,assistKey?:string){
  const air=start==='air';
  const approach=air?'glide down, land and taxi':'taxi';
  const assist=assistKey && assistKey!=='Unbound'?`press ${assistKey} or tap Water assist`:'tap Water assist';
  if(start==='mixed')return `First wingman taxis, others fly cover. SOS, then flare at 100 m. Hold within 60 m at 23 kt or less for 3 s. For help, ${assist}.`;
  return `Pilot or Ops sends SOS, then fires a flare when a Catalina is within 100 m. Wingmen, ${approach} within 60 m. Hold 23 kt or less for 3 s. For help, ${assist}.`;
}

export class LobbyUI {
  canPhotograph=()=>false;

  private container: HTMLElement;
  private config: MissionConfig;
  private onLaunch: (config: MissionConfig) => void;
  private lastGamepadSig = '';
  private lastHintSig = '';
  private refreshHints=()=>{};
  private pilotKeys(){
    const seat=this.config.seats.pilot;
    return flightKeys(FlightSettings.shared().controls,seat.control==='gamepad'?seat.gamepadIndex:undefined,this.config.invertPitch);
  }
  private userOverrodePilotSeat = false;
  private currentGamepads: ConnectedGamepadInfo[] = [];
  private remapper = sharedControlRemapper();
  private syncHostedKit=()=>{};
  private mirrorSetup=(_choice:string,_fields:Record<string,unknown>)=>{};
  private beforeRaftDrill?:string;

  public roomView(settings:boolean){
    const root=this.container;
    if(settings)root.dispatchEvent(new Event('room-dismiss'));
    root.classList.remove('solo-browse');
    root.classList.toggle('multi-browse',settings);
    for(const group of ['solo','multi']){
      root.querySelector('#group-'+group)!.setAttribute('aria-expanded',String(group==='multi'));
      root.querySelector<HTMLElement>('#list-'+group)!.hidden=group!=='multi';
    }
    root.scrollTop=0;
    if(!settings)root.dispatchEvent(new Event('room-browse'));
    else{
      const panel=root.querySelector<HTMLElement>('#solo-setup')!;
      panel.scrollTop=0;
      panel.querySelector<HTMLButtonElement>('#close-setup')!.focus({preventScroll:true});
      if(matchMedia('(max-width:700px)').matches)panel.scrollIntoView({block:'start'});
    }
  }
  // The host owns the displayed kit until leaving this room. A roster
  // snapshot cannot distinguish an old A from the last A in A → B → A.
  private hostDraft?:{model:ArenaModelId,weapon:ArenaWeaponId,room:string|null};
  private hostLoadout(deck:boolean){
    const kit=this.hostDraft??net.players.find(p=>p.host)?.arenaLoadout;
    return {model:kit?.model??(deck?'corsair':'catalina'),weapon:kit?.weapon??'fifty_cal'} as const;
  }
  private syncDogfight: (status:HTMLElement)=>void = ()=>{};
  private syncPilotKit=()=>{};
  private finishBattle=false;
  private returnToSolo=false;
  private betaClock?:HTMLElement;
  private betaWarning?:HTMLElement;

  constructor(container: HTMLElement, initialConfig: MissionConfig, onLaunch: (config: MissionConfig) => void,
              private readonly onLeaveMatch: () => void, private readonly onEndMatch: () => void) {
    this.container = container;
    this.config = {
      ...structuredClone(initialConfig),
      weather: initialConfig.weather ?? 'dynamic',
      invertPitch: initialConfig.invertPitch ?? false,
    };
    this.onLaunch = onLaunch;
    // Room links own the initial screen and focus, including on reload.
    const entry = new URLSearchParams(location.search);
    this.container.classList.toggle('solo-browse', entry.get('crew') !== '1' && entry.get('host') !== '1');
    this.render([]);
    const outside=(event:Event)=>{
      if(!(event.target instanceof Element) || event.target.closest('#mode-library,dialog'))return;
      if(this.container.matches('.solo-browse,.multi-browse'))return;
      // Browsing a room is a full menu state. Scrolling the background must not dismiss it.
      if(this.container.querySelector('.room-docked') && !event.target.closest('#btn-hangar,#crew-link-open,#flight-settings-open'))return;
      closeModes(this.container);
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    window.addEventListener('mayday-profile-changed',()=>{
      this.syncPilotKit();
      this.refreshOperation();
      this.showProfile();
    });
    for(const event of [CONTROL_BINDINGS_EVENT,'settings-close']){
      window.addEventListener(event,()=>this.refreshHints());
    }
    document.addEventListener('apply-map-vote',event=>{
      const id=(event as CustomEvent).detail;
      if(!net.isHost || !this.isVisible() || this.container.classList.contains('custom')
        || this.container.querySelector<HTMLElement>('#pacific-options')!.hidden
        || !Object.prototype.hasOwnProperty.call(pacificMaps,id))return;
      const picker=this.container.querySelector<HTMLSelectElement>('#pacific-map')!;
      if(nzFlight(picker.value))return;
      picker.value=id;
      picker.dispatchEvent(new Event('change',{bubbles:true}));
    });
    document.addEventListener('host-loadout-changed',event=>{
      const {model,weapon}=(event as CustomEvent).detail??{};
      if(!net.isHost || !isArenaModelId(model) || !isArenaWeaponId(weapon))return;
      this.hostDraft={model,weapon,room:net.roomCode};
      this.syncHostedKit();
      this.updatePlan();
    });
    net.on('gameEvent',msg=>{
      if(msg.kind!=='flightPlan' || !net.inRoom || net.isHost || msg.from!==net.room?.hostId)return;
      const {choice,fields,brief}=msg.data??{};
      const custom=this.container.querySelector<HTMLElement>('#crew-custom-plan')!;
      custom.textContent=choice==='coop-custom' && typeof brief==='string'?brief.slice(0,320):'';
      custom.hidden=!custom.textContent;
      if(typeof choice==='string' && fields && typeof fields==='object' && !Array.isArray(fields)){
        this.mirrorSetup(choice,fields as Record<string,unknown>);
        // A mirrored select update doesn't emit a DOM change event.
        this.container.dispatchEvent(new Event('flight-selection'));
      }
    });
    net.on('room',()=>{this.syncHostedKit();this.updatePlan();});
    net.on('status',()=>{
      if(!net.inRoom){
        if(this.hostDraft?.room)this.hostDraft=undefined;
        this.updatePlan();
      }
    });
    this.container.addEventListener('change',()=>this.updatePlan());
    this.container.addEventListener('click',event=>{
      if(event.target instanceof Element && event.target.closest('[data-sortie],#btn-custom,#btn-back'))this.updatePlan();
    });
  }

  private showProfile(){
    const profile=activeProfile();
    const rank=careerRank(readCareer(profile.id));
    // Paint and rank unlocks can coincide. Show one goal on the compact button.
    const paint=liveries.find(item=>item.xp===rank.nextXp);
    const goal=paint?paint.name+' paint':rank.nextTitle;
    const next=rank.nextXp!==null && goal ? (rank.nextXp-rank.xp).toLocaleString()+' XP to '+goal : '';
    const current=rank.title+' · '+rank.xp.toLocaleString()+' XP';
    const log=this.container.querySelector<HTMLButtonElement>('#btn-pilot-log')!;
    log.querySelector('#dispatch-profile')!.textContent=net.inRoom?'':profile.name;
    log.querySelector('#dispatch-rank')!.textContent=current;
    log.querySelector('#dispatch-next')!.textContent=next?' · '+next:'';
    log.title=next?current+' · '+next:current;
    this.showWeapon(rank.xp);
    this.showSquad();
  }

  private showWeapon(currentXp?:number){
    const boost=this.container.querySelector<HTMLElement>('#arena-boost');
    if(!boost || boost.hidden)return;
    const xp=currentXp??careerRank(readCareer()).xp;
    const upgraded=xp>=localBoostXp;
    const gun=arenaWeapon(this.container.querySelector<HTMLSelectElement>('#arena-weapon')!.value,upgraded);
    boost.toggleAttribute('data-active',upgraded);
    const bonus=upgraded?'Offline boost +15% active':`Offline +15% at ${localBoostXp} XP`;
    boost.textContent=`${gun.damage} damage · ${Math.round(60000/gun.intervalMs)} rpm · ${bonus}`;
  }

  private refreshOperation(){
    this.container.querySelector('[data-sortie=operation][aria-pressed=true]')?.dispatchEvent(new Event('refreshBrief'));
  }

  public show(paused = false, finishFreeFlight = false, finishLocalBattle = false): void {
    if(!paused)this.refreshOperation();
    this.finishBattle=finishLocalBattle;
    this.container.classList.toggle('solo-pause',finishFreeFlight || finishLocalBattle);
    this.container.classList.toggle('paused', paused);
    this.container.classList.toggle('pause-only',paused);
    this.container.classList.toggle('online-pause',paused && net.inRoom);
    this.container.classList.remove('hidden');
    if(paused){
      this.container.scrollTop=0;
      this.container.querySelector<HTMLButtonElement>('.resume-note')?.focus({preventScroll:true});
    }else if(this.returnToSolo){
      this.returnToSolo=false;
      if(!net.inRoom && !net.joiningRoom && !this.container.matches('.multi-browse,.custom')
        && this.container.querySelector('#list-solo [aria-pressed=true]'))openSolo(this.container);
    }
    this.updatePlan();
    this.showProfile();
  }

  public hide(): void {
    // Record the flight type before leaving a room can clear the network
    // state. A pause or controller change must not consume this return.
    this.returnToSolo=!net.inRoom && !net.joiningRoom;
    closeModes(this.container);
    document.querySelector<HTMLDialogElement>('#photo-mode[open]')?.close();
    document.querySelector<HTMLDialogElement>('#hangar[open]')?.close();
    document.querySelector<HTMLDialogElement>('#pilot-log[open]')?.close();
    this.container.classList.add('hidden');
    this.container.classList.remove('pause-only');
    if(net.isHost)net.sendGameEvent('flightPlan',{brief:''});
  }

  private showSquad(){
    const panel=this.container.querySelector<HTMLElement>('#flight-squad')!;
    const pilots=net.inRoom?net.players.map(p=>({
      name:p.name, self:p.id===net.playerId, ready:p.ready,
      role:(p.host?'Host · ':'')+(p.seat==='none'?'Choosing seat':p.seat)
    })):[{name:activeProfile().name,self:true,ready:true,role:'Solo pilot'}];
    const racing=!this.container.classList.contains('custom') && this.container.querySelector('[data-sortie=coop-canyon][aria-pressed=true]');
    const capacity=racing?canyonPilotLimit:MAX_ROOM_PLAYERS;
    const key=capacity+JSON.stringify(pilots);
    if(panel.dataset.roster===key)return;
    panel.dataset.roster=key;
    panel.classList.toggle('online',net.inRoom);
    panel.querySelector('summary span')!.textContent=net.inRoom?`${pilots.length} / ${capacity}`:'Solo';
    panel.querySelector('ul')!.replaceChildren(...pilots.map(p=>{
      const row=document.createElement('li');
      const badge=document.createElement('b');
      badge.textContent=Array.from(p.name)[0]?.toUpperCase()||'✦';
      const label=document.createElement('div');
      label.textContent=p.name+(p.self?' · You':'');
      const role=document.createElement('small');
      role.textContent=p.role;
      label.append(role);
      const state=document.createElement('em');
      state.textContent=p.ready?'Ready':'Waiting';
      state.classList.toggle('ready',p.ready);
      row.append(badge,label,state);
      return row;
    }));
  }

  // Only the host advertises the draft. Launch still requires a ready roster.
  private updatePlan(){
    this.showSquad();
    const finish=this.container.querySelector<HTMLButtonElement>('#btn-finish-flight')!;
    const leave=this.container.querySelector<HTMLButtonElement>('#pause-leave-match')!;
    leave.hidden=!net.inRoom && (!this.container.classList.contains('paused') || this.container.classList.contains('solo-pause'));
    leave.textContent=net.inRoom?'Leave room':'Exit mission';
    this.container.querySelector<HTMLButtonElement>('#pause-end-match')!.hidden=!net.inRoom || !net.isHost;
    this.container.querySelector<HTMLElement>('.pause-online')!.textContent=net.isHost
      ?'End match returns everyone to this lobby. Leave room exits just for you.'
      :'Online play continues while this menu is open.';
    this.container.querySelector<HTMLButtonElement>('#btn-photo')!.hidden=!this.canPhotograph();
    finish.hidden=net.inRoom || !this.container.classList.contains('solo-pause');
    finish.textContent=this.finishBattle?'End battle & log':'Finish flight & log';
    const status=this.container.querySelector<HTMLElement>('#dispatch-ready')!;
    status.hidden=!net.isHost;
    this.syncDogfight(status);
    const run=this.container.querySelector<HTMLButtonElement>('#btn-run')!;
    run.disabled=false;
    this.betaClock=undefined;
    this.betaWarning=undefined;
    // Keep the host informed after closing the room dialog. The option text
    // stays unchanged so guest briefings still use the canonical map name.
    this.container.querySelectorAll<HTMLOptionElement>('#pacific-map option').forEach(option=>{
      const votes=net.isHost?net.players.filter(p=>p.mapVote===option.value).length:0;
      option.label=option.text+(votes?' · '+votes+(votes===1?' vote':' votes'):'');
    });
    if(!net.isHost || !this.isVisible())return;
    const choice=this.container.querySelector<HTMLButtonElement>('[data-sortie][aria-pressed=true]')!;
    const mode=this.container.classList.contains('custom')?'custom':choice.dataset.sortie;
    const fjord=mode==='fjord';
    const milford=mode==='milford'||fjord;
    const select=(id:string)=>this.container.querySelector<HTMLSelectElement>('#'+id)!;
    const label=(id:string)=>select(id).selectedOptions[0].text;
    const evacuation=mode==='coop-volcano';
    const raft=mode==='tasman' && select('nz-start').value==='rescue';
    const drill=mode==='free' && select('hull-drill').value==='on' && !select('hull-drill').parentElement!.hidden;
    const nature=natureMode(mode);
    const duel=mode==='dogfight' && select('fight-rules').value!=='coop';
    const teams=duel && select('fight-rules').value==='teams';
    const flags=teams && select('team-limit').value==='flags' && select('round-end').value!=='time';
    const quick=duel && select('fight-rules').value==='quick';
    const arena=teams || quick || (duel && select('fight-rules').value==='arena');
    const location=select('pacific-map').value;
    const alpineRescue=mode==='alpine';
    const alpineFlight=mode==='queenstown' || alpineRescue || mode==='wanaka' || milford;
    const tasmanArena=(arena || nature==='tag') && nzFlight(location);
    const wanaka=mode==='wanaka' || (tasmanArena && location==='wanaka');
    const queenstown=mode==='queenstown' || alpineRescue || (tasmanArena && location==='queenstown');
    const needsRefresh=milford?(net.room?.milfordBlocked || (fjord && net.room?.fjordBlocked)):wanaka ? (tasmanArena?net.room?.wanakaBattleBlocked:net.room?.wanakaBlocked) :
      (queenstown && net.room?.queenstownBlocked) || (alpineFlight && net.room?.alpineFlightBlocked)
      || (alpineRescue && net.room?.alpineRescueBlocked);
    const remaining=net.betaSeconds;
    const beta=arena ? remaining : undefined;
    run.disabled=beta===0 || !!needsRefresh;
    const wings=net.players.filter(p=>p.seat==='wingman').length;
    const waiting=net.players.filter(p=>!p.ready || p.seat==='none');
    const race=mode==='coop-canyon';
    const raceIssue=race?canyonRaceIssue(net.players):'';
    if(race && (raceIssue || waiting.length))run.disabled=true;
    if(nature==='tag' && !wings)run.disabled=true;
    if(mode==='tasman' && (raft?waiting.length>0:wings>0))run.disabled=true;
    const reason=needsRefresh?(fjord?'Fjord Pursuit':milford?'Milford Sound':wanaka?'Wānaka':'Queenstown')+' needs the latest game. Ask pilots to refresh and rejoin, or choose another map.'
      : raceIssue?raceIssue:nature==='tag' && !wings?'Air Tag needs a wingman':beta===0?'Beta ended. Leave the room to fly solo.'
      : arena && !wings && !Number(select('bot-enemies').value)?'Add an enemy bot or invite a Wingman':!arena && duel && wings!==1 ? 'Duel needs exactly one wingman'
      : wings && mode==='tasman' && !raft?'Choose the Liferaft drill for wingmen, or switch to Ops or Gunner.'
      : wings && !alpineFlight && !raft && !evacuation && !nature && mode!=='free' && mode!=='dogfight' ? 'Wingmen need Dogfight or Free flight'
      : waiting.length ? 'Waiting for '+waiting.map(p=>p.name).join(', ') : '';
    status.textContent='Room '+net.roomCode+' · '+(net.players.length-waiting.length)+'/'+net.players.length+' ready · '+(reason || 'Clear to launch');
    status.classList.toggle('waiting',!!reason);
    // The detailed rule follows the map. Keep card descriptions out of the room plan.
    const sortieName=mode==='operation'?'Relief operations':evacuation?'Volcanic Evacuation':race?'Canyon Racing':nature?natureNames[nature]:mode==='dogfight'?'Dogfight'
      : drill?'Hull leak drill':mode==='free' && select('naval-count').value==='coastal'?'Coastal Strike'
      : mode==='free' && select('naval-count').value==='blackout'?'Operation Blackout'
      : mode==='free' && select('naval-count').value==='3'?'Naval patrol'
      : mode==='free'?'Free flight'
      : mode==='circuit'?'Circuit':'Rescue';
    const parts=mode==='custom'?['Custom mission',this.config.rescueCount+' to rescue',this.config.mineCount+' mines',
      this.config.enemyFighters+' fighters',this.config.enemyGunboats+' gunboats',this.config.difficulty,this.config.weather.replace(/_/g,' ')]
      : fjord?['Fjord Pursuit','Milford Sound',label('fjord-route'),'F4U Corsair','Scout the boat and evade pursuit']
      : alpineRescue?['Mountain Rescue','Queenstown',label('alpine-route'),label('alpine-entry'),'PBY Catalina','Rescue three hikers']
      : alpineFlight?[milford?'Milford Sound · NZMF':wanaka?'Wānaka · NZWF':'Queenstown · NZQN',label('nz-plane'),label('nz-start'),'Wingmen fly the host aircraft type']
      : mode==='tasman'?['Tasman',label('nz-plane'),label('nz-start')]
      : [sortieName,label('pacific-map')];
    if(mode==='dogfight'){
      const enemies=Number(select(arena?'bot-enemies':'fighter-count').value);
      const allies=teams?Number(select('bot-allies').value):duel?0:Number(select('escort-count').value);
      const timed=arena && select('round-end').value==='time';
      if(quick)parts.push('Quick Play · 5 min free-for-all · 15s vote');
      else{
        if(flags)parts.push('Flag Run · Enemy base → home at 10–1000 m · Shoot down the flag carrier to recover yours · First to 3 or most captures in 5 min · Ties draw');
        else if(!timed && teams && select('team-limit').value==='rotating')parts.push('Island Hop · 3 sectors · Switch every 30s · Hold for 60s total uncontested');
        else if(!timed && teams && select('team-limit').value==='control')parts.push('Hold the Sky · 60s uncontested');
        else if(teams)parts.push('Team Deathmatch');
        else parts.push(arena?'Free-for-all':select('fight-rules').value==='series'?'First to 3':duel?'Duel':'Co-op');
        if(arena && !flags){
          const goal=teams?'team-limit':'ffa-limit';
          if(!timed && Number(select(goal).value))parts.push(label(goal));
          const timing=arenaTimePlan(arena,timed?select('team-minutes').value:'0',beta);
          if(timing)parts.push(timing);
        }
        if(arena)parts.push('Midair collisions '+select('arena-collisions').value);
      }
      const seats=MAX_ROOM_PLAYERS-1-wings;
      if(arena && enemies+allies>seats){
        // The relay alternates Blue then Red, filling any spare slots from either side.
        const blue=Math.min(enemies,Math.max(Math.ceil(seats/2),seats-allies));
        const red=seats-blue;
        const launch=teams?`${blue} Blue AI + ${red} Red AI`:`${blue} enemy AI`;
        status.textContent+=` · At launch ${launch} (${seats} of ${enemies+allies} requested)`;
        parts.push(`At launch ${blue}${enemies?' of '+enemies:''} ${teams?'Blue':'enemy'} AI`+(enemies?' ('+label('enemy-skill')+')':''));
        if(teams)parts.push(red+(allies?' of '+allies:'')+' Red AI'+(allies?' ('+label('ally-skill')+')':''));
      }else{
        parts.push(enemies+(teams?' Blue AI':' enemy AI')+(enemies?' ('+label('enemy-skill')+')':''));
        if(teams || !duel)parts.push(allies+(teams?' Red AI':' friendly AI')+(allies?' ('+label('ally-skill')+')':''));
      }
    }
    if(evacuation)parts.push(label('volcano-difficulty'),label('volcano-incident'));
    if(raft){
      parts.push(label('nz-raft-entry'));
      if(select('nz-raft-entry').value==='bailout')parts.push('Pilot parachutes over open water');
      // A shared plan cannot assume another pilot's key binding.
      if(wings)parts.push(label('nz-rescue-start'),raftPickup(select('nz-rescue-start').value));
      else parts.push(raftBrief,raftCrew);
    }
    if(race)parts.push(label('canyon-direction'),'2–12 pilots · Wingmen only');
    if(nature)parts.push(label('nature-difficulty'),label('nature-cloud'));
    const carrier=select('pacific-start').value==='carrier' && !select('pacific-start').parentElement!.hidden;
    if(arena)parts.push(carrier?'Team carriers · Fighters launch from deck when available':'Individual loadouts');
    else if(carrier)parts.push('CV-47 · '+label('pacific-plane'));
    else if(mode==='free' || mode==='dogfight')parts.push(duel?'PBY Catalina':label('pacific-plane'));
    if(mode==='free' && select('naval-count').value==='breakwater')parts.push('Operation Breakwater · 3 gunboats');
    if(mode==='free' && select('naval-count').value==='coastal')parts.push('1 gunboat + shore battery · Overfly tender at 60–450 m');
    if(mode==='free' && select('naval-count').value==='blackout')parts.push(
      'Radar first → sink 2 of 3 gunboats · Fuel depot first → scout 2 at 60–450 m · Hits alert fighters until the depot falls · Overfly tender at 60–450 m');
    if(mode==='free' && select('naval-count').value==='3')parts.push('3 gunboats');
    if(mode==='free' && !carrier && select('naval-count').value!=='0')parts.push(label('naval-entry'));
    if(drill)parts.push(hullDrillBrief);
    const map=mode==='custom' || tasmanArena?'lagoon':fjord?'milford':alpineRescue?'queenstown':nzFlight(mode)?mode:this.map;
    const formation=mode==='free' || mode==='dogfight';
    const fighter=formation && !duel && select('pacific-plane').value!=='catalina';
    const wingMode=alpineFlight || evacuation || nature || drill || raft?'locked':arena?(carrier?'arenaDeck':'arena'):!formation?'none':duel?'locked':fighter?'fighter':'choice';
    if(beta){
      this.betaClock=document.createElement('span');
      this.betaClock.id='dispatch-beta-clock';
      this.betaClock.setAttribute('role','timer');
      status.append(this.betaClock);
      this.updateBetaClock(beta);
    }else if(!arena && remaining!==undefined){
      this.betaWarning=status;
      if(remaining===0)this.warnBetaExpiry();
    }
    if(arena && beta!==0 && !flags)parts.push('Change aircraft and guns before respawning');
    // Controller edits can be cancelled. Advertise only confirmed choices.
    const loadout=arena?this.hostLoadout(carrier):undefined;
    const leadKit=race?'PBY Catalina · Race setup':raft?'PBY Catalina · Liferaft drill':drill?'PBY Catalina · Hull leak drill':evacuation?'PBY Catalina · Rescue':nature?(nature==='tag'?'F4U Corsair':'PBY Catalina · Water bomber'):loadout?arenaKitLabel(loadout.model,loadout.weapon)
      :duel?'PBY Catalina · Twin .50 · Match rules'
      : fighter?label('pacific-plane')+' · Guns'+(mode==='free'?' · Bombs':'')
      : fjord?'F4U Corsair · Fjord Pursuit'
      : alpineRescue?'PBY Catalina · Mountain Rescue'
      : alpineFlight || (mode==='tasman' && select('nz-plane').value!=='catalina')?label('nz-plane')
      : kitLabel(mode==='run'?{...wingKit(),turret:this.config.loadout.turret}:this.config.loadout);
    // Share only flight controls. Personal settings and room credentials stay local.
    const fields=Object.fromEntries(Array.from(this.container.querySelectorAll<HTMLSelectElement>('#match-fields select:not(#skydive-orders select)'),
      field=>[field.id,field.value]));
    if(mode==='custom')fields['pacific-map']=map;
    if(alpineRescue){fields['nz-plane']='catalina';fields['nz-start']='air';}
    if(fjord){fields['nz-plane']='corsair';fields['nz-start']='air';}
    else delete fields['fjord-route'];
    const plan={choice:mode==='custom'?'coop-custom':choice.dataset.modeChoice,fields,brief:parts.join(' · '),map,tasmanArena:tasmanArena||undefined,
      queenstown:queenstown||undefined,wanaka:wanaka||undefined,milford:milford||undefined,fjord:fjord||undefined,
      selectable:!alpineFlight && !tasmanArena && mode!=='tasman' && mode!=='custom',leadKit,wingMode,loadout};
    net.sendGameEvent('flightPlan',plan);
    this.container.dispatchEvent(new CustomEvent('flight-selection',{bubbles:true,detail:plan}));
  }

  // Read on lobby changes, not on each animation frame. The current DOM
  // holds unsaved selections, including restored pilot and controller edits.
  public previewSelection(){
    const value=(id:string)=>this.container.querySelector<HTMLSelectElement>('#'+id)!.value;
    const active=this.container.querySelector<HTMLElement>('[data-sortie][aria-pressed=true]');
    const custom=this.container.classList.contains('custom') || !!this.container.querySelector('#crew-custom-plan:not([hidden])');
    const sortie=custom?'custom':active?.dataset.sortie==='operation'?active.dataset.leg??'operation':active?.dataset.sortie??'run';
    const rules=sortie==='dogfight'?value('fight-rules'):'';
    const naval=sortie==='free'?value('naval-count'):'0';
    const carrier=(sortie==='free' || rules==='teams') && value('pacific-start')==='carrier' &&
      value('pacific-plane')!=='catalina';
    const nz=nzFlight(sortie);
    const start=nz?value('nz-start'):carrier?'carrier':'air';
    const fjord=sortie==='fjord';
    const plane=sortie==='skydive'?'cessna':fjord||sortie==='qualification'||natureMode(sortie)==='tag'?'corsair':nz?value('nz-plane'):
      sortie==='free'||sortie==='dogfight'?value('pacific-plane'):'catalina';
    const model:NonNullable<MissionConfig['model']>=isFighter(plane)||plane==='cessna'?plane:'catalina';
    const pilot=activeProfile().id;
    const livery=rules==='duel'||rules==='series'?undefined:getLivery(careerRank(readCareer(pilot)).xp,pilot);
    const weather:WeatherPreset=FlightSettings.shared().conditions?.weather??
      (sortie==='custom'?this.config.weather:sortie==='free'?'dynamic':'golden_clear');
    const location=value('pacific-map');
    const milford=sortie==='milford'||fjord;
    const map=sortie==='custom'||sortie==='wanaka'||milford||sortie==='skydive'?'lagoon':nzFlight(location)?location:this.map;
    const wanaka=sortie==='wanaka' || map==='wanaka' || (sortie==='skydive' && value('jump-zone')==='wanaka');
    const queenstown=sortie==='queenstown' || sortie==='alpine' || map==='queenstown';
    const canyon=natureMode(sortie)==='canyon';
    return {map,queenstown,wanaka,milford,fjord,fjordRoute:fjord?Number(value('fjord-route')):undefined,
      skydive:sortie==='skydive',canyonReverse:canyon && value('canyon-direction')==='reverse',
      sortie:canyon?'canyon':sortie==='skydive'||sortie==='alpine'||fjord||nz?'tasman':sortie,model,start,naval,rules,carrier,livery,weather};
  }

  public isVisible(): boolean {
    return !this.container.classList.contains('hidden');
  }

  private warnBetaExpiry(){
    // Existing crews can still launch. The server may shut down mid-flight.
    this.betaWarning?.append(' · Online flights may disconnect soon.');
    this.betaWarning=undefined;
  }

  private updateBetaClock(seconds:number){
    if(!this.betaClock)return;
    if(!seconds){
      // Publish the expired plan once, without resending every clock tick.
      this.updatePlan();
      return;
    }
    const value=' · Beta '+String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
    if(this.betaClock.textContent!==value)this.betaClock.textContent=value;
  }

  public updateGamepads(gamepads: ConnectedGamepadInfo[]): void {
    if (!this.isVisible()) return;
    if(this.betaClock)this.updateBetaClock(net.betaSeconds??0);
    if(this.betaWarning && net.betaSeconds===0)this.warnBetaExpiry();
    this.currentGamepads = gamepads;

    // Auto-assign a newly detected primary USB flight stick / yoke (Alpha, Logitech E3D, etc.) to Pilot
    // — never assign standalone throttles (Bravo) or pedals (Charlie) as the primary seat.
    if (!this.userOverrodePilotSeat && this.config.seats.pilot.control === 'keyboard') {
      const flightStick = gamepads.find(
        (g) => g.deviceRole === 'yoke' || g.deviceRole === 'stick'
      );
      if (flightStick) {
        this.config.seats.pilot = {
          role: 'pilot',
          control: 'gamepad',
          gamepadIndex: flightStick.index,
          label: flightStick.shortName.slice(0, 12).toUpperCase(),
        };
      }
    }

    const sig = gamepads.map((g) => `${g.index}:${g.id}:${g.standard}`).join('|');
    const hintSig=sig+':'+document.documentElement.classList.contains('touch-flight');
    if(hintSig!==this.lastHintSig){
      this.lastHintSig=hintSig;
      this.refreshHints();
    }
    // Keep the live room form and keyboard focus intact until the browser closes.
    if(this.container.querySelector('#crew-link.room-docked'))return;
    if (sig !== this.lastGamepadSig) {
      this.lastGamepadSig = sig;
      this.render(gamepads);
      return;
    }

    // Update live axis telemetry bars without rebuilding DOM
    const telemetryEl = this.container.querySelector('#gamepad-telemetry');
    if (telemetryEl) {
      telemetryEl.innerHTML = this.buildGamepadTelemetryHtml(gamepads);
    }
    const live=this.container.querySelector('#dispatch-rig');
    if(live)live.textContent=this.rigTelemetry(gamepads);
  }

  private rigTelemetry(gamepads:ConnectedGamepadInfo[]){
    const rig=summarizeFlightRig(gamepads);
    return [rig.primary,rig.throttle,rig.pedals].filter(d=>d && !d.standard)
      .map(d=>d!.shortName+' · '+(d!.telemetryText??'')).join(' / ');
  }

  private buildDispatchStickHtml(gamepads: ConnectedGamepadInfo[],labels:string): string {
    if(document.documentElement.classList.contains('touch-flight')) return 'Drag the stick to bank and pull down to climb. Use + / − for power. Tap the camera to change view.';
    if (gamepads.length === 0 || FlightSettings.shared().controls==='keyboard') {
      return keyboardHints();
    }
    const telemetry=this.rigTelemetry(gamepads);
    return (telemetry?'<span id="dispatch-rig">'+hintText(telemetry)+'</span><br>':'')+hintText(labels);
  }

  private buildGamepadTelemetryHtml(gamepads: ConnectedGamepadInfo[]): string {
    if (gamepads.length === 0) {
      return `<div class="muted-note">No USB controllers active yet — move your Honeycomb Alpha/Bravo/Charlie rig, Logitech Extreme 3D Pro, or Xbox controller (or press any button) to wake it, or fly immediately with Keyboard + Mouse.</div>`;
    }
    return gamepads
      .map((gp) => {
        const badge = roleBadge(gp.deviceRole);
        const telemetry = gp.telemetryText ?? `Axes: ${gp.axes.slice(0, 4).join(', ')} | Btns: ${gp.buttonsPressed}`;
        return `
        <div class="gp-chip">
          <div class="gp-name">${badge} [#${gp.index}] ${gp.shortName}</div>
          <div class="gp-axes">${telemetry}</div>
        </div>`;
      })
      .join('');
  }

  private readonly carrierMaps=new Set<PacificMap>();
  private map:PacificMap='lagoon';
  private render(gamepads: ConnectedGamepadInfo[]): void {
    // A controller change or loadout edit rebuilds the lobby. Preserve the
    // advertised sortie and options so the host launches the same match.
    const focus=document.activeElement;
    const restore=focus instanceof HTMLElement && this.container.contains(focus) ? focus : null;
    let multiplayer=this.container.querySelector('[data-mode-group][aria-current=true]')?.getAttribute('data-mode-group')==='multi';
    const previousMode=this.container.querySelector<HTMLElement>('[data-sortie][aria-pressed=true]')?.dataset.sortie;
    const rosterOpen=this.container.querySelector<HTMLDetailsElement>('#bot-roster')?.open;
    const previousOptions=Array.from(this.container.querySelectorAll<HTMLSelectElement>('.dispatch select'),
      field=>({id:field.id,value:field.value}));
    const stats = computeAircraftStats(this.config.loadout);
    const botCounts=Array.from({length:MAX_ROOM_PLAYERS},(_,i)=>`<option value="${i}">${i||'None'}</option>`).join('');
    const skillOptions='<option value="cadet">Cadet</option><option value="veteran" selected>Veteran</option><option value="ace">Ace</option>';

    const buildSeatSelect = (role: CrewRole): string => {
      const seat = this.config.seats[role];
      const currentVal =
        seat.control === 'gamepad' ? `gp:${seat.gamepadIndex}` : seat.control;
      const gpOptions = gamepads
        .map(
          (g) =>
            `<option value="gp:${g.index}" ${currentVal === `gp:${g.index}` ? 'selected' : ''}>[${roleBadge(
              g.deviceRole
            )}] ${g.shortName} (#${g.index})</option>`
        )
        .join('');
      return `
        <select class="seat-select" data-role="${role}">
          <option value="keyboard" ${currentVal === 'keyboard' ? 'selected' : ''}>Keyboard</option>
          ${gpOptions}
          <option value="ai" ${currentVal === 'ai' ? 'selected' : ''}>AI Crewmate (Auto Backfill)</option>
        </select>
      `;
    };

    this.container.innerHTML = `
      <section id="pause-screen" aria-labelledby="pause-title">
        <div class="pause-id"><i aria-hidden="true"></i> Mayday &nbsp; / &nbsp; Pacific</div>
        <h2 id="pause-title"><span>Flight paused</span><span>Flight menu</span></h2>
        <p class="pause-online">Online play continues while this menu is open.</p>
        <div class="pause-buttons">
          <button type="button" class="resume-note">Resume flight <span aria-hidden="true">▶</span></button>
          <button type="button" id="pause-end-match" hidden>End match for all</button>
          <button type="button" id="pause-leave-match" hidden>Leave match</button>
          <button type="button" id="btn-photo" aria-haspopup="dialog" hidden>Photo mode</button>
          <button type="button" id="btn-paused-controls" aria-haspopup="dialog">Key bindings</button>
          <button type="button" id="pause-settings" aria-haspopup="dialog">Settings</button>
          <button type="button" id="pause-log" aria-haspopup="dialog">Pilot logbook</button>
          <button type="button" id="pause-setup">Flight setup</button>
          <button type="button" id="btn-finish-flight" ${net.inRoom || !this.container.classList.contains('solo-pause')?'hidden':''}>${this.finishBattle?'End battle':'Finish flight'} &amp; log</button>
        </div>
      </section>
      <button type="button" id="btn-hangar" aria-label="Hangar" title="Inspect aircraft" aria-haspopup="dialog"><span>Hangar</span></button>
      <section class="dispatch">
        <div class="dispatch-copy">
          <button id="back-to-pause" type="button">Back to pause</button>
          <div class="squadron">${squadronMark}<span>Pacific Rescue Squadron</span></div>
          <h1>MAYDAY<span>PACIFIC</span></h1>
          <details id="flight-squad" ${matchMedia('(min-width:961px) and (min-height:601px)').matches?'open':''}>
            <summary>Squadron <span></span></summary><ul></ul>
          </details>
          ${modeLibrary(this.container.classList)}
          <section id="solo-setup" aria-label="Flight setup">
          <header class="setup-heading">
            <span>Flight setup</span>
            <button type="button" id="close-setup" aria-label="Close flight setup">×</button>
          </header>
          <div id="crew-custom-plan" hidden></div>
          <fieldset id="match-fields" aria-label="Match settings">
          <h2>${dispatchBrief('run')[0]}</h2>
          <p>${dispatchBrief('run')[1]}</p>
          <div id="skydive-orders" hidden>
            <div class="jump-settings">
              <label>Drop zone
                <select id="jump-zone">
                  <option value="motueka">Motueka</option>
                  <option value="wanaka">Wānaka</option>
                </select>
              </label>
              <label>Start
                <select id="jump-start">
                  <option value="run">Fly the climb</option>
                  <option value="exit">Short final</option>
                </select>
              </label>
            </div>
            <p>Tap <strong>Jump</strong>, then <strong>Open chute</strong><span id="jump-key-hint"></span>. Steer with the arrows and hold ▼ at 12 m to flare.</p>
            <small><a href="/terrain-credits.txt" target="_blank" rel="noopener">Mapzen Terrain Tiles</a> · Simulation only</small>
          </div>
          <div id="battle-options" hidden>
            <label class="battle-rule">Game mode
              <select id="fight-rules"><option value="coop">${net.inRoom?'Co-op':'Solo vs bots'}</option><option value="quick">Quick Play</option><option value="duel">Duel · 2 pilots</option><option value="series">First to 3 · 2 pilots</option><option value="arena">Free-for-all · 2–${MAX_ROOM_PLAYERS} pilots</option><option value="teams">Team battle · 2–${MAX_ROOM_PLAYERS} pilots</option></select>
            </label>
            <div id="quick-play-plan" hidden><strong>5 min rounds</strong>Free-for-all first · 15s vote between rounds</div>
            <label class="battle-rule" hidden>Round ends by
              <select id="round-end">
                <option value="kills">Kills</option>
                <option value="time">Time</option>
              </select>
            </label>
            <label class="battle-rule" hidden>Kill target
              <select id="ffa-limit">
                ${[10,15,20,30].map(limit=>`<option value="${limit}">First to ${limit} kills</option>`).join('')}
              </select>
            </label>
            <label class="battle-rule" hidden>Team victory
              <select id="team-limit">
                ${[10,15,20,30].map(limit=>`<option value="${limit}">First to ${limit} kills</option>`).join('')}
                <option value="control">Hold the Sky</option>
                <option value="flags">Flag Run</option>
                <option value="rotating">Island Hop</option>
              </select>
            </label>
            <label class="battle-rule" hidden>Time limit
              <select id="team-minutes">
                ${[5,7,10,15].map(minutes=>`<option value="${minutes}">${minutes} minutes</option>`).join('')}
              </select>
            </label>
            <label hidden>Midair collisions
              <select id="arena-collisions">
                <option value="off">Off</option>
                <option value="on">On · Enemies</option>
              </select>
            </label>
            <details id="battle-brief"><summary>How to play</summary></details>
          </div>
          <div id="pacific-options">
            <svg viewBox="-1100 -1370 2200 2200" aria-hidden="true"></svg>
            <div>
              <label>Map <select id="pacific-map"></select></label>
              <div id="map-brief" aria-live="polite"></div>
              <div id="operation-panel" hidden></div>
              <div id="nature-options" hidden>
                <label hidden>Direction<select id="canyon-direction" aria-describedby="map-brief">
                  <option value="forward">Forward</option><option value="reverse">Reverse</option><option value="random">Surprise</option>
                </select></label>
                <label>Difficulty<select id="nature-difficulty">${skillOptions}</select></label>
                <label>Cloud base<select id="nature-cloud">
                  <option value="120">Low · 120 m</option><option value="350" selected>Normal · 350 m</option><option value="700">High · 700 m</option>
                </select></label>
                <label hidden>Sea state<select id="cargo-weather"><option value="golden_clear">Calm</option><option value="dynamic">Shifting fronts</option></select></label>
                <label hidden>Payload<select id="nature-payload"><option value="random">Dispatch choice</option><option value="0">Medical · Fragile</option><option value="1">Provisions</option><option value="2">Generators · Heavy</option></select></label>
                <span id="nature-plane"></span>
              </div>
              <label id="deck-options" hidden>Approach<select id="deck-assist"><option value="manual">Manual flight</option><option value="guided">Glide assist · You control power</option></select></label>
              <label id="trial-options" hidden>Personal ghost<select id="trial-ghost"><option value="on">Show best run</option><option value="off">Fly alone</option></select></label>
              <div id="volcano-options" hidden>
                <label>Difficulty <select id="volcano-difficulty">${skillOptions}</select></label>
                <label>Incident <select id="volcano-incident" aria-describedby="volcano-incident-note">
                  ${Object.keys(incidentBriefs).map(name=>`<option value="${name}">${name}</option>`).join('')}
                </select></label>
                <div id="volcano-incident-note" aria-live="polite"></div>
              </div>
            </div>
          </div>
          <div id="aircraft-options" hidden>
            <label>Aircraft<select id="pacific-plane" aria-describedby="aircraft-brief"><option value="catalina">PBY Catalina</option>${fighterOptions}<option hidden disabled value="">See Crew</option></select></label>
            <label hidden>Start<select id="pacific-start">
              <option value="air">Airborne</option><option value="carrier">Carrier · CV-47</option>
            </select></label>
            <label hidden>Weapon<select id="arena-weapon" aria-describedby="arena-boost">
              ${Object.values(arenaWeapons).map(g=>`<option value="${g.id}">${g.label}</option>`).join('')}
            </select></label>
            <div id="arena-boost" aria-live="polite" hidden></div>
            <div id="aircraft-brief" aria-live="polite"></div>
            <label id="naval-options" hidden>Naval targets<select id="naval-count"><option value="0">None</option><option value="3">3 gunboats</option><option value="breakwater">Operation Breakwater</option><option value="coastal">Coastal Strike</option><option value="blackout">Operation Blackout</option></select></label>
            <label id="naval-run" hidden>Approach<select id="naval-entry"><option value="high">High · Bomb run</option><option value="low">Low · Torpedo run</option></select></label>
            <label hidden>Hull leak drill<select id="hull-drill"><option value="off">Off</option><option value="on">On · Water start</option></select></label>
          </div>
          <div id="escort-options" hidden>
            <label>Enemy fighters
              <select id="fighter-count"><option value="0" disabled>None</option><option>1</option><option>2</option><option selected>3</option><option>4</option><option>5</option><option>6</option></select>
            </label>
            <label hidden><span>Enemy bots</span><select id="bot-enemies">${botCounts}</select></label>
            <label><span>Enemy skill</span><select id="enemy-skill">${skillOptions}</select></label>
            <label>Friendly AI wingmen
              <select id="escort-count"><option value="0">None</option><option value="1" selected>1 wingman</option><option value="2">2 wingmen</option><option value="3">3 wingmen</option></select>
            </label>
            <label hidden>Red allies<select id="bot-allies">${botCounts}</select></label>
            <label><span>Ally skill</span><select id="ally-skill">${skillOptions}</select></label>
            ${botRosterHtml(MAX_ROOM_PLAYERS-1,rosterOpen)}
          </div>
          <div id="fjord-options" hidden>
            <strong>Milford Sound · F4U Corsair</strong>
            <label>Escape route
              <select id="fjord-route" aria-describedby="fjord-route-note"></select>
            </label>
            <p id="fjord-route-note" aria-live="polite"></p>
            <small><a href="/terrain-credits.txt" target="_blank" rel="noopener">Mapzen + Copernicus DEM</a></small>
          </div>
          <div id="alpine-options" hidden>
            <strong style="color:var(--gold)">Queenstown · PBY Catalina</strong>
            <div style="display:grid;gap:8px;margin:10px 0;font-size:13px">
              <label style="display:grid;gap:4px">Rescue route
                <select id="alpine-route" aria-describedby="alpine-route-note"></select>
              </label>
              <label style="display:grid;gap:4px">Starting point
                <select id="alpine-entry">
                  <option value="search">Ridge search · 6 min</option>
                  <option value="final">Final approach · Practice</option>
                </select>
              </label>
            </div>
            <p id="alpine-route-note" aria-live="polite"></p>
            <small><a href="/terrain-credits.txt" target="_blank" rel="noopener" style="color:inherit">Mapzen Terrain Tiles</a></small>
          </div>
          <div id="nz-options" hidden>
            <label>Aircraft<select id="nz-plane"><option value="cessna">Cessna 172</option>${fighterOptions}<option value="catalina">PBY Catalina</option></select></label>
            <label>Starting position<select id="nz-start"><option value="runway">Runway 02 &middot; Running</option><option value="cold">Runway 02 &middot; Engine off</option><option value="air">Airborne &middot; Final approach</option><option value="abel">Airborne &middot; Abel Tasman</option><option value="mapua">Airborne &middot; Māpua</option><option value="rescue">Liferaft drill · Catalina</option></select></label>
            <label hidden>Raft entry<select id="nz-raft-entry"><option value="sinking">Sinking Catalina</option><option value="bailout">Bailout · 140 m</option></select></label>
            <label hidden>Rescue wingmen<select id="nz-rescue-start"><option value="taxi">Taxi practice · 145 m</option><option value="air">Airborne glide · 2 km</option><option value="mixed">Taxi + airborne cover</option></select></label>
            <span id="nz-gear-hint"></span>
            <span><a href="/terrain-credits.txt" target="_blank" rel="noopener" style="color:inherit">Mapzen Terrain Tiles</a> &middot; Scenery for simulation only</span>
          </div>
          </fieldset>
          <div id="dispatch-ready" hidden role="status"></div>
          <div class="dispatch-actions">
            <div class="dispatch-launch">${sortieIcon('launch')}<button id="btn-run">${dispatchBrief('run')[2]}</button></div>
            <button id="btn-custom">Custom mission</button>
          </div>
          <div class="dispatch-extras">
            <button id="btn-controls">Controls &amp; Keybinds</button>
            <button type="button" id="btn-pilot-log" aria-haspopup="dialog" aria-label="Pilot logbook" aria-describedby="dispatch-rank dispatch-next">
              <span class="dispatch-log-title">Pilot logbook <span id="dispatch-profile"></span></span>
              <span id="dispatch-career"><span id="dispatch-rank"></span><span id="dispatch-next"></span></span>
            </button>
          </div>
          </section>
        </div>
        <div class="dispatch-footer">
          <small id="dispatch-stick-status"></small>
          <div id="dispatch-airframe"></div>
        </div>
      </section>
      <div class="lobby-shell">
        <header class="lobby-header">
          <div>
            <div class="badge-row">
              <button id="btn-back">← BACK</button>
              <span class="tag-cyan">MULTI-CREW + AI BACKFILL</span>
              <span class="tag-green">YOKE · HOTAS · XBOX · KB</span>
            </div>
            <h1>MAYDAY: PACIFIC</h1>
            <p class="subtitle">WWII PBY Catalina Flying-Boat Rescue, Sea-Mine Defusal &amp; Patrol Crew</p>
          </div>
          <button id="btn-launch" class="btn-launch">LAUNCH MISSION ▸</button>
        </header>

        <div class="lobby-grid">
          <!-- Column 1: Crew Roster & Flight Preferences -->
          <section class="panel">
            <h2>1. CREW ROSTER (HUMANS + AI)</h2>
            <p class="panel-hint">Assign USB flight yokes, gamepads, or Keyboard to any seat. Leave any seat on <strong>AI Crewmate</strong> to backfill automatically.</p>

            <div class="seat-card">
              <div class="seat-title"><span>PILOT (HELM)</span><span class="seat-sub">Aerobatics · Water Landings</span></div>
              ${buildSeatSelect('pilot')}
            </div>

            <div class="seat-card">
              <div class="seat-title"><span>GUNNER (DEFENSE)</span><span class="seat-sub">Turrets · Fighter Intercepts</span></div>
              ${buildSeatSelect('gunner')}
            </div>

            <div class="seat-card">
              <div class="seat-title"><span>OPS / RESCUE</span><span class="seat-sub">Winch · Mines · Repairs</span></div>
              ${buildSeatSelect('ops')}
            </div>

            <label class="checkbox-row">
              <input id="chk-invert-pitch" type="checkbox" ${this.config.invertPitch ? 'checked' : ''} />
              <span class="checkbox-text">
                <strong>Invert Pitch Axis</strong>
                <small>Pull back / S = Nose Up (toggle in-flight with <code>I</code>)</small>
              </span>
            </label>

            <div class="telemetry-box">
              <div class="telemetry-title">LIVE CONTROLLERS DETECTED</div>
              <div id="gamepad-telemetry">${this.buildGamepadTelemetryHtml(gamepads)}</div>
              <button type="button" id="btn-lobby-remap" class="remap-btn" style="margin-top:8px;width:100%">Remap Keys, Axes &amp; Buttons</button>
            </div>
          </section>

          <!-- Column 2: Modular Catalina Loadout -->
          <section class="panel">
            <h2>2. PBY CATALINA LOADOUT</h2>
            <p class="panel-hint">Customize your flying boat — updates both the 3D craft and live aerodynamics.</p>

            <label class="field">
              <span>Airframe Variant</span>
              <select id="sel-airframe">
                <option value="rescue" ${this.config.loadout.airframe === 'rescue' ? 'selected' : ''}>PBY-5 Rescue (Balanced + Fast Winch)</option>
                <option value="gunship" ${this.config.loadout.airframe === 'gunship' ? 'selected' : ''}>PBY-5A Gunship (+55 Armor)</option>
                <option value="scout" ${this.config.loadout.airframe === 'scout' ? 'selected' : ''}>XP-44 Scout (High Speed &amp; Agility)</option>
              </select>
            </label>

            <label class="field">
              <span>Turret Armament</span>
              <select id="sel-turret">
                <option value="fifty_cal" ${this.config.loadout.turret === 'fifty_cal' ? 'selected' : ''}>Twin .50 Cal (Rapid Golden Tracers)</option>
                <option value="autocannon" ${this.config.loadout.turret === 'autocannon' ? 'selected' : ''}>20mm Autocannon (High Damage)</option>
                <option value="flak" ${this.config.loadout.turret === 'flak' ? 'selected' : ''}>Flak Burster (AA Proximity Splash)</option>
              </select>
            </label>

            <label class="field">
              <span>Twin Radial Engines</span>
              <select id="sel-engines">
                <option value="standard" ${this.config.loadout.engines === 'standard' ? 'selected' : ''}>Standard Twin Wasps</option>
                <option value="supercharged" ${this.config.loadout.engines === 'supercharged' ? 'selected' : ''}>Supercharged Radials (+Thrust &amp; Speed)</option>
              </select>
            </label>

            <label class="field">
              <span>Ops Specialist Gear</span>
              <select id="sel-ops">
                <option value="fast_winch" ${this.config.loadout.opsGear === 'fast_winch' ? 'selected' : ''}>Fast Rescue Winch (+45% Speed)</option>
                <option value="rapid_defuser" ${this.config.loadout.opsGear === 'rapid_defuser' ? 'selected' : ''}>Rapid Mine Defuser (+50% Speed)</option>
                <option value="reinforced_hull" ${this.config.loadout.opsGear === 'reinforced_hull' ? 'selected' : ''}>Reinforced Hull Plating (+45 HP)</option>
              </select>
            </label>

            <div class="stat-bars">
              <div class="stat-row"><span>Top Speed</span><div class="bar"><i style="width:${Math.min(100, (stats.maxSpeed / 92) * 100)}%"></i></div><span>${Math.round(stats.maxSpeed * 1.94)} KT</span></div>
              <div class="stat-row"><span>Hull Armor</span><div class="bar"><i style="width:${Math.min(100, (stats.maxHull / 240) * 100)}%"></i></div><span>${stats.maxHull}</span></div>
              <div class="stat-row"><span>Firepower</span><div class="bar"><i style="width:${Math.min(100, ((stats.bulletDamage * stats.fireRate) / 180) * 100)}%"></i></div><span>${Math.round(stats.bulletDamage * stats.fireRate)}</span></div>
            </div>
          </section>

          <!-- Column 3: Sector Weather, Opposing AI & Flight Reference -->
          <section class="panel">
            <h2>3. SECTOR, WEATHER &amp; AI</h2>

            <label class="field">
              <span>Pacific Weather Preset</span>
              <select id="sel-weather">
                <option value="golden_clear" ${this.config.weather === 'golden_clear' ? 'selected' : ''}>Golden Hour Clear (Calm Swell &amp; Trade Winds)</option>
                <option value="tropical_squall" ${this.config.weather === 'tropical_squall' ? 'selected' : ''}>Tropical Squall (Heavy Waves, Gusts &amp; Rain)</option>
                <option value="dynamic" ${this.config.weather === 'dynamic' ? 'selected' : ''}>Dynamic Pacific Weather (Shifting Fronts)</option>
              </select>
            </label>

            <label class="field">
              <span>AI Difficulty</span>
              <select id="sel-diff">
                <option value="cadet" ${this.config.difficulty === 'cadet' ? 'selected' : ''}>Cadet (Relaxed)</option>
                <option value="veteran" ${this.config.difficulty === 'veteran' ? 'selected' : ''}>Veteran (Balanced)</option>
                <option value="ace" ${this.config.difficulty === 'ace' ? 'selected' : ''}>Ace (Intense Dogfights)</option>
              </select>
            </label>

            <div class="slider-grid">
              <label class="slider-field">
                <div class="slider-top"><span>AI Fighters</span><strong>${this.config.enemyFighters}</strong></div>
                <input id="rng-fighters" type="range" min="0" max="6" value="${this.config.enemyFighters}" />
              </label>

              <label class="slider-field">
                <div class="slider-top"><span>AI Gunboats</span><strong>${this.config.enemyGunboats}</strong></div>
                <input id="rng-gunboats" type="range" min="0" max="3" value="${this.config.enemyGunboats}" />
              </label>

              <label class="slider-field">
                <div class="slider-top"><span>Downed Pilots</span><strong>${this.config.rescueCount}</strong></div>
                <input id="rng-rescues" type="range" min="1" max="4" value="${this.config.rescueCount}" />
              </label>

              <label class="slider-field">
                <div class="slider-top"><span>Sea Mines</span><strong>${this.config.mineCount}</strong></div>
                <input id="rng-mines" type="range" min="0" max="4" value="${this.config.mineCount}" />
              </label>
            </div>
            <p class="panel-hint" id="reinforcement-brief" role="status"></p>

            <div class="controls-card">
              <div class="controls-title">FLIGHT &amp; CREW CONTROLS (IL-2 STYLE)</div>
              <div id="pilot-shortcuts"></div>
              <div id="crew-shortcuts"></div>
              <div class="controls-tip">Use landing flaps for slow wave touchdowns. Watch the angle of attack and feel for buffet in tight turns.</div>
            </div>
          </section>
        </div>
      </div>
    `;

    // Bind events
    this.container.querySelectorAll<HTMLSelectElement>('.seat-select').forEach((sel) => {
      sel.addEventListener('change', () => {
        const role = sel.dataset.role as CrewRole;
        if (role === 'pilot') this.userOverrodePilotSeat = true;
        const val = sel.value;
        if (val === 'ai') {
          this.config.seats[role] = { role, control: 'ai', gamepadIndex: -1, label: 'AI' };
        } else if (val === 'keyboard') {
          this.config.seats[role] = {
            role,
            control: 'keyboard',
            gamepadIndex: -1,
            label: role === 'gunner' ? 'MOUSE' : 'KB',
          };
        } else if (val.startsWith('gp:')) {
          const idx = Number(val.slice(3));
          const gp = gamepads.find((g) => g.index === idx);
          this.config.seats[role] = {
            role,
            control: 'gamepad',
            gamepadIndex: idx,
            label: gp ? gp.shortName.slice(0, 12).toUpperCase() : `PAD #${idx}`,
          };
        }
        if(role==='pilot')this.refreshHints();
      });
    });

    this.container.querySelector<HTMLInputElement>('#chk-invert-pitch')?.addEventListener('change', (e) => {
      this.config.invertPitch = (e.target as HTMLInputElement).checked;
      this.refreshHints();
    });

    this.container.querySelector<HTMLSelectElement>('#sel-weather')?.addEventListener('change', (e) => {
      this.config.weather = (e.target as HTMLSelectElement).value as WeatherPreset;
    });

    this.container.querySelector<HTMLSelectElement>('#sel-airframe')?.addEventListener('change', (e) => {
      this.config.loadout.airframe = (e.target as HTMLSelectElement).value as AirframeVariant;
      this.render(gamepads);
    });
    this.container.querySelector<HTMLSelectElement>('#sel-turret')?.addEventListener('change', (e) => {
      this.config.loadout.turret = (e.target as HTMLSelectElement).value as TurretVariant;
      this.render(gamepads);
    });
    this.container.querySelector<HTMLSelectElement>('#sel-engines')?.addEventListener('change', (e) => {
      this.config.loadout.engines = (e.target as HTMLSelectElement).value as EngineVariant;
      this.render(gamepads);
    });
    this.container.querySelector<HTMLSelectElement>('#sel-ops')?.addEventListener('change', (e) => {
      this.config.loadout.opsGear = (e.target as HTMLSelectElement).value as OpsGearVariant;
      this.render(gamepads);
    });
    const waveBrief=this.container.querySelector<HTMLElement>('#reinforcement-brief')!;
    const updateWaves=()=>{
      const {difficulty,enemyFighters,enemyGunboats,rescueCount,mineCount}=this.config;
      const ace=difficulty==='ace', objectives=rescueCount+mineCount;
      const midway=objectives<=1?'':!ace?'One fighter joins midway through the mission. '
        : objectives<4?'Two fighters and a gunboat join mid-mission. ':'Up to two fighter waves and a gunboat join mid-mission. ';
      const text=!enemyFighters && !enemyGunboats?'No enemy patrols or reinforcements.'
        : difficulty==='cadet'?'Starting patrols only. No reinforcements.'
        : midway+'Finish outside tender cover and '+(ace?'two fighters pursue':'one fighter pursues')+' you home.';
      if(waveBrief.textContent!==text)waveBrief.textContent=text;
    };
    updateWaves();
    this.container.querySelector<HTMLSelectElement>('#sel-diff')?.addEventListener('change', (e) => {
      this.config.difficulty = (e.target as HTMLSelectElement).value as Difficulty;
      updateWaves();
    });

    const bindSlider = (id: string, key: 'enemyFighters' | 'enemyGunboats' | 'rescueCount' | 'mineCount') => {
      this.container.querySelector<HTMLInputElement>(id)?.addEventListener('input', (e) => {
        const slider=e.currentTarget as HTMLInputElement;
        this.config[key]=slider.valueAsNumber;
        // Keep focus and pointer capture while the player drags the slider.
        slider.closest('label')!.querySelector('strong')!.textContent=slider.value;
        updateWaves();
      });
    };
    bindSlider('#rng-fighters', 'enemyFighters');
    bindSlider('#rng-gunboats', 'enemyGunboats');
    bindSlider('#rng-rescues', 'rescueCount');
    bindSlider('#rng-mines', 'mineCount');

    this.container.querySelector('#btn-custom')?.addEventListener('click', () => {
      closeModes(this.container);
      this.container.classList.add('custom');
      this.container.scrollTop = 0;
    });
    this.showProfile();
    this.container.querySelector('#btn-pilot-log')?.addEventListener('click',()=>{
      openPilotLog(()=>net.inRoom || net.joiningRoom || net.status==='connecting' || this.container.classList.contains('paused'));
    });
    this.container.querySelector('#pause-log')!.addEventListener('click',()=>openPilotLog(()=>true));
    this.container.querySelector('#pause-end-match')!.addEventListener('click',()=>{
      if(this.container.classList.contains('pause-only') && net.isHost)this.onEndMatch();
    });
    this.container.querySelector('#pause-leave-match')!.addEventListener('click',()=>{
      if(!this.container.classList.contains('pause-only'))return;
      this.onLeaveMatch();
    });
    this.container.querySelector('#pause-setup')!.addEventListener('click',()=>{
      this.container.classList.remove('pause-only','custom');
      this.container.querySelector<HTMLButtonElement>('#back-to-pause')!.focus();
    });
    this.container.querySelector('#back-to-pause')!.addEventListener('click',()=>{
      this.container.classList.add('pause-only');
      this.container.scrollTop=0;
      this.container.querySelector<HTMLButtonElement>('.resume-note')!.focus();
    });
    this.container.querySelector('#btn-paused-controls')?.addEventListener('click',()=>this.remapper.open());
    this.container.querySelector('#btn-controls')?.addEventListener('click', () => {
      this.remapper.open();
    });
    this.container.querySelector('#btn-lobby-remap')?.addEventListener('click', () => {
      this.remapper.open();
    });
    this.container.querySelector('#btn-back')?.addEventListener('click', () => this.container.classList.remove('custom'));
    const run = this.container.querySelector<HTMLButtonElement>('#btn-run')!;
    const title = this.container.querySelector<HTMLElement>('.dispatch h2')!;
    const briefing = this.container.querySelector<HTMLElement>('.dispatch p')!;
    bindSortieKeys(this.container);
    const plate=this.container.querySelector<HTMLElement>('#dispatch-airframe')!;
    const selectedPlane=()=>{
      const mode=this.container.querySelector<HTMLElement>('[data-sortie][aria-pressed=true]')?.dataset.sortie;
      if(mode==='skydive')return 'cessna';
      if(mode==='fjord')return 'corsair';
      const model=nzFlight(mode)?'nz-plane':mode==='free'||mode==='dogfight'?'pacific-plane':null;
      return model?this.container.querySelector<HTMLSelectElement>('#'+model)!.value || 'catalina':'catalina';
    };
    const inspect=this.container.querySelector<HTMLButtonElement>('#btn-hangar')!;
    inspect.onclick=async()=>{
      if(inspect.ariaBusy==='true'||document.querySelector('dialog[open]'))return;
      inspect.ariaBusy='true';
      try{
        const {openHangar}=await import('./Hangar');
        if(inspect.isConnected && inspect.getClientRects().length && !document.querySelector('dialog[open]')){
          openHangar(selectedPlane());
        }
      }catch{
        inspect.title='Unable to load the hangar. Check your connection and retry.';
        inspect.querySelector('span')!.textContent='Retry';
      }finally{
        inspect.ariaBusy='false';
      }
    };
    const updatePlate=()=>{
      plate.innerHTML=dispatchPlate(selectedPlane());
    };
    const nzPlane=this.container.querySelector<HTMLSelectElement>('#nz-plane')!;
    const nzStart=this.container.querySelector<HTMLSelectElement>('#nz-start')!;
    const jumpOrders=this.container.querySelector<HTMLElement>('#skydive-orders')!;
    const jumpZone=jumpOrders.querySelector<HTMLSelectElement>('#jump-zone')!;
    const jumpStart=jumpOrders.querySelector<HTMLSelectElement>('#jump-start')!;
    jumpZone.onchange=jumpStart.onchange=()=>{
      [title.textContent,briefing.textContent]=brief('skydive');
      preview();
    };
    const fjordOptions=this.container.querySelector<HTMLElement>('#fjord-options')!;
    const fjordRoute=fjordOptions.querySelector<HTMLSelectElement>('#fjord-route')!;
    fjordRoutes.forEach((route,i)=>fjordRoute.add(new Option(route.name,String(i))));
    const describeFjord=()=>{
      const {points,start}=fjordRoutes[fjordRoute.selectedIndex];
      let metres=0;
      for(const [index,point] of points.entries()){
        const previous=index?points[index-1]:start;
        metres+=Math.hypot(point.x-previous.x,point.z-previous.z);
      }
      fjordOptions.querySelector('#fjord-route-note')!.textContent=
        `${(metres/1000).toFixed(1)} km · ${points[1].name} → ${points[points.length-1].name} · ${fjordLockSeconds(fjordRoute.selectedIndex)} s lock`;
    };
    fjordRoute.onchange=describeFjord;
    const alpineOptions=this.container.querySelector<HTMLElement>('#alpine-options')!;
    const alpineRoute=alpineOptions.querySelector<HTMLSelectElement>('#alpine-route')!;
    const alpineEntry=alpineOptions.querySelector<HTMLSelectElement>('#alpine-entry')!;
    alpineRoutes.forEach((route,i)=>alpineRoute.add(new Option(route.name,String(i))));
    const rescuePlan=()=>({
      route:Math.max(0,alpineRoute.selectedIndex),
      practice:alpineEntry.value==='final',
    });
    const describeRoute=()=>{
      const {route,practice}=rescuePlan();
      const note=alpineOptions.querySelector<HTMLElement>('#alpine-route-note')!;
      note.textContent=practice?'Skip the ridge search and practise landing near the raft.':alpineRoutes[route].brief;
    };
    alpineRoute.onchange=alpineEntry.onchange=()=>{
      describeRoute();
      briefing.textContent=brief('alpine')[1];
    };
    // Install the region's options before applying shared or restored values.
    const motuekaStarts=Array.from(nzStart.options);
    const queenstownStarts=[
      new Option('Runway · Running','runway'),new Option('Runway · Engine off','cold'),
      new Option('Airborne · Final approach','air'),new Option('Queenstown Bay','bay'),
      new Option('The Remarkables','peaks')
    ];
    const regionStarts={
      tasman:motuekaStarts,queenstown:queenstownStarts,
      milford:[
        new Option('Milford Sound · Piopiotahi','bay'),new Option('Mitre Peak','peaks'),
        new Option('Stirling Falls','falls'),new Option('NZMF · Final approach','air'),
        new Option('NZMF · Engine off','cold'),new Option('NZMF · Running','runway')
      ],
      wanaka:[
        new Option('Runway · Running','runway'),new Option('Runway · Engine off','cold'),
        new Option('NZWF · Final approach','air'),new Option('Glendhu Bay','bay'),
        new Option('Roys Peak','peaks'),new Option('Lake Hāwea','hawea')
      ]
    };
    let nzRegion:keyof typeof regionStarts='tasman';
    const selectRegion=(mode?:string)=>{
      const region=mode==='queenstown'||mode==='wanaka'||mode==='milford'?mode:'tasman';
      if(nzRegion===region)return;
      nzRegion=region;
      this.container.querySelector('#nz-options a')!.textContent=region==='milford'?'Mapzen + Copernicus DEM':'Mapzen Terrain Tiles';
      nzStart.replaceChildren(...regionStarts[region]);
    };
    const raftEntry=this.container.querySelector<HTMLSelectElement>('#nz-raft-entry')!;
    const rescueStart=this.container.querySelector<HTMLSelectElement>('#nz-rescue-start')!;
    nzPlane.addEventListener('change',updatePlate);
    const syncTasman=()=>{
      const rescue=nzStart.value==='rescue';
      if(rescue){
        this.beforeRaftDrill??=nzPlane.value;
        nzPlane.value='catalina';
      }else if(this.beforeRaftDrill){
        if(!guest())nzPlane.value=this.beforeRaftDrill;
        this.beforeRaftDrill=undefined;
      }
      nzPlane.disabled=rescue;
      raftEntry.parentElement!.hidden=!rescue;
      rescueStart.parentElement!.hidden=!rescue || !(net.inRoom || multiplayer);
      this.container.querySelector<HTMLElement>('#nz-gear-hint')!.hidden=rescue;
      updatePlate();
    };
    nzStart.onchange=raftEntry.onchange=rescueStart.onchange=()=>{
      syncTasman();
      [title.textContent,briefing.textContent]=brief(nzRegion);
    };
    updatePlate();
    const maps=this.container.querySelector<HTMLElement>('#pacific-options')!;
    const direction=maps.querySelector<HTMLSelectElement>('#canyon-direction')!;
    const ghost=maps.querySelector<HTMLSelectElement>('#trial-ghost')!;
    const picker=maps.querySelector('select')!;
    for(const [id,region] of Object.entries(pacificMaps))picker.add(new Option(region.name,id));
    const nzMaps=[new Option('Tasman · Motueka','tasman'),new Option('Queenstown · NZQN','queenstown'),new Option('Wānaka · NZWF','wanaka')];
    for(const option of nzMaps){
      option.disabled=option.hidden=true;
      picker.add(option);
    }
    const nzMapSelected=()=>nzFlight(picker.value);
    picker.value=this.map;
    let sortie: MissionConfig['sortie'];
    const preview=()=>{
      if(nzMapSelected()){
        const alpine=picker.value==='queenstown';
        const wanaka=picker.value==='wanaka';
        this.container.dataset.map=picker.value;
        maps.querySelector('#map-brief')!.textContent=wanaka?'New Zealand · Glendhu Bay, Lake Wānaka · Airborne start':
          alpine?'New Zealand · Lake Wakatipu and the Remarkables · Airborne start':
          'New Zealand · Motueka airfield and coastal hills · Airborne start';
        const chart=maps.querySelector('svg')!;
        chart.setAttribute('viewBox','-50 -50 100 100');
        chart.innerHTML=wanaka?`<g stroke="none" fill="none">
          <circle r="49" fill="#547661"/>
          <path d="M-34 -30L-20 -14 -17 -21 -19 -39 -10 -45 -9 -27 -2 -22 -6 -9 -17 5 -30 9 -24 0 -26 -10 -39 -21Z
            M3 -42L12 -43 20 -27 14 -7 8 -2 7 -13 10 -25Z" fill="#0c394c" stroke="#a1ecd5" stroke-width="2"/>
          <path d="M-41 20L-29 4 -18 20ZM12 2L26 -16 39 2Z" fill="#b8b796"/>
          <path d="M-35 12L-29 4 -24 12 -30 10ZM20 -8L26 -16 32 -8 26 -10Z" fill="#f6ffee"/>
          <g transform="translate(5 18) rotate(140)"><rect x="-3" y="-13" width="6" height="26" fill="#203640" stroke="#ffcd68" stroke-width="2"/>
          <path d="M0 -10V10" stroke="#fff6d9" stroke-width="2" stroke-dasharray="4 2"/></g>
          <path d="M0 -49L3 -42L0 -43L-3 -42Z" fill="#ffdb8c"/>
        </g>`:alpine?`<g stroke="none" fill="none">
          <circle r="49" fill="#467668"/>
          <path d="M-45 -16L-27 -4 -20 9 -10 2 0 4 -11 11 -19 17 -12 32 -6 44 -19 40 -29 15 -35 0Z" fill="#0c394c" stroke="#a1ecd5" stroke-width="2"/>
          <path d="M-33 -21L-19 -36 -8 -21M7 26L19 8 25 17 31 13 37 29Z" fill="#a9aa95"/>
          <path d="M-26 -28L-19 -36 -13 -28 -20 -30ZM13 17L19 8 25 17 19 14Z" fill="#f6ffee"/>
          <g transform="rotate(78)"><rect x="-4" y="-16" width="8" height="32" fill="#203640" stroke="#ffcd68" stroke-width="2"/>
          <path d="M0 -13V13" stroke="#fff6d9" stroke-width="2" stroke-dasharray="5 3"/></g>
          <path d="M0 -49L3 -42L0 -43L-3 -42Z" fill="#ffdb8c"/>
        </g>`:`<g stroke="none" fill="none">
          <circle r="49" fill="#0c394c"/>
          <path d="M-22 -43Q0 -30 9 -34L19 -14 13 0 31 11 25 23 31 37A49 49 0 0 1 -22 -43" fill="#438c80" stroke="#a1ecd5" stroke-width="2"/>
          <path d="M-36 -15L-24 -31 -15 -19 -9 -25 0 -12 -11 1 -24 -6 -35 13 -42 5Z" fill="#92a563"/>
          <g transform="rotate(20)"><rect x="-7" y="-26" width="14" height="52" fill="#203640" stroke="#ffcd68" stroke-width="2"/>
          <path d="M0 -22V22" stroke="#fff6d9" stroke-width="2" stroke-dasharray="6 4"/></g>
          <path d="M0 -49L3 -42L0 -43L-3 -42Z" fill="#ffdb8c"/>
        </g>`;
        return;
      }
      this.map=readPacificMap(picker.value);
      const region=pacificMaps[this.map];
      this.container.dataset.map=!jumpOrders.hidden?(jumpZone.value==='wanaka'?'wanaka':'tasman'):
        !fjordOptions.hidden?'milford':!alpineOptions.hidden?'queenstown':maps.hidden?nzRegion:this.map;
      maps.querySelector('#map-brief')!.textContent=region.description;
      drawDispatchMap(maps.querySelector('svg')!,this.map,sortie==='circuit');
      if(sortie==='circuit'){
        const course=courses[this.map];
        title.textContent='04  /  '+course.name;
        maps.querySelector('#map-brief')!.textContent=course.points.length+' gates · '+region.description;
      }else if(!direction.parentElement!.hidden){
        // Canyon gates use chart coordinates, independent of terrain sampling.
        const {origin,gates}=itinerary('canyon',this.map,direction.value==='reverse'?1:0,()=>0);
        const length=gates.reduce((sum,g,i)=>sum+metres(g,gates[i-1]??origin),0);
        const first=gates[0];
        const start=direction.value==='random'?'Direction drawn at launch':
          'First arch · '+first.name+' at '+first.y+' m';
        const arches=gates.filter(g=>!g.maneuver).length;
        maps.querySelector('#map-brief')!.textContent=(length/1000).toFixed(1)+' km · '+arches+' arches · '+(gates.length-arches)+' open gates · '+start;
      }
    };
    direction.onchange=preview;
    preview();
    const rules=this.container.querySelector<HTMLSelectElement>('#fight-rules')!;
    const teamLimit=this.container.querySelector<HTMLSelectElement>('#team-limit')!;
    const roundEnd=this.container.querySelector<HTMLSelectElement>('#round-end')!;
    // Leave the last Pacific choice and its carrier preference untouched.
    // Sector, flag and playlist layouts still depend on Pacific landmarks.
    const syncMaps=(mode?:string)=>{
      const tdm=rules.value==='teams' && (roundEnd.value==='time' || !['control','rotating','flags'].includes(teamLimit.value));
      const available=natureMode(mode)==='tag' || (mode==='dogfight' && (rules.value==='arena'||tdm));
      for(const option of nzMaps)option.disabled=option.hidden=!available;
      if(!available && nzMapSelected()){
        picker.value=this.map;
        preview();
        return true;
      }
      return false;
    };
    const ffaLimit=this.container.querySelector<HTMLSelectElement>('#ffa-limit')!;
    const target=()=>rules.value==='teams'?teamLimit:ffaLimit;
    const teamMinutes=this.container.querySelector<HTMLSelectElement>('#team-minutes')!;
    const collisions=this.container.querySelector<HTMLSelectElement>('#arena-collisions')!;
    const fighters=this.container.querySelector<HTMLSelectElement>('#fighter-count')!;
    const escort=this.container.querySelector<HTMLSelectElement>('#escort-count')!;
    const plane=this.container.querySelector<HTMLSelectElement>('#pacific-plane')!;
    const tip=this.container.querySelector<HTMLElement>('#aircraft-brief')!;
    const launch=this.container.querySelector<HTMLSelectElement>('#pacific-start')!;
    const starts=this.carrierMaps;
    const canLaunch=()=>isFighter(plane.value) && plane.value!=='mitchell';
    const entry=this.container.querySelector<HTMLSelectElement>('#naval-entry')!;
    const drill=this.container.querySelector<HTMLSelectElement>('#hull-drill')!;
    const canDrill=(mode?:string)=>mode==='free' && plane.value==='catalina' && launch.value==='air' && naval.value==='0';
    const drilling=(mode?:string)=>canDrill(mode) && drill.value==='on';
    const shoreMission=()=>naval.value==='breakwater' || naval.value==='coastal' || naval.value==='blackout';
    const deckBrief=()=>{
      const power=this.pilotKeys()('throttleUp');
      const control=document.documentElement.classList.contains('touch-flight')?'Hold + to increase power.'
        :power==='Throttle'||power==='Unbound'?'Use your throttle.':`Hold ${power} or use your throttle.`;
      return 'Advance to 90% power to launch. '+control;
    };
    const syncStart=(mode?:string)=>{
      const teams=mode==='dogfight' && rules.value==='teams';
      const free=mode==='free' && !shoreMission();
      const available=!nzMapSelected() && (teams || free);
      launch.parentElement!.hidden=!available;
      launch.options[1].text=teams?'Team carriers':'Carrier · CV-47';
      const deck=available && starts.has(this.map);
      launch.value=deck?'carrier':'air';
      drill.parentElement!.hidden=!canDrill(mode);
      if(drill.parentElement!.hidden)drill.value='off';
      launch.options[0].text=drilling(mode)?'Water · Drill':'Airborne';
      entry.parentElement!.hidden=deck || mode!=='free' || naval.value==='0';
      if(deck && !canLaunch() && !(teams && (net.inRoom || multiplayer))){
        plane.value='corsair';
        showHandling();
      }
      if(deck){
        tip.hidden=false;
        tip.textContent=teams && !canLaunch()?'Catalinas start airborne. Choose a fighter to launch from the deck.':
          teams?'One launch lane per side. Other pilots and bots start airborne.':
          'CV-47 · Keep power up through launch. Climb away and retract the gear.';
      }
      if(free){
        const [heading,description]=brief('free');
        title.textContent=heading;
        briefing.textContent=deck?deckBrief():description;
      }
      if(!nzMapSelected())drawDispatchMap(maps.querySelector('svg')!,this.map,mode==='circuit',
        deck && free?carrierSite(this.map):undefined,deck && teams?teamCarrierSites(this.map,goal()==='flags'):undefined);
    };
    launch.onchange=()=>{
      if(launch.value==='carrier')starts.add(this.map);
      else starts.delete(this.map);
      if((net.isHost || multiplayer) && sortie==='dogfight' && rules.value==='teams'){
        syncAircraft(sortie);
        return;
      }
      showHandling();
      syncStart(sortie);
      this.updatePlan();
    };
    const guest=()=>net.inRoom && !net.isHost;
    const duelMode=(mode?:string)=>mode==='dogfight' && (rules.value==='duel' || rules.value==='series');
    const aircraftNote=(mode?:string)=>{
      if(duelMode(mode))return 'Both duel pilots fly the PBY Catalina. Choose a team battle or Free-for-all to switch aircraft.';
      if(!guest())return isFighter(plane.value)?fighterCatalog[plane.value].tip:'';
      if(mode!=='dogfight' || !isArena())return 'The host chooses the aircraft for this flight. Open Crew to check your role and loadout.';
      return net.mySeat==='wingman'
        ?'The host sets the match. Open Crew to choose your aircraft and weapon under Launch loadout.'
        :'The host sets the match. Open Crew and choose Wingman to fly your own aircraft.';
    };
    const showHandling=(mode:string|undefined=sortie)=>{
      updatePlate();
      const message=aircraftNote(mode);
      tip.hidden=!message;
      if(tip.textContent!==message)tip.textContent=message;
    };
    plane.addEventListener('change',()=>{
      saveHostedKit();
      if(!canLaunch() && !launch.parentElement!.hidden && !((net.inRoom || multiplayer) && sortie==='dogfight' && rules.value==='teams'))starts.delete(this.map);
      showHandling();
      syncStart(sortie);
    });
    picker.onchange=()=>{
      preview();
      if((net.isHost || multiplayer) && sortie==='dogfight' && rules.value==='teams')syncAircraft(sortie);
      else{showHandling();syncStart(sortie);}
    };
    const naval=this.container.querySelector<HTMLSelectElement>('#naval-count')!;
    const botEnemies=this.container.querySelector<HTMLSelectElement>('#bot-enemies')!;
    const botAllies=this.container.querySelector<HTMLSelectElement>('#bot-allies')!;
    const botRoster=bindBotRoster(this.container.querySelector<HTMLDetailsElement>('#bot-roster')!);
    const enemySkill=this.container.querySelector<HTMLSelectElement>('#enemy-skill')!;
    const allySkill=this.container.querySelector<HTMLSelectElement>('#ally-skill')!;
    const quick=()=>rules.value==='quick';
    const isArena=()=>quick() || rules.value==='arena' || rules.value==='teams';
    const weapon=this.container.querySelector<HTMLSelectElement>('#arena-weapon')!;
    const mitchell=plane.querySelector<HTMLOptionElement>('[value=mitchell]')!;
    const boost=this.container.querySelector<HTMLElement>('#arena-boost')!;
    const saveHostedKit=()=>{
      if(sortie!=='dogfight' || !isArena() || !isArenaModelId(plane.value) || !(net.isHost || multiplayer))return;
      const model=plane.value,gun=arenaWeapon(weapon.value).id;
      if(net.inRoom && !net.isHost)return;
      this.hostDraft={model,weapon:gun,room:net.roomCode};
      if(net.isHost)net.setArenaLoadout(model,gun);
    };
    weapon.onchange=()=>{saveHostedKit();this.showWeapon();};
    const syncAircraft=(mode?:string)=>{
      const arena=mode==='dogfight' && isArena();
      const editable=arena && !guest();
      const duel=duelMode(mode);
      plane.disabled=duel || (guest() && (mode==='dogfight' || mode==='free'));
      if(duel)plane.value='catalina';
      else if(!plane.value || (editable && plane.value==='mitchell'))plane.value='catalina';
      if(editable && (net.inRoom || multiplayer)){
        const kit=this.hostLoadout(!nzMapSelected() && rules.value==='teams' && starts.has(this.map));
        if(plane.value!==kit.model)plane.value=kit.model;
        if(weapon.value!==kit.weapon)weapon.value=kit.weapon;
      }
      mitchell.hidden=mitchell.disabled=editable;
      weapon.disabled=!editable;
      weapon.parentElement!.hidden=!arena;
      boost.hidden=!editable || net.inRoom || multiplayer;
      this.container.querySelector('#aircraft-options')!.toggleAttribute('data-local-arena',arena);
      this.showWeapon();
      showHandling(mode);
      syncStart(mode);
    };
    // Restore only on entry or a pilot change. Opening the pause menu,
    // renaming a pilot and rebuilding controls must preserve unsaved edits.
    let kitOwner=activeProfile().id;
    const loadKit=(leavingRoom=false)=>{
      // Room exit can arrive before the engine clears the paused lobby.
      // Restore the pilot's offline equipment while retiring the room rules.
      if(net.inRoom || (!leavingRoom && this.container.classList.contains('paused')))return;
      kitOwner=activeProfile().id;
      const kit=readPilotKit(kitOwner);
      plane.value=kit.model;
      weapon.value=kit.weapon;
    };
    this.syncPilotKit=()=>{
      if(sortie!=='dogfight' || kitOwner===activeProfile().id)return;
      loadKit();
      syncAircraft(sortie);
    };
    const soloBots=()=>!net.inRoom && rules.value==='coop';
    const battle=this.container.querySelector<HTMLElement>('#battle-options')!;
    const fightOptions=this.container.querySelector<HTMLElement>('#escort-options')!;
    const goal=()=>quick() || roundEnd.value==='time'?'0':target().value;
    const minutes=()=>quick() || goal()==='flags'?'5':roundEnd.value==='time'?teamMinutes.value:'0';
    const brief=(mode?:string)=>{
      const key=this.pilotKeys();
      if(mode==='alpine')return alpineBrief(rescuePlan().practice,net.inRoom || multiplayer);
      if(mode==='fjord')return fjordBrief(net.inRoom || multiplayer);
      if(mode==='milford')return milfordBrief(nzStart.value,document.documentElement.classList.contains('touch-flight'),net.inRoom || multiplayer,key);
      if(mode==='wanaka')return wanakaBrief(nzStart.value,document.documentElement.classList.contains('touch-flight'),net.inRoom || multiplayer,key);
      if(mode==='queenstown'){
        const hint=nzStart.value==='cold' && !document.documentElement.classList.contains('touch-flight')
          ? `Start the engine with ${key('engine')} and release the parking brake with ${key('parking')}.`
          : nzStart.value==='air'?'Follow the alignment and glide cues to Runway 05.'
          : document.documentElement.classList.contains('touch-flight')?'Follow the lake or climb above the Remarkables.'
          : key('destination')+' cycles landmarks. The chart shows the route.';
        const orders=net.inRoom || multiplayer?'Choose Wingman to fly the same aircraft type as the host. ':'Fly the valleys around Lake Wakatipu. ';
        return ['Queenstown · NZQN',orders+hint,'Fly NZQN'];
      }
      if(mode==='skydive')return [jumpZone.value==='wanaka'?'Wānaka Skydive':'Motueka Skydive',
        jumpStart.value==='exit'
          ? 'Start 780 m above the drop zone in a Cessna 172. Jump immediately or fly about 5 seconds to the ideal exit.'
          : 'Fly the Cessna 172 from 450 m to 600 m above the airfield. Jump within 1.6 km of the target.',
        'Start skydive'];
      if(mode==='tasman' && nzStart.value==='rescue'){
        const crew=net.inRoom || multiplayer;
        const pilots=net.inRoom && net.players.some(p=>p.seat==='wingman');
        let entry='The Catalina sinks. ';
        if(raftEntry.value==='bailout'){
          const bail=key('bail');
          const action=bail==='Unbound'?'tap Bail':`press ${bail} or tap Bail`;
          entry=guest()?'The pilot starts at 140 m and parachutes into open water. ':
            `Start at 140 m. Over open water, ${action} to parachute to the raft. `;
        }
        const orders=pilots
          ?raftPickup(rescueStart.value,net.mySeat==='wingman'?key('assist'):undefined)
          :crew?raftBrief+' '+raftCrew+' Add a wingman for a Catalina pickup.':raftBrief;
        return ['Tasman · Liferaft drill',entry+orders,'Start liferaft drill'];
      }
      if(drilling(mode))return ['Hull leak drill',hullDrillBrief,'Start drill'];
      if(mode==='qualification')return ['Carrier qualification','Line up the Corsair at 100 kt with gear down. Catch a wire, then take full power after service and climb to 55 m.','Fly approach'];
      if(mode==='operation')return ['Relief operations','Three flights. Each result changes your next assignment.',operation.started?'Continue operation':operation.completed?'Start new operation':'Start operation'];
      if(mode==='coop-volcano')return ['Volcanic Evacuation','Share three pickups. Taxi within 80 m at 35 kt or less. Every loaded plane must pass over the tender below 100 m.','Launch rescue'];
      if(mode==='coop-canyon')return ['Canyon Racing','2–12 pilots. Guests choose Wingman. Race through gold gates in matching Catalinas. Banks are optional.','Launch race'];
      const nature=natureMode(mode);
      return nature?[natureNames[nature],natureOrders[nature],nature==='fire'?'Launch water bomber':nature==='tag'?'Play Air Tag':'Launch flight']:dispatchBrief(mode,soloBots()?'solo':rules.value,naval.value,collisions.value,goal(),minutes(),
      document.documentElement.classList.contains('touch-flight'),!net.inRoom,net.betaSeconds!==undefined,entry.value==='low',key);
    };
    const showFightBrief=()=>{
      if(sortie==='dogfight' && syncMaps(sortie))syncAircraft(sortie);
      const timed=roundEnd.value==='time';
      const objective=['rotating','control','flags'].includes(goal());
      battle.querySelector<HTMLElement>('#quick-play-plan')!.hidden=!quick();
      battle.querySelector<HTMLElement>('#battle-brief')!.hidden=quick();
      roundEnd.parentElement!.hidden=!isArena() || quick() || objective;
      teamLimit.parentElement!.hidden=rules.value!=='teams' || timed;
      ffaLimit.parentElement!.hidden=rules.value!=='arena' || timed;
      teamMinutes.parentElement!.hidden=!isArena() || quick() || !timed;
      fightOptions.toggleAttribute('data-solo-bots',soloBots());
      if(sortie==='dogfight')[title.textContent,briefing.textContent,run.textContent]=brief('dogfight');
    };
    const applyRules=()=>{
      if(rules.value==='arena')teamLimit.value=ffaLimit.value;
      const duel=rules.value!=='coop';
      const teams=rules.value==='teams';
      collisions.parentElement!.hidden=!isArena() || quick();
      fighters.disabled=isArena();
      fighters.parentElement!.hidden=isArena();
      escort.parentElement!.hidden=duel;
      botEnemies.parentElement!.hidden=!isArena();
      botAllies.parentElement!.hidden=!teams;
      allySkill.parentElement!.hidden=duel && !teams;
      botEnemies.parentElement!.querySelector('span')!.textContent=teams?'Blue enemies':'Enemy bots';
      enemySkill.parentElement!.querySelector('span')!.textContent=teams?'Blue skill':'Enemy skill';
      allySkill.parentElement!.querySelector('span')!.textContent=teams?'Red skill':'Ally skill';
      fighters.options[0].disabled=!duel;
      fighters.value=duel?'0':'3';
      escort.disabled=duel;
      syncAircraft(sortie);
      showFightBrief();
    };
    rules.onchange=()=>{
      if(quick() && !Number(botEnemies.value))botEnemies.value='5';
      applyRules();
    };
    // Share the last kill target between battle types, never the objective.
    teamLimit.onchange=()=>{
      if(Number(teamLimit.value))ffaLimit.value=teamLimit.value;
      showFightBrief();
    };
    ffaLimit.onchange=()=>{teamLimit.value=ffaLimit.value;showFightBrief();};
    collisions.onchange=teamMinutes.onchange=roundEnd.onchange=showFightBrief;
    // Offline, the pilot takes one aircraft and at least one opponent must fly.
    // In a room human pilots can fill both sides, and the relay assigns bot slots.
    const syncRoster=()=>{
      const local=!net.inRoom && isArena();
      botEnemies.options[0].disabled=local;
      if(local && !Number(botEnemies.value))botEnemies.value='3';
      const enemies=Number(botEnemies.value);
      const available=MAX_ROOM_PLAYERS-1-enemies;
      for(const option of botAllies.options)option.disabled=local && Number(option.value)>available;
      if(local && Number(botAllies.value)>available)botAllies.value=String(available);
      const teams=rules.value==='teams';
      const allies=teams?Number(botAllies.value):0;
      const models=botRoster(isArena()?enemies:0,isArena()?allies:0,teams);
      return {enemies,allies,models};
    };
    const ruleLabels=()=>{
      rules.options[0].text=net.inRoom?'Co-op':'Solo vs bots';
      const suffix=net.inRoom?`2–${MAX_ROOM_PLAYERS} pilots`:'bots';
      rules.querySelector<HTMLOptionElement>('[value=arena]')!.text='Free-for-all · '+suffix;
      rules.querySelector<HTMLOptionElement>('[value=teams]')!.text='Team battle · '+suffix;
    };
    let inRoom=net.inRoom,hosting=net.isHost;
    ruleLabels();
    showFightBrief();
    this.syncHostedKit=()=>{
      const draft=this.hostDraft;
      if(!net.isHost || (draft?.room && draft.room!==net.roomCode))this.hostDraft=undefined;
      else if(draft && !draft.room){
        // Publish the pre-room selection once, before the first room plan.
        draft.room=net.roomCode;
        net.setArenaLoadout(draft.model,draft.weapon);
      }
      // A wingman's update must not cancel a pending D-pad selection.
      const editing=document.documentElement.hasAttribute('data-menu-editing') &&
        (document.activeElement===plane || document.activeElement===weapon);
      if(sortie==='dogfight' && isArena() && !editing)syncAircraft(sortie);
    };
    const fields=this.container.querySelector<HTMLFieldSetElement>('#match-fields')!;
    const operationHost=fields.querySelector<HTMLElement>('#operation-panel')!;
    const operation=new OperationPanel(operationHost,()=>{
      if(!operationHost.hidden)choose(this.container.querySelector<HTMLButtonElement>('[data-mode-choice=operation]')!);
    });
    const natureOptions=fields.querySelector<HTMLElement>('#nature-options')!;
    const volcanoOptions=fields.querySelector<HTMLElement>('#volcano-options')!;
    const incidentPicker=volcanoOptions.querySelector<HTMLSelectElement>('#volcano-incident')!;
    const incident=()=>incidentPicker.value as keyof typeof incidentBriefs;
    const describeIncident=()=>{
      volcanoOptions.querySelector<HTMLElement>('#volcano-incident-note')!.textContent=incidentBriefs[incident()];
    };
    incidentPicker.onchange=describeIncident;
    const lockSetup=()=>{
      const locked=guest();
      fields.disabled=locked;
      if(!locked)this.container.querySelector<HTMLElement>('#crew-custom-plan')!.hidden=true;
      this.container.classList.toggle('guest-setup',locked);
      this.container.querySelector<HTMLElement>('.setup-heading span')!.textContent=locked?'Host settings · Read only':'Flight setup';
      for(const control of this.container.querySelectorAll<HTMLButtonElement>('#group-solo,[data-mode-choice],#btn-custom,#btn-launch')){
        control.disabled=locked;
      }
      for(const button of this.container.querySelectorAll<HTMLButtonElement>('#list-solo [data-sortie]')){
        if(soloChoice(button.dataset.sortie))button.disabled=net.inRoom;
      }
    };
    lockSetup();
    this.syncDogfight=status=>{
      if(inRoom!==net.inRoom || hosting!==net.isHost){
        inRoom=net.inRoom;
        hosting=net.isHost;
        lockSetup();
        // A pilot can open Host / Join with a solo challenge still selected.
        if(inRoom && (!natureOptions.hidden || this.container.querySelector(':is([data-sortie=qualification],[data-sortie=skydive])[aria-pressed=true]'))){
          const id=this.container.querySelector<HTMLElement>('[data-sortie][aria-pressed=true]')?.dataset.sortie;
          if(id && !id.startsWith('coop-')){
            const choice=id==='tag'||id==='fire'||id==='canyon'?'coop-'+id:'formation';
            choose(this.container.querySelector<HTMLButtonElement>(`[data-mode-choice="${choice}"]`)!);
          }
        }
        if(inRoom && !volcanoOptions.hidden)choose(this.container.querySelector<HTMLButtonElement>('[data-mode-choice=coop-volcano]')!);
        if(!inRoom){multiplayer=false;this.hostDraft=undefined;if(sortie==='dogfight')loadKit(true);}
        if(nzRegion!=='tasman')briefing.textContent=brief(nzRegion)[1];
        if(!alpineOptions.hidden)briefing.textContent=brief('alpine')[1];
        if(!fjordOptions.hidden)briefing.textContent=brief('fjord')[1];
        this.showProfile();
        ruleLabels();
        if(!inRoom && rules.value!=='coop'){
          rules.value='coop';
          applyRules();
        }else{
          syncAircraft(sortie);
          showFightBrief();
        }
        reflectMode();
      }
      if(!this.container.querySelector<HTMLElement>('#nz-options')!.hidden && nzStart.value==='rescue'){
        // Wingmen can join or change stations while the setup stays open.
        rescueStart.parentElement!.hidden=!(net.inRoom || multiplayer);
        const orders=brief('tasman')[1];
        if(briefing.textContent!==orders)briefing.textContent=orders;
      }
      const {enemies,allies}=syncRoster();
      if(inRoom || sortie!=='dogfight' || !isArena())return;
      const count=`${1+enemies+allies}/${MAX_ROOM_PLAYERS} aircraft`;
      status.classList.remove('waiting');
      status.hidden=false;
      status.textContent=rules.value==='teams'
        ? `Red · You${allies?' + '+allies+(allies===1?' ally':' allies'):''} | Blue · ${enemies} ${enemies===1?'enemy':'enemies'} | ${count}`
        : `You vs ${enemies} ${enemies===1?'bot':'bots'} · ${count}`;
    };
    const choices = this.container.querySelectorAll<HTMLButtonElement>('[data-sortie]');
    const choose=(button:HTMLButtonElement,restoring=false)=>{
      choices.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      const mode = button.dataset.sortie;
      selectRegion(mode);
      const nz=nzFlight(mode);
      if(nz)syncTasman();
      alpineOptions.hidden=mode!=='alpine';
      if(!alpineOptions.hidden)describeRoute();
      fjordOptions.hidden=mode!=='fjord';
      if(!fjordOptions.hidden)describeFjord();
      maps.hidden=nz || mode==='skydive' || mode==='alpine' || mode==='fjord';
      syncMaps(mode);
      jumpOrders.hidden=mode!=='skydive';
      operationHost.hidden=mode!=='operation';
      picker.disabled=mode==='operation';
      if(!operationHost.hidden){
        operation.render();
        if(operation.state){picker.value=operation.state.map;button.dataset.leg=operation.state.next;}
      }
      const nature=natureMode(mode);
      natureOptions.hidden=!nature && operationHost.hidden;
      if(!operationHost.hidden)natureOptions.querySelector('#nature-plane')!.textContent='PBY Catalina · Relief';
      natureOptions.querySelector('#nature-payload')!.parentElement!.hidden=nature!=='cargo';
      natureOptions.querySelector('#cargo-weather')!.parentElement!.hidden=nature!=='cargo';
      fields.querySelector<HTMLElement>('#deck-options')!.hidden=mode!=='qualification';
      direction.parentElement!.hidden=nature!=='canyon';
      fields.querySelector<HTMLElement>('#trial-options')!.hidden=mode!=='circuit' && mode!=='canyon';
      if(nature)natureOptions.querySelector('#nature-plane')!.textContent=nature==='tag'?'F4U Corsair · Unarmed':'PBY Catalina · '+(nature==='fire'?'Water bomber':nature==='cargo'?'Freight':nature==='precision'?'Formation':mode==='coop-canyon'?'Race setup · 2–12 pilots':nature==='canyon'?'Canyon Run':'Rescue');
      volcanoOptions.hidden=mode!=='volcano' && mode!=='coop-volcano';
      if(!volcanoOptions.hidden)describeIncident();
      if(mode==='dogfight' && sortie!==mode && !restoring)loadKit();
      syncAircraft(mode);
      this.container.querySelector<HTMLElement>('#aircraft-options')!.hidden=mode!=='dogfight' && mode!=='free';
      this.container.querySelector<HTMLElement>('#naval-options')!.hidden=mode!=='free';

      fightOptions.hidden=battle.hidden=mode!=='dogfight';
      if(mode==='dogfight')battle.querySelector('#battle-brief')!.append(briefing);
      else title.after(briefing);
      this.container.querySelector<HTMLElement>('#nz-options')!.hidden = !nz;
      sortie = mode === 'free' || mode === 'dogfight' || mode === 'circuit' ? mode : undefined;
      [title.textContent,briefing.textContent,run.textContent]=brief(mode);
      preview();
      syncStart(mode);
    };
    naval.onchange=()=>{
      if(naval.value==='blackout'){
        entry.value='high';
        plane.value='mitchell';
      }
      choose(this.container.querySelector<HTMLButtonElement>('[data-sortie=free]')!);
    };
    entry.onchange=()=>{briefing.textContent=brief('free')[1];};
    drill.onchange=()=>syncStart(sortie);
    choices.forEach(button=>button.addEventListener('refreshBrief',()=>choose(button)));
    // Refresh text only. A pad can arrive during a pending lobby edit or
    // while the room form owns focus. Never replay mode selection here.
    this.refreshHints=()=>{
      const key=this.pilotKeys(),touch=document.documentElement.classList.contains('touch-flight');
      const fire=key('fire');
      jumpOrders.querySelector('#jump-key-hint')!.textContent=touch||fire==='Unbound'?'':`, or press ${fire} for each`;
      this.container.querySelector('#nz-gear-hint')!.textContent='Fighter gear · '+(touch?'Tap GEAR':key('gear'));
      const labels=controllerHints(key),kb=briefingKeys();
      this.container.querySelector('#dispatch-stick-status')!.innerHTML=this.buildDispatchStickHtml(this.currentGamepads,labels);
      this.container.querySelector('#pilot-shortcuts')!.textContent=labels;
      this.container.querySelectorAll<HTMLSelectElement>('.seat-select').forEach(select=>{
        const name=select.dataset.role==='pilot'
          ?`Keyboard (${kb('pitchDown')}/${kb('pitchUp')} · ${kb('rollLeft')}/${kb('rollRight')} · ${kb('throttleUp')}/${kb('throttleDown')})`
          :select.dataset.role==='gunner'?`Mouse Aim + Click / ${kb('fire')}`
          :`Keyboard (${kb('interact')} Winch/Defuse · ${kb('repair')} Repair)`;
        select.querySelector('option[value="keyboard"]')!.textContent=name;
      });
      this.container.querySelector('#crew-shortcuts')!.textContent=
        `${key('trimReset')} reset trim · ${key('invertPitch')} invert pitch · ${key('pilotSeat')} / ${key('gunnerSeat')} / ${key('opsSeat')} switch seats · ${key('interact')} winch · ${key('repair')} repair`;
      const mode=this.container.querySelector<HTMLElement>('[data-sortie][aria-pressed=true]')?.dataset.sortie;
      if(mode==='free' || nzFlight(mode)){
        briefing.textContent=mode==='free' && launch.value==='carrier' && !shoreMission()?deckBrief():brief(mode)[1];
      }
    };
    this.refreshHints();
    if(previousMode){
      selectRegion(previousMode);
      for(const {id,value} of previousOptions){
        const field=this.container.querySelector<HTMLSelectElement>('#'+id)!;
        if(field!==nzStart || Array.from(field.options).some(option=>option.value===value))field.value=value;
        if(field===rules)applyRules();
      }
      const selected=Array.from(choices).find(button=>button.dataset.sortie===previousMode);
      if(selected)choose(selected,true);
      showFightBrief();
      // Reveal the restored roster before returning focus to the edited slot.
      if(rosterOpen)syncRoster();
      const target=restore?.id ? this.container.querySelector<HTMLElement>('#'+CSS.escape(restore.id))
        : restore?.dataset.sortie ? selected : null;
      target?.focus({preventScroll:true});
    }
    const reflectMode=()=>{
      const mode=this.container.querySelector<HTMLElement>('[data-sortie][aria-pressed=true]')!.dataset.sortie!;
      let id=mode;
      if(mode==='free')id=shoreMission()?naval.value:naval.value==='3'?'naval':launch.value==='carrier'?'deck':'free';
      if((id==='coastal' || id==='blackout') && (multiplayer || net.inRoom))id='coop-'+id;
      if(mode==='dogfight'){
        id=rules.value;
        if(id==='coop' && !net.inRoom && !multiplayer)id='bots';
        if(id==='teams' && goal()==='control')id='control';
        if(id==='teams' && goal()==='flags')id='flags';
        if(id==='teams' && goal()==='rotating')id='hop';
      }
      if(id==='free' && (multiplayer || net.inRoom))id='formation';
      if((nzFlight(id) || id==='alpine' || id==='fjord') && (multiplayer || net.inRoom))id='coop-'+id;
      if(mode==='dogfight' && !net.inRoom && !multiplayer && ['quick','arena','teams','control','flags','hop'].includes(id))id='solo-'+id;
      markMode(this.container,id);
      if(guest())run.textContent='Open Crew';
      else if(!net.inRoom && this.container.querySelector('#group-multi[aria-current=true]'))run.textContent='Host / Join';
      else run.textContent=brief(mode)[2];
    };
    reflectMode();
    this.mirrorSetup=(id,values)=>{
      // Resolve identifiers and options against this build, never markup from the network.
      const selected=Array.from(choices).find(button=>button.dataset.modeChoice===id);
      if(id==='coop-custom')return;
      if(!selected || soloChoice(id))return;
      multiplayer=true;
      selectRegion(selected.dataset.sortie);
      for(const field of fields.querySelectorAll('select')){
        const value=values[field.id];
        if(typeof value==='string' && Array.from(field.options).some(option=>option.value===value))field.value=value;
      }
      const count=fighters.value;
      if(!nzMapSelected()){
        this.map=readPacificMap(picker.value);
        if(launch.value==='carrier')starts.add(this.map);
        else starts.delete(this.map);
      }
      choose(selected,true);
      applyRules();
      fighters.value=count;
      syncRoster();
      reflectMode();
      this.showSquad();
    };
    this.container.querySelector<HTMLElement>('.dispatch')!.addEventListener('change',reflectMode);
    installModeLibrary(this.container,choice=>{
      const id=choice.replace(/^solo-/,'');
      if(id==='coop-custom'){
        if(!net.inRoom){
          document.getElementById('crew-link-open')?.click();
          return;
        }
        if(!net.isHost)return;
        this.container.querySelector<HTMLButtonElement>('#btn-custom')!.click();
        return;
      }
      if(id==='custom')return this.container.querySelector<HTMLButtonElement>('#btn-custom')!.click();
      const wasMultiplayer=multiplayer;
      multiplayer=this.container.querySelector(`#list-multi [data-mode-choice="${choice}"]`)!==null;
      if(wasMultiplayer && !multiplayer && !net.inRoom){
        this.hostDraft=undefined;
        if(sortie==='dogfight')loadKit();
      }
      const pick=(mode:string)=>choose(this.container.querySelector<HTMLButtonElement>(`[data-sortie="${mode}"]`)!);
      if(id==='qualification' || id==='skydive' || id==='operation' || natureMode(id) || id==='coop-volcano')pick(id);
      else if(id.startsWith('coop-') && nzFlight(id.slice(5)))pick(id.slice(5));
      else if(id==='alpine' || id==='coop-alpine')pick('alpine');
      else if(id==='fjord' || id==='coop-fjord')pick('fjord');
      else if(['run','volcano','circuit'].includes(id) || nzFlight(id))pick(id);
      else if(['formation','free','deck','naval','breakwater','coastal','coop-coastal','blackout','coop-blackout'].includes(id)){
        const patrol=id.replace(/^coop-/,'');
        naval.value=id==='naval'?'3':['breakwater','coastal','blackout'].includes(patrol)?patrol:'0';
        if(naval.value==='coastal' || naval.value==='blackout')entry.value='high';
        if(id==='deck')starts.add(this.map);
        else starts.delete(this.map);
        if(naval.value!=='0')plane.value='mitchell';
        pick('free');
      }else{
        const objective=id==='control'||id==='hop'||id==='flags';
        rules.value=id==='bots'?'coop':objective?'teams':id;
        roundEnd.value='kills';
        teamLimit.value=id==='hop'?'rotating':objective?id:'10';
        ffaLimit.value='10';
        pick('dogfight');
        rules.dispatchEvent(new Event('change',{bubbles:true}));
      }
      reflectMode();
      if(!this.container.matches('.solo-browse,.multi-browse'))this.container.querySelector('#mode-library')!.scrollIntoView({block:'nearest'});
    });
    this.container.querySelector('#btn-run')?.addEventListener('click', () => {
      if(guest()){
        document.getElementById('crew-link-open')?.click();
        const room=document.querySelector('#crew-link[open]');
        const picker=room?.querySelector<HTMLElement>(
          '#link-arena-loadout:not([hidden]) #link-arena-model, #link-kit:not([hidden]) #link-wing-kit'
        );
        const target=picker??(net.mySeat!=='wingman'?room?.querySelector<HTMLElement>('[data-station=wingman]:enabled'):null);
        target?.focus();
        target?.scrollIntoView({block:'nearest'});
        return;
      }
      if(!net.inRoom && this.container.querySelector('#group-multi[aria-current=true]')){
        document.getElementById('crew-link-open')?.click();
        return;
      }
      const cfg = structuredClone(this.config);
      const wanaka=nzRegion==='wanaka',queenstown=nzRegion==='queenstown';
      const fjord=!fjordOptions.hidden;
      const milford=nzRegion==='milford' || fjord;
      cfg.fjord=fjord?{route:fjordRoute.selectedIndex}:undefined;
      cfg.milford=milford || undefined;
      // Only a visible battle map picker can set region flags on launch.
      cfg.tasmanArena=(!maps.hidden && nzMapSelected()) || undefined;
      cfg.wanaka=wanaka || (cfg.tasmanArena && picker.value==='wanaka') || undefined;
      const alpineRescue=!alpineOptions.hidden;
      cfg.queenstown=alpineRescue || queenstown || (cfg.tasmanArena && picker.value==='queenstown') || undefined;
      if((milford && net.room?.milfordBlocked) || (fjord && net.room?.fjordBlocked)
        || (cfg.wanaka && (cfg.tasmanArena?net.room?.wanakaBattleBlocked:net.room?.wanakaBlocked))
        || (cfg.queenstown && net.room?.queenstownBlocked) || ((queenstown || alpineRescue) && net.room?.alpineFlightBlocked)
        || (alpineRescue && net.room?.alpineRescueBlocked)){
        this.updatePlan();
        return;
      }
      cfg.pacificMap=maps.hidden ? undefined : cfg.tasmanArena?'lagoon':this.map;
      cfg.seats.ops = {role:'ops', control:'ai', label:'AI', gamepadIndex:-1};
      if (cfg.seats.pilot.control === 'ai') {
        const stick = this.currentGamepads.find(
          (g) => g.deviceRole === 'yoke' || g.deviceRole === 'stick'
        ) ?? this.currentGamepads.find((g) => g.isFlightYoke && g.deviceRole !== 'throttle' && g.deviceRole !== 'pedals');
        cfg.seats.pilot = stick
          ? { role: 'pilot', control: 'gamepad', label: stick.shortName.slice(0, 12).toUpperCase(), gamepadIndex: stick.index }
          : { role: 'pilot', control: 'keyboard', label: 'KB', gamepadIndex: -1 };
      }
      if(this.container.querySelector('[data-sortie=skydive][aria-pressed=true]')){
        if(net.inRoom || net.joiningRoom)return;
        this.onLaunch({...cfg,skydive:true,wanaka:jumpZone.value==='wanaka',jumpExit:jumpStart.value==='exit',
          region:'tasman',model:'cessna',start:'air',sortie:'free',
          enemyFighters:0,enemyGunboats:0,mineCount:0,rescueCount:0,escorts:0,rescueRun:false,
          weather:'golden_clear',difficulty:'veteran'});
        return;
      }
      if(this.container.querySelector('[data-sortie=qualification][aria-pressed=true]')){
        if(net.inRoom)return;
        this.onLaunch({...cfg,sortie:'free',qualification:true,glideAssist:fields.querySelector<HTMLSelectElement>('#deck-assist')!.value==='guided',model:'corsair',carrierStart:false,
          enemyFighters:0,enemyGunboats:0,mineCount:0,rescueCount:0,escorts:0,rescueRun:false,
          weather:'golden_clear',difficulty:'veteran'});
        return;
      }
      const dispatch=!operationHost.hidden && !net.inRoom ? operation.launch() : undefined;
      const nature=dispatch?.next??natureMode(this.container.querySelector<HTMLElement>('[data-sortie][aria-pressed=true]')?.dataset.sortie);
      if(nature && !natureOptions.hidden){
        const race=net.inRoom && nature==='canyon' && !dispatch;
        if(net.inRoom && nature!=='fire' && nature!=='tag' && !race)return;
        if(race && (canyonRaceIssue(net.players) || net.players.some(p=>!p.ready))){
          this.updatePlan();
          return;
        }
        const difficulty=natureOptions.querySelector<HTMLSelectElement>('#nature-difficulty')!.value as Difficulty;
        const cargo=natureOptions.querySelector<HTMLSelectElement>('#nature-payload')!.value;
        const canyon=nature==='canyon' && !dispatch;
        if(canyon)cfg.ghost=!race && ghost.value==='on';
        const natureSeed=canyon?(direction.value==='random'?Math.floor(Math.random()*2):Number(direction.value==='reverse')):
          nature==='cargo' && cargo!=='random' ?
          Math.floor(Math.random()*1431655765)*3+Number(cargo) : Math.floor(Math.random()*0x100000000);
        this.onLaunch({...cfg,sortie:'free',nature,natureSeed:dispatch?.seed??natureSeed,dispatchToken:dispatch?.token,pacificMap:dispatch?.map??cfg.pacificMap,
          cloudBase:Number(natureOptions.querySelector<HTMLSelectElement>('#nature-cloud')!.value),
          model:nature==='tag'?'corsair':'catalina',rescueRun:false,escorts:0,rescueCount:0,mineCount:0,
          enemyFighters:0,enemyGunboats:0,difficulty,weather:nature==='hurricane'?'tropical_squall':nature==='cargo' && (dispatch || natureOptions.querySelector<HTMLSelectElement>('#cargo-weather')!.value==='golden_clear')?'golden_clear':'dynamic',
          loadout:race?wingKit():{...cfg.loadout,airframe:'rescue',engines:'standard',opsGear:'fast_winch'}});
        return;
      }
      if(!volcanoOptions.hidden){
        const coop=!!this.container.querySelector('[data-sortie="coop-volcano"][aria-pressed=true]');
        if(net.inRoom && !coop)return;
        const difficulty=volcanoOptions.querySelector<HTMLSelectElement>('#volcano-difficulty')!.value as Difficulty;
        this.onLaunch({...cfg,sortie:coop?'free':undefined,model:'catalina',rescueRun:false,volcano:{seed:Math.floor(Math.random()*0x100000000),incident:incident()},
          rescueCount:3,mineCount:0,enemyFighters:0,enemyGunboats:0,escorts:0,difficulty,weather:'golden_clear',
          loadout:{...cfg.loadout,airframe:'rescue',engines:'standard',opsGear:'fast_winch'}});
        return;
      }
      if(fjord){
        if(net.joiningRoom)return;
        this.onLaunch({...cfg,region:'tasman',model:'corsair',start:'air',airSpawn:undefined,
          sortie:'free',alpineRescue:undefined,weather:'golden_clear',rescueRun:false,
          enemyFighters:0,enemyGunboats:0,rescueCount:0,mineCount:0,escorts:0});
        return;
      }
      if(alpineRescue){
        if(net.joiningRoom)return;
        this.onLaunch({...cfg,region:'tasman',queenstown:true,model:'catalina',start:'air',airSpawn:undefined,
          sortie:'free',alpineRescue:rescuePlan(),weather:'golden_clear',rescueRun:false,
          enemyFighters:0,enemyGunboats:0,rescueCount:0,mineCount:0,escorts:0});
        return;
      }
      if (!this.container.querySelector<HTMLElement>('#nz-options')!.hidden) {
        if((queenstown || wanaka || milford) && net.joiningRoom)return;
        const spawn=nzStart.value;
        const tasmanDrill=spawn==='rescue';
        const tasmanBailout=tasmanDrill && raftEntry.value==='bailout';
        const model=tasmanDrill?'catalina':nzPlane.value as MissionConfig['model'];
        const airSpawn=wanaka && spawn==='hawea' ? spawn
          : milford && spawn==='falls' ? spawn
          : queenstown || wanaka || milford ? (spawn==='bay' || spawn==='peaks' ? spawn : undefined)
          : spawn==='abel' || spawn==='mapua' ? spawn : undefined;
        const start=spawn==='cold' || spawn==='runway' ? spawn : 'air';
        const tasmanCover=tasmanDrill && net.isHost && rescueStart.value==='mixed';
        const tasmanAirRescue=tasmanDrill && net.isHost && rescueStart.value==='air' && net.players.some(p=>p.seat==='wingman');
        this.onLaunch({...cfg,region:'tasman',queenstown:queenstown || undefined,model,start,airSpawn,tasmanDrill,tasmanBailout,tasmanAirRescue,tasmanCover,sortie:'free',weather:'golden_clear',
          enemyFighters:0,enemyGunboats:0,rescueCount:0,mineCount:0});
        return;
      }
      if (sortie) {
        if(sortie==='circuit')cfg.ghost=ghost.value==='on';
        if (sortie === 'circuit') cfg.seats.gunner = {role:'gunner', control:'ai', label:'AI', gamepadIndex:-1};
        else if (cfg.seats.gunner.control === 'ai') cfg.seats.gunner = {role:'gunner', control:'keyboard', label:'MOUSE', gamepadIndex:-1};
        if(sortie==='dogfight' && isArena()){
          const teams=rules.value==='teams';
          const {enemies,allies,models}=syncRoster();
          const rotating=teams && goal()==='rotating';
          const control=rotating || (teams && goal()==='control');
          const flags=teams && goal()==='flags';
          const battle={map:cfg.pacificMap??this.map,tasmanArena:cfg.tasmanArena,queenstown:cfg.queenstown,wanaka:cfg.wanaka,teams,control,rotating,flags,manualRespawn:true,ffaLimits:!teams,quickPlay:quick(),
            carrierStart:!cfg.tasmanArena && teams && launch.value==='carrier',killLimit:control || flags?0:Number(goal()),
            minutes:Number(minutes()),collisions:!quick() && collisions.value==='on',enemies,allies:quick()?undefined:allies,...models,
            enemySkill:enemySkill.value as Difficulty,allySkill:(quick()?enemySkill.value:allySkill.value) as Difficulty};
          if(!net.inRoom){
            const model=isFighter(plane.value) && plane.value!=='mitchell'?plane.value:'catalina';
            const localArena={...battle,model,weapon:arenaWeapon(weapon.value).id} as const;
            savePilotKit(model,localArena.weapon);
            this.onLaunch({...cfg,localArena,sortie:'dogfight',model:'catalina',loadout:wingKit(),
              enemyFighters:0,enemyGunboats:0,mineCount:0,rescueCount:0,escorts:0,weather:'golden_clear'});
            return;
          }
          if(net.isHost && net.betaSeconds===0){
            this.updatePlan();
            return;
          }
          if(!net.isHost || (!enemies && !net.players.some(p=>p.seat==='wingman')) || net.players.some(p=>!p.ready||p.seat==='none')){
            document.getElementById('crew-link-open')?.click();
            const status=document.getElementById('link-status');
            if(status)status.textContent='Host a room and add an enemy bot or invite a Wingman. Everyone must be ready.';
            return;
          }
          // An existing round can reject lobby kit messages. Submit the
          // displayed selection atomically with the replacement round.
          const hostLoadout={model:plane.value,weapon:arenaWeapon(weapon.value).id};
          net.sendGameEvent('arenaOpen',{...battle,hostLoadout});
          return;
        }
        const duel=sortie==='dogfight' && rules.value!=='coop';
        if(duel)cfg.loadout=wingKit();
        const model=sortie!=='circuit' && !duel && isFighter(plane.value)?plane.value:'catalina';
        if(sortie==='dogfight' && soloBots())savePilotKit(model);
        this.onLaunch({...cfg, sortie, model, duel, series:duel && rules.value==='series', escorts:duel?0:Number(this.container.querySelector<HTMLSelectElement>("#escort-count")!.value), rescueCount:0, mineCount:0, enemyFighters:sortie === 'dogfight' ? Number(this.container.querySelector<HTMLSelectElement>('#fighter-count')!.value) : 0,
          carrierStart:sortie==='free' && !shoreMission() && canLaunch() && launch.value==='carrier',
          hullDrill:drilling(sortie),
          navalLow:sortie==='free' && naval.value!=='0' && launch.value!=='carrier' && entry.value==='low',
          breakwater:sortie==='free' && shoreMission(),
          coastalStrike:sortie==='free' && naval.value==='coastal',
          blackout:sortie==='free' && naval.value==='blackout',
          enemyGunboats:sortie==='free' && naval.value!=='0'?3:0, difficulty:sortie==='dogfight'?enemySkill.value as Difficulty:'veteran',
          allySkill:sortie==='dogfight'?allySkill.value as Difficulty:'veteran', weather:sortie === 'free' ? 'dynamic' : 'golden_clear'});
        return;
      }
      this.onLaunch({...cfg, rescueRun:true, rescueCount:1, mineCount:0, enemyFighters:0, enemyGunboats:0,
        difficulty:'cadet', weather:'golden_clear',
        loadout:{...cfg.loadout,airframe:'rescue',engines:'standard',opsGear:'fast_winch'}});
    });
    this.updatePlan();
    this.container.querySelector('#btn-launch')?.addEventListener('click', () => {
      this.onLaunch(structuredClone(this.config));
    });
  }
}
