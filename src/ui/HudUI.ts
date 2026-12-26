import { CrewSignals } from './CrewSignals';
import {TargetLock,leadCost} from './TargetLock';
import {QuickVote,variantTitle} from './QuickVote';
import {CircuitDisplay} from './CircuitDisplay';
import {NavalSight} from './NavalSight';
import {DeckDisplay} from './DeckDisplay';
import {RescueDisplay} from './RescueDisplay';
import {AlpineDisplay} from './AlpineDisplay';
import {FjordDisplay,fjordResult} from './FjordDisplay';
import {NatureDisplay,natureResult} from './NatureDisplay';
import {natureNames} from '../game/FlightLabels';
import {EvacDisplay,evacResult,renderManifest} from './EvacDisplay';
import './target-lock.css';
import {NavalLead} from './NavalLead';
import {GunHit} from './GunHit';
import {CockpitSight} from './CockpitSight';
import {localBoostXp} from '../../server/weapons.mjs';
import type {CareerChange} from '../game/Career';
import {serviceAwards} from '../game/ServiceRecord';
import {serviceMedal} from './ServiceMedals';
import {arenaKitLabel} from './RespawnKit';
import {CameraButton} from './CameraButton';
import {briefingKeys} from './ControlHints';
import {CONTROL_BINDINGS_EVENT} from '../input/ControlBindings';
import {courses} from '../game/LagoonCircuit';
import {recordBest} from '../game/PersonalBests';
import {pacificMaps} from '../world/PacificMaps';
import {dogfightTitle,renderStandings} from './FlightResults';
import { HudSnapshot, IslandInfo, ObjectiveMarker } from '../types';
import {SortieReport} from './SortieReport';
import './mission-acts.css';
import './arena-scores.css';
import './crew-flood.css';
import './flag-run.css';
import {renderRoundReport} from './RoundReport';
import './round-report.css';
import './career-debrief.css';
import './gunsight.css';
import './stall-cue.css';
import './engine-readout.css';
import {viewport} from './Viewport';
import {multiplayer as net} from '../net/MultiplayerClient';

// These readouts are plain text. Retain each text node across flight frames.
function setReadout(el:HTMLElement,value:string){
  const node=el.firstChild;
  if(node?.nodeType===Node.TEXT_NODE){
    if(node.nodeValue!==value)node.nodeValue=value;
  }else if(value)el.textContent=value;
}

function clockText(seconds:number):string {
  const left=Math.max(0,Math.ceil(seconds));
  return String(Math.floor(left/60)).padStart(2,'0')+':'+String(left%60).padStart(2,'0');
}

// A boat which was scouted and later sunk still counts once.
function blackoutProgress(snap:HudSnapshot,op:NonNullable<HudSnapshot['breakwater']>){
  let remaining=0;
  for(const e of snap.enemies){
    if(e.kind!=='gunboat' || e.hpRatio<=0)continue;
    if(op.firstSite==='fuel' && op.scanned.includes(e.id))continue;
    remaining++;
  }
  return Math.min(2,3-remaining);
}

function betaClosed(arena:HudSnapshot['arena']):boolean {
  return !!arena && !arena.local && (!!arena.betaEnded || arena.betaSeconds===0);
}

function careerStrip(id:string){
  return `<section class="career-strip" id="${id}" aria-label="Pilot progress" role="status" hidden>
    <strong></strong> <b></b> <span></span>
    <progress max="1"></progress>
    <small hidden></small>
    <ul class="career-awards" aria-label="New service medals" hidden></ul>
  </section>`;
}

function showCareer(strip:HTMLElement,change?:CareerChange){
  strip.hidden=!change;
  const medals=strip.querySelector<HTMLUListElement>('.career-awards')!;
  medals.replaceChildren();
  medals.hidden=true;
  if(!change)return;
  const {before,after,sessionOnly}=change;
  const gained=after.xp-before.xp;
  const promoted=after.xp>before.xp && after.title!==before.title;
  strip.toggleAttribute('data-promoted',promoted);
  strip.querySelector('strong')!.textContent=(gained>=0?'+':'')+gained.toLocaleString()+' XP';
  strip.querySelector('b')!.textContent=(promoted?'Promoted · ':'')+after.title;
  strip.querySelector('span')!.textContent=after.xp.toLocaleString()+
    (after.nextXp===null?' XP · Max rank':' / '+after.nextXp.toLocaleString()+' XP');
  const bar=strip.querySelector('progress')!;
  bar.value=after.progress;
  bar.setAttribute('aria-label',after.nextTitle?'Progress to '+after.nextTitle:'Highest rank');
  const notes=[];
  if(before.xp<localBoostXp && after.xp>=localBoostXp)notes.push('Offline weapons +15% unlocked');
  if(sessionOnly)notes.push('This tab only');
  const note=strip.querySelector('small')!;
  note.hidden=!notes.length;
  note.textContent=notes.join(' · ');
  if(!change.newAwards?.length)return;
  for(const {id,name,goal} of serviceAwards){
    if(!change.newAwards.includes(id))continue;
    const row=document.createElement('li');
    row.className='career-award';
    row.dataset.award=id;
    const caption=document.createElement('div');
    caption.innerHTML='<div class="award-new">Medal earned</div><div class="award-name"></div><div class="award-goal"></div>';
    caption.querySelector('.award-name')!.textContent=name;
    caption.querySelector('.award-goal')!.textContent=goal;
    row.append(serviceMedal(id,true),caption);
    medals.append(row);
  }
  medals.hidden=!medals.childElementCount;
}

function normalizeAngleDelta(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d < -180) d += 360;
  return d;
}

function bearingToPointDeg(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  // Heading 0° = -Z (North), 90° = +X (East), 180° = +Z (South), 270° = -X (West)
  const rad = Math.atan2(dx, -dz);
  return ((rad * 180) / Math.PI + 360) % 360;
}

function fireGuide(fire: {mask:number, age:number, idle:number}) {
  const side = fire.mask===3 ? 'BOTH' : fire.mask===1 ? 'LEFT' : 'RIGHT';
  const hazard = fire.age>=12 ? 'WING FIRE!' : 'ENGINE FIRE';
  const action = fire.idle>0 ? 'HOLD IDLE' : 'THROTTLE ≤10%';
  return `${side} ${hazard} / ${action} · ${Math.max(1,Math.ceil(3-fire.idle))}S`;
}

function rearGuide({clock,altitude,distance}:NonNullable<HudSnapshot['rearThreat']>){
  const metres=Math.round(Math.abs(altitude)/20)*20;
  const height=Math.abs(altitude)<=40?'LEVEL':(altitude>0?'HIGH +':'LOW −')+metres+'m';
  return 'CHECK '+clock+' · '+height+' · '+Math.max(10,Math.round(distance/10)*10)+'m';
}

type Route={bearing?:number};
function flagGuide(snap:HudSnapshot, route:Route, check?:number) {
  const arena=snap.arena;
  if(!arena?.flags || !arena.team || arena.signal==='lost')return '';
  const {bases,radius,ceiling}=arena.flags;
  const home=bases[arena.team], enemy=arena.team==='red'?'blue':'red';
  const away=bases[enemy];
  // A carrier can score even when the other team has stolen our flag.
  const carrying=!!away.carrier && away.carrier===arena.playerId;
  const track=carrying ? undefined : home.carrier || away.carrier;
  const warning=check?' / CHECK '+check:'';
  let action=carrying?'FLAG ABOARD · RETURN HOME':'TAKE '+enemy.toUpperCase()+' FLAG';
  let target:{x:number,z:number}=carrying?home:away;
  if(track){
    // Contacts use the referee's slot, not the current standings order.
    const slot=arena.ranks.find(row=>row.id===track)?.slot;
    const contact=snap.allies?.find(row=>row.slot===slot);
    action=home.carrier?'SHOOT DOWN CARRIER':'ESCORT CARRIER';
    if(!contact)return action+' · CONTACT LOST'+warning;
    target=contact;
  }
  const distance=Math.hypot(target.x-snap.shipX,target.z-snap.shipZ);
  const bearing=bearingToPointDeg(snap.shipX,snap.shipZ,target.x,target.z);
  if(distance>(track?25:radius))route.bearing=bearing;
  const course=String(Math.round(bearing)%360).padStart(3,'0');
  const range=distance<1000?Math.round(distance/10)*10+' M':(distance/1000).toFixed(1)+' KM';
  const height=track?'':snap.altitudeMeters<10?'CLIMB TO 10 M':
    snap.altitudeMeters>ceiling?'DESCEND TO '+ceiling+' M':'10–'+ceiling+' M ALT';
  // If the flag returned while we were circling inside, pickup needs another entry.
  const reenter=!carrying && snap.altitudeMeters>=10 && snap.altitudeMeters<=ceiling;
  const nav=!track && distance<=radius?(reenter?'RE-ENTER BASE':'IN BASE'):course+'° · '+range;
  return action+' / '+nav+(height?' · '+height:'')+warning;
}

function controlGuide(snap: HudSnapshot, route:Route, clock?:number) {
  const zone = snap.arena?.zone;
  if (!zone) return '';
  const distance = Math.hypot(zone.x - snap.shipX, zone.z - snap.shipZ);
  const status = zone.status.toUpperCase();
  const check=clock ? ' / CHECK '+clock : '';
  // Preview the handoff without losing an altitude correction over the ring.
  if(zone.rotating && zone.sector && zone.remaining!=null && zone.remaining<=8 &&
     zone.nextX!=null && zone.nextZ!=null){
    route.bearing=bearingToPointDeg(snap.shipX,snap.shipZ,zone.nextX,zone.nextZ);
    const next=String(Math.round(route.bearing)%360).padStart(3,'0');
    const action=distance>zone.radius ? status : snap.altitudeMeters<10 ? 'CLIMB ABOVE 10 M'
      : snap.altitudeMeters>zone.ceiling ? 'DESCEND BELOW '+zone.ceiling+' M' : status+' · IN ZONE';
    return action+' / NEXT '+(zone.sector%3+1)+' · '+next+'°'+check;
  }
  const bearing=bearingToPointDeg(snap.shipX,snap.shipZ,zone.x,zone.z);
  if(distance>zone.radius)route.bearing=bearing;
  const course = String(Math.round(bearing) % 360).padStart(3, '0');
  if (distance > zone.radius) {
    return `${status} / ${course}° · ${(distance / 1000).toFixed(1)} KM · BELOW ${zone.ceiling} M`+check;
  }
  if (snap.altitudeMeters < 10) return status+' / CLIMB ABOVE 10 M';
  if (snap.altitudeMeters > zone.ceiling) return `${status} / DESCEND BELOW ${zone.ceiling} M`;
  if(check)return status+' / IN ZONE'+check;
  if(zone.airfield && zone.status===zone.airfield)return status+' / IN ZONE · FORWARD SPAWN';
  if(zone.claim && zone.claim<6)return status+' / IN ZONE · AIRFIELD IN '+Math.ceil(6-zone.claim)+' S';
  return `${status} / IN ZONE · ${Math.floor(zone.radius - distance)} M TO EDGE`;
}

export class HudUI {
  private navalLead!:NavalLead;
  private container: HTMLElement;
  private readonly readouts=new Map<string,HTMLElement>();
  private readonly trial:CircuitDisplay;
  private readonly crewSignals:CrewSignals;
  private readonly sortieReport:SortieReport;
  private readonly alpine:AlpineDisplay;
  private readonly fjord:FjordDisplay;
  private readonly nature: NatureDisplay;
  private readonly navalSight:NavalSight;
  private readonly deck: DeckDisplay;
  private readonly rescue: RescueDisplay;
  private readonly evac:EvacDisplay;
  private readonly bars=new WeakMap<HTMLElement,{lit:number,color:string}>();
  private readonly route:Route={};
  private compassCanvas!: HTMLCanvasElement;
  private compassCtx!: CanvasRenderingContext2D;
  private compassBadgesEl!: HTMLElement;
  private fpvTargetEl!: HTMLElement;
  private radarCanvas!: HTMLCanvasElement;
  private radarCtx!: CanvasRenderingContext2D;
  private markersLayer!: HTMLElement;
  private readonly cockpitSight = new CockpitSight();
  private readonly translateMarkers=CSS.supports('translate','1cqw 1cqh') && CSS.supports('container-type','size');
  private readonly markerPool:{root:HTMLElement,bar:HTMLElement,fill:HTMLElement,label:Text,coastal:boolean,hp?:number}[]=[];
  private leadSvg!: SVGSVGElement;
  private leadPip!: HTMLElement;
  private leadLine!: SVGLineElement;
  private leadId?:string;
  private readonly lock=new TargetLock();
  private lockHint='';
  private releasePeek?:()=>void;
  public get lockedTargetId(){return this.lock.id;}
  public toggleTargetLock(){this.lock.toggle();}
  public resetTargetLock(){
    this.lock.reset();
    this.leadId=undefined;
    this.releasePeek?.();
  }
  private leadMarker?:HTMLElement;
  private markedMarker?:HTMLElement;
  private reticleEl!: HTMLElement;
  private blisterHintUntil?:number;
  private radarSweepRad = 0;
  private climbSample?: {time:number, knots:number};
  private arenaPanel!: HTMLElement;
  private readonly interceptNotice=document.createElement('span');
  private arenaRows!: HTMLTableSectionElement;
  private arenaResults!: HTMLElement;
  private setCrowdedSolo!:(crowded:boolean)=>void;
  private lastArena?: HudSnapshot['arena'];
  private readonly quickVote:QuickVote;
  private arenaSignal?: NonNullable<HudSnapshot['arena']>['signal'];
  private lastCareer?: CareerChange;
  private lastHost = false;

  private gunHit:GunHit;
  private cameraButton:CameraButton;
  private muteHint='';
  private assistHint='';
  private gearHint='';
  private onOpenLobby: () => void;
  private onToggleMute: () => void;
  private onRestart: () => void;

