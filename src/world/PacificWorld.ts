import * as THREE from 'three';
import { IslandInfo, WeatherState } from '../types';
import { createEnvironmentTextures, EnvironmentTextureBundle } from '../graphics/EnvironmentTextures';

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

const ISLAND_DEFS: Array<{ x: number; z: number; r: number; h: number; seed: number }> = [
  { x: -460, z: -280, r: 165, h: 118, seed: 11 },
  { x: 520, z: -340, r: 185, h: 145, seed: 23 },
  { x: -160, z: -760, r: 205, h: 168, seed: 37 },
  { x: 640, z: 220, r: 150, h: 102, seed: 53 },
  { x: -680, z: 260, r: 170, h: 124, seed: 71 },
  { x: 240, z: -880, r: 145, h: 110, seed: 89 },
  { x: -780, z: -720, r: 175, h: 134, seed: 107 },
  { x: 840, z: -740, r: 165, h: 128, seed: 131 },
];

export class PacificWorld {
  public readonly group = new THREE.Group();
  public readonly islands: IslandInfo[] = [];
  public readonly tenderPosition = new THREE.Vector3(0, 0, 260);
  public readonly tenderRadius = 115;
  public readonly sunDirection = new THREE.Vector3(0.54, 0.32, -0.78).normalize();
  public readonly windVector = new THREE.Vector3(4.5, 0, -2.2);
  public sunLight!: THREE.DirectionalLight;

