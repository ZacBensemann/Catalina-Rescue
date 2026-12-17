import {standardPad} from '../input/Devices';
import './crew-link.css';
import { landmarks } from '../world/landmarks';
import { multiplayer as net } from '../net/MultiplayerClient';
import { hostedRelay, normalizeRoomCode } from '../net/MultiplayerProtocol';
import type { HudSnapshot } from '../types';

type Station = 'gunner' | 'ops' | 'wingman';

export class CrewLink {
  private panel = document.createElement('dialog');
  private toggle = document.createElement('button');
  private field = <T extends HTMLElement = HTMLElement>(selector: string) => this.panel.querySelector<T>(selector)!;
  private nextUpdate = 0;
  private received = 0;
  private code = '';
  private savedSeat?: Station;
  private busy = false;
  private invitation = '';
  private controllerOnly = new URLSearchParams(location.search).get('crew') === '1';
  private hostTab?: Window;
  private aim = { aimX: 0, aimY: 0 };
  private held = new Map<number, string>();

  constructor() {
    this.toggle.id = 'crew-link-open';
    this.toggle.textContent = 'Crew link';
    this.panel.id = 'crew-link';
    this.panel.setAttribute('aria-labelledby', 'link-title');
    this.panel.innerHTML = `
      <header><strong id="link-title">Crew link</strong><button id="link-close" aria-label="Close crew link">×</button></header>
      <p id="link-status" role="status"></p>
      <section id="link-start">
        <p>${hostedRelay() ? "" : "Use the same Wi-Fi as the pilot. "}Scan the invitation on the pilot’s screen or enter the room code.</p>
        <button id="link-host">Host crew in a new tab</button>
        <form><label>Room code<input id="link-code" maxlength="4" required pattern="[A-Za-z0-9]{4}" autocomplete="off" autocapitalize="characters" placeholder="ABCD"></label>
          <button id="link-join">Join crew</button></form>
        <button id="link-retry" hidden>Reconnect</button>
        <small>For a new session run <b>npm run build</b> then <b>npm run lan</b> on the laptop. Use a trusted network. The room ends when the host leaves.</small>
      </section>
      <section id="link-room" hidden>
        <div class="link-band"><span>ROOM <b id="link-room-code"></b></span><button id="link-leave">Leave</button></div>
        <p><span id="link-roster"></span> <small id="link-latency"></small></p>
        <p id="link-sortie"></p>
        <div id="link-host-help">
          <div class="link-grid"><button id="link-back">Choose flight</button><button id="link-lock">Lock room</button></div>
          <p id="link-locked" hidden>Room locked. Unlock to let new or disconnected players join.</p>
          <div id="link-invite">
          <p>Keep this tab open. Phones scan below. Other pilots enter the room code on their computer and select Wingman.</p>
          <img hidden id="link-qr" alt="Scan to join the crew">
          <select hidden id="link-address" aria-label="Wi-Fi address"></select>
          <p id="link-url"></p>
          </div>
        </div>
        <div id="link-remote">
          <div class="link-grid"><button data-station="gunner">Gunner</button><button data-station="ops">Operations</button></div>
          <button data-station="wingman">Wingman · Fly your own aircraft</button>
          <section id="link-wingman" hidden>
            <p>Your aircraft stays linked when you close this panel. Select the same Dogfight or Free Flight sortie as the lead pilot.</p>
            <button id="link-dispatch">Choose matching flight</button>
          </section>
          <small id="link-controller"></small><p id="link-instruments">Waiting for the pilot</p>
          <div id="link-objective" aria-live="polite"></div>
          <section id="link-navigation" hidden>
            <p>Choose a destination for the pilot. The gold course line updates on the flight map.</p>
            <div class="link-grid" id="link-destinations"></div>
          </section>
          <div id="link-gunner" hidden>
            <div id="link-pad" aria-label="Drag to move the reticle"><span>Drag to aim</span><i></i></div>
            <button data-action="fire">Hold to fire</button>
          </div>
          <div id="link-ops" class="link-grid" hidden>
            <button data-action="interact">Hold to assist</button>
            <button data-action="repair">Repair</button>
          </div>
          <small>Watch the laptop screen. Leave this panel open to keep controlling your seat.</small>
        </div>
      </section>`;
    document.body.append(this.toggle, this.panel);
    this.toggle.onclick = () => this.open();
    this.field('[data-station="wingman"]').hidden = this.controllerOnly;
    this.field('#link-dispatch').onclick = this.field('#link-close').onclick = this.field('#link-back').onclick = () => this.panel.close();
    this.panel.onclose = () => {
      this.release();
      if (net.inRoom && !net.isHost && net.mySeat !== 'wingman') net.leaveRoom();
      this.render();
    };
    this.panel.onkeydown = event => event.stopPropagation();
    const params = new URLSearchParams(location.search);
    const hostMode = params.get('host') === '1';
    this.field('#link-host').onclick = () => {
      if (hostMode) return void this.connect(true);
      if (!this.hostTab || this.hostTab.closed) {
        this.hostTab = window.open('?host=1', '_blank') ?? undefined;
      }
      if (this.hostTab) {
        this.hostTab.focus();
        this.status('Fly from the host tab. You can close this original tab.');
      } else {
        this.status('New tab blocked. Hosting in this tab instead.');
        void this.connect(true);
      }
    };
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
    this.field('#link-leave').onclick = () => {
      this.release();
      net.leaveRoom();
      this.render();
      this.status('Left the room.');
    };
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>('[data-station]')) {
      button.onclick = async () => {
        this.release();
        if (!await net.claimSeat(button.dataset.station as Station)) this.status('This seat is unavailable.');
      };
    }
    net.on('room', () => this.render());
    net.on('error', error => this.status(error.message));
    net.on('roomClosed', reason => {
      this.release();
      this.render();
      this.status(reason === 'connection_lost' ? 'Connection lost. Reconnect to the room or host a new one.' : 'The host closed this room.');
    });
    net.on('gameEvent', msg => {
      if (msg.kind !== 'instruments' || !net.inRoom || msg.from !== net.room?.hostId || !msg.data) return;
      this.received = performance.now();
      this.field('#link-sortie').textContent = 'Lead flight · ' + String(msg.data.sortie ?? 'Waiting');
      const navigation=msg.data.navigation===true;
      this.field('#link-navigation').hidden=!navigation;
      this.field('#link-remote').classList.toggle('navigating',navigation);
      this.field('#link-instruments').textContent = String(msg.data.flight);
      this.field('#link-objective').textContent = String(msg.data.goal);
    });
    for(const [index,[name]] of landmarks.entries()){
      const button=document.createElement('button');
      button.textContent=name;
      button.onclick=()=>net.sendGameEvent('waypoint',{index},net.room?.hostId);
      this.field('#link-destinations').append(button);
    }
    this.bindTouches();
    window.setInterval(() => {
      if(this.panel.open && net.inRoom && !document.hidden) {
        this.field('#link-controller').textContent = !this.field('#link-navigation').hidden?'':!standardPad()?'':net.mySeat==='ops'?'Gamepad · A assist · X repair':net.mySeat==='gunner'?'Gamepad · Left stick aim · RT fire':'';
        this.field('#link-latency').textContent = net.rttMs > 0 ? ' / Relay ' + Math.round(net.rttMs) + ' ms' : '';
      }
    }, 1000);
    window.setInterval(() => {
      if (!this.panel.open || !net.inRoom || net.isHost || document.hidden) return;
      this.stream();
      if (this.received && performance.now() - this.received > 2500) {
        this.field('#link-instruments').textContent = 'Waiting for flight data';
        this.field('#link-objective').textContent = '';
      }
    }, 34);
    if (params.get('crew') === '1') {
      this.field('#link-host').hidden = true;
      this.open();
      const code = params.get('code') ?? '';
      if (/^[a-z0-9]{4}$/i.test(code)) {
        this.code = normalizeRoomCode(code);
        this.field<HTMLInputElement>('#link-code').value = this.code;
        void this.connect(false);
      }
    } else if (hostMode) {
      document.title = 'Crew host · MAYDAY';
      this.field('#link-host').textContent = 'Start a new room';
      this.open();
      void this.connect(true);
    }
  }

  private async invite(code: string) {
    this.invitation = code;
    const qr = this.field<HTMLImageElement>('#link-qr');
    const address = this.field<HTMLSelectElement>('#link-address');
    const label = this.field('#link-url');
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

  private open() {
    this.render();
    this.panel.showModal();
  }

  private status(message: string) {
    this.field('#link-status').textContent = message;
  }

  private async connect(host: boolean) {
    if (this.busy) return;
    this.busy = true;
    this.status('Connecting…');
    try {
      if (host) {
        this.code = '';
        this.savedSeat = undefined;
      }
      const seat = this.savedSeat;
      const room = host ? await net.hostRoom('Pilot', 'multi_crew') : await net.joinRoom(this.code, 'Crew');
      if (!room) {
        this.field('#link-retry').hidden = !this.code;
        if (!net.isConnected) this.status(hostedRelay() ? 'Crew server unavailable. Check your connection and retry.' : 'Relay unavailable. Start the laptop relay on port 5174 and check your Wi-Fi.');
        else if (this.field('#link-status').textContent === 'Connecting…') this.status('Room unavailable. Check the code.');
        return;
      }
      if (!host && !this.panel.open) {
        net.leaveRoom();
        return;
      }
      if (!host && seat && (seat === 'wingman' || !room.seats[seat])) await net.claimSeat(seat);
      this.render();
    } finally {
      this.busy = false;
    }
  }

  private render() {
    const room = net.room;
    this.toggle.textContent = room ? 'Crew · ' + room.code : 'Crew link';
    this.field('#link-start').hidden = !!room;
    this.field('#link-room').hidden = !room;
    this.field('#link-retry').hidden = !this.code;
    this.status('');
    if (!room) {
      this.invitation = '';
      this.field('#link-sortie').textContent = '';
      this.field('#link-navigation').hidden = true;
      this.field('#link-remote').classList.remove('navigating');
      this.received = 0;
      this.field('#link-instruments').textContent = 'Waiting for the pilot';
      this.field('#link-objective').textContent = '';
      return;
    }
    this.field('#link-room-code').textContent = room.code;
    if (net.isHost && this.invitation !== room.code) void this.invite(room.code);
    this.field('#link-lock').textContent = room.locked ? 'Unlock room' : 'Lock room';
    this.field('#link-invite').hidden = room.locked;
    this.field('#link-locked').hidden = !room.locked;
    this.field('#link-host-help').hidden = !net.isHost;
    this.field('#link-remote').hidden = net.isHost;
    const count = room.players.filter(p => p.seat === 'wingman').length;
    this.field('#link-roster').textContent = ['Pilot', room.seats.gunner && 'Gunner', room.seats.ops && 'Operations',
      count && (count === 1 ? '1 wingman' : count + ' wingmen')].filter(Boolean).join('  ·  ');
    this.field('#link-remote').classList.toggle('wingman', net.mySeat === 'wingman');
    for (const role of ['gunner', 'ops', 'wingman'] as const) {
      const current = net.mySeat === role;
      const button = this.field<HTMLButtonElement>('[data-station="' + role + '"]');
      button.disabled = role !== 'wingman' && !!room.seats[role] && !current;
      button.setAttribute('aria-pressed', String(current));
      this.field('#link-' + role).hidden = !current;
      if (current) this.savedSeat = role;
    }
    if (!net.isHost && net.mySeat === 'none') this.status(this.controllerOnly
      ? 'Both seats are occupied. Wait for a seat to open.'
      : 'Both crew seats are occupied. Select Wingman to fly alongside the pilot.');
  }

  private bindTouches() {
    const pad = this.field('#link-pad');
    const aim = (event: PointerEvent) => {
      if (!pad.hasPointerCapture(event.pointerId)) return;
      const rect = pad.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
      this.aim = { aimX: 2*x-1, aimY: 1-2*y };
      this.field('#link-pad i').style.left = x*100 + '%';
      this.field('#link-pad i').style.top = y*100 + '%';
      this.stream();
    };
    pad.onpointerdown = event => {
      pad.setPointerCapture(event.pointerId);
      aim(event);
    };
    pad.onpointermove = aim;
    for (const button of this.panel.querySelectorAll<HTMLButtonElement>('[data-action]')) {
      button.onpointerdown = event => {
        button.setPointerCapture(event.pointerId);
        this.held.set(event.pointerId, button.dataset.action!);
        this.stream();
      };
      button.onlostpointercapture = button.onpointerup = button.onpointercancel = event => {
        this.held.delete(event.pointerId);
        this.stream();
      };
    }
    this.panel.oncontextmenu = event => event.preventDefault();
    window.addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => this.release());
  }

  private release() {
    this.held.clear();
    this.stream();
  }

  private stream() {
    if (!net.inRoom || net.isHost || net.mySeat === 'wingman') return;
    const keys = [...this.held.values()];
    const pad=this.panel.open && document.hasFocus() && this.field('#link-navigation').hidden && standardPad();
    if(pad){
      if(net.mySeat==='gunner'){
        const x=pad.axes[0]??0,y=pad.axes[1]??0;
        if(Math.hypot(x,y)>.12){
          const limit=(n:number)=>Math.max(-1,Math.min(1,n));
          this.aim={aimX:limit(this.aim.aimX+x*.052),aimY:limit(this.aim.aimY-y*.052)};
          this.field('#link-pad i').style.left=(this.aim.aimX+1)*50+'%';
          this.field('#link-pad i').style.top=(1-this.aim.aimY)*50+'%';
        }
        if(pad.buttons[7]?.pressed)keys.push('fire');
      } else if(net.mySeat==='ops'){
        if(pad.buttons[0]?.pressed)keys.push('interact');
        if(pad.buttons[2]?.pressed)keys.push('repair');
      }
    }
    net.sendRemoteInput({
      gunner: { ...this.aim, fire: keys.includes('fire'), altFire: false },
      ops: { interact: keys.includes('interact'), repair: keys.includes('repair'), flare: false },
    });
  }

  public update(snap: HudSnapshot) {
    if (!net.isHost || performance.now() < this.nextUpdate) return;
    this.nextUpdate = performance.now() + 200;
    const target = snap.objectives.filter(o => !o.completed && (o.type !== 'extract' || snap.extractionReady))
      .sort((a, b) => a.distance - b.distance)[0];
    const goal = snap.missionState !== 'playing' ? snap.missionState.toUpperCase()
      : snap.airfield ? snap.airfield.model + ' / ' + snap.airfield.clock + ' / ' + snap.airfield.hint
      : snap.gate ? 'Gate ' + snap.gate.number + ' / ' + snap.gate.total + ' / ' + Math.round(snap.gate.distance) + ' m'
      : target ? target.label + ' · ' + Math.round(target.distance) + ' m · ' + Math.round(target.progress*100) + '%'
      : snap.totalEnemies ? 'Aircraft and vessels remaining · ' + (snap.totalEnemies - snap.enemiesDestroyed) : 'Free flight';
    const flight = Math.round(snap.speedKnots) + ' kt   /   ' + Math.round(snap.altitudeMeters) + ' m   /   Hull ' + Math.round(100*snap.hullRatio) + '%';
    const sortie = snap.airfield ? 'Tasman Bay' : snap.sortie === 'dogfight' ? 'Dogfight'
      : snap.sortie === 'free' ? 'Free Flight' : snap.sortie === 'circuit' ? 'Lagoon Circuit'
      : snap.rescueRun ? 'Rescue' : 'Custom Mission';
    this.field('#link-sortie').textContent = 'Lead flight · ' + sortie;
    net.sendGameEvent('instruments', { flight, goal, sortie, navigation:!!snap.airfield });
  }
}
