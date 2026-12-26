import {CONTROL_BINDINGS_EVENT,loadControlBindings} from '../input/ControlBindings';
import {standardPad} from '../input/Devices';
import {availableTalkButton,TALK_HOLD_MS,voicePad} from '../input/VoicePad';
import {multiplayer as net} from '../net/MultiplayerClient';
import type {RoomVoice} from '../net/RoomVoice';
import './voice-chat.css';

/** One radio follows the player between dispatch, the crew dialog and flight. */
export class VoiceChat {
  private root = document.createElement('section');
  private crew = document.querySelector<HTMLDialogElement>('#crew-link')!;
  private key = '';
  private pointer?: number;
  private padTalking=false;
  private padArmed=false;
  private pressTime?:number;
  private padBindings=loadControlBindings();
  private peerButtons = new Map<string,HTMLButtonElement>();

  private button(id:string) {
    return this.root.querySelector<HTMLButtonElement>('#voice-'+id)!;
  }

  constructor(private voice:RoomVoice) {
    this.root.id = 'voice-chat';
    this.root.setAttribute('aria-label','Room voice chat');
    this.root.innerHTML = `
      <button id="voice-toggle" aria-expanded="false" aria-controls="voice-panel">Voice</button>
      <button id="voice-hold" hidden aria-pressed="false" aria-label="Hold to talk" aria-keyshortcuts="Y">Hold Y</button>
      <div id="voice-panel" hidden>
        <div id="voice-status" role="status"></div>
        <div id="voice-input" hidden></div>
        <button id="voice-resume" hidden>Play crew audio</button>
        <div id="voice-privacy">Everyone in room voice can hear you when you transmit. Direct calls may reveal your IP address to other participants.</div>
        <button id="voice-enable" aria-describedby="voice-privacy">Join voice · Allow microphone</button>
        <div id="voice-routing" hidden>
          <div class="voice-channels" role="group" aria-label="Limit who hears you">
            <label><input type="checkbox" id="voice-team" aria-describedby="voice-audience">Team only</label>
            <label><input type="checkbox" id="voice-nearby" aria-describedby="voice-range voice-audience">Nearby</label>
          </div>
          <div id="voice-range">Nearby includes opponents within 1 km. You still hear room voice.</div>
          <div id="voice-audience" role="status"></div>
        </div>
        <button id="voice-open" hidden aria-pressed="false">Open mic</button>
        <button id="voice-retry" hidden>Reconnect voice</button>
        <button id="voice-leave" hidden>Leave voice</button>
        <div id="voice-peers"></div>
      </div>`;
    this.button('toggle').onclick = () => {
      if (voice.blocked && !this.panel.hidden) voice.resumePlayback();
      else this.expand(this.panel.hidden);
    };
    this.button('enable').onclick = () => void voice.enable();
    const team = this.root.querySelector<HTMLInputElement>('#voice-team')!;
    const nearby = this.root.querySelector<HTMLInputElement>('#voice-nearby')!;
    nearby.onchange = () => {
      const selected = nearby.checked;
      this.release();
      voice.setNearbyOnly(selected);
    };
    team.onchange = () => {
      const selected = team.checked;
      this.release();
      voice.setTeamOnly(selected);
    };
    this.button('leave').onclick = () => {
      this.release();
      voice.disable();
      this.button('enable').focus();
    };
    this.button('open').onclick = () => {
      this.release();
      if(voice.blocked)voice.resumePlayback();
      voice.setOpenMic(!voice.openMic);
    };
    this.button('retry').onclick = () => {
      this.release();
      voice.reconnect();
    };
    this.button('resume').onclick = () => voice.resumePlayback();
    const hold = this.button('hold');
    hold.oncontextmenu = e => e.preventDefault();
    hold.onpointerdown = e => {
      if (e.button !== 0 || this.pointer !== undefined) return;
      hold.setPointerCapture(e.pointerId);
      this.pointer = e.pointerId;
      if(voice.blocked)voice.resumePlayback();
      voice.setTalking(true);
    };
    hold.onpointerup = hold.onpointercancel = hold.onlostpointercapture = e => {
      if (this.pointer !== e.pointerId) return;
      this.pointer = undefined;
      if (!this.key && !this.padTalking) voice.setTalking(false);
    };
    // Crew controls consume keyboard events, so listen before the dialog.
    window.addEventListener('keydown', e => {
      if (!voice.enabled || !voice.canTransmit || voice.openMic || this.key || e.repeat || e.ctrlKey || e.metaKey || e.altKey ||
          !(e.target instanceof Element) || (e.target !== team && e.target !== nearby && e.target.closest('input,textarea,select,[contenteditable]')) ||
          document.querySelector('dialog[open]:not(#crew-link)')) return;
      if (e.code === 'KeyY') {
        if (Object.values(loadControlBindings().keys).includes('KeyY')) return;
      } else if (e.target !== hold || !['Space','Enter'].includes(e.code)) return;
      e.preventDefault();
      e.stopPropagation();
      this.key = e.code;
      if(voice.blocked)voice.resumePlayback();
      voice.setTalking(true);
    }, true);
    window.addEventListener('keyup', e => {
      if (e.code !== this.key) return;
      this.key = '';
      if (this.pointer === undefined && !this.padTalking) voice.setTalking(false);
    }, true);
    window.addEventListener('blur', () => this.release());
    window.addEventListener(CONTROL_BINDINGS_EVENT,()=>{
      this.padBindings=loadControlBindings();
      this.release();
      this.pollPad();
    });
    window.setInterval(()=>this.pollPad(),32);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.release();
    });
    document.addEventListener('pointerdown', e => {
      // The in-dialog panel occupies space. Collapsing on pointerdown would
      // move the crew controls out from under the player's finger.
      if (!this.crew.open && !this.panel.hidden && !this.root.contains(e.target as Node)) this.expand(false);
    }, true);
    new MutationObserver(() => this.mount()).observe(this.crew, {attributeFilter:['open','class']});
    net.on('room', () => this.render());
    net.on('status', () => this.render());
    voice.onChange = () => this.render();
    this.mount();
    this.render();
  }

  private get panel() { return this.root.querySelector<HTMLElement>('#voice-panel')!; }

  private expand(open:boolean) {
    if(open && this.voice.blocked)this.voice.resumePlayback();
    this.panel.hidden = !open;
    this.button('toggle').setAttribute('aria-expanded',String(open));
  }

  private release() {
    const held = this.key || this.pointer !== undefined || this.padTalking;
    this.padTalking=this.padArmed=false;
    this.pressTime=undefined;
    voicePad.consumed=true;
    this.key = '';
    this.pointer = undefined;
    if (held) this.voice.setTalking(false);
  }

  private pollPad(){
    const v=this.voice;
    const pad=v.canTransmit && !v.openMic && !document.hidden && document.hasFocus() ? standardPad() : undefined;
    const index=pad && availableTalkButton(pad,this.padBindings) ? pad.index : -1;
    if(index!==voicePad.index){
      voicePad.index=index;
      this.padArmed=false;
      this.render();
    }
    const down=index>=0 && !!pad?.buttons[11]?.pressed;
    if(!down || document.querySelector('dialog[open]:not(#crew-link)')){
      this.padArmed=index>=0 && !down;
      this.pressTime=undefined;
      if(this.padTalking){
        this.padTalking=false;
        if(!this.key && this.pointer===undefined)v.setTalking(false);
      }
      return;
    }
    if(!this.padArmed || this.padTalking)return;
    if(this.pressTime===undefined){
      this.pressTime=performance.now();
      voicePad.consumed=false;
    }
    if(performance.now()-this.pressTime>=TALK_HOLD_MS){
      voicePad.consumed=this.padTalking=true;
      if(v.blocked)v.resumePlayback();
      v.setTalking(true);
    }
  }

  private mount() {
    const target = !this.crew.open ? document.body : this.crew.classList.contains('viewing')
      ? this.crew.querySelector<HTMLElement>('#link-tools')! : this.crew;
    if (this.root.parentElement === target) return;
    this.release();
    this.expand(false);
    if (target === this.crew) this.crew.querySelector('header')!.after(this.root);
    else target.append(this.root);
  }

  private render() {
    const v = this.voice;
    this.root.hidden = !net.inRoom;
    if (!net.inRoom) this.expand(false);
    const peers = this.root.querySelector<HTMLElement>('#voice-peers')!;
    for (const [id,button] of this.peerButtons) {
      if (v.enabled && v.peers.has(id)) continue;
      button.remove();
      this.peerButtons.delete(id);
    }
    let connected = 0, allies = 0, nearbyCount = 0, failed = 0, speaking = '';
    if (v.enabled) for (const [id,peer] of v.peers) {
      let button = this.peerButtons.get(id);
      if (!button) {
        button = document.createElement('button');
        button.onclick = () => v.setMuted(id,!v.isMuted(id));
        this.peerButtons.set(id,button);
        peers.append(button);
      }
      const name = net.players.find(p=>p.id===id)?.name || 'Crew';
      const muted = v.isMuted(id);
      const ally = v.teammate(id);
      const inRange = peer.state === 'connected' && v.nearbyAvailable && v.nearby(id);
      if (peer.state === 'connected') {
        connected++;
        if (ally) allies++;
        if (inRange) nearbyCount++;
      }
      if(peer.state==='failed')failed++;
      if (peer.speaking && !muted) speaking ||= name;
      const state = muted ? 'Muted' : peer.speaking ? 'Speaking' : peer.state;
      button.setAttribute('aria-pressed',String(muted));
      button.setAttribute('aria-label','Mute '+name);
      button.textContent = name+(ally?' · Ally':'')+(v.nearbyOnly && inRange?' · Nearby':'')+' · '+state+' · '+(muted?'Unmute':'Mute');
    }
    const live = v.enabled && v.canTransmit && (v.openMic || v.talking);
    const team = v.enabled && v.teamOnly;
    const nearby = v.enabled && v.nearbyOnly;
    this.root.querySelector<HTMLElement>('#voice-routing')!.hidden = !v.enabled;
    const teamBox = this.root.querySelector<HTMLInputElement>('#voice-team')!;
    teamBox.checked = team;
    teamBox.parentElement!.hidden = !v.teamAvailable && !team;
    this.root.querySelector<HTMLInputElement>('#voice-nearby')!.checked = nearby;
    const audience = this.root.querySelector<HTMLElement>('#voice-audience')!;
    const route = nearby ?
      !v.nearbyAvailable ? 'Nearby unavailable. Waiting for a live match position. Uncheck for room voice.' :
      'Nearby · '+nearbyCount+' connected in range. Uncheck for room voice.' :
      !team ? 'Everyone in room voice can hear you.' :
      !v.teamAvailable ? 'Team unavailable. Uncheck to talk to the room.' :
      !allies ? 'No teammates connected. You still hear room voice.' :
      'Only teammates hear you. You still hear room voice.';
    if (audience.textContent !== route) audience.textContent = route;
    this.root.classList.toggle('live',live);
    this.root.classList.toggle('receiving',!!speaking);
    this.button('toggle').textContent = v.blocked && !live ? 'Play audio' : failed && !connected && !live ? 'Retry !' :
      nearby ? (!v.nearbyAvailable?'Near off':live?'Near live':'Near · '+nearbyCount) :
      team ? (!v.canTransmit?'Team off':live?'Team live':'Team · '+allies) :
      live ? (v.openMic?'Mic on':'Talking') :
      v.error || v.blocked ? 'Voice !' : v.enabled ? speaking || 'Voice · '+connected : 'Voice';
    this.button('hold').hidden = !v.enabled || v.openMic;
    this.button('hold').disabled = !v.canTransmit;
    this.button('hold').setAttribute('aria-pressed',String(v.talking));
    this.button('enable').hidden = v.enabled || v.pending;
    this.root.querySelector<HTMLElement>('#voice-privacy')!.hidden = v.enabled || v.pending;
    this.button('leave').hidden = !v.enabled && !v.pending;
    this.button('open').hidden = !v.enabled;
    this.button('open').disabled = !v.canTransmit && !v.openMic;
    this.button('open').setAttribute('aria-pressed',String(v.openMic));
    this.button('resume').hidden = !v.blocked;
    const input=this.root.querySelector<HTMLElement>('#voice-input')!;
    input.hidden=v.inputSignal===undefined;
    const level=v.inputSignal ? 'Mic signal detected' : 'No mic signal yet. Speak or check your input device.';
    if(input.textContent!==level)input.textContent=level;
    const status = this.root.querySelector<HTMLElement>('#voice-status')!;
    this.button('retry').hidden = !v.enabled || !v.peers.size;
    const hold = this.button('hold');
    const keyboard = v.enabled && !matchMedia('(pointer:coarse)').matches && !Object.values(loadControlBindings().keys).includes('KeyY');
    const pad=voicePad.index>=0;
    const label = pad ? 'Hold R3' : keyboard ? 'Hold Y' : 'Hold mic';
    if(hold.textContent!==label)hold.textContent=label;
    if(keyboard)hold.setAttribute('aria-keyshortcuts','Y');
    else hold.removeAttribute('aria-keyshortcuts');
    const mode = !v.canTransmit ? 'Mic paused' : v.openMic ? 'Open mic is live' : v.talking ? 'Transmitting' :
      keyboard ? 'Mic off. Hold Y or hold the talk button.' : 'Mic off. Press and hold the mic button or choose Open mic.';
    const issue = v.blocked ? 'Playback blocked. Tap Play crew audio.' :
      failed ? 'Voice connection failed. Reconnect or try another network.' :
      !v.peers.size ? 'Waiting for others to join Voice and allow microphone access.' :
      !connected ? 'Connecting to room voice…' : '';
    const message = v.error || (v.pending ? 'Waiting for microphone permission' : !v.enabled ?
      'Both players must join voice. Your mic starts muted.' :
      [connected+' connected',issue,mode,pad?'Hold the right stick button (R3) to talk. Tap for landing gear.':''].filter(Boolean).join(' · '));
    if (status.textContent !== message) status.textContent = message;
  }
}
