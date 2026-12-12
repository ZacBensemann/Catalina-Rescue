import { HudSnapshot, IslandInfo } from '../types';

export class HudUI {
  private container: HTMLElement;
  private radarCanvas!: HTMLCanvasElement;
  private radarCtx!: CanvasRenderingContext2D;
  private markersLayer!: HTMLElement;
  private reticleEl!: HTMLElement;
  private onToggleCam: () => void;
  private onOpenLobby: () => void;
  private onToggleMute: () => void;
  private onRestart: () => void;

  constructor(
    container: HTMLElement,
    callbacks: {
      onToggleCam: () => void;
      onOpenLobby: () => void;
      onToggleMute: () => void;
      onRestart: () => void;
    }
  ) {
    this.container = container;
    this.onToggleCam = callbacks.onToggleCam;
    this.onOpenLobby = callbacks.onOpenLobby;
    this.onToggleMute = callbacks.onToggleMute;
    this.onRestart = callbacks.onRestart;
    this.buildDom();
  }

  public show(): void {
    this.container.classList.remove('hidden');
  }

  public hide(): void {
    this.container.classList.add('hidden');
  }

  private buildDom(): void {
    this.container.innerHTML = `
      <div id="hud-markers" class="hud-markers"></div>
      <div id="hud-reticle" class="hud-reticle">
        <div class="reticle-ring"></div>
        <div class="reticle-dot"></div>
      </div>

      <!-- Top Bar: Compass + Mission Objectives + Quick Buttons -->
      <div class="hud-top">
        <div class="hud-mission-pill" id="hud-mission-pill">RESCUE 0/2 · MINES 0/2</div>
        <div class="hud-compass">
          <span id="hud-heading">HDG 000° N</span>
          <span class="fps-badge" id="hud-fps">60 FPS</span>
        </div>
        <div class="hud-actions">
          <button id="btn-hud-cam" class="hud-btn">CAM: CHASE (V)</button>
          <button id="btn-hud-mute" class="hud-btn">🔊 AUDIO (M)</button>
          <button id="btn-hud-lobby" class="hud-btn">LOBBY (ESC)</button>
        </div>
      </div>

      <!-- Center Ops Action Banner (when winching/defusing) -->
      <div id="hud-ops-banner" class="hud-ops-banner hidden">
        <div id="hud-ops-label">WINCHING PILOT...</div>
        <div class="ops-bar"><div id="hud-ops-fill"></div></div>
      </div>

      <!-- Bottom Left: Flight Instruments -->
      <div class="hud-bottom-left">
        <div class="inst-row">
          <div class="inst-box"><small>AIRSPEED</small><strong id="hud-speed">82 KT</strong></div>
          <div class="inst-box"><small>ALTITUDE</small><strong id="hud-alt">34 m</strong></div>
          <div class="inst-box"><small>THROTTLE</small><strong id="hud-thr">65%</strong></div>
        </div>
        <div class="meter-row">
          <span>HULL</span>
          <div class="meter"><div id="hud-hull-bar" class="meter-fill green"></div></div>
        </div>
        <div class="meter-row">
          <span>ENG HEAT</span>
          <div class="meter"><div id="hud-heat-bar" class="meter-fill amber"></div></div>
        </div>
        <div id="hud-water-badge" class="water-badge hidden">🌊 WATER SKIM / PLANING</div>
        <div id="hud-stall-badge" class="water-badge hidden" style="color:#ff6b6b;background:rgba(239,68,68,0.22)">⚠️ STALL — NOSE DOWN &amp; THROTTLE UP</div>
      </div>

      <!-- Bottom Right: 3-Seat Crew Status + Circular Marine Radar -->
      <div class="hud-bottom-right">
        <div class="crew-panel">
          <div class="crew-row" id="crew-pilot"><span>✈️ PILOT</span><strong id="crew-pilot-val">KB</strong></div>
          <div class="crew-row" id="crew-gunner"><span>🎯 GUNNER</span><strong id="crew-gunner-val">MOUSE</strong></div>
          <div class="crew-row" id="crew-ops"><span>⚓ OPS</span><strong id="crew-ops-val">AI</strong></div>
          <div class="ops-status" id="hud-ops-status">STANDBY</div>
        </div>
        <canvas id="hud-radar" width="144" height="144" class="hud-radar"></canvas>
      </div>

      <!-- Mission End Modal -->
      <div id="hud-end-modal" class="end-modal hidden">
        <div class="end-card">
          <h2 id="end-title">MISSION COMPLETE</h2>
          <p id="end-summary"></p>
          <div class="end-buttons">
            <button id="btn-end-restart" class="btn-launch">FLY AGAIN</button>
            <button id="btn-end-lobby" class="hud-btn big">CREW LOBBY</button>
          </div>
        </div>
      </div>
    `;

    this.markersLayer = this.container.querySelector('#hud-markers')!;
    this.reticleEl = this.container.querySelector('#hud-reticle')!;
    this.radarCanvas = this.container.querySelector('#hud-radar')!;
    this.radarCtx = this.radarCanvas.getContext('2d')!;

    this.container.querySelector('#btn-hud-cam')?.addEventListener('click', () => this.onToggleCam());
    this.container.querySelector('#btn-hud-lobby')?.addEventListener('click', () => this.onOpenLobby());
    this.container.querySelector('#btn-hud-mute')?.addEventListener('click', () => this.onToggleMute());
    this.container.querySelector('#btn-end-restart')?.addEventListener('click', () => this.onRestart());
    this.container.querySelector('#btn-end-lobby')?.addEventListener('click', () => this.onOpenLobby());
  }

