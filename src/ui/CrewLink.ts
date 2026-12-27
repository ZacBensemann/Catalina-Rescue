import {playerActionButton} from './RoomRoster';
import {PublicFlights} from './PublicFlights';
import {arenaLoadoutHtml} from './ArenaLoadout';
import {arenaKitLabel} from './RespawnKit';
import {arenaWeapon,isArenaModelId,isArenaWeaponId,type ArenaModelId,type ArenaWeaponId} from '../../server/weapons.mjs';
import {kitLabel,wingKit} from '../game/WingKits';
import {profileKey} from '../game/Profiles';
import {pacificMaps} from '../world/PacificMaps';
import {FlightScores} from '../game/FlightScores';
import {natureNames} from '../game/FlightLabels';
import {canyonPilotLimit,canyonRaceIssue} from './ModeLibrary';
import type {RaceFrame} from '../game/CanyonRound';
import {dogfightTitle,renderStandings} from './FlightResults';
import {GunHit} from './GunHit';
import {standardPad} from '../input/Devices';
import './crew-link.css';
import './room-dock.css';
import { landmarks } from '../world/landmarks';
import {queenstownLandmarks} from '../world/QueenstownGrid';
import {wanakaLandmarks} from '../world/WanakaGrid';
import {milfordLandmarks} from '../world/MilfordGrid';
import { multiplayer as net } from '../net/MultiplayerClient';
import { hostedRelay, normalizeRoomCode } from '../net/MultiplayerProtocol';
import { computeAircraftStats, type HudSnapshot } from '../types';
import type {CrewFloodStatus} from '../game/CrewFlood';

type Station = 'gunner' | 'ops' | 'wingman';
const alpineNames={queenstown:'Queenstown',wanaka:'Wānaka',milford:'Milford Sound'} as const;
type AlpineRegion=keyof typeof alpineNames;
const crewLandmarks={tasman:landmarks,queenstown:queenstownLandmarks,wanaka:wanakaLandmarks,milford:milfordLandmarks};
type LaunchKit={model:ArenaModelId,weapon:ArenaWeaponId};
type RaftStatus=NonNullable<HudSnapshot['tasmanRescue']>;
const raftAdvice:Record<RaftStatus['phase'],string>={
  signal:'Send an SOS to call for rescue.',
  approach:'Watch the range. Wait for the flare cue.',
  flare:'Fire a flare now to mark the raft.',
  pickup:'Rescue underway. Stay with the raft.',
  saved:'Crew aboard. Rescue complete.',
  lost:'Rescue window closed.',
};
const humanAdvice:Record<RaftStatus['phase'],string>={
  ...raftAdvice,
  signal:'Send an SOS to guide the Catalina.',
  approach:'Wait for the Catalina to reach 100 m before firing.',
  pickup:'Pilot must stay afloat within 60 m at 23 kt or less for 3 s.',
};
function raftRange(data:RaftStatus){
  if(data.human && data.distance>=99999)return 'Awaiting Catalina';
  const speed=data.speedKnots;
  return Math.round(data.distance)+' m'+(data.human && typeof speed==='number' && Number.isFinite(speed)
    && speed>=0 && speed<=500?' · '+Math.round(speed)+' kt':'');
}
function boardingPilot(data:RaftStatus){
  if(!data.human || data.phase!=='pickup' || !(data.hold && data.hold>0) || data.distance>60)return '';
  // Prefer the roster when an ID is supplied. Ignore stale IDs after a
  // disconnect instead of crediting another aircraft with the same name.
  const name=data.rescuerId===undefined?data.rescuer:
    typeof data.rescuerId==='string' && net.players.find(p=>p.id===data.rescuerId && p.seat==='wingman')?.name;
  return typeof name==='string' && name.length<=20 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)?name.trim():'';
}
const pumpAdvice:Record<CrewFloodStatus['phase'],string>={
  air:'Hull breach · Land on water to pump.',
  slow:'Keep level and slow below 15 kt.',
  idle:'Throttle to idle to unlock the pump.',
  ready:'Tap once. Stay level at idle below 15 kt for 8 s.',
  pumping:'Keep level at idle below 15 kt or pumping stops.',
  sealed:'Hull sealed · Water cleared.',
  sunk:'Hull flooded · Aircraft lost.',
};

// Repeat the exact strokes behind the sight for contrast against sky and sea.
const sightMarks=`
  <circle r="18" stroke-dasharray="19.27 9" stroke-dashoffset="-4.5"/>
  <path class="outer-ticks" d="M-30 0h21 M30 0H9 M0-30v20 M0 30V10 M-22-4v8 M22-4v8 M-4 22h8"/>`;

export class CrewLink {
  private panel = document.createElement('dialog');
  private toggle = document.createElement('button');
  private field = <T extends HTMLElement = HTMLElement>(selector: string) => this.panel.querySelector<T>(selector)!;
  private nextUpdate = 0;
  private lastDebrief?: HudSnapshot['debrief'];
  signals?: import('./CrewSignals').CrewSignalsFrame;
  private nextMark=0;
  private received = 0;
  private voteLeader='';
  private leadKit='';
  private wingMode='none';
  private canyonRace=false;
  private raceWaiting=false;
  private raftDrill=false;
  private alpineFlight?:AlpineRegion;
  private mountainRescue=false;
  private fjordPursuit=false;
  private guestDraft?:LaunchKit & {pilot:string,timeout?:number};
  private hostKit?:LaunchKit;
  private mapSelectable=false;
  private code = '';
  private callsignKey = '';
  private callsignDrafts = new Map<string,string>();
  private savedSeat?: {role:Station,pilot?:string,view:string};
  private restoring=false;
  private readonly directory:PublicFlights;
  private busy = false;
  private invitation = '';
  private aircraft='';
  private lastFrame=0;
  private displayedFrames=0;
  private sampleFrom=performance.now();
  private cameraRtt?:number;
  private armed=true;
  private bomber=false;
  private fixedGuns=false;
  private bombStation=false;
  private rack?:{pilot:string,flightId:number,ordnance:'bomb'|'torpedo'};
  private rackHeld=true;
  private floodPhase?:CrewFloodStatus['phase'];
  private raftPhase?:RaftStatus['phase'];
  private bailing=false;
  private floodStale=false;
  private pumpUntil=0;
  private pumpHeld=true;
  private resultVisible=false;
  // A wingman's final camera packets can arrive after the host ends a match.
  private returnedToRoom=false;
  private chartRegion?:AlpineRegion;
  private chartSource?:Promise<{paint:typeof import('./AlpineOpsChart').drawAlpineOpsChart,relief:HTMLCanvasElement}>;
  private chartSequence=0;
  private chartRetry=0;
  private resultKey='';
  private bumpers=0;
  private releaseTrigger=false;
  private aimPointer?:number;
  private fireKey?:string;
  private station='';
  private aim = { aimX: 0, aimY: 0 };
  private held = new Map<number, string>();
  private readonly gunHit:GunHit;