  constructor(
    container: HTMLElement,
    callbacks: {
      onPump?:()=>void;
      onAlpineAssist?:()=>void;
      onOrdnance:()=>void;
      onDropBomb: () => void;
      onBailHeld: (held:boolean) => void;
      onSignalSurvivor: ()=>void;
      onSteerSurvivor: (turn:-1|0|1)=>void;
      onToggleGear: () => void;
      onToggleCam: () => void;
      onRearPeek: (held:boolean)=>void;
      onOpenLobby: () => void;
      onLeaveMatch: () => void;
      onEndMatch: () => void;
      onCrewLobby: () => void;
      onToggleMute: () => void;
      onRestart: () => void;
      onNewEvacRoute: () => void;
      onArenaRematch: () => void;
      onArenaVote: (choice:number) => void;
    }
  ) {
    this.container = container;
    this.onOpenLobby = callbacks.onOpenLobby;
    this.onToggleMute = callbacks.onToggleMute;
    this.onRestart = callbacks.onRestart;
    this.buildDom();
    this.crewSignals=new CrewSignals(this.container);
    this.sortieReport=new SortieReport(this.readouts.get('#end-summary')!.parentElement!);
    this.trial=new CircuitDisplay(this.container);
    this.alpine=new AlpineDisplay(this.container,callbacks.onAlpineAssist);
    this.fjord=new FjordDisplay(this.container);
    this.nature=new NatureDisplay(this.container);
    this.navalSight=new NavalSight(this.container,callbacks.onOrdnance);
    this.deck=new DeckDisplay(this.container);
    this.rescue=new RescueDisplay(this.container,callbacks.onSignalSurvivor,callbacks.onSteerSurvivor);
    this.evac=new EvacDisplay(this.container);
    this.quickVote=new QuickVote(this.arenaResults,callbacks.onArenaVote);
    this.gunHit=new GunHit(this.container);
    this.cameraButton=new CameraButton(this.container.querySelector<HTMLButtonElement>('#btn-hud-cam')!,callbacks.onToggleCam);
    this.cameraButton.update('chase');
    const mark=this.readouts.get('#btn-hud-lock')!;
    const pump=this.readouts.get('#crew-pump')!;
    pump.onclick=()=>{if(!pump.hidden)callbacks.onPump?.();};
    pump.onpointerdown=e=>e.stopPropagation();
    pump.onmousedown=e=>e.stopPropagation();
    const rear=this.readouts.get('#btn-hud-rear')!;
    mark.onclick=()=>this.toggleTargetLock();
    mark.onpointerdown=e=>e.stopPropagation();
    let pointer:number|undefined;
    const release=this.releasePeek=()=>{
      if(pointer===undefined)return;
      pointer=undefined;
      callbacks.onRearPeek(false);
    };
    rear.onpointerdown=e=>{
      if(e.button!==0 || pointer!==undefined)return;
      e.preventDefault();
      e.stopPropagation();
      pointer=e.pointerId;
      rear.setPointerCapture(pointer);
      callbacks.onRearPeek(true);
    };
    rear.onpointerup=rear.onpointercancel=rear.onlostpointercapture=e=>{
      if(e.pointerId===pointer)release();
    };
    window.addEventListener('blur',release);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
    const refreshKeys=()=>{
      const key=briefingKeys();
      const suffix=(label:string)=>label==='Unbound'?'':' ('+label+')';
      const assist=key('assist'), pause=key('pause');
      this.assistHint=assist==='Unbound'?'':' ['+assist+']';
      this.lockHint=suffix(key('targetLock'));
      setReadout(rear,'REAR'+suffix(key('rearPeek')));
      this.muteHint=suffix(key('mute'));
      this.gearHint=suffix(key('gear'));
      setReadout(pump,'Pump'+suffix(key('repair')));
      const mute=this.readouts.get('#btn-hud-mute')!;
      setReadout(mute,(mute.textContent?.startsWith('MUTED')?'MUTED':'AUDIO')+this.muteHint);
      setReadout(this.readouts.get('#btn-hud-lobby')!,'MENU'+suffix(pause==='Esc'?'ESC':pause));
      this.readouts.get('#btn-hud-bomb')!.title='Drop bomb'+suffix(key('dropBomb'));
      // Refresh even if the gear position is unchanged after rebinding.
      delete this.readouts.get('#btn-hud-gear')!.dataset.state;
    };
    refreshKeys();
    window.addEventListener(CONTROL_BINDINGS_EVENT,refreshKeys);
    const bail=this.container.querySelector<HTMLButtonElement>('#arena-bail')!;
    bail.onpointerdown=e=>{
      if(e.button!==0)return;
      e.preventDefault();
      e.stopPropagation();
      bail.setPointerCapture(e.pointerId);
      callbacks.onBailHeld(true);
    };
    bail.onlostpointercapture=bail.onpointercancel=bail.onpointerup=()=>callbacks.onBailHeld(false);
    bail.oncontextmenu=e=>e.preventDefault();
    window.addEventListener('blur',()=>callbacks.onBailHeld(false));
    this.container.querySelector('#arena-rematch')?.addEventListener('click', () => {
      if (!this.lastArena?.winner || betaClosed(this.lastArena)) return;
      if (this.lastArena.local) {
        callbacks.onArenaRematch();
        return;
      }
      if (!net.isHost) return;
      // The roster may promote a host before the next arena snapshot removes the old one.
      if (!this.hasRematchOpponent()) {
        this.needsOpponent = true;
        this.showArenaResults(this.lastArena.winner);
        return;
      }
      callbacks.onArenaRematch();
    });
    this.container.querySelector('#btn-end-leave')?.addEventListener('click',callbacks.onLeaveMatch);
    this.container.querySelector('#btn-end-new-route')!.addEventListener('click',callbacks.onNewEvacRoute);
    this.container.querySelector('#arena-leave')?.addEventListener('click',callbacks.onLeaveMatch);
    this.container.querySelector('#arena-lobby')?.addEventListener('click',()=>{
      const round=this.lastArena;
      if(round?.winner && !round.local && !betaClosed(round) && net.isHost){
        callbacks.onEndMatch();
        return;
      }
      if(round?.winner && !round.local && !round.quickPlay && !betaClosed(round) && net.inRoom)
        callbacks.onCrewLobby();
      else callbacks.onOpenLobby();
    });
    this.container.querySelector('#btn-hud-bomb')?.addEventListener('click', callbacks.onDropBomb);
    this.container.querySelector('#btn-hud-gear')?.addEventListener('click', callbacks.onToggleGear);
  }

  public show(): void {
    // A reconnect may reopen a completed round with a new socket.
    this.container.querySelector('#hud-end-modal')?.removeAttribute('data-scored');
    this.container.classList.remove('hidden');
  }

  public hide(): void {
    this.crewSignals.update();
    this.releasePeek?.();
    this.gunHit.update(undefined);
    this.blisterHintUntil=undefined;
    this.readouts.get('#blister-hint')!.hidden=true;
    this.container.classList.add('hidden');
  }

