import './crew-link.css';
import { landmarks } from '../world/landmarks';
import { multiplayer as net } from '../net/MultiplayerClient';
import { normalizeRoomCode } from '../net/MultiplayerProtocol';
import type { HudSnapshot } from '../types';

type Station = 'gunner' | 'ops';

export class CrewLink {
  private panel = document.createElement('dialog');
  private toggle = document.createElement('button');
  private field = <T extends HTMLElement = HTMLElement>(selector: string) => this.panel.querySelector<T>(selector)!;
  private nextUpdate = 0;
  private received = 0;
  private code = '';
  private savedSeat?: Station;
  private busy = false;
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
        <p>Keep the game on the laptop. Connect phones or tablets to the same Wi-Fi and open the laptop’s Network URL from Vite, with <b>?crew=1</b> at the end.</p>
        <button id="link-host">Host crew on this laptop</button>
        <form><label>Room code<input id="link-code" maxlength="4" required pattern="[A-Za-z0-9]{4}" autocomplete="off" autocapitalize="characters" placeholder="ABCD"></label>
          <button id="link-join">Join crew</button></form>
        <button id="link-retry" hidden>Reconnect</button>
        <small>For a new session run <b>npm run build</b> then <b>npm run lan</b> on the laptop. Use a trusted network. The room ends when the host leaves.</small>
      </section>
      <section id="link-room" hidden>
        <div class="link-band"><span>ROOM <b id="link-room-code"></b></span><button id="link-leave">Leave</button></div>
        <p id="link-roster"></p>
        <div id="link-host-help">
          <p>Share the code and open the controller link on your crew?s devices. They can join during flight. Keep this tab open.</p>
          <p id="link-url"></p><button id="link-back">Return to cockpit menu</button>
        </div>
        <div id="link-remote">
          <div class="link-grid"><button data-station="gunner">Gunner</button><button data-station="ops">Operations</button></div>
          <p id="link-instruments">Waiting for the pilot</p>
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
    this.field('#link-close').onclick = this.field('#link-back').onclick = () => this.panel.close();
    this.panel.onclose = () => {
      this.release();
      if (net.inRoom && !net.isHost) net.leaveRoom();
      this.render();
    };
    this.panel.onkeydown = event => event.stopPropagation();
    this.field('#link-host').onclick = () => void this.connect(true);
    this.field('form').onsubmit = event => {
      event.preventDefault();
      this.code = normalizeRoomCode(this.field<HTMLInputElement>('#link-code').value);
      this.savedSeat = undefined;
      void this.connect(false);
    };
    this.field('#link-retry').onclick = () => void this.connect(false);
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
      if (!this.panel.open || !net.inRoom || net.isHost || document.hidden) return;
      this.stream();
      if (this.received && performance.now() - this.received > 2500) {
        this.field('#link-instruments').textContent = 'Waiting for flight data';
        this.field('#link-objective').textContent = '';
      }
    }, 34);
    if (new URLSearchParams(location.search).get('crew') === '1') {
      this.field('#link-host').hidden = true;
      this.open();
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
        if (!net.isConnected) this.status('Relay unavailable. Start the laptop relay on port 5174 and check your Wi-Fi.');
        else if (this.field('#link-status').textContent === 'Connecting…') this.status('Room unavailable. Check the code.');
        return;
      }
      if (!host && !this.panel.open) {
        net.leaveRoom();
        return;
      }
      if (!host && seat && !room.seats[seat]) await net.claimSeat(seat);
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
      this.received = 0;
      this.field('#link-instruments').textContent = 'Waiting for the pilot';
      this.field('#link-objective').textContent = '';
      return;
    }
    this.field('#link-room-code').textContent = room.code;
    this.field('#link-url').textContent = ['localhost','127.0.0.1'].includes(location.hostname)
      ? 'Use the Network address printed by the host, followed by /?crew=1'
      : location.origin + '/?crew=1';
    this.field('#link-host-help').hidden = !net.isHost;
    this.field('#link-remote').hidden = net.isHost;
    this.field('#link-roster').textContent = ['Pilot', room.seats.gunner && 'Gunner', room.seats.ops && 'Operations'].filter(Boolean).join('  ·  ');
    for (const role of ['gunner', 'ops'] as const) {
      const current = net.mySeat === role;
      const button = this.field<HTMLButtonElement>('[data-station="' + role + '"]');
      button.disabled = !!room.seats[role] && !current;
      button.setAttribute('aria-pressed', String(current));
      this.field('#link-' + role).hidden = !current;
      if (current) this.savedSeat = role;
    }
    if (!net.isHost && net.mySeat === 'none') this.status('Both seats are occupied. Wait for a seat to open.');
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
    if (!net.inRoom || net.isHost) return;
    const keys = [...this.held.values()];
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
    net.sendGameEvent('instruments', { flight, goal, navigation:!!snap.airfield });
  }
}