  public update(snap: HudSnapshot, islands: IslandInfo[]): void {
    const q = (id: string) => this.container.querySelector(id) as HTMLElement;

    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dirLabel = dirs[Math.round(snap.headingDeg / 45) % 8];
    q('#hud-heading').textContent = `HDG ${String(Math.round(snap.headingDeg)).padStart(3, '0')}° ${dirLabel}`;
    q('#hud-fps').textContent = `${Math.round(snap.fps)} FPS`;

    const missionText = snap.extractionReady
      ? `✅ ALL OBJECTIVES DONE — RETURN TO TENDER!`
      : `RESCUE ${snap.rescued}/${snap.totalRescues} · MINES ${snap.defused}/${snap.totalMines} · HOSTILES ${snap.enemies.length}`;
    q('#hud-mission-pill').textContent = missionText;
    q('#hud-mission-pill').classList.toggle('ready', snap.extractionReady);

    q('#btn-hud-cam').textContent = `CAM: ${snap.cameraMode === 'fpv' ? 'FPV COCKPIT' : 'CHASE'} (V)`;
    this.container.classList.toggle('fpv-mode', snap.cameraMode === 'fpv');
    q('#btn-hud-mute').textContent = snap.muted ? '🔇 MUTED (M)' : '🔊 AUDIO (M)';

    q('#hud-speed').textContent = `${Math.round(snap.speedKnots)} KT`;
    q('#hud-alt').textContent = `${Math.max(0, Math.round(snap.altitudeMeters))} m`;
    q('#hud-thr').textContent = `${Math.round(snap.throttlePct)}%`;

    const hullBar = q('#hud-hull-bar');
    hullBar.style.width = `${Math.max(0, Math.min(100, snap.hullRatio * 100))}%`;
    hullBar.className = `meter-fill ${snap.hullRatio > 0.5 ? 'green' : snap.hullRatio > 0.25 ? 'amber' : 'red'}`;

    q('#hud-heat-bar').style.width = `${Math.min(100, snap.engineHeat * 100)}%`;
    q('#hud-water-badge').classList.toggle('hidden', !snap.isOnWater);
    q('#hud-stall-badge').classList.toggle('hidden', !snap.isStalling);

    q('#crew-pilot-val').textContent = snap.seats.pilot.label;
    q('#crew-gunner-val').textContent = snap.seats.gunner.label;
    q('#crew-ops-val').textContent = snap.seats.ops.label;
    q('#hud-ops-status').textContent = snap.opsStatusText;

    // Ops progress banner
    const opsBanner = q('#hud-ops-banner');
    if (snap.opsActionProgress > 0.01) {
      opsBanner.classList.remove('hidden');
      q('#hud-ops-label').textContent = `${snap.opsActionLabel} ${Math.round(snap.opsActionProgress * 100)}%`;
      q('#hud-ops-fill').style.width = `${Math.min(100, snap.opsActionProgress * 100)}%`;
    } else {
      opsBanner.classList.add('hidden');
    }

    // Reticle screen position
    this.reticleEl.style.left = `${snap.reticleX * 100}%`;
    this.reticleEl.style.top = `${snap.reticleY * 100}%`;

    // 3D Projected Objective & Enemy Markers
    let markersHtml = '';
    for (const obj of snap.objectives) {
      if (obj.completed || !obj.inFront) continue;
      if (obj.screenX < 0.03 || obj.screenX > 0.97 || obj.screenY < 0.06 || obj.screenY > 0.92) continue;
      const cls = obj.type === 'rescue' ? 'm-rescue' : obj.type === 'mine' ? 'm-mine' : 'm-extract';
      const icon = obj.type === 'rescue' ? '🛟' : obj.type === 'mine' ? '💣' : '⚓';
      markersHtml += `
        <div class="world-marker ${cls}" style="left:${obj.screenX * 100}%;top:${obj.screenY * 100}%">
          <div class="wm-diamond">${icon}</div>
          <div class="wm-label">${obj.label} · ${Math.round(obj.distance)}m</div>
        </div>
      `;
    }

    for (const en of snap.enemies) {
      if (!en.inFront) continue;
      if (en.screenX >= 0.02 && en.screenX <= 0.98 && en.screenY >= 0.05 && en.screenY <= 0.95) {
        markersHtml += `
          <div class="world-marker m-enemy" style="left:${en.screenX * 100}%;top:${en.screenY * 100}%">
            <div class="wm-bracket"></div>
            <div class="wm-hp"><i style="width:${Math.max(0, en.hpRatio * 100)}%"></i></div>
            <div class="wm-label">${en.kind === 'fighter' ? 'FIGHTER' : 'GUNBOAT'} ${Math.round(en.distance)}m</div>
          </div>
        `;
      }
      if (
        en.distance < 480 &&
        en.leadScreenX >= 0.03 &&
        en.leadScreenX <= 0.97 &&
        en.leadScreenY >= 0.05 &&
        en.leadScreenY <= 0.95
      ) {
        markersHtml += `<div class="lead-pip" style="left:${en.leadScreenX * 100}%;top:${en.leadScreenY * 100}%"></div>`;
      }
    }
    this.markersLayer.innerHTML = markersHtml;

    // Draw Circular Marine Radar
    this.drawRadar(snap, islands);

    // End modal
    const endModal = q('#hud-end-modal');
    if (snap.missionState !== 'playing') {
      endModal.classList.remove('hidden');
      q('#end-title').textContent = snap.missionState === 'victory' ? 'MISSION ACCOMPLISHED!' : 'AIRCRAFT LOST';
      q('#end-summary').textContent = `Rescued: ${snap.rescued}/${snap.totalRescues} · Mines Defused: ${snap.defused}/${snap.totalMines} · Hostiles Destroyed: ${snap.enemiesDestroyed} · Time: ${Math.round(snap.missionTime)}s · Score: ${snap.score}`;
    } else {
      endModal.classList.add('hidden');
    }
  }

