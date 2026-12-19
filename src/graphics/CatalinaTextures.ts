import * as THREE from 'three';
import type { AirframeVariant, CockpitRadarBlip, FlightTelemetry } from '../types';

export interface CatalinaPBRMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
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
  grad.addColorStop(0.36, midColor);
  grad.addColorStop(0.72, 'rgba(255,255,255,0.10)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 2048x2048 procedural PBR maps (Albedo, Bump, Roughness) for the PBY-5A Catalina
 * fuselage & wings: staggered riveted aluminum panels, oil-canning sheen variation,
 * carbon exhaust soot plumes, bare-aluminum edge chipping, salt-spray weathering,
 * non-slip wing walkways, red NO STEP / RESCUE stencils, and VP-54 squadron markings.
 */
export function createCatalinaPBRMaps(variant: AirframeVariant, primary?: number): CatalinaPBRMaps {
  const size = 2048;
  const rand = seededRand(variant === 'gunship' ? 4201 : variant === 'scout' ? 7719 : 1943);

  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  // Authentic WWII US Navy Pacific schemes
  const palette =
    variant === 'gunship'
      ? { base: [44, 55, 65], dark: [31, 40, 48], light: [62, 74, 86], accent: '#b53c2e' }
      : variant === 'scout'
        ? { base: [44, 78, 106], dark: [32, 60, 84], light: [64, 102, 132], accent: '#e8b620' }
        : { base: [108, 127, 137], dark: [57, 79, 96], light: [98, 126, 145], accent: '#e24a38' };

  // Paint the panels beneath the stencils, weathering and identification marks.
  if (primary !== undefined) palette.base = [primary >> 16 & 255, primary >> 8 & 255, primary & 255];
  aCtx.fillStyle = `rgb(${palette.base[0]},${palette.base[1]},${palette.base[2]})`;
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#848484'; // ~0.52 satin naval enamel
  rCtx.fillRect(0, 0, size, size);

  // 1. Staggered aluminum skin panels with subtle per-panel oil-canning sheen variation
  const cols = 8;
  const rows = 16;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = 0; r < rows; r++) {
    const stagger = (r % 2) * (cellW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const px = c * cellW + stagger;
      const py = r * cellH;
      const delta = (rand() - 0.5) * 15;
      const cr = Math.max(0, Math.min(255, Math.round(palette.base[0] + delta)));
      const cg = Math.max(0, Math.min(255, Math.round(palette.base[1] + delta)));
      const cb = Math.max(0, Math.min(255, Math.round(palette.base[2] + delta * 1.05)));

      aCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
      aCtx.fillRect(px + 2, py + 2, cellW - 4, cellH - 4);

      // Subtle oil-canning metallic gradient across each panel
      const og = aCtx.createLinearGradient(px, py, px + cellW, py + cellH);
      og.addColorStop(0, 'rgba(235,245,255,0.045)');
      og.addColorStop(0.5, 'rgba(10,18,26,0.03)');
      og.addColorStop(1, 'rgba(220,235,248,0.04)');
      aCtx.fillStyle = og;
      aCtx.fillRect(px + 2, py + 2, cellW - 4, cellH - 4);

      // Slight roughness variation per skin sheet
      const rVal = Math.round(115 + (rand() - 0.5) * 34);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(px + 2, py + 2, cellW - 4, cellH - 4);

      // Recessed panel seam
      aCtx.strokeStyle = 'rgba(14, 22, 30, 0.58)';
      aCtx.lineWidth = 2.5;
      aCtx.strokeRect(px, py, cellW, cellH);

      bCtx.strokeStyle = '#262626';
      bCtx.lineWidth = 3;
      bCtx.strokeRect(px, py, cellW, cellH);

      // Subtle bare-aluminum paint wear along panel edges
      if (rand() > 0.32) {
        aCtx.strokeStyle = 'rgba(206, 220, 232, 0.22)';
        aCtx.lineWidth = 1.6;
        aCtx.beginPath();
        aCtx.moveTo(px + 3, py + 3);
        aCtx.lineTo(px + cellW - 3, py + 3);
        aCtx.stroke();

        rCtx.strokeStyle = '#363636'; // shiny bare metal edge
        rCtx.lineWidth = 2.2;
        rCtx.beginPath();
        rCtx.moveTo(px + 3, py + 3);
        rCtx.lineTo(px + cellW - 3, py + 3);
        rCtx.stroke();
      }
    }
  }

  // 2. Micro-brushed aluminum grain & salt-spray streaks
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 4 + rand() * 38;
    const h = 2 + rand() * 24;
    const isSalt = rand() > 0.52;
    aCtx.fillStyle = isSalt ? 'rgba(224,238,248,0.032)' : 'rgba(14,22,30,0.042)';
    aCtx.fillRect(x, y, w, h);

    rCtx.fillStyle = isSalt ? 'rgba(205,205,205,0.055)' : 'rgba(65,65,65,0.055)';
    rCtx.fillRect(x, y, w, h);
  }

  // Salt spray vertical/airflow streaks
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 60 + rand() * 190;
    const grad = aCtx.createLinearGradient(x, y, x, y + len);
    grad.addColorStop(0, 'rgba(218, 234, 244, 0.14)');
    grad.addColorStop(1, 'rgba(218, 234, 244, 0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(x, y, 2 + rand() * 5, len);
  }

  // Keep the lower strip clean. It tiles six times across the wing and
  // once on the fin, so soot there would repeat well beyond the engines.
  const sootOrigins = [
    { x: size * 0.28, y: size * 0.18, spread: 155, len: 680 },
    { x: size * 0.72, y: size * 0.18, spread: 155, len: 680 },
  ];
  for (const s of sootOrigins) {
    aCtx.save();
    for (let layer = 0; layer < 4; layer++) {
      const wTop = 34 + layer * 22;
      const wBot = s.spread + layer * 42;
      const len = s.len * (0.65 + layer * 0.14);
      const grad = aCtx.createLinearGradient(s.x, s.y, s.x, s.y + len);
      grad.addColorStop(0, `rgba(18, 16, 14, ${0.42 - layer * 0.08})`);
      grad.addColorStop(0.35, `rgba(28, 24, 20, ${0.28 - layer * 0.05})`);
      grad.addColorStop(0.75, `rgba(38, 34, 28, ${0.12 - layer * 0.02})`);
      grad.addColorStop(1, 'rgba(30, 26, 22, 0)');

      aCtx.fillStyle = grad;
      aCtx.beginPath();
      aCtx.moveTo(s.x - wTop * 0.5, s.y);
      aCtx.lineTo(s.x + wTop * 0.5, s.y);
      aCtx.lineTo(s.x + wBot * 0.5, s.y + len);
      aCtx.lineTo(s.x - wBot * 0.5, s.y + len);
      aCtx.closePath();
      aCtx.fill();

      // Carbon soot is ultra-matte on roughness map
      const rGrad = rCtx.createLinearGradient(s.x, s.y, s.x, s.y + len);
      rGrad.addColorStop(0, 'rgba(235, 235, 235, 0.55)');
      rGrad.addColorStop(1, 'rgba(235, 235, 235, 0)');
      rCtx.fillStyle = rGrad;
      rCtx.beginPath();
      rCtx.moveTo(s.x - wTop * 0.5, s.y);
      rCtx.lineTo(s.x + wTop * 0.5, s.y);
      rCtx.lineTo(s.x + wBot * 0.5, s.y + len);
      rCtx.lineTo(s.x - wBot * 0.5, s.y + len);
      rCtx.closePath();
      rCtx.fill();
    }
    aCtx.restore();
  }

  // 4. Chipped bare-aluminum wear patches along leading edges & service hatches
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = (Math.floor(rand() * rows) * cellH) + (rand() - 0.5) * 10;
    const rw = 4 + rand() * 22;
    const rh = 2 + rand() * 7;
    aCtx.fillStyle = 'rgba(210, 222, 230, 0.38)';
    aCtx.fillRect(x, y, rw, rh);
    rCtx.fillStyle = 'rgba(42, 42, 42, 0.72)';
    rCtx.fillRect(x, y, rw, rh);
    bCtx.fillStyle = 'rgba(105, 105, 105, 0.5)';
    bCtx.fillRect(x, y, rw, rh);
  }

  // 5. Non-slip black wing walkways + Red NO STEP / RESCUE & VP-54 stencil markings
  aCtx.save();
  for (const wx of [size * 0.14, size * 0.82]) {
    aCtx.fillStyle = 'rgba(22, 26, 29, 0.78)';
    aCtx.fillRect(wx, size * 0.14, 72, 460);
    aCtx.strokeStyle = 'rgba(220, 198, 72, 0.55)';
    aCtx.lineWidth = 4;
    aCtx.strokeRect(wx + 4, size * 0.14 + 4, 64, 452);

    rCtx.fillStyle = '#e8e8e8'; // coarse matte grit
    rCtx.fillRect(wx, size * 0.14, 72, 460);
  }

  // Red NO STEP & RESCUE stencils
  aCtx.font = 'bold 28px Consolas, monospace';
  aCtx.fillStyle = 'rgba(216, 62, 46, 0.78)';
  aCtx.textAlign = 'center';
  for (const sx of [size * 0.22, size * 0.78]) {
    aCtx.fillText('NO STEP', sx, size * 0.44);
    aCtx.strokeStyle = 'rgba(216, 62, 46, 0.72)';
    aCtx.lineWidth = 3;
    aCtx.strokeRect(sx - 76, size * 0.44 - 28, 152, 38);
  }

  // VP-54 Squadron Hull Markings & Rescue Arrow
  aCtx.font = 'bold 64px Impact, Arial Black, sans-serif';
  aCtx.fillStyle = 'rgba(232, 238, 242, 0.72)';
  aCtx.fillText('VP-54', size * 0.5, size * 0.56);
  aCtx.font = 'bold 24px Consolas, monospace';
  aCtx.fillStyle = 'rgba(235, 196, 68, 0.75)';
  aCtx.fillText('US NAVY  •  PBY-5A  •  RESCUE', size * 0.5, size * 0.59);
  aCtx.restore();

  // 6. Raised aircraft rivets along panel seams
  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    for (let x = 14; x < size; x += 22) {
      aCtx.fillStyle = 'rgba(225, 238, 248, 0.22)';
      aCtx.beginPath();
      aCtx.arc(x, y + 9, 2.0, 0, Math.PI * 2);
      aCtx.arc(x, y + cellH - 9, 2.0, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = '#d2d2d2';
      bCtx.beginPath();
      bCtx.arc(x, y + 9, 2.2, 0, Math.PI * 2);
      bCtx.arc(x, y + cellH - 9, 2.2, 0, Math.PI * 2);
      bCtx.fill();
    }

    const stagger = (r % 2) * (cellW * 0.5);
    for (let c = 0; c < cols; c++) {
      const x = (c * cellW + stagger) % size;
      for (let ry = y + 14; ry < y + cellH - 8; ry += 22) {
        aCtx.fillStyle = 'rgba(225, 238, 248, 0.20)';
        aCtx.beginPath();
        aCtx.arc(x + 9, ry, 1.9, 0, Math.PI * 2);
        aCtx.fill();

        bCtx.fillStyle = '#d0d0d0';
        bCtx.beginPath();
        bCtx.arc(x + 9, ry, 2.1, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  const wrap = (c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1.5, 1.5);
    t.anisotropy = 8;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: wrap(albedoC, true),
    bumpMap: wrap(bumpC, false),
    roughnessMap: wrap(roughC, false),
  };
}

/**
 * Crisp 512x512 WWII US Navy Star-and-Bar roundel with subtle weathered paint wear.
 */
export function createRoundelTexture(): THREE.CanvasTexture {
  const size = 512;
  const rand = seededRand(1944);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Outer navy blue bar border
  ctx.fillStyle = '#152c4e';
  ctx.fillRect(24, 192, 464, 128);

  // Inner white bars
  ctx.fillStyle = '#e7edf2';
  ctx.fillRect(38, 208, 436, 96);

  // Center navy blue circle
  ctx.fillStyle = '#152c4e';
  ctx.beginPath();
  ctx.arc(256, 256, 128, 0, Math.PI * 2);
  ctx.fill();

  // Crisp 5-point white star
  ctx.fillStyle = '#edf2f7';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const outerA = -Math.PI / 2 + (i * Math.PI * 2) / 5;
    const innerA = outerA + Math.PI / 5;
    const ox = 256 + Math.cos(outerA) * 108;
    const oy = 256 + Math.sin(outerA) * 108;
    const ix = 256 + Math.cos(innerA) * 42;
    const iy = 256 + Math.sin(innerA) * 42;
    if (i === 0) ctx.moveTo(ox, oy);
    else ctx.lineTo(ox, oy);
    ctx.lineTo(ix, iy);
  }
  ctx.closePath();
  ctx.fill();

  // Subtle salt-spray & weathered paint scratches
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(65, 86, 102, 0.22)' : 'rgba(20, 28, 36, 0.16)';
    ctx.fillRect(x, y, 3 + rand() * 18, 1.5 + rand() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 512x512 radial-gradient motion-blurred 3-blade propeller disc with yellow warning tips.
 */
export function createPropBlurTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.48;

  ctx.clearRect(0, 0, size, size);

  // Subtle translucent full-circle air-disc sheen
  const baseGrad = ctx.createRadialGradient(cx, cy, maxR * 0.12, cx, cy, maxR);
  baseGrad.addColorStop(0, 'rgba(30, 34, 38, 0.35)');
  baseGrad.addColorStop(0.55, 'rgba(180, 196, 208, 0.14)');
  baseGrad.addColorStop(0.86, 'rgba(210, 224, 232, 0.08)');
  baseGrad.addColorStop(1, 'rgba(210, 224, 232, 0)');
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
  ctx.fill();

  // 3 swept dark-steel blade motion-blur wedges
  for (let i = 0; i < 3; i++) {
    const baseAngle = (i * Math.PI * 2) / 3;
    for (let s = -10; s <= 10; s++) {
      const frac = 1 - Math.abs(s) / 11;
      const a0 = baseAngle + s * 0.042;
      const a1 = a0 + 0.055;
      ctx.fillStyle = `rgba(18, 22, 26, ${(0.53 * frac * frac).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR * 0.96, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Iconic WWII yellow warning tip ring!
  const tipGrad = ctx.createRadialGradient(cx, cy, maxR * 0.84, cx, cy, maxR * 0.99);
  tipGrad.addColorStop(0, 'rgba(247, 201, 72, 0)');
  tipGrad.addColorStop(0.35, 'rgba(247, 201, 72, 0.23)');
  tipGrad.addColorStop(0.75, 'rgba(255, 220, 96, 0.31)');
  tipGrad.addColorStop(1, 'rgba(247, 201, 72, 0)');
  ctx.fillStyle = tipGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, maxR * 0.99, 0, Math.PI * 2);
  ctx.fill();

  // Hub shadow
  const hubGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, maxR * 0.22);
  hubGrad.addColorStop(0, 'rgba(12, 15, 18, 0.65)');
  hubGrad.addColorStop(1, 'rgba(12, 15, 18, 0)');
  ctx.fillStyle = hubGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, maxR * 0.22, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 1024x1024 Olive-Drab WWII painted cockpit metal with raised rivet rows & chipped brass/steel wear.
 */
export function createCockpitFramePBRMaps(): CatalinaPBRMaps {
  const size = 1024;
  const rand = seededRand(1942);

  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  // Authentic US Navy WWII Interior Zinc-Chromate Olive Drab
  aCtx.fillStyle = '#645f48';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#929292'; // matte olive paint
  rCtx.fillRect(0, 0, size, size);

  // Subtle mottled paint & oil wear
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 6 + rand() * 34;
    const h = 4 + rand() * 24;
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(92, 102, 74, 0.07)' : 'rgba(24, 28, 20, 0.08)';
    aCtx.fillRect(x, y, w, h);
    rCtx.fillStyle = rand() > 0.5 ? 'rgba(180,180,180,0.06)' : 'rgba(85,85,85,0.06)';
    rCtx.fillRect(x, y, w, h);
  }

  // Structural metal ribs & chipped steel/brass edges
  const step = 128;
  const dome=bCtx.createRadialGradient(0,0,0,0,0,5);
  dome.addColorStop(0,'#ececec');
  dome.addColorStop(.64,'#cfcfcf');
  dome.addColorStop(.92,'#ababab');
  dome.addColorStop(1,'#808080');
  bCtx.fillStyle=dome;
  for (let y = 0; y < size; y += step) {
    // Contact shade falls off on both sides of the folded seam, including
    // at the repeat boundary. The narrow worn lip catches light separately.
    const recess=aCtx.createLinearGradient(0,y,0,y+step);
    recess.addColorStop(0,'rgba(14,17,12,.45)');
    recess.addColorStop(.11,'rgba(14,17,12,.10)');
    recess.addColorStop(.26,'rgba(14,17,12,0)');
    recess.addColorStop(.88,'rgba(14,17,12,0)');
    recess.addColorStop(1,'rgba(14,17,12,.25)');
    aCtx.fillStyle=recess;
    aCtx.fillRect(0,y,size,step);
    aCtx.strokeStyle = 'rgba(20, 24, 18, 0.65)';
    aCtx.lineWidth = 4;
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(size, y);
    aCtx.stroke();

    // Chipped brass/bare-steel edge highlight
    aCtx.strokeStyle = 'rgba(196, 184, 146, 0.34)';
    aCtx.lineWidth = 2.5;
    aCtx.beginPath();
    aCtx.moveTo(0, y + 4);
    aCtx.lineTo(size, y + 4);
    aCtx.stroke();

    bCtx.strokeStyle = '#2c2c2c';
    bCtx.lineWidth = 4;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(size, y);
    bCtx.stroke();

    rCtx.strokeStyle = '#383838';
    rCtx.lineWidth = 4;
    rCtx.beginPath();
    rCtx.moveTo(0, y + 4);
    rCtx.lineTo(size, y + 4);
    rCtx.stroke();

    // Round the bump profile without adding another material or texture.
    for (let x = 16; x < size; x += 32) {
      // Dark underside shadow
      aCtx.fillStyle = 'rgba(18, 22, 16, 0.62)';
      aCtx.beginPath();
      aCtx.arc(x + 1.5, y + 20.5, 5.2, 0, Math.PI * 2);
      aCtx.fill();

      // Olive/chipped rivet head
      aCtx.fillStyle = rand() > 0.35 ? '#5b664e' : '#a8a086';
      aCtx.beginPath();
      aCtx.arc(x, y + 19, 4.6, 0, Math.PI * 2);
      aCtx.fill();

      // Specular glint on rivet dome
      aCtx.fillStyle = 'rgba(230, 228, 210, 0.45)';
      aCtx.beginPath();
      aCtx.arc(x - 1.3, y + 17.5, 1.8, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.translate(x,y+19);
      bCtx.fillRect(-5,-5,10,10);
      bCtx.translate(-x,-y-19);

      rCtx.fillStyle = '#444444';
      rCtx.beginPath();
      rCtx.arc(x, y + 19, 4.5, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  // Random edge chips
  for (let i = 0; i < 110; i++) {
    const x = rand() * size;
    const y = rand() * size;
    aCtx.fillStyle = rand() > 0.4 ? 'rgba(185, 178, 152, 0.42)' : 'rgba(162, 136, 78, 0.35)';
    const w=4 + rand()*14, h=2 + rand()*5;
    aCtx.fillRect(x, y, w, h);
    rCtx.fillStyle = '#323232';
    rCtx.fillRect(x, y, w, h);
  }

  const wrap = (c: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    t.anisotropy = 8;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: wrap(albedoC, true),
    bumpMap: wrap(bumpC, false),
    roughnessMap: wrap(roughC, false),
  };
}

/**
 * 1024x512 crisp high-DPI live WWII cockpit dashboard panel matching 1_mayday_pacific_fpv.jpg:
 * 12 authentic backlit analog dials + STALL warning lamp + live sweeping green phosphor Marine Radar CRT
 * that renders real CockpitRadarBlip[] targets!
 */
export class CockpitInstrumentsCanvas {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private radarSweep = 0;
  private stallBlinkTime = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;

    this.update(
      {
        airspeedMs: 44,
        airspeedKnots: 86,
        verticalSpeedMs: 0,
        altitudeMeters: 35,
        aoaDeg: 3.5,
        sideslipDeg: 0,
        gForce: 1.0,
        bankDeg: 0,
        pitchDeg: 0,
        headingDeg: 0,
        flaps: 0,
        trimPitch: 0,
        isStalling: false,
        stallMargin: 1,
        isOnWater: false,
        isPlaning: false,
        isInverted: false,
        aileronDeflection: 0,
        elevatorDeflection: 0,
        rudderDeflection: 0,
      },
      0.68,
      0,
      [],
      0.016
    );
  }

  public update(
    telemetry: FlightTelemetry,
    throttle: number,
    engineHeat: number,
    radarBlips: CockpitRadarBlip[] = [],
    dt = 0.05
  ): void {
    const ctx = this.ctx;
    this.radarSweep = (this.radarSweep + dt * 2.4) % (Math.PI * 2);
    this.stallBlinkTime += dt;

    // 1. Matte black-olive weathered steel panel backing
    const bgGrad = ctx.createLinearGradient(0, 0, 0, 512);
    bgGrad.addColorStop(0, '#474039');
    bgGrad.addColorStop(0.5, '#36312d');
    bgGrad.addColorStop(1, '#232321');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1024, 512);

    // Subtle panel divider seams & mounting screws
    ctx.strokeStyle = '#2a332f';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 1008, 496);

    ctx.strokeStyle = '#202825';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(568, 22);
    ctx.lineTo(568, 490);
    ctx.moveTo(766, 22);
    ctx.lineTo(766, 490);
    ctx.stroke();

    // Perimeter bezel rivets
    ctx.fillStyle = '#47524c';
    for (let x = 24; x < 1010; x += 54) {
      ctx.beginPath();
      ctx.arc(x, 18, 3.2, 0, Math.PI * 2);
      ctx.arc(x, 494, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Top Annunciator Lamp Strip + Glowing Red STALL Warning Lamp
    const stallFlash = telemetry.isStalling && Math.sin(this.stallBlinkTime * 18) > -0.2;
    const lamps: Array<{ x: number; label: string; on: boolean; color: string }> = [
      { x: 118, label: 'STALL', on: stallFlash, color: '#ff2b2b' },
      { x: 204, label: 'ENG HOT', on: engineHeat > 0.72, color: '#ff8a1f' },
      { x: 290, label: 'WATER', on: telemetry.isOnWater, color: '#38d9f2' },
      { x: 376, label: 'FLAPS', on: telemetry.flaps > 0.1, color: '#f4c842' },
      { x: 462, label: 'INVRT', on: telemetry.isInverted, color: '#ff5252' },
    ];
    for (const lamp of lamps) {
      ctx.save();
      ctx.fillStyle = '#0a0d0c';
      ctx.fillRect(lamp.x - 34, 24, 68, 26);
      ctx.strokeStyle = '#3b4440';
      ctx.lineWidth = 2;
      ctx.strokeRect(lamp.x - 34, 24, 68, 26);

      if (lamp.on) {
        ctx.shadowColor = lamp.color;
        ctx.shadowBlur = 14;
        ctx.fillStyle = lamp.color;
        ctx.fillRect(lamp.x - 30, 28, 60, 18);
        ctx.fillStyle = '#ffffff';
      } else {
        ctx.fillStyle = '#242b28';
        ctx.fillRect(lamp.x - 30, 28, 60, 18);
        ctx.fillStyle = '#62706a';
      }
      ctx.shadowBlur = 0;
      ctx.font = 'bold 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lamp.label, lamp.x, 41);
      ctx.restore();
    }

    // =========================================================================
    // LEFT FLIGHT INSTRUMENT CLUSTER (6 primary flight dials + AoA)
    // =========================================================================
    // 1. Airspeed (KT)
    const iasFrac = THREE.MathUtils.clamp(telemetry.airspeedKnots / 180, 0, 1);
    this.drawAnalogDial(
      106,
      144,
      68,
      'AIRSPEED',
      `${Math.round(telemetry.airspeedKnots)} KT`,
      iasFrac * Math.PI * 1.6 - Math.PI * 1.3,
      { greenArc: [0.28, 0.78], redArc: [0.82, 1.0], ticks: 18 }
    );

    // 2. Artificial Horizon (with pitch ladder & roll bank index)
    this.drawArtificialHorizon(
      276,
      148,
      78,
      THREE.MathUtils.degToRad(telemetry.pitchDeg),
      THREE.MathUtils.degToRad(telemetry.bankDeg)
    );

    // 3. Altimeter (m)
    const altFrac = ((telemetry.altitudeMeters % 500) / 500);
    this.drawAnalogDial(
      446,
      144,
      68,
      'ALTITUDE',
      `${Math.round(telemetry.altitudeMeters)}m`,
      altFrac * Math.PI * 2 - Math.PI * 0.5,
      { ticks: 20, secondaryNeedleAngle: (telemetry.altitudeMeters / 2000) * Math.PI * 2 - Math.PI * 0.5 }
    );

    // 4. Turn & Slip Coordinator (with sliding ball!)
    this.drawTurnSlipDial(106, 304, 62, telemetry.bankDeg, telemetry.sideslipDeg);

    // 5. Heading Gyro (rotating compass rose)
    this.drawHeadingGyro(276, 308, 66, telemetry.headingDeg);

    // 6. VSI (Vertical Speed m/s)
    const vsiNorm = THREE.MathUtils.clamp(telemetry.verticalSpeedMs / 25, -1, 1);
    this.drawAnalogDial(
      446,
      304,
      62,
      'CLIMB',
      `${telemetry.verticalSpeedMs >= 0 ? '+' : ''}${Math.round(telemetry.verticalSpeedMs)}`,
      Math.PI + vsiNorm * Math.PI * 0.78,
      { ticks: 16 }
    );

    // 7. AoA & G-Force Dial (bottom left-center)
    const aoaNorm = THREE.MathUtils.clamp((telemetry.aoaDeg + 6) / 28, 0, 1);
    this.drawAnalogDial(
      140,
      432,
      46,
      'AoA / G',
      `${telemetry.gForce.toFixed(1)}G`,
      aoaNorm * Math.PI * 1.4 - Math.PI * 1.2,
      { redArc: [0.76, 1.0], ticks: 12, accentColor: telemetry.isStalling ? '#ff3b30' : '#ffdf5e' }
    );

    // 8. Flaps Position Indicator (bottom center)
    this.drawFlapsDial(276, 432, 46, telemetry.flaps);

    // Toggle switch & breaker strip under VSI
    this.drawSwitchBank(370, 404, 174, 64);

    // =========================================================================
    // CENTER-RIGHT: LIVE SWEEPING GREEN PHOSPHOR MARINE RADAR CRT (Image 3!)
    // =========================================================================
    this.drawMarineRadarCRT(666, 206, 86, radarBlips);

    // Knobs & gain switches below CRT
    this.drawSwitchBank(588, 336, 156, 128);

    // =========================================================================
    // FAR-RIGHT: TWIN ENGINE INSTRUMENT CLUSTER (RPM, BOOST, OIL TEMP, FUEL)
    // =========================================================================
    // 9. Twin Engine RPM (Dual L/R needles)
    const rpmVal = Math.round(1050 + throttle * 1650);
    const rpmAngle = throttle * Math.PI * 1.5 - Math.PI * 1.25;
    this.drawAnalogDial(
      854,
      118,
      62,
      'RPM L/R',
      `${rpmVal}`,
      rpmAngle,
      {
        greenArc: [0.35, 0.84],
        redArc: [0.88, 1.0],
        ticks: 16,
        secondaryNeedleAngle: rpmAngle + 0.045,
      }
    );

    // 10. Manifold Boost
    const boostInHg = Math.round(18 + throttle * 32);
    this.drawAnalogDial(
      952,
      218,
      54,
      'BOOST',
      `${boostInHg}"`,
      throttle * Math.PI * 1.45 - Math.PI * 1.22,
      { redArc: [0.85, 1.0], ticks: 14 }
    );

    // 11. Oil Temp
    const oilTemp = Math.round(62 + throttle * 36 + engineHeat * 42);
    const oilFrac = THREE.MathUtils.clamp((oilTemp - 40) / 110, 0, 1);
    this.drawAnalogDial(
      834,
      258,
      52,
      'OIL °C',
      `${oilTemp}°`,
      oilFrac * Math.PI * 1.4 - Math.PI * 1.2,
      { redArc: [0.78, 1.0], ticks: 12, accentColor: engineHeat > 0.72 ? '#ff4f38' : '#ffdf5e' }
    );

    // 12. Fuel Gauge
    this.drawAnalogDial(
      894,
      392,
      56,
      'FUEL',
      '84%',
      0.84 * Math.PI * 1.4 - Math.PI * 1.2,
      { greenArc: [0.22, 1.0], redArc: [0, 0.18], ticks: 12 }
    );

    // Skylight drifting across the dial glass as the aircraft banks.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const x = 320 + 190 * Math.sin(telemetry.bankDeg * Math.PI / 180);
    const glare = ctx.createLinearGradient(x-400, 0, x+190, 512);
    glare.addColorStop(0, 'rgba(255,213,149,0.15)');
    glare.addColorStop(0.3, 'rgba(255,226,193,0.04)');
    glare.addColorStop(0.32, 'rgba(255,240,199,0.07)');
    glare.addColorStop(0.6, 'rgba(196,210,216,0)');
    ctx.fillStyle = glare;
    ctx.fillRect(0,0,1024,512);
    ctx.restore();
    this.texture.needsUpdate = true;
  }

  private drawAnalogDial(
    cx: number,
    cy: number,
    r: number,
    title: string,
    valueText: string,
    needleAngle: number,
    opts?: {
      greenArc?: [number, number];
      redArc?: [number, number];
      ticks?: number;
      secondaryNeedleAngle?: number;
      accentColor?: string;
    }
  ): void {
    const ctx = this.ctx;
    ctx.save();

    // Outer metallic gunmetal/brass bezel
    ctx.beginPath();
    ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
    ctx.fillStyle = '#242b28';
    ctx.fill();

    // Dark backlit instrument face
    const faceGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    faceGrad.addColorStop(0, '#2a2622');
    faceGrad.addColorStop(1, '#101414');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = faceGrad;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#6f5c37';
    ctx.stroke();

    // Colored operational arcs
    const startA = -Math.PI * 1.25;
    const spanA = Math.PI * 1.5;
    if (opts?.greenArc) {
      ctx.strokeStyle = 'rgba(72, 224, 148, 0.72)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 9, startA + opts.greenArc[0] * spanA, startA + opts.greenArc[1] * spanA);
      ctx.stroke();
    }
    if (opts?.redArc) {
      ctx.strokeStyle = 'rgba(255, 68, 56, 0.85)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 9, startA + opts.redArc[0] * spanA, startA + opts.redArc[1] * spanA);
      ctx.stroke();
    }

    // Phosphor-tinted WWII tick marks
    const tickCount = opts?.ticks ?? 16;
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      const major = i % 2 === 0;
      ctx.strokeStyle = major ? '#d7f4dd' : 'rgba(152, 208, 178, 0.55)';
      ctx.lineWidth = major ? 2.2 : 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - (major ? 14 : 10)), cy + Math.sin(a) * (r - (major ? 14 : 10)));
      ctx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      ctx.stroke();
    }

    // Title & crisp digital-style backlit readout
    ctx.fillStyle = '#97cbb4';
    ctx.font = `bold ${Math.max(10, Math.round(r * 0.21))}px Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(title, cx, cy - r * 0.34);

    ctx.fillStyle = '#f2f7f5';
    ctx.font = `bold ${Math.max(12, Math.round(r * 0.28))}px Consolas, monospace`;
    ctx.fillText(valueText, cx, cy + r * 0.52);

    // Optional secondary needle (e.g. 1000m altimeter or right engine RPM)
    if (opts?.secondaryNeedleAngle !== undefined) {
      ctx.strokeStyle = '#ff9838';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(
        cx + Math.cos(opts.secondaryNeedleAngle) * (r * 0.56),
        cy + Math.sin(opts.secondaryNeedleAngle) * (r * 0.56)
      );
      ctx.stroke();
    }

    // Main luminous needle
    ctx.strokeStyle = opts?.accentColor ?? '#ffe26a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needleAngle) * (r * 0.16), cy - Math.sin(needleAngle) * (r * 0.16));
    ctx.lineTo(cx + Math.cos(needleAngle) * (r - 14), cy + Math.sin(needleAngle) * (r - 14));
    ctx.stroke();

    // Center cap
    ctx.fillStyle = '#9e8147';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(4.5, r * 0.11), 0, Math.PI * 2);
    ctx.fill();

    // Subtle curved glass reflection
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 3, -Math.PI * 0.85, -Math.PI * 0.25);
    ctx.stroke();

    ctx.restore();
  }

  private drawArtificialHorizon(cx: number, cy: number, r: number, pitchRad: number, rollRad: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(-rollRad);
    const pitchPx = THREE.MathUtils.clamp(pitchRad * 125, -r * 1.1, r * 1.1);

    // Sky & Earth hemispheres
    const skyGrad = ctx.createLinearGradient(0, -r * 1.4 + pitchPx, 0, pitchPx);
    skyGrad.addColorStop(0, '#0f4c75');
    skyGrad.addColorStop(1, '#2a85b8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-r * 2, -r * 2.2 + pitchPx, r * 4, r * 2.2);

    const earthGrad = ctx.createLinearGradient(0, pitchPx, 0, r * 1.4 + pitchPx);
    earthGrad.addColorStop(0, '#6a4a2b');
    earthGrad.addColorStop(1, '#362314');
    ctx.fillStyle = earthGrad;
    ctx.fillRect(-r * 2, pitchPx, r * 4, r * 2.2);

    // Horizon line
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-r * 1.4, pitchPx);
    ctx.lineTo(r * 1.4, pitchPx);
    ctx.stroke();

    // Pitch ladder (-20, -10, +10, +20 deg)
    ctx.strokeStyle = 'rgba(240, 250, 245, 0.82)';
    ctx.lineWidth = 1.8;
    for (const deg of [-20, -10, 10, 20]) {
      const py = pitchPx - THREE.MathUtils.degToRad(deg) * 125;
      const halfW = Math.abs(deg) === 20 ? 22 : 14;
      ctx.beginPath();
      ctx.moveTo(-halfW, py);
      ctx.lineTo(halfW, py);
      ctx.stroke();
    }

    // Roll bank index triangle rotating with horizon
    ctx.fillStyle = '#ffe26a';
    ctx.beginPath();
    ctx.moveTo(0, -(r - 12));
    ctx.lineTo(-6, -(r - 22));
    ctx.lineTo(6, -(r - 22));
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // Fixed roll tick arc along top bezel
    ctx.save();
    for (const deg of [-60, -45, -30, -15, 0, 15, 30, 45, 60]) {
      const a = -Math.PI / 2 + THREE.MathUtils.degToRad(deg);
      ctx.strokeStyle = deg === 0 ? '#ffe26a' : 'rgba(220,240,235,0.75)';
      ctx.lineWidth = deg === 0 ? 3 : 1.8;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10));
      ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
      ctx.stroke();
    }

    // Fixed miniature aircraft wings reference
    ctx.strokeStyle = '#ffcf38';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 34, cy);
    ctx.lineTo(cx - 10, cy);
    ctx.lineTo(cx - 10, cy + 7);
    ctx.moveTo(cx + 34, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.lineTo(cx + 10, cy + 7);
    ctx.stroke();

    ctx.fillStyle = '#ffcf38';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();

    // Outer bezel
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#7c653b';
    ctx.stroke();
    ctx.restore();
  }

  private drawTurnSlipDial(cx: number, cy: number, r: number, bankDeg: number, sideslipDeg: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#090e0d';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#6f5c37';
    ctx.stroke();

    ctx.fillStyle = '#97cbb4';
    ctx.font = 'bold 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TURN / SLIP', cx, cy - 30);

    // Tilting aircraft silhouette
    ctx.save();
    ctx.translate(cx, cy - 4);
    ctx.rotate(THREE.MathUtils.clamp(THREE.MathUtils.degToRad(bankDeg) * 0.55, -0.5, 0.5));
    ctx.strokeStyle = '#f2f7f5';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.lineTo(34, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -14);
    ctx.stroke();
    ctx.restore();

    // Curved slip inclinometer glass tube
    ctx.strokeStyle = '#668878';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 32, cy + 28);
    ctx.quadraticCurveTo(cx, cy + 36, cx + 32, cy + 28);
    ctx.stroke();

    // Slip ball
    const ballOffset = THREE.MathUtils.clamp(sideslipDeg * 1.8, -24, 24);
    ctx.fillStyle = '#ffe26a';
    ctx.beginPath();
    ctx.arc(cx + ballOffset, cy + 31, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Center cage bars
    ctx.strokeStyle = '#141a18';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy + 25);
    ctx.lineTo(cx - 7, cy + 37);
    ctx.moveTo(cx + 7, cy + 25);
    ctx.lineTo(cx + 7, cy + 37);
    ctx.stroke();

    ctx.restore();
  }

  private drawHeadingGyro(cx: number, cy: number, r: number, headingDeg: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#090e0d';
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#756039';
    ctx.stroke();

    // Rotating compass rose
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-THREE.MathUtils.degToRad(headingDeg));
    for (let deg = 0; deg < 360; deg += 15) {
      const a = THREE.MathUtils.degToRad(deg - 90);
      const isCard = deg % 90 === 0;
      ctx.strokeStyle = isCard ? '#ffe26a' : 'rgba(180, 224, 200, 0.72)';
      ctx.lineWidth = isCard ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r - (isCard ? 16 : 11)), Math.sin(a) * (r - (isCard ? 16 : 11)));
      ctx.lineTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4));
      ctx.stroke();
    }
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cardinals: Array<[string, number]> = [
      ['N', -Math.PI / 2],
      ['E', 0],
      ['S', Math.PI / 2],
      ['W', Math.PI],
    ];
    for (const [lbl, a] of cardinals) {
      ctx.fillStyle = lbl === 'N' ? '#ff644e' : '#e8f4ee';
      ctx.fillText(lbl, Math.cos(a) * (r - 26), Math.sin(a) * (r - 26));
    }
    ctx.restore();

    // Fixed lubber triangle & heading readout
    ctx.fillStyle = '#ff9d2e';
    ctx.beginPath();
    ctx.moveTo(cx, cy - r + 14);
    ctx.lineTo(cx - 6, cy - r + 2);
    ctx.lineTo(cx + 6, cy - r + 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#121a18';
    ctx.fillRect(cx - 24, cy - 11, 48, 22);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`, cx, cy + 5);

    ctx.restore();
  }

  private drawFlapsDial(cx: number, cy: number, r: number, flaps: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#090e0d';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#6f5c37';
    ctx.stroke();

    ctx.fillStyle = '#97cbb4';
    ctx.font = 'bold 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FLAPS', cx, cy - 18);

    const lbl = flaps > 0.75 ? 'LDG' : flaps > 0.2 ? 'T.O.' : 'UP';
    ctx.fillStyle = flaps > 0.2 ? '#ffe26a' : '#e2f0e8';
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.fillText(lbl, cx, cy + 28);

    // Moving wing-flap bar
    const angle = flaps * 0.72;
    ctx.strokeStyle = '#689886';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy);
    ctx.lineTo(cx + 2, cy);
    ctx.stroke();

    ctx.strokeStyle = '#ffe26a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + 2, cy);
    ctx.lineTo(cx + 2 + Math.cos(angle) * 22, cy + Math.sin(angle) * 22);
    ctx.stroke();

    ctx.restore();
  }

  private drawMarineRadarCRT(cx: number, cy: number, r: number, blips: CockpitRadarBlip[]): void {
    const ctx = this.ctx;
    ctx.save();

    // Heavy recessed WWII CRT hood bezel
    ctx.beginPath();
    ctx.arc(cx, cy, r + 10, 0, Math.PI * 2);
    ctx.fillStyle = '#252d29';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#48544e';
    ctx.stroke();

    // Phosphor green CRT glass screen
    const crtGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    crtGrad.addColorStop(0, '#09341e');
    crtGrad.addColorStop(0.75, '#041c10');
    crtGrad.addColorStop(1, '#020f08');
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = crtGrad;
    ctx.fill();
    ctx.clip();

    // Range rings & crosshairs
    ctx.strokeStyle = 'rgba(72, 255, 152, 0.28)';
    ctx.lineWidth = 1.4;
    for (const f of [0.33, 0.66, 0.96]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Fading green phosphor sweep wedge
    const sweepSteps = 8;
    for (let i = 0; i < sweepSteps; i++) {
      const a0 = this.radarSweep - ((i + 1) / sweepSteps) * 0.72;
      const a1 = this.radarSweep - (i / sweepSteps) * 0.72;
      const alpha = (1 - i / sweepSteps) * 0.24;
      ctx.fillStyle = `rgba(68, 255, 148, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r - 2, a0, a1);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp leading sweep beam
    ctx.strokeStyle = '#7dffb3';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(this.radarSweep) * (r - 2), cy + Math.sin(this.radarSweep) * (r - 2));
    ctx.stroke();

    // Render REAL CockpitRadarBlip[] targets!
    for (const blip of blips) {
      const bx = cx + THREE.MathUtils.clamp(blip.nx, -0.94, 0.94) * (r - 6);
      const by = cy + THREE.MathUtils.clamp(blip.nz, -0.94, 0.94) * (r - 6);

      if (blip.kind === 'island') {
        const ir = Math.max(5, Math.min(20, (blip.radius ?? 0.12) * r));
        ctx.fillStyle = 'rgba(42, 168, 96, 0.36)';
        ctx.strokeStyle = 'rgba(92, 232, 142, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bx, by, ir, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (blip.kind === 'rescue') {
        ctx.fillStyle = '#ff9c38';
        ctx.beginPath();
        ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (blip.kind === 'mine') {
        ctx.fillStyle = '#ff4444';
        ctx.beginPath();
        ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (blip.kind === 'enemy') {
        ctx.fillStyle = '#ff5c38';
        ctx.beginPath();
        ctx.moveTo(bx, by - 5);
        ctx.lineTo(bx + 4.5, by + 4);
        ctx.lineTo(bx - 4.5, by + 4);
        ctx.closePath();
        ctx.fill();
      } else if (blip.kind === 'extract') {
        ctx.strokeStyle = '#68ffe0';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx - 4, by - 4, 8, 8);
      }
    }

    // Center Catalina blip
    ctx.fillStyle = '#c8ffe0';
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawSwitchBank(x: number, y: number, w: number, h: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#0e1312';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#2e3834';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);

    const cols = Math.max(3, Math.floor(w / 32));
    const rows = h > 80 ? 2 : 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const sx = x + ((c + 0.5) / cols) * w;
        const sy = y + ((r + 0.5) / rows) * h;
        // Toggle nut
        ctx.fillStyle = '#5a6660';
        ctx.beginPath();
        ctx.arc(sx, sy, 6, 0, Math.PI * 2);
        ctx.fill();
        // Metallic toggle stalk
        ctx.strokeStyle = '#c2cbc6';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx, sy - 9);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/** Single continuous paint layer shared by the wing and hinged surfaces. */
export function createWingSkin(base: THREE.CanvasTexture, roundel: THREE.CanvasTexture, accent: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 3072;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const paint = '#' + accent.toString(16).padStart(6, '0');
  for (let i = 0; i < 6; i++) ctx.drawImage(base.image, 0, 1380, 2048, 668, i * 512, 0, 512, 512);
  // UV layout in aircraft metres, aligned with the wing centreline.
  ctx.translate(1536, 373);
  ctx.scale(112, 112);
  // Faded leading edge, chipped paint and wind-driven streaks.
  const daylight = ctx.createLinearGradient(0,-3.24,0,1.20);
  daylight.addColorStop(0,'rgba(217,231,242,.66)');
  daylight.addColorStop(0.11,'rgba(205,221,232,.15)');
  daylight.addColorStop(0.72,'rgba(151,167,173,.08)');
  daylight.addColorStop(1,'rgba(15,25,30,.24)');
  ctx.fillStyle = daylight;
  ctx.fillRect(-13.6,-3.3,27.2,4.6);
  const random = seededRand(54);
  for (let i=0; i<4200; i++) {
    ctx.fillStyle = i%3 ? 'rgba(211,225,235,.17)' : 'rgba(33,30,26,.17)';
    ctx.fillRect(random()*27-13.5, -3.23+random()**2*4.2, 0.005+random()*0.025, random()*0.31);
  }
  for (let rib = -24; rib <= 24; rib++) {
    const x = rib * 0.54;
    ctx.fillStyle = 'rgba(12,26,31,.46)';
    ctx.fillRect(x, -3.3, 0.014, 4.6);
    ctx.fillStyle = 'rgba(230,239,247,.25)';
    ctx.fillRect(x + 0.016, -3.3, 0.01, 4.6);
    for (let i = 0; i < 48; i++) ctx.fillRect(x + 0.043, i * 0.095 - 3.3, 0.015, 0.016);
  }
  for (const side of [-1, 1]) {
    ctx.drawImage(roundel.image, side * 9.25 - 1.48, -2.86, 2.96, 2.96);
    ctx.save();
    ctx.scale(side, 1);
    // Match the radial fairing from the leading edge back to its tapered
    // tail. The roundel and service lettering both sit outside this area.
    ctx.save();
    ctx.translate(3.9,-3.15);
    ctx.scale(1.24,3.76);
    const contact=ctx.createRadialGradient(0,0,.53,0,0,1);
    contact.addColorStop(0,'rgba(10,16,19,.62)');
    contact.addColorStop(.48,'rgba(10,16,19,.36)');
    contact.addColorStop(1,'rgba(10,16,19,0)');
    ctx.fillStyle=contact;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
    ctx.fillStyle = paint;
    ctx.fillRect(12.05, -3.3, 0.52, 4.6);
    ctx.fillRect(11.88, -3.3, 0.055, 4.6);
    ctx.fillStyle = '#253036';
    ctx.fillRect(2.12, -2.9, 0.55, 3.3);
    // Recess the hinge only over the movable flaps and ailerons.
    const hinge=ctx.createLinearGradient(0,.33,0,.62);
    hinge.addColorStop(0,'rgba(10,18,22,0)');
    hinge.addColorStop(.44,'rgba(10,18,22,.82)');
    hinge.addColorStop(.62,'rgba(10,18,22,.36)');
    hinge.addColorStop(1,'rgba(10,18,22,0)');
    ctx.fillStyle=hinge;
    ctx.fillRect(2.4,.33,9.86,.29);
    ctx.strokeStyle = '#cca95a';
    ctx.lineWidth = 0.027;
    ctx.strokeRect(2.17, -2.85, 0.45, 3.2);
    // Cowl exhaust streaks narrow near the engine and feather into the slipstream.
    for (let j = -1; j <= 1; j++) {
      ctx.save();
      ctx.translate(3.9 + j * 0.39, -2.42);
      ctx.scale(0.65, 3.9);
      const soot = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      soot.addColorStop(0, '#1b120dd8');
      soot.addColorStop(1, '#20170e00');
      ctx.fillStyle = soot;
      ctx.fillRect(-1, 0, 2, 1);
      ctx.restore();
    }
    ctx.restore();
    ctx.fillStyle = '#e9e4d8';
    ctx.textAlign = 'center';
    ctx.font = 'bold 0.41px Arial';
    ctx.fillText('P-54', side * 5.84, -0.38);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Fin and rudder share the same fixed-scale paint and seam layout. */
export function createFinSkin(base: THREE.CanvasTexture, accent: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(base.image, 0, 1310, 1024, 738, 0, 0, 768, 768);
  ctx.fillStyle = '#c0cbd3';
  ctx.globalAlpha = 0.22;
  ctx.fillRect(0, 0, 768, 768);
  ctx.globalAlpha = 1;
  const paint = '#' + accent.toString(16).padStart(6,'0');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 768, 67);
  ctx.fillRect(0, 79, 768, 8);
  ctx.fillStyle = 'rgba(13,25,31,.76)';
  ctx.fillRect(442,0,12,768);
  for (let i=0; i<10; i++) {
    ctx.fillStyle = 'rgba(14,23,29,.42)';
    ctx.fillRect(0, i*82+8, 768, 3);
    ctx.fillStyle = 'rgba(242,248,252,.40)';
    ctx.fillRect(0, i*82+11, 768, 2);
  }
  ctx.fillStyle = '#172833';
  ctx.font = '900 134px Arial';
  ctx.fillText('54', 230, 251);
  ctx.font = 'bold 29px Arial';
  ctx.fillText('PBY  •  VP',241,286);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
