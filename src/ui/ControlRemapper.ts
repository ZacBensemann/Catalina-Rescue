import './control-remapper.css';
import {
  ACTION_META,
  AXIS_META,
  buttonConflicts,
  detectMovedAxis,
  detectNewButtonPress,
  deviceKeyForGamepad,
  formatKeyCode,
  getEffectiveKey,
  loadControlBindings,
  resetControlBindings,
  saveControlBindings,
  snapshotGamepadState,
  type AxisAction,
  type ButtonAction,
  type ControlBindingsState,
  type ControllerButtonBinding,
  type GamepadCaptureSnapshot,
  type KeyAction,
} from '../input/ControlBindings';
import { identifyController } from '../input/ControllerDrivers';
import { JoystickMonitor } from './JoystickMonitor';
import { pads as availablePads } from '../input/Devices';
import {buttonLabel as deviceButton} from '../input/ActionLabels.ts';

type CaptureMode =
  | { kind: 'axis'; action: AxisAction; baseline: GamepadCaptureSnapshot }
  | { kind: 'button'; combo?: boolean; first?: {deviceKey:string;buttonIndex:number;index:number;name:string};
      review?:{binding:ControllerButtonBinding;conflicts:ButtonAction[]}; retry?:boolean;
      action: ButtonAction; baseline: GamepadCaptureSnapshot }
  | { kind: 'key'; action: KeyAction };

let shared:ControlRemapper|undefined;
export function sharedControlRemapper(){return shared??=new ControlRemapper();}
export function openControlRemapper(){sharedControlRemapper().open();}