  private buildDom(): void {
    const buildSegments = (id: string) =>
      `<div class="seg-meter" id="${id}">${Array.from({ length: 10 }, () => `<span class="seg"></span>`).join('')}</div>`;

    this.container.innerHTML = `
      <!-- Projected enemy brackets & lead pips -->
      <div id="bomb-sight" hidden style="position:absolute;transform:translate(-50%,-13px);pointer-events:none;color:#ffcf6d;text-shadow:0 1px 3px black;font:bold 11px system-ui;text-align:center"><div style="font-size:26px;line-height:1">⊕</div>DROP</div>
      <div id="run-guide"></div>
      <section id="mission-act" aria-label="Rescue orders" hidden>
        <strong id="mission-act-title"></strong>
        <div id="mission-act-hint"></div>
        <div id="mission-act-notice" role="status" aria-atomic="true"></div>
      </section>
      <div id="stall-cue" role="status" aria-atomic="true" hidden></div>
      <div id="climb-cue" role="status" hidden>ADD POWER · EASE CLIMB</div>
      <section id="arena-panel" hidden>
        <div id="arena-beta-clock" role="timer" hidden></div>
        <div id="arena-signal" role="status" aria-atomic="true"></div>
        <div id="arena-team-score" hidden aria-label="Team kills">
          <span data-team="red"></span><span id="team-divider"> · </span><span data-team="blue"></span>
          <span id="arena-goal" hidden></span>
          <span id="arena-sector" role="timer" hidden></span>
          <span id="arena-clock" role="timer" hidden></span>
        </div>
        <button id="arena-toggle" aria-controls="arena-list">Standings</button>
        <div id="arena-kit-current" hidden aria-label="Current loadout"></div>
        <button id="arena-bail" hidden title="Hold for one second to abandon the aircraft. This counts as a loss.">Hold to bail out</button>
        <div id="arena-list" role="region" aria-label="Scroll pilot rankings" tabindex="0">
          <div id="arena-local-help" hidden>Unlimited · Pause to end the battle and log your flight.</div>
          <table id="arena-scores" aria-label="Free-for-all standings">
            <thead><tr><th aria-label="Rank">#</th><th>Pilot</th><th aria-label="Kills">K</th><th aria-label="Deaths">D</th><th aria-label="Points">Pts</th><th hidden aria-label="Assists" title="Assists">A</th><th hidden>Team</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
      </section>
      <section id="arena-results" hidden role="dialog" aria-labelledby="arena-winner" tabindex="-1">
        <div class="arena-debrief">
          <div class="arena-kicker">Team deathmatch · Final standings</div>
          <h2 id="arena-winner"></h2>
          <div id="round-report" hidden></div>
          ${careerStrip('arena-career')}
          <section id="arena-vote" aria-label="Next flight" hidden></section>
          <footer>
            <span id="arena-waiting">Waiting for the host to start a rematch.</span>
            <button id="arena-rematch" hidden>Rematch</button>
            <button id="arena-lobby">Crew lobby</button>
            <button id="arena-leave" hidden>Leave room</button>
          </footer>
        </div>
      </section>
      <div id="blister-hint" role="status" hidden>Drag to aim · Hold Fire<br>Double-tap to recenter</div>
      <div id="target-actions" hidden>
        <button type="button" class="hud-btn" id="btn-hud-lock" aria-pressed="false" title="Mark the aircraft nearest your sight">LOCK</button>
        <button type="button" class="hud-btn" id="btn-hud-rear" aria-pressed="false" title="Hold to look behind">REAR</button>
        <span id="target-bearing" hidden></span>
      </div>
      <div id="hud-markers" class="hud-markers"></div>

      <svg id="hud-lead-svg" class="hud-lead-svg" aria-hidden="true">
        <line stroke="#ffd977" stroke-width="1.5" stroke-dasharray="2 5" stroke-linecap="round"/>
      </svg>
      <div id="hud-lead-pip" class="lead-pip" hidden aria-hidden="true"></div>

      <!-- Ultra-crisp golden cross-ring turret reticle (matches gameplay concept art) -->
      <div id="hud-reticle" class="hud-reticle">
        <svg viewBox="0 0 56 56" width="56" height="56" aria-hidden="true">
          <path class="burst-wings" d="M9 19a21 21 0 0 0 0 18M47 19a21 21 0 0 1 0 18" fill="none"/>
          <circle cx="28" cy="28" r="13" fill="none" stroke="rgba(16,24,28,0.65)" stroke-width="3.2"/>
          <circle cx="28" cy="28" r="13" fill="none" stroke="#f7d36b" stroke-width="1.6"/>
          <line x1="28" y1="4" x2="28" y2="15" stroke="rgba(16,24,28,0.65)" stroke-width="3.2" stroke-linecap="round"/>
          <line x1="28" y1="4" x2="28" y2="15" stroke="#f7d36b" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="28" y1="41" x2="28" y2="52" stroke="rgba(16,24,28,0.65)" stroke-width="3.2" stroke-linecap="round"/>
          <line x1="28" y1="41" x2="28" y2="52" stroke="#f7d36b" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="4" y1="28" x2="15" y2="28" stroke="rgba(16,24,28,0.65)" stroke-width="3.2" stroke-linecap="round"/>
          <line x1="4" y1="28" x2="15" y2="28" stroke="#f7d36b" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="41" y1="28" x2="52" y2="28" stroke="rgba(16,24,28,0.65)" stroke-width="3.2" stroke-linecap="round"/>
          <line x1="41" y1="28" x2="52" y2="28" stroke="#f7d36b" stroke-width="1.6" stroke-linecap="round"/>
          <g class="arc-stop" fill="none" stroke-linecap="round">
            <path d="M14 42l10-10m8-8 10-10" stroke="#651321" stroke-width="6"/>
            <path d="M14 42l10-10m8-8 10-10" stroke="#ff574b" stroke-width="4"/>
            <path d="M14 42l10-10m8-8 10-10" stroke="white" stroke-width="1.6"/>
          </g>
          <circle cx="28" cy="28" r="2.1" fill="#fff2b2" stroke="rgba(16,24,28,0.75)" stroke-width="0.9"/>
        </svg>
        <span id="hud-arc-limit" role="status">ARC LIMIT</span>
      </div>

      <!-- Top-Left: Crisp MAYDAY: PACIFIC Naval Emblem + FPS & Objective Count -->
      <div class="hud-brand">
        <div class="brand-wordmark">
          <div class="brand-line-top">MAYDAY:</div>
          <div class="brand-line-bot">
            <svg class="brand-anchor" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="5" r="2.2"/>
              <line x1="12" y1="7.2" x2="12" y2="20"/>
              <line x1="8" y1="10.5" x2="16" y2="10.5"/>
              <path d="M5 14c0 3.8 3.2 6.5 7 6.5s7-2.7 7-6.5"/>
            </svg>
            <span>PACIFIC</span>
          </div>
        </div>
        <div class="brand-meta">
          <span id="hud-fps" class="fps-readout">60 FPS</span>
          <span class="meta-sep">·</span>
          <span id="hud-mission-pill" class="mission-summary">RESCUE 0/2 · MINES 0/2</span>
        </div>
      </div>

      <!-- Top-Center: Real Scrolling Horizontal Degree Compass Tape + Hanging Objective Badges -->
      <div class="hud-compass-wrap">
        <div class="compass-caret"></div>
        <div class="compass-tape-mask">
          <canvas id="hud-compass-canvas" width="440" height="44"></canvas>
        </div>
        <div id="hud-compass-badges" class="compass-badges"></div>
        <div id="hud-fpv-target" class="fpv-target-callout"></div>
      </div>

      <!-- Top-Right: Discreet Utility Buttons -->
      <div class="hud-actions">
        <button id="btn-hud-bomb" hidden title="Drop bomb" class="hud-btn"></button>
        <button id="btn-hud-gear" hidden class="hud-btn"></button>
        <button id="btn-hud-cam" class="hud-btn">CHASE</button>
        <button id="btn-hud-settings" aria-label="Flight settings" class="hud-btn">⚙</button>
        <button id="btn-hud-mute" class="hud-btn">AUDIO</button>
        <button id="btn-hud-lobby" class="hud-btn" title="Flight menu · Resume, settings and exit">MENU</button>
      </div>

      <section id="crew-flood" aria-label="Hull flooding" hidden>
        <div>
          <strong id="crew-flood-label"></strong>
          <span id="crew-flood-order" role="status"></span>
        </div>
        <button type="button" id="crew-pump" aria-describedby="crew-flood-order" hidden>Pump</button>
      </section>
      <!-- Center Ops Action Banner (when winching/defusing) -->
      <div id="hud-ops-banner" class="hud-ops-banner hidden">
        <div id="hud-ops-label">WINCHING PILOT...</div>
        <div class="ops-bar"><div id="hud-ops-fill"></div></div>
      </div>

      <!-- Bottom-Left (Chase Mode): Translucent Dark-Teal Flight Telemetry Card -->
      <div class="hud-bottom-left">
        <div class="flight-primary">
          <div class="fp-cell">
            <small>AIRSPEED</small>
            <div class="fp-val"><strong id="hud-speed">118</strong><span class="fp-unit">KT</span></div>
          </div>
          <div class="fp-cell">
            <small>ALT <span id="hud-vsi" hidden></span></small>
            <div class="fp-val"><strong id="hud-alt">45m</strong></div>
          </div>
          <div class="fp-cell">
            <small>THROTTLE</small>
            <div class="fp-val fp-gold"><strong id="hud-thr">72%</strong></div>
          </div>
        </div>

        <div class="flight-aero-strip">
          <span>FLAPS <b id="hud-flaps">UP</b></span>
          <span>TRIM <b id="hud-trim">0%</b></span>
          <span>AoA <b id="hud-aoa">2°</b></span>
          <span>G <b id="hud-g">1.0</b></span>
          <span>WIND <b id="hud-wind">8KT</b></span>
        </div>

        <div class="seg-row">
          <span class="seg-label">HULL</span>
          ${buildSegments('hud-hull-segs')}
        </div>
        <div class="seg-row" id="hud-engine-bar">
          <span class="seg-label">ENGINES</span>
          ${buildSegments('hud-eng-segs')}
        </div>
        <div id="hud-engine-controls" hidden role="group" aria-label="Manual engine controls">
          <span title="Propeller pitch · 0% coarse to 100% fine">PITCH <b id="hud-prop-pitch"></b></span>
          <span title="Cooling shutters · 100% fully open">COOL <b id="hud-cooling"></b></span>
          <span>HEAT <b id="hud-heat"></b></span>
          <strong id="hud-heat-advice" hidden></strong>
        </div>

        <div class="flight-pills">
          <span id="hud-water-badge" class="status-pill pill-water hidden">WATER PLANING</span>
          <span id="hud-inv-badge" class="status-pill pill-inv hidden">INVERTED</span>
        </div>
      </div>

      <!-- Bottom-Left (FPV Mode Only): Ultra-Slim Crew Strip matching 1_mayday_pacific_fpv.jpg -->
      <div class="hud-fpv-crew-strip">
        <span class="fpv-crew-item"><i class="crew-dot"></i>PILOT: <b id="fpv-pilot-val">KB</b></span>
        <span class="fpv-crew-sep">|</span>
        <span class="fpv-crew-item"><i class="crew-dot"></i>GUNNER: <b id="fpv-gunner-val">MOUSE</b></span>
        <span class="fpv-crew-sep">|</span>
        <span class="fpv-crew-item"><i class="crew-dot"></i>OPS: <b id="fpv-ops-val">AI</b></span>
      </div>

      <!-- Bottom-Right: Crew Status Card Docked Beside High-Craft Circular Marine Radar -->
      <div class="hud-bottom-right">
        <div class="crew-card">
          <div class="crew-card-title">Crew Status</div>
          <div class="crew-pill pill-pilot">PILOT: <strong id="crew-pilot-val">KB</strong></div>
          <div class="crew-pill pill-gunner">GUNNER: <strong id="crew-gunner-val">MOUSE</strong></div>
          <div class="crew-pill pill-ops">OPS: <strong id="crew-ops-val">AI</strong> <span id="hud-ops-status">[STANDBY]</span></div>
        </div>
        <div class="radar-bezel">
          <canvas id="hud-radar" width="172" height="172" class="hud-radar"></canvas>
        </div>
      </div>

      <!-- Mission End Modal -->
      <div id="hud-end-modal" class="end-modal hidden">
        <div class="end-card">
          <h2 id="end-title">MISSION COMPLETE</h2>
          <p id="end-summary"></p>
          <section id="evac-manifest" aria-label="Evacuation manifest" hidden>
            <header><strong id="evac-route"></strong><span id="evac-condition"></span></header>
            <table aria-label="Pickup log">
              <thead><tr><th scope="col">Pickup</th><th scope="col">Passengers</th><th scope="col">Leg time</th></tr></thead>
              <tbody></tbody>
            </table>
          </section>
          ${careerStrip('end-career')}
          <div id="end-score-scroll" tabindex="0" role="region" aria-label="Flight standings">
            <table id="flight-scores" class="flight-scores" hidden>
              <thead><tr><th>Aircraft</th><th>Kills</th><th>Assists</th></tr></thead>
              <tbody></tbody>
            </table>
            <table id="canyon-results" class="flight-scores" aria-label="Canyon Run standings" hidden>
              <thead><tr><th>Rank</th><th>Pilot</th><th>Penalty</th><th>Total</th></tr></thead>
              <tbody></tbody>
            </table>
          </div>
          <div class="end-buttons">
            <button id="btn-end-restart" class="btn-launch">FLY AGAIN</button>
            <button id="btn-end-new-route" class="hud-btn big" hidden>New route</button>
            <button id="btn-end-lobby" class="hud-btn big">MAIN MENU</button>
            <button id="btn-end-leave" class="hud-btn big" hidden>LEAVE ROOM</button>
          </div>
        </div>
      </div>
    `;

    // Only index the persistent shell, never pooled targets or changing rows.
    for(const el of this.container.querySelectorAll<HTMLElement>('[id]'))this.readouts.set('#'+el.id,el);
    this.navalLead=new NavalLead(this.container);
    this.arenaPanel = this.container.querySelector('#arena-panel')!;
    this.arenaResults = this.container.querySelector('#arena-results')!;
    const toggle = this.arenaPanel.querySelector('button')!;
    const scores = this.arenaPanel.querySelector<HTMLElement>('#arena-list')!;
    this.arenaRows = scores.querySelector('table')!.tBodies[0];
    // Keyboard scrolling must not also pitch the aircraft or fire the guns.
    for(const list of [scores,this.container.querySelector<HTMLElement>('#end-score-scroll')!])list.addEventListener('keydown', event => {
      if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End','Space'].includes(event.code)) event.stopPropagation();
    });
    const expand = (open:boolean) => {
      scores.hidden = !open && this.arenaResults.hidden;
      toggle.setAttribute('aria-expanded', String(open));
    };
    const roomy = matchMedia('(min-width:900px) and (min-height:600px)');
    const short = matchMedia('(max-height:768px)');
    let crowdedSolo = false;
    const applyDefault = () => expand(roomy.matches && !(crowdedSolo && short.matches));
    // Changing scores must not undo a pilot's manual expansion.
    this.setCrowdedSolo = crowded => {
      if (crowdedSolo === crowded) return;
      crowdedSolo = crowded;
      applyDefault();
    };
    applyDefault();
    roomy.addEventListener('change', applyDefault);
    short.addEventListener('change', () => { if (crowdedSolo) applyDefault(); });
    toggle.addEventListener('click', () => expand(scores.hidden));

    this.compassCanvas = this.container.querySelector('#hud-compass-canvas')!;
    this.compassCtx = this.compassCanvas.getContext('2d')!;
    this.compassBadgesEl = this.container.querySelector('#hud-compass-badges')!;
    this.fpvTargetEl = this.container.querySelector('#hud-fpv-target')!;
    this.markersLayer = this.container.querySelector('#hud-markers')!;
    if(this.translateMarkers)this.markersLayer.style.containerType='size';
    this.leadSvg = this.container.querySelector('#hud-lead-svg')!;
    this.leadLine = this.leadSvg.querySelector('line')!;
    this.leadPip = this.container.querySelector('#hud-lead-pip')!;
    this.reticleEl = this.container.querySelector('#hud-reticle')!;
    this.radarCanvas = this.container.querySelector('#hud-radar')!;
    this.radarCtx = this.radarCanvas.getContext('2d')!;

    this.container.querySelector('#btn-hud-lobby')?.addEventListener('click', () => this.onOpenLobby());
    this.container.querySelector('#btn-hud-mute')?.addEventListener('click', () => this.onToggleMute());
    this.container.querySelector('#btn-end-restart')?.addEventListener('click', () => this.onRestart());
    this.container.querySelector('#btn-end-lobby')?.addEventListener('click', () => this.onOpenLobby());
  }

  private needsOpponent = false;
  private runResult = '';

  // Use the same score table in flight and at debrief. A narrow screen can
  // collapse it in flight, but the final standings always remain available.
  private hasRematchOpponent(){
    return net.players.some(p=>p.seat==='wingman' && p.ready && p.id!==net.playerId) ||
      this.lastArena?.ranks.some(p=>p.skill && p.team==='blue');
  }

  private showArenaResults(winner?: NonNullable<HudSnapshot['arena']>['winner']) {
    const result = this.arenaResults;
    const list = this.arenaPanel.querySelector<HTMLElement>('#arena-list')!;
    const entering = result.hidden;
    result.hidden = !winner;
    if (!winner) {
      this.quickVote.update();
      this.needsOpponent=false;
      if (!entering) {
        result.before(this.arenaPanel);
        list.hidden = this.arenaPanel.querySelector('button')!.getAttribute('aria-expanded') !== 'true';
        list.scrollTop = 0;
      }
      return;
    }
    result.dataset.winner = winner;
    const final=this.lastArena;
    const ended=betaClosed(final);
    const title=result.querySelector('#arena-winner')!;
    if(winner==='ffa'){
      const leader=final?.ranks.find(row=>row.id===final.winnerId);
      const name=final?.winnerName || leader?.name;
      title.textContent=name ? name+' WINS' : 'FINAL STANDINGS';
    }else title.textContent=winner==='draw'?'DRAW':winner.toUpperCase()+' WINS';
    if(entering){
      const pilot=final?.ranks.find(row=>row.mine);
      const won=winner==='ffa' ? !!pilot && pilot.id===final?.winnerId : winner===pilot?.team;
      renderRoundReport(result.querySelector<HTMLElement>('#round-report')!,pilot,won);
      result.querySelector<HTMLElement>('.arena-debrief')!.scrollTop=0;
    }
    const local=!!this.lastArena?.local;
    const canRematch=!ended && !final?.quickPlay && (local || net.isHost);
    result.querySelector<HTMLButtonElement>('#arena-rematch')!.hidden = !canRematch;
    result.querySelector<HTMLButtonElement>('#arena-leave')!.hidden=local || ended || (!!final?.quickPlay && !net.isHost) || !net.inRoom;
    result.querySelector('#arena-lobby')!.textContent=local || ended?'Main menu':net.isHost?'Return all to lobby':final?.quickPlay?'Leave room':'Crew lobby';
    const note = result.querySelector<HTMLElement>('#arena-waiting')!;
    if(local || !canRematch || this.hasRematchOpponent())this.needsOpponent=false;
    note.hidden = ended || !!final?.quickPlay || (local && !this.needsOpponent);
    note.textContent = local || ended ? '' : this.needsOpponent ? 'Invite a wingman or add an enemy bot in the lobby.'
      : 'Returning to lobby after 12 seconds unless the host starts a rematch.';
    if (entering) {
      result.querySelector('#arena-vote')!.before(this.arenaPanel);
      list.hidden = false;
      list.scrollTop = 0;
      result.focus({preventScroll:true});
    }
  }

