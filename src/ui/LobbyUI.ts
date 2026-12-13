import {
  AirframeVariant,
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

export class LobbyUI {
  private container: HTMLElement;
  private config: MissionConfig;
  private onLaunch: (config: MissionConfig) => void;
  private lastGamepadSig = '';

  constructor(container: HTMLElement, initialConfig: MissionConfig, onLaunch: (config: MissionConfig) => void) {
    this.container = container;
    this.config = {
      ...structuredClone(initialConfig),
      weather: initialConfig.weather ?? 'dynamic',
      invertPitch: initialConfig.invertPitch ?? false,
    };
    this.onLaunch = onLaunch;
    this.render([]);
  }

  public show(): void {
    this.container.classList.remove('hidden');
  }

  public hide(): void {
    this.container.classList.add('hidden');
  }

  public isVisible(): boolean {
    return !this.container.classList.contains('hidden');
  }

  public updateGamepads(gamepads: ConnectedGamepadInfo[]): void {
    if (!this.isVisible()) return;
    const sig = gamepads.map((g) => `${g.index}:${g.shortName}`).join('|');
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
  }

  private buildGamepadTelemetryHtml(gamepads: ConnectedGamepadInfo[]): string {
    if (gamepads.length === 0) {
      return `<div class="muted-note">No USB controllers detected yet — plug in Honeycomb Yoke, Joystick, or Xbox controller and press any button (or fly immediately with Keyboard + Mouse).</div>`;
    }
    return gamepads
      .map(
        (gp) => `
        <div class="gp-chip">
          <div class="gp-name">${gp.isFlightYoke ? 'YOKE' : 'PAD'} [#${gp.index}] ${gp.shortName}</div>
          <div class="gp-axes">Axes: ${gp.axes.slice(0, 4).map((a) => a.toFixed(2)).join(' · ')} | Btns: ${gp.buttonsPressed}</div>
        </div>`
      )
      .join('');
  }

  private render(gamepads: ConnectedGamepadInfo[]): void {
    const stats = computeAircraftStats(this.config.loadout);

    const buildSeatSelect = (role: CrewRole): string => {
      const seat = this.config.seats[role];
      const currentVal =
        seat.control === 'gamepad' ? `gp:${seat.gamepadIndex}` : seat.control;
      const gpOptions = gamepads
        .map(
          (g) =>
            `<option value="gp:${g.index}" ${currentVal === `gp:${g.index}` ? 'selected' : ''}>${
              g.isFlightYoke ? '[YOKE]' : '[PAD]'
            } ${g.shortName} (#${g.index})</option>`
        )
        .join('');
      const kbLabel =
        role === 'pilot'
          ? 'Keyboard (WASD / Arrows + Shift/Ctrl)'
          : role === 'gunner'
          ? 'Mouse Aim + Click / Space'
          : 'Keyboard (F Winch/Defuse · R Repair)';

      return `
        <select class="seat-select" data-role="${role}">
          <option value="keyboard" ${currentVal === 'keyboard' ? 'selected' : ''}>${kbLabel}</option>
          ${gpOptions}
          <option value="ai" ${currentVal === 'ai' ? 'selected' : ''}>AI Crewmate (Auto Backfill)</option>
        </select>
      `;
    };

    this.container.innerHTML = `
      <div class="lobby-shell">
        <header class="lobby-header">
          <div>
            <div class="badge-row">
              <span class="tag-gold">60 FPS 3D PACIFIC SIM</span>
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

            <div class="controls-card">
              <div class="controls-title">FLIGHT &amp; CREW CONTROLS (IL-2 STYLE)</div>
              <div><code>W/S</code> Pitch · <code>A/D</code> Roll · <code>Q/E</code> Rudder · <code>Shift/Ctrl</code> Throttle</div>
              <div><code>[</code> / <code>]</code> Flaps · <code>U</code>/<code>J</code>/<code>H</code> Trim (Up/Dn/Reset) · <code>I</code> Invert Pitch</div>
              <div><code>V</code> Chase/FPV · <code>F1–F3</code> Hot-Swap · <code>Mouse</code> Fire · <code>F</code> Winch · <code>R</code> Repair</div>
              <div class="controls-tip">Aerobatics &amp; Seaplane Tip: Deploy landing flaps (<code>]</code>) for slow wave touchdowns; watch AoA &amp; buffet rumble in tight turns—full loops &amp; rolls supported!</div>
            </div>
          </section>
        </div>
      </div>
    `;

    // Bind events
    this.container.querySelectorAll<HTMLSelectElement>('.seat-select').forEach((sel) => {
      sel.addEventListener('change', () => {
        const role = sel.dataset.role as CrewRole;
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
      });
    });

    this.container.querySelector<HTMLInputElement>('#chk-invert-pitch')?.addEventListener('change', (e) => {
      this.config.invertPitch = (e.target as HTMLInputElement).checked;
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
    this.container.querySelector<HTMLSelectElement>('#sel-diff')?.addEventListener('change', (e) => {
      this.config.difficulty = (e.target as HTMLSelectElement).value as Difficulty;
    });

    const bindSlider = (id: string, key: 'enemyFighters' | 'enemyGunboats' | 'rescueCount' | 'mineCount') => {
      this.container.querySelector<HTMLInputElement>(id)?.addEventListener('input', (e) => {
        this.config[key] = Number((e.target as HTMLInputElement).value);
        this.render(gamepads);
      });
    };
    bindSlider('#rng-fighters', 'enemyFighters');
    bindSlider('#rng-gunboats', 'enemyGunboats');
    bindSlider('#rng-rescues', 'rescueCount');
    bindSlider('#rng-mines', 'mineCount');

    this.container.querySelector('#btn-launch')?.addEventListener('click', () => {
      this.onLaunch(structuredClone(this.config));
    });
  }
}
