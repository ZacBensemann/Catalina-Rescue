import * as THREE from 'three';
import { AirframeVariant } from '../types';

export interface CatalinaPBRMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createSoftParticleTexture(
  innerColor = 'rgba(255,255,255,1)',
  midColor = 'rgba(255,255,255,0.45)'
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.38, midColor);
  grad.addColorStop(0.75, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createCatalinaPBRMaps(variant: AirframeVariant): CatalinaPBRMaps {
  const size = 1024;

  // 1. Albedo Canvas
  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;

  // 2. Bump Canvas (panel seams recessed dark, rivets raised bright)
  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d')!;

  // 3. Roughness Canvas (painted aluminum ~0.48, chipped metal edges shiny ~0.22, oil streaks matte ~0.78)
  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  // Authentic WWII US Navy Pacific Intermediate Blue-Grey / Gunship Slate / Sea-Blue
  const baseHex =
    variant === 'gunship' ? '#2a343d' : variant === 'scout' ? '#2e4e68' : '#4b6172';

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#7e7e7e'; // ~0.49 roughness
  rCtx.fillRect(0, 0, size, size);

  // Micro-brushed aluminum & salt-spray weathering across panels
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 6 + Math.random() * 68;
    const h = 2 + Math.random() * 14;
    const light = Math.random() > 0.5;
    aCtx.fillStyle = light ? 'rgba(225,238,248,0.032)' : 'rgba(12,20,28,0.045)';
    aCtx.fillRect(x, y, w, h);

    rCtx.fillStyle = light ? 'rgba(200,200,200,0.06)' : 'rgba(60,60,60,0.06)';
    rCtx.fillRect(x, y, w, h);
  }

  // Subtle oil & exhaust grime streaks
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 35 + Math.random() * 110;
    const grad = aCtx.createLinearGradient(x, y, x, y + len);
    grad.addColorStop(0, 'rgba(18, 16, 14, 0.24)');
    grad.addColorStop(1, 'rgba(18, 16, 14, 0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(x, y, 4 + Math.random() * 8, len);

    rCtx.fillStyle = 'rgba(215,215,215,0.22)';
    rCtx.fillRect(x, y, 5, len * 0.7);
  }

  // Sheet-metal panel seams (128px grid with staggered joints)
  const step = 128;
  for (let x = 0; x <= size; x += step) {
    aCtx.strokeStyle = 'rgba(16, 24, 32, 0.55)';
    aCtx.lineWidth = 2;
    aCtx.beginPath();
    aCtx.moveTo(x, 0);
    aCtx.lineTo(x, size);
    aCtx.stroke();

    // Subtle bare-aluminum paint chipping along panel edge
    aCtx.strokeStyle = 'rgba(210, 224, 234, 0.16)';
    aCtx.lineWidth = 1;
    aCtx.beginPath();
    aCtx.moveTo(x + 2, 0);
    aCtx.lineTo(x + 2, size);
    aCtx.stroke();

    bCtx.strokeStyle = '#2a2a2a';
    bCtx.lineWidth = 2.5;
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, size);
    bCtx.stroke();

    rCtx.strokeStyle = '#383838'; // shiny worn edge
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    rCtx.moveTo(x + 2, 0);
    rCtx.lineTo(x + 2, size);
    rCtx.stroke();
  }

  for (let y = 0; y <= size; y += step) {
    aCtx.strokeStyle = 'rgba(16, 24, 32, 0.5)';
    aCtx.lineWidth = 2;
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(size, y);
    aCtx.stroke();

    bCtx.strokeStyle = '#2a2a2a';
    bCtx.lineWidth = 2.5;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(size, y);
    bCtx.stroke();
  }

  // Raised aircraft rivets along every seam
  for (let x = 8; x < size; x += step) {
    for (let y = 10; y < size; y += 16) {
      aCtx.fillStyle = 'rgba(225, 236, 244, 0.25)';
      aCtx.beginPath();
      aCtx.arc(x, y, 1.5, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = '#cfcfcf';
      bCtx.beginPath();
      bCtx.arc(x, y, 1.8, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  const wrap = (c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.anisotropy = 8;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  return {
    map: wrap(albedoC, true),
    bumpMap: wrap(bumpC, false),
    roughnessMap: wrap(roughC, false),
  };
}

export function createTerrainDetailMaps(): { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  // Organic volcanic rock & foliage grain
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1 + Math.random() * 5;
    const v = Math.floor(80 + Math.random() * 110);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, Math.PI * 2);
    bCtx.fill();

    const rv = Math.floor(170 + Math.random() * 75);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, r * 2, r * 2);
  }

  const wrap = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(14, 14);
    t.anisotropy = 4;
    return t;
  };

  return { bumpMap: wrap(bumpC), roughnessMap: wrap(roughC) };
}