  private updateArena(arena: HudSnapshot['arena']) {
    // Keep the live region mounted and announce only changes, independent of score updates.
    const signal = arena && !arena.local && !arena.winner && !betaClosed(arena) ? arena.signal : undefined;
    if (this.arenaSignal !== signal) {
      this.arenaSignal = signal;
      const notice = this.readouts.get('#arena-signal')!;
      if (signal) notice.dataset.signal = signal;
      else delete notice.dataset.signal;
      notice.textContent = signal === 'lost' ? 'Waiting for aircraft' : signal === 'delayed' ? 'Updates delayed' : '';
    }
    if (!arena) {
      if (this.lastArena) {
        if (this.lastArena.winner) this.showArenaResults();
        this.arenaPanel.hidden = true;
        this.arenaRows.replaceChildren();
        this.lastArena = undefined;
        this.setCrowdedSolo(false);
      }
      return;
    }
    // Pose and respawn changes are frequent. Only redraw when standings change.
    const { ranks,teams,winner,killLimit,zone,flags,clock,betaSeconds,betaEnded } = arena;
    const previous = this.lastArena;
    // Departures after the cutoff must not remove pilots from the final table.
    const ended=betaClosed(arena);
    // Ballots and the launch clock change independently of the final standings.
    if(winner)this.quickVote.update(ended?undefined:arena.quickPlay,arena.playerId);
    if(previous?.winner && previous.id===arena.id && betaClosed(previous) && ended)return;
    const last = previous?.ranks;
    // A new aircraft can spawn without changing the standings.
    if(!previous || arena.model!==previous.model || arena.weapon!==previous.weapon ||
       arena.boost!==previous.boost || arena.waitingForRespawn!==previous.waitingForRespawn || winner!==previous.winner){
      const kit=this.arenaPanel.querySelector<HTMLElement>('#arena-kit-current')!;
      kit.hidden=!!winner || arena.waitingForRespawn;
      kit.textContent=arenaKitLabel(arena.model,arena.weapon)+(arena.boost?' · +15%':'');
      kit.title=arena.boost?'Pilot upgrade · 15% more weapon damage in solo battles':'Current aircraft and weapon';
    }
    if(!previous || betaSeconds!==previous.betaSeconds || betaEnded!==previous.betaEnded || winner!==previous.winner){
      const timer=this.arenaPanel.querySelector<HTMLElement>('#arena-beta-clock')!;
      timer.hidden=arena.local || (!ended && betaSeconds==null);
      timer.textContent=timer.hidden?'':ended?'Beta ended':'Beta · '+clockText(betaSeconds??0);
      timer.classList.toggle('urgent',ended || (betaSeconds??Infinity)<=60);
    }
    if (!previous || clock?.seconds !== previous.clock?.seconds || clock?.overtime !== previous.clock?.overtime ||
        betaSeconds!==previous.betaSeconds || betaEnded!==previous.betaEnded) {
      const timer = this.arenaPanel.querySelector<HTMLElement>('#arena-clock')!;
      timer.hidden = !clock || ended || (betaSeconds!=null && (clock.overtime || betaSeconds<=clock.seconds));
      timer.classList.toggle('urgent', !!clock && !clock.overtime && clock.seconds <= 60);
      timer.classList.toggle('overtime', !!clock?.overtime);
      timer.textContent = !clock ? '' : clock.overtime ? 'OVERTIME' : clockText(clock.seconds);
    }
    // Keep ticking capture clocks independent of the standings table.
    if(!previous || zone?.rotating || previous.zone?.rotating){
      const seconds=Math.ceil(zone?.remaining??0);
      if(!previous || previous.zone?.sector!==zone?.sector || previous.winner!==winner ||
         previous.zone?.rotating!==zone?.rotating || Math.ceil(previous.zone?.remaining??0)!==seconds){
        const sector=this.arenaPanel.querySelector<HTMLElement>('#arena-sector')!;
        sector.hidden=!zone?.rotating || !!winner;
        sector.classList.toggle('handoff',seconds<=8);
        sector.textContent=sector.hidden?'':'Sector '+zone?.sector+' · '+seconds+'s';
      }
    }
    if (zone) {
      for (const team of ['red','blue'] as const) {
        const seconds = Math.floor(zone[team]);
        if (previous?.zone && previous.winner === winner && Math.floor(previous.zone[team]) === seconds) continue;
        // A time limit can settle a capture match by a fraction of a second.
        const score = winner && (betaEnded || clock?.seconds===0) ? zone[team].toFixed(3) : seconds;
        this.arenaPanel.querySelector(`#arena-team-score [data-team="${team}"]`)!.textContent =
          team.toUpperCase()+' '+score+'s';
      }
    }
    if (previous?.teams?.red === teams?.red && previous?.teams?.blue === teams?.blue &&
      previous?.flags?.red===flags?.red && previous?.flags?.blue===flags?.blue &&
      previous?.flags?.goal===flags?.goal && previous?.signal===arena.signal &&
      previous?.flags?.bases.red.carrier===flags?.bases.red.carrier &&
      previous?.flags?.bases.blue.carrier===flags?.bases.blue.carrier &&
      previous?.zone?.goal === zone?.goal && previous?.zone?.rotating === zone?.rotating &&
      previous?.team === arena.team && previous?.local === arena.local && !!previous?.clock === !!clock &&
      previous?.quickPlay?.mode===arena.quickPlay?.mode && previous?.quickPlay?.round===arena.quickPlay?.round &&
      previous?.winner === winner && betaClosed(previous)===ended && previous?.winnerId===arena.winnerId &&
      previous?.winnerName===arena.winnerName && previous?.killLimit === killLimit && this.lastHost === net.isHost &&
      (last === ranks || last && last.length === ranks.length && ranks.every((r,i) =>
      r.name === last[i].name && r.skill === last[i].skill && r.mine === last[i].mine && r.team === last[i].team &&
      r.kills === last[i].kills && r.deaths === last[i].deaths && r.assists === last[i].assists && r.rescues === last[i].rescues &&
      r.captures === last[i].captures && r.points === last[i].points))) {
      this.lastArena = arena;
      return;
    }
    this.lastArena = arena;
    this.lastHost = net.isHost;
    this.setCrowdedSolo(!!arena.local && ranks.length > 6);
    this.arenaPanel.hidden = false;
    if (winner || previous?.winner) this.showArenaResults(winner);
    const strip = this.arenaPanel.querySelector<HTMLElement>('#arena-team-score')!;
    strip.hidden = !teams && !killLimit && !clock && !arena.quickPlay;
    for(const el of strip.querySelectorAll<HTMLElement>('[data-team],#team-divider'))el.hidden=!teams;
    strip.setAttribute('aria-label',flags?'Flag captures':zone?'Team control time':teams?'Team kills':'Free-for-all kills and time');
    const reachedGoal = winner==='ffa' ? !!killLimit && ranks[0]?.kills>=killLimit : (winner==='red' || winner==='blue') &&
      (flags ? flags[winner]>=flags.goal : zone ? zone[winner]>=zone.goal : killLimit && teams && teams[winner]>=killLimit);
    const outcome = winner==='draw' && flags ? 'Equal captures' : winner==='draw' && arena.quickPlay ? 'Level at full time' : betaEnded ? 'Final standings' : clock?.overtime ? 'Overtime win' :
      clock?.seconds===0 && !reachedGoal ? 'Won on time' : 'Final standings';
    this.arenaResults.toggleAttribute('data-rotating',!!zone?.rotating);
    this.arenaResults.toggleAttribute('data-local',!!arena.local);
    const variant=arena.quickPlay && variantTitle[arena.quickPlay.mode];
    this.arenaResults.querySelector('.arena-kicker')!.textContent =
      (arena.local?'Solo vs bots · ':'')+(variant || (flags?'Flag Run':zone?.rotating?'Island Hop':zone?'Hold the Sky':teams?'Team deathmatch':'Free-for-all'))+' · '+outcome;
    const goal = strip.querySelector<HTMLElement>('#arena-goal')!;
    const stolen=!!(arena.signal!=='lost' && flags && arena.team && flags.bases[arena.team].carrier && !winner);
    goal.classList.toggle('flag-stolen',stolen);
    goal.hidden = !killLimit && !zone && !flags;
    if(flags){
      goal.textContent=winner?'Flag Run · Captures':stolen?'Our flag stolen!':'First to '+flags.goal+' captures';
    }else{
      goal.textContent = goal.hidden ? '' : zone ? 'Hold '+zone.goal+'s'+(zone.rotating?' total':'') : teams ? 'First to '+killLimit : 'First to '+killLimit+(killLimit===1?' kill':' kills');
    }
    if(variant && !flags){
      goal.hidden=false;
      goal.textContent=variant+' · '+(zone?'Hold '+zone.goal+'s':goal.textContent || 'Most kills');
    }
    if (teams) {
      for (const team of ['red','blue'] as const) {
        const label = strip.querySelector(`[data-team="${team}"]`)!;
        if (!zone) label.textContent = team.toUpperCase()+' '+(flags?.[team]??teams[team]);
        label.classList.toggle('mine',team===arena.team);
      }
    }
    this.arenaPanel.querySelector('table')!.setAttribute('aria-label',teams?'Team standings':'Free-for-all standings');
    this.arenaPanel.querySelector<HTMLElement>('#arena-local-help')!.hidden =
      !arena.local || !!winner || !!killLimit || !!zone || !!clock || !!flags;
    this.arenaPanel.querySelector<HTMLTableCellElement>('th:last-child')!.hidden = !teams;
    this.arenaPanel.querySelector<HTMLTableCellElement>('th[aria-label=Assists]')!.hidden = !teams;
    const metric=this.arenaPanel.querySelector<HTMLElement>('th:nth-child(5)')!;
    metric.textContent=flags?'Cap':'Pts';
    metric.title=flags?'Captures':'Points';
    metric.setAttribute('aria-label',metric.title);
    const rank = ranks.findIndex(pilot=>pilot.mine);
    this.arenaPanel.querySelector('button')!.textContent = rank<0 ? 'Standings' : `Standings · #${rank+1} of ${ranks.length}`;
    this.arenaRows.replaceChildren();
    ranks.forEach((pilot, i) => {
      const row = this.arenaRows.insertRow();
      if (pilot.mine) row.setAttribute('aria-current','true');
      if (winner==='ffa' && pilot.id===arena.winnerId) row.dataset.winner='';
      if (pilot.mine && pilot.name==='You') row.dataset.selfLabel='';
      for (const value of [i + 1, pilot.name, pilot.kills, pilot.deaths, pilot.captures ?? pilot.points]) {
        row.insertCell().textContent = String(value);
      }
      row.cells[1].title=pilot.name;
      if(pilot.rescues){
        const badge=document.createElement('small');
        badge.textContent='✚ '+pilot.rescues;
        badge.title=pilot.rescues+' rescued';
        row.cells[1].append(' ',badge);
      }
      if (pilot.skill) {
        row.dataset.bot = pilot.skill;
        const badge = document.createElement('small');
        badge.textContent = pilot.skill;
        row.cells[1].append(' ', badge);
      }
      if (teams) {
        row.dataset.team = pilot.team;
        row.insertCell().textContent = String(pilot.assists);
        row.insertCell().textContent = pilot.team?.toUpperCase() ?? '—';
      }
    });
  }

  // Only the visible slots are attached. Slots carry no aircraft or team
  // identity, so a camera cut or team switch can reuse them immediately.
  private showMarker(index:number,x:number,y:number,hp:number,text:string,coastal=false,fuel=false){
    let marker=this.markerPool[index];
    if(!marker){
      const root=document.createElement('div');
      root.className='enemy-marker';
      if(this.translateMarkers)root.style.left=root.style.top='0';
      const bar=document.createElement('div');
      bar.className='em-hp';
      const fill=document.createElement('i');
      bar.append(fill);
      const distance=document.createElement('div');
      distance.className='em-dist';
      const label=document.createTextNode('');
      distance.append(label);
      root.append(bar,distance);
      marker=this.markerPool[index]={root,bar,fill,label,coastal:false};
    }
    const {root,bar,fill,label}=marker;
    if(coastal || marker.coastal)root.classList.toggle('fuel-target',fuel);
    if(coastal!==marker.coastal){
      marker.coastal=coastal;
      root.classList.toggle('coastal-target',coastal);
      if(coastal)root.append(bar);
      else root.prepend(bar);
    }
    // Resolve against the zoomed HUD layer. The existing transform still
    // offsets the label by its own size, independently of screen position.
    if(this.translateMarkers)root.style.translate=x*100+'cqw '+y*100+'cqh';
    else {
      root.style.left=x*100+'%';
      root.style.top=y*100+'%';
    }
    if(marker.hp!==hp){
      marker.hp=hp;
      fill.style.width=hp+'%';
    }
    if(label.data!==text)label.data=text;
    if(root.parentNode!==this.markersLayer)this.markersLayer.append(root);
    return root;
  }

  private updateCrewFlood(snap:HudSnapshot){
    const panel=this.readouts.get('#crew-flood')!;
    const f=snap.crewFlood;
    const phase=f?.phase??(snap.hullDrill?'sealed':undefined);
    if(!phase||snap.arena||snap.missionState!=='playing'){
      if(!panel.hidden)panel.hidden=true;
      return;
    }
    if(panel.hidden)panel.hidden=false;
    if(panel.dataset.phase!==phase){
      panel.dataset.phase=phase;
      this.readouts.get('#crew-pump')!.hidden=phase!=='ready';
    }
    const water=Math.min(100,Math.max(0,Math.ceil(f?.water??0)));
    const seconds=(f?.seconds??0)+' s';
    const label=phase==='sealed'?'Hull sealed':phase==='sunk'?'Hull lost':
      phase==='pumping'?'Pumping · '+seconds+' · '+water+'% water':
      'Flood '+water+'%'+(phase==='air'?'':' · '+seconds+' to sink');
    const order=phase==='air'?'Land level on water · Idle below 15 kt':
      phase==='slow'?'Level wings · Idle below 15 kt':
      phase==='idle'?'Close throttle · Stay below 15 kt':
      phase==='ready'?'Tap once · 8 s repair':
      phase==='pumping'?'Stay level · Idle below 15 kt':
      phase==='sealed'?(snap.hullDrill?(snap.isOnWater?'Takeoff flaps · Full power · Pull up at 60 kt':'Climb to 55 m'):'Safe to take off'):'Flooding reached 100%';
    setReadout(this.readouts.get('#crew-flood-label')!,label);
    setReadout(this.readouts.get('#crew-flood-order')!,order);
    const fill=water+'%';
    if(panel.style.getPropertyValue('--water')!==fill)panel.style.setProperty('--water',fill);
  }