  private scene: THREE.Scene;
  private textures: EnvironmentTextureBundle;
  private hemiLight!: THREE.HemisphereLight;
  private skyUniforms!: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uCloudCover: { value: number };
    uStorminess: { value: number };
  };
  private oceanUniforms!: {
    uTime: { value: number };
    uSeaState: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyHorizon: { value: THREE.Color };
    uSkyZenith: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uAircraftPos: { value: THREE.Vector3 };
    uAircraftHeading: { value: number };
    uOnWater: { value: number };
    uIslands: { value: THREE.Vector4[] };
  };
  private tenderBeaconRing!: THREE.Mesh;
  private tenderRadarDish!: THREE.Group;
  private valleyMists: Array<{ sprite: THREE.Sprite; baseX: number; phase: number }> = [];
  private rainLines!: THREE.LineSegments;
  private rainMat!: THREE.LineBasicMaterial;
  private rainPositions!: Float32Array;
  private rainCount = 420;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.textures = createEnvironmentTextures();
    for (const d of ISLAND_DEFS) {
      this.islands.push({ x: d.x, z: d.z, radius: d.r, peakHeight: d.h });
    }
    this.setupTropicalAtmosphere(scene);
    this.buildAAAOcean();
    this.buildVolcanicIslands();
    this.buildSeaplaneTender();
    this.buildRainSystem();
    scene.add(this.group);
  }

  private setupTropicalAtmosphere(scene: THREE.Scene): void {
    const fogColor = new THREE.Color(0xb8dce8);
    scene.background = fogColor;
    scene.fog = new THREE.FogExp2(0xb8dce8, 0.00027);

    this.skyUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.sunDirection.clone() },
      uCloudCover: { value: 0.48 },
      uStorminess: { value: 0.0 },
    };

    const skyGeo = new THREE.SphereGeometry(3800, 48, 32);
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
        uniform float uCloudCover;
        uniform float uStorminess;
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
            p = rot * p * 2.03;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vDir);
          vec3 sunDir = normalize(uSunDir);
          float y = max(d.y, 0.0);

          // Crisp tropical Pacific cerulean sky shifting smoothly into dramatic storm slate during squalls
          vec3 zenithClear = vec3(0.11, 0.41, 0.78);
          vec3 midClear = vec3(0.35, 0.68, 0.89);
          vec3 horizonClear = vec3(0.86, 0.91, 0.90);

          vec3 zenithStorm = vec3(0.14, 0.21, 0.30);
          vec3 midStorm = vec3(0.28, 0.36, 0.44);
          vec3 horizonStorm = vec3(0.55, 0.62, 0.66);

          vec3 zenith = mix(zenithClear, zenithStorm, uStorminess);
          vec3 midSky = mix(midClear, midStorm, uStorminess);
          vec3 horizon = mix(horizonClear, horizonStorm, uStorminess);

          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, y));
          col = mix(col, zenith, smoothstep(0.22, 0.86, y));

          float sunDot = max(dot(d, sunDir), 0.0);
          float sunVis = 1.0 - uStorminess * 0.65;
          col += vec3(1.0, 0.84, 0.58) * pow(sunDot, 7.0) * 0.26 * sunVis;
          col += vec3(1.0, 0.92, 0.76) * pow(sunDot, 50.0) * 0.38 * sunVis;
          col += vec3(1.42, 1.26, 0.96) * smoothstep(0.9988, 0.9996, sunDot) * sunVis;

          // Sculptural Volumetric-Style Towering Cumulus Thunderheads + Crepuscular Sunbeams
          if (d.y > 0.01) {
            vec2 cloudUV = d.xz / (d.y + 0.16);
            vec2 drift = vec2(uTime * 0.006, -uTime * 0.003);
            float base = fbm(cloudUV * 0.68 + drift);
            float billow = fbm(cloudUV * 1.92 - drift * 1.25);
            float shape = base * 0.70 + billow * 0.36;
            float thresh = mix(0.51, 0.33, clamp(uCloudCover, 0.3, 0.9));
            float density = smoothstep(thresh, thresh + 0.22, shape);

            // Multi-step directional sun self-shadowing for dramatic 3D thunderhead depth
            vec2 sunStep = sunDir.xz / (max(sunDir.y, 0.24) + 0.16) * 0.14;
            float sh1 = fbm((cloudUV + sunStep * 0.55) * 0.68 + drift);
            float sh2 = fbm((cloudUV + sunStep * 1.25) * 0.68 + drift);
            float lit = clamp(1.18 - smoothstep(thresh - 0.02, thresh + 0.32, (sh1 * 0.6 + sh2 * 0.4)) * 0.88, 0.22, 1.0);

            vec3 cloudDark = mix(vec3(0.46, 0.54, 0.66), vec3(0.20, 0.24, 0.31), uStorminess);
            vec3 cloudLit = mix(vec3(1.04, 0.97, 0.88), vec3(0.84, 0.78, 0.70), uStorminess);
            vec3 cloudCol = mix(cloudDark, cloudLit, lit);

            // Golden backlit silver-lining rim around sun
            cloudCol += vec3(0.65, 0.45, 0.22) * pow(sunDot, 10.0) * (1.0 - density * 0.42) * sunVis;

            // Crepuscular god-ray shafts fanning down from sun through cloud gaps!
            float rayAngle = atan(d.y - sunDir.y, length(d.xz - sunDir.xz));
            float rayPattern = 0.5 + 0.5 * sin(rayAngle * 14.0 + base * 5.0);
            float godRays = pow(sunDot, 5.0) * rayPattern * smoothstep(0.02, 0.35, d.y) * (1.0 - density * 0.5) * 0.22 * sunVis;
            col += vec3(1.0, 0.86, 0.62) * godRays;

            float hFade = smoothstep(0.01, 0.12, d.y);
            col = mix(col, cloudCol, density * hFade * 0.95);
          }

          float hMist = exp(-abs(d.y) * 18.0);
          col = mix(col, horizon, hMist * 0.46);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.group.add(new THREE.Mesh(skyGeo, skyMat));

    this.hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x166e7d, 1.05);
    this.group.add(this.hemiLight);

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

  private buildAAAOcean(): void {
    const oceanGeo = new THREE.PlaneGeometry(6000, 6000, 148, 148);
    oceanGeo.rotateX(-Math.PI / 2);

    const islandVecs = ISLAND_DEFS.map((d) => new THREE.Vector4(d.x, d.z, d.r, d.h));

    this.oceanUniforms = {
      uTime: { value: 0 },
      uSeaState: { value: 1.0 },
      uSunDir: { value: this.sunDirection.clone() },
      uSunColor: { value: new THREE.Color(0xfff0d2) },
      uSkyHorizon: { value: new THREE.Color(0xc8e6f0) },
      uSkyZenith: { value: new THREE.Color(0x1f6aa8) },
      uFogColor: { value: new THREE.Color(0xb8dce8) },
      uFogDensity: { value: 0.00027 },
      uAircraftPos: { value: new THREE.Vector3(0, 36, 130) },
      uAircraftHeading: { value: 0 },
      uOnWater: { value: 0 },
      uIslands: { value: islandVecs },
    };

    const oceanMat = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uSeaState;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vWaveCrest;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float x = wp.x;
          float z = wp.z;
          float ss = uSeaState;

          // 6-wave directional Pacific swell (matched identically in CPU getWaveHeight/getWaveNormal)
          float p1 = x * 0.017 + z * 0.008 + uTime * 1.45;
          float p2 = -x * 0.009 + z * 0.021 + uTime * 1.18;
          float p3 = (x + z) * 0.013 - uTime * 0.92;
          float p4 = (x * 0.036 - z * 0.028) + uTime * 2.1;
          float p5 = (-x * 0.024 - z * 0.031) + uTime * 1.72;
          float p6 = (x * 0.052 + z * 0.015) - uTime * 2.45;

          float h = (
            sin(p1) * 0.90 +
            cos(p2) * 0.72 +
            sin(p3) * 0.48 +
            sin(p4) * 0.22 +
            cos(p5) * 0.18 +
            sin(p6) * 0.10
          ) * ss;
          wp.y += h;

          float dhdx = (
            cos(p1) * 0.017 * 0.90 +
            sin(p2) * 0.009 * 0.72 +
            cos(p3) * 0.013 * 0.48 +
            cos(p4) * 0.036 * 0.22 +
            sin(p5) * 0.024 * 0.18 +
            cos(p6) * 0.052 * 0.10
          ) * ss;
          float dhdz = (
            cos(p1) * 0.008 * 0.90 -
            sin(p2) * 0.021 * 0.72 +
            cos(p3) * 0.013 * 0.48 -
            cos(p4) * 0.028 * 0.22 +
            sin(p5) * 0.031 * 0.18 +
            cos(p6) * 0.015 * 0.10
          ) * ss;

          vNormal = normalize(vec3(-dhdx * 1.85, 1.0, -dhdz * 1.85));
          vWaveCrest = clamp((h / max(ss, 0.5) + 1.8) / 3.8, 0.0, 1.0);
          vWorldPos = wp.xyz;

          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uSeaState;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uAircraftPos;
        uniform float uAircraftHeading;
        uniform float uOnWater;
        uniform vec4 uIslands[8];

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
          n += vnoise(p * 0.11 + vec2(t * 0.55, t * 0.32)) * 0.50;
          n += vnoise(p * 0.26 - vec2(t * 0.78, -t * 0.45)) * 0.28;
          n += vnoise(p * 0.62 + vec2(-t * 1.1, t * 0.85)) * 0.15;
          n += vnoise(p * 1.40 + vec2(t * 1.5, -t * 1.2)) * 0.07;
          return n;
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);
          float dist = length(cameraPosition - vWorldPos);

          float detailFade = 1.0 / (1.0 + dist * dist * 0.0000075);
          vec2 p = vWorldPos.xz;
          float eps = 0.35;
          float h0 = oceanMicro(p);
          float hx = oceanMicro(p + vec2(eps, 0.0)) - h0;
          float hz = oceanMicro(p + vec2(0.0, eps)) - h0;

          vec3 N = normalize(vNormal + vec3(-hx, 0.0, -hz) * (0.98 * detailFade));

          // Dynamic shallow turquoise lagoon & breaking shore-surf around all 8 volcanic islands!
          float shallow = 0.0;
          float shoreSurf = 0.0;
          for (int i = 0; i < 8; i++) {
            vec2 delta = p - uIslands[i].xy;
            float dIsl = length(delta);
            float rad = uIslands[i].z;
            float band = 1.0 - smoothstep(rad * 0.85, rad * 1.45, dIsl);
            shallow = max(shallow, band);
            float surfWave = sin((dIsl - rad) * 0.35 - uTime * 2.6) * 0.5 + 0.5;
            float surfBand = smoothstep(rad * 1.16, rad * 0.94, dIsl) * smoothstep(rad * 0.78, rad * 0.92, dIsl);
            shoreSurf = max(shoreSurf, surfBand * smoothstep(0.45, 0.92, surfWave + (h0 - 0.5) * 0.45));
          }

          vec3 deepOcean = vec3(0.022, 0.19, 0.33);
          vec3 midTurquoise = vec3(0.04, 0.44, 0.54);
          vec3 crestEmerald = vec3(0.14, 0.73, 0.70);
          vec3 lagoonAqua = vec3(0.16, 0.82, 0.78);

          float NdotL = max(dot(N, L), 0.0);
          vec3 waterBody = mix(deepOcean, midTurquoise, smoothstep(0.12, 0.82, vWaveCrest * 0.75 + NdotL * 0.3));
          float backLight = pow(max(dot(V, -L + N * 0.45), 0.0), 3.0);
          waterBody = mix(waterBody, crestEmerald, clamp(backLight * 0.5 + vWaveCrest * 0.34, 0.0, 0.85) * (0.45 + 0.55 * detailFade));
          waterBody = mix(waterBody, lagoonAqua, shallow * 0.68);

          float F0 = 0.025;
          float fresnel = F0 + (1.0 - F0) * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 R = reflect(-V, N);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.55, max(R.y, 0.0)));
          skyRefl += uSunColor * pow(max(dot(R, L), 0.0), 12.0) * 0.34;

          vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.84, 0.04, 0.86));

          // Sunlit ocean glitter path
          vec3 H = normalize(L + V);
          float NdotH = max(dot(N, H), 0.0);
          col += uSunColor * (pow(NdotH, 60.0) * 0.34 + pow(NdotH, 520.0) * 2.15);

          // Wind-streaked whitecaps + breaking shore surf
          float foamNoise = vnoise(p * 0.30 + vec2(uTime * 0.35, -uTime * 0.22));
          float foamStreak = vnoise(vec2(p.x * 0.14, p.y * 0.45) + vec2(uTime * 0.25, 0.0));
          float whitecap = smoothstep(0.72 - (uSeaState - 1.0) * 0.08, 0.92, vWaveCrest + (foamNoise - 0.42) * 0.34 + (foamStreak - 0.5) * 0.18) * detailFade;
          float totalFoam = clamp(whitecap * 0.72 + shoreSurf * 0.88, 0.0, 0.94);

          // Real-time Catalina silhouette shadow + white V-wake foam on the ocean waves!
          float cH = cos(uAircraftHeading);
          float sH = sin(uAircraftHeading);
          vec2 shadowCenter = uAircraftPos.xz - L.xz * (uAircraftPos.y / max(L.y, 0.28));
          vec2 relSh = vWorldPos.xz - shadowCenter;
          vec2 localSh = vec2(relSh.x * cH - relSh.y * sH, relSh.x * sH + relSh.y * cH);
          float altScale = 1.0 + uAircraftPos.y * 0.012;
          // Cross-shaped wing + fuselage aircraft shadow silhouette!
          float wingMask = (1.0 - smoothstep(9.0 * altScale, 15.0 * altScale, abs(localSh.x))) * (1.0 - smoothstep(1.8 * altScale, 4.5 * altScale, abs(localSh.y)));
          float fuseMask = (1.0 - smoothstep(1.5 * altScale, 3.8 * altScale, abs(localSh.x))) * (1.0 - smoothstep(6.5 * altScale, 11.0 * altScale, abs(localSh.y)));
          float shAlpha = clamp(max(wingMask, fuseMask), 0.0, 1.0) * clamp(1.0 - uAircraftPos.y / 115.0, 0.0, 0.55);

          // V-wake foam behind Catalina when skimming/planing low over water
          vec2 relCraft = vWorldPos.xz - uAircraftPos.xz;
          vec2 localCraft = vec2(relCraft.x * cH - relCraft.y * sH, relCraft.x * sH + relCraft.y * cH);
          float wakeAlpha = 0.0;
          if (localCraft.y > 0.0 && localCraft.y < 85.0 && uAircraftPos.y < 14.0) {
            float halfWidth = 2.2 + localCraft.y * 0.22;
            float edge = exp(-pow((abs(localCraft.x) - halfWidth * 0.75) / (2.5 + localCraft.y * 0.05), 2.0));
            float centerWash = exp(-pow(localCraft.x / (3.2 + localCraft.y * 0.08), 2.0)) * 0.65;
            float fadeTail = (1.0 - localCraft.y / 85.0) * clamp(1.0 - (uAircraftPos.y - 2.0) / 12.0, 0.0, 1.0);
            wakeAlpha = clamp((edge + centerWash) * fadeTail * (0.65 + foamNoise * 0.55), 0.0, 0.85);
          }

          col *= (1.0 - shAlpha);
          col = mix(col, vec3(0.95, 0.99, 1.0), clamp(totalFoam + wakeAlpha, 0.0, 0.95));

          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.group.add(oceanMesh);
  }

  public getWaveHeight(x: number, z: number, time: number, seaState = 1.0): number {
    const p1 = x * 0.017 + z * 0.008 + time * 1.45;
    const p2 = -x * 0.009 + z * 0.021 + time * 1.18;
    const p3 = (x + z) * 0.013 - time * 0.92;
    const p4 = x * 0.036 - z * 0.028 + time * 2.1;
    const p5 = -x * 0.024 - z * 0.031 + time * 1.72;
    const p6 = x * 0.052 + z * 0.015 - time * 2.45;
    return (
      (Math.sin(p1) * 0.9 +
        Math.cos(p2) * 0.72 +
        Math.sin(p3) * 0.48 +
        Math.sin(p4) * 0.22 +
        Math.cos(p5) * 0.18 +
        Math.sin(p6) * 0.1) *
      seaState
    );
  }

  public getWaveNormal(
    x: number,
    z: number,
    time: number,
    seaState = 1.0,
    out = new THREE.Vector3()
  ): THREE.Vector3 {
    const eps = 1.2;
    const hL = this.getWaveHeight(x - eps, z, time, seaState);
    const hR = this.getWaveHeight(x + eps, z, time, seaState);
    const hD = this.getWaveHeight(x, z - eps, time, seaState);
    const hU = this.getWaveHeight(x, z + eps, time, seaState);
    return out.set((hL - hR) / (2 * eps), 1, (hD - hU) / (2 * eps)).normalize();
  }

  private buildVolcanicIslands(): void {
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: this.textures.bumpMap,
      bumpScale: 2.1,
      roughnessMap: this.textures.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    });

    const palmTrunkMatrices: THREE.Matrix4[] = [];
    const palmFrondMatrices: THREE.Matrix4[] = [];
    const bushMatrices: THREE.Matrix4[] = [];
    const boulderMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const d of ISLAND_DEFS) {
      const segs = 48;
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
          h = -4 + Math.pow(t, 1.38) * d.h * (0.66 + ridge * 0.6) + crag * 18 * t;
          if (effR < 0.16 && h > d.h * 0.65) h -= (0.16 - effR) * 78;
        }
        pos.setY(i, h);

        if (h < 0.5) col.setHex(0x1db8b2);
        else if (h < 2.5) col.setHex(0xb89e76);
        else if (h < 6.4) col.setHex(0xebd4a2);
        else if (h < d.h * 0.58) {
          const lush = fbm2(lx * 0.055, lz * 0.055);
          col.setRGB(0.1 + lush * 0.11, 0.27 + lush * 0.22, 0.09 + lush * 0.06);
        } else {
          const rock = 0.2 + fbm2(lx * 0.09, lz * 0.09) * 0.16;
          col.setRGB(rock, rock * 0.96, rock * 0.89);
        }
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;

        // Coastal volcanic boulders near sandy waterline
        if (h > 0.2 && h < 4.5 && i % 23 === 0 && hash2(lx, lz + d.seed) > 0.58) {
          const bs = 2.5 + hash2(lz, lx) * 4.5;
          dummy.position.set(d.x + lx, h - 0.6, d.z + lz);
          dummy.rotation.set(hash2(lx, lz) * 3, hash2(lz, lx) * 6, 0);
          dummy.scale.set(bs, bs * 0.65, bs * 0.9);
          dummy.updateMatrix();
          boulderMatrices.push(dummy.matrix.clone());
        }

        // Dense tropical jungle canopy clusters on mid-slopes (low-slung organic foliage!)
        if (h > 7 && h < d.h * 0.52 && i % 11 === 0 && hash2(lx + 7, lz + d.seed) > 0.4) {
          const cs = 5.2 + hash2(lx, lz + 9) * 6.5;
          dummy.position.set(d.x + lx, h + cs * 0.14, d.z + lz);
          dummy.rotation.set(0, hash2(lx, lz) * 6, 0);
          dummy.scale.set(cs * 1.15, cs * 0.36, cs * 1.15);
          dummy.updateMatrix();
          bushMatrices.push(dummy.matrix.clone());
        }

        // Arched 6-frond coconut palms along beaches & lower ridges
        if (h > 3.8 && h < d.h * 0.36 && i % 9 === 0 && hash2(lx + d.seed, lz) > 0.44) {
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
          for (let f = 0; f < 6; f++) {
            dummy.position.set(topX, topY, topZ);
            dummy.rotation.set(0.42, baseYaw + (f * Math.PI * 2) / 6, 0);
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

      // Soft valley mist wisps clinging to mountain ridges (Reference Image 2!)
      for (let m = 0; m < 2; m++) {
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.textures.mistTexture,
            color: 0xf4f9fc,
            transparent: true,
            opacity: 0.32,
            depthWrite: false,
          })
        );
        const mx = d.x + (m === 0 ? -d.r * 0.25 : d.r * 0.28);
        sp.position.set(mx, d.h * 0.48, d.z + (m === 0 ? 22 : -28));
        sp.scale.set(d.r * 1.15, d.h * 0.42, 1);
        this.valleyMists.push({ sprite: sp, baseX: mx, phase: d.seed + m * 2.1 });
        this.group.add(sp);
      }
    }

    // Instanced coastal boulders
    if (boulderMatrices.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(1, 0);
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b3e3d, roughness: 0.92, flatShading: true });
      const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, boulderMatrices.length);
      boulderMatrices.forEach((m, idx) => rockInst.setMatrixAt(idx, m));
      rockInst.instanceMatrix.needsUpdate = true;
      this.group.add(rockInst);
    }

    // Instanced tropical jungle canopy clusters
    if (bushMatrices.length > 0) {
      const bushGeo = new THREE.IcosahedronGeometry(1, 1);
      const bushMat = new THREE.MeshStandardMaterial({
        map: this.textures.canopyMap,
        color: 0x3f8a44,
        roughness: 0.88,
      });
      const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushMatrices.length);
      bushMatrices.forEach((m, idx) => bushInst.setMatrixAt(idx, m));
      bushInst.instanceMatrix.needsUpdate = true;
      this.group.add(bushInst);
    }

    // Instanced coconut palm trunks + arched 6-frond crowns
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
        fp.setXYZ(i, fp.getX(i) * Math.sin(t * Math.PI), -Math.pow(t, 1.9) * 2.4, py);
      }
      frondGeo.computeVertexNormals();
      const frondMat = new THREE.MeshStandardMaterial({ color: 0x2c7538, roughness: 0.78, side: THREE.DoubleSide });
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

    // Aft seaplane landing circle deck marking
    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(6.5, 7.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xf7c948, side: THREE.DoubleSide })
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(0, 9.85, 24);
    ship.add(padRing);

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

    // Rotating naval search radar dish on top of mast
    this.tenderRadarDish = new THREE.Group();
    this.tenderRadarDish.position.set(0, 46, -16);
    const dishBar = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.6, 0.5), superMat);
    this.tenderRadarDish.add(dishBar);
    ship.add(this.tenderRadarDish);

    // Bow & stern wake foam decals
    const wakeMat = new THREE.MeshBasicMaterial({
      map: this.textures.wakeFoamTexture,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const sternWake = new THREE.Mesh(new THREE.PlaneGeometry(34, 75), wakeMat);
    sternWake.rotation.x = -Math.PI / 2;
    sternWake.position.set(0, 0.9, 78);
    ship.add(sternWake);

    const crane = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 22), craneMat);
    crane.position.set(0, 16, 38);
    crane.rotation.x = -0.38;
    ship.add(crane);

    const ringGeo = new THREE.RingGeometry(this.tenderRadius - 3.5, this.tenderRadius, 56);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38f2a6,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    this.tenderBeaconRing = new THREE.Mesh(ringGeo, ringMat);
    this.tenderBeaconRing.position.y = 1.6;
    ship.add(this.tenderBeaconRing);

    this.group.add(ship);
  }

  private buildRainSystem(): void {
    const geo = new THREE.BufferGeometry();
    this.rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 140;
      const ry = (Math.random() - 0.5) * 90;
      const rz = (Math.random() - 0.5) * 140;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 0.6;
      this.rainPositions[idx + 4] = ry - 4.2;
      this.rainPositions[idx + 5] = rz + 0.4;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xcbe8f5, transparent: true, opacity: 0 });
    this.rainLines = new THREE.LineSegments(geo, this.rainMat);
    this.rainLines.visible = false;
    this.group.add(this.rainLines);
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

  public update(
    time: number,
    dt: number,
    extractionReady: boolean,
    focusTarget?: THREE.Vector3,
    aircraftHeadingRad = 0,
    isOnWater = false,
    weather?: WeatherState
  ): void {
    const seaState = weather?.seaState ?? 1.0;
    const cloudCover = weather?.cloudCover ?? 0.48;
    const rain = weather?.rainIntensity ?? 0;
    const storminess = Math.min(1, rain * 0.85 + Math.max(0, cloudCover - 0.55) * 1.1);

    this.oceanUniforms.uTime.value = time;
    this.oceanUniforms.uSeaState.value = seaState;
    this.oceanUniforms.uAircraftHeading.value = aircraftHeadingRad;
    this.oceanUniforms.uOnWater.value = isOnWater ? 1 : 0;

    this.skyUniforms.uTime.value = time;
    this.skyUniforms.uCloudCover.value = cloudCover;
    this.skyUniforms.uStorminess.value = storminess;

    if (weather) {
      this.windVector.set(weather.windX, 0, weather.windZ);
      this.oceanUniforms.uFogDensity.value = weather.visibilityFog;
      const fogCol = new THREE.Color(0xb8dce8).lerp(new THREE.Color(0x7c8f9b), storminess * 0.7);
      this.oceanUniforms.uFogColor.value.copy(fogCol);
      this.oceanUniforms.uSkyHorizon.value.copy(fogCol);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(fogCol);
        this.scene.fog.density = weather.visibilityFog;
      }
      this.sunLight.intensity = 2.55 * (1 - storminess * 0.42);
    }

    if (focusTarget) {
      this.oceanUniforms.uAircraftPos.value.copy(focusTarget);
      this.sunLight.target.position.copy(focusTarget);
      this.sunLight.position.copy(focusTarget).addScaledVector(this.sunDirection, 220);
      this.sunLight.target.updateMatrixWorld();
    }

    // Rotate tender radar dish
    this.tenderRadarDish.rotation.y += dt * 1.4;

    // Drift mountain valley mist wisps gently
    for (const m of this.valleyMists) {
      m.sprite.position.x = m.baseX + Math.sin(time * 0.25 + m.phase) * 18;
    }

    // 3D tropical squall rain curtain around the aircraft
    if (rain > 0.08 && focusTarget) {
      this.rainLines.visible = true;
      this.rainMat.opacity = Math.min(0.45, rain * 0.52);
      this.rainLines.position.copy(focusTarget);
      const posAttr = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        arr[idx + 1] -= dt * 78;
        arr[idx + 4] -= dt * 78;
        if (arr[idx + 1] < -45) {
          arr[idx + 1] += 90;
          arr[idx + 4] += 90;
        }
      }
      posAttr.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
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
