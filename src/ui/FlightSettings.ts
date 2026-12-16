import './flight-settings.css';
import type { Conditions } from '../types';

const key = 'mayday.flightSettings.v1';
const defaults: Conditions = { hour: 16.5, timeRate: 1, windSpeed: 10, windFrom: 68, weather: 'golden_clear' };
const rates = [0, 1, 10, 60, 300, 900];
const presets = ['golden_clear', 'dynamic', 'tropical_squall'];
const mapSides = ['left', 'right', 'off'] as const;
type MapSide = typeof mapSides[number];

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
  public resolution = "auto";
  private scale = 100;
  private side: MapSide = 'right';

  constructor(private onApply: (c: Conditions) => void) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
      if (saved.resolution === "full") this.resolution = "full";
      if (valid(saved.conditions)) this.conditions = saved.conditions;
      if (inRange(saved.scale, 70, 135)) this.scale = saved.scale;
      if (mapSides.includes(saved.side)) this.side = saved.side;
    } catch { /* Browser storage is optional. */ }
    this.display();

    const button = document.createElement('button');
    button.id = 'flight-settings-open';
    button.textContent = 'Settings [O]';
    button.setAttribute('aria-haspopup', 'dialog');
    button.onclick = () => this.open();

    const panel = this.panel;
    panel.id = 'flight-settings';
    panel.setAttribute('aria-labelledby', 'flight-settings-title');
    panel.innerHTML = `
      <form>
        <header>
          <h2 id="flight-settings-title">Flight settings</h2>
          <button type="button" id="fs-close" aria-label="Cancel changes">&times;</button>
        </header>
        <fieldset>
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
          <label>3D resolution
            <select name="resolution">
              <option value="auto">Adaptive · target 60 fps</option>
              <option value="full">Full quality</option>
            </select>
          </label>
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
        </fieldset>
        <p>Apply saves these conditions for future flights. Reset restores mission presets.</p>
        <footer>
          <button type="button" id="fs-reset">Reset</button>
          <button type="submit">Apply settings</button>
        </footer>
      </form>`;
    document.body.append(button, panel);

    panel.onkeydown = e => e.stopPropagation();
    panel.onclose = () => window.dispatchEvent(new Event('settings-close'));
    panel.querySelector<HTMLButtonElement>('#fs-close')!.onclick = () => panel.close();
    panel.querySelector<HTMLButtonElement>('#fs-reset')!.onclick = () => {
      this.conditions = undefined;
      this.side = 'right';
      this.resolution = "auto";
      this.scale = 100;
      try { localStorage.removeItem(key); } catch { /* Use session only. */ }
      this.display();
      this.onApply({ ...defaults });
      panel.close();
    };

    const form = panel.querySelector('form')!;
    form.oninput = () => this.readouts();
    form.onsubmit = e => {
      e.preventDefault();
      const values = new FormData(form);
      this.conditions = {
        hour: Number(values.get('minutes')) / 60,
        timeRate: Number(values.get('timeRate')),
        windFrom: Number(values.get('windFrom')),
        windSpeed: Number(values.get('windSpeed')),
        weather: values.get('weather') as Conditions['weather'],
      };
      this.resolution = String(values.get('resolution'));
      this.scale = Number(values.get('scale'));
      this.side = values.get('side') as MapSide;
      const { conditions, scale, side, resolution } = this;
      try { localStorage.setItem(key, JSON.stringify({ conditions, scale, side, resolution })); } catch { /* Session only. */ }
      this.display();
      this.onApply({ ...conditions });
      panel.close();
    };
  }

  public open(): void {
    if (this.panel.open) return;
    const c = this.conditions ?? defaults;
    const fields = { ...c, minutes: Math.round(c.hour * 60), scale: this.scale, side: this.side, resolution: this.resolution };
    const form = this.panel.querySelector('form')!;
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

  private readouts(): void {
    const values = new FormData(this.panel.querySelector('form')!);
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
