import * as THREE from 'three';

export interface TerrainPBRDetailMaps {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  canopyMap: THREE.CanvasTexture;
}

export interface EnvironmentTextureBundle extends TerrainPBRDetailMaps {
  mistTexture: THREE.CanvasTexture;
  rainStreakTexture: THREE.CanvasTexture;
  wakeFoamTexture: THREE.CanvasTexture;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Precompute the lattice once per octave. Duplicate the outside row and
// column so every bilinear sample, including the seam, needs four reads.
function periodicField(base: number, octaves: number, seed: number) {
  const layers = Array.from({length: octaves}, (_, i) => {
    const period = base << i, stride = period + 1;
    const data = new Float32Array(stride * stride);
    const random = mulberry32(seed + i * 19);
    for (let y = 0; y < period; y++) {
      const row = y * stride;
      for (let x = 0; x < period; x++) data[row + x] = random();
      data[row + period] = data[row];
    }
    data.copyWithin(period * stride, 0, stride);
    return {period, stride, data};
  });
  const norm = 1 / (1 - .5 ** octaves);
  return (u: number, v: number) => {
    let value = 0, weight = .5;
    for (const {period, stride, data} of layers) {
      const x = u * period, y = v * period;
      const ix = Math.floor(x), iy = Math.floor(y), idx = iy * stride + ix;
      const fx = x - ix, fy = y - iy;
      const tx = fx * fx * (3 - 2 * fx), ty = fy * fy * (3 - 2 * fy);
      const a = data[idx], b = data[idx + stride];
      const top = a + (data[idx + 1] - a) * tx;
      const bottom = b + (data[idx + stride + 1] - b) * tx;
      value += (top + (bottom - top) * ty) * weight;
      weight *= .5;
    }
    return value * norm;
  };
}

// Duplicate only strokes crossing a seam. The same generated geometry is
// reused on the opposite edge, including the corners.
function wrapStroke(size: number, x: number, y: number, pad: number,
                    draw: (ox: number, oy: number) => void) {
  const dx = x < pad ? size : x > size - pad ? -size : 0;
  const dy = y < pad ? size : y > size - pad ? -size : 0;
  draw(0, 0);
  if (dx) draw(dx, 0);
  if (dy) draw(0, dy);
  if (dx && dy) draw(dx, dy);
}

/**
 * Generates high-resolution 1024x1024 seamlessly tileable procedural PBR maps
 * for Pacific volcanic basalt rock, eroded cliff strata, and lush tropical foliage canopy.
 */
export function createTerrainPBRMaps(): TerrainPBRDetailMaps {
  const size = 1024;
  // Give the canvas filter a wrapped texel on each side instead of
  // stretching its last sample into a visible line at tile boundaries.
  const period = 256, grid = period + 2, border = size / period;

  // 1. Tileable Bump & Roughness base pixel fields
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const fieldCanvasB = document.createElement('canvas');
  fieldCanvasB.width = grid;
  fieldCanvasB.height = grid;
  const fbCtx = fieldCanvasB.getContext('2d')!;
  const imgB = fbCtx.createImageData(grid, grid);

  const fieldCanvasR = document.createElement('canvas');
  fieldCanvasR.width = grid;
  fieldCanvasR.height = grid;
  const frCtx = fieldCanvasR.getContext('2d')!;
  const imgR = frCtx.createImageData(grid, grid);

  const relief = periodicField(8, 4, 11);
  const fractures = periodicField(16, 3, 47);
  const grit = periodicField(32, 3, 93);
  for (let y = 0; y < grid; y++) {
    const v = ((y + period - 1) % period) / period;
    for (let x = 0; x < grid; x++) {
      const u = ((x + period - 1) % period) / period;
      const macro = relief(u, v), micro = grit(u, v);
      const ridge = 1 - Math.abs(fractures(u, v) * 2 - 1);
      // The same material covers sand and cliffs. Broken basalt ridges
      // alternate with fine, wind-combed patches and damp, smoother grooves.
      const broken = THREE.MathUtils.smoothstep(macro, .25, .68);
      const strata = Math.sin((v * 12 + u * 3 + macro * 1.6) * Math.PI * 2);
      const ripple = Math.sin((v * 45 - u * 7 + macro * 3 + micro * .7) * Math.PI * 2);
      const seam = THREE.MathUtils.smoothstep(ridge, .85, 1) * broken;
      const height = .15 + macro * .38 + micro * .24 + ridge * .16
        + broken * (.06 * strata - .14 * seam) + (1 - broken) * .045 * ripple;
      const bumpVal = Math.round(height * 255);
      const roughNorm = .94 - .09 * micro - .06 * broken - .16 * seam;
      const roughVal = Math.max(150, Math.min(250, Math.round(roughNorm * 255)));

      const idx = (y * grid + x) * 4;
      imgB.data[idx] = bumpVal;
      imgB.data[idx + 1] = bumpVal;
      imgB.data[idx + 2] = bumpVal;
      imgB.data[idx + 3] = 255;

      // Standard roughness consumes green only. R stores a centred detail
      // multiplier so geological seams survive even on slopes facing away
      // from the key light, without sampling another terrain texture.
      const mineral = .52 + .36*(macro-.5) + .31*(micro-.5)
        + .2*(ridge-.5) + broken*(.063*strata-.29*seam);
      imgR.data[idx] = Math.round(mineral*255);
      imgR.data[idx + 1] = roughVal;
      imgR.data[idx + 2] = roughVal;
      imgR.data[idx + 3] = 255;
    }
  }
  fbCtx.putImageData(imgB, 0, 0);
  frCtx.putImageData(imgR, 0, 0);

  bCtx.imageSmoothingEnabled = true;
  bCtx.drawImage(fieldCanvasB, -border, -border, grid * border, grid * border);
  rCtx.imageSmoothingEnabled = true;
  rCtx.drawImage(fieldCanvasR, -border, -border, grid * border, grid * border);

  // Add crisp 1024px wrapped volcanic rock cracks, basalt pebbles, and fine tropical turf grain
  const rng = mulberry32(84217);

  // Eroded volcanic fissures
  bCtx.lineCap = 'round';
  for (let i = 0; i < 160; i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const angle = (rng() - 0.5) * 0.9 + (i % 3 === 0 ? Math.PI * 0.5 : 0);
    const len = 24 + rng() * 95;
    const midX = sx + Math.cos(angle) * len * 0.5 + (rng() - 0.5) * 18;
    const midY = sy + Math.sin(angle) * len * 0.5 + (rng() - 0.5) * 18;
    const ex = sx + Math.cos(angle) * len;
    const ey = sy + Math.sin(angle) * len;
    const w = 1.2 + rng() * 2.8;
    // Fracture faces share a broken edge with a narrow raised lip.
    const fracture = (ctx: CanvasRenderingContext2D, x: number, y: number) => {
      ctx.beginPath();
      ctx.moveTo(sx + x, sy + y);
      ctx.lineTo(midX + x, midY + y);
      ctx.lineTo(ex + x, ey + y);
      ctx.stroke();
    };
    wrapStroke(size, sx, sy, len + 16, (ox, oy) => {
      bCtx.strokeStyle = 'rgba(240,240,240,.17)';
      bCtx.lineWidth = w * 1.2;
      fracture(bCtx, ox + Math.sin(angle) * w, oy - Math.cos(angle) * w);
      bCtx.strokeStyle = 'rgba(20,20,20,.31)';
      bCtx.lineWidth = w;
      fracture(bCtx, ox, oy);
      rCtx.strokeStyle = 'rgba(8,116,116,.35)';
      rCtx.lineWidth = w * 1.4;
      fracture(rCtx, ox, oy);
    });
  }

  // Scatter elongated gravel in small deposits instead of uniform dots.
  for (let i = 0; i < 480; i++) {
    const x = rng() * size, y = rng() * size, angle = rng() * Math.PI;
    for (let j = 0; j < 7; j++) {
      const cx = (size + x + (rng() - .5) * 74) % size;
      const cy = (size + y + (rng() - .5) * 45) % size;
      const radius = 1.4 + rng() ** 2 * 7;
      const heading = angle + rng() - .5;
      const width = radius * (.32 + .5 * rng());
      bCtx.fillStyle = rng() > .48 ? 'rgba(245,245,245,.17)' : 'rgba(18,18,18,.15)';
      wrapStroke(size, cx, cy, radius + 1, (ox, oy) => {
        bCtx.beginPath();
        bCtx.ellipse(cx + ox, cy + oy, radius, width, heading, 0, Math.PI * 2);
        bCtx.fill();
      });
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(9, 9);
  bumpMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(9, 9);
  roughnessMap.anisotropy = 4;

  const canopyMap = createCanopyDetailTexture();

  return { bumpMap, roughnessMap, canopyMap };
}

/**
 * Generates a 1024x1024 richly layered, tileable tropical jungle canopy & palm foliage texture
 * with sunlit emerald leaves, deep shaded understory pockets, and organic botanical variation.
 */
export function createCanopyDetailTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Deep tropical rainforest understory base
  ctx.fillStyle = '#1b4721';
  ctx.fillRect(0, 0, size, size);

  const rng = mulberry32(99317);
  // Each cluster shares a family of greens and a shaded core. Large
  // variations survive mipmapping while leaf folds show during low passes.
  const shade = ['#113832','#143c2a','#143624','#204728'];
  const foliage = ['#285735','#337239','#477b39','#507f3d','#648f42','#7d9c46'];
  for (let i = 0; i < 310; i++) {
    const x = rng() * size, y = rng() * size;
    const reach = 25 + rng() * 43;
    const tone = Math.floor(rng() * 4);
    ctx.fillStyle = shade[tone];
    ctx.globalAlpha = .56;
    wrapStroke(size, x, y, reach + 1, (ox, oy) => {
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, reach * .86, reach * .61, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    const start = rng() * Math.PI * 2;
    for (let j = 0; j < 9; j++) {
      const angle = start + j * 2.4 + (rng() - .5) * .56;
      const length = reach * (.58 + rng() * .55) * (1 - j * .045);
      const width = length * (.18 + rng() * .22);
      const along = Math.cos(angle), down = Math.sin(angle);
      const dx = length * along, dy = length * down;
      const sideX = -width * down, sideY = width * along;
      const level = tone + (j > 5 ? 1 : 0) + (rng() > .6 ? 1 : 0);
      ctx.globalAlpha = .86;
      wrapStroke(size, x, y, length + 1, (ox, oy) => {
        const ax = x + ox, ay = y + oy;
        ctx.fillStyle = foliage[level];
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(ax + dx * .55 + sideX, ay + dy * .55 + sideY, ax + dx, ay + dy);
        ctx.quadraticCurveTo(ax + dx * .37 - sideX, ay + dy * .37 - sideY, ax, ay);
        ctx.fill();
        // Highlight the folded half facing the light, with brighter new growth.
        const face = along - down > 0 ? -1 : 1;
        ctx.fillStyle = j > 5 ? 'rgba(218,231,129,.26)' : 'rgba(164,202,109,.14)';
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(ax + dx * .46 + sideX * face * .84,
          ay + dy * .46 + sideY * face * .84, ax + dx, ay + dy);
        ctx.fill();
      });
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a soft wispy cloud/mist sprite texture for volcanic island valley fog & drifting cloud puffs.
 */
export function createMistSpriteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(41123);

  ctx.clearRect(0, 0, size, size);

  // Compose multi-lobe organic cloud/mist puffs so it never looks like a rigid circle
  const puffs = 14;
  for (let i = 0; i < puffs; i++) {
    const angle = (i / puffs) * Math.PI * 2 + rng() * 0.4;
    const dist = i < 3 ? rng() * 22 : 20 + rng() * 54;
    const cx = size * 0.5 + Math.cos(angle) * dist * 1.15;
    const cy = size * 0.5 + Math.sin(angle) * dist * 0.65;
    const rad = 42 + rng() * 54;

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    grad.addColorStop(0, 'rgba(255, 253, 246, 0.28)');
    grad.addColorStop(0.45, 'rgba(244, 249, 252, 0.14)');
    grad.addColorStop(1, 'rgba(235, 245, 250, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft edge vignette so zero square boundary is ever visible
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.14,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  mask.addColorStop(0, 'rgba(255,255,255,1)');
  mask.addColorStop(0.7, 'rgba(255,255,255,0.65)');
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an elongated soft rain-streak sprite texture for squall visuals.
 */
export function createRainStreakTexture(): THREE.CanvasTexture {
  const w = 32;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(220, 238, 248, 0)');
  grad.addColorStop(0.25, 'rgba(225, 242, 252, 0.45)');
  grad.addColorStop(0.72, 'rgba(240, 250, 255, 0.85)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  const hGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 1, w * 0.5, h * 0.5, w * 0.45);
  hGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  hGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(w * 0.35, 0, w * 0.3, h);

  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a lacy whitecap/wake foam texture for tender bow/stern wakes.
 */
export function createWakeFoamTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(77319);

  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const u = rng();
    const spread = (1 - u) * 0.36 + 0.08;
    const x = size * (0.5 + (rng() - 0.5) * 2 * spread);
    const y = u * size;
    const r = 3 + rng() * 14 * (0.5 + u * 0.8);
    const alpha = (1 - Math.abs(u - 0.35) * 1.15) * (0.2 + rng() * 0.35);
    if (alpha <= 0.02) continue;
    const grad = ctx.createRadialGradient(x, y, 0.5, x, y, r);
    grad.addColorStop(0, `rgba(245, 253, 255, ${Math.min(0.85, alpha).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(220, 248, 252, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createEnvironmentTextures(): EnvironmentTextureBundle {
  const terrain = createTerrainPBRMaps();
  return {
    ...terrain,
    mistTexture: createMistSpriteTexture(),
    rainStreakTexture: createRainStreakTexture(),
    wakeFoamTexture: createWakeFoamTexture(),
  };
}