function buttonName(key:string,name:string,index:number){
  const pad=availablePads().find(p=>p?.connected && deviceKeyForGamepad(p)===key);
  return deviceButton(pad??{id:name,mapping:'',axes:[],buttons:[]},index);
}
function buttonLabel(b:ControllerButtonBinding){
  const label=(i:number)=>buttonName(b.deviceKey,b.deviceName,i);
  return (b.modifier===undefined?'':label(b.modifier)+' + ')+label(b.buttonIndex);
}
const actionName=(action:ButtonAction)=>ACTION_META.find(m=>m.action===action)?.label??action;
const textOnly=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export class ControlRemapper {
  private panel = document.createElement('dialog');
  private state: ControlBindingsState = loadControlBindings();
  private capture: CaptureMode | null = null;
  private rafId = 0;
  private lastHwSig = '';
  private returnTo?:HTMLElement;
  private captureFocus?:string;
  private readonly monitor:JoystickMonitor;
  private readonly device:HTMLSelectElement;
  private readonly activity:HTMLElement;
  private readonly test:HTMLButtonElement;
  private testing=false;
  private exitHeld=0;
  private selected=-1;
  private previous=new Map<number,{id:string,axes:number[],buttons:boolean[]}>();

  constructor() {
    this.panel.id = 'control-remapper';
    this.panel.setAttribute('aria-labelledby', 'remap-title');
    this.panel.innerHTML = `
      <div class="remap-shell">
        <header class="remap-header">
          <div>
            <h2 id="remap-title">Controls, Axes &amp; Keybindings</h2>
            <small id="remap-save" role="status">Keyboard, joystick and gamepad changes save immediately.</small>
          </div>
          <button type="button" class="remap-close" id="remap-close" aria-label="Close controls">&times;</button>
        </header>
        <div class="remap-banner" id="remap-banner" hidden>
          <span id="remap-banner-text" role="status"></span>
          <button type="button" class="remap-btn" id="remap-cancel-capture">Cancel</button>
        </div>
        <div class="remap-banner" id="remap-review" hidden>
          <span id="remap-review-text" role="status"></span>
          <button type="button" class="remap-btn primary" id="remap-replace">Replace</button>
          <button type="button" class="remap-btn" id="remap-keep">Keep old</button>
        </div>
        <div class="remap-body">
          <section class="remap-section">
            <h3>1. Joystick tester</h3>
            <div class="remap-tools">
              <select id="remap-device" aria-label="Controller to test and bind"></select>
              <button type="button" class="remap-btn" id="remap-test" aria-pressed="false">Test inputs</button>
            </div>
            <p class="remap-hint">Select a controller to bind only its inputs. Test inputs pauses menu navigation while you move the controls.</p>
            <div id="remap-monitor"></div>
            <div class="remap-tools">
              <output id="remap-activity" aria-live="off"></output>
              <button type="button" class="remap-btn" data-jump="axes">Axes ↓</button>
              <button type="button" class="remap-btn" data-jump="actions">Buttons ↓</button>
            </div>
          </section>
          <section class="remap-section">
            <h3>2. Flight Axes (Yoke, Stick, Throttle Levers &amp; Pedals)</h3>
            <p class="remap-hint">Click <strong>Bind Axis</strong> and move one lever/axis cleanly. Use <strong>Invert</strong> if forward/pull direction is reversed.</p>
            <div class="remap-grid" id="remap-axes"></div>
          </section>
          <section class="remap-section">
            <h3>3. Keyboard Keys &amp; Controller Buttons</h3>
            <p class="remap-hint">Choose Combo. Hold one button as a modifier and press another on the same controller. The modifier loses its normal action. The second button still works on its own. Try the combination in Test inputs.</p>
            <div class="remap-grid" id="remap-actions"></div>
          </section>
        </div>
        <footer class="remap-footer">
          <button type="button" class="remap-btn" id="remap-reset">Reset All to Auto Defaults</button>
          <button type="button" class="remap-btn primary" id="remap-done">Done</button>
        </footer>
      </div>
    `;
    document.body.appendChild(this.panel);
    this.monitor=new JoystickMonitor(this.panel.querySelector<HTMLElement>('#remap-monitor')!);
    this.device=this.panel.querySelector<HTMLSelectElement>('#remap-device')!;
    this.activity=this.panel.querySelector<HTMLElement>('#remap-activity')!;
    this.test=this.panel.querySelector<HTMLButtonElement>('#remap-test')!;
    this.test.onclick=()=>this.testMode(!this.testing);
    this.device.onchange=()=>{
      this.activity.textContent='Move an axis or press a button';
      this.selected=this.device.value==='auto'?-1:Number(this.device.value);
      if(this.capture){
        this.capture=null;
        this.renderControls();
      }
    };
    for(const jump of this.panel.querySelectorAll<HTMLButtonElement>('[data-jump]')){
      jump.onclick=()=>{
        this.testMode(false);
        const section=this.panel.querySelector<HTMLElement>('#remap-'+jump.dataset.jump)!;
        section.parentElement!.scrollIntoView({block:'start'});
        section.querySelector('button')?.focus({preventScroll:true});
      };
    }

    this.panel.querySelector<HTMLButtonElement>('#remap-close')!.onclick = () => this.close();
    this.panel.querySelector<HTMLButtonElement>('#remap-done')!.onclick = () => this.close();
    this.panel.querySelector<HTMLButtonElement>('#remap-replace')!.onclick = () => {
      const c=this.capture;
      if(c?.kind==='button' && c.review)this.assignButton(c.action,c.review.binding,c.review.conflicts);
    };
    this.panel.querySelector<HTMLButtonElement>('#remap-keep')!.onclick = () => {
      this.capture=null;
      this.renderControls();
    };
    this.panel.querySelector<HTMLButtonElement>('#remap-cancel-capture')!.onclick = () => {
      if(this.testing){this.testMode(false);return;}
      this.capture = null;
      this.renderControls();
    };
    this.panel.querySelector<HTMLButtonElement>('#remap-reset')!.onclick = () => {
      this.capture = null;
      this.state = resetControlBindings();
      this.panel.querySelector<HTMLElement>('#remap-save')!.textContent='Automatic controls restored.';
      this.renderControls();
    };

    this.panel.onclose = () => {
      if(this.panel.open)return;
      this.capture = null;
      this.captureFocus=undefined;
      // MenuNavigation can close the modal directly with the pad's Back button.
      // Only restore the opener while the original settings dialog is still up.
      const opener=this.returnTo;
      this.returnTo=undefined;
      if(opener?.closest('#flight-settings[open]') && !document.querySelector('dialog[open]:not(#flight-settings)')){
        opener.focus({preventScroll:true});
      }
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    };

    this.panel.oncancel=e=>{
      if(this.testing){e.preventDefault();this.testMode(false);return;}
      if(!this.capture)return;
      e.preventDefault();
      this.capture=null;
      this.renderControls();
    };
    this.panel.onkeydown = (e) => {
      e.stopPropagation();
      if(this.testing && e.code==='Escape'){
        e.preventDefault();
        this.testMode(false);
        return;
      }
      if(e.isComposing || e.repeat && (this.capture || e.code==='Escape')){
        e.preventDefault();
        return;
      }
      if(e.code==='Escape' && this.capture && !(this.capture.kind==='key' && this.capture.action==='pause')){
        e.preventDefault();
        this.capture=null;
        this.renderControls();
        return;
      }
      if (this.capture?.kind === 'key') {
        e.preventDefault();
        const action = this.capture.action;
        for(const other of ACTION_META){
          if(this.state.keys[other.action]===e.code)delete this.state.keys[other.action];
        }
        this.state.keys[action] = e.code;
        this.save();
        this.capture = null;
        this.renderControls();
      }
    };
  }

  public open(): void {
    if(this.panel.open)return;
    this.returnTo=document.activeElement instanceof HTMLElement?document.activeElement:undefined;
    this.captureFocus=undefined;
    this.state = loadControlBindings();
    this.capture = null;
    this.lastHwSig = '';
    this.testMode(false);
    this.previous.clear();
    this.selected=-1;
    this.renderControls();
    this.renderHardware(availablePads(),true);
    this.panel.showModal();
    this.panel.querySelector<HTMLElement>('.remap-body')!.scrollTop=0;
    if (!this.rafId) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  public close(): void {
    this.capture = null;
    if (this.panel.open) this.panel.close();
  }

  private save(message='Bindings saved on this device.'){
    const status=this.panel.querySelector<HTMLElement>('#remap-save')!;
    const persisted=saveControlBindings(this.state);
    status.textContent=persisted?message:'Applied for this session only. Device storage unavailable.';
    status.classList.toggle('session-only',!persisted);
  }

  private assignButton(action:ButtonAction,binding:ControllerButtonBinding,conflicts:ButtonAction[]){
    for(const other of conflicts)delete this.state.buttons[other];
    this.state.buttons[action]=binding;
    this.save(actionName(action)+' · '+buttonLabel(binding)+' saved for '+binding.deviceName);
    this.capture=null;
    this.renderControls();
  }

  private tick = (): void => {
    if (!this.panel.open) {
      this.rafId = 0;
      return;
    }
    const pads = availablePads();
    this.renderHardware(pads);
    const inputs=this.capture?this.capturePads(pads):pads;
    if (this.capture?.kind === 'axis') {
      const hit = detectMovedAxis(inputs, this.capture.baseline, 0.32);
      if (hit) {
        const meta = AXIS_META.find((m) => m.action === this.capture!.action)!;
        this.state.axes[this.capture.action] = {
          deviceKey: hit.deviceKey,
          deviceName: hit.profile.shortName,
          axisIndex: hit.axisIndex,
          inverted: false,
          deadzone: meta.defaultDeadzone,
          expo: meta.defaultExpo,
        };
        this.save();
        this.capture = null;
        this.renderControls();
      }
    } else if (this.capture?.kind === 'button' && !this.capture.review) {
      const capture=this.capture;
      const first=capture.first;
      const candidates=first ? inputs.filter(gp=>gp?.connected && gp.index===first.index && deviceKeyForGamepad(gp)===first.deviceKey && gp.buttons[first.buttonIndex]?.pressed) : inputs;
      if(first && !candidates.length){
        // A released (or unplugged) modifier must never arm a later press.
        // Ignore anything currently held until the player presses it again.
        capture.first=undefined;
        capture.retry=true;
        capture.baseline=snapshotGamepadState(inputs);
        this.renderControls();
      }
      const hit = detectNewButtonPress(candidates, capture.baseline);
      if (hit) {
        if(capture.combo && !first){
          capture.first={deviceKey:hit.deviceKey,buttonIndex:hit.buttonIndex,index:hit.pad.index,name:hit.profile.shortName};
          capture.baseline.pressedByKey.get(hit.deviceKey)?.add(hit.buttonIndex);
          this.renderControls();
          this.rafId=requestAnimationFrame(this.tick);
          return;
        }
        const binding:ControllerButtonBinding = {
          modifier:first?.buttonIndex,
          deviceKey: hit.deviceKey,
          deviceName: hit.profile.shortName,
          buttonIndex: hit.buttonIndex,
        };
        const conflicts=buttonConflicts(this.state,capture.action,binding);
        if(conflicts.length){
          capture.review={binding,conflicts};
          this.renderControls();
        }else this.assignButton(capture.action,binding,conflicts);
      }
    }
    this.updateLiveAxisOutputs(pads);
    this.rafId = requestAnimationFrame(this.tick);
  };

  private testMode(active:boolean){
    if(this.capture && active)return;
    this.testing=active;
    this.exitHeld=0;
    this.test.textContent=active?'Stop testing':'Test inputs';
    this.test.setAttribute('aria-pressed',String(active));
    const banner=this.panel.querySelector<HTMLElement>('#remap-banner')!;
    const cancel=this.panel.querySelector<HTMLButtonElement>('#remap-cancel-capture')!;
    cancel.textContent=active?'Done testing':'Cancel';
    if(!this.capture)banner.hidden=!active;
    if(active){
      this.panel.querySelector<HTMLElement>('#remap-banner-text')!.textContent=
        'Testing inputs · Esc or hold buttons 0 + 1 for one second to finish.';
    }
  }

  private capturePads(pads:(Gamepad|null)[]){
    return this.device.value==='auto'?pads:pads.filter(p=>p?.index===Number(this.device.value));
  }

  private renderHardware(pads:(Gamepad|null)[],force=false){
    const active=pads.filter((p):p is Gamepad=>!!p?.connected);
    const sig=active.map(p=>p.index+':'+p.id+':'+p.axes.length+':'+p.buttons.length).join('|');
    if(force || sig!==this.lastHwSig){
      this.lastHwSig=sig;
      const locked=!force && this.device.value!=='auto';
      const present=active.some(p=>p.index===this.selected && this.previous.get(p.index)?.id===p.id);
      this.device.replaceChildren(new Option('Auto · Follow last input','auto'));
      for(const pad of active){
        this.device.add(new Option('#'+pad.index+' · '+identifyController(pad).shortName,String(pad.index)));
      }
      if(locked && present)this.device.value=String(this.selected);
      else if(!present){
        this.selected=active[0]?.index??-1;
        if(locked && this.capture){
          this.capture=null;
          this.renderControls();
        }
      }
      this.previous.clear();
      this.activity.textContent=locked && !present?'Controller disconnected':
        active.length?'Move an axis or press a button':'Connect a controller and press a button';
    }

    // Keep our own samples. Some browsers update a Gamepad object in place.
    // Accumulate slow movement from the last threshold crossing, ignoring jitter.
    let moved=-1, label='', strength=.08;
    for(const pad of active){
      if(this.device.value!=='auto' && pad.index!==this.selected)continue;
      const prev=this.previous.get(pad.index);
      if(!prev){
        this.previous.set(pad.index,{id:pad.id,axes:Array.from(pad.axes),buttons:Array.from(pad.buttons,b=>b.pressed)});
        continue;
      }
      for(let i=0;i<pad.axes.length;i++){
        const diff=Math.abs(pad.axes[i]-prev.axes[i]);
        if(diff<=.08)continue;
        prev.axes[i]=pad.axes[i];
        if(diff>strength){
          moved=pad.index;
          label='Axis '+i;
          strength=diff;
        }
      }
      for(let i=0;i<pad.buttons.length;i++){
        const down=pad.buttons[i].pressed;
        if(down && !prev.buttons[i]){
          moved=pad.index;
          label=deviceButton(pad,i);
          strength=Infinity;
        }
        prev.buttons[i]=down;
      }
    }
    if(moved>=0){
      this.selected=moved;
      const message='#'+moved+' · '+label;
      if(this.activity.textContent!==message)this.activity.textContent=message;
    }
    const pad=active.find(p=>p.index===this.selected);
    if(this.testing){
      if(pad){
        const key=deviceKeyForGamepad(pad);
        const matches:string[]=[];
        for(const {action,label} of ACTION_META){
          const b=this.state.buttons[action];
          if(!b || b.deviceKey!==key || b.modifier===undefined || !pad.buttons[b.modifier]?.pressed)continue;
          if(pad.buttons[b.buttonIndex]?.pressed)matches.push(buttonLabel(b)+' → '+label);
        }
        if(matches.length){
          const text='#'+pad.index+' · '+matches.join(' · ');
          if(this.activity.textContent!==text)this.activity.textContent=text;
        }else if(this.activity.textContent?.includes(' → '))this.activity.textContent='Combo released';
      }
      if(pad?.buttons[0]?.pressed && pad.buttons[1]?.pressed){
        const now=performance.now();
        this.exitHeld ||= now;
        if(now-this.exitHeld>=1000)this.testMode(false);
      }else this.exitHeld=0;
    }
    this.monitor.update(pad);
  }

  private updateLiveAxisOutputs(pads: readonly (Gamepad | null)[]): void {
    for (const meta of AXIS_META) {
      const binding = this.state.axes[meta.action];
      const outEl = this.panel.querySelector<HTMLElement>(`[data-axis-live="${meta.action}"]`);
      if (!outEl) continue;
      if (!binding) {
        outEl.textContent = 'Auto';
        continue;
      }
      const gp = pads.find((p) => p?.connected && deviceKeyForGamepad(p) === binding.deviceKey);
      const raw = gp?.axes?.[binding.axisIndex];
      if (raw === undefined || !Number.isFinite(raw)) {
        outEl.textContent = 'Disconnected';
        continue;
      }
      if (meta.unipolar) {
        const v = binding.inverted ? (1 + raw) * 0.5 : (1 - raw) * 0.5;
        outEl.textContent = `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
      } else {
        const v = binding.inverted ? -raw : raw;
        outEl.textContent = v.toFixed(2);
      }
    }
  }

  private renderControls(): void {
    if(this.testing)this.testMode(false);
    const banner = this.panel.querySelector<HTMLElement>('#remap-banner')!;
    const bannerText = this.panel.querySelector<HTMLElement>('#remap-banner-text')!;
    const reviewing=this.capture?.kind==='button' && !!this.capture.review;
    this.panel.querySelector<HTMLElement>('#remap-review')!.hidden=!reviewing;
    if (this.capture) {
      banner.hidden = false;
      if (this.capture.kind === 'axis') {
        const label = AXIS_META.find((a) => a.action === this.capture!.action)?.label ?? this.capture.action;
        bannerText.textContent = `Listening for axis movement for "${label}" — move the yoke, lever, or pedal now…`;
      } else if (this.capture.kind === 'button') {
        const label = ACTION_META.find((a) => a.action === this.capture!.action)?.label ?? this.capture.action;
        const {first,review,combo,retry}=this.capture;
        if(review){
          // The menu blocks pad navigation only while the capture banner is
          // visible. Enable navigation for a deliberate confirmation.
          banner.hidden=true;
          this.panel.querySelector<HTMLElement>('#remap-review-text')!.textContent=buttonLabel(review.binding)+' for '+label+' will clear '+review.conflicts.map(actionName).join(', ')+'. Replace these bindings?';
        }else if(first){
          bannerText.textContent='2 of 2 · '+first.name+' · Keep '+buttonName(first.deviceKey,first.name,first.buttonIndex)+' held and press a second button for '+label+'.';
        }else if(combo){
          bannerText.textContent=(retry?'Modifier released. ':'')+'1 of 2 · Hold a modifier for '+label+'.';
        }else bannerText.textContent='Press a button or flip a switch for '+label+'.';
      } else {
        const label = ACTION_META.find((a) => a.action === this.capture!.action)?.label ?? this.capture.action;
        bannerText.textContent = this.capture.action==='pause'
          ? 'Press a key for Pause, including Esc. Use Cancel to stop.'
          : `Press a key for ${label}. Esc cancels.`;
      }
    } else {
      banner.hidden = true;
    }

    const axesEl = this.panel.querySelector<HTMLElement>('#remap-axes')!;
    axesEl.innerHTML = AXIS_META.map((meta) => {
      const b = this.state.axes[meta.action];
      const capturing = this.capture?.kind === 'axis' && this.capture.action === meta.action;
      const chipText = b ? `${textOnly(b.deviceName)} · Axis ${b.axisIndex}` : 'Auto-Detected';
      const dzPct = Math.round((b?.deadzone ?? meta.defaultDeadzone) * 100);
      return `
        <div class="remap-row">
          <div class="remap-label">
            <strong>${meta.label}</strong>
            <small>${meta.description}</small>
          </div>
          <div class="remap-binding-cell">
            <span class="remap-chip ${b ? 'custom' : ''}">${chipText}</span>
            <span class="remap-chip" data-axis-live="${meta.action}">Auto</span>
            <button type="button" class="remap-btn ${capturing ? 'capturing' : ''}" data-bind-axis="${meta.action}">
              ${capturing ? 'Move Axis…' : 'Bind Axis'}
            </button>
            ${b ? `<button type="button" class="remap-btn clear" data-clear-axis="${meta.action}" title="Reset to auto">×</button>` : ''}
          </div>
          <div class="remap-axis-opts">
            <label><input type="checkbox" data-inv-axis="${meta.action}" ${b?.inverted ? 'checked' : ''} ${b ? '' : 'disabled'} /> Invert</label>
            <label>DZ <input type="range" min="0" max="25" value="${dzPct}" data-dz-axis="${meta.action}" ${b ? '' : 'disabled'} /> <span>${dzPct}%</span></label>
          </div>
        </div>
      `;
    }).join('');

    const actionsEl = this.panel.querySelector<HTMLElement>('#remap-actions')!;
    actionsEl.innerHTML = ACTION_META.map((meta) => {
      const customKey = this.state.keys[meta.action];
      const keyLabel = textOnly(formatKeyCode(getEffectiveKey(this.state, meta.action)));
      const capturingKey = this.capture?.kind === 'key' && this.capture.action === meta.action;

      const btnBinding = meta.supportsButton ? this.state.buttons[meta.action as ButtonAction] : undefined;
      const capturingBtn = this.capture?.kind === 'button' && this.capture.action === meta.action;
      const capturingCombo=capturingBtn && this.capture?.kind==='button' && this.capture.combo;
      const btnText = btnBinding ? textOnly(btnBinding.deviceName)+' · '+buttonLabel(btnBinding) : 'Auto';

      return `
        <div class="remap-action-row">
          <div class="remap-label">
            <strong>${meta.label}</strong>
            <small>${meta.description}</small>
          </div>
          <div class="remap-binding-cell">
            <span class="remap-chip ${customKey ? 'custom' : ''}">${keyLabel}</span>
            <button type="button" class="remap-btn ${capturingKey ? 'capturing' : ''}" data-bind-key="${meta.action}">
              ${capturingKey ? 'Press Key…' : 'Bind Key'}
            </button>
            ${customKey ? `<button type="button" class="remap-btn clear" data-clear-key="${meta.action}" title="Reset key">×</button>` : ''}
          </div>
          <div class="remap-binding-cell">
            ${
              meta.supportsButton
                ? `<span class="remap-chip ${btnBinding ? 'custom' : ''}">${btnText}</span>
                   <button type="button" class="remap-btn ${capturingBtn && !capturingCombo ? 'capturing' : ''}" data-bind-btn="${meta.action}">
                     ${capturingBtn && !capturingCombo ? 'Press Btn…' : 'Bind Btn'}
                   </button>
                   <button type="button" class="remap-btn ${capturingCombo?'capturing':''}" data-bind-combo="${meta.action}">Combo</button>
                   ${btnBinding ? `<button type="button" class="remap-btn clear" data-clear-btn="${meta.action}" title="Reset button">×</button>` : ''}`
                : `<small style="color:#6c90a3">Keyboard / Axis</small>`
            }
          </div>
        </div>
      `;
    }).join('');

    // Rebuilding a focused binding row otherwise sends focus to <body>. With
    // two open dialogs that routes the next pad press to the wrong menu.
    if(this.capture){
      const kind=this.capture.kind==='button' ? this.capture.combo?'combo':'btn' : this.capture.kind;
      this.captureFocus=`[data-bind-${kind}="${this.capture.action}"]`;
      this.panel.querySelector<HTMLButtonElement>(reviewing?'#remap-keep':'#remap-cancel-capture')!.focus({preventScroll:true});
    }else if(this.captureFocus){
      const button=this.panel.querySelector<HTMLButtonElement>(this.captureFocus);
      this.captureFocus=undefined;
      button?.focus({preventScroll:true});
      button?.scrollIntoView({block:'nearest'});
    }

    // Wire axis actions
    axesEl.querySelectorAll<HTMLButtonElement>('[data-bind-axis]').forEach((btn) => {
      btn.onclick = () => {
        const action = btn.dataset.bindAxis as AxisAction;
        this.capture = { kind: 'axis', action, baseline: snapshotGamepadState(this.capturePads(availablePads())) };
        this.renderControls();
      };
    });
    axesEl.querySelectorAll<HTMLButtonElement>('[data-clear-axis]').forEach((btn) => {
      btn.onclick = () => {
        this.captureFocus=`[data-bind-axis="${btn.dataset.clearAxis}"]`;
        delete this.state.axes[btn.dataset.clearAxis as AxisAction];
        this.save();
        this.renderControls();
      };
    });
    axesEl.querySelectorAll<HTMLInputElement>('[data-inv-axis]').forEach((chk) => {
      chk.onchange = () => {
        const b = this.state.axes[chk.dataset.invAxis as AxisAction];
        if (!b) return;
        b.inverted = chk.checked;
        this.save();
      };
    });
    axesEl.querySelectorAll<HTMLInputElement>('[data-dz-axis]').forEach((rng) => {
      rng.oninput = () => {
        const b = this.state.axes[rng.dataset.dzAxis as AxisAction];
        if (!b) return;
        b.deadzone = Number(rng.value) / 100;
        const label = rng.parentElement?.querySelector('span');
        if (label) label.textContent = `${rng.value}%`;
        this.save();
      };
    });

    // Wire key & button actions
    actionsEl.querySelectorAll<HTMLButtonElement>('[data-bind-key]').forEach((btn) => {
      btn.onclick = () => {
        this.capture = { kind: 'key', action: btn.dataset.bindKey as KeyAction };
        this.renderControls();
      };
    });
    actionsEl.querySelectorAll<HTMLButtonElement>('[data-clear-key]').forEach((btn) => {
      btn.onclick = () => {
        this.captureFocus=`[data-bind-key="${btn.dataset.clearKey}"]`;
        delete this.state.keys[btn.dataset.clearKey as KeyAction];
        this.save();
        this.renderControls();
      };
    });
    actionsEl.querySelectorAll<HTMLButtonElement>('[data-bind-btn],[data-bind-combo]').forEach((btn) => {
      btn.onclick = () => {
        this.capture = {
          kind: 'button',
          action: (btn.dataset.bindBtn ?? btn.dataset.bindCombo) as ButtonAction,
          combo: !!btn.dataset.bindCombo,
          baseline: snapshotGamepadState(this.capturePads(availablePads())),
        };
        this.renderControls();
      };
    });
    actionsEl.querySelectorAll<HTMLButtonElement>('[data-clear-btn]').forEach((btn) => {
      btn.onclick = () => {
        this.captureFocus=`[data-bind-btn="${btn.dataset.clearBtn}"]`;
        delete this.state.buttons[btn.dataset.clearBtn as ButtonAction];
        this.save();
        this.renderControls();
      };
    });
  }
}