  constructor() {
    this.toggle.id = 'crew-link-open';
    this.toggle.textContent = 'Host / Join';
    this.panel.id = 'crew-link';
    this.panel.setAttribute('aria-labelledby', 'link-title');
    this.panel.innerHTML = `
      <header><strong id="link-title">Multiplayer</strong><button id="link-close" aria-label="Close crew link">×</button></header>
      <section id="link-interrupted" role="alert" aria-atomic="true" hidden>
        <strong>Flight interrupted</strong>
        <span></span>
      </section>
      <p id="link-status" role="status"></p>
      <section id="link-start">
        <p>${hostedRelay() ? "" : "Use the same Wi-Fi as the pilot. "}Scan the QR code, paste an invite link or enter a five-digit code.</p>
        <label>Callsign<input id="link-name" maxlength="20" autocomplete="nickname" placeholder="Your callsign"></label>
        <button id="link-host">Host a room</button>
        <form><label>Room code<input id="link-code" maxlength="5" required pattern="[0-9]{5}" inputmode="numeric" autocomplete="one-time-code" placeholder="12345"></label>
          <button id="link-join">Join crew</button></form>
        <button id="link-retry" hidden>Reconnect</button>
        <div id="link-directory"></div>
        <small>Joining a pilot? Pick Gunner or Operations. Choose Wingman to fly your own plane.</small>
      </section>
      <section id="link-room" hidden>
        <div class="link-band"><span>ROOM <b id="link-room-code"></b></span><button id="link-leave">Leave</button></div>
        <div id="link-access" aria-live="polite"></div>
        <button id="link-back">Choose flight</button>
        <div id="link-beta" hidden>
          <strong><span id="link-beta-label">Beta server · arena matches end in</span>
            <span id="link-beta-clock" role="timer" aria-labelledby="link-beta-label"></span></strong>
          Other online flights may disconnect after zero. Solo play stays available.
        </div>
        <section id="link-briefing">
          <div id="link-plan" hidden role="status"></div>
          <div id="link-count" role="status"></div>
          <span id="link-capacity"></span>
          <span id="link-roster"></span>
        </section>
        <small id="link-latency"></small>
        <div id="link-names" role="region" aria-label="Crew and readiness" tabindex="0"></div>
        ${arenaLoadoutHtml()}
        <details id="link-ballot">
          <summary>Vote for a Pacific map <span id="link-vote-total"></span></summary>
          <div id="link-maps">
            ${Object.entries(pacificMaps).map(([id,map])=>`<button type="button" data-vote="${id}" aria-pressed="false"><span>${map.name}</span><b>0</b></button>`).join('')}
          </div>
          <div id="link-vote-status" role="status"></div>
          <button id="link-use-map" hidden></button>
        </details>
        <section id="link-profile">
          <form id="link-rename">
            <label for="link-callsign">Callsign</label>
            <input id="link-callsign" maxlength="20" autocomplete="nickname" required>
            <button type="submit">Save</button>
          </form>
          <div class="link-grid">
            <button id="link-settings">Flight settings</button>
            <button id="link-bindings">Key bindings</button>
          </div>
        </section>
        <p id="link-sortie"></p>
        <div id="link-host-help">
          <div id="link-access-actions">
            <button id="link-publish" aria-pressed="false" aria-describedby="link-publish-help">List publicly</button>
            <button id="link-lock">Lock room</button>
          </div>
          <p id="link-publish-help">Anyone browsing can join a public room.</p>
          <p id="link-locked" hidden>Room locked. Unlock to let new or disconnected players join.</p>
          <div id="link-invite">
          <p>Scan to join or share the invite link.</p>
          <img hidden id="link-qr" alt="Scan to join the crew">
          <select hidden id="link-address" aria-label="Wi-Fi address"></select>
          <p id="link-url"></p>
          <button id="link-copy" hidden>Copy invite link</button>
          </div>
        </div>
        <div id="link-remote">
          <div id="link-role-guide"></div>
          <button id="link-ready">Ready up</button>
          <label id="link-kit" hidden>Wingman loadout
            <select id="link-wing-kit">
              <option value="standard">PBY Rescue · Balanced</option>
              <option value="gunship">PBY Gunship · Heavy armor</option>
              <option value="scout">XP-44 Scout · Supercharged</option>
            </select>
            <small id="link-kit-note"></small>
          </label>
          <div id="link-tools" hidden>
            <button id="link-focus">Expand view</button>
            <button id="link-screen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
          </div>
          <button id="link-swap" hidden></button>
          <small id="link-mouse"></small>
          <select id="link-aircraft" aria-label="Choose aircraft"></select>
          <div class="link-grid"><button data-station="gunner">Gunner</button><button data-station="ops">Operations</button></div>
          <button data-station="wingman">Wingman · Fly your own aircraft</button>
          <label id="link-saver-row" hidden><input type="checkbox" id="link-saver"> Data saver · 320 × 180</label>
          <section id="link-wingman" hidden>
            <p>Your aircraft stays linked when you close this panel. Select the same Dogfight or Free Flight sortie as the lead pilot.</p>

          </section>
          <div id="link-view-row">
            <select id="link-view" aria-label="Crew camera">
              <option value="chart" hidden disabled>Flight chart</option><option value="nose">Live · Nose</option><option value="rear">Live · Tail</option>
              <option value="below">Live · Downward</option><option value="off">Controls only</option>
            </select>
            <button id="link-mark" hidden aria-keyshortcuts="C" title="Mark for the crew (C)">MARK · C</button>
            <div id="link-signals" hidden>
              <div id="link-last-mark"></div>
              <div id="link-radio" aria-live="polite"></div>
            </div>
          </div>
          <small id="link-controller"></small><p id="link-instruments">Waiting for the pilot</p>
          <div id="link-objective" aria-live="polite"></div>
          <section id="link-navigation" hidden>
            <p id="link-navigation-prompt">Choose a destination for the pilot. The gold course line updates on the flight map.</p>
            <p id="link-rescue-target" hidden></p>
            <div class="link-grid" id="link-destinations"></div>
          </section>
          <div id="link-monitor" hidden>
            <section id="link-result" hidden aria-live="polite">
              <h2></h2>
              <p></p>
              <table class="flight-scores" hidden>
                <thead><tr><th>Aircraft</th><th>Kills</th><th>Assists</th></tr></thead>
                <tbody></tbody>
              </table>
              <div>Waiting for the host to start the next flight</div>
            </section>
            <div id="link-pad" role="group" aria-label="Aircraft camera">
              <img id="link-video" hidden alt="Aircraft camera" draggable="false">
              <span>Waiting for pilot</span>
              <canvas id="link-alpine-chart" width="1000" height="565" hidden role="img" aria-label="Flight chart"></canvas>
              <div id="gun-limit" hidden aria-hidden="true"></div>
              <output id="gun-status" hidden></output>
              <i hidden aria-hidden="true">
                <svg viewBox="-32 -32 64 64" fill="none" stroke-linecap="round">
                  <g class="sight-edge" stroke="#041521">${sightMarks}</g>
                  <g class="sight-face" stroke="currentColor">${sightMarks}</g>
                  <circle r="2" fill="currentColor" stroke="#041521" stroke-width="2" paint-order="stroke fill" vector-effect="non-scaling-stroke"/>
                </svg>
              </i>
            </div>
          </div>
          <div id="link-gunner" hidden>
            <button data-action="fire">Hold to fire</button>
          </div>
          <div id="link-ops" class="link-grid" hidden>
            <div id="link-rescue" hidden>
              <div><strong>Raft rescue</strong><span id="link-rescue-range"></span></div>
              <progress max="100" aria-label="Raft pickup"></progress>
              <strong id="link-rescue-hold" hidden></strong>
              <span id="link-rescue-hint" role="status"></span>
            </div>
            <div id="link-flood" hidden>
              <div><strong id="link-flood-water"></strong><span id="link-flood-time"></span></div>
              <progress max="100" aria-label="Water in hull"></progress>
              <span id="link-flood-hint" role="status"></span>
            </div>
            <button id="link-ordnance" type="button" aria-pressed="false" aria-keyshortcuts="T" hidden>Switch to torpedo</button>
            <button data-action="interact">Hold to assist</button>
            <button data-action="repair">Repair</button>
          </div>
          <small>Keep this panel open to control your seat. Choose Controls only to save data.</small>
        </div>
      </section>`;
    document.body.append(this.toggle, this.panel);
    this.gunHit=new GunHit(this.field('#link-pad'),'crew-gun-hit');
    const nickname=this.field<HTMLInputElement>('#link-name');
    this.refreshCallsign();
    window.addEventListener('mayday-profile-changed',()=>this.refreshCallsign());
    const callsign=this.field<HTMLInputElement>('#link-callsign');
    this.field('#link-rename').onsubmit=event=>{
      event.preventDefault();
      const name=callsign.value.trim().slice(0,20);
      if(!net.rename(name)){this.status('Enter a callsign to save.');return;}
      callsign.value=nickname.value=name;
      try{sessionStorage.setItem(this.callsignKey,name);}catch{}
      this.status('Callsign saved');
    };
    this.field('#link-settings').onclick=async()=>{
      this.release();
      const {FlightSettings}=await import('./FlightSettings');
      if(!this.panel.open)return;
      const settings=FlightSettings.shared();
      settings.leadWeather(net.isHost?'':'The host sets flight conditions.');
      settings.open();
    };
    this.field('#link-bindings').onclick=async()=>{
      this.release();
      const {openControlRemapper}=await import('./ControlRemapper');
      if(this.panel.open)openControlRemapper();
    };
    const aircraft=this.field<HTMLSelectElement>('#link-arena-model');
    const gun=this.field<HTMLSelectElement>('#link-arena-weapon');
    const retryKit=document.createElement('button');
    retryKit.type='button';
    retryKit.id='link-kit-retry';
    retryKit.textContent='Retry loadout';
    retryKit.hidden=true;
    this.field('#link-arena-loadout').append(retryKit);
    const submitKit=(retry=false)=>{
      const model=aircraft.value,weapon=gun.value,pilot=net.playerId;
      if(!pilot || !isArenaModelId(model) || !isArenaWeaponId(weapon))return;
      const previous=this.guestDraft??net.players.find(p=>p.id===pilot)?.arenaLoadout;
      if(!net.isHost && !retry && previous?.model===model && previous.weapon===weapon)return;
      const sent=net.setArenaLoadout(model,weapon);
      this.clearGuestDraft();
      if(net.isHost){
        if(!sent){
          this.status('Could not send your loadout. Check the connection and try again.');
          return this.showKits();
        }
        // The flight setup and crew dialog share the host's selection.
        document.dispatchEvent(new CustomEvent('host-loadout-changed',{detail:{model,weapon}}));
        return;
      }
      // Room updates report current state, not a receipt for a specific
      // edit. Keep the latest choice even across a late A → B → A echo.
      this.guestDraft={pilot,model,weapon};
      if(sent)this.guestDraft.timeout=window.setTimeout(()=>{
        if(!this.guestDraft)return;
        this.guestDraft.timeout=undefined;
        this.showKits();
      },3000);
      this.showKits();
    };
    aircraft.onchange=gun.onchange=()=>submitKit();
    retryKit.onclick=()=>submitKit(true);
    this.field<HTMLSelectElement>('#link-wing-kit').onchange=e=>{
      net.setWingKit((e.target as HTMLSelectElement).value);
    };
    this.field('#link-maps').onclick=event=>{
      const button=(event.target as Element).closest<HTMLButtonElement>('button[data-vote]');
      if(button)net.voteMap(button.getAttribute('aria-pressed')==='true'?null:button.dataset.vote!);
    };
    this.field('#link-use-map').onclick=()=>{
      if(net.isHost && this.voteLeader && this.mapSelectable){
        document.dispatchEvent(new CustomEvent('apply-map-vote',{detail:this.voteLeader}));
      }
    };
    this.toggle.onclick = () => this.open();
    this.field<HTMLSelectElement>('#link-aircraft').onchange=event=>{
      this.aircraft=(event.target as HTMLSelectElement).value;
      this.render();
    };
    const saver=this.field<HTMLInputElement>('#link-saver');
    try{saver.checked=localStorage.getItem('mayday.crewSaver')==='1';}catch{}
    saver.onchange=()=>{
      try{localStorage.setItem('mayday.crewSaver',saver.checked?'1':'0');}catch{}
      this.requestView(true);
    };
    this.field('#link-mark').onclick=()=>this.sendMark();
    this.field('#link-view').onchange=()=>{
      if(this.savedSeat)this.savedSeat.view=this.field<HTMLSelectElement>('#link-view').value;
      this.requestView(true); this.stream(); };
    this.field('#link-focus').onclick=()=>this.focusView(!this.panel.classList.contains('viewing'));
    this.field('#link-ordnance').onclick=()=>this.switchRack();
    this.field('[data-action=repair]').onclick=()=>{
      if(this.floodPhase==='ready' || this.raftPhase){
        this.startPump();
        this.stream();
      }
    };
    this.field('#link-screen').onclick=()=>this.toggleScreen();
    document.addEventListener('fullscreenchange',()=>{
      if(!document.fullscreenElement)this.screenState(false);
    });
    this.field('#link-swap').onclick=async()=>{
      const next=net.mySeat==='gunner'?'ops':'gunner';
      this.release();
      if(!await net.claimSeat(next,this.pilot()))this.status('Seat unavailable.');
    };
    this.panel.oncancel=event=>{
      if(this.panel.classList.contains('viewing')){
        event.preventDefault();
        this.focusView(false);
      }
    };
    this.field('#link-url').style.userSelect='all';
    this.field('#link-ready').onclick=()=>net.setReady(!net.players.find(p=>p.id===net.playerId)?.ready);
    this.field('#link-close').onclick=()=>this.closeBrowser();
    this.field('#link-back').onclick=()=>this.closeBrowser();
    this.panel.onclose = () => {
      // Closing the embedded form can immediately reopen the same node for seat controls.
      if(this.panel.open)return;
      this.directory.reset();
      this.restorePanel();
      this.release();
      if (this.panel.returnValue!=='lobby' && net.inRoom && !net.isHost && net.mySeat !== 'wingman') net.leaveRoom();
      this.render();
    };
    this.panel.onkeydown = event => {
      event.stopPropagation();
      if(this.docked && event.key==='Escape' && !event.isComposing){
        event.preventDefault();
        this.closeBrowser();
        return;
      }
      if(this.docked || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)return;
      if(event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
         (net.mySeat!=='gunner' && net.mySeat!=='ops'))return;
      if(event.code==='KeyF')this.toggleScreen();
      if(event.code==='KeyC' && !event.isComposing)this.sendMark();
      if(event.code==='KeyT' && net.mySeat==='ops')this.switchRack();
      if(event.code==='KeyG' && net.mySeat==='ops' || event.code==='KeyO' && net.mySeat==='gunner')
        this.field('#link-swap').click();
    };
    this.directory=new PublicFlights(this.field('#link-directory'),async()=>{
      if(this.busy || net.inRoom)throw new Error('Already connecting');
      if(!net.isConnected && !await net.connect())throw new Error('Relay unavailable');
      return net.browseRooms();
    },listing=>{
      if(!this.busy && !net.inRoom && this.panel.open)void this.connect(false,listing);
    });
    this.field('#link-publish').onclick=()=>{
      if(!net.isHost || net.room?.locked)return;
      if(!net.setRoomListed(!net.room?.listed))this.status('Could not change room visibility.');
    };
    const codeField=this.field<HTMLInputElement>('#link-code');
    codeField.onpaste=event=>{
      const raw=event.clipboardData?.getData('text')?.trim()??'';
      if(!raw)return;
      event.preventDefault();
      // Don't let maxlength truncate an invalid paste to a different, valid room.
      const code=normalizeRoomCode(raw.match(/[?&]code=([0-9]{5})(?:[&#]|$)/)?.[1]??raw.replace(/[\s-]/g,''));
      codeField.value=code;
      this.status(code?'':'Paste an invite link or a five-digit room code.');
    };
    codeField.oninput=()=>this.status('');
    document.addEventListener('flight-selection',event=>{
      if(net.isHost)this.preview((event as CustomEvent).detail);
    });
    this.field('#link-host').onclick = () => void this.connect(true);
    this.field('form').onsubmit = event => {
      event.preventDefault();
      this.code = normalizeRoomCode(this.field<HTMLInputElement>('#link-code').value);
      this.savedSeat = undefined;
      void this.connect(false);
    };
    this.field('#link-retry').onclick = () => void this.connect(false);
    this.field('#link-lock').onclick = () => {
      if (!net.setRoomLocked(!net.room?.locked)) this.status('Could not change room access.');
    };
    // Leaving from the dock or pause screen should not rejoin on refresh.
    // Retain the explicit Reconnect action with the pilot's previous seat.
    let inRoom=false;
    net.on('status',status=>{
      const left=inRoom && status==='connected';
      inRoom=status==='in_room';
      if(!left)return;
      this.returnedToRoom=false;
      this.clearInvite();
    });
    this.field('#link-leave').onclick = () => {
      this.release();
      net.leaveRoom();
      if(this.panel.open && !this.docked){
        this.panel.close('lobby');
        this.open();
      }
      this.render();
      this.status('Left the room.');
    };
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>('[data-station]')) {
      button.onclick = async () => {
        this.release();
        if (!await net.claimSeat(button.dataset.station as Station,this.aircraft)) this.status('This seat is unavailable.');
        else net.setReady(true);
      };
    }
    net.on('room', () => {
      if(this.guestDraft){
        const me=net.players.find(p=>p.id===net.playerId);
        if(me?.id!==this.guestDraft.pilot || me.host || me.seat!=='wingman')this.clearGuestDraft();
      }
      if(!this.restoring)this.render();
    });
    let rejectedFlight:unknown;
    net.on('snapshot',world=>{
      if(world.extra?.nature==='canyon' && net.mySeat==='wingman' && net.playerId && !this.raceWaiting){
        const race=world.extra.race as RaceFrame|undefined;
        const pilot=net.scoreId(net.playerId);
        if(Array.isArray(race?.rows) && !race.rows.some(r=>r?.id===pilot && r.state==='racing')){
          this.waitForRace();
        }
      }
      const duel=world.extra?.duelist;
      if(net.mySeat!=='wingman' || !duel || duel===net.playerId || world.extra?.flightId===rejectedFlight)return;
      rejectedFlight=world.extra?.flightId;
      void net.claimSeat('none').then(()=>{
        this.open();
        this.status('Both duel pilots are flying. Choose an open crew seat.');
        rejectedFlight=undefined;
      });
    });
    net.on('error', error => this.status(error.message));
    net.on('roomClosed', reason => {
      this.release();
      if(reason==='removed'){
        this.code='';
        this.savedSeat=undefined;
        this.field<HTMLInputElement>('#link-code').value='';
        this.render();
        this.open();
        this.status('The host removed you from the room.');
        return;
      }
      // These stations stream from another pilot and never start a local
      // mission, so they don't pass through the flight engine's exit path.
      const station=this.savedSeat?.role;
      if(this.received && !this.resultVisible && (station==='ops'||station==='gunner') &&
         (reason==='connection_lost'||reason==='host_disconnected')){
        this.showInterrupted(false,reason==='host_disconnected');
        return;
      }
      this.render();
      // The offline event can already have returned a pilot to the recovery panel.
      if(!this.field('#link-interrupted').hidden)return;
      this.status(reason === 'connection_lost' ? 'Connection lost. Reconnect to the room or host a new one.' : 'The host closed this room.');
    });
    net.on('gameEvent', msg => {
      if(!net.inRoom || !msg.data || !msg.from)return;
      if(msg.kind==='flightPlan'){
        if(msg.from!==net.room?.hostId || typeof msg.data.brief!=='string')return;
        if(msg.data.brief==='' && this.returnedToRoom){
          this.returnedToRoom=false;
          this.requestView(true);
        }
        this.preview(msg.data);
        return;
      }
      if(this.returnedToRoom)return;
      if(msg.kind==='stationFrame'){
        const image=msg.data.image;
        if(this.resultVisible || msg.from!==this.pilot() || msg.data.view!==this.field<HTMLSelectElement>('#link-view').value ||
          typeof image!=='string'||!image.startsWith('data:image/jpeg;base64,'))return;
        const video=this.field<HTMLImageElement>('#link-video');
        if(!this.lastFrame && matchMedia('(orientation:landscape) and (max-height:540px)').matches)this.focusView(true);
        const pilot=msg.from, view=msg.data.view, stamp=msg.data.stamp, rtt=msg.data.roundTripMs;
        // Acknowledge decoded images on a rendering tick, not network arrival.
        video.onload=() => {
          if(this.resultVisible || pilot!==this.pilot() || view!==this.field<HTMLSelectElement>('#link-view').value)return;
          video.hidden=false;
          this.lastFrame=performance.now();
          if(typeof stamp!=='number')return;
          requestAnimationFrame(()=>{
            if(video.hidden || pilot!==this.pilot() || video.src!==image)return;
            this.displayedFrames++;
            this.cameraRtt=typeof rtt==='number' ? rtt : undefined;
            net.sendGameEvent('stationDisplayed',{stamp},pilot);
          });
        };
        video.src=image;
        return;
      }
      if(msg.kind!=='instruments' || msg.from!==(net.mySeat==='wingman'?net.room?.hostId:this.pilot()))return;
      // A code join can temporarily assign a station after the grid closes.
      if(msg.data.canyonRace===true && net.mySeat!=='wingman'){
        this.waitForRace();
        return;
      }
      if(net.mySeat==='gunner' || net.mySeat==='ops'){
        // A remote station has no local flight launch. Its pilot's first
        // telemetry switches the lobby to exclusive flight controls.
        if(this.docked || !this.panel.open)this.openStation();
        const bailing=msg.data.bailing===true && !msg.data.result;
        if(bailing!==this.bailing){
          this.bailing=bailing;
          this.release();
          this.field('#link-controller').textContent='';
          this.field('#link-mouse').hidden=bailing || !!msg.data.tasmanRescue;
        }
        const bomber=msg.data.mitchell===true;
        const ops=net.mySeat==='ops' && !msg.data.result && !bailing;
        if(ops && msg.data.tasmanRescue!==undefined)this.showRescue(msg.data.tasmanRescue);
        else this.showFlood(ops ? msg.data.crewFlood : undefined);
        const fixedGuns=msg.data.fixedGuns===true;
        const bombStation=bomber && typeof msg.data.reload==='number';
        const {flightId,ordnance}=msg.data;
        const previous=this.rack;
        const selectable=bombStation && net.mySeat==='ops' && !msg.data.result && typeof flightId==='number' &&
          Number.isSafeInteger(flightId) && flightId>0 && (ordnance==='bomb' || ordnance==='torpedo');
        if(selectable){
          if(previous?.flightId!==flightId || previous.ordnance!==ordnance || previous.pilot!==msg.from){
            this.rack={pilot:msg.from,flightId,ordnance};
            const button=this.field('#link-ordnance');
            button.hidden=false;
            button.setAttribute('aria-pressed',String(ordnance==='torpedo'));
            button.textContent=ordnance==='torpedo'?'Switch to bomb':'Switch to torpedo';
          }
        }else if(previous)this.clearRack();
        if(this.armed!==(msg.data.armed!==false) || this.bomber!==bomber || this.fixedGuns!==fixedGuns || this.bombStation!==bombStation || previous!==this.rack){
          this.bomber=bomber;
          this.fixedGuns=fixedGuns;
          if(fixedGuns)this.centerAim();
          this.bombStation=bombStation;
          this.armed=msg.data.armed!==false;
          this.release();
          this.requestView();
        }
        this.field('[data-action=interact]').textContent=bombStation
          ? (msg.data.reload?'Reload '+msg.data.reload+'s':this.rack?.ordnance==='torpedo'?'Launch torpedo':'Drop bomb'):'Hold to assist';
        this.setResult(msg.data.result);
        // Enter the station once. Keep the player's choice if they reopen Crew & seats.
        if(!this.received && !this.resultVisible && msg.data.signals)this.focusView(true);
        this.showSignals(this.resultVisible?undefined:msg.data.signals);
        // Count hits for this aircraft only while the gunner can see the sight.
        const visible=net.mySeat==='gunner' && this.panel.open && !document.hidden &&
          !this.resultVisible && !msg.data.navigation && !this.field('#link-pad i').hidden;
        this.gunHit.update(visible && typeof msg.data.gunHits==='number' ? msg.data.gunHits : undefined);
      }
      this.received = performance.now();
      this.field('#link-sortie').textContent = (this.pilot()===net.room?.hostId?'Lead flight · ':'Wing flight · ') + String(msg.data.sortie ?? 'Waiting');
      const navigation=msg.data.navigation===true && !this.raftPhase && net.mySeat!=='wingman';
      const region=msg.data.milford===true?'milford':msg.data.wanaka===true?'wanaka':msg.data.queenstown===true?'queenstown':'tasman';
      if(navigation){
        const target=region==='milford' && typeof msg.data.pursuitHint==='string'
          ? msg.data.pursuitHint.slice(0,180)
          : region==='queenstown' && typeof msg.data.rescueTarget==='string'
            ? msg.data.rescueTarget.slice(0,180) : '';
        this.field('#link-navigation-prompt').hidden=!!target;
        this.field('#link-destinations').hidden=!!target;
        const detail=this.field('#link-rescue-target');
        detail.hidden=!target;
        if(target)detail.textContent=target;
        else this.destinations(region,msg.data.destination);
      }
      this.field('#link-navigation').hidden=!navigation;
      const fix=msg.data.chartFix;
      if(navigation && net.mySeat==='ops' && !msg.data.rescueTarget && !msg.data.pursuitHint &&
          region!=='tasman' &&
          Array.isArray(fix) && fix.length===3 && fix.every(Number.isFinite) &&
          Math.abs(fix[0])<=24000 && fix[1]>=-40000 && fix[1]<=24000 &&
          typeof msg.data.destination==='number' && Number.isInteger(msg.data.destination)){
        this.showChart(region,fix[0],fix[1],fix[2],msg.data.destination);
      }else this.clearChart();
      if(navigation)this.field('#link-mouse').hidden=true;
      // Share the read-only navigation layout without displaying the waypoint
      // picker during bailout. Camera requests continue independently.
      this.field('#link-remote').classList.toggle('navigating',navigation || this.bailing);
      this.field('#link-instruments').textContent = String(msg.data.flight);
      this.field('#link-objective').textContent = String(msg.data.goal);
    });
    this.bindTouches();
    window.setInterval(() => {
      if(this.panel.open && net.inRoom && !document.hidden) {
        this.requestView();
        const opsControls=this.bailing?'LB/RB view':this.raftPhase?'LB/RB view · X signal or flare':this.floodPhase?'LB/RB view · A assist · X pump':this.rack?'LB/RB view · Y switch · A release · X repair':
          this.bombStation?'LB/RB view · A bomb · X repair':'LB/RB view · A assist · X repair';
        this.field('#link-controller').textContent = !this.field('#link-navigation').hidden?'':!standardPad()?'':net.mySeat==='ops'?opsControls:net.mySeat==='gunner'?(!this.armed?'LB/RB view · Guns safe':this.fixedGuns?'LB/RB view · RT fire forward':'LB/RB view · LS aim/click to centre · RT fire'):'';
        const video=this.field<HTMLImageElement>('#link-video');
        const now=performance.now();
        this.updateBetaClock();
        const stats=[];
        if(net.rttMs>0)stats.push('Relay '+Math.round(net.rttMs)+' ms');
        if(!video.hidden && this.displayedFrames){
          const fps=Math.round(1000*this.displayedFrames/Math.max(1,now-this.sampleFrom));
          stats.push(video.naturalWidth+'×'+video.naturalHeight+' · '+fps+' fps');
          if(this.cameraRtt!==undefined)stats.push('Camera round trip '+this.cameraRtt+' ms');
        }
        this.field('#link-latency').textContent=stats.join(' · ');
        this.displayedFrames=0;
        this.sampleFrom=now;
      }
    }, 1000);
    window.setInterval(() => {
      if (!this.panel.open || !net.inRoom || net.isHost || document.hidden) return;
      if (this.received && performance.now() - this.received > 2500) {
        if(!this.field('#link-mark').hidden)this.showSignals();
        if(this.floodPhase || this.raftPhase)this.showFlood(undefined,true);
        if(this.rack)this.clearRack();
        this.gunHit.update(undefined);
        if(this.chartRegion)this.hideChart();
        this.field('#link-instruments').textContent = 'Waiting for flight data';
        this.field('#link-objective').textContent = '';
      }
      this.stream();
    }, 34);
  }

  // The game creates the lobby asynchronously after the crew controls.
  menuReady(){
    const params = new URLSearchParams(location.search);
    if (params.get('crew') === '1') {
      this.open();
      const code = params.get('code') ?? '';
      if (/^[0-9]{5}$/.test(code)) {
        this.code = normalizeRoomCode(code);
        this.field<HTMLInputElement>('#link-code').value = this.code;
        void this.connect(false);
      }
    } else if (params.get('host') === '1') {
      document.title = 'Crew host · MAYDAY';
      this.field('#link-host').textContent = 'Start a new room';
      this.open();
      void this.connect(true);
    }
  }

  private pilot(){
    return net.players.find(p=>p.id===net.playerId)?.aircraftId ?? net.room?.hostId;
  }

  // The active pilot's telemetry is authoritative, including on a late
  // station transfer that never saw the pre-flight map selection.
  private destinations(map:AlpineRegion|'tasman',destination:unknown){
    const grid=this.field('#link-destinations');
    if(grid.dataset.map!==map){
      grid.dataset.map=map;
      grid.replaceChildren();
      for(const [index,[name]] of crewLandmarks[map].entries()){
        const button=document.createElement('button');
        button.type='button';
        button.textContent=name;
        button.onclick=()=>{
          const pilot=this.pilot();
          if(grid.hidden || grid.dataset.map!==map || !pilot || !this.received || performance.now()-this.received>2500 ||
             this.returnedToRoom || this.field('#link-navigation').hidden ||
             (net.mySeat!=='ops' && net.mySeat!=='gunner'))return;
          net.sendGameEvent('waypoint',map==='tasman'?{index}:{index,[map]:true},pilot);
        };
        grid.append(button);
      }
    }
    // Preserve focus while steering. Only change the highlight after the
    // pilot has accepted the destination or cycled to another landmark.
    for(let i=0;i<grid.children.length;i++){
      const button=grid.children[i],selected=String(i===destination);
      if(button.getAttribute('aria-pressed')!==selected)button.setAttribute('aria-pressed',selected);
    }
  }

  private sendMark(){
    const now=performance.now(),pilot=this.pilot();
    if(!pilot || !net.inRoom || net.isHost || (net.mySeat!=='ops' && net.mySeat!=='gunner') ||
       !this.received || now-this.received>2500 || now<this.nextMark || this.field('#link-mark').hidden ||
       this.docked || !this.panel.open || this.restoring || this.returnedToRoom || this.resultVisible || document.hidden)return;
    if(net.sendGameEvent('crewMark',{},pilot)){
      this.nextMark=now+1000;
      this.field('#link-mark').setAttribute('aria-disabled','true');
    }
  }

  private showSignals(raw?:unknown){
    const frame=raw as {radio?:{speaker?:unknown,text?:unknown},mark?:{role?:unknown,label?:unknown,distance?:unknown}};
    const active=!!frame && typeof frame==='object' && !Array.isArray(frame);
    const button=this.field('#link-mark');
    button.hidden=!active;
    if(!active)this.nextMark=0;
    button.setAttribute('aria-disabled',String(performance.now()<this.nextMark));
    const radio=frame?.radio, mark=frame?.mark;
    const line=typeof radio?.speaker==='string' && typeof radio.text==='string'
      ? radio.speaker.slice(0,16)+' · '+radio.text.slice(0,110) : '';
    const tag=typeof mark?.role==='string' && typeof mark.label==='string' && typeof mark.distance==='number' &&
      Number.isFinite(mark.distance) && mark.distance>=0
      ? mark.role.slice(0,12)+' · '+mark.label.slice(0,38)+' · '+Math.round(mark.distance)+' m' : '';
    const message=this.field('#link-radio'), latest=this.field('#link-last-mark');
    if(message.textContent!==line)message.textContent=line;
    if(latest.textContent!==tag)latest.textContent=tag;
    this.field('#link-signals').hidden=!active || (!line && !tag);
  }

  private showRescue(raw:unknown){
    const data=raw as RaftStatus;
    if(!data || typeof data.phase!=='string' || !Object.hasOwn(raftAdvice,data.phase) ||
       !Number.isFinite(data.seconds) || data.seconds<0 || !Number.isFinite(data.distance) || data.distance<0 ||
       !Number.isFinite(data.progress) || data.progress<0 || data.progress>1 ||
       (data.human!==undefined && typeof data.human!=='boolean') ||
       (data.human && (typeof data.hold!=='number' || !Number.isFinite(data.hold) || data.hold<0 || data.hold>3))){
      this.showFlood(undefined,true);
      return;
    }
    const panel=this.field('#link-rescue');
    if(this.raftPhase!==data.phase){
      if(!this.raftPhase)this.showFlood();
      this.pumpUntil=0;
      this.pumpHeld=true;
      this.held.clear();
      this.raftPhase=data.phase;
      panel.hidden=false;
      panel.dataset.phase=data.phase;
      const action=this.field<HTMLButtonElement>('[data-action=repair]');
      action.disabled=data.phase!=='signal' && data.phase!=='flare';
      action.textContent=({signal:'Send SOS',approach:'SOS sent',flare:'Fire flare',
        pickup:'Picking up',saved:'Rescued',lost:'Raft lost'})[data.phase];
    }
    const hint=this.field('#link-rescue-hint');
    const advice=(data.human?humanAdvice:raftAdvice)[data.phase];
    if(hint.textContent!==advice)hint.textContent=advice;
    this.field('#link-rescue-range').textContent=data.phase==='saved'||data.phase==='lost'?''
      :raftRange(data)+' · '+Math.ceil(data.seconds)+' s';
    const hold=this.field('#link-rescue-hold');
    hold.hidden=!data.human || data.phase!=='pickup';
    hold.textContent=hold.hidden?'':(boardingPilot(data)||'Pickup hold')+' · '+(Math.floor((data.hold??0)*10)/10).toFixed(1)+' / 3 s';
    const progress=this.field<HTMLProgressElement>('#link-rescue progress');
    progress.value=100*data.progress;
  }

  private showFlood(raw?:unknown,stale=false){
    const leavingRaft=!!this.raftPhase;
    if(leavingRaft){
      this.raftPhase=undefined;
      const rescue=this.field('#link-rescue');
      rescue.hidden=true;
      delete rescue.dataset.phase;
      this.pumpUntil=0;
      this.pumpHeld=true;
    }
    const data=raw as CrewFloodStatus|undefined;
    const valid=data && typeof data.phase==='string' && Object.hasOwn(pumpAdvice,data.phase) &&
      Number.isFinite(data.water) && data.water>=0 && data.water<=100 &&
      Number.isSafeInteger(data.seconds) && data.seconds>=0 && data.seconds<=50;
    if(raw!==undefined && !valid)stale=true;
    const phase=valid?data.phase:undefined;
    if(!leavingRaft && !phase && !this.floodPhase && this.floodStale===stale)return;
    const panel=this.field('#link-flood');
    const action=this.field<HTMLButtonElement>('[data-action=repair]');
    if(leavingRaft || phase!==this.floodPhase || this.floodStale!==stale){
      this.pumpUntil=0;
      for(const [key,value] of this.held)if(value==='repair')this.held.delete(key);
      this.floodPhase=phase;
      this.floodStale=stale;
      panel.hidden=!phase;
      action.disabled=stale || (!!phase && phase!=='ready');
      if(!phase){
        delete panel.dataset.phase;
        action.textContent=stale?'No signal':'Repair';
        return;
      }
      panel.dataset.phase=phase;
      this.field('#link-flood-hint').textContent=pumpAdvice[phase];
      action.textContent=phase==='ready'?'Start pump':phase==='sealed'?'Sealed':phase==='sunk'?'Sunk':'Pump locked';
    }
    if(!phase || !data)return;
    const water=Math.round(data.water);
    this.field('#link-flood-water').textContent='Water '+water+'%';
    this.field<HTMLProgressElement>('#link-flood progress').value=water;
    this.field('#link-flood-time').textContent=phase==='ready'||phase==='slow'||phase==='idle'
      ? data.seconds+'s to sink':'';
    if(phase==='pumping')action.textContent='Pumping · '+data.seconds+'s';
  }

  private startPump(){
    if((this.floodPhase!=='ready' && this.raftPhase!=='signal' && this.raftPhase!=='flare') ||
       this.floodStale || document.hidden || performance.now()-this.received>2500 ||
       net.mySeat!=='ops' || this.docked || !this.panel.open || this.returnedToRoom || this.resultVisible)return;
    // Span several 30 Hz packets. The pilot owns pump timing and checks
    // for distinct rising edges when the crew signals from a raft.
    this.pumpUntil=performance.now()+180;
  }

  private clearRack(){
    this.rack=undefined;
    this.rackHeld=true;
    this.field('#link-ordnance').hidden=true;
  }

  private switchRack(){
    const rack=this.rack;
    if(!rack || !net.inRoom || net.mySeat!=='ops' || this.pilot()!==rack.pilot ||
       this.docked || this.resultVisible || this.returnedToRoom || this.restoring ||
       document.hidden || !this.panel.open || performance.now()-this.received>2500)return;
    // The aircraft confirms the switch in its instruments feed. Never
    // predict the new load or generate a release from a switch press.
    net.sendGameEvent('selectOrdnance',{
      flightId:rack.flightId,ordnance:rack.ordnance==='torpedo'?'bomb':'torpedo',
    },rack.pilot);
  }

  private screenState(on:boolean){
    this.panel.classList.toggle('immersive',on);
    this.field('#link-screen').setAttribute('aria-pressed',String(on));
  }

  private toggleScreen(){
    const on=!this.panel.classList.contains('immersive');
    if(on)this.focusView(true);
    this.screenState(on);
    const remote=this.field('#link-remote');
    if(on && document.fullscreenEnabled){
      // Keep the viewport-filling layout when the browser denies native fullscreen.
      void remote.requestFullscreen().catch(()=>{});
    }else if(!on && document.fullscreenElement===remote)void document.exitFullscreen();
  }

  private focusView(on:boolean){
    // The one-second camera refresh also runs for pilots and unseated guests.
    // Only reset scrolling when actually entering or leaving expanded view.
    if(this.panel.classList.contains('viewing')===on)return;
    if(!on && this.panel.classList.contains('immersive'))this.toggleScreen();
    this.panel.classList.toggle('viewing',on);
    this.field('#link-focus').textContent=on?'Crew & seats':'Expand view';
    this.panel.scrollTop=0;
  }

  private setResult(raw?:unknown){
    const result=raw as {title?:unknown,points?:unknown,rows?:unknown,rejoin?:unknown,callout?:unknown}|undefined;
    const show=typeof result?.title==='string' && Number.isFinite(result.points);
    const key=show ? JSON.stringify(result) : '';
    if(this.resultKey===key)return;
    this.resultKey=key;
    const changed=this.resultVisible!==show;
    this.resultVisible=show;
    this.field('#link-result').hidden=!show;
    this.field('#link-pad').hidden=show;
    this.field('#link-remote').classList.toggle('debrief',show);
    this.clearControls();
    if(show && result){
      const scores=new FlightScores();
      scores.sync(result.rows);
      this.field('#link-result h2').textContent=String(result.title).slice(0,80);
      this.field('#link-result p').textContent=String(result.points)+' points';
      this.field('#link-result > div').textContent=typeof result.callout==='string'
        ? result.callout.slice(0,220) : result.rejoin
        ? 'Returning with pilot in '+String(result.rejoin).slice(0,2)+' s' : 'Waiting for the host to start the next flight';
      const pilot=this.pilot();
      renderStandings(this.field('#link-result table'),scores.rows,pilot && net.scoreId(pilot));
      if(!changed)return;
      net.sendRemoteInput({
        gunner:{...this.aim,fire:false,altFire:false},
        ops:{interact:false,repair:false,flare:false}
      });
    }
    this.requestView(true);
    // On compact screens the debrief replaces a collapsed camera below
    // the roster. Reveal it once, without moving the page on countdown ticks.
    if(show && changed)this.field('#link-result').scrollIntoView({block:'start'});
  }

  private hideChart(){
    this.chartSequence++;
    this.field('#link-alpine-chart').hidden=true;
    this.field('#link-remote').classList.remove('chart-open');
  }

  private clearChart(){
    if(!this.chartRegion)return;
    this.hideChart();
    this.chartRegion=undefined;
    this.chartSource=undefined;
    this.chartRetry=0;
    const view=this.field<HTMLSelectElement>('#link-view');
    const option=view.querySelector<HTMLOptionElement>('option[value=chart]')!;
    option.hidden=option.disabled=true;
    if(view.value==='chart')view.value='below';
    if(this.savedSeat?.view==='chart')this.savedSeat.view='below';
  }

  private showChart(region:AlpineRegion,x:number,z:number,heading:number,destination:number){
    const name=crewLandmarks[region][destination]?.[0];
    if(!name)return this.clearChart();
    const wanaka=region==='wanaka',milford=region==='milford';
    const view=this.field<HTMLSelectElement>('#link-view');
    if(this.chartRegion!==region){
      this.clearChart();
      this.chartRegion=region;
      const option=view.querySelector<HTMLOptionElement>('option[value=chart]')!;
      option.hidden=option.disabled=false;
      if(view.value==='below')view.value='chart';
      // A chart-only navigator never receives the camera frame which normally
      // expands the station. Enter once and respect subsequent Crew & seats taps.
      if(view.value==='chart')this.focusView(true);
      this.requestView(true);
    }
    if(view.value!=='chart' || document.hidden || !this.panel.open || this.resultVisible || performance.now()<this.chartRetry)return;
    const sequence=++this.chartSequence;
    const canvas=this.field<HTMLCanvasElement>('#link-alpine-chart');
    // Navigation updates ride on the flight instruments. The crew device
    // renders its own relief so the pilot can stop streaming camera frames.
    this.chartSource??=Promise.all([import('./AlpineOpsChart'),import('../world/AlpineRelief')])
      .then(async ([renderer,terrain])=>({paint:renderer.drawAlpineOpsChart,relief:await terrain.loadAlpineRelief(wanaka,milford)}));
    void this.chartSource.then(({paint,relief})=>{
      if(sequence!==this.chartSequence || view.value!=='chart')return;
      paint(canvas,relief,wanaka,x,z,heading,destination,milford);
      canvas.dataset.map=region;
      if(canvas.dataset.destination!==name){
        canvas.dataset.destination=name;
        canvas.setAttribute('aria-label','Flight chart · Course to '+name);
      }
      canvas.hidden=false;
      this.field('#link-remote').classList.add('chart-open');
    }).catch(()=>{
      if(sequence!==this.chartSequence)return;
      this.chartSource=undefined;
      this.chartRetry=performance.now()+5000;
      this.hideChart();
      this.field('#link-pad span').textContent='Chart unavailable · Retrying…';
    });
  }

  private requestView(reset=false){
    if(this.restoring)return;
    const role=net.mySeat;
    const pilot=this.pilot();
    const active=!this.returnedToRoom && !!pilot && (role==='gunner'||role==='ops');
    const view=this.field<HTMLSelectElement>('#link-view');
    view.hidden=!active || this.resultVisible;
    this.field('#link-tools').hidden=!active;
    this.field('#link-swap').hidden=!active;
    this.field('#link-mouse').hidden=!active || !!this.raftPhase || this.bailing || !this.field('#link-navigation').hidden;
    const observer=role==='gunner' && !this.armed;
    this.field('[data-action=fire]').hidden=observer;
    view.querySelector('option[value="below"]')!.textContent=this.bombStation && this.rack?.ordnance!=='torpedo'?'Live · Bombsight':this.floodPhase && this.floodPhase!=='air'?'Live · Hull':'Live · Downward';
    const fixed=role==='gunner' && this.fixedGuns && !observer;
    this.field('#link-pad').classList.toggle('fixed-guns',fixed);
    const sight=this.field('#link-pad');
    const canAim=role==='gunner' && !observer && !fixed;
    sight.tabIndex=canAim?0:-1;
    sight.setAttribute('aria-label',canAim?'Drag or use arrow keys to aim. Home centres. Hold Space or Enter to fire.':fixed?'Fixed forward guns':'Aircraft camera');
    this.field('#link-mouse').textContent=fixed?(view.value==='nose' || view.value==='off'?'Pilot aims · Hold to fire forward':'Observation only · Switch to nose to fire')
      :this.bomber && role==='gunner' && view.value==='below'?'Observation only · Switch to nose or rear to fire'
      :this.bomber && role==='gunner' && view.value==='off'?'Dorsal turret · Fire above the line'
      :this.rack?.ordnance==='torpedo'?'Torpedo · Fly level at 8–85 m · T to switch'
      :this.rack?'Bombsight · T to switch to torpedo'
      :this.bombStation && role==='ops'?'Bombsight · Centre marks sea-level impact'
      :observer?'Observer · Guns safe':role!=='gunner'?'Hold Assist for hoist or defusal'
      :matchMedia('(pointer:coarse)').matches?'Drag to aim · Hold Fire':'Mouse or arrows to aim · Hold left click or Space to fire';
    if(!active)this.focusView(false);
    const chart=active && !this.resultVisible && role==='ops' && !!this.chartRegion && view.value==='chart';
    if(!chart && this.chartRegion)this.hideChart();
    const live=active && !this.resultVisible && view.value!=='off' && view.value!=='chart';
    this.field('#link-monitor').hidden=!active || (!this.resultVisible && !live && !chart && role==='ops');
    if(reset || !live || performance.now()-this.lastFrame>2200)this.field('#link-video').hidden=true;
    // Send neutral input before the host changes camera or station.
    if(reset)this.release();
    if(role==='gunner'){
      this.gunState(!reset && this.field('#link-pad').dataset.gun==='firing');
    }
    else {
      this.field('#link-pad i').hidden=true;
      this.field('#gun-status').hidden=true;
      this.field('#gun-limit').hidden=true;
      delete this.field('#link-pad').dataset.gun;
    }
    this.field('#link-pad span').textContent=chart?(performance.now()<this.chartRetry?'Chart unavailable · Retrying…':'Loading flight chart…'):live?'Waiting for live view':observer?'Observer · Guns safe':fixed?'Fixed guns · Pilot aims':'Nose view · Drag to aim';
    this.field('#link-saver-row').hidden=!live;
    if(reset || !live){
      this.displayedFrames=0;
      this.sampleFrom=performance.now();
    }
    const saver=this.field<HTMLInputElement>('#link-saver').checked;
    if(active)net.sendGameEvent('stationView',{view:live?view.value:'off',feedback:true,saver},pilot);
  }

  private updateVotes(){
    const players=net.players;
    const mine=players.find(p=>p.id===net.playerId)?.mapVote;
    let best=0,total=0;
    const leaders:string[]=[];
    this.field('#link-maps').querySelectorAll<HTMLButtonElement>('button').forEach(button=>{
      const id=button.dataset.vote!;
      const count=players.filter(p=>p.mapVote===id).length;
      total+=count;
      button.setAttribute('aria-pressed',String(mine===id));
      button.querySelector('b')!.textContent=String(count);
      if(count>best){best=count;leaders.length=0;}
      if(count && count===best)leaders.push(id);
    });
    this.voteLeader=leaders.length===1?leaders[0]:'';
    const leader=pacificMaps[this.voteLeader as keyof typeof pacificMaps]?.name;
    const result=!total?'No votes yet':leader?leader+' leads':'Tied · host decides';
    this.field('#link-vote-total').textContent=total+' / '+players.length;
    const selected=this.field('#link-briefing').dataset.map===this.voteLeader;
    const apply=this.field<HTMLButtonElement>('#link-use-map');
    apply.hidden=!net.isHost || !leader || !this.mapSelectable;
    apply.disabled=selected;
    apply.textContent=leader?(selected?leader+' selected':'Use '+leader):'';
    const hint=net.isHost && !this.mapSelectable?'Choose a Pacific flight to use votes.'
      :mine?'Tap your vote again to clear.':'Pick one. The host chooses the map.';
    this.field('#link-vote-status').textContent=result+'. '+hint;
  }

  private clearGuestDraft(){
    if(!this.guestDraft)return;
    window.clearTimeout(this.guestDraft.timeout);
    this.guestDraft=undefined;
  }

  private showKits(){
    const me=net.players.find(p=>p.id===net.playerId);
    this.field('[data-station=wingman]').textContent=this.fjordPursuit?'Wingman · F4U Corsair':
      this.canyonRace?'Wingman · Race a Catalina':this.raftDrill || this.mountainRescue?'Wingman · Catalina rescuer':
      this.alpineFlight && this.leadKit?'Wingman · '+this.leadKit:'Wingman · Fly your own aircraft';
    if(me?.seat==='wingman'){
      const number=net.players.filter(p=>p.seat==='wingman').indexOf(me)+1;
      this.field('#link-wingman p').textContent=this.raftDrill
        ? 'Catalina rescuer · Fly to the SOS. After the flare, hold on water within 60 m at 23 kt or less for 3 s.'
        : this.fjordPursuit?'Fjord Pursuit · Scout the boat together in Corsairs. Use the ridges to break pursuit and escape.'
        : this.mountainRescue?'Mountain Rescue · Search together in Catalinas. Any pilot can land on the lake and pick up the survivors.'
        : this.alpineFlight && this.leadKit?'Wingman '+number+' · Fly your own '+this.leadKit+' over '+alpineNames[this.alpineFlight]+'. The host chooses the aircraft type.'
        : 'Wingman '+number+' · You fly your own aircraft when the host launches.';
    }
    const selectable=this.wingMode==='choice';
    const deck=this.wingMode==='arenaDeck';
    const arena=deck || this.wingMode==='arena';
    const defaultModel=deck?'corsair':'catalina';
    const loadout=this.field('#link-arena-loadout');
    loadout.hidden=!arena || !me || !(me.host || me.seat==='wingman');
    if(!loadout.hidden){
      const draft=this.guestDraft;
      const confirmed=me?.arenaLoadout;
      const kit=me?.host ? this.hostKit??confirmed : draft??confirmed;
      const model=kit?.model??defaultModel;
      const gun=arenaWeapon(kit?.weapon);
      const aircraft=this.field<HTMLSelectElement>('#link-arena-model');
      const weapon=this.field<HTMLSelectElement>('#link-arena-weapon');
      if(aircraft.value!==model)aircraft.value=model;
      if(weapon.value!==gun.id)weapon.value=gun.id;
      const start=deck ? model==='catalina'?'Airborne start':'Deck if available' : 'First spawn';
      const pending=draft && (confirmed?.model!==draft.model || confirmed.weapon!==draft.weapon);
      const retry=!!pending && draft.timeout===undefined;
      const note=this.field('#link-arena-note');
      const status=pending?'Waiting for room confirmation…':start;
      const text=retry?'Unconfirmed. Room uses '+arenaKitLabel(me?.arenaLoadout?.model??defaultModel,me?.arenaLoadout?.weapon)
        :`${status} · ${gun.damage} damage · ${Math.round(60000/gun.intervalMs)} rpm`;
      if(note.textContent!==text)note.textContent=text;
      note.classList.toggle('kit-unconfirmed',retry);
      this.field('#link-kit-retry').hidden=!retry;
    }
    this.field('#link-kit').hidden=me?.seat!=='wingman' || !selectable;
    const picker=this.field<HTMLSelectElement>('#link-wing-kit');
    const wing=me?.wingKit || 'standard';
    if(picker.value!==wing)picker.value=wing;
    const stats=computeAircraftStats(wingKit(picker.value));
    this.field('#link-kit-note').textContent=stats.maxHull+' hull · '+(picker.value==='gunship'?'Heavier armored frame'
      :picker.value==='scout'?'Lighter frame and more thrust':'Standard engines and fast winch');
    this.field('#link-names').querySelectorAll<HTMLElement>('[data-kit]').forEach(line=>{
      const pilot=net.players.find(p=>p.id===line.dataset.kit);
      const text=!this.leadKit || !pilot?'':arena?arenaKitLabel(pilot.arenaLoadout?.model??defaultModel,pilot.arenaLoadout?.weapon)
        :pilot.host?this.leadKit
        :this.raftDrill?'Catalina rescuer'
        :selectable?kitLabel(wingKit(pilot.wingKit))
        :this.wingMode==='none'?'Choose a multiplayer flight':this.leadKit;
      line.hidden=!text;
      if(line.textContent!==text)line.textContent=text;
    });
  }

  private waitForRace(){
    if(this.raceWaiting || this.restoring || this.returnedToRoom ||
       !document.querySelector('#lobby-root:not(.hidden,.paused,.pause-only)'))return;
    this.canyonRace=this.raceWaiting=true;
    this.render();
  }

  private preview(data:{choice?:unknown,brief?:unknown,map?:unknown,tasmanArena?:unknown,queenstown?:unknown,wanaka?:unknown,milford?:unknown,selectable?:unknown,leadKit?:unknown,wingMode?:unknown,loadout?:LaunchKit}){
    const wasRace=this.canyonRace,wasWaiting=this.raceWaiting;
    // An empty brief marks launch. Keep racing seats locked until a fresh
    // setup arrives or the guest leaves the room.
    if(data.brief!=='' || !net.inRoom){
      this.canyonRace=data.choice==='coop-canyon';
      this.raceWaiting=false;
    }
    this.hostKit=net.isHost && isArenaModelId(data.loadout?.model) && isArenaWeaponId(data.loadout?.weapon)
      ? data.loadout : undefined;
    this.leadKit=typeof data.leadKit==='string'?data.leadKit.slice(0,90):'';
    this.wingMode=typeof data.wingMode==='string'?data.wingMode:'none';
    this.mountainRescue=data.choice==='coop-alpine' && data.map==='queenstown' && this.wingMode==='locked';
    this.fjordPursuit=data.choice==='coop-fjord' && data.map==='milford' && this.wingMode==='locked';
    this.alpineFlight=this.fjordPursuit?'milford':this.mountainRescue?'queenstown':
      this.wingMode==='locked' && (data.map==='wanaka'||data.map==='queenstown'||data.map==='milford') &&
      data.choice==='coop-'+data.map?data.map:undefined;
    this.raftDrill=data.map==='tasman' && this.wingMode==='locked';
    // A host can change flight type without a room or seat update.
    if(net.room && (wasRace!==this.canyonRace || wasWaiting!==this.raceWaiting))this.render();
    else this.showKits();
    const plan=this.field('#link-plan');
    plan.hidden=typeof data.brief!=='string'||!data.brief;
    plan.textContent=plan.hidden?'':String(data.brief).slice(0,320);
    // New Zealand battles retain a fallback Pacific map for launch compatibility.
    // They aren't a liferaft drill, even with Air Tag's locked Corsair kit.
    const map=data.tasmanArena===true
      ? data.wanaka===true?'wanaka':data.queenstown===true?'queenstown':'tasman'
      : String(data.map);
    const nz=map==='tasman'||Object.hasOwn(alpineNames,map);
    this.field('#link-briefing').dataset.map=nz||Object.prototype.hasOwnProperty.call(pacificMaps,map)?map:'lagoon';
    this.mapSelectable=!nz && data.selectable===true;
    this.field('#link-ballot').hidden=nz;
    this.updateVotes();
  }

  private async invite(code: string) {
    this.invitation = code;
    const qr = this.field<HTMLImageElement>('#link-qr');
    const address = this.field<HTMLSelectElement>('#link-address');
    const label = this.field('#link-url');
    const copy=this.field('#link-copy');
    copy.hidden=true;
    qr.hidden = address.hidden = true;
    label.textContent = 'Preparing invitation…';
    const url = new URL(location.pathname, location.origin);
    url.search = new URLSearchParams({crew:'1',code}).toString();
    if (!hostedRelay() && ['localhost','127.0.0.1','[::1]','0.0.0.0'].includes(location.hostname)) {
      try {
        const hosts: string[] = await (await fetch('/__crew-addresses.json')).json();
        if (code !== this.invitation) return;
        if (!hosts.length) throw Error('No Wi-Fi address');
        address.replaceChildren(...hosts.map(host => new Option(host, host)));
        address.hidden = hosts.length === 1;
        url.hostname = address.value;
      } catch {
        label.textContent = 'Open the Network URL printed by Vite on your phone and enter the room code.';
        return;
      }
    }
    label.textContent = url.href;
    try {
      const { default: encode } = await import('qrcode-generator');
      if (code !== this.invitation) return;
      const draw = () => {
        if (!address.hidden) url.hostname = address.value;
        label.textContent = url.href;
        copy.hidden=!navigator.clipboard;
        copy.textContent='Copy invite link';
        copy.onclick=async()=>{
          try {await navigator.clipboard.writeText(url.href);copy.textContent='Copied';}
          catch {copy.textContent='Select the link above to copy';}
        };
        const symbol = encode(0,'M');
        symbol.addData(url.href);
        symbol.make();
        qr.src = symbol.createDataURL(5,20);
        qr.hidden = false;
      };
      address.onchange = draw;
      draw();
    } catch {
      this.status('Use the link below to join manually.');
    }
  }

  canLaunch(formation:boolean,duel=false,tag=false,canyon=false){
    const issue=canyon && net.inRoom?canyonRaceIssue(net.players):'';
    if(issue){
      this.open();
      this.status(issue);
      return false;
    }
    if(tag && net.inRoom && !net.players.some(p=>p.seat==='wingman')){
      this.open();
      this.status('Air Tag needs a second pilot. Ask a friend to choose Wingman.');
      return false;
    }
    if(duel && (!net.inRoom || net.players.filter(p=>p.seat==='wingman').length!==1)){
      this.open();
      this.status('Duel needs a host and exactly one Wingman. Gunner and Operations are optional.');
      return false;
    }
    if(!net.inRoom)return true;
    const waiting=net.players.filter(p=>!p.ready || p.seat==='none');
    const blocked=!formation && net.players.some(p=>p.seat==='wingman');
    if(net.isHost && !waiting.length && !blocked)return true;
    this.open();
    this.status(!net.isHost?'The host starts the match.':waiting.length?'Waiting for '+waiting.map(p=>p.name).join(', ')+'. Select a role or tap Ready up.':'Wingmen need a multiplayer flight. Choose one or move them into crew seats.');
    return false;
  }

  showReconnect(){
    if(!this.panel.open)this.open();
  }

  private clearInvite(){
    const url=new URL(location.href);
    if(url.searchParams.has('crew') || url.searchParams.has('host')){
      for(const key of ['crew','host','code'])url.searchParams.delete(key);
      history.replaceState(history.state,'',url);
    }
  }

  showInterrupted(wasHost:boolean,closedByHost=false){
    if(net.inRoom)return;
    this.release();
    this.clearInterruption();
    const code=this.field<HTMLInputElement>('#link-code');
    if(wasHost||closedByHost){
      // A non-migrating host cannot reclaim a closed room on refresh.
      this.code=code.value='';
      this.savedSeat=undefined;
      this.clearInvite();
    }else if(this.code)code.value=this.code;
    if(this.panel.open&&!this.docked)this.panel.close('lobby');
    this.open();
    this.render();
    const notice=this.field('#link-interrupted');
    const retry=this.field('#link-retry');
    const host=this.field('#link-host');
    notice.dataset.role=wasHost?'host':'guest';
    notice.dataset.closed=String(closedByHost);
    this.field('#link-interrupted span').textContent=closedByHost
      ?'The host disconnected and the room closed. Start a new room or join with a new code.'
      :wasHost
      ?'Connection lost. Start a new room and share the new code with your crew.'
      :this.code?'Connection lost. Reconnect to room '+this.code+' if it’s still open, or start a new room.'
      :'Connection lost. Enter a room code or start a new room.';
    notice.hidden=false;
    host.textContent='Start a new room';
    this.field('#link-start').prepend(retry);
    const primary=this.code?retry:host;
    primary.setAttribute('aria-describedby',notice.id);
    primary.focus({preventScroll:true});
    this.panel.scrollTop=0;
  }

  private clearInterruption(){
    const notice=this.field('#link-interrupted');
    if(notice.hidden)return;
    notice.hidden=true;
    delete notice.dataset.role;
    delete notice.dataset.closed;
    this.field('#link-interrupted span').textContent='';
    const retry=this.field('#link-retry');
    this.field('#link-start form').after(retry);
    retry.removeAttribute('aria-describedby');
    const host=this.field('#link-host');
    host.removeAttribute('aria-describedby');
    host.textContent='Host a room';
  }

  returnToLobby(){
    if(!net.inRoom)return;
    this.clearChart();
    this.returnedToRoom=true;
    this.bailing=false;
    this.clearRack();
    this.showFlood();
    this.release();
    this.focusView(false);
    this.setResult();
    this.gunHit.update(undefined);
    this.received=this.lastFrame=this.nextUpdate=0;
    this.showSignals();
    this.cameraRtt=undefined;
    this.station='';
    const video=this.field<HTMLImageElement>('#link-video');
    video.onload=null;
    video.hidden=true;
    video.removeAttribute('src');
    this.field('#link-navigation').hidden=true;
    this.field('#link-remote').classList.remove('navigating');
    this.field('#link-sortie').textContent='';
    this.field('#link-instruments').textContent='Waiting for the pilot';
    this.field('#link-objective').textContent='';
    if(this.panel.open && !this.docked)this.panel.close('lobby');
    this.open();
    this.render();
  }

  enterFlight(){
    this.raceWaiting=false;
    this.clearInterruption();
    this.returnedToRoom=false;
    this.clearGuestDraft();
    if(this.docked)this.dismissMenu();
    // A departing arena lead can return as a wingman under the new host.
    if(net.isHost && net.roomCode){
      this.code=net.roomCode;
      this.savedSeat={role:'wingman',view:'nose'};
    }
    if(net.mySeat==='wingman'){
      document.querySelector<HTMLDialogElement>('#flight-settings[open]')?.close();
      document.querySelector<HTMLDialogElement>('#control-remapper[open]')?.close();
      this.panel.close();
    }
  }

  private get docked(){return this.panel.classList.contains('room-docked');}

  prepareNextFlight(deck:boolean){
    // A guest may enter crew setup before the host has advertised another
    // flight. In that case the previous arena is our only known start type.
    if(!net.isHost && this.field('#link-plan').hidden){
      this.wingMode=deck?'arenaDeck':'arena';
      this.showKits();
    }
    if(this.docked){
      this.panel.scrollTop=0;
      const close=this.field('#link-close');
      close.focus({preventScroll:true});
      if(matchMedia('(max-width:700px)').matches)this.panel.scrollIntoView({block:'start'});
    }
  }

  showInMenu(root:HTMLElement){
    if(this.panel.open)return;
    root.append(this.panel);
    this.panel.classList.add('room-docked');
    this.panel.returnValue='';
    this.render();
    this.panel.show();
    root.scrollTop=0;
    this.panel.scrollTop=0;
  }

  private restorePanel(){
    if(!this.docked)return;
    this.panel.classList.remove('room-docked');
    document.body.append(this.panel);
  }

  dismissMenu(){
    if(!this.docked)return;
    this.panel.close('lobby');
    this.restorePanel();
  }

  private closeBrowser(){
    this.clearInterruption();
    const lobby=document.getElementById('lobby-root');
    if(this.docked && lobby && (net.inRoom || lobby.querySelector('#group-multi[aria-current=true]'))){
      lobby.dispatchEvent(new Event('room-setup'));
      return;
    }
    const trigger=document.querySelector<HTMLButtonElement>('#group-multi[aria-expanded=true]');
    if(this.docked && trigger)trigger.click();
    else this.panel.close();
  }

  private open() {
    const lobby=document.querySelector<HTMLElement>('#lobby-root:not(.hidden,.paused,.custom)');
    if(lobby && !this.panel.matches(':modal')){
      lobby.dispatchEvent(new Event('room-open'));
      if(this.docked){
        this.panel.scrollTop=0;
        if(matchMedia('(max-width:700px)').matches)this.panel.scrollIntoView({block:'start'});
        return;
      }
    }
    this.openStation();
  }

  private openStation(){
    if(this.docked)this.dismissMenu();
    this.panel.returnValue='';
    this.render();
    if(!this.panel.open)this.panel.showModal();
  }

  private status(message: string) {
    this.field('#link-status').textContent = message;
  }

  private refreshCallsign() {
    // Invitations can connect automatically. Only an explicit multiplayer
    // callsign may travel to the relay, never the local pilot profile name.
    if(this.busy || net.inRoom)return;
    const key=profileKey('mayday.callsign');
    if(key===this.callsignKey)return;
    const field=this.field<HTMLInputElement>('#link-name');
    if(this.callsignKey){
      this.clearInterruption();
      this.callsignDrafts.set(this.callsignKey,field.value);
      this.savedSeat=undefined;
      this.code='';
      this.field<HTMLInputElement>('#link-code').value='';
      this.field('#link-retry').hidden=true;
    }
    this.callsignKey=key;
    let name=this.callsignDrafts.get(key);
    if(name===undefined){
      try{name=sessionStorage.getItem(key)?.trim();}catch{}
    }
    field.value=(name??'').slice(0,20);
  }

  private async connect(host: boolean, listing?:string) {
    if (this.busy) return;
    this.busy = true;
    this.status('Connecting…');
    try {
      const seat = host || listing ? undefined : this.savedSeat;
      this.restoring=!!seat;
      const name=this.field<HTMLInputElement>('#link-name').value.trim().slice(0,20);
      try{sessionStorage.setItem(this.callsignKey,name);}catch{}
      const room = host ? await net.hostRoom(name||'Pilot', 'multi_crew') :
        listing ? await net.joinListing(listing,name||'Crew') : await net.joinRoom(this.code,name||'Crew');
      if (!room) {
        this.field('#link-retry').hidden = !this.code;
        if (!net.isConnected) this.status(hostedRelay() ? 'Crew server unavailable. Check your connection and retry.' : 'Relay unavailable. Start the laptop relay on port 5174 and check your Wi-Fi.');
        else if(listing)this.status('Could not join that flight. Refresh the list or try a room code.');
        else if (this.field('#link-status').textContent === 'Connecting…') this.status('Room unavailable. Check the code.');
        return;
      }
      if (!host && !this.panel.open) {
        net.leaveRoom();
        return;
      }
      if(host){
        this.code='';
        this.savedSeat=undefined;
        this.field<HTMLInputElement>('#link-code').value='';
      }else if(listing){
        this.code=room.code;
        this.savedSeat=undefined;
        this.field<HTMLInputElement>('#link-code').value=room.code;
      }
      // Joining auto-assigns a lead seat. Never stream controls to that temporary seat.
      const restored=seat && await net.claimSeat(seat.role,seat.pilot);
      if(restored)net.setReady(true);
      if(seat && !restored)await net.claimSeat('none');
      this.restoring=false;
      this.render();
      this.panel.scrollTop=0;
      if(seat && !restored)this.status('Your previous seat is unavailable. Choose another aircraft or role.');
    } finally {
      this.restoring=false;
      this.busy = false;
      this.refreshCallsign();
    }
  }

  private updateBetaClock(){
    const left=net.betaSeconds;
    if(left===undefined)return;
    const hours=Math.floor(left/3600);
    const minutes=String(Math.floor(left/60)%60).padStart(2,'0');
    const seconds=String(left%60).padStart(2,'0');
    const clock=this.field('#link-beta-clock');
    const value=(hours?hours+':':'')+minutes+':'+seconds;
    if(clock.textContent===value)return;
    clock.textContent=value;
    const label=this.field('#link-beta-label');
    const title=left?'Beta server · arena matches end in':'Beta server · arena matches ended';
    if(label.textContent!==title)label.textContent=title;
  }

  private render() {
    const room = net.room;
    if(room)this.clearInterruption();
    this.field('#link-beta').hidden=net.betaSeconds===undefined;
    this.updateBetaClock();
    this.field('#link-title').textContent=this.docked?(room?'Your room':'Host or join'):'Multiplayer';
    this.toggle.textContent = room ? 'Crew · ' + room.code : 'Host / Join';
    if(room && !this.field('#link-start').hidden)this.directory.reset();
    this.field('#link-start').hidden = !!room;
    this.field('#link-room').hidden = !room;
    this.field('#link-retry').hidden = !this.code;
    if(!this.field('#link-status').textContent?.startsWith('Waiting for ') || !room?.players.some(p=>!p.ready))this.status('');
    if (!room) {
      this.returnedToRoom=false;
      this.clearGuestDraft();
      this.refreshCallsign();
      const callsign=this.field<HTMLInputElement>('#link-callsign');
      delete callsign.dataset.player;
      callsign.value='';
      this.field<HTMLDetailsElement>('#link-ballot').open=false;
      this.preview({});
      this.invitation = '';
      this.station='';
      this.bailing=false;
      this.clearRack();
      this.showFlood();
      this.setResult();
      this.focusView(false);
      this.field('#link-sortie').textContent = '';
      this.field('#link-navigation').hidden = true;
      this.field('#link-remote').classList.remove('navigating');
      this.received = 0;
      this.showSignals();
      this.field('#link-instruments').textContent = 'Waiting for the pilot';
      this.field('#link-objective').textContent = '';
      return;
    }
    const me=room.players.find(p=>p.id===net.playerId);
    const callsign=this.field<HTMLInputElement>('#link-callsign');
    if(me && callsign.dataset.player!==me.id){
      callsign.dataset.player=me.id;
      callsign.value=me.name;
    }
    this.updateVotes();
    this.field('#link-room-code').textContent = room.code;
    if (net.isHost && this.invitation !== room.code) void this.invite(room.code);
    const publish=this.field<HTMLButtonElement>('#link-publish');
    publish.hidden=!net.isHost || room.locked;
    publish.textContent=room.listed?'Unlist room':'List publicly';
    publish.setAttribute('aria-pressed',String(!!room.listed));
    this.field('#link-publish-help').hidden=room.locked;
    this.field('#link-publish-help').textContent=room.listed?
      'Unlisting keeps current players and invite links. Lock to stop new joins.':
      'Anyone browsing can join a public room.';
    const access=this.field('#link-access');
    const visibility=room.locked?'Locked · No new joins':room.listed?'Public · Open to all pilots':
      hostedRelay()?'Private · Invite or code only':'Local network · Unlisted';
    if(access.textContent!==visibility)access.textContent=visibility;
    access.classList.toggle('published',!!room.listed);
    this.field('#link-lock').textContent = room.locked ? 'Unlock room' : 'Lock room';
    this.field('#link-invite').hidden = room.locked;
    this.field('#link-locked').hidden = !room.locked;
    this.field('#link-host-help').hidden = !net.isHost;
    this.field('#link-back').hidden=!this.docked && !net.isHost;
    this.field('#link-back').textContent=net.isHost?'Choose flight':'View game settings';
    this.field('#link-remote').hidden = net.isHost;
    const readyCount=room.players.filter(p=>p.ready && p.seat!=='none').length;
    const capacity=this.canyonRace?Math.min(canyonPilotLimit,room.maxPlayers):room.maxPlayers;
    const available=capacity-room.players.length;
    this.field('#link-capacity').textContent=available>0
      ? available+' of '+capacity+' spots open'
      : this.canyonRace?'Race limit · '+capacity+' pilots':'Room full · '+capacity+' people';
    const tally=this.field('#link-count');
    const countText=readyCount+' / '+room.players.length+' READY';
    if(tally.textContent!==countText)tally.textContent=countText;
    this.field('#link-role-guide').textContent=this.canyonRace && !net.isHost && me?.seat!=='wingman'?'Choose Wingman to race your own Catalina':
      !me || me.seat==='none'?'Choose a role to ready up':
      me.ready?'Ready · The host starts the flight':'Choosing a role also marks you ready';
    this.field('#link-names').replaceChildren(...room.players.map(player=>{
      const row=document.createElement('div');
      const pilot=room.players.find(p=>p.id===player.aircraftId);
      const role=player.seat==='none'?'Choosing role':player.seat==='ops'?'Operations':player.seat;
      const title=document.createElement('strong');
      title.textContent=player.name+(player.id===net.playerId?' (you)':'');
      const job=document.createElement('span');
      job.textContent=player.host?'Host pilot':role+(pilot?' / '+pilot.name:'');
      const state=document.createElement('span');
      state.textContent=player.ready?'Ready':'Waiting';
      const kit=document.createElement('div');
      kit.dataset.kit=player.host || player.seat==='wingman'?player.id:player.aircraftId || '';
      row.append(title,job,state,kit);
      if(player.id!==net.playerId)row.append(playerActionButton(player.id,player.name));
      row.classList.toggle('is-ready',player.ready);
      row.classList.toggle('is-me',player.id===net.playerId);
      return row;
    }));
    this.showKits();
    const wings=room.players.filter(p=>p.seat==='wingman');
    const count=wings.length;
    const picker=this.field<HTMLSelectElement>('#link-aircraft');
    // Replacing options closes an open native picker even on unrelated
    // updates such as another pilot changing readiness or armament.
    let optionIndex=0;
    const offer=(label:string,id:string)=>{
      const option=picker.options[optionIndex];
      if(!option)picker.add(new Option(label,id));
      else{
        if(option.value!==id)option.value=id;
        if(option.text!==label)option.text=label;
      }
      optionIndex++;
    };
    offer('Lead · '+room.players.find(p=>p.id===room.hostId)?.name,room.hostId);
    wings.forEach((wing,index)=>{
      if(wing.id!==net.playerId)offer('Wingman '+(index+1)+' · '+wing.name,wing.id);
    });
    if(picker.options.length!==optionIndex)picker.options.length=optionIndex;
    const station=this.pilot()+'-'+net.mySeat;
    if(this.station!==station){
      this.station=station;
      this.field('#link-navigation').hidden=true;
      this.field('#link-remote').classList.remove('navigating');
      this.bailing=false;
      this.clearRack();
      this.showFlood();
      this.fixedGuns=this.bomber=this.bombStation=false;
      this.armed=true;
      this.setResult();
      this.centerAim();
      this.lastFrame=0;
      this.aircraft=this.pilot()??room.hostId;
      this.clearChart();
      const previous=this.savedSeat;
      const sameSeat=previous && previous.role===net.mySeat && previous.pilot===this.pilot();
      this.field<HTMLSelectElement>('#link-view').value=sameSeat?previous.view:net.mySeat==='ops'?'below':'nose';
      this.received=0;
      this.showSignals();
      this.requestView(true);
    }
    if(!Array.from(picker.options).some(o=>o.value===this.aircraft))this.aircraft=room.hostId;
    if(picker.value!==this.aircraft)picker.value=this.aircraft;
    picker.hidden=this.canyonRace || optionIndex===1;
    const selected=net.crewSeats(this.aircraft);
    const swap=this.field<HTMLButtonElement>('#link-swap');
    const target=net.mySeat==='gunner'?'ops':'gunner';
    swap.disabled=this.canyonRace || !!net.crewSeats(this.pilot()??room.hostId)[target];
    const roleName=target==='ops'?'Operations':'Gunner';
    swap.textContent=swap.disabled?roleName+' occupied':roleName+(target==='ops'?' (O)':' (G)');
    const own=wings.findIndex(w=>w.id===net.playerId);
    const ready=room.players.find(p=>p.id===net.playerId)?.ready;
    const readyButton=this.field<HTMLButtonElement>('#link-ready');
    readyButton.disabled=net.mySeat==='none' || (this.canyonRace && !net.isHost && net.mySeat!=='wingman');
    readyButton.textContent=ready?'Ready · Cancel':'Ready up';
    readyButton.setAttribute('aria-pressed',String(!!ready));
    if(own>=0 && ready)window.dispatchEvent(new Event('crew-pilot'));

    this.field('#link-roster').textContent = ['Pilot', room.seats.gunner && 'Gunner', room.seats.ops && 'Operations',
      count && (count === 1 ? '1 wingman' : count + ' wingmen')].filter(Boolean).join('  ·  ');
    this.field('#link-remote').classList.toggle('wingman', net.mySeat === 'wingman');
    for (const role of ['gunner', 'ops', 'wingman'] as const) {
      const current = net.mySeat === role;
      const button = this.field<HTMLButtonElement>('[data-station="' + role + '"]');
      button.disabled = role !== 'wingman' && (this.canyonRace || (!!selected[role] && selected[role]!==net.playerId));
      button.setAttribute('aria-pressed', String(current && (role==='wingman'||this.pilot()===this.aircraft)));
      this.field('#link-' + role).hidden = !current;
      if (current)this.savedSeat={role,pilot:this.pilot(),view:this.field<HTMLSelectElement>('#link-view').value};
    }
    if(this.raceWaiting)this.status(net.mySeat==='wingman'
      ? 'Race underway · Wait for the next start.'
      : 'Race underway · Choose Wingman for the next start.');
    else if (!net.isHost && this.canyonRace && net.mySeat!=='wingman')this.status('Canyon Racing · Choose Wingman to join the race.');
    else if (!net.isHost && net.mySeat==='none')this.status('Choose an available crew position or fly as a wingman.');
    else if(!net.isHost && net.mySeat!=='wingman' && this.aircraft!==this.pilot())
      this.status('Select an open role to transfer. Your current controls stay active until then.');
  }

  private centerAim(){
    this.setAim(0,0);
  }

  private setAim(x:number,y:number){
    this.aim.aimX=Math.max(-1,Math.min(1,x));
    this.aim.aimY=Math.max(-1,Math.min(1,y));
    const sight=this.field('#link-pad i');
    sight.style.left=(1+this.aim.aimX)*50+'%';
    sight.style.top=(1-this.aim.aimY)*50+'%';
    // Keep the badge opposite the sight in the upper half of the feed.
    // Preserve its last side near centre and below it to avoid flicker.
    const pad=this.field('#link-pad');
    if(this.aim.aimY>=0 && Math.abs(this.aim.aimX)>.04){
      const side=this.aim.aimX<0?'right':'left';
      if(pad.dataset.statusSide!==side)pad.dataset.statusSide=side;
    }
  }

  private bindTouches() {
    const pad = this.field('#link-pad');
    const aim = (event: PointerEvent) => {
      if(!this.armed || net.mySeat!=='gunner')return;
      if(event.pointerType==='mouse'){
        if(this.aimPointer!==undefined || (event.buttons && !this.held.has(event.pointerId)))return;
      }else if(event.pointerId!==this.aimPointer)return;
      if(this.fixedGuns){if(event.type==='pointerdown')this.stream();return;}
      const rect = pad.getBoundingClientRect();
      const x = (event.clientX - rect.left - pad.clientLeft) / pad.clientWidth;
      const y = (event.clientY - rect.top - pad.clientTop) / pad.clientHeight;
      this.setAim(2*x-1,1-2*y);
      this.stream();
    };
    pad.onpointerdown = event => {
      if(!this.armed || net.mySeat!=='gunner' || event.button!==0 || this.aimPointer!==undefined)return;
      pad.setPointerCapture(event.pointerId);
      if(event.pointerType==='mouse')this.held.set(event.pointerId,'fire');
      else this.aimPointer=event.pointerId;
      aim(event);
    };
    pad.onpointermove = aim;
    pad.onpointercancel=pad.onlostpointercapture=pad.onpointerup=event=>{
      if(this.aimPointer===event.pointerId)this.aimPointer=undefined;
      if(this.held.delete(event.pointerId))this.stream();
    };
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>('[data-action]')) {
      button.onpointerdown = event => {
        if(event.button!==0 || button.disabled)return;
        if(button.dataset.action==='repair' && (this.floodPhase || this.raftPhase))return;
        button.setPointerCapture(event.pointerId);
        this.held.set(event.pointerId, button.dataset.action!);
        this.stream();
      };
      button.onlostpointercapture = button.onpointerup = button.onpointercancel = event => {
        if(this.held.delete(event.pointerId))this.stream();
      };
    }
    const fire=this.field<HTMLButtonElement>('[data-action=fire]');
    for(const control of [pad,fire]){
      control.onkeydown=event=>{
        if(event.altKey || event.ctrlKey || event.metaKey || net.mySeat!=='gunner' || !this.armed)return;
        const code=event.code;
        if(code==='Space' || code==='Enter' || code==='NumpadEnter'){
          event.preventDefault();
          if(event.repeat || this.fireKey || fire.disabled)return;
          this.fireKey=code;
        }else{
          if(control!==pad || this.fixedGuns || this.aimPointer!==undefined)return;
          const {aimX,aimY}=this.aim;
          switch(code){
            case 'ArrowLeft': this.setAim(aimX-.05,aimY);break;
            case 'ArrowRight': this.setAim(aimX+.05,aimY);break;
            case 'ArrowUp': this.setAim(aimX,aimY+.05);break;
            case 'ArrowDown': this.setAim(aimX,aimY-.05);break;
            case 'Home': this.centerAim();break;
            default:return;
          }
          event.preventDefault();
        }
        this.stream();
      };
      control.onkeyup=event=>{
        if(this.fireKey!==event.code)return;
        event.preventDefault();
        this.fireKey=undefined;
        this.stream();
      };
      control.onblur=()=>{
        if(!this.fireKey)return;
        this.fireKey=undefined;
        this.stream();
      };
    }
    this.panel.oncontextmenu = event => event.preventDefault();
    window.addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => this.release());
  }

  private clearControls(){
    this.pumpUntil=0;
    this.pumpHeld=true;
    this.gunHit.update(undefined);
    this.held.clear();
    this.aimPointer=undefined;
    this.fireKey=undefined;
    this.releaseTrigger=true;
  }

  private release() {
    this.clearControls();
    // Polling a connected pad here would reassert a physically held trigger.
    if(!this.restoring && (net.mySeat==='gunner' || net.mySeat==='ops')){
      net.sendRemoteInput({
        gunner:{...this.aim,fire:false,altFire:false},
        ops:{interact:false,repair:false,flare:false},
      });
    }
  }

  // Keep the reticle and the transmitted trigger on the same safety decision.
  // The B-25 has no depression below the dorsal mount's horizontal plane.
  private gunState(trigger:boolean) {
    const view=this.field<HTMLSelectElement>('#link-view').value;
    const observation=!this.armed || (this.bomber && view==='below') || (this.fixedGuns && view!=='off' && view!=='nose');
    const waiting=!observation && view!=='off' && (this.field('#link-video').hidden || performance.now()-this.lastFrame>2200);
    const safe=observation || waiting;
    if(safe && trigger){
      this.held.clear();
      this.fireKey=undefined;
      this.releaseTrigger=true;
    }
    const blocked=this.bomber && this.aim.aimY<0;
    const state=safe?'safe':blocked?'blocked':trigger?'firing':'ready';
    const pad=this.field('#link-pad');
    const status=this.field('#gun-status');
    const label=waiting?'SAFE · WAITING':this.fixedGuns && !safe?state.toUpperCase()+' · FIXED':state.toUpperCase();
    if(pad.dataset.gun!==state || status.textContent!==label){
      if(safe)this.gunHit.update(undefined);
      pad.dataset.gun=status.dataset.state=state;
      status.hidden=false;
      status.textContent=label;
      this.field('#link-pad i').hidden=safe;
      const fire=this.field<HTMLButtonElement>('[data-action=fire]');
      fire.disabled=safe;
      fire.textContent=waiting?'Waiting for view':safe?'Observation only':blocked?'Aim higher':trigger?'Firing':'Hold to fire';
    }
    const limit=this.field('#gun-limit');
    const showLimit=this.bomber && !safe && view==='off';
    if(limit.hidden===showLimit)limit.hidden=!showLimit;
    return state==='firing';
  }

  private stream() {
    if (this.docked || this.returnedToRoom || this.resultVisible || this.restoring || !net.inRoom || net.isHost || net.mySeat === 'wingman') return;
    const keys = [...this.held.values()];
    if(this.fireKey)keys.push('fire');
    const editing=!!document.querySelector('#control-remapper[open],#flight-settings[open],#link-callsign:focus');
    const pad=!editing && this.panel.open && document.hasFocus() && this.field('#link-navigation').hidden && standardPad();
    const bumpers=pad ? (pad.buttons[4]?.pressed?1:0)|(pad.buttons[5]?.pressed?2:0) : 0;
    const change=bumpers && !this.bumpers && bumpers!==3;
    this.bumpers=bumpers;
    if(pad && change && (net.mySeat==='gunner' || net.mySeat==='ops')){
      const view=this.field<HTMLSelectElement>('#link-view');
      const cameras=['nose','rear','below'];
      const index=cameras.indexOf(view.value);
      // Controls only is an explicit data-saving choice. Bumpers never enable video.
      if(index>=0){
        view.value=cameras[(index+(bumpers===2?1:2))%3];
        view.dispatchEvent(new Event('change'));
        return;
      }
    }
    if(this.bailing)return;
    if(pad){
      if(net.mySeat==='gunner'){
        const x=pad.axes[0]??0,y=pad.axes[1]??0;
        if(this.aimPointer===undefined && !this.fixedGuns){
          if(pad.buttons[10]?.pressed)this.centerAim();
          else if(Math.hypot(x,y)>.12)this.setAim(this.aim.aimX+x*.052,this.aim.aimY-y*.052);
        }
        if(!pad.buttons[7]?.pressed)this.releaseTrigger=false;
        else if(!this.releaseTrigger)keys.push('fire');
      } else if(net.mySeat==='ops'){
        const switching=!!pad.buttons[3]?.pressed;
        if(switching && !this.rackHeld)this.switchRack();
        this.rackHeld=switching;
        if(pad.buttons[0]?.pressed && !this.raftPhase)keys.push('interact');
        const repair=!!pad.buttons[2]?.pressed;
        if(repair && !this.pumpHeld && (this.floodPhase || this.raftPhase))this.startPump();
        if(repair && !this.floodPhase && !this.raftPhase)keys.push('repair');
        this.pumpHeld=repair;
      }
    }
    net.sendRemoteInput({
      gunner: { ...this.aim, fire: net.mySeat==='gunner' && this.gunState(keys.includes('fire')), altFire: false },
      ops: { interact: keys.includes('interact'), repair: !this.floodStale &&
        (this.floodPhase || this.raftPhase ? performance.now()<this.pumpUntil : keys.includes('repair')), flare: false },
    });
  }

  public update(snap: HudSnapshot) {
    if(this.returnedToRoom){
      // A paused engine may still paint its final HUD after the room opens.
      if(!document.getElementById('lobby-root')?.classList.contains('hidden'))return;
      this.returnedToRoom=false;
    }
    if ((!net.isHost && net.mySeat!=='wingman') || !net.playerId) return;
    const report=snap.missionState!=='playing'?snap.debrief:undefined;
    const now=performance.now();
    // A rescue can stop updating immediately after the terminal HUD snapshot.
    if (now < this.nextUpdate && (!report || report===this.lastDebrief)) return;
    this.lastDebrief=report;
    this.nextUpdate = now + 200;
    const target = snap.objectives.filter(o => !o.completed && (o.type !== 'extract' || snap.extractionReady))
      .sort((a, b) => a.distance - b.distance)[0];
    const series=snap.duel?.series;
    const rescue=snap.tasmanRescue;
    const mountain=snap.alpineRescue;
    const pursuit=snap.fjord;
    const patrol=snap.breakwater;
    const navalMode=patrol?.blackout?'Operation Blackout':patrol?.coastalStrike?'Coastal Strike':'Breakwater';
    const site=patrol?.blackout
      ? patrol.stage==='return' || patrol.stage==='complete'?''
        :' · Radar '+(patrol.radarHp?patrol.radarHp+'%':'offline')+' · Fuel '+(patrol.fuelHp?patrol.fuelHp+'%':'destroyed')
      : patrol?.coastalStrike?(patrol.radarHp?' · Battery '+patrol.radarHp+'%':' · Battery disabled'):
      patrol?.radarHp?'':' · Radar offline';
    const bail=!rescue && snap.missionState==='playing'?snap.tasmanBail:undefined;
    const goal = bail ? (bail.descending?'Watch for SOS after splashdown.':bail.ready?'Stand by for the pilot to bail out.':'Wait for the pilot to reach the bailout zone over water.')
      : rescue?.human ? humanAdvice[rescue.phase] : rescue ? ({signal:'Send SOS to call the launch',approach:'SOS received · Wait for the launch',
      flare:'Fire the flare now',pickup:'Flare spotted · Stand by for pickup',saved:'Crew rescued',lost:'Rescue missed'})[rescue.phase] : series ? 'First to 3 · '+series.own+'–'+series.other+' · Round '+series.round+' · '+series.kills+' kills' : snap.missionState !== 'playing' ? snap.missionState.toUpperCase()
      : pursuit ? pursuit.objective+' · '+Math.round(pursuit.bearing)%360+'° / '+Math.round(pursuit.distance)+' m · '+Math.ceil(pursuit.seconds)+' s'
      : mountain ? mountain.objective+' · '+Math.round(mountain.bearing)%360+'° / '+Math.round(mountain.distance)+' m · '+Math.ceil(mountain.seconds)+' s'
      : snap.wildfire ? Math.round(snap.wildfire.litres)+' L · '+snap.wildfire.burning+' burning · Village '+Math.round(100*snap.wildfire.integrity)+'%'
      : snap.volcano ? snap.volcano.name+' · '+snap.volcano.aboard+'/'+snap.volcano.total+' rescued'
      : snap.nature==='tag' ? 'Stay within 150 m for 2 seconds to tag a pilot.'
      : snap.nature==='canyon' ? 'Follow the gold gates through arches and ridge turns.'
      : patrol ? patrol.order + (patrol.target?' · '+Math.round(patrol.target.bearing)%360+'° / '+Math.round(patrol.target.distance)+' m':'') + site
      : snap.airfield ? snap.airfield.model + ' / ' + snap.airfield.clock + ' / ' + snap.airfield.hint
      : snap.gate ? 'Gate ' + snap.gate.number + ' / ' + snap.gate.total + ' / ' + Math.round(snap.gate.distance) + ' m'
      : target ? target.label + ' · ' + Math.round(target.distance) + ' m · ' + Math.round(target.progress*100) + '%'
      : snap.totalEnemies ? 'Aircraft and vessels remaining · ' + (snap.totalEnemies - snap.enemiesDestroyed) : 'Free flight';
    const alpine=snap.airfield?.milford?'milford':snap.airfield?.wanaka?'wanaka':snap.airfield?.queenstown?'queenstown':undefined;
    const altitude=alpine && snap.airfield?.asl!==undefined?Math.round(snap.airfield.asl)+' m ASL':Math.round(snap.altitudeMeters)+' m';
    const flight = bail ? (bail.descending?'Parachute':bail.ready?'Bailout ready':'Stand by')+' · '+Math.max(0,Math.round(bail.altitude))+' m'+(bail.descending?' · Watch for SOS':'')
      : rescue ? 'Life raft · '+raftRange(rescue)+(rescue.human?'':' to pickup') : Math.round(snap.speedKnots) + ' kt   /   ' + altitude + '   /   Hull ' + Math.round(100*snap.hullRatio) + '%' +
        (snap.formationEngineHint?' · '+snap.formationEngineHint:'');
    const mode = pursuit?'Fjord Pursuit · '+pursuit.routeName:mountain?'Mountain Rescue · '+mountain.name:
      bail?'Tasman Bay · Bailout':rescue?'Tasman Bay · Raft rescue':snap.volcano?'Volcanic Evacuation':snap.nature==='canyon'?'Canyon Racing':snap.nature?natureNames[snap.nature]:patrol?navalMode:alpine==='milford'?'Milford Sound · NZMF':alpine==='wanaka'?'Wānaka · NZWF':alpine?'Queenstown · NZQN':snap.airfield ? 'Tasman Bay' : snap.sortie === 'dogfight' ? 'Dogfight'
      : snap.sortie === 'free' ? 'Free Flight' : snap.sortie === 'circuit' ? 'Circuit'
      : snap.rescueRun ? 'Rescue' : 'Custom Mission';
    const act=snap.director;
    const sortie=act ? act.title+(act.notice?' · '+act.notice:act.cover?' · Tender AA active':'')
      : !snap.airfield && snap.pacificMap ? mode+' · '+pacificMaps[snap.pacificMap].name : mode;
    if(net.isHost)this.field('#link-sortie').textContent = 'Lead flight · ' + sortie;
    const seats=net.crewSeats(net.playerId);
    const rack=snap.mitchell && snap.missionState==='playing' ? snap.bombs : undefined;
    const cue=snap.torpedo;
    const guidance=rack?.ordnance==='torpedo' ?
      snap.ordnanceNote || (rack.reload?'Reload '+rack.reload+'s':cue?.warning ||
        (cue?.lead?.aligned?'On target':cue?.lead?Math.round(cue.lead.miss)+' m miss':'Manual aim')):'';
    const result=(pursuit || mountain || alpine || snap.sortie==='dogfight' || snap.breakwater || snap.tasmanRescue) && snap.missionState!=='playing'
      ? {title:pursuit&&!snap.standings?.rejoin?'Fjord Pursuit · '+(pursuit.phase==='safe'?'Escaped':pursuit.reason==='timeout'?'Time expired':pursuit.reason==='tagged'?'Intercepted':'Flight ended'):
          mountain&&!snap.standings?.rejoin?(mountain.phase==='saved'?'Mountain Rescue · '+mountain.rescued+' rescued':'Mountain Rescue · Rescue missed'):
          alpine?alpineNames[alpine]+(snap.standings?.rejoin?' · Rejoining':' · Flight ended'):snap.tasmanRescue?(snap.missionState==='victory'?'Crew rescued':'Rescue missed'):
          patrol?navalMode+(snap.missionState==='victory'?' complete':' lost'):dogfightTitle(snap),
          points:pursuit?.score??mountain?.score??snap.score,rows:snap.standings?.rows,rejoin:snap.standings?.rejoin || (series && !series.complete ? series.seconds : undefined)} : undefined;
    const frame=snap.missionState==='playing'?this.signals:undefined;
    const radio=frame?.radio, mark=frame?.marks.at(-1);
    const signals=frame?{
      radio:radio?{speaker:radio.speaker,text:radio.text}:undefined,
      mark:mark?{role:mark.role,label:mark.label,distance:Math.round(mark.distance)}:undefined
    }:undefined;
    for(const p of net.players){
      if(p.id===seats.gunner || p.id===seats.ops || (net.isHost && p.seat==='wingman')){
        const role=p.id===seats.ops?'ops':'gunner';
        const card=report?.callouts[role];
        const stationResult=report && card && p.seat!=='wingman' ? {
          title:(snap.missionState==='victory'?'Mission complete':'Mission incomplete')+' · Grade '+report.grade,
          points:snap.score,
          callout:((role==='ops'?'Ops':'Gunner')+' · '+card.title+' · '+card.text).slice(0,220)
        } : result;
        net.sendGameEvent('instruments',{
          canyonRace:snap.nature==='canyon'?true:undefined,
          signals:p.seat==='wingman'?undefined:signals,
          flight:p.id===seats.ops && guidance?flight+' · Torpedo · '+guidance:flight,
          bailing:bail?true:undefined,armed:bail?false:snap.armed,fixedGuns:snap.fixedGuns,mitchell:snap.mitchell,
          crewFlood:p.id===seats.ops && !result && !bail?snap.crewFlood:undefined,
          tasmanRescue:p.id===seats.ops && !result?snap.tasmanRescue:undefined,
          ordnance:p.id===seats.ops && p.ready?rack?.ordnance:undefined,
          flightId:p.id===seats.ops && p.ready?rack?.flightId:undefined,
          gunHits:p.id===seats.gunner?snap.gunHits:undefined,
          reload:snap.mitchell?snap.bombs?.reload:undefined,goal:stationResult?.title??(act?goal+' · '+act.hint:goal),
          sortie,navigation:!!snap.airfield && !stationResult && !bail,
          pursuitHint:pursuit && !stationResult?(pursuit.hint || pursuit.name)+
            (pursuit.lock>0?' · Lock '+Math.round(pursuit.lock*100)+'%':''):undefined,
          rescueTarget:mountain && !stationResult?mountain.hint+
            (mountain.progress>0?' · '+Math.round(mountain.progress*100)+'%':''):undefined,
          chartFix:alpine && !mountain && !pursuit && p.id===seats.ops && !stationResult && !bail
            ? [Math.round(snap.shipX),Math.round(snap.shipZ),Math.round(snap.headingDeg)] : undefined,
          milford:alpine==='milford'||undefined,wanaka:alpine==='wanaka'||undefined,queenstown:alpine==='queenstown'||undefined,destination:pursuit?undefined:snap.airfield?.destination,
          result:p.seat==='wingman' && !snap.tasmanRescue?undefined:stationResult
        },p.id);
      }
    }
  }
}
