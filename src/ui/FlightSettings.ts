import {viewport} from './Viewport';
import {modes,views,pads,touchDevice,type PilotMode,type StartView} from '../input/Devices';
import {pilotPad} from '../input/ActionLabels.ts';
import {identifyController} from '../input/ControllerDrivers.ts';
import {defaultGraphics, presets as graphicsPresets, readGraphics, type Graphics} from '../graphics/Graphics';
﻿import './flight-settings.css';
import type { CameraMode, Conditions, SeatConfig } from '../types';
import {CONTROL_BINDINGS_EVENT,loadControlBindings} from '../input/ControlBindings';
import {briefingKeys,controllerHints,flightKeys} from './ControlHints';
import {openControlRemapper} from './ControlRemapper';
import {editTouchLayout} from '../input/TouchEditor';
import {engineSettings,setEngineSettings} from '../game/EngineControls';

const key = 'mayday.flightSettings.v1';
const defaults: Conditions = { hour: 16.5, timeRate: 1, windSpeed: 10, windFrom: 68, weather: 'golden_clear' };
const rates = [0, 1, 10, 60, 300, 900];
const presets = ['golden_clear', 'dynamic', 'tropical_squall'];
const mapSides = ['left', 'right', 'off'] as const;
type MapSide = typeof mapSides[number];

type Assistance = 'mission' | 'ai' | 'manual';
const assistance: Record<'gunner'|'ops',Assistance> = {gunner:'mission',ops:'mission'};
function readAssistance(value:unknown):Assistance {
  return value==='ai' || value==='manual' ? value : 'mission';
}

// Leave the mission roster intact so the pilot can return to its original bindings.
export function localSeat(seat:SeatConfig):SeatConfig {
  if(seat.role==='pilot') return seat;
  const mode=assistance[seat.role];
  if(mode==='ai' && seat.control!=='ai')return {...seat,control:'ai',label:'AI'};
  if(mode==='manual' && seat.control==='ai'){
    return {...seat,control:'keyboard',label:seat.role==='gunner'?'MOUSE':'KB'};
  }
  return seat;
}

function inRange(n: unknown, low: number, high: number): n is number {
  return typeof n === 'number' && n >= low && n <= high;
}

function valid(c?: Conditions): c is Conditions {
  return !!c && inRange(c.hour, 0, 23.99999) && rates.includes(c.timeRate)
    && inRange(c.windSpeed, 0, 50) && inRange(c.windFrom, 0, 359) && presets.includes(c.weather);
}

export class FlightSettings {
  public conditions?: Conditions;
  private panel = document.createElement('dialog');
  public controls:PilotMode='auto';
  public fighterPullLimiter = true;
  public bombLead = true;
  public gameAudio = true;
  public gameVolume = 100;
  public previewAudio?:(enabled:boolean, volume:number)=>void;

  // The HUD button and mute binding share the saved switch. Ignore form previews.
  public syncGameAudio(enabled:boolean){
    if(this.panel.open || this.gameAudio===enabled)return;
    this.gameAudio=enabled;
    try{
      const saved=JSON.parse(localStorage.getItem(key)??'{}');
      localStorage.setItem(key,JSON.stringify({...saved,gameAudio:enabled}));
    }catch{ /* Session only. */ }
  }

  public lobbyMusic = true;
  public battleMusic = true;
  public radioChatter = true;
  public applied=false;
  public liveView?:CameraMode;
  public appliedView?:StartView;
  public shortcutEnabled=true;
  private keyboardHint='';
  public view:StartView='chase';
  public graphics = defaultGraphics();
  private photoMessage='';
  private weatherChanged = false;
  private pitchChanged = false;
  private coolingChanged = false;
  private scale = 100;
  private side: MapSide = 'right';

  private static instance?:FlightSettings;
  static shared(apply?:(c:Conditions)=>void){
    const panel=FlightSettings.instance??=new FlightSettings(()=>{});
    if(apply)panel.onApply=apply;
    return panel;
  }