  public update(snap: HudSnapshot, islands: IslandInfo[]): void {
    const q = (id: string) => this.readouts.get(id)!;
    const isFpv = snap.cameraMode === 'fpv';
    this.container.classList.toggle('fpv-mode', isFpv);

    // Top-Left Brand Meta
    setReadout(q('#hud-fps'),Math.round(snap.fps)+' FPS  /  '+(snap.approachAssist?'ASSIST':'MANUAL')+this.assistHint);
    const missionPill = q('#hud-mission-pill');
    const director=snap.missionState==='playing'?snap.director:undefined;
    const act=q('#mission-act');
    if(act.hidden===!!director)act.hidden=!director;
    if(director){
      const number=String(director.act);
      if(act.dataset.act!==number)act.dataset.act=number;
      act.classList.toggle('under-cover',director.cover&&!director.notice);
      setReadout(q('#mission-act-title'),director.title);
      setReadout(q('#mission-act-hint'),director.hint);
      setReadout(q('#mission-act-notice'),director.notice || (director.cover?'Tender AA cover active':''));
    }
    const operation=snap.breakwater;
    const intercept=operation?.blackout || (operation?.route==='strike' && !operation.coastalStrike && (operation.stage==='strike'||operation.stage==='return'));
    if(!intercept && this.interceptNotice.parentElement)this.interceptNotice.remove();
    let pill = snap.extractionReady
      ? 'EXTRACT TO TENDER'
      : `RESCUE ${snap.rescued}/${snap.totalRescues} · MINES ${snap.defused}/${snap.totalMines}`;
    if (snap.sortie === 'dogfight') pill = 'ISLAND FURY  /  ' + snap.enemies.length + ' REMAINING';
    if (snap.sortie === 'free') pill = (snap.hullDrill?'HULL LEAK DRILL  /  ':'FREE FLIGHT  /  ') + Math.round(snap.verticalSpeedMs) + ' M/S';
    const series=snap.duel?.series;
    const leaking=!!snap.arena?.leak && !snap.arena.waitingForRespawn && !snap.arena.winner;
    if(snap.arena){
      const a=snap.arena;
      const mode=a.team ? a.team.toUpperCase()+' TEAM' : 'FREE-FOR-ALL';
      pill=mode+'  /  '+a.count+' PILOTS  /  '+a.kills+' K · '+a.deaths+' D'+(a.teams?' · '+a.assists+' A':'');
      if(a.zone) pill=(a.zone.rotating?'ISLAND HOP':'HOLD THE SKY')+'  /  '+mode+'  /  '+(a.damage || a.kills+' K · '+a.deaths+' D · '+a.assists+' A');
      if(a.flags) pill='FLAG RUN  /  '+mode+'  /  FIRST TO '+a.flags.goal+' CAPTURES';
      if(a.collision)pill='MIDAIR COLLISION  /  AIRCRAFT LOST';
      else if(a.clock?.overtime)pill=mode+'  /  OVERTIME · NEXT LEAD WINS';
      else if(a.clock && a.clock.seconds<=60)pill=mode+'  /  FINAL MINUTE · '+(a.flags?'MOST CAPTURES':a.zone?'MOST CONTROL TIME':'MOST KILLS')+' WINS';
      else if(a.collisions && !a.waitingForRespawn)pill+='  /  CONTACT ON';
      if(a.local && !a.collision)pill='SOLO · '+pill;
      if(leaking && !a.collision)pill='HULL LEAK  /  '+pill;
    }
    else if(series)pill='FIRST TO 3  /  '+series.own+'–'+series.other+'  /  ROUND '+series.round+'  /  '+series.kills+' K';
    else if(snap.duel)pill='DUEL  /  '+snap.duel.opponent+'  '+snap.duel.hull+'%';
    else if(snap.allies?.length) pill += '  /  ' + snap.allies.length + ' ALLIED';
    missionPill.classList.toggle('ready', snap.extractionReady);

    this.container.classList.toggle('rescue-run', !!snap.rescueRun);
    this.container.classList.toggle('sortie', !!snap.sortie);
    this.container.classList.toggle('free-flight', snap.sortie === 'free' || snap.sortie === 'circuit');
    const area=snap.pacificMap && snap.pacificMap!=='lagoon' ? pacificMaps[snap.pacificMap].name.toUpperCase() : undefined;
    const personal=snap.standings?.rows.find(row=>row.id===snap.standings?.pilot);
    if(operation){
      const guide=q('#run-guide');
      const target=operation.target;
      let cue=operation.blackout && !operation.firstSite && operation.target?'Choose your first target':operation.order;
      if(target){
        const course=String(Math.round(target.bearing)%360).padStart(3,'0');
        const distance=target.distance<1000 ? Math.round(target.distance/5)*5+' m' : (target.distance/1000).toFixed(1)+' km';
        const site=operation.blackout && !operation.firstSite && !cue.includes('DROP NOW')?
          (target.z===operation.fuel?.z?'Fuel ':'Radar '):'';
        cue+='  /  '+site+course+'° · '+distance;
      }
      setReadout(guide,cue);
      if(intercept){
        // Keep live threats visible alongside time-critical drop cues.
        const notice=this.interceptNotice;
        if(!notice.parentElement){
          notice.id='breakwater-pursuit';
          notice.setAttribute('role','status');
          guide.append(notice);
        }
        const fighters=operation.pursuers;
        const count=fighters?fighters+(fighters===1?' fighter':' fighters'):'Skies clear';
        const pending=6-operation.scrambled;
        const opening=operation.blackout && !operation.firstSite;
        notice.classList.toggle('blackout-choice',!!opening);
        const warning=opening?'Radar first → Sink 2 boats · Weaker guns\nFuel first → Scout 2 boats · Stop launches'+(fighters?'\n'+count+' in pursuit':''):
          operation.blackout?count+' · '+(!operation.fuelHp?
            (operation.radarHp?'Launches stopped · Radar optional':'Launches stopped · Guns weakened'):
            pending>0?'Fuel optional · Stop launches':'All waves launched'):
          !operation.radarHp?'Radar off · '+count:
          pending>0?count+' · Destroy radar to stop '+pending+' more':
          fighters?count+' in pursuit · Evade or engage':'Skies clear · All waves down';
        notice.classList.toggle('clear',!fighters&&(!(operation.blackout?operation.fuelHp:operation.radarHp)||!pending));
        setReadout(notice,warning);
      }
    }else if (snap.sortie && !snap.arena) {
      const cue = snap.duel ? 'DUEL  /  YOUR HULL '+Math.round(snap.hullRatio*100)+'%  /  HITS '+snap.duel.hits+(snap.duel.damage?'  /  '+snap.duel.damage:'  /  AI '+snap.enemies.length)
        : snap.sortie === 'dogfight' ? (area??'ISLAND FURY')+'  /  ' + snap.enemiesDestroyed + ' OF ' + snap.totalEnemies + (personal ? '  /  YOU '+personal.kills+' K · '+personal.assists+' A' : '')
        : (area??'OPEN PACIFIC')+'  /  ' + Math.round(snap.altitudeMeters) + ' M  /  ' + Math.round(snap.speedKnots) + ' KT';
      if(!snap.airfield && !(snap.sortie==='circuit' && snap.gate))setReadout(q('#run-guide'),snap.launchHint || cue);
    }
    this.container.classList.toggle('arena-respawning',!!snap.arena?.waitingForRespawn);
    this.crewSignals.update(snap.crewSignals);
    this.rescue.update(snap);
    const bail=q('#arena-bail');
    bail.hidden=!snap.arena?.canBail;
    if(snap.arena?.canBail){
      const {bailKey,bailProgress}=snap.arena;
      const label='Hold to bail out'+(bailKey && bailKey!=='Unbound'?' · '+bailKey:'');
      if(bail.textContent!==label)bail.textContent=label;
      bail.style.setProperty('--hold',Math.round(bailProgress*100)+'%');
    }
    this.updateArena(snap.arena);
    // Only the actual log write yields a change. Unfinished rounds and
    // formation rejoins have no award, even if they show interim standings.
    if(this.lastCareer!==snap.careerChange){
      this.lastCareer=snap.careerChange;
      showCareer(q('#arena-career'),snap.arena?snap.careerChange:undefined);
      showCareer(q('#end-career'),snap.arena?undefined:snap.careerChange);
    }
    const guide=q('#run-guide');
    // Only the free-flight location strip duplicates the instruments.
    // Keep orders, objectives and damage warnings visible in the turret.
    guide.classList.toggle('blister-passive',snap.cameraMode==='blister_gunner' &&
      snap.sortie==='free' && !operation && !snap.arena && !snap.duel && !snap.airfield && !snap.rescueRun);
    guide.classList.toggle('collision-warning',!!snap.arena?.traffic);
    this.route.bearing=undefined;
    let showingThreat=false;
    if(snap.arena){
      const a=snap.arena;
      const zone=snap.hullRatio>=.35 ? a.zone : undefined;
      // Keep immediate hazards and mission orders ahead of rear traffic.
      const priority=a.waitingForRespawn && a.signal==='lost'?'WAITING FOR CONNECTION':a.waitingForRespawn?(a.view?a.view+'  /  ':'')+(a.seconds?'RESPAWN IN '+a.seconds+' S'
        : a.respawnPending?'LAUNCHING':a.manualRespawn?'READY TO RESPAWN':'RESPAWNING')
        : snap.launchHint ? snap.launchHint
        : a.graze ? (a.graze===1?'LEFT':'RIGHT')+' WING CLIPPED  /  BREAK AWAY'
        : a.traffic || (a.repair?a.repair
        : a.fire?.mask ? fireGuide(a.fire)
        : a.engineWarning ? a.engineWarning+(snap.altitudeMeters<80?'  /  WATER REPAIR':
          a.engineWarning==='BOTH ENGINES OUT'?'  /  GLIDE TO WATER':
          a.engineWarning.endsWith('OUT')?'  /  '+(a.engineWarning.startsWith('LEFT')?'RIGHT':'LEFT')+' RUDDER':'')
        : leaking && a.flood>0 ? 'FLOODING '+Math.ceil(a.flood)+'%  /  DRAINING'
        : leaking && snap.altitudeMeters<80 ? 'HULL LEAK  /  IDLE 8 S AFTER SPLASHDOWN'
        : !zone && snap.hullRatio<1 && (a.damage || snap.hullRatio<.35 || snap.altitudeMeters<80)
          ? (a.damage || 'HULL '+Math.round(snap.hullRatio*100)+'%')+
          (snap.altitudeMeters<80?'  /  LAND ON WATER TO REPAIR':a.damage?'  /  HULL '+Math.round(snap.hullRatio*100)+'%':'')
        : '');
      // With the map hidden there is no ring around a pursuer. Share the
      // zone strip, except when the pilot needs a climb or descent order.
      const allowCheck=!zone || (document.documentElement.dataset.mapSide==='off' &&
        (Math.hypot(zone.x-snap.shipX,zone.z-snap.shipZ)>zone.radius ||
          (snap.altitudeMeters>=10 && snap.altitudeMeters<=zone.ceiling)));
      const threat=!priority && allowCheck && !a.winner && !a.clock?.overtime && a.signal!=='lost' &&
        snap.missionState==='playing' ? snap.rearThreat : undefined;
      showingThreat=!!threat;
      const cue=priority || (a.flags ? flagGuide(snap,this.route,threat?.clock)
        : zone ? controlGuide(snap,this.route,threat?.clock)
        : threat ? rearGuide(threat)
        : snap.hullRatio<1 ? 'HULL '+Math.round(snap.hullRatio*100)+'%'
        : a.clock?.overtime ? (a.teams?'OVERTIME  /  NEXT KILL WINS':'OVERTIME  /  NEXT LEAD WINS')
        : a.feed || 'LEADER  /  '+a.leader+' · '+a.best+(a.best===1?' KILL':' KILLS'));
      setReadout(guide,cue);
    }
    guide.classList.toggle('rear-threat',showingThreat);
    guide.classList.toggle('flag-route',!!snap.arena?.flags);
    const gear = q('#btn-hud-gear') as HTMLButtonElement;
    const bomb=q('#btn-hud-bomb') as HTMLButtonElement;
    const marker=q('#bomb-sight');
    const b=snap.bombs;
    this.navalSight.update(snap);
    bomb.hidden=!b;
    marker.hidden=!!snap.torpedoSelected || !b || !b.boats || !b.inFront || b.x<0 || b.x>1 || b.y<0 || b.y>1;
    if(b){
      bomb.disabled=b.reload>0;
      const label=snap.torpedoSelected?'TORP':'BOMB';
      setReadout(bomb,b.reload?label+' '+b.reload+'s':label);
      const title=(snap.torpedoSelected?'Release torpedo':'Drop bomb')+(snap.dropKey && snap.dropKey!=='Unbound'?' ['+snap.dropKey+']':'');
      if(bomb.title!==title)bomb.title=title;
      if(b.boats)pill+=' / '+b.boats+' NAVAL';
      if(!marker.hidden){
        marker.style.left=b.x*100+'%';
        marker.style.top=b.y*100+'%';
      }
    }
    this.navalLead.update(b?.leads,b?.reload??0);
    const state = snap.flightGear ?? snap.airfield?.gear;
    gear.hidden = !state;
    if (state) {
      gear.disabled = !!snap.airfield?.grounded;
      if (gear.dataset.state !== state) {
        gear.dataset.state = state;
        gear.textContent = 'GEAR ' + (state === 'LOWERING' ? '↓…' : state === 'RAISING' ? '↑…' : state);
        gear.title = 'Landing gear ' + state.toLowerCase() + this.gearHint + ' · Tap to toggle';
        gear.setAttribute('aria-label', 'Landing gear ' + state.toLowerCase());
      }
    }
    if (snap.airfield && !snap.fjord) {
      const airport=snap.airfield.milford || snap.milford?'NZMF':
        snap.airfield.wanaka || snap.wanaka?'NZWF':snap.airfield.queenstown?'NZQN':'';
      pill = snap.airfield.model + ' / ' + snap.airfield.clock + (airport?' / '+airport+' · '+snap.airfield.asl+' m ASL':'');
      setReadout(q('#run-guide'),snap.airfield.hint);
    }
    if (snap.sortie === 'circuit') {
      const gate = snap.gate;
      pill = courses[snap.pacificMap??'lagoon'].name.toUpperCase()+'  /  ' + snap.missionTime.toFixed(1) + ' s';
      if (gate) {
        const angle = (gate.bearing - snap.headingDeg + 540) % 360 - 180;
        const turn = Math.abs(angle)<6 ? 'AHEAD' : (angle<0?'LEFT ':'RIGHT ') + Math.round(Math.abs(angle)) + ' deg';
        const height = Math.abs(gate.height)<12 ? '' : (gate.height>0?'  /  CLIMB':'  /  DESCEND');
        const cue = gate.missed ? 'MISSED - CIRCLE BACK' : turn + height;
        setReadout(q('#run-guide'),'GATE ' + gate.number + '/' + gate.total + '  /  ' + cue + '  /  ' + Math.round(gate.distance) + 'm');
      }
    }
    if (snap.rescueRun && !snap.volcano) {
      const returning = snap.extractionReady;
      const target = snap.objectives.find(o => o.type === (returning ? 'extract' : 'rescue'));
      pill = 'ORANGE SMOKE  /  ' + snap.missionTime.toFixed(1) + ' s';
      if (target) {
        const angle = (target.bearingDeg - snap.headingDeg + 540) % 360 - 180;
        const turn = Math.abs(angle) < 6 ? 'AHEAD' : (angle < 0 ? 'LEFT ' : 'RIGHT ') + Math.round(Math.abs(angle)) + '°';
        const cue = returning
          ? snap.altitudeMeters > 65 ? 'DESCEND BELOW 65 M' : 'RETURN TO TENDER'
          : snap.isOnWater ? 'TAXI BELOW 35 KT'
          : snap.altitudeMeters >= 48 ? 'DESCEND BELOW 48 M'
          : snap.speedKnots > 75 ? 'REDUCE TO 75 KT'
          : target.progress > 0 ? 'HOISTING  ' + Math.round(target.progress * 100) + '%'
          : 'HOLD BELOW 48 M  /  75 KT';
        setReadout(q('#run-guide'),cue + '   ·   ' + turn + '   ·   ' + Math.round(target.distance) + 'm');
      }
    }
    if(operation?.blackout){
      const task=!operation.firstSite?'CHOOSE FIRST SITE':
        operation.stage==='return'?'RETURN TO TENDER':operation.stage==='complete'?'COMPLETE':
        (operation.firstSite==='fuel'?'SCOUT ':'SINK ')+blackoutProgress(snap,operation)+'/2';
      pill='BLACKOUT  /  '+task;
    }else if(operation?.coastalStrike){
      const objectives=operation.stage==='strike'?
        (operation.coastalSunk?'BOAT SUNK':'SINK 1 BOAT')+' · '+(operation.radarHp?'RADAR '+operation.radarHp+'%':'BATTERY OFF'):
        operation.stage.toUpperCase()+' · '+snap.score+' PTS';
      pill='COASTAL STRIKE  /  '+objectives;
    }else if(operation)pill='BREAKWATER  /  '+operation.stage.toUpperCase()+'  /  '+snap.score+' PTS'+(operation.radarHp?'':'  /  RADAR OFF');
    this.deck.update(snap);
    if(snap.deckFlight){
      pill=snap.approachAssist && snap.deckFlight.phase==='approach'?'CV-47  /  GLIDE ASSIST · CONTROL POWER':'CV-47  /  CARRIER QUALIFICATION';
      setReadout(guide,'');
    }
    this.alpine.update(snap,this.assistHint);
    const fjordTurn=this.fjord.update(snap);
    this.container.classList.toggle('fjord-flight',!!snap.fjord);
    if(snap.fjord){
      pill='FJORD PURSUIT / '+snap.fjord.score+' PTS';
      setReadout(guide,snap.fjord.hint);
    }
    if(snap.alpineRescue){
      pill='NZQN · '+snap.alpineRescue.name.toUpperCase()+' / '+snap.score+' PTS';
      setReadout(guide,snap.alpineRescue.hint);
    }
    if(snap.nature)pill=natureNames[snap.nature];
    if(snap.volcano)pill='EVACUATION · '+snap.volcano.aboard+'/'+snap.volcano.total+' ABOARD';
    if(missionPill.textContent!==pill)missionPill.textContent=pill;
    this.trial.update(snap.trial,snap.missionState,snap.nature==='canyon'?this.nature.panel:undefined);
    if (!snap.volcano && snap.rescueRun) {
      if (snap.missionState === 'playing') this.runResult = '';
      if (snap.missionState === 'victory' && !this.runResult) {
        const seconds = snap.missionTime;
        this.runResult = seconds.toFixed(1) + ' s';
        const record=recordBest('orangeSmoke',snap.pacificMap,seconds);
        if(record)this.runResult+=record.improved
          ? '  /  New personal best' : '  /  Best '+record.best.toFixed(1)+' s';
      }
    }

    // Top-Right Utility Buttons
    this.cameraButton.update(snap.cameraMode);
    this.gunHit.update(snap.armed && !snap.inspection ? snap.gunHits : undefined);
    setReadout(q('#btn-hud-mute'),(snap.muted ? 'MUTED' : 'AUDIO')+this.muteHint);

    // Top-Center Scrolling Compass Tape & Hanging Objective Badges
    this.drawCompassTape(snap.headingDeg);
    const evacTurn=this.evac.update(snap,snap.volcano?clockText(snap.volcano.seconds):'');
    const natureTurn=this.nature.update(snap);
    if(fjordTurn!=null)this.drawCourse(fjordTurn);
    else if(snap.alpineRescue && !snap.peekBehind)this.drawCourse(normalizeAngleDelta(snap.alpineRescue.bearing-snap.headingDeg));
    else if(natureTurn!=null && !snap.peekBehind)this.drawCourse(natureTurn);
    else if(evacTurn!=null && !snap.peekBehind)this.drawCourse(evacTurn);
    else if(this.route.bearing!=null && snap.arena?.signal!=='lost' && !snap.arena?.winner && !snap.peekBehind){
      this.drawCourse(normalizeAngleDelta(this.route.bearing-snap.headingDeg));
    }
    if(!snap.volcano)this.updateCompassBadges(snap, isFpv);

    // Bottom-Left Flight Telemetry Card
    setReadout(q('#hud-speed'),String(Math.round(snap.speedKnots)));
    setReadout(q('#hud-alt'),Math.max(0, Math.round(snap.altitudeMeters))+'m');
    const dogfight=snap.sortie==='dogfight' && snap.missionState==='playing' && snap.hullRatio>0 &&
      !snap.arena?.waitingForRespawn && !snap.arena?.winner && !snap.isOnWater && !snap.airfield?.grounded;
    const vsi=q('#hud-vsi');
    if(vsi.hidden===dogfight)vsi.hidden=!dogfight;
    if(dogfight){
      const rate=Math.round(snap.verticalSpeedMs);
      setReadout(vsi,(rate>0?'+':'')+rate+' m/s');
    }
    setReadout(q('#hud-thr'),Math.round(snap.throttlePct)+'%');
    const manual=snap.engineControls;
    const strip=q('#hud-engine-controls');
    if(strip.hidden===!!manual){
      strip.hidden=!manual;
      q('#hud-engine-bar').hidden=!!manual;
    }
    if(manual){
      setReadout(q('#hud-prop-pitch'),Math.round(manual.pitch*100)+'%');
      setReadout(q('#hud-cooling'),Math.round(manual.cooling*100)+'%');
      setReadout(q('#hud-heat'),Math.round(snap.engineHeat*100)+'%');
      const advice=q('#hud-heat-advice'),hot=snap.engineHeat>.8;
      if(advice.hidden===hot)advice.hidden=!hot;
      if(hot)setReadout(advice,manual.cooling<.995?'Ease throttle · Open cooling':'Ease throttle · Cooling fully open');
    }

    const flaps = snap.flaps ?? 0;
    setReadout(q('#hud-flaps'),flaps >= 0.75 ? 'LDG' : flaps >= 0.25 ? 'T/O' : 'UP');
    const trimVal = snap.trimPitch;
    const trimPct = Math.round(trimVal * 100);
    setReadout(q('#hud-trim'),(trimPct>0?'+':'')+trimPct+'%');
    const aoa = snap.aoaDeg ?? 0;
    const aoaEl = q('#hud-aoa');
    setReadout(aoaEl,aoa.toFixed(0)+'°');
    aoaEl.classList.toggle('warn', snap.isStalling || (!snap.limitingPitch &&
      (snap.stallRatio===undefined ? Math.abs(aoa)>13 : snap.stallRatio>=.82)));

    const gForce = snap.gForce ?? 1;
    const gEl = q('#hud-g');
    setReadout(gEl,gForce.toFixed(1));
    gEl.classList.toggle('warn', Math.abs(gForce) > 2.8);

    const windKt = Math.round(snap.weather?.windSpeedKnots ?? 0);
    const windFrom = String(Math.round(snap.weather?.windFromDeg ?? 0)).padStart(3, '0');
    setReadout(q('#hud-wind'),`${windKt}KT ${windFrom}°`);

    // Segmented Hull & Engine Bars
    this.updateSegmentedBar(
      q('#hud-hull-segs'),
      Math.max(0, Math.min(1, snap.hullRatio)),
      snap.hullRatio > 0.5 ? 'green' : snap.hullRatio > 0.25 ? 'amber' : 'red'
    );
    const engLevel = Math.max(0.1, Math.min(1, snap.engineHeat > 0.05 ? snap.engineHeat : snap.throttlePct / 100));
    this.updateSegmentedBar(
      q('#hud-eng-segs'),
      engLevel,
      snap.engineHeat > 0.8 ? 'red' : snap.engineHeat > 0.55 ? 'amber' : 'green'
    );

    // The guide can be occupied by traffic or engine warnings. Keep
    // the water level visible in the existing status slot until repaired.
    this.updateCrewFlood(snap);
    const waterBadge=q('#hud-water-badge');
    const flood=snap.arena?.flood??0;
    const waterLabel=leaking ? (flood>0?'FLOOD '+Math.ceil(flood)+'%':'HULL LEAK')
      : snap.isPlaning?'WATER PLANING':'ON WATER';
    if(waterBadge.textContent!==waterLabel)waterBadge.textContent=waterLabel;
    waterBadge.classList.toggle('hidden', !(leaking || snap.isOnWater || snap.isPlaning));
    waterBadge.classList.toggle('pill-water', !leaking);
    waterBadge.classList.toggle('pill-inv', leaking && flood<75);
    waterBadge.classList.toggle('pill-stall', leaking && flood>=75);
    // One cue across all cameras. Match the buffet onset, with a small
    // release margin so hovering near the threshold doesn't flash the cue.
    const stall=q('#stall-cue');
    const previous=stall.dataset.level;
    const threshold=previous==='critical' || previous==='caution' ? .76 : .82;
    const level=snap.missionState!=='playing' || snap.hullRatio<=0 || snap.arena?.waitingForRespawn ||
      snap.arena?.winner || snap.isOnWater || snap.airfield?.grounded ? undefined
      : snap.isStalling ? 'critical' : snap.limitingPitch ? 'limit'
      : (snap.stallRatio??0)>=threshold ? 'caution' : undefined;
    if(level!==previous){
      stall.hidden=!level;
      if(level)stall.dataset.level=level;
      else delete stall.dataset.level;
    }
    // A negative angle of attack calls for releasing forward pressure, even
    // when upright. A reversal can change that advice within the same level.
    const ease=aoa<0 ? 'EASE FORWARD PRESSURE' : 'EASE BACK PRESSURE';
    setReadout(stall,level==='critical' ? 'STALL · '+ease : level==='caution' ? ease
      : level==='limit' ? (aoa<0 ? 'PUSH LIMIT' : 'PULL LIMIT') : '');
    // A pull can trade speed for height deliberately. Coach only sustained
    // speed loss at low power, and yield immediately to safety warnings.
    const climb=q('#climb-cue');
    // A formation Catalina may need rudder advice even outside dogfights.
    // Keep mission orders in the guide and give the pump priority on water.
    const breach=snap.crewFlood;
    const flooding=breach && breach.phase!=='air' && breach.phase!=='sealed';
    const engine=snap.missionState==='playing' && snap.hullRatio>0 && !snap.arena &&
      !level && !snap.isInverted && !flooding ? snap.formationEngineHint : undefined;
    if(!engine && climb.hasAttribute('data-engine')){
      climb.removeAttribute('data-engine');
      climb.hidden=true;
      setReadout(climb,'');
    }
    const clearForAdvice=dogfight && !level && !snap.isInverted && !flooding &&
      !snap.arena?.traffic && !snap.arena?.graze && !snap.arena?.fire?.mask &&
      !snap.arena?.engineWarning && !snap.arena?.damage && !leaking;
    const canCoach=clearForAdvice && snap.engineHeat<.88 &&
      snap.verticalSpeedMs>(climb.hidden ? 8 : 5) && snap.throttlePct<(climb.hidden ? 70 : 78);
    if(engine){
      this.climbSample=undefined;
      if(!climb.hasAttribute('data-engine'))climb.setAttribute('data-engine','');
      setReadout(climb,engine);
      if(climb.hidden)climb.hidden=false;
    }else if(clearForAdvice && snap.approachAssist){
      this.climbSample=undefined;
      setReadout(climb,'APPROACH HOLD · 22 M');
      if(climb.hidden)climb.hidden=false;
    }else if(!canCoach){
      this.climbSample=undefined;
      if(!climb.hidden)climb.hidden=true;
    }else{
      const sample=this.climbSample;
      const dt=sample ? snap.missionTime-sample.time : 0;
      if(!sample || dt<0 || dt>1){
        this.climbSample={time:snap.missionTime,knots:snap.speedKnots};
        if(!climb.hidden)climb.hidden=true;
      }else if(dt>=.4){
        const loss=(sample.knots-snap.speedKnots)/dt;
        const show=loss>(climb.hidden ? 2 : .5);
        if(show)setReadout(climb,'ADD POWER · EASE CLIMB');
        if(climb.hidden===show)climb.hidden=!show;
        sample.time=snap.missionTime;
        sample.knots=snap.speedKnots;
      }
    }
    q('#hud-inv-badge').classList.toggle('hidden', !snap.isInverted);

    // Crew Status (both Chase card & FPV single-line strip)
    const pilotLbl = snap.seats.pilot.label;
    const gunnerLbl = snap.seats.gunner.label;
    const opsLbl = snap.seats.ops.label;

    setReadout(q('#crew-pilot-val'),pilotLbl);
    setReadout(q('#crew-gunner-val'),gunnerLbl);
    setReadout(q('#crew-ops-val'),opsLbl);
    setReadout(q('#hud-ops-status'),`[${snap.opsStatusText}]`);
    setReadout(q('#fpv-pilot-val'),pilotLbl);
    setReadout(q('#fpv-gunner-val'),gunnerLbl);
    setReadout(q('#fpv-ops-val'),opsLbl);

    // Ops Progress Banner
    const opsBanner = q('#hud-ops-banner');
    if (snap.opsActionProgress > 0.01) {
      opsBanner.classList.remove('hidden');
      setReadout(q('#hud-ops-label'),`${snap.opsActionLabel} ${Math.round(snap.opsActionProgress * 100)}%`);
      q('#hud-ops-fill').style.width = `${Math.min(100, snap.opsActionProgress * 100)}%`;
    } else {
      opsBanner.classList.add('hidden');
    }

    // Reticle position
    this.reticleEl.hidden=!!snap.peekBehind || !!snap.arena?.waitingForRespawn || !snap.armed || !!snap.inspection || snap.reticleX<0 || snap.reticleX>1 || snap.reticleY<0 || snap.reticleY>1;
    const sight = !this.reticleEl.hidden && !snap.rescueRun && snap.missionState==='playing' &&
      !snap.arena?.waitingForRespawn && !snap.arena?.winner && snap.cameraMode!=='winch_cam';
    const blocked=sight && snap.cameraMode==='blister_gunner' && !!snap.gunBlocked;
    if(snap.cameraMode==='blister_gunner' && snap.touchWaist && sight){
      this.blisterHintUntil??=snap.missionTime+3;
      if(snap.gunFiring || blocked || Math.abs(snap.reticleX-.5)>.001 || Math.abs(snap.reticleY-.5)>.001)
        this.blisterHintUntil=0;
    }else this.blisterHintUntil=undefined;
    const hint=q('#blister-hint');
    const showHint=(this.blisterHintUntil??0)>snap.missionTime;
    if(hint.hidden===showHint)hint.hidden=!showHint;
    this.reticleEl.classList.toggle('combat-sight',sight);
    this.reticleEl.classList.toggle('is-blocked',blocked);
    this.reticleEl.classList.toggle('is-firing',sight && !blocked && !!snap.gunFiring);
    if(blocked){
      // Tuck only the label in from the edges. The bore stays on the aim ray.
      this.reticleEl.classList.toggle('arc-above',snap.reticleY>.72);
      this.reticleEl.classList.toggle('arc-left',snap.reticleX>.8);
      this.reticleEl.classList.toggle('arc-right',snap.reticleX<.2);
    }
    this.reticleEl.style.left = `${snap.reticleX * 100}%`;
    this.reticleEl.style.top = `${snap.reticleY * 100}%`;

    // One lead solution near the sight. Measure in screen pixels so a narrow
    // portrait viewport doesn't favor targets above and below the gun.
    let visibleMarkers=0;
    let bestLead: HudSnapshot['enemies'][number] | undefined;
    let bestMarker:HTMLElement|undefined;
    let bestCost=Infinity;
    let aimError=Infinity;
    const {width,height}=viewport;
    const panel=this.cockpitSight;
    panel.update(snap.pilotModel,isFpv ? snap.pilotView : undefined,width,height);

    const combat=!!(snap.sortie==='dogfight' || snap.arena || snap.duel) && snap.missionState==='playing' &&
      !snap.arena?.waitingForRespawn && !snap.arena?.winner && !snap.inspection && snap.hullRatio>0;
    const tools=q('#target-actions');
    if(tools.hidden===combat)tools.hidden=!combat;
    if(!combat)this.resetTargetLock();
    this.lock.begin();
    let markedMarker:HTMLElement|undefined;
    const thief=snap.arena?.signal!=='lost' && snap.arena?.team && snap.arena.flags?.bases[snap.arena.team].carrier;
    for (const en of snap.enemies) {
      if(combat)this.lock.track(en);
      if (!en.inFront || panel.hidesMarker(en.screenX*width,en.screenY*height)) continue;
      let marker:HTMLElement|undefined;
      const locked=en.id===this.lock.id;
      if(combat && !snap.peekBehind && en.screenX>=.03 && en.screenX<=.97 && en.screenY>=.06 && en.screenY<=.94)
        this.lock.consider(en,(en.screenX-snap.reticleX)*width,(en.screenY-snap.reticleY)*height);
      if ((locked || !snap.arena || en.distance<=900) && en.screenX >= 0.03 && en.screenX <= 0.97 && en.screenY >= 0.06 && en.screenY <= 0.94) {
        marker=this.showMarker(visibleMarkers++,en.screenX,en.screenY,Math.max(0,en.hpRatio*100),
          (en.id===thief?'FLAG · ':'')+Math.round(en.distance)+'m');
        if(locked){
          markedMarker=marker;
          if(marker.dataset.targetId!==en.id)marker.dataset.targetId=en.id;
        }
      }
      if (
        sight && !blocked && (!this.lock.id || locked) && en.hpRatio>0 && en.distance < (snap.arena ? 900 : 520) &&
        en.screenX>=0 && en.screenX<=1 && en.screenY>=0 && en.screenY<=1 &&
        en.leadScreenX >= 0.04 &&
        en.leadScreenX <= 0.96 &&
        en.leadScreenY >= 0.06 &&
        en.leadScreenY <= 0.94 &&
        !panel.hidesPip(en.leadScreenX*width,en.leadScreenY*height)
      ) {
        const dist = Math.hypot((en.leadScreenX-snap.reticleX)*width,(en.leadScreenY-snap.reticleY)*height);
        // Avoid flickering between crossing aircraft.
        const cost=leadCost(dist,en.id===this.leadId);
        if (cost < bestCost) {
          bestLead=en;
          bestMarker=marker;
          bestCost=cost;
          aimError=dist;
        }
      }
    }
    this.lock.finish(combat?bestLead:undefined);
    if(this.markedMarker!==markedMarker){
      this.markedMarker?.classList.remove('locked-target');
      if(this.markedMarker)delete this.markedMarker.dataset.targetId;
      markedMarker?.classList.add('locked-target');
      this.markedMarker=markedMarker;
    }
    if(combat){
      const marked=this.lock.marked,button=q('#btn-hud-lock'),rear=q('#btn-hud-rear');
      const aftAvailable=snap.cameraMode==='chase' || snap.cameraMode==='locked' || snap.cameraMode==='fpv';
      if(rear.hidden===aftAvailable){
        rear.hidden=!aftAvailable;
        if(!aftAvailable)this.releasePeek?.();
      }
      setReadout(button,(marked?'UNLOCK':'LOCK')+this.lockHint);
      if(button.getAttribute('aria-pressed')!==String(!!marked))button.setAttribute('aria-pressed',String(!!marked));
      if(rear.getAttribute('aria-pressed')!==String(!!snap.peekBehind))rear.setAttribute('aria-pressed',String(!!snap.peekBehind));
      const bearing=q('#target-bearing');
      if(bearing.hidden===!!marked)bearing.hidden=!marked;
      if(marked){
        const azimuth=Math.atan2(marked.x-snap.shipX,snap.shipZ-marked.z)*180/Math.PI;
        const clock=Math.round((azimuth-snap.headingDeg+720)/30)%12 || 12;
        const distance=marked.distance>=1000?(marked.distance/1000).toFixed(1)+' km':Math.round(marked.distance/5)*5+' m';
        setReadout(bearing,clock+' O’CLOCK · '+distance);
      }
    }
    const radar=operation?.radar;
    const fuel=operation?.fuel;
    let radarShown=false;
    if(radar?.visible && radar.screenX>.06 && radar.screenX<.94 && radar.screenY>.1 && radar.screenY<.9 &&
      !panel.hidesMarker(radar.screenX*width,radar.screenY*height,66)){
      const hp=operation!.radarHp;
      const site=operation!.coastalStrike?'BATTERY RADAR':'RADAR';
      this.showMarker(visibleMarkers++,radar.screenX,radar.screenY,hp,
        site+' '+(hp?hp+'%':'OFF')+' · '+Math.round(radar.distance)+'m',true);
      radarShown=true;
    }
    if(operation?.blackout && fuel?.visible && fuel.screenX>.06 && fuel.screenX<.94 &&
       fuel.screenY>.1 && fuel.screenY<.9 && !panel.hidesMarker(fuel.screenX*width,fuel.screenY*height,66)){
      const hp=operation.fuelHp??100;
      const marker=this.showMarker(visibleMarkers++,fuel.screenX,fuel.screenY,hp,
        'FUEL '+(hp?hp+'%':'OFF')+' · '+Math.round(fuel.distance)+'m',true,true);
      // Both landmarks are close to the default flight line. Split labels on a head-on pass.
      marker.classList.toggle('below-site',!!radar && radarShown &&
        Math.abs(fuel.screenX-radar.screenX)*width<150 && Math.abs(fuel.screenY-radar.screenY)*height<32);
    }
    while(this.markersLayer.childElementCount>visibleMarkers)this.markersLayer.lastElementChild!.remove();

    // Link the target to its predicted position, leaving the bullet path clear.
    this.leadId=bestLead?.id;
    // Marker slots can move even when the selected aircraft ID stays the same.
    if(this.leadMarker!==bestMarker){
      this.leadMarker?.classList.remove('lead-target');
      bestMarker?.classList.add('lead-target');
      this.leadMarker=bestMarker;
    }
    const aligned=aimError<=(height<=480 ? 7 : 10);
    this.reticleEl.classList.toggle('on-lead',aligned);
    this.leadPip.hidden=!bestLead || aligned;
    let lineVisible=false;
    if(bestLead && !aligned){
      const x=bestLead.leadScreenX*width,y=bestLead.leadScreenY*height;
      this.leadPip.style.left=x+'px';
      this.leadPip.style.top=y+'px';
      const dx=x-bestLead.screenX*width,dy=y-bestLead.screenY*height;
      const span=Math.hypot(dx,dy);
      if(span>28 && !panel.intersects(x-dx,y-dy,x,y)){
        this.leadLine.setAttribute('x1',String(x-dx*(1-9/span)));
        this.leadLine.setAttribute('y1',String(y-dy*(1-9/span)));
        this.leadLine.setAttribute('x2',String(x-dx*10/span));
        this.leadLine.setAttribute('y2',String(y-dy*10/span));
        lineVisible=true;
      }
    }
    this.leadSvg.classList.toggle('show-lead',lineVisible);

    // The moving chart hides the circular radar in external views as well.
    if (!isFpv && !this.container.classList.contains('with-flight-map')) {
      this.drawRadar(snap, islands);
    }

    // Mission End Modal
    const endModal = q('#hud-end-modal');
    this.sortieReport.update(snap.debrief);
    const manifest=q('#evac-manifest');
    if(!manifest.hidden && (!snap.volcano || snap.missionState==='playing')){
      manifest.hidden=q('#btn-end-new-route').hidden=true;
      setReadout(q('#btn-end-restart'),'FLY AGAIN');
    }
    if (snap.missionState !== 'playing') {
      endModal.classList.remove('hidden');
      const table=q('#flight-scores');
      table.hidden=!!snap.canyonRace || !snap.standings?.rows.length;
      const scoreKey=snap.standings?.rejoin ? String(snap.standings.rejoin)+'/'+snap.score : 'final';
      if(!snap.canyonRace && snap.standings && endModal.dataset.scored!==scoreKey){
        endModal.dataset.scored=scoreKey;
        renderStandings(table,snap.standings.rows,snap.standings.pilot);
      }
      setReadout(q('#btn-end-lobby'),net.inRoom?'CREW LOBBY':'MAIN MENU');
      q('#btn-end-leave').hidden=!net.inRoom;
      q('#btn-end-restart').hidden=!!snap.standings && !snap.standings.lead || !!snap.duel && (!snap.duel.lead || snap.duel.result==='cancelled');
      if((snap.nature || snap.volcano || snap.alpineRescue || snap.fjord) && net.inRoom && !net.isHost){
        q('#btn-end-restart').hidden=true;
        if(snap.standings?.rejoin){
          setReadout(q('#end-title'),'Replacement aircraft');
          setReadout(q('#end-summary'),'Rejoining your crew in '+Math.ceil(snap.standings.rejoin)+' s · '+snap.score+' team points');
          return;
        }
      }
      if(snap.fjord){
        const result=fjordResult(snap.fjord,snap.impactReason);
        setReadout(q('#end-title'),result.title);
        setReadout(q('#end-summary'),result.summary);
        return;
      }
      if(snap.alpineRescue){
        const r=snap.alpineRescue,ok=r.phase==='saved';
        const who=r.pickupName && r.pickupName!=='You'?' · Pickup by '+r.pickupName:'';
        setReadout(q('#end-title'),ok?'Rescue complete':r.phase==='lost'?'Search window closed':'Flight ended');
        setReadout(q('#end-summary'),r.name+' · '+(ok?'3 hikers aboard'+who+' · '+Math.ceil(360-r.seconds)+' s':
          snap.impactReason || (r.scout?'Land and hold alongside the raft':'Fly over the ridge beacon'))+' · '+r.score+' points');
        return;
      }
      if(snap.jumpResult){
        const {safe,distance,score}=snap.jumpResult;
        const title=snap.missionState==='victory'?'On target':safe?'Outside the drop zone':'Rough landing';
        const detail=safe?score+' / 1,000 points':snap.impactReason || 'Aim for grass and flare before touchdown';
        setReadout(q('#end-title'),title);
        setReadout(q('#end-summary'),(snap.wanaka?'Wānaka':'Motueka')+' · '+distance.toFixed(1)+' m from centre · '+detail);
        return;
      }
      if(snap.tasmanRescue){
        const saved=snap.tasmanRescue.phase==='saved';
        setReadout(q('#end-title'),saved?'Crew rescued':'Rescue missed');
        const pilot=snap.tasmanRescue.rescuer;
        setReadout(q('#end-summary'),saved?(pilot?'Rescued by '+pilot:snap.tasmanRescue.human?'Catalina pickup complete':'All aboard the rescue launch')+' · '+snap.score+' points':
          snap.tasmanRescue.human?'Signal, fire the flare and stay alongside for three seconds.':
          snap.tasmanRescue.distance>40?'Send SOS within 30 seconds of boarding the raft.':'Fire the flare when the rescue launch reaches 40 m.');
        return;
      }
      if(snap.hullDrill){
        const recovered=snap.missionState==='victory';
        setReadout(q('#end-title'),recovered?'Catalina recovered':snap.impactReason==='Hull flooded'?'Catalina sank':'Drill unsuccessful');
        setReadout(q('#end-summary'),recovered?'Hull sealed · Climbed to 55 m · 1,000 points':
          snap.impactReason==='Hull flooded'?'Tap Pump at idle and hold below 15 kt for eight seconds.':snap.impactReason || 'Try the water start again.');
        return;
      }
      if(snap.deckFlight){
        const d=snap.deckFlight,won=snap.missionState==='victory';
        setReadout(q('#end-title'),won?'Carrier qualified':'Approach unsuccessful');
        setReadout(q('#end-summary'),won?'Wire '+d.wire+' · '+d.score+' pts · '+d.attempt+' approach'+(d.attempt===1?'':'es')
          :(snap.impactReason || d.hint || 'Flight lost')+' · Try another approach');
        return;
      }
      if(snap.nature){
        const result=natureResult(snap);
        setReadout(q('#end-title'),result.title);
        const dispatch=snap.dispatchResult;
        const followup=dispatch?.next?'Next flight · '+natureNames[dispatch.next]:dispatch?.summary;
        setReadout(q('#end-summary'),result.summary+(followup?' · '+followup:''));
        if(dispatch){
          q('#btn-end-restart').hidden=true;
          setReadout(q('#btn-end-lobby'),dispatch.complete?'OPERATION REPORT':'NEXT BRIEFING');
        }
        return;
      }
      if(snap.volcano){
        const result=evacResult(snap.volcano,snap);
        setReadout(q('#end-title'),result.title);
        setReadout(q('#end-summary'),result.summary);
        if(manifest.hidden){
          renderManifest(manifest,snap.volcano);
          manifest.hidden=false;
          q('#btn-end-new-route').hidden=net.inRoom;
          const retry=q('#btn-end-restart');
          setReadout(retry,'Retry route');
          (retry.hidden?q('#btn-end-lobby'):retry).focus({preventScroll:true});
        }
        return;
      }
      if(operation?.blackout&&!snap.standings?.rejoin){
        const won=snap.missionState==='victory';
        const route=!operation.firstSite?'Neither site disabled':
          (operation.firstSite==='fuel'?'Fuel first · Recon ':'Radar first · Strike ')+blackoutProgress(snap,operation)+'/2';
        const sites=!operation.fuelHp&&!operation.radarHp?' · Both sites disabled':'';
        const pursuit=operation.scrambled?' · '+operation.pursuers+' of '+operation.scrambled+' fighters left':'';
        const outcome=won?'Tender reached':snap.impactReason || 'Return incomplete';
        setReadout(q('#end-title'),won?'Blackout complete':'Blackout lost');
        setReadout(q('#end-summary'),route+sites+pursuit+' · '+outcome+' · '+snap.score+' points');
        return;
      }
      if(operation?.coastalStrike&&!snap.standings?.rejoin){
        const won=snap.missionState==='victory';
        const boat=operation.coastalSunk?'Gunboat sunk':'Gunboat still required';
        const battery=operation.radarHp?'Battery active':'Battery disabled';
        const outcome=won?'Returned to tender':snap.impactReason || 'Return incomplete';
        setReadout(q('#end-title'),won?'Coastal Strike complete':'Coastal Strike lost');
        setReadout(q('#end-summary'),boat+' · '+battery+' · '+outcome+' · '+snap.score+' points');
        return;
      }
      if(operation && snap.missionState==='victory'){
        const route=operation.route==='strike'?'Strike':'Recon';
        const title=q('#end-title'), summary=q('#end-summary');
        const sunk=3-snap.enemies.filter(e=>e.kind==='gunboat'&&e.hpRatio>0).length;
        const down=Math.max(0,operation.scrambled-operation.pursuers);
        const tally=operation.route==='strike'?down+' of '+operation.scrambled+' fighters down':operation.scanned.length+' surveyed';
        const result=route+' · '+sunk+' gunboats sunk · '+tally+' · '+(operation.radarHp?'':'Radar disabled · ')+snap.score+' points (includes '+operation.bonus+' mission bonus)';
        if(title.textContent!=='Breakwater complete')title.textContent='Breakwater complete';
        if(summary.textContent!==result)summary.textContent=result;
        return;
      }
      q('#end-title').textContent=dogfightTitle(snap);
      if(snap.standings?.rejoin){
        q('#end-summary').textContent='Aircraft lost · Returning behind the lead · '+snap.score+' team points';
        return;
      }
      if(series){
        if(!series.complete)q('#btn-end-restart').hidden=true;
        q('#end-summary').textContent=series.complete?'First to 3 · '+series.kills+' kills · '+snap.score+' points':
          series.seconds?'Both aircraft return in '+series.seconds+' s':'Waiting for the room to be ready';
        return;
      }
      if(snap.duel?.result){
        const result=snap.duel.result;
        q('#end-summary').textContent=result==='draw'?'Both aircraft lost together · 0 points':
          result==='forfeit'?'Opponent left · 1000 points · Invite a wingman for a rematch':
          'Pilot connection lost · Round cancelled · Return to the lobby to reconnect';
        return;
      }
      q('#end-summary').textContent = snap.sortie === 'circuit' && snap.trial?.summary ? snap.trial.summary : snap.sortie ? Math.round(snap.missionTime) + ' s in flight  /  ' + snap.score + ' points' : snap.rescueRun && this.runResult ? this.runResult + '  /  Score ' + snap.score : `Rescued: ${snap.rescued}/${snap.totalRescues} · Mines Defused: ${snap.defused}/${snap.totalMines} · Hostiles Destroyed: ${snap.enemiesDestroyed} · Time: ${Math.round(snap.missionTime)}s · Score: ${snap.score}`;
    } else {
      delete endModal.dataset.scored;
      endModal.classList.add('hidden');
    }
  }