export function createRoundelTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#183054';
  ctx.fillRect(14, 96, 228, 64);

  ctx.fillStyle = '#e8edf2';
  ctx.fillRect(22, 106, 212, 44);

  ctx.fillStyle = '#183054';
  ctx.beginPath();
  ctx.arc(128, 128, 64, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#edf2f7';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const outerA = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    const innerA = outerA + Math.PI / 5;
    const ox = 128 + Math.cos(outerA) * 52;
    const oy = 128 + Math.sin(outerA) * 52;
    const ix = 128 + Math.cos(innerA) * 21;
    const iy = 128 + Math.sin(innerA) * 21;
    if (i === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
    ctx.lineTo(ix, iy);
  }
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class CockpitInstrumentsCanvas {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 256;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.update(80, 35, 0, 0, 0, 0.65);
  }

  private radarSweep = 0;

  public update(
    speedKnots: number,
    altitudeMeters: number,
    pitchRad: number,
    rollRad: number,
    headingDeg: number,
    throttle: number
  ): void {
    const ctx = this.ctx;
    this.radarSweep = (this.radarSweep + 0.14) % (Math.PI * 2);

    // Authentic weathered WWII dark steel cockpit dashboard (matched to Reference Image 3!)
    ctx.fillStyle = '#141918';
    ctx.fillRect(0, 0, 1024, 256);

    ctx.strokeStyle = '#2d3632';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, 1012, 244);

    // Rivets around panel perimeter
    ctx.fillStyle = '#48524c';
    for (let x = 22; x < 1010; x += 48) {
      ctx.beginPath();
      ctx.arc(x, 16, 2.5, 0, Math.PI * 2);
      ctx.arc(x, 240, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Left cluster: Airspeed, Artificial Horizon, Altimeter, Climb/RPM
    this.drawDial(98, 96, 64, 'KNOTS', `${Math.round(speedKnots)}`, (speedKnots / 180) * Math.PI * 1.5 - Math.PI * 1.25);
    this.drawHorizon(252, 106, 76, pitchRad, rollRad);
    this.drawDial(406, 96, 64, 'ALT M', `${Math.round(altitudeMeters)}`, (altitudeMeters / 250) * Math.PI * 1.5 - Math.PI * 1.25);
    this.drawDial(546, 92, 54, 'RPM', `${Math.round(1100 + throttle * 1400)}`, throttle * Math.PI * 1.4 - Math.PI * 1.2);

    // Lower secondary gauges (Oil, Temp, Fuel, Heading)
    this.drawDial(98, 200, 38, 'OIL', '68', -0.4);
    this.drawDial(192, 200, 38, 'TEMP', `${Math.round(140 + throttle * 65)}`, -0.8 + throttle * 1.6);
    this.drawDial(406, 200, 38, 'FUEL', '88%', 0.7);
    this.drawDial(546, 196, 42, 'HDG', `${String(Math.round(headingDeg)).padStart(3, '0')}`, ((headingDeg - 90) * Math.PI) / 180);

    // Center-Right Glowing Green Sweeping Marine Radar CRT (just like Reference Image 3!)
    const rcx = 716;
    const rcy = 128;
    const rr = 82;
    ctx.save();
    ctx.beginPath();
    ctx.arc(rcx, rcy, rr, 0, Math.PI * 2);
    ctx.fillStyle = '#062116';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#333d39';
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56, 242, 146, 0.35)';
    ctx.lineWidth = 1.5;
    for (const f of [0.33, 0.66, 0.94]) {
      ctx.beginPath();
      ctx.arc(rcx, rcy, rr * f, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(rcx - rr, rcy);
    ctx.lineTo(rcx + rr, rcy);
    ctx.moveTo(rcx, rcy - rr);
    ctx.lineTo(rcx, rcy + rr);
    ctx.stroke();

    // Sweeping phosphor wedge
    ctx.fillStyle = 'rgba(56, 242, 146, 0.28)';
    ctx.beginPath();
    ctx.moveTo(rcx, rcy);
    ctx.arc(rcx, rcy, rr - 3, this.radarSweep - 0.55, this.radarSweep);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#52ffa8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(rcx, rcy);
    ctx.lineTo(rcx + Math.cos(this.radarSweep) * (rr - 4), rcy + Math.sin(this.radarSweep) * (rr - 4));
    ctx.stroke();
    ctx.restore();

    // Far-right twin engine boost & manifold gauges
    this.drawDial(886, 86, 56, 'BOOST', `${Math.round(throttle * 100)}%`, throttle * Math.PI * 1.4 - Math.PI * 1.2);
    this.drawDial(886, 192, 46, 'VOLTS', '24V', 0.45);

    this.texture.needsUpdate = true;
  }

  private drawDial(cx: number, cy: number, r: number, title: string, valueText: string, needleAngle: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0b1115';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#8b6d37';
    ctx.stroke();

    ctx.strokeStyle = '#73e2b7';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16));
      ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
      ctx.stroke();
    }

    ctx.fillStyle = '#8ec7b5';
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(title, cx, cy - 26);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillText(valueText, cx, cy + 44);

    ctx.strokeStyle = '#ffdf5e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleAngle) * (r - 22), cy + Math.sin(needleAngle) * (r - 22));
    ctx.stroke();

    ctx.fillStyle = '#b88f46';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawHorizon(cx: number, cy: number, r: number, pitchRad: number, rollRad: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(-rollRad);
    const pitchPx = pitchRad * 110;

    ctx.fillStyle = '#1b6e9e';
    ctx.fillRect(-r * 2, -r * 2 + pitchPx, r * 4, r * 2);
    ctx.fillStyle = '#523822';
    ctx.fillRect(-r * 2, pitchPx, r * 4, r * 2);

    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-r, pitchPx);
    ctx.lineTo(r, pitchPx);
    ctx.stroke();

    ctx.restore();

    ctx.strokeStyle = '#ffdf5e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy);
    ctx.lineTo(cx - 8, cy);
    ctx.moveTo(cx + 8, cy);
    ctx.lineTo(cx + 28, cy);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#8b6d37';
    ctx.stroke();
  }
}
