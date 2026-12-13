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

function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  const n = Math.sin(wx * 127.1 + wy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoisePeriodic(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2Periodic(ix, iy, period, seed);
  const b = hash2Periodic(ix + 1, iy, period, seed);
  const c = hash2Periodic(ix, iy + 1, period, seed);
  const d = hash2Periodic(ix + 1, iy + 1, period, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmPeriodic(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.52;
  let period = basePeriod;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoisePeriodic(u * period, v * period, period, seed + i * 19);
    norm += amp;
    period *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

/**
 * Generates high-resolution 1024x1024 seamlessly tileable procedural PBR maps
 * for Pacific volcanic basalt rock, eroded cliff strata, and lush tropical foliage canopy.
 */
export function createTerrainPBRMaps(): TerrainPBRDetailMaps {
  const size = 1024;
  const grid = 256; // Fast high-frequency periodic field upscaled & sharpened with crisp 1024px strokes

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

  for (let y = 0; y < grid; y++) {
    const v = y / grid;
    for (let x = 0; x < grid; x++) {
      const u = x / grid;
      // Layered volcanic basalt crags + ridged cliff striations + tropical moss grain
      const macro = fbmPeriodic(u, v, 8, 4, 11);
      const ridgeRaw = fbmPeriodic(u, v, 16, 3, 47);
      const ridge = 1 - Math.abs(ridgeRaw * 2 - 1);
      const micro = fbmPeriodic(u, v, 32, 2, 93);
      const strata = Math.sin((v * 10 + macro * 2.1) * Math.PI * 2) * 0.5 + 0.5;

      const bumpVal = Math.max(
        0,
        Math.min(255, Math.round((macro * 0.42 + ridge * 0.34 + micro * 0.16 + strata * 0.08) * 255))
      );

      // Matte volcanic rock & dense foliage (0.72..0.97), slightly smoother in damp rock veins
      const roughNorm = 0.72 + (1 - ridge) * 0.14 + (1 - micro) * 0.11;
      const roughVal = Math.max(150, Math.min(250, Math.round(roughNorm * 255)));

      const idx = (y * grid + x) * 4;
      imgB.data[idx] = bumpVal;
      imgB.data[idx + 1] = bumpVal;
      imgB.data[idx + 2] = bumpVal;
      imgB.data[idx + 3] = 255;

      imgR.data[idx] = roughVal;
      imgR.data[idx + 1] = roughVal;
      imgR.data[idx + 2] = roughVal;
      imgR.data[idx + 3] = 255;
    }
  }
  fbCtx.putImageData(imgB, 0, 0);
  frCtx.putImageData(imgR, 0, 0);

  bCtx.imageSmoothingEnabled = true;
  bCtx.drawImage(fieldCanvasB, 0, 0, size, size);
  rCtx.imageSmoothingEnabled = true;
  rCtx.drawImage(fieldCanvasR, 0, 0, size, size);

  // Add crisp 1024px wrapped volcanic rock cracks, basalt pebbles, and fine tropical turf grain
  const rng = mulberry32(84217);
  const drawWrapped = (
    ctx: CanvasRenderingContext2D,
    drawFn: (ox: number, oy: number) => void
  ) => {
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        drawFn(ox, oy);
      }
    }
  };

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
    const dark = rng() > 0.35;

    bCtx.strokeStyle = dark ? 'rgba(20, 20, 20, 0.28)' : 'rgba(240, 240, 240, 0.22)';
    bCtx.lineWidth = w;
    drawWrapped(bCtx, (ox, oy) => {
      bCtx.beginPath();
      bCtx.moveTo(sx + ox, sy + oy);
      bCtx.quadraticCurveTo(midX + ox, midY + oy, ex + ox, ey + oy);
      bCtx.stroke();
    });

    if (dark) {
      rCtx.strokeStyle = 'rgba(248, 248, 248, 0.25)';
      rCtx.lineWidth = w * 1.4;
      drawWrapped(rCtx, (ox, oy) => {
        rCtx.beginPath();
        rCtx.moveTo(sx + ox, sy + oy);
        rCtx.quadraticCurveTo(midX + ox, midY + oy, ex + ox, ey + oy);
        rCtx.stroke();
      });
    }
  }

  // Fine granular rock & foliage leaf-cluster micro-relief (wrapped)
  for (let i = 0; i < 3600; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rad = 1.5 + rng() * 6.5;
    const bright = rng() > 0.48;
    bCtx.fillStyle = bright ? 'rgba(245,245,245,0.14)' : 'rgba(18,18,18,0.14)';
    if (cx < rad || cx > size - rad || cy < rad || cy > size - rad) {
      drawWrapped(bCtx, (ox, oy) => {
        bCtx.beginPath();
        bCtx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
        bCtx.fill();
      });
    } else {
      bCtx.beginPath();
      bCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      bCtx.fill();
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
  const drawWrapped = (fn: (ox: number, oy: number) => void) => {
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        fn(ox, oy);
      }
    }
  };

  // Layer 1: Dark mossy shadow pockets
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 52;
    ctx.fillStyle = `rgba(${14 + Math.floor(rng() * 14)}, ${46 + Math.floor(rng() * 22)}, ${18 + Math.floor(rng() * 12)}, 0.42)`;
    const nearEdge = x < r || x > size - r || y < r || y > size - r;
    if (nearEdge) {
      drawWrapped((ox, oy) => {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Layer 2: Mid-tone overlapping tropical broadleaves & fern fronds
  const leafPalette = [
    [34, 96, 39],
    [46, 118, 44],
    [58, 134, 48],
    [78, 148, 52],
    [104, 164, 58],
    [28, 78, 34],
  ];

  for (let i = 0; i < 2400; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 6 + rng() * 18;
    const ry = 3 + rng() * 7;
    const rot = rng() * Math.PI * 2;
    const col = leafPalette[Math.floor(rng() * leafPalette.length)];
    const alpha = 0.55 + rng() * 0.4;
    ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${alpha.toFixed(2)})`;

    const pad = Math.max(rx, ry) + 2;
    const nearEdge = x < pad || x > size - pad || y < pad || y > size - pad;
    const drawLeaf = (ox: number, oy: number) => {
      ctx.save();
      ctx.translate(x + ox, y + oy);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      // Subtle sunlit leaf midrib highlight
      if (rx > 12) {
        ctx.strokeStyle = 'rgba(182, 224, 112, 0.24)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-rx * 0.75, 0);
        ctx.lineTo(rx * 0.75, 0);
        ctx.stroke();
      }
      ctx.restore();
    };

    if (nearEdge) {
      drawWrapped(drawLeaf);
    } else {
      drawLeaf(0, 0);
    }
  }

  // Layer 3: Sun-kissed golden-lime canopy tips
  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 3 + rng() * 10;
    ctx.fillStyle = `rgba(${132 + Math.floor(rng() * 44)}, ${186 + Math.floor(rng() * 34)}, ${68 + Math.floor(rng() * 24)}, 0.34)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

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