  private updateSegmentedBar(container: HTMLElement, ratio: number, colorClass: 'green' | 'amber' | 'red'): void {
    const segs = container.children;
    const lit = Math.round(ratio * segs.length);
    const previous=this.bars.get(container);
    if(previous?.lit===lit && previous.color===colorClass)return;
    this.bars.set(container,{lit,color:colorClass});
    for (let i = 0; i < segs.length; i++) {
      const el = segs[i] as HTMLElement;
      if (i < lit) {
        // Match gameplay concept art: upper segments shift warm amber when high
        const segCol = colorClass === 'green' && i >= 7 ? 'amber' : colorClass;
        const expected='seg lit '+segCol;
        if(el.className!==expected)el.className=expected;
      } else if(el.className!=='seg') {
        el.className = 'seg';
      }
    }
  }

  // Mark an objective on the existing compass, clear of the gunsight.
  // Outside the readable part of the tape, point toward the shorter turn.
  private drawCourse(delta:number){
    const ctx=this.compassCtx;
    const offset=delta*5.6;
    const edge=this.compassCanvas.width*.34;
    const x=this.compassCanvas.width/2+Math.max(-edge,Math.min(edge,offset));
    ctx.save();
    ctx.translate(x,31);
    if(Math.abs(offset)>edge)ctx.rotate(Math.sign(delta)*Math.PI/2);
    ctx.beginPath();
    ctx.moveTo(0,-8);
    ctx.lineTo(7,6);
    ctx.lineTo(0,3);
    ctx.lineTo(-7,6);
    ctx.closePath();
    ctx.lineWidth=2;
    ctx.strokeStyle='#061b28';
    ctx.stroke();
    ctx.fillStyle='#ffc058';
    ctx.fill();
    ctx.restore();
  }

