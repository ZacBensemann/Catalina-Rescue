import './control-remapper.css';
import {
  ACTION_META,
  AXIS_META,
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
  type GamepadCaptureSnapshot,
  type KeyAction,
} from '../input/ControlBindings';
import { identifyController, roleBadge } from '../input/ControllerDrivers';
import { pads as availablePads } from '../input/Devices';

type CaptureMode =
  | { kind: 'axis'; action: AxisAction; baseline: GamepadCaptureSnapshot }
  | { kind: 'button'; combo?: boolean; first?: {deviceKey:string;buttonIndex:number}; action: ButtonAction; baseline: GamepadCaptureSnapshot }
  | { kind: 'key'; action: KeyAction };

let shared:ControlRemapper|undefined;
export function sharedControlRemapper(){return shared??=new ControlRemapper();}
export function openControlRemapper(){sharedControlRemapper().open();}

const standardButtons=['A','B','X','Y','LB','RB','LT','RT','View','Menu','LS','RS','D-pad ↑','D-pad ↓','D-pad ←','D-pad →','Guide'];
export class ControlRemapper {
  private panel = document.createElement('dialog');
  private state: ControlBindingsState = loadControlBindings();
  private capture: CaptureMode | null = null;
  private rafId = 0;
  private lastHwSig = '';