  constructor(private onApply: (c: Conditions) => void) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
      if(modes.includes(saved.controls))this.controls=saved.controls;
      this.gameAudio = saved.gameAudio !== false;
      if(inRange(saved.gameVolume,0,100))this.gameVolume=saved.gameVolume;
      this.lobbyMusic = saved.lobbyMusic !== false;
      this.battleMusic = saved.battleMusic !== false;
      this.radioChatter = saved.radioChatter !== false;
      this.fighterPullLimiter = saved.fighterPullLimiter !== false;
      this.bombLead = saved.bombLead !== false;
      setEngineSettings(saved.engineControls);
      if(views.includes(saved.view))this.view=saved.view;
      assistance.gunner=readAssistance(saved.assistance?.gunner);
      assistance.ops=readAssistance(saved.assistance?.ops);
      if (saved.graphics) this.graphics = readGraphics(saved.graphics);
      else if(saved.resolution==='full') this.graphics=readGraphics({resolution:'full'});
      if (valid(saved.conditions)) this.conditions = saved.conditions;
      if (inRange(saved.scale, 70, 135)) this.scale = saved.scale;
      if (mapSides.includes(saved.side)) this.side = saved.side;
    } catch { /* Browser storage is optional. */ }
    this.display();

    const button = document.createElement('button');
    button.id = 'flight-settings-open';
    const refreshShortcuts=()=>{
      this.shortcutEnabled=!Object.values(loadControlBindings().keys).includes('KeyO');
      button.textContent=this.shortcutEnabled?'Settings [O]':'Settings';
      const keyFor=briefingKeys();
      const leverHint=this.panel.querySelector('#fs-engine-keys');
      if(leverHint)leverHint.textContent=this.engineKeyHint(keyFor);
      this.keyboardHint=`${keyFor('pitchDown')}/${keyFor('pitchUp')} pitch · ${keyFor('rollLeft')}/${keyFor('rollRight')} roll · ${keyFor('yawLeft')}/${keyFor('yawRight')} rudder · ${keyFor('throttleUp')}/${keyFor('throttleDown')} power · ${keyFor('camera')} camera.`;
    };
    refreshShortcuts();
    window.addEventListener(CONTROL_BINDINGS_EVENT,refreshShortcuts);
    button.setAttribute('aria-haspopup', 'dialog');
    button.onclick = () => this.open();

    const panel = this.panel;
    panel.id = 'flight-settings';
    panel.setAttribute('aria-labelledby', 'flight-settings-title');
    panel.innerHTML = `
      <form>
        <header>
          <h2 id="flight-settings-title">Flight settings</h2>
          <button type="button" id="fs-audio" aria-controls="fs-sound">Audio</button>
          <button type="button" id="fs-close" aria-label="Cancel changes">&times;</button>
        </header>
        <fieldset id="fs-pilot">
          <legend>Pilot</legend>
          <button type="button" id="fs-bindings" aria-haspopup="dialog" aria-controls="control-remapper">
            Controls &amp; key bindings
          </button>
          <button type="button" id="fs-touch-layout" aria-haspopup="dialog">
            Touch layout
          </button>
          <p id="fs-touch-status" role="status" hidden></p>
          <div class="fs-pair">
            <label>Controls
              <select name="controls">
                <option value="auto">Automatic</option><option value="touch">Touch</option>
                <option value="gamepad">Xbox / gamepad</option><option value="keyboard">Keyboard</option>
              </select>
            </label>
            <label>Camera
              <select name="view">
                <option value="keep" hidden>Keep current camera</option>
                <option value="chase">Chase · level</option>
                <option value="locked">Chase · bank with plane</option>
                <option value="fpv">Cockpit</option>
              </select>
            </label>
          </div>
          <p id="fs-pad" role="status"></p>
          <label class="fs-toggle">
            <input type="checkbox" name="fighterPullLimiter" aria-describedby="fs-pull-hint">
            Fighter pitch assist
          </label>
          <p id="fs-pull-hint">Eases hard pulls and pushes near a stall. Switch off for manual pitch control. You can still stall at low speed.</p>
          <p>For a sustained climb, start at cruise speed with gear and flaps up. Use full power, centre the stick and try two steps of nose-up trim. Ease the nose down if speed keeps falling.</p>
        </fieldset>
        <fieldset id="fs-engine">
          <legend>Engine controls</legend>
          <label>Propeller and cooling
            <select name="engineMode" aria-controls="fs-engine-manual" aria-describedby="fs-engine-note">
              <option value="auto">Automatic</option>
              <option value="manual">Manual</option>
            </select>
          </label>
          <div id="fs-engine-manual" hidden>
            <label for="fs-prop">Fine pitch <output id="fs-prop-value" for="fs-prop"></output></label>
            <input id="fs-prop" name="propFine" type="range" min="0" max="100" step="5" aria-describedby="fs-prop-hint">
            <p id="fs-prop-hint">Raise for takeoff and climb. Lower for a coarser pitch in cruise.</p>
            <label for="fs-cooling">Cooling open <output id="fs-cooling-value" for="fs-cooling"></output></label>
            <input id="fs-cooling" name="cooling" type="range" min="0" max="100" step="5" aria-describedby="fs-cooling-hint">
            <p id="fs-cooling-hint">Open further to reduce heat. Extra drag costs speed.</p>
          </div>
          <p id="fs-engine-keys"></p>
          <p id="fs-engine-note">Set shortcuts in Controls &amp; key bindings. Timed circuits always use automatic engine controls.</p>
        </fieldset>
        <fieldset id="fs-crew">
          <legend>My aircraft · crew assistance</legend>
          <div class="fs-pair">
            <label>Gunner
              <select name="gunner">
                <option value="mission">Mission default</option>
                <option value="ai">AI on</option>
                <option value="manual">AI off · manual</option>
              </select>
            </label>
            <label>Operations
              <select name="ops">
                <option value="mission">Mission default</option>
                <option value="ai">AI on</option>
                <option value="manual">AI off · manual</option>
              </select>
            </label>
          </div>
          <p>Connected crew take priority. When they leave, these settings resume. With AI off, use your assigned controls or the mouse to fire, F to assist and R to repair.</p>
        </fieldset>
        <fieldset id="fs-sound">
          <legend>Audio</legend>
          <label class="fs-toggle"><input type="checkbox" name="gameAudio"> Game audio <output id="fs-audio-state"></output></label>
          <label>Master volume <output id="fs-volume"></output>
            <input type="range" name="gameVolume" min="0" max="100" step="1">
          </label>
          <label class="fs-toggle"><input type="checkbox" name="lobbyMusic"> Lobby music</label>
          <label class="fs-toggle"><input type="checkbox" name="battleMusic"> Dogfight music</label>
          <label class="fs-toggle"><input type="checkbox" name="radioChatter" aria-describedby="fs-radio-help"> Pilot radio chatter</label>
          <p id="fs-radio-help">Pilot calls and squadron replies pause during crew voice chat.</p>
        </fieldset>
        <fieldset id="fs-graphics">
          <legend>Rendering</legend>
          <label>Graphics preset
            <select name="preset">
              <option value="mobile">Mobile · low latency</option>
              <option value="balanced">Balanced</option>
              <option value="high">High detail</option>
              <option value="custom">Custom</option>
            </select>
          </label>
          <div class="fs-pair">
            <label>3D resolution
              <select name="resolution"><option value="auto">Adaptive · 60 fps</option><option value="full">Fixed</option></select>
            </label>
            <label>Render scale limit
              <select name="detail"><option value="0.65">65%</option><option value="0.85">85%</option><option value="1">100%</option><option value="1.25">125%</option><option value="1.75">175%</option></select>
            </label>
            <label>Dynamic shadows
              <select name="shadows"><option value="on">On</option><option value="off">Off</option></select>
            </label>
            <label>Post-processing
              <select name="effects"><option value="bloom">Color + bloom</option><option value="grade">Color only</option><option value="off">Off</option></select>
            </label>
          </div>
          <p id="fs-preview"></p>
          <label>Detail effects
            <select name="detailFX" aria-describedby="fs-detail-help">
              <option value="off">Off</option>
              <option value="smaa">Smooth edges · SMAA</option>
              <option value="contact">SMAA + contact shadows</option>
            </select>
          </label>
          <p id="fs-detail-help"></p>
          <label>Photographic lighting
            <select name="photoSky" aria-describedby="fs-photo-help fs-photo-status">
              <option value="off">Off</option>
              <option value="on">On · Detailed lighting</option>
            </select>
          </label>
          <p id="fs-photo-help">Downloads an extra 24 MB on the first flight. The sky and weather still change in real time.</p>
          <p id="fs-photo-status" role="status" aria-atomic="true" hidden></p>
        </fieldset>
        <p hidden id="fs-lead-weather"></p>
        <fieldset id="fs-weather">
          <legend>Sky &amp; weather</legend>
          <div class="fs-pair">
            <label>Weather
              <select name="weather">
                <option value="golden_clear">Clear sky</option>
                <option value="dynamic">Random fronts</option>
                <option value="tropical_squall">Storm</option>
              </select>
            </label>
            <label>Time speed
              <select name="timeRate">
                <option value="0">Frozen</option><option value="1">Real time</option>
                <option value="10">10&times;</option><option value="60">60&times;</option>
                <option value="300">300&times;</option><option value="900">900&times;</option>
              </select>
            </label>
          </div>
          <label>Local time <output id="fs-clock"></output>
            <input type="range" name="minutes" min="0" max="1439">
          </label>
          <label>Wind speed <output id="fs-speed"></output>
            <input name="windSpeed" type="range" min="0" max="50">
          </label>
          <label>Wind from <output id="fs-bearing"></output>
            <input name="windFrom" type="range" min="0" max="359">
          </label>
        </fieldset>
        <fieldset>
          <legend>Flight display</legend>
          <div class="fs-pair">
            <label>HUD size <output id="fs-size"></output>
              <input type="range" name="scale" min="70" max="135" step="5">
            </label>
            <label>Map position
              <select name="side">
                <option value="right">Right</option><option value="left">Left</option><option value="off">Hidden</option>
              </select>
            </label>
          </div>
          <label class="fs-toggle">
            <input type="checkbox" name="bombLead" aria-describedby="fs-bomb-hint">
            Moving ship bomb guide
          </label>
          <p id="fs-bomb-hint">Match the ship’s predicted position (diamond) to the impact cross before releasing. The guide assumes sea level.</p>
        </fieldset>
        <p>Apply saves these conditions for future flights. Reset restores mission presets.</p>
        <footer>
          <button type="button" id="fs-reset">Reset</button>
          <button type="submit">Apply settings</button>
        </footer>
      </form>`;
    document.body.append(button, panel);
    const photo=panel.querySelector<HTMLSelectElement>('[name=photoSky]')!;
    window.addEventListener('mayday-photo-sky',event=>{
      const message=(event as CustomEvent<unknown>).detail;
      this.photoMessage=this.graphics.photoSky==='on' && typeof message==='string'?message.trim():'';
      this.photoStatus(photo.value==='on');
    });

    window.setInterval(()=>{if(panel.open)this.deviceHint();},500);
    panel.querySelector<HTMLButtonElement>('#fs-audio')!.onclick=()=>{
      panel.querySelector<HTMLInputElement>('[name=gameAudio]')!.focus({preventScroll:true});
      panel.querySelector('#fs-sound')!.scrollIntoView({block:'start'});
    };
    // Stack the bindings dialog over this form. Only closing Flight settings
    // restores flight input, and pending edits survive a remapping session.
    panel.querySelector<HTMLButtonElement>('#fs-bindings')!.onclick = openControlRemapper;
    const layout=panel.querySelector<HTMLButtonElement>('#fs-touch-layout')!;
    layout.onclick=()=>editTouchLayout(layout,message=>{
      const status=panel.querySelector<HTMLElement>('#fs-touch-status')!;
      status.textContent=message;
      status.hidden=false;
    });
    panel.onkeydown = e => e.stopPropagation();
    panel.onclose = () => window.dispatchEvent(new Event('settings-close'));
    panel.querySelector<HTMLButtonElement>('#fs-close')!.onclick = () => panel.close();
    panel.querySelector<HTMLButtonElement>('#fs-reset')!.onclick = () => {
      this.applied=true;
      this.conditions = undefined;
      this.side = 'right';
      this.appliedView=this.view='chase';
      this.liveView=undefined;
      this.controls='auto';
      setEngineSettings(undefined);
      this.fighterPullLimiter = true;
      this.bombLead = true;
      this.gameAudio = true;
      this.gameVolume = 100;
      this.lobbyMusic = true;
      this.battleMusic = true;
      this.radioChatter = true;
      assistance.gunner=assistance.ops='mission';
      this.graphics = defaultGraphics();
      this.photoMessage='';
      this.photoStatus(false);
      this.scale = 100;
      try { localStorage.removeItem(key); } catch { /* Use session only. */ }
      this.display();
      this.onApply({ ...defaults });
      panel.close();
    };

    const form = panel.querySelector('form')!;
    form.oninput = event => {
      const field=event.target as HTMLInputElement;
      if(field.name==='gameAudio' || field.name==='gameVolume'){
        const values=new FormData(form);
        this.previewAudio?.(values.has('gameAudio'),Number(values.get('gameVolume')));
      }
      if(field.closest('#fs-weather')) this.weatherChanged=true;
      if(field.name==='propFine') this.pitchChanged=true;
      if(field.name==='cooling') this.coolingChanged=true;
      if(field.name!=='photoSky' && field.name!=='detailFX' && field.closest('#fs-graphics')){
        if(field.name==='preset'){
          if(field.value!=='custom') for(const [key,value] of Object.entries(graphicsPresets[field.value as keyof typeof graphicsPresets])){
            (form.elements.namedItem(key) as HTMLSelectElement).value=value;
          }
        } else (form.elements.namedItem('preset') as HTMLSelectElement).value='custom';
      }
      this.readouts();
    };
    form.onsubmit = e => {
      this.applied=true;
      e.preventDefault();
      const values = new FormData(form);
      if(this.weatherChanged) this.conditions = {
        hour: Number(values.get('minutes')) / 60,
        timeRate: Number(values.get('timeRate')),
        windFrom: Number(values.get('windFrom')),
        windSpeed: Number(values.get('windSpeed')),
        weather: values.get('weather') as Conditions['weather'],
      };
      this.graphics = readGraphics(Object.fromEntries(values) as Partial<Graphics>);
      if(this.graphics.photoSky!=='on')this.photoMessage='';
      this.scale = Number(values.get('scale'));
      this.side = values.get('side') as MapSide;
      this.controls=values.get('controls') as PilotMode;
      // Live bindings can put a lever between the sliders' 5% stops.
      setEngineSettings({
        manual:values.get('engineMode')==='manual',
        pitch:this.pitchChanged?Number(values.get('propFine'))/100:engineSettings.pitch,
        cooling:this.coolingChanged?Number(values.get('cooling'))/100:engineSettings.cooling,
      });
      this.gameAudio = values.has('gameAudio');
      this.gameVolume = Number(values.get('gameVolume'));
      this.lobbyMusic = values.has('lobbyMusic');
      this.battleMusic = values.has('battleMusic');
      this.radioChatter = values.has('radioChatter');
      this.fighterPullLimiter = values.has('fighterPullLimiter');
      this.bombLead = values.has('bombLead');
      const camera=values.get('view');
      // Crew stations are temporary and cannot become another aircraft's launch view.
      this.appliedView=camera==='keep' ? undefined : camera as StartView;
      if(this.appliedView){
        this.view=this.appliedView;
        this.liveView=undefined; // A paused flight may reopen settings before another HUD update.
      }
      assistance.gunner=readAssistance(values.get('gunner'));
      assistance.ops=readAssistance(values.get('ops'));
      const { conditions, scale, side, graphics, controls, view, fighterPullLimiter, bombLead, gameAudio, gameVolume, lobbyMusic, battleMusic, radioChatter } = this;
      try { localStorage.setItem(key, JSON.stringify({ conditions, scale, side, graphics, controls, view, assistance, engineControls:engineSettings, fighterPullLimiter, bombLead, gameAudio, gameVolume, lobbyMusic, battleMusic, radioChatter })); } catch { /* Session only. */ }
      this.display();
      if(this.weatherChanged && conditions) this.onApply({ ...conditions });
      panel.close();
    };
  }

  public leadWeather(summary:string){
    this.panel.querySelector<HTMLElement>('#fs-weather')!.hidden=!!summary;
    const status=this.panel.querySelector<HTMLElement>('#fs-lead-weather')!;
    status.hidden=!summary;
    status.textContent=summary;
  }

  private engineKeyHint(keyFor:ReturnType<typeof briefingKeys>){
    return keyFor('propFiner')+' finer · '+keyFor('propCoarser')+' coarser · '+
      keyFor('coolingOpen')+' open · '+keyFor('coolingClose')+' close';
  }

  public open(): void {
    if (this.panel.open) return;
    this.panel.querySelector<HTMLElement>('#fs-touch-status')!.hidden=true;
    this.applied=false;
    this.weatherChanged=false;
    this.panel.querySelector('#fs-engine-keys')!.textContent=this.engineKeyHint(briefingKeys());
    this.pitchChanged=this.coolingChanged=false;
    const c = this.conditions ?? defaults;
    const keep=this.panel.querySelector<HTMLOptionElement>('[name=view] option[value=keep]')!;
    keep.hidden=this.liveView!=='blister_gunner' && this.liveView!=='winch_cam';
    keep.disabled=keep.hidden;
    if(!keep.hidden)keep.textContent=this.liveView==='blister_gunner'?'Keep blister view':'Keep winch view';
    const fields = {
      ...c, gameVolume:this.gameVolume, minutes: Math.round(c.hour * 60), scale: this.scale, side: this.side,
      controls:this.controls, view:keep.hidden ? this.liveView??this.view : 'keep', ...this.graphics, ...assistance,
      engineMode:engineSettings.manual?'manual':'auto',
      propFine:Math.round(engineSettings.pitch*100), cooling:Math.round(engineSettings.cooling*100),
    };
    const form = this.panel.querySelector('form')!;
    for (const name of ['gameAudio','lobbyMusic','battleMusic','radioChatter'] as const) {
      form.querySelector<HTMLInputElement>(`[name=${name}]`)!.checked = this[name];
    }
    form.querySelector<HTMLInputElement>('[name=fighterPullLimiter]')!.checked = this.fighterPullLimiter;
    form.querySelector<HTMLInputElement>('[name=bombLead]')!.checked = this.bombLead;
    for (const [name, value] of Object.entries(fields)) {
      const input = form.elements.namedItem(name);
      if (input instanceof HTMLInputElement || input instanceof HTMLSelectElement) input.value = String(value);
    }
    this.readouts();
    this.panel.showModal();
    window.dispatchEvent(new Event('settings-open'));
  }

  private display(): void {
    document.documentElement.dataset.mapSide = this.side;
    document.documentElement.style.setProperty('--flight-scale', String(this.scale / 100));
  }

  private deviceHint(){
    const choice=this.panel.querySelector<HTMLSelectElement>('[name=controls]')!.value as PilotMode;
    const devices=pads(),pad=pilotPad(devices);
    const name=pad && (identifyController(pad).isFlightHardware?identifyController(pad).shortName:pad.id.slice(0,38));
    const key=flightKeys(choice,undefined,false,devices);
    const engine=this.panel.querySelector('#fs-engine-keys')!;
    const lever=this.engineKeyHint(key);
    if(engine.textContent!==lever)engine.textContent=lever;
    const touch='Drag the stick to bank. Pull down to climb. Use + / − for power.';
    const keys=this.keyboardHint;
    const status=choice==='touch'?touch:choice==='keyboard'?keys:pad?
      'Connected · '+name+' · '+controllerHints(key):
      (touchDevice()?touch:keys)+' '+(!navigator.getGamepads?'Gamepads unavailable here. Try HTTPS or localhost.':'Pair a controller, then press a button to connect.');
    const label=this.panel.querySelector('#fs-pad')!;
    if(label.textContent!==status)label.textContent=status;
  }

  private photoStatus(enabled:boolean){
    const status=this.panel.querySelector<HTMLElement>('#fs-photo-status')!;
    const text=enabled?this.photoMessage:'';
    if(status.textContent!==text)status.textContent=text;
    status.hidden=!text;
  }

  private readouts(): void {
    this.deviceHint();
    const values = new FormData(this.panel.querySelector('form')!);
    this.photoStatus(values.get('photoSky')==='on');
    this.panel.querySelector('#fs-detail-help')!.textContent=
      (values.get('effects')==='off' && values.get('detailFX')!=='off'
        ? 'Inactive. Turn on post-processing to use these effects.'
        : 'Requires post-processing.')+' Effects may pause automatically if the frame rate drops.';
    this.panel.querySelector<HTMLElement>('#fs-engine-keys')!.hidden=touchDevice() || values.get('engineMode')!=='manual';
    this.panel.querySelector<HTMLElement>('#fs-engine-manual')!.hidden=values.get('engineMode')!=='manual';
    this.panel.querySelector('#fs-prop-value')!.textContent=values.get('propFine')+'%';
    this.panel.querySelector('#fs-cooling-value')!.textContent=values.get('cooling')+'%';
    const volume=Number(values.get('gameVolume'));
    this.panel.querySelector('#fs-volume')!.textContent=volume+'%';
    this.panel.querySelector('#fs-audio-state')!.textContent=!values.has('gameAudio')?'Muted':volume?'On':'Silent';
    const ratio=Math.min(devicePixelRatio,Number(values.get('detail')));
    this.panel.querySelector('#fs-preview')!.textContent =
      (values.get('resolution')==='auto'?'Up to ':'')+Math.floor(viewport.width*ratio)+' × '+Math.floor(viewport.height*ratio)+' px · HUD stays sharp'+
      (values.get('resolution')==='auto'?' · If frames slow down, bloom, shadows and post-processing may pause.':'');
    const minutes = Number(values.get('minutes'));
    const bearing = Number(values.get('windFrom'));
    const direction = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(bearing / 45) % 8];
    const pad = (n: number) => String(n).padStart(2, '0');
    this.panel.querySelector('#fs-clock')!.textContent = pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
    this.panel.querySelector('#fs-speed')!.textContent = values.get('windSpeed') + ' kt';
    this.panel.querySelector('#fs-bearing')!.textContent = String(bearing).padStart(3, '0') + '\u00b0 ' + direction;
    this.panel.querySelector('#fs-size')!.textContent = values.get('scale') + '%';
  }
}