  private drawRadar(snap: HudSnapshot, islands: IslandInfo[]): void {
    const ctx = this.radarCtx;
    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = w / 2 - 4;
    const range = 1050; // meters

    ctx.clearRect(0, 0, w, h);

    // Radar background
    ctx.fillStyle = 'rgba(7, 25, 31, 0.86)';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Grid rings
    ctx.strokeStyle = 'rgba(56, 242, 166, 0.25)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 1]) {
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

    const toRadar = (wx: number, wz: number) => {
      const dx = wx - snap.shipX;
      const dz = wz - snap.shipZ;
      // Rotate into ship heading-up coordinates
      const cos = Math.cos(snap.shipHeadingRad);
      const sin = Math.sin(snap.shipHeadingRad);
      const rx = dx * cos - dz * sin;
      const rz = dx * sin + dz * cos;
      const sx = cx + (rx / range) * r;
      const sy = cy + (rz / range) * r;
      // Clamp inside radar circle
      const d = Math.hypot(sx - cx, sy - cy);
      if (d > r - 4) {
        const k = (r - 4) / d;
        return { x: cx + (sx - cx) * k, y: cy + (sy - cy) * k };
      }
      return { x: sx, y: sy };
    };

    // Islands
    ctx.fillStyle = 'rgba(72, 168, 104, 0.35)';
    for (const isl of islands) {
      const p = toRadar(isl.x, isl.z);
      const ir = Math.max(3, (isl.radius / range) * r);
      ctx.beginPath();
      ctx.arc(p.x, p.y, ir, 0, Math.PI * 2);
      ctx.fill();
    }

    // Objectives
    for (const obj of snap.objectives) {
      if (obj.completed) continue;
      const p = toRadar(obj.x, obj.z);
      ctx.fillStyle = obj.type === 'rescue' ? '#ffa62b' : obj.type === 'mine' ? '#ff4d4d' : '#38f2a6';
      ctx.beginPath();
      ctx.arc(p.x, p.y, obj.type === 'extract' ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemies
    ctx.fillStyle = '#ff3b30';
    for (const en of snap.enemies) {
      const p = toRadar(en.x, en.z);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 4);
      ctx.lineTo(p.x - 3.5, p.y + 3);
      ctx.lineTo(p.x + 3.5, p.y + 3);
      ctx.closePath();
      ctx.fill();
    }

    // Player icon at center
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx - 4, cy + 4);
    ctx.lineTo(cx + 4, cy + 4);
    ctx.closePath();
    ctx.fill();
  }
}