  constructor() {
    this.panel.id = 'control-remapper';
    this.panel.setAttribute('aria-labelledby', 'remap-title');
    this.panel.innerHTML = `
      <div class="remap-shell">
        <header class="remap-header">
          <div>
            <h2 id="remap-title">Controls, Axes &amp; Keybindings</h2>
            <small>Customize keyboard keys, USB flight axes (Honeycomb Alpha/Bravo/Charlie, Joystick), and controller buttons — saved automatically.</small>
          </div>
          <button type="button" class="remap-close" id="remap-close" aria-label="Close controls">&times;</button>
        </header>
        <div class="remap-banner" id="remap-banner" hidden>
          <span id="remap-banner-text"></span>
          <button type="button" class="remap-btn" id="remap-cancel-capture">Cancel</button>
        </div>
        <div class="remap-body">
          <section class="remap-section">
            <h3>1. Connected controllers</h3>
            <p class="remap-hint">Move a yoke, throttle lever, pedal, or press a button to confirm live axes before binding.</p>
            <div class="remap-hw-list" id="remap-hw"></div>
          </section>
          <section class="remap-section">
            <h3>2. Flight Axes (Yoke, Stick, Throttle Levers &amp; Pedals)</h3>
            <p class="remap-hint">Click <strong>Bind Axis</strong> and move one lever/axis cleanly. Use <strong>Invert</strong> if forward/pull direction is reversed.</p>
            <div class="remap-grid" id="remap-axes"></div>
          </section>
          <section class="remap-section">
            <h3>3. Keyboard Keys &amp; Controller Buttons</h3>
            <p class="remap-hint">Choose Combo, hold a modifier, then press another button on the same controller. The modifier becomes dedicated to combos. Release the second button first. Reassigning a key or button overrides its previous action.</p>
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

    this.panel.querySelector<HTMLButtonElement>('#remap-close')!.onclick = () => this.close();
    this.panel.querySelector<HTMLButtonElement>('#remap-done')!.onclick = () => this.close();
    this.panel.querySelector<HTMLButtonElement>('#remap-cancel-capture')!.onclick = () => {
      this.capture = null;
      this.renderControls();
    };
    this.panel.querySelector<HTMLButtonElement>('#remap-reset')!.onclick = () => {
      this.capture = null;
      this.state = resetControlBindings();
      this.renderControls();
    };

    this.panel.onclose = () => {
      this.capture = null;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    };

    this.panel.onkeydown = (e) => {
      e.stopPropagation();
      if (this.capture?.kind === 'key') {
        e.preventDefault();
        const action = this.capture.action;
        if (e.code === 'Escape' && action !== 'pause') {
          this.capture = null;
          this.renderControls();
          return;
        }
        for(const other of ACTION_META){
          if(this.state.keys[other.action]===e.code)delete this.state.keys[other.action];
        }
        this.state.keys[action] = e.code;
        saveControlBindings(this.state);
        this.capture = null;
        this.renderControls();
      }
    };
  }

  public open(): void {
    this.state = loadControlBindings();
    this.capture = null;
    this.lastHwSig = '';
    this.renderControls();
    this.renderHardware(true);
    if (!this.panel.open) this.panel.showModal();
    if (!this.rafId) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  public close(): void {
    this.capture = null;
    if (this.panel.open) this.panel.close();
  }

  private tick = (): void => {
    if (!this.panel.open) {
      this.rafId = 0;
      return;
    }
    const pads = availablePads();
    if (this.capture?.kind === 'axis') {
      const hit = detectMovedAxis(pads, this.capture.baseline, 0.32);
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
        saveControlBindings(this.state);
        this.capture = null;
        this.renderControls();
      }
    } else if (this.capture?.kind === 'button') {
      const capture=this.capture;
      const first=capture.first;
      const candidates=first ? pads.filter(gp=>gp?.connected && deviceKeyForGamepad(gp)===first.deviceKey && gp.buttons[first.buttonIndex]?.pressed) : pads;
      const hit = detectNewButtonPress(candidates, capture.baseline);
      if (hit) {
        if(capture.combo && !first){
          capture.first=hit;
          capture.baseline.pressedByKey.get(hit.deviceKey)?.add(hit.buttonIndex);
          this.renderControls();
          this.rafId=requestAnimationFrame(this.tick);
          return;
        }
        for(const other of ACTION_META){
          const previous=this.state.buttons[other.action];
          if(previous?.deviceKey!==hit.deviceKey)continue;
          if((previous.buttonIndex===hit.buttonIndex && previous.modifier===first?.buttonIndex)
            || (first && previous.buttonIndex===first.buttonIndex && previous.modifier===undefined)
            || (!first && previous.modifier===hit.buttonIndex))delete this.state.buttons[other.action];
        }
        this.state.buttons[this.capture.action] = {
          modifier:first?.buttonIndex,
          deviceKey: hit.deviceKey,
          deviceName: hit.profile.shortName,
          buttonIndex: hit.buttonIndex,
        };
        saveControlBindings(this.state);
        this.capture = null;
        this.renderControls();
      }
    }
    this.renderHardware(false);
    this.updateLiveAxisOutputs(pads);
    this.rafId = requestAnimationFrame(this.tick);
  };

  private renderHardware(force: boolean): void {
    const hwEl = this.panel.querySelector<HTMLElement>('#remap-hw')!;
    const active = availablePads().filter((p): p is Gamepad => Boolean(p?.connected));
    const sig = active.map((p) => `${p.index}:${p.id}:${p.axes.length}:${p.buttons.length}`).join('|');

    if (force || sig !== this.lastHwSig) {
      this.lastHwSig = sig;
      if (active.length === 0) {
        hwEl.innerHTML = `<div class="remap-hw-card"><div class="remap-hw-meta">No USB controllers awake yet — move your Honeycomb Alpha/Bravo/Charlie rig or press a button on your Xbox controller to wake it.</div></div>`;
        return;
      }
      hwEl.innerHTML = active
        .map((gp) => {
          const profile = identifyController(gp);
          const meters = Array.from(gp.axes)
            .map(
              (_, i) => `
              <div class="remap-axis-meter" data-hw-pad="${gp.index}" data-hw-axis="${i}">
                <div class="remap-axis-meter-top"><span>Axis ${i}</span><span class="hw-val">0.00</span></div>
                <div class="remap-meter-track"><div class="remap-meter-fill" style="width:50%"></div></div>
              </div>`
            )
            .join('');
          return `
            <div class="remap-hw-card" data-hw-card="${gp.index}">
              <div class="remap-hw-title">
                <span>${profile.shortName}</span>
                <span class="remap-badge">${roleBadge(profile.role)} #${gp.index}</span>
              </div>
              <div class="remap-hw-meta">${gp.axes.length} axes · ${gp.buttons.length} buttons · ${deviceKeyForGamepad(gp)}</div>
              <div class="remap-axes-bars">${meters}</div>
              <div class="remap-hw-btns" data-hw-btns="${gp.index}">Pressed buttons: none</div>
            </div>
          `;
        })
        .join('');
    }

    for (const gp of active) {
      gp.axes.forEach((raw, i) => {
        const box = hwEl.querySelector<HTMLElement>(`[data-hw-pad="${gp.index}"][data-hw-axis="${i}"]`);
        if (!box) return;
        const valEl = box.querySelector<HTMLElement>('.hw-val')!;
        const fillEl = box.querySelector<HTMLElement>('.remap-meter-fill')!;
        const outOfRange = Math.abs(raw) > 1.15;
        valEl.textContent = outOfRange ? 'Hat 0' : raw.toFixed(2);
        const pct = outOfRange ? 0 : Math.max(0, Math.min(100, (raw + 1) * 50));
        fillEl.style.width = `${pct}%`;
      });
      const pressed: number[] = [];
      gp.buttons.forEach((b, idx) => {
        if (b?.pressed) pressed.push(idx);
      });
      const btnEl = hwEl.querySelector<HTMLElement>(`[data-hw-btns="${gp.index}"]`);
      if (btnEl) {
        btnEl.textContent = pressed.length
          ? `Pressed buttons: ${pressed.map((n) => `Btn ${n}`).join(', ')}`
          : 'Pressed buttons: none';
      }
    }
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
    const banner = this.panel.querySelector<HTMLElement>('#remap-banner')!;
    const bannerText = this.panel.querySelector<HTMLElement>('#remap-banner-text')!;
    if (this.capture) {
      banner.hidden = false;
      if (this.capture.kind === 'axis') {
        const label = AXIS_META.find((a) => a.action === this.capture!.action)?.label ?? this.capture.action;
        bannerText.textContent = `Listening for axis movement for "${label}" — move the yoke, lever, or pedal now…`;
      } else if (this.capture.kind === 'button') {
        const label = ACTION_META.find((a) => a.action === this.capture!.action)?.label ?? this.capture.action;
        bannerText.textContent = this.capture.combo
          ? this.capture.first ? `Keep button ${this.capture.first.buttonIndex} held and press a second button for ${label}.` : `Hold the modifier button for ${label}.`
          : `Listening for controller button for "${label}" — press a button or flip a switch now…`;
      } else {
        const label = ACTION_META.find((a) => a.action === this.capture!.action)?.label ?? this.capture.action;
        bannerText.textContent = `Listening for keyboard key for "${label}" — press any key now (Esc to cancel)…`;
      }
    } else {
      banner.hidden = true;
    }

    const axesEl = this.panel.querySelector<HTMLElement>('#remap-axes')!;
    axesEl.innerHTML = AXIS_META.map((meta) => {
      const b = this.state.axes[meta.action];
      const capturing = this.capture?.kind === 'axis' && this.capture.action === meta.action;
      const chipText = b ? `${b.deviceName} · Axis ${b.axisIndex}` : 'Auto-Detected';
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
      const keyLabel = formatKeyCode(getEffectiveKey(this.state, meta.action));
      const capturingKey = this.capture?.kind === 'key' && this.capture.action === meta.action;

      const btnBinding = meta.supportsButton ? this.state.buttons[meta.action as ButtonAction] : undefined;
      const capturingBtn = this.capture?.kind === 'button' && this.capture.action === meta.action;
      const buttonName=(index:number)=>btnBinding && /xbox/i.test(btnBinding.deviceName) && standardButtons[index] || 'Btn '+index;
      const btnText = btnBinding ? btnBinding.deviceName+' · '+(btnBinding.modifier===undefined?'':buttonName(btnBinding.modifier)+' + ')+buttonName(btnBinding.buttonIndex) : 'Auto';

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
                   <button type="button" class="remap-btn ${capturingBtn ? 'capturing' : ''}" data-bind-btn="${meta.action}">
                     ${capturingBtn ? 'Press Btn…' : 'Bind Btn'}
                   </button>
                   <button type="button" class="remap-btn" data-bind-combo="${meta.action}">Combo</button>
                   ${btnBinding ? `<button type="button" class="remap-btn clear" data-clear-btn="${meta.action}" title="Reset button">×</button>` : ''}`
                : `<small style="color:#6c90a3">Keyboard / Axis</small>`
            }
          </div>
        </div>
      `;
    }).join('');

    if(this.capture?.kind==='key')this.panel.querySelector<HTMLButtonElement>('#remap-cancel-capture')!.focus({preventScroll:true});

    // Wire axis actions
    axesEl.querySelectorAll<HTMLButtonElement>('[data-bind-axis]').forEach((btn) => {
      btn.onclick = () => {
        const action = btn.dataset.bindAxis as AxisAction;
        this.capture = { kind: 'axis', action, baseline: snapshotGamepadState(availablePads()) };
        this.renderControls();
      };
    });
    axesEl.querySelectorAll<HTMLButtonElement>('[data-clear-axis]').forEach((btn) => {
      btn.onclick = () => {
        delete this.state.axes[btn.dataset.clearAxis as AxisAction];
        saveControlBindings(this.state);
        this.renderControls();
      };
    });
    axesEl.querySelectorAll<HTMLInputElement>('[data-inv-axis]').forEach((chk) => {
      chk.onchange = () => {
        const b = this.state.axes[chk.dataset.invAxis as AxisAction];
        if (!b) return;
        b.inverted = chk.checked;
        saveControlBindings(this.state);
      };
    });
    axesEl.querySelectorAll<HTMLInputElement>('[data-dz-axis]').forEach((rng) => {
      rng.oninput = () => {
        const b = this.state.axes[rng.dataset.dzAxis as AxisAction];
        if (!b) return;
        b.deadzone = Number(rng.value) / 100;
        const label = rng.parentElement?.querySelector('span');
        if (label) label.textContent = `${rng.value}%`;
        saveControlBindings(this.state);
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
        delete this.state.keys[btn.dataset.clearKey as KeyAction];
        saveControlBindings(this.state);
        this.renderControls();
      };
    });
    actionsEl.querySelectorAll<HTMLButtonElement>('[data-bind-btn],[data-bind-combo]').forEach((btn) => {
      btn.onclick = () => {
        this.capture = {
          kind: 'button',
          action: (btn.dataset.bindBtn ?? btn.dataset.bindCombo) as ButtonAction,
          combo: !!btn.dataset.bindCombo,
          baseline: snapshotGamepadState(availablePads()),
        };
        this.renderControls();
      };
    });
    actionsEl.querySelectorAll<HTMLButtonElement>('[data-clear-btn]').forEach((btn) => {
      btn.onclick = () => {
        delete this.state.buttons[btn.dataset.clearBtn as ButtonAction];
        saveControlBindings(this.state);
        this.renderControls();
      };
    });
  }
}