  private drawCompassTape(headingDeg: number): void {
    const ctx = this.compassCtx;
    const w = this.compassCanvas.width;
    const h = this.compassCanvas.height;
    const cx = w / 2;
    const pxPerDeg = 5.6; // ~78° visible across 440px

    ctx.clearRect(0, 0, w, h);

    // Subtle dark gradient backdrop bar
    const bgGrad = ctx.createLinearGradient(0, 0, w, 0);
    bgGrad.addColorStop(0, 'rgba(10, 24, 34, 0)');
    bgGrad.addColorStop(0.2, 'rgba(10, 24, 34, 0.42)');
    bgGrad.addColorStop(0.5, 'rgba(10, 24, 34, 0.52)');
    bgGrad.addColorStop(0.8, 'rgba(10, 24, 34, 0.42)');
    bgGrad.addColorStop(1, 'rgba(10, 24, 34, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 2, w, h - 4);

    // Bottom hairline
    ctx.strokeStyle = 'rgba(225, 242, 250, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, h - 3);
    ctx.lineTo(w - 20, h - 3);
    ctx.stroke();

    const startDeg = Math.floor((headingDeg - 44) / 2) * 2;
    const endDeg = Math.ceil((headingDeg + 44) / 2) * 2;
    const cardinals: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    for (let d = startDeg; d <= endDeg; d += 2) {
      const wrapped = ((d % 360) + 360) % 360;
      const delta = d - headingDeg;
      const x = cx + delta * pxPerDeg;
      if (x < 6 || x > w - 6) continue;

      const isMajor = wrapped % 10 === 0;
      const isMid = wrapped % 5 === 0;
      const tickH = isMajor ? 10 : isMid ? 7 : 4.5;

      ctx.strokeStyle = isMajor ? 'rgba(244, 250, 255, 0.88)' : 'rgba(220, 238, 248, 0.48)';
      ctx.lineWidth = isMajor ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x, h - 3);
      ctx.lineTo(x, h - 3 - tickH);
      ctx.stroke();

      if (isMajor) {
        const label = cardinals[wrapped] ?? String(wrapped);
        ctx.font = cardinals[wrapped] ? '700 13px "Segoe UI", system-ui, sans-serif' : '600 12px Consolas, monospace';
        ctx.fillStyle = cardinals[wrapped] ? '#ffffff' : 'rgba(235, 246, 252, 0.88)';
        ctx.fillText(label, x, 9);
      }
    }
  }

