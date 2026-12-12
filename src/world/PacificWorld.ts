import * as THREE from 'three';
import { IslandInfo } from '../types';
import { createTerrainDetailMaps } from '../graphics/ProceduralTextures';

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2(x: number, y: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += amp * noise2(x * freq, y * freq);
    freq *= 2.05;
    amp *= 0.5;
  }
  return v;
}

export class PacificWorld {
  public readonly group = new THREE.Group();
  public readonly islands: IslandInfo[] = [];
  public readonly tenderPosition = new THREE.Vector3(0, 0, 260);
  public readonly tenderRadius = 115;
  public readonly sunDirection = new THREE.Vector3(0.54, 0.34, -0.77).normalize();
  public readonly windVector = new THREE.Vector3(4.5, 0, -2.2);
  public sunLight!: THREE.DirectionalLight;

  private skyUniforms!: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
  };
  private oceanUniforms!: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyHorizon: { value: THREE.Color };
    uSkyZenith: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uAircraftPos: { value: THREE.Vector3 };
  };
  private tenderBeaconRing!: THREE.Mesh;
  private shoreRings: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene) {
    this.setupTropicalPacificAtmosphere(scene);
    this.buildTropicalPacificOcean();
    this.buildVolcanicIslands();
    this.buildSeaplaneTender();
    scene.add(this.group);
  }

  private setupTropicalPacificAtmosphere(scene: THREE.Scene): void {
    // Crisp sunlit tropical Pacific horizon haze (no muddy beige!)
    const fogColor = new THREE.Color(0xb8dce8);
    scene.background = fogColor;
    scene.fog = new THREE.FogExp2(0xb8dce8, 0.00028);

    this.skyUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDirection.clone() },
    };

    // Crisp Cerulean Tropical Sky + Sculptural Sunlit Cumulus Thunderheads (Matched to Reference Images!)
    const skyGeo = new THREE.SphereGeometry(3800, 44, 30);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec3 vDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 5; i++) {
            v += a * vnoise(p);
            p = rot * p * 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vDir);
          vec3 sunDir = normalize(uSunDir);
          float y = max(d.y, 0.0);

          // Vibrant tropical Pacific sky gradient (rich azure zenith -> sunlit warm cyan-peach horizon)
          vec3 zenith = vec3(0.14, 0.44, 0.78);
          vec3 midSky = vec3(0.36, 0.68, 0.88);
          vec3 horizon = vec3(0.84, 0.90, 0.90);

          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.30, y));
          col = mix(col, zenith, smoothstep(0.24, 0.85, y));

          // Warm golden sunlight near the sun direction without blowing out the sky
          float sunDot = max(dot(d, sunDir), 0.0);
          col += vec3(1.0, 0.84, 0.58) * pow(sunDot, 8.0) * 0.28;
          col += vec3(1.0, 0.92, 0.76) * pow(sunDot, 52.0) * 0.40;
          col += vec3(1.45, 1.28, 0.96) * smoothstep(0.9988, 0.9996, sunDot);

          // Sculptural puffy cumulus clouds with crisp sunlit cream faces & soft blue-grey bellies
          if (d.y > 0.012) {
            vec2 cloudUV = d.xz / (d.y + 0.16);
            vec2 drift = vec2(uTime * 0.006, -uTime * 0.003);
            float base = fbm(cloudUV * 0.72 + drift);
            float billow = fbm(cloudUV * 1.95 - drift * 1.2);
            float shape = base * 0.72 + billow * 0.34;
            float density = smoothstep(0.47, 0.68, shape);

            // Directional sun self-shadowing for puffy 3D cumulus volume!
            vec2 sunStep = sunDir.xz / (max(sunDir.y, 0.25) + 0.16) * 0.13;
            float shadow = fbm((cloudUV + sunStep) * 0.72 + drift);
            float lit = clamp(1.15 - smoothstep(0.45, 0.76, shadow) * 0.85, 0.28, 1.0);

            vec3 cloudShadow = vec3(0.50, 0.58, 0.68);
            vec3 cloudLit = vec3(1.02, 0.96, 0.88);
            vec3 cloudCol = mix(cloudShadow, cloudLit, lit);
            // Warm golden rim near sun
            cloudCol += vec3(0.45, 0.32, 0.16) * pow(sunDot, 10.0) * (1.0 - density * 0.4);

            float hFade = smoothstep(0.012, 0.12, d.y);
            col = mix(col, cloudCol, density * hFade * 0.94);
          }

          // Clean warm-mist horizon blend
          float hMist = exp(-abs(d.y) * 18.0);
          col = mix(col, vec3(0.82, 0.90, 0.92), hMist * 0.42);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.group.add(new THREE.Mesh(skyGeo, skyMat));

    // Crisp sunlit Pacific lighting + real-time shadow-casting sun
    const hemi = new THREE.HemisphereLight(0xdff4ff, 0x166e7d, 1.05);
    this.group.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.55);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(320);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 750;
    const d = 55;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    const bounce = new THREE.DirectionalLight(0x40c4d4, 0.72);
    bounce.position.set(-400, 120, 480);
    this.group.add(bounce);
  }

  private buildTropicalPacificOcean(): void {
    const oceanGeo = new THREE.PlaneGeometry(6000, 6000, 210, 210);
    oceanGeo.rotateX(-Math.PI / 2);

    this.oceanUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDirection.clone() },
      uSunColor: { value: new THREE.Color(0xfff0d2) },
      uSkyHorizon: { value: new THREE.Color(0xc8e6f0) },
      uSkyZenith: { value: new THREE.Color(0x1f6aa8) },
      uFogColor: { value: new THREE.Color(0xb8dce8) },
      uFogDensity: { value: 0.00028 },
      uAircraftPos: { value: new THREE.Vector3(0, 36, 130) },
    };

    const oceanMat = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vWaveCrest;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float x = wp.x;
          float z = wp.z;

          float p1 = x * 0.017 + z * 0.008 + uTime * 1.45;
          float p2 = -x * 0.009 + z * 0.021 + uTime * 1.18;
          float p3 = (x + z) * 0.013 - uTime * 0.92;
          float p4 = (x * 0.036 - z * 0.028) + uTime * 2.1;

          float h = sin(p1) * 0.95 + cos(p2) * 0.78 + sin(p3) * 0.52 + sin(p4) * 0.24;
          wp.y += h;

          float dhdx = cos(p1) * 0.017 * 0.95 + sin(p2) * 0.009 * 0.78 + cos(p3) * 0.013 * 0.52 + cos(p4) * 0.036 * 0.24;
          float dhdz = cos(p1) * 0.008 * 0.95 - sin(p2) * 0.021 * 0.78 + cos(p3) * 0.013 * 0.52 - cos(p4) * 0.028 * 0.24;

          vNormal = normalize(vec3(-dhdx * 1.8, 1.0, -dhdz * 1.8));
          vWaveCrest = clamp((h + 1.8) / 3.8, 0.0, 1.0);
          vWorldPos = wp.xyz;

          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uAircraftPos;

        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vWaveCrest;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float oceanMicro(vec2 p) {
          float t = uTime;
          float n = 0.0;
          n += vnoise(p * 0.11 + vec2(t * 0.55, t * 0.32)) * 0.52;
          n += vnoise(p * 0.26 - vec2(t * 0.78, -t * 0.45)) * 0.28;
          n += vnoise(p * 0.62 + vec2(-t * 1.1, t * 0.85)) * 0.14;
          n += vnoise(p * 1.35 + vec2(t * 1.5, -t * 1.2)) * 0.06;
          return n;
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);
          float dist = length(cameraPosition - vWorldPos);

          float detailFade = 1.0 / (1.0 + dist * dist * 0.000008);
          vec2 p = vWorldPos.xz;
          float eps = 0.35;
          float h0 = oceanMicro(p);
          float hx = oceanMicro(p + vec2(eps, 0.0)) - h0;
          float hz = oceanMicro(p + vec2(0.0, eps)) - h0;

          vec3 N = normalize(vNormal + vec3(-hx, 0.0, -hz) * (0.95 * detailFade));

          // Vibrant tropical Pacific emerald-turquoise palette (matched to Reference Image 1 & 2!)
          vec3 deepOcean = vec3(0.025, 0.20, 0.34);
          vec3 midTurquoise = vec3(0.04, 0.44, 0.54);
          vec3 crestEmerald = vec3(0.14, 0.72, 0.70);

          float NdotL = max(dot(N, L), 0.0);
          vec3 waterBody = mix(deepOcean, midTurquoise, smoothstep(0.12, 0.82, vWaveCrest * 0.75 + NdotL * 0.3));

          // Sunlit turquoise subsurface scattering through wave crests
          float backLight = pow(max(dot(V, -L + N * 0.45), 0.0), 3.0);
          waterBody = mix(waterBody, crestEmerald, clamp(backLight * 0.5 + vWaveCrest * 0.34, 0.0, 0.85) * (0.45 + 0.55 * detailFade));

          // Schlick Fresnel sky reflection
          float F0 = 0.025;
          float fresnel = F0 + (1.0 - F0) * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 R = reflect(-V, N);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.55, max(R.y, 0.0)));
          skyRefl += uSunColor * pow(max(dot(R, L), 0.0), 12.0) * 0.35;

          vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.86, 0.04, 0.88));

          // Crisp sunlit ocean sparkle path
          vec3 H = normalize(L + V);
          float NdotH = max(dot(N, H), 0.0);
          col += uSunColor * (pow(NdotH, 60.0) * 0.35 + pow(NdotH, 520.0) * 2.2);

          // Frothy wind-streaked whitecap sea foam on sunlit crests!
          float foamNoise = vnoise(p * 0.30 + vec2(uTime * 0.35, -uTime * 0.22));
          float foamStreak = vnoise(vec2(p.x * 0.14, p.y * 0.45) + vec2(uTime * 0.25, 0.0));
          float foam = smoothstep(0.70, 0.92, vWaveCrest + (foamNoise - 0.42) * 0.34 + (foamStreak - 0.5) * 0.18) * detailFade;
          col = mix(col, vec3(0.95, 0.98, 0.99), foam * 0.72);

          // Real-time soft aircraft shadow projected onto the ocean waves right below the Catalina!
          vec2 shadowCenter = uAircraftPos.xz - L.xz * (uAircraftPos.y / max(L.y, 0.25));
          float altScale = 1.0 + uAircraftPos.y * 0.015;
          vec2 dSh = (vWorldPos.xz - shadowCenter) / (15.5 * altScale);
          float shDist = length(dSh);
          float shadowAlpha = (1.0 - smoothstep(0.35, 1.25, shDist)) * clamp(1.0 - uAircraftPos.y / 140.0, 0.0, 0.58);
          col *= (1.0 - shadowAlpha);

          // Clean tropical horizon mist
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.group.add(oceanMesh);
  }

  public getWaveHeight(x: number, z: number, time: number): number {
    const p1 = x * 0.017 + z * 0.008 + time * 1.45;
    const p2 = -x * 0.009 + z * 0.021 + time * 1.18;
    const p3 = (x + z) * 0.013 - time * 0.92;
    const p4 = x * 0.036 - z * 0.028 + time * 2.1;
    return Math.sin(p1) * 0.95 + Math.cos(p2) * 0.78 + Math.sin(p3) * 0.52 + Math.sin(p4) * 0.24;
  }

  private buildVolcanicIslands(): void {
    const defs: Array<{ x: number; z: number; r: number; h: number; seed: number }> = [
      { x: -460, z: -280, r: 165, h: 112, seed: 11 },
      { x: 520, z: -340, r: 185, h: 138, seed: 23 },
      { x: -160, z: -760, r: 205, h: 160, seed: 37 },
      { x: 640, z: 220, r: 150, h: 96, seed: 53 },
      { x: -680, z: 260, r: 170, h: 118, seed: 71 },
      { x: 240, z: -880, r: 145, h: 104, seed: 89 },
      { x: -780, z: -720, r: 175, h: 128, seed: 107 },
      { x: 840, z: -740, r: 165, h: 122, seed: 131 },
    ];

    const detailMaps = createTerrainDetailMaps();
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: detailMaps.bumpMap,
      bumpScale: 1.8,
      roughnessMap: detailMaps.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    });

    const palmTrunkMatrices: THREE.Matrix4[] = [];
    const palmFrondMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const d of defs) {
      this.islands.push({ x: d.x, z: d.z, radius: d.r, peakHeight: d.h });

      const segs = 44;
      const geo = new THREE.PlaneGeometry(d.r * 2.15, d.r * 2.15, segs, segs);
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      const col = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i);
        const lz = pos.getZ(i);
        const dist = Math.hypot(lx, lz);
        const normR = dist / d.r;

        const warp = (fbm2((lx + d.seed * 31) * 0.012, (lz - d.seed * 17) * 0.012) - 0.5) * 0.36;
        const effR = normR + warp;

        let h = -8;
        if (effR < 1.08) {
          const t = Math.max(0, 1 - effR / 1.05);
          const ridge = fbm2((lx + d.seed * 53) * 0.018, (lz + d.seed * 29) * 0.018);
          const crag = fbm2((lx - d.seed * 19) * 0.048, (lz + d.seed * 41) * 0.048);
          h = -4 + Math.pow(t, 1.38) * d.h * (0.66 + ridge * 0.58) + crag * 16 * t;
          if (effR < 0.16 && h > d.h * 0.65) {
            h -= (0.16 - effR) * 75;
          }
        }
        pos.setY(i, h);

        if (h < 0.5) {
          col.setHex(0x1db8b2); // bright turquoise lagoon
        } else if (h < 2.4) {
          col.setHex(0xb89e76); // wet sand
        } else if (h < 6.2) {
          col.setHex(0xebd4a2); // warm sunlit sandy beach
        } else if (h < d.h * 0.56) {
          const lush = fbm2(lx * 0.055, lz * 0.055);
          col.setRGB(0.11 + lush * 0.11, 0.28 + lush * 0.20, 0.10 + lush * 0.06);
        } else {
          const rock = 0.21 + fbm2(lx * 0.09, lz * 0.09) * 0.16;
          col.setRGB(rock, rock * 0.96, rock * 0.89);
        }
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;

        if (h > 4.0 && h < d.h * 0.36 && i % 9 === 0 && hash2(lx + d.seed, lz) > 0.45) {
          const scale = 0.85 + hash2(lz, lx + d.seed) * 0.85;
          const leanX = (hash2(lx, lz + 3) - 0.5) * 0.36;
          const leanZ = (hash2(lz, lx + 7) - 0.5) * 0.36;
          const baseYaw = hash2(lx, lz) * Math.PI * 2;

          dummy.position.set(d.x + lx, h - 0.6, d.z + lz);
          dummy.rotation.set(leanX, baseYaw, leanZ);
          dummy.scale.set(scale, scale, scale);
          dummy.updateMatrix();
          palmTrunkMatrices.push(dummy.matrix.clone());

          const topX = d.x + lx + Math.sin(leanZ) * 8.0 * scale;
          const topY = h + 8.0 * scale;
          const topZ = d.z + lz + Math.sin(leanX) * 8.0 * scale;
          for (let f = 0; f < 5; f++) {
            dummy.position.set(topX, topY, topZ);
            dummy.rotation.set(0.42, baseYaw + (f * Math.PI * 2) / 5, 0);
            dummy.scale.set(scale, scale, scale);
            dummy.updateMatrix();
            palmFrondMatrices.push(dummy.matrix.clone());
          }
        }
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, terrainMat);
      mesh.position.set(d.x, 0, d.z);
      mesh.receiveShadow = true;
      this.group.add(mesh);

      const surfGeo = new THREE.RingGeometry(d.r * 0.88, d.r * 1.05, 48);
      surfGeo.rotateX(-Math.PI / 2);
      const surfMat = new THREE.MeshBasicMaterial({
        color: 0xf0fcff,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
      });
      const surf = new THREE.Mesh(surfGeo, surfMat);
      surf.position.set(d.x, 0.55, d.z);
      this.shoreRings.push(surf);
      this.group.add(surf);
    }

    if (palmTrunkMatrices.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.56, 9.0, 6);
      trunkGeo.translate(0, 4.5, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmTrunkMatrices.length);
      palmTrunkMatrices.forEach((m, idx) => trunkInst.setMatrixAt(idx, m));
      trunkInst.instanceMatrix.needsUpdate = true;
      this.group.add(trunkInst);

      const frondGeo = new THREE.PlaneGeometry(1.5, 6.2, 2, 5);
      const fp = frondGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < fp.count; i++) {
        const py = fp.getY(i) + 3.1;
        const t = py / 6.2;
        const px = fp.getX(i) * Math.sin(t * Math.PI);
        const pz = -Math.pow(t, 1.9) * 2.4;
        fp.setXYZ(i, px, pz, py);
      }
      frondGeo.computeVertexNormals();
      const frondMat = new THREE.MeshStandardMaterial({
        color: 0x2c7538,
        roughness: 0.78,
        side: THREE.DoubleSide,
      });
      const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, palmFrondMatrices.length);
      palmFrondMatrices.forEach((m, idx) => frondInst.setMatrixAt(idx, m));
      frondInst.instanceMatrix.needsUpdate = true;
      this.group.add(frondInst);
    }
  }

  private buildSeaplaneTender(): void {
    const ship = new THREE.Group();
    ship.position.copy(this.tenderPosition);

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x455562, roughness: 0.52, metalness: 0.42 });
    const redAntiFoul = new THREE.MeshStandardMaterial({ color: 0x7a2b24, roughness: 0.7 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x2d3840, roughness: 0.85 });
    const superMat = new THREE.MeshStandardMaterial({ color: 0x6f818e, roughness: 0.5, metalness: 0.3 });
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xd99b2e, roughness: 0.45, metalness: 0.4 });

    const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(23, 3.2, 98), redAntiFoul);
    lowerHull.position.y = 0.5;
    ship.add(lowerHull);

    const hull = new THREE.Mesh(new THREE.BoxGeometry(24, 7.5, 96), hullMat);
    hull.position.y = 5.2;
    ship.add(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(16.8, 28, 4), hullMat);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.scale.set(1, 1, 0.36);
    bow.position.set(0, 5.2, -62);
    ship.add(bow);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(22.2, 1.2, 92), deckMat);
    deck.position.y = 9.2;
    ship.add(deck);

    const bridge1 = new THREE.Mesh(new THREE.BoxGeometry(15, 10, 26), superMat);
    bridge1.position.set(0, 14.5, -14);
    ship.add(bridge1);
    const bridge2 = new THREE.Mesh(new THREE.BoxGeometry(11, 7, 14), superMat);
    bridge2.position.set(0, 22, -16);
    ship.add(bridge2);

    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 13, 12), hullMat);
    funnel.position.set(0, 18, 8);
    ship.add(funnel);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.75, 28, 8), superMat);
    mast.position.set(0, 32, -16);
    ship.add(mast);

    const yardarm = new THREE.Mesh(new THREE.BoxGeometry(12, 0.4, 0.4), superMat);
    yardarm.position.set(0, 38, -16);
    ship.add(yardarm);

    const crane = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 22), craneMat);
    crane.position.set(0, 16, 38);
    crane.rotation.x = -0.38;
    ship.add(crane);

    const ringGeo = new THREE.RingGeometry(this.tenderRadius - 3.5, this.tenderRadius, 56);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38f2a6,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
    });
    this.tenderBeaconRing = new THREE.Mesh(ringGeo, ringMat);
    this.tenderBeaconRing.position.y = 1.6;
    ship.add(this.tenderBeaconRing);

    this.group.add(ship);
  }

  public getIslandCollisionHeight(x: number, z: number): number {
    let maxH = -10;
    for (const isl of this.islands) {
      const dx = x - isl.x;
      const dz = z - isl.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < isl.radius) {
        const t = 1 - dist / isl.radius;
        const h = Math.pow(t, 1.35) * isl.peakHeight * 0.9;
        if (h > maxH) maxH = h;
      }
    }
    return maxH;
  }

  public update(time: number, _dt: number, extractionReady: boolean, focusTarget?: THREE.Vector3): void {
    this.oceanUniforms.uTime.value = time;
    this.skyUniforms.uTime.value = time;

    if (focusTarget) {
      this.oceanUniforms.uAircraftPos.value.copy(focusTarget);
      this.sunLight.target.position.copy(focusTarget);
      this.sunLight.position.copy(focusTarget).addScaledVector(this.sunDirection, 220);
      this.sunLight.target.updateMatrixWorld();
    }

    for (let i = 0; i < this.shoreRings.length; i++) {
      const ring = this.shoreRings[i];
      const pulse = 1 + Math.sin(time * 1.4 + i) * 0.022;
      ring.scale.set(pulse, pulse, 1);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(time * 1.4 + i) * 0.06;
    }

    const mat = this.tenderBeaconRing.material as THREE.MeshBasicMaterial;
    if (extractionReady) {
      mat.color.setHex(0x38f2a6);
      mat.opacity = 0.35 + Math.sin(time * 5.0) * 0.22;
      const s = 1 + Math.sin(time * 3.0) * 0.04;
      this.tenderBeaconRing.scale.set(s, s, 1);
    } else {
      mat.color.setHex(0x63a4c9);
      mat.opacity = 0.14;
      this.tenderBeaconRing.scale.set(1, 1, 1);
    }
  }
}