  private updateCompassBadges(snap: HudSnapshot, isFpv: boolean): void {
    let primary:ObjectiveMarker|undefined, nearRescue:ObjectiveMarker|undefined;
    let nearMine:ObjectiveMarker|undefined, tender:ObjectiveMarker|undefined;
    for(const obj of snap.objectives){
      if(obj.completed || (obj.type==='extract' && !snap.extractionReady))continue;
      if(!primary || obj.distance<primary.distance)primary=obj;
      if(isFpv)continue;
      if(obj.type==='rescue' && (!nearRescue || obj.distance<nearRescue.distance))nearRescue=obj;
      if(obj.type==='mine' && (!nearMine || obj.distance<nearMine.distance))nearMine=obj;
      if(obj.type==='extract' && (!tender || obj.distance<tender.distance))tender=obj;
    }

    // Clear stale objectives once on a camera or sortie change. A dogfight
    // then needs no badge arrays, markup or DOM writes on subsequent frames.
    if((isFpv || !primary) && this.compassBadgesEl.firstChild)this.compassBadgesEl.replaceChildren();
    if((!isFpv || !primary) && this.fpvTargetEl.firstChild)this.fpvTargetEl.replaceChildren();
    if(!primary)return;

    // In FPV mode, show the single crisp centered nearest rescue/objective callout matching 1_mayday_pacific_fpv.jpg
    if (isFpv) {
      const title = primary.type === 'rescue' ? 'RESCUE' : primary.type === 'mine' ? 'SEA MINE' : 'TENDER';
      this.fpvTargetEl.innerHTML = `
        <div class="fpv-target-icon ${primary.type}"></div>
        <div class="fpv-target-title">${title}</div>
        <div class="fpv-target-dist">${Math.round(primary.distance)}m</div>
      `;
      return;
    }

    const shown: ObjectiveMarker[] = [];
    if (nearRescue) shown.push(nearRescue);
    if (nearMine) shown.push(nearMine);
    if (tender) shown.push(tender);

    // Position horizontally under their relative bearing on the 440px compass tape
    const pxPerDeg = 5.6;
    const tapeHalf = 220;
    const positioned = shown.map((obj) => {
      const bearing =
        typeof obj.bearingDeg === 'number' && !Number.isNaN(obj.bearingDeg)
          ? obj.bearingDeg
          : bearingToPointDeg(snap.shipX, snap.shipZ, obj.x, obj.z);
      const delta = normalizeAngleDelta(bearing - snap.headingDeg);
      const rawX = Math.max(-tapeHalf + 54, Math.min(tapeHalf - 54, delta * pxPerDeg));
      return { obj, x: rawX };
    });

    // Gentle anti-overlap spacing if two badges sit close on the compass
    positioned.sort((a, b) => a.x - b.x);
    for (let i = 1; i < positioned.length; i++) {
      const minGap = 112;
      const diff = positioned[i].x - positioned[i - 1].x;
      if (diff < minGap) {
        const push = (minGap - diff) * 0.5;
        positioned[i - 1].x -= push;
        positioned[i].x += push;
      }
    }

    this.compassBadgesEl.innerHTML = positioned
      .map(({ obj, x }) => {
        const cls = obj.type === 'rescue' ? 'cb-rescue' : obj.type === 'mine' ? 'cb-mine' : 'cb-extract';
        const shortName = obj.type === 'rescue' ? 'RESCUE POD' : obj.type === 'mine' ? 'SEA MINE' : 'SEAPLANE TENDER';
        return `
          <div class="compass-badge ${cls}" style="left:calc(50% + ${x.toFixed(1)}px)">
            <div class="cb-caret"></div>
            <div class="cb-title">${shortName}</div>
            <div class="cb-dist">${Math.round(obj.distance)}m</div>
          </div>
        `;
      })
      .join('');
  }

  private drawRadar(snap: HudSnapshot, islands: IslandInfo[]): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = w / 2 - 5;
    const range = 1050;

    this.radarSweepRad = (this.radarSweepRad + 0.045) % (Math.PI * 2);

    ctx.clearRect(0, 0, w, h);

    // Clip to circular radar aperture
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Deep maritime teal-slate radial background
    const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    bg.addColorStop(0, '#0f3842');
    bg.addColorStop(0.7, '#092630');
    bg.addColorStop(1, '#061a22');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const toRadar = (wx: number, wz: number) => {
      const dx = wx - snap.shipX;
      const dz = wz - snap.shipZ;
      const cos = Math.cos(snap.shipHeadingRad);
      const sin = Math.sin(snap.shipHeadingRad);
      const rx = dx * cos - dz * sin;
      const rz = dx * sin + dz * cos;
      const sx = cx + (rx / range) * r;
      const sy = cy + (rz / range) * r;
      const d = Math.hypot(sx - cx, sy - cy);
      if (d > r - 5) {
        const k = (r - 5) / d;
        return { x: cx + (sx - cx) * k, y: cy + (sy - cy) * k, clamped: true };
      }
      return { x: sx, y: sy, clamped: false };
    };

    // Islands as sculpted olive-green land contours with pale-mint coastline
    for (const isl of islands) {
      const p = toRadar(isl.x, isl.z);
      if (p.clamped) continue;
      const ir = Math.max(4, (isl.radius / range) * r);
      ctx.fillStyle = 'rgba(72, 118, 76, 0.72)';
      ctx.strokeStyle = 'rgba(145, 206, 152, 0.75)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      // Organic slightly irregular island contour
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const wobble = 0.84 + 0.24 * Math.sin(k * 2.3 + isl.x * 0.05);
        const px = p.x + Math.cos(a) * ir * wobble;
        const py = p.y + Math.sin(a) * ir * wobble;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Concentric range rings & crosshairs
    ctx.strokeStyle = 'rgba(134, 224, 212, 0.24)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 0.98]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Rotating radar sweep wedge + bright sweep beam
    const sweepGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    sweepGrad.addColorStop(0, 'rgba(84, 245, 195, 0.28)');
    sweepGrad.addColorStop(1, 'rgba(84, 245, 195, 0.04)');
    ctx.fillStyle = sweepGrad;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, this.radarSweepRad - 0.65, this.radarSweepRad);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(116, 255, 212, 0.62)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(this.radarSweepRad) * r, cy + Math.sin(this.radarSweepRad) * r);
    ctx.stroke();

    // Objectives (orange rescue blips, crimson mine blips, emerald tender blip)
    const pulse = 0.7 + 0.3 * Math.sin(performance.now() * 0.008);
    for (const obj of snap.objectives) {
      if (obj.completed) continue;
      const p = toRadar(obj.x, obj.z);
      if (obj.type === 'rescue') {
        ctx.fillStyle = `rgba(255, 168, 48, ${0.35 * pulse})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff9f24';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (obj.type === 'mine') {
        ctx.strokeStyle = '#ff5449';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#38f2a6';
        ctx.fillRect(p.x - 3.5, p.y - 3.5, 7, 7);
      }
    }

    if (snap.gate) {
      const p = toRadar(snap.gate.x, snap.gate.z);
      ctx.strokeStyle = '#ffbc43';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x,p.y,5,0,Math.PI*2);
      ctx.stroke();
    }

    // Enemy blips (bright red dots with subtle glow)
    for (const en of snap.enemies) {
      const p = toRadar(en.x, en.z);
      ctx.fillStyle = 'rgba(255, 68, 58, 0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff443a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    const target=snap.breakwater?.target;
    if(target){
      const p=toRadar(target.x,target.z);
      ctx.beginPath();
      ctx.arc(p.x,p.y,8+2*pulse,0,Math.PI*2);
      ctx.strokeStyle='#10202c';
      ctx.lineWidth=4;
      ctx.stroke();
      ctx.strokeStyle='#ffd05a';
      ctx.lineWidth=2;
      ctx.stroke();
    }

    // Crisp white Catalina silhouette at radar center (matches gameplay concept art!)
    ctx.fillStyle = '#f2fbff';
    // Fuselage
    ctx.fillRect(cx - 1.2, cy - 7, 2.4, 14);
    // Broad parasol wing
    ctx.fillRect(cx - 9, cy - 2.2, 18, 2.4);
    // Tailplane
    ctx.fillRect(cx - 4, cy + 5, 8, 1.6);

    ctx.restore();

    // Outer crisp bezel stroke
    ctx.strokeStyle = 'rgba(136, 208, 214, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}
