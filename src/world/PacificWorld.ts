import * as THREE from 'three';
import { FoliageWind } from './Tasman';
import {pacificMaps,type PacificMap} from './PacificMaps';
import {oceanSegments,oceanIndices,oceanRanges,oceanLevel} from './OceanGrid';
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

// One shared 64 KiB lattice. Linear filtering blends the four neighbouring
// samples in hardware, replacing four trigonometric hashes per noise octave.
// It is independent of the map and lives for the lifetime of the renderer.
function buildOceanLattice(){
  const side=256;
  const pixels=new Uint8Array(side*side);
  for(let i=0;i<pixels.length;i++)pixels[i]=Math.floor(256*hash2(i%side,Math.floor(i/side)));
  const texture=new THREE.DataTexture(pixels,side,side,THREE.RedFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
const oceanLattice=buildOceanLattice();

export class PacificWorld {
  public readonly group = new THREE.Group();
  public readonly islands: IslandInfo[] = [];
  coastalDefence?:import('../game/Breakwater').Breakwater;
  public readonly tenderPosition = new THREE.Vector3(0, 0, 260);
  public readonly tenderRadius = 115;
  public readonly sunDirection = new THREE.Vector3(0.54, 0.32, -0.78).normalize();
  public readonly windVector = new THREE.Vector3(4.5, 0, -2.2);
  private readonly foliageWind = new FoliageWind();
  public sunLight!: THREE.DirectionalLight;

  private scene: THREE.Scene;
  private textures!: EnvironmentTextureBundle;
  private hour?: number;
  private bounce!: THREE.DirectionalLight;
  private readonly lightLevel = {value: 1};
  private readonly horizonFog = {value: new THREE.Color(0xb8dce8)};
  private readonly twilight = {value: 0};
  private readonly cloudDrift = {value: new THREE.Vector2()};
  private readonly dayEnvironment: number;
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
    uWake: { value: THREE.Vector4[] };
    uWakeBounds: { value: THREE.Vector4 };
    uIslands: { value: THREE.Vector4[] };
  };
  private tenderBeaconRing!: THREE.Mesh;
  private tenderRadarDish!: THREE.Group;
  private valleyMists: Array<{ sprite: THREE.Sprite; baseX: number; phase: number }> = [];
  private rainLines!: THREE.LineSegments;
  private rainMat!: THREE.LineBasicMaterial;
  private rainPositions!: Float32Array;
  private rainCount = 420;

  constructor(scene: THREE.Scene, private readonly tasman = false, private readonly map:PacificMap='lagoon') {
    this.scene = scene;
    this.dayEnvironment = scene.environmentIntensity;
    if (!tasman) this.textures = createEnvironmentTextures();
    if (!tasman) for (const d of pacificMaps[this.map].islands) {
      this.islands.push({ x: d.x, z: d.z, radius: d.r, peakHeight: d.h });
    }
    this.setupTropicalAtmosphere(scene);
    this.buildAAAOcean();
    if (!tasman) {
      this.buildVolcanicIslands();
      this.buildSeaplaneTender();
    }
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
      uniforms: { ...this.skyUniforms, uDay: this.lightLevel, uTwilight: this.twilight, uDrift: this.cloudDrift, uHorizonFog: this.horizonFog },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          // Sky follows the eye even at large map coordinates and sits at the far clip plane.
          vDir = normalize(position);
          gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform float uCloudCover;
        uniform float uStorminess;
        uniform float uDay;
        uniform float uTwilight;
        uniform vec2 uDrift;
        uniform vec3 uHorizonFog;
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
          vec3 zenithClear = vec3(0.025, 0.13, 0.36);
          vec3 midClear = vec3(0.048, 0.25, 0.55);
          vec3 horizonClear = vec3(0.49, 0.665, 0.77);

          vec3 zenithStorm = vec3(0.14, 0.21, 0.30);
          vec3 midStorm = vec3(0.28, 0.36, 0.44);
          vec3 horizonStorm = vec3(0.55, 0.62, 0.66);

          vec3 zenith = mix(zenithClear, zenithStorm, uStorminess);
          vec3 midSky = mix(midClear, midStorm, uStorminess);
          vec3 horizon = mix(horizonClear, horizonStorm, uStorminess);

          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.135, y));
          col = mix(col, zenith, smoothstep(0.22, 0.86, y));

          float sunDot = max(dot(d, sunDir), 0.0);
          float sunVis = 1.0 - uStorminess * 0.86;
          col += vec3(1.0, 0.84, 0.58) * pow(sunDot, 7.0) * 0.11 * sunVis;
          col += vec3(1.0, 0.92, 0.76) * pow(sunDot, 55.0) * 0.27 * sunVis;
          col += vec3(1.42, 1.26, 0.96) * smoothstep(0.99946, 0.99978, sunDot) * sunVis;

          // Sculptural Volumetric-Style Towering Cumulus Thunderheads + Crepuscular Sunbeams
          if (d.y > 0.01) {
            // Cumulus decks seen along converging sight lines, drifting at different altitudes.
            vec2 drift = uDrift;
            // A distant ring of updrafts at the trade-wind inversion. Map azimuth
            // around a circle to avoid a seam as the aircraft turns through north.
            if (d.y < 0.30) {
              vec2 dir = normalize(d.xz);
              vec2 az = dir * 6.4 + drift * 0.47;
              float towers = vnoise(az);
              vec2 point = dir * (8.0 + 8.0*d.y) + drift;
              float detail = fbm(point * 1.63 + towers * 0.62);
              float tufts = vnoise(point * 5.9 + detail*1.41);
              float height = 0.042 + 0.139*towers*towers + 0.163*(detail-0.43)
                + 0.034*(tufts-0.50);
              float cap = height - d.y;
              float cloud = smoothstep(-0.012,0.014,cap) *
                smoothstep(0.024,0.069,d.y) * smoothstep(0.29,0.68,towers+detail*0.21);
              float shade = smoothstep(0.05,0.21,d.y) * 0.87 + (detail-0.48)*1.72 + 0.3*(tufts-0.5);
              float silver = (1.0-smoothstep(0.0,0.025,cap))*sunVis;
              vec3 baseCol = mix(vec3(0.29,0.36,0.46),vec3(0.13,0.18,0.24),uStorminess);
              vec3 capCol = mix(vec3(1.18,1.10,0.95),vec3(0.48,0.54,0.61),uStorminess);
              vec3 deck = mix(baseCol, capCol, clamp(shade+silver*0.46,0.0,1.0));
              col = mix(col, deck, cloud*0.86);
            }
            vec2 wind = sunDir.xz * 0.24;
            vec2 uv = d.xz / (d.y + 0.22) + cameraPosition.xz / 3400.0;
            float high = fbm(uv * vec2(1.6, 3.6) - drift);
            col = mix(col, horizon, smoothstep(0.52,0.78,high) * 0.37);
            vec2 q = uv * vec2(1.48,1.06) + drift;
            float mass = fbm(q);
            float billow = fbm(q * 3.8 + drift * 0.44 + mass * 0.85);
            float shape = mass * 0.74 + billow * 0.32;
            float thresh = mix(0.765, 0.39, uCloudCover);
            float density = smoothstep(thresh - 0.027, thresh + 0.045, shape);
            float occlusion = fbm(q + wind);
            float edge = smoothstep(-0.10, 0.15, mass - occlusion + (billow - 0.5) * 0.26);
            // Deep undersides below the sunward lobes and a thin scattering rim.
            float relief = smoothstep(0.28,0.72,billow) - smoothstep(0.42,0.78,occlusion);
            float lit = clamp(0.48 + edge * 0.66 - density * 0.40 + relief*0.36, 0.0, 1.0);
            vec3 cloudDark = mix(vec3(0.22,0.30,0.43), vec3(0.045,0.072,0.105), uStorminess);
            vec3 cloudLit = mix(vec3(1.15,1.04,0.86),vec3(0.54,0.61,0.68), uStorminess);
            vec3 cloudCol = mix(cloudDark, cloudLit, lit);
            cloudCol += vec3(0.90,0.69,0.44)*pow(sunDot,12.0)*(1.0-density*0.90)*sunVis;
            col = mix(col, cloudCol, density * smoothstep(0.07,0.19,d.y));

            // Project a moving strip of cloud cover onto the fan of directions
            // below the sun. Forward scattering fades with cloud opacity.
            if (sunDot > 0.64 && d.y < sunDir.y) {
              float side = dot(d.xz,normalize(vec2(-sunDir.z,sunDir.x)));
              float slope = side / max(0.055, sunDir.y-d.y);
              vec2 strip = vec2(slope*3.5 + uTime*0.045, uTime*0.025 + 2.76);
              float gaps = 0.66*vnoise(strip) + 0.34*vnoise(strip*3.4);
              float shaft = smoothstep(0.34,0.78,gaps) * smoothstep(0.68,0.98,sunDot);
              shaft *= smoothstep(0.025,0.16,sunDir.y-d.y)*smoothstep(0.01,0.08,d.y);
              col += vec3(0.125,0.095,0.061) * shaft * (1.0-density*0.84) * sunVis;
            }
          }

          float hMist = exp(-abs(d.y) * 18.0);
          col = mix(col, horizon, hMist * 0.46);
          float dusk = uTwilight * exp(-5.4*y) * sunVis;
          col = mix(col, vec3(1.0,0.39,0.13), dusk*(0.36+0.48*pow(sunDot,6.0)));
          if (uDay < 0.999) {
            vec3 night = mix(vec3(0.022,0.044,0.091),vec3(0.0009,0.0027,0.013),smoothstep(0.0,0.48,y));
            // Spherical star field anchored in world space. Moonlight illuminates the same
            // cloud shapes that obscure the stars as a front passes overhead.
            float overcast = smoothstep(0.4,0.85,col.r) * smoothstep(0.04,0.23,y);
            vec2 lattice = d.xz / (1.0 + y) * 310.0;
            float seed = hash(floor(lattice));
            float star = 1.0 - smoothstep(0.02,0.19,length(fract(lattice)-vec2(0.5)));
            float stars = star * smoothstep(0.967,1.0,seed) * smoothstep(0.035,0.20,y);
            night += stars * vec3(0.50,0.61,0.78) * (1.0-overcast) * sunVis;
            night += col * vec3(0.016,0.027,0.051);
            night += vec3(0.68,0.79,1.0)*sunVis*(smoothstep(0.99952,0.9997,sunDot)+0.084*pow(sunDot,95.0));
            col = mix(night,col,uDay);
          }
          col = mix(uHorizonFog, col, smoothstep(0.0,0.063+0.04*uStorminess,d.y));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = 99;
    this.group.add(sky);

    this.hemiLight = new THREE.HemisphereLight(0xd6eaff, 0x21596a, 1.10);
    this.group.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe8c0, 2.55);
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
    this.bounce = bounce;
    this.group.add(bounce);
  }

  private oceanMesh!: THREE.Mesh;
  private oceanDetail=0;
  private lastWakeSample = -1;
  private lastHullPos = new THREE.Vector3();
  private wakeSpeed = 0;

  private recordWake(position: THREE.Vector3, time: number, dt: number, onWater: boolean): void {
    const wake = this.oceanUniforms.uWake.value;
    const distance = Math.hypot(position.x-this.lastHullPos.x,position.z-this.lastHullPos.z);
    if (this.lastWakeSample < 0 || distance > 15 || time < this.lastWakeSample) {
      for (const point of wake) point.set(position.x,position.z,time,0);
      this.wakeSpeed = 0;
      this.lastWakeSample = time;
    } else if (dt > 0) {
      this.wakeSpeed = THREE.MathUtils.damp(this.wakeSpeed,distance/dt,9,dt);
    }
    this.lastHullPos.copy(position);
    // Index zero follows the hull. Older points stay fixed in world space so
    // the wake curls through turns and fades naturally after liftoff.
    const strength = onWater ? THREE.MathUtils.smoothstep(this.wakeSpeed,0.6,18) : 0;
    wake[0].set(position.x,position.z,time,strength);
    if (time - this.lastWakeSample >= 0.21) {
      for (let i=wake.length-1; i>0; i--) wake[i].copy(wake[i-1]);
      this.lastWakeSample = time;
    }
    const bounds = this.oceanUniforms.uWakeBounds.value;
    bounds.set(1e5,1e5,-1e5,-1e5);
    for (const pt of wake) {
      if (pt.w <= 0 || time-pt.z > 4) continue;
      bounds.x = Math.min(bounds.x,pt.x-32);
      bounds.y = Math.min(bounds.y,pt.y-32);
      bounds.z = Math.max(bounds.z,pt.x+32);
      bounds.w = Math.max(bounds.w,pt.y+32);
    }
  }

  private buildAAAOcean(): void {
    // A dense central patch travels with the plane. The outer rows stretch
    // to the horizon without the cost of tessellating the whole Pacific.
    // The sea shader calculates its own normals and doesn't read UVs.
    const oceanGeo = new THREE.BufferGeometry();
    const width=oceanSegments+1;
    const grid = new THREE.BufferAttribute(new Float32Array(width*width*3),3);
    oceanGeo.setAttribute('position',grid);
    oceanGeo.setIndex(new THREE.BufferAttribute(oceanIndices,1));
    oceanGeo.setDrawRange(0,oceanRanges[0].count);
    const spread = (v:number) => v * (1.25 + 17 * (v/192)**4 + 280 * (v/192)**10);
    for (let i=0;i<grid.count;i++) {
      grid.setXYZ(i,spread(i%width-oceanSegments/2),0,spread(Math.floor(i/width)-oceanSegments/2));
    }

    const islandVecs = pacificMaps[this.map].islands.map((d) => new THREE.Vector4(d.x, d.z, d.r, d.h));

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
      uWake: { value: Array.from({ length: 19 }, () => new THREE.Vector4(0,0,-10,0)) },
      uWakeBounds: { value: new THREE.Vector4() },
      uIslands: { value: islandVecs },
    };

    const oceanMat = new THREE.ShaderMaterial({
      // Drawn after land, so leave equal-depth shoreline pixels to the terrain.
      depthFunc: THREE.LessDepth,
      defines: this.tasman ? { TASMAN: 1 } : this.map==='coral' ? { CORAL: 1 } : {},
      uniforms: { ...this.oceanUniforms, uDay: this.lightLevel, uLattice:{value:oceanLattice} },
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

          // 8-wave directional Pacific swell (matched identically in CPU getWaveHeight/getWaveNormal)
          float p1 = x * 0.017 + z * 0.008 + uTime * 1.45;
          float p2 = -x * 0.009 + z * 0.021 + uTime * 1.18;
          float p3 = (x + z) * 0.013 - uTime * 0.92;
          float p4 = (x * 0.036 - z * 0.028) + uTime * 2.1;
          float p5 = (-x * 0.024 - z * 0.031) + uTime * 1.72;
          float p6 = (x * 0.052 + z * 0.015) - uTime * 2.45;

          // Bend the wave fronts with the passing swell. Filter the shorter
          // wavelengths as the mesh coarsens beyond the interaction zone.
          float weight = (1.0 - smoothstep(100.0, 310.0, length(position.xz))) *
                         (1.0 - smoothstep(85.0,180.0,cameraPosition.y));
          float p7 = x*0.109 + z*0.237 - uTime*1.60 + 1.45*sin(p4);
          float p8 = x*0.308 - z*0.142 + uTime*1.82 + 1.27*cos(p5);
          float chopHeight = weight*(0.25*sin(p7) + 0.15*cos(p8));
          float h = (
            sin(p1) * 0.90 +
            cos(p2) * 0.72 +
            sin(p3) * 0.48 +
            sin(p4) * 0.22 +
            cos(p5) * 0.18 +
            sin(p6) * 0.10 + chopHeight
          ) * ss;
          wp.y += h;

          float dhdx = (
            cos(p1) * 0.017 * 0.90 +
            sin(p2) * 0.009 * 0.72 +
            cos(p3) * 0.013 * 0.48 +
            cos(p4) * 0.036 * 0.22 +
            sin(p5) * 0.024 * 0.18 +
            cos(p6) * 0.052 * 0.10 + weight*(
              0.25*cos(p7)*(0.109 + 0.0522*cos(p4)) -
              0.15*sin(p8)*(0.308 + 0.03048*sin(p5)))
          ) * ss;
          float dhdz = (
            cos(p1) * 0.008 * 0.90 -
            sin(p2) * 0.021 * 0.72 +
            cos(p3) * 0.013 * 0.48 -
            cos(p4) * 0.028 * 0.22 +
            sin(p5) * 0.031 * 0.18 +
            cos(p6) * 0.015 * 0.10 + weight*(
              0.25*cos(p7)*(0.237 - 0.0406*cos(p4)) -
              0.15*sin(p8)*(-0.142 + 0.03937*sin(p5)))
          ) * ss;

          vNormal = normalize(vec3(-dhdx * 1.85, 1.0, -dhdz * 1.85));
          vWaveCrest = clamp(0.47 + h / max(ss,0.5)*0.12 + chopHeight*0.67,0.0,1.0);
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
        uniform vec4 uWake[19];
        uniform vec4 uWakeBounds;
        uniform vec4 uIslands[8];
        uniform float uDay;

        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vWaveCrest;

        uniform sampler2D uLattice;
        float vnoise(vec2 p) {
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return texture2D(uLattice, (floor(p)+u+0.5)/256.0).r;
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
          // Long swells are sampled in world space above. Rotate the capillary
          // wave fronts independently, fading frequencies beyond pixel resolution.
          float eps = 0.35;
          // Filter ripples before they become sub-pixel sparkle. Retain
          // long swell and a broken glitter path from cruising altitude.
          float fine = 1.0-smoothstep(185.0,530.0,dist);
          float h0 = vnoise(p*0.074 + vec2(0.18,0.09)*uTime);
          vec2 chop = vec2(0.0);
          if(fine>0.0){
            float h = oceanMicro(p);
            chop = (vec2(oceanMicro(p+vec2(eps,0.0)), oceanMicro(p+vec2(0.0,eps)))-h)*2.42*fine;
            h0 = mix(h0,h,fine);
          }
          vec2 fronts = mat2(0.83,-0.56,0.56,0.83) * p;
          chop += vec2(0.033,0.057)*cos(fronts.y*1.85 + uTime*3.7 + h0*6.0)
            * (1.0-smoothstep(65.0,225.0,dist));
          // The stretched mesh aliases against the swells at long distances.
          // Fade unresolved wave slopes into the broad sky reflection.
          float swell = 1.0-smoothstep(680.0,2100.0,dist);
          vec3 N = normalize(mix(vec3(0.,1.,0.),vNormal,swell) - vec3(chop.x,0.0,chop.y)*detailFade*sqrt(uSeaState));
          float crest = mix(0.47,vWaveCrest,swell);
          vec3 R = reflect(-V, N);
          float invHorizontal=1.0/max(length(R.xz),0.001);
          vec2 viewDir = R.xz * invHorizontal;
          float reflectedLand = 0.0;

          // Keep the reef fixed in map space. Shallow gaps expose pale sand
          // while the deeper channels stay blue even under the same swell.
          float shelf = vnoise(p*0.012) + 0.38*vnoise(p*0.054);
          float reef = smoothstep(0.34,1.04,shelf);
          float shallow = 0.0;
          float shoreSurf = 0.0;
          #ifdef CORAL
            // Shallow bank with a broken outer reef and a deeper central pool.
            float ring = length(p - vec2(0.0,-170.0)) + (vnoise(p*0.009)-0.5)*116.0;
            shallow = 0.26 + 0.65*smoothstep(285.0,695.0,ring);
            shallow *= 1.0-smoothstep(870.0,1120.0,ring);
            float lip = 1.0-smoothstep(5.0,42.0,abs(ring-940.0));
            shoreSurf = lip*smoothstep(0.36,0.75,h0+0.2*sin(ring*0.2+uTime*2.1));
          #endif
          #ifndef TASMAN
          float shore = 1e6;
          float coastalDistance = 1e6;
          for (int i = 0; i < 8; i++) {
            vec2 delta = p - uIslands[i].xy;
            float dIsl = length(delta);
            float rad = uIslands[i].z;
            // Approximate reflected relief without a second world render.
            float along = dot(-delta,viewDir);
            float crossTrack = abs(dot(delta,vec2(-viewDir.y,viewDir.x)));
            float ridge = uIslands[i].w * max(0.0,1.0-crossTrack/rad);
            float rayY = abs(R.y)*along*invHorizontal;
            reflectedLand = max(reflectedLand, step(0.0,along)*smoothstep(0.0,24.0,ridge-rayY));
            float edge=dIsl-rad;
            shore=min(shore,edge);
            // Two islands can have different radii. Compare relative depth
            // independently so adjacent reef shelves blend continuously.
            coastalDistance=min(coastalDistance,edge/rad);
          }
          float bank = coastalDistance + (reef-0.5)*0.18;
          shallow=max(shallow,1.0-smoothstep(-0.12,0.68,bank));
          float surfBand=smoothstep(-0.25,-0.10,bank)*(1.0-smoothstep(-0.04,0.17,bank));
          float wave=sin(shore*0.31 + uTime*2.25 + reef*5.5 + h0*2.0);
          shoreSurf=max(shoreSurf,surfBand*smoothstep(0.07,0.88,wave+(h0-0.5)*0.75));
          #endif
          vec3 deepOcean = vec3(0.004, 0.034, 0.096);
          vec3 midTurquoise = vec3(0.008, 0.097, 0.174);
          vec3 crestEmerald = vec3(0.017, 0.31, 0.28);
          vec3 lagoonAqua = mix(vec3(0.16,0.81,0.68),vec3(0.007,0.33,0.32),reef);

          float NdotL = max(dot(N, L), 0.0);
          vec3 waterBody = mix(deepOcean, midTurquoise, smoothstep(0.12, 0.82, crest * 0.75 + NdotL * 0.3));
          float backLight = pow(max(dot(V, -L + N * 0.45), 0.0), 3.0);
          waterBody = mix(waterBody, crestEmerald, clamp(backLight * 0.5 + crest * 0.34, 0.0, 0.85) * (0.45 + 0.55 * detailFade));
          waterBody = mix(waterBody, lagoonAqua, shallow * 0.88);
          waterBody *= mix(0.058,1.0,uDay);
          waterBody *= 0.62 + 0.55*smoothstep(0.24,0.76,vnoise(p*0.003 + uTime*0.013)+0.12*(reef-0.5));
          float F0 = 0.042;
          float fresnel = F0 + (1.0 - F0) * pow(1.0 - max(dot(N, V), 0.0), 3.8);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.55, max(R.y, 0.0)));
          skyRefl += uSunColor * pow(max(dot(R, L), 0.0), 21.0) * 0.18;

          skyRefl = mix(skyRefl,vec3(0.045,0.105,0.085),reflectedLand*0.83);
          vec3 col = mix(waterBody, skyRefl, clamp(fresnel * 0.84, 0.04, 0.86));

          // Sunlit ocean glitter path
          vec3 H = normalize(L + V);
          float NdotH = max(dot(N, H), 0.0);
          // Split the broad sky reflection from smaller glittering highlights.
          // A softer lobe past the pixel footprint reduces horizon shimmer.
          float gleam = pow(NdotH,85.0)*0.13 +
            pow(NdotH,mix(260.0,870.0,detailFade)) * (0.32+1.24*detailFade);
          col += uSunColor * gleam * (1.0-reflectedLand*0.84);

          // Wind-streaked whitecaps + breaking shore surf
          float foamNoise = vnoise(p * 0.30 + vec2(uTime * 0.35, -uTime * 0.22));
          float foamStreak = vnoise(vec2(p.x * 0.14, p.y * 0.45) + vec2(uTime * 0.25, 0.0));
          float whitecap = smoothstep(0.68 - (uSeaState - 1.0) * 0.10, 0.89, crest + (foamNoise - 0.42) * 0.34 + (foamStreak - 0.5) * 0.18) * detailFade;
          float lace = smoothstep(0.76,0.91,h0 + 0.28*foamStreak);
          whitecap = max(whitecap,lace*detailFade*smoothstep(0.5,0.85,foamNoise));
          vec2 shear = fronts*vec2(0.37,1.75)+vec2(uTime*0.23, h0*3.0-uTime*0.64);
          float bubbles = vnoise(shear) * 0.7 + vnoise(shear*2.85)*0.3;
          float filaments = smoothstep(0.39,0.72,bubbles + (foamStreak-0.5)*0.36);
          float spindrift = smoothstep(0.64,0.84,crest+0.27*(bubbles-0.5));
          float breaker = shoreSurf * (0.38+0.64*filaments);
          float caps=whitecap*(0.13+filaments)+0.24*spindrift*detailFade;
          float totalFoam = clamp(caps*(0.28+0.72*fine)*swell+breaker,0.0,0.94);

          // Real-time Catalina silhouette shadow + white V-wake foam on the ocean waves!
          float cH = cos(uAircraftHeading);
          float sH = sin(uAircraftHeading);
          vec2 shadowCenter = uAircraftPos.xz - L.xz * (uAircraftPos.y / max(L.y, 0.28));
          vec2 relSh = vWorldPos.xz - shadowCenter;
          vec2 localSh = vec2(relSh.x * cH - relSh.y * sH, relSh.x * sH + relSh.y * cH);
          float altScale = 1.0 + uAircraftPos.y * 0.004;
          // Cross-shaped wing + fuselage aircraft shadow silhouette!
          float wingMask = (1.0 - smoothstep(9.0 * altScale, 15.0 * altScale, abs(localSh.x))) * (1.0 - smoothstep(1.8 * altScale, 4.5 * altScale, abs(localSh.y)));
          float fuseMask = (1.0 - smoothstep(1.5 * altScale, 3.8 * altScale, abs(localSh.x))) * (1.0 - smoothstep(6.5 * altScale, 11.0 * altScale, abs(localSh.y)));
          float shAlpha = clamp(max(wingMask, fuseMask), 0.0, 1.0) * clamp(1.0 - uAircraftPos.y / 145.0, 0.0, 0.75) * mix(0.46,1.0,uDay);

          float wakeAlpha = 0.0;
          if (all(greaterThan(p,uWakeBounds.xy)) && all(lessThan(p,uWakeBounds.zw))) {
            float best = 1e5;
            vec2 sampleZW = vec2(0.0);
            for (int i=0; i<18; i++) {
              vec4 a = uWake[i], b = uWake[i+1];
              vec2 d = b.xy-a.xy;
              float t = clamp(dot(p-a.xy,d)/max(0.001,dot(d,d)),0.0,1.0);
              vec2 delta = p - (a.xy + t*d);
              float ds = dot(delta,delta);
              if (ds < best) {
                best = ds;
                sampleZW = mix(a.zw,b.zw,t);
              }
            }
            float age = max(0.0,uTime-sampleZW.x);
            float strength = sampleZW.y * (1.0-smoothstep(0.18,3.7,age));
            float lateral = sqrt(best) + (foamNoise-0.5)*(1.5+age);
            float halfWidth = 1.6 + age*5.6;
            float edge = 1.0-smoothstep(0.4,1.9+age*0.74,abs(lateral-halfWidth));
            float churn = 1.0-smoothstep(0.0,4.5+age*2.2,lateral);
            wakeAlpha = strength*(edge + churn*0.84);
            col = mix(col,vec3(0.14,0.62,0.56)*mix(0.1,1.0,uDay),strength*churn*0.55);
          }

          col *= (1.0 - shAlpha);
          col = mix(col, vec3(0.95, 0.99, 1.0)*mix(0.085,1.0,uDay), clamp(totalFoam + wakeAlpha*(0.65+filaments), 0.0, 0.95));

          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          #ifdef TASMAN
          fogFactor = max(fogFactor,smoothstep(18500.0,34000.0,dist));
          #endif
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    // Let opaque terrain and cockpit depth reject hidden water before shading.
    // Sky follows at 99, then Three draws transparent wakes, mist and glazing.
    this.oceanMesh.renderOrder = 98;
    this.group.add(this.oceanMesh);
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
        Math.sin(p6) * 0.1 +
        0.25*Math.sin(x*0.109 + z*0.237 - time*1.60 + 1.45*Math.sin(p4)) +
        0.15*Math.cos(x*0.308 - z*0.142 + time*1.82 + 1.27*Math.cos(p5))) *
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

  private terrainGrids: { x:number; z:number; size:number; segs:number; pos:THREE.BufferAttribute }[] = [];

  private buildVolcanicIslands(): void {
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: this.textures.bumpMap,
      bumpScale: 0.76,
      roughnessMap: this.textures.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    });

    const palmTrunkMatrices: THREE.Matrix4[] = [];
    const palmFrondMatrices: THREE.Matrix4[] = [];
    const bushMatrices: THREE.Matrix4[] = [];
    const crownColors: THREE.Color[] = [];
    const boulderMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const d of pacificMaps[this.map].islands) {
      const segs = 88;
      const geo = new THREE.PlaneGeometry(d.r * 2.15, d.r * 2.15, segs, segs);
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position as THREE.BufferAttribute;
      this.terrainGrids.push({x:d.x, z:d.z, size:d.r * 2.15, segs, pos});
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
          h = -4 + Math.pow(t, 1.38) * d.h * (0.30 + ridge * 1.26) + crag * 32 * t + Math.sin(lx*0.073 + ridge*6.0)*t*12;
          if(this.map==='coral'){
            h=-3+d.h*Math.pow(t,1.12)*(.36+ridge*.52)+crag*t*6;
          }else if(this.map==='spires'){
            const shoulder=THREE.MathUtils.smoothstep(t,.12,.62);
            h=-4+d.h*(.18*t+.82*shoulder)*(.52+ridge*.61)+crag*t*19;
          }
          if (effR < 0.16 && h > d.h * 0.65) h -= (0.16 - effR) * 78;
        }
        pos.setY(i, h);

        if (h < 0.5) col.setHex(0x1db8b2);
        else if (h < 2.5) col.setHex(0xb89e76);
        else if (h < 6.4) col.setHex(0xebd4a2);
        else if (h < d.h * (0.46 + 0.39 * fbm2(lx*0.041,lz*0.041))) {
          const lush = fbm2(lx * 0.055, lz * 0.055);
          col.setRGB(0.018 + lush ** 3 * 0.24, 0.052 + lush ** 2 * 0.31, 0.018 + lush * 0.038);
        } else {
          const rock = 0.036 + fbm2(lx * 0.09, lz * 0.09) ** 2 * 0.34;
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

        // Arched 8-frond coconut palms along beaches & lower ridges
        if (h > 3.8 && h < Math.min(25,d.h * (this.map==='coral' ? .32 : .18)) && i % 8 === 0 && hash2(lx + d.seed, lz) > 0.44) {
          const scale = 0.85 + hash2(lz, lx + d.seed) * 0.85;
          const leanX = (hash2(lx, lz + 3) - 0.5) * 0.36;
          const leanZ = (hash2(lz, lx + 7) - 0.5) * 0.36;
          const baseYaw = hash2(lx, lz) * Math.PI * 2;

          dummy.position.set(d.x + lx, h - 0.6, d.z + lz);
          dummy.rotation.set(leanX, baseYaw, leanZ);
          dummy.scale.set(scale, scale, scale);
          dummy.updateMatrix();
          palmTrunkMatrices.push(dummy.matrix.clone());

          // Anchor the crown to the transformed trunk tip, including lean and yaw.
          const tip = new THREE.Vector3(0, 8.92, 0).applyMatrix4(dummy.matrix);
          for (let f = 0; f < 8; f++) {
            dummy.position.copy(tip);
            dummy.rotation.set(-0.48 + 0.8*hash2(f,lx), baseYaw + f*Math.PI/4, 0, 'YXZ');
            dummy.scale.set(scale, scale, scale);
            dummy.updateMatrix();
            palmFrondMatrices.push(dummy.matrix.clone());
          }
        }
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      // Expose weathered basalt along sharply cut ridges, with warm sandy margins.
      const basalt = new THREE.Color(0x625c50);
      for (let i=0; i<pos.count; i++) {
        if (pos.getY(i) < 4) continue;
        const lx = pos.getX(i), lz = pos.getZ(i), h = pos.getY(i);
        const slope = 1 - geo.attributes.normal.getY(i);
        const sun = this.sunDirection;
        // Bake soft ridge shadows from the same height grid used for collisions.
        // The sun direction is fixed even when a squall changes its intensity.
        let occlusion = 0;
        for (let step = 2; step < segs; step += 2) {
          const u = i % (segs+1) + Math.round(step*sun.x);
          const v = Math.floor(i / (segs+1)) + Math.round(step*sun.z);
          if (u < 0 || u > segs || v < 0 || v > segs) break;
          const rise = pos.getY(v*(segs+1)+u) - h;
          const range = step * d.r * 2.15 / segs;
          occlusion = Math.max(occlusion, (rise-1.5)/range - sun.y);
          if (occlusion > 0.42) break;
        }
        const light = 1 - 0.68 * THREE.MathUtils.smoothstep(occlusion,0,0.42);
        // Strata follow the local relief. Vary exposed rock by height and
        // fracture rather than tinting every steep face a uniform grey.
        const rockFace=THREE.MathUtils.smoothstep(slope,0.12,0.42);
        const vein = noise2(lx*.061 + d.seed, lz*.051 + h*.14);
        const shelf = Math.sin(h*.46 + vein*3.2 + lx*.033);
        const shade = 0.62 + hash2(i,d.seed)*0.23 + rockFace*(0.24*shelf+0.42*(vein-.5));
        basalt.setRGB(.12+vein*.084,.113+vein*.051,.099+vein*.018);
        col.fromArray(colors,i*3).lerp(basalt,rockFace)
          .multiplyScalar(shade * light).toArray(colors,i*3);

        // Leave steep cliff faces bare. Group forest by moisture and aspect,
        // with smaller wind-pruned trees near exposed ridges.
        const moisture = fbm2((lx+d.seed)*0.037, lz*0.037);
        const cover = THREE.MathUtils.smoothstep(moisture,0.16,0.66)
          * (1 - THREE.MathUtils.smoothstep(slope,0.13,0.43));
        if (h < 6.5 || h > d.h*(0.4 + 0.45*moisture) || hash2(lx+7,lz+d.seed)>cover*(this.map==='coral' ? .36 : .89)) continue;
        const cs = (2.35 + hash2(lx,lz+9)*3.9) * (1 - 0.32*slope);
        dummy.position.set(d.x+lx, h+cs*0.32, d.z+lz);
        dummy.rotation.set(0, hash2(lx,lz)*6,0);
        dummy.scale.set(cs*1.14,cs*(0.65+hash2(lx+3,lz)*0.65),cs);
        dummy.updateMatrix();
        bushMatrices.push(dummy.matrix.clone());
        const warmth = THREE.MathUtils.clamp(0.72 - moisture + hash2(lz,lx)*0.52,0,1);
        crownColors.push(new THREE.Color().setRGB(0.77+warmth*1.7,0.83+warmth*0.48,0.87-warmth*0.46)
          .multiplyScalar(light*(0.62+hash2(i,33)*0.86)));
      }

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
      const bushGeo = new THREE.IcosahedronGeometry(1, 0);
      const crown = bushGeo.attributes.position;
      const tint = new Float32Array(crown.count*3);
      for (let i=0;i<crown.count;i++) {
        const y = crown.getY(i);
        const s = 0.19 + (y+1)*0.72;
        tint.set([s*1.18,s,s*0.84],i*3);
        bushGeo.attributes.normal.setXYZ(i,crown.getX(i),y,crown.getZ(i));
      }
      bushGeo.setAttribute('color',new THREE.BufferAttribute(tint,3));
      const bushMat = new THREE.MeshStandardMaterial({
        map: this.textures.canopyMap,
        color: 0xffefbe,
        vertexColors: true,
        roughness: 0.88,
      });
      this.foliageWind.bind(bushGeo,bushMat,y=>.64*((y+1)*.5)**2);
      const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushMatrices.length);
      bushMatrices.forEach((m, idx) => {
        bushInst.setMatrixAt(idx, m);
        bushInst.setColorAt(idx, crownColors[idx]);
      });
      bushInst.instanceMatrix.needsUpdate = true;
      this.group.add(bushInst);
    }

    // Instanced coconut palm trunks + arched 8-frond crowns
    if (palmTrunkMatrices.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.56, 9.0, 6);
      trunkGeo.translate(0, 4.5, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmTrunkMatrices.length);
      palmTrunkMatrices.forEach((m, idx) => trunkInst.setMatrixAt(idx, m));
      trunkInst.instanceMatrix.needsUpdate = true;
      this.group.add(trunkInst);

      const frondGeo = new THREE.PlaneGeometry(1.65, 6.2, 2, 10);
      const fp = frondGeo.attributes.position as THREE.BufferAttribute;
      const tint = new Float32Array(fp.count*3);
      for (let i = 0; i < fp.count; i++) {
        const py = THREE.MathUtils.clamp(fp.getY(i) + 3.1,0,6.2);
        const t = py / 6.2;
        const edge = fp.getX(i)*Math.sin(t*Math.PI)*(i%2 ? .78 : 1.12);
        fp.setXYZ(i,edge,Math.sin(t*Math.PI)*1.2 - Math.pow(t,1.9)*1.65 - Math.abs(edge)*.4,py);
        const s=.39+t*.72+(i%3===1 ? .36 : 0);
        tint.set([s*(.7+t*.6),s,s*.78],i*3);
      }
      frondGeo.setAttribute('color',new THREE.BufferAttribute(tint,3));
      frondGeo.computeVertexNormals();
      const frondMat = new THREE.MeshStandardMaterial({ color: 0x648238, vertexColors:true, roughness: 0.78, side: THREE.DoubleSide });
      this.foliageWind.bind(frondGeo,frondMat,(_,z)=>1.95*(z/6.2)**1.5);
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
    let maxH = this.coastalDefence?.radarHeight(x,z) ?? -10;
    // Sample the same two triangles per cell as PlaneGeometry, including coastal inlets.
    for (const grid of this.terrainGrids) {
      const {segs, pos} = grid;
      const u = ((x - grid.x) / grid.size + 0.5) * segs;
      const v = ((z - grid.z) / grid.size + 0.5) * segs;
      if (u < 0 || v < 0 || u >= segs || v >= segs) continue;
      const a = Math.floor(v) * (segs + 1) + Math.floor(u);
      const b = a + segs + 1;
      const dx = u % 1, dz = v % 1;
      const height = dx + dz <= 1
        ? pos.getY(a)*(1-dx-dz) + pos.getY(a+1)*dx + pos.getY(b)*dz
        : pos.getY(b+1)*(dx+dz-1) + pos.getY(b)*(1-dx) + pos.getY(a+1)*(1-dz);
      maxH = Math.max(maxH, height);
    }
    return maxH;
  }

  public setHour(hour: number | undefined): void {
    if(hour===undefined){
      if(this.hour===undefined)return;
      this.hour=undefined;
      this.lightLevel.value=1;
      this.twilight.value=0;
      this.hemiLight.intensity=1.10;
      this.bounce.intensity=.72;
      this.scene.environmentIntensity=this.dayEnvironment;
      this.sunLight.color.setHex(0xffe8c0);
      this.oceanUniforms.uSkyZenith.value.setHex(0x1f6aa8);
      return;
    }
    this.hour = ((hour % 24) + 24) % 24;
    const angle = (this.hour-12)*Math.PI/12;
    const altitude = Math.cos(angle)*0.91;
    const daylight = THREE.MathUtils.smoothstep(altitude,-0.16,0.2);
    const dusk = 1-THREE.MathUtils.smoothstep(Math.abs(altitude),0.03,0.35);
    this.lightLevel.value = daylight;
    this.twilight.value = dusk;
    // Southern-hemisphere noon is north. Opposing moon takes over the shadow map at night.
    this.sunDirection.set(-Math.sin(angle),altitude,-0.415*Math.cos(angle)).normalize();
    if (altitude < 0) this.sunDirection.negate();
    this.sunDirection.y = Math.max(this.sunDirection.y,0.055);
    this.sunDirection.normalize();
    this.skyUniforms.uSunDir.value.copy(this.sunDirection);
    this.oceanUniforms.uSunDir.value.copy(this.sunDirection);
    this.hemiLight.intensity = 0.125 + daylight*0.975;
    this.bounce.intensity = 0.055 + daylight*0.665;
    this.scene.environmentIntensity = this.dayEnvironment * (0.085+daylight*0.915);
    this.sunLight.color.setHex(0x9bbcff).lerp(new THREE.Color(0xfff1d9),daylight)
      .lerp(new THREE.Color(0xff9c5e),dusk*daylight);
    this.oceanUniforms.uSkyZenith.value.setHex(0x091534).lerp(new THREE.Color(0x1f6aa8),daylight);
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
    if (focusTarget) {
      const level=oceanLevel(this.oceanDetail,focusTarget.y);
      if(level!==this.oceanDetail){
        const range=oceanRanges[level];
        this.oceanMesh.geometry.setDrawRange(range.start,range.count);
        this.oceanDetail=level;
      }
      this.recordWake(focusTarget,time,dt,isOnWater);
      this.oceanMesh.position.set(Math.round(focusTarget.x/1.25)*1.25,0,Math.round(focusTarget.z/1.25)*1.25);
    }

    if (this.hour !== undefined && weather) {
      this.cloudDrift.value.x -= weather.windX * dt / 980;
      this.cloudDrift.value.y -= weather.windZ * dt / 980;
    } else this.cloudDrift.value.set(time*0.005,-time*0.003);
    this.skyUniforms.uTime.value = time;
    this.skyUniforms.uCloudCover.value = cloudCover;
    this.skyUniforms.uStorminess.value = storminess;

    if (weather) {
      this.windVector.set(weather.windX, 0, weather.windZ);
      this.foliageWind.update(weather.windX,weather.windZ,time);
      const day = this.lightLevel.value;
      const density = this.tasman ? weather.visibilityFog * (0.205 + storminess*0.74)
        : (weather.visibilityFog * (0.75+0.25*storminess) + (this.map==='reach'?0.00004:0.00032)*storminess)
          / (1 + Math.max(0,(focusTarget?.y??0)-350) / (1450+2200*storminess));
      this.oceanUniforms.uFogDensity.value = density;
      const fogCol = this.oceanUniforms.uFogColor.value;
      fogCol.setHex(0x8cbada).lerp(new THREE.Color(0x7c8f9b), storminess * 0.7)
        .lerp(new THREE.Color(0xfab487), this.twilight.value*0.55)
        .lerp(new THREE.Color(0x283c55), 1-day);
      this.horizonFog.value.copy(fogCol);
      this.oceanUniforms.uSkyHorizon.value.copy(fogCol);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(fogCol);
        this.scene.fog.density = density;
      }
      if (this.hour === undefined) {
        const elevation = weather.sunElevation;
        const scale = Math.cos(elevation) / Math.hypot(0.54,0.78);
        this.sunDirection.set(0.54 * scale, Math.sin(elevation), -0.78 * scale);
        this.skyUniforms.uSunDir.value.copy(this.sunDirection);
        this.oceanUniforms.uSunDir.value.copy(this.sunDirection);
      }
      this.oceanUniforms.uSunColor.value.copy(this.sunLight.color)
        .multiplyScalar((1 - storminess*0.87)*(0.12+0.88*day));
      this.sunLight.intensity = (0.27 + day*2.28) * (1 - storminess * 0.55);
    }

    if (focusTarget) {
      this.oceanUniforms.uAircraftPos.value.copy(focusTarget);
      this.sunLight.target.position.copy(focusTarget);
      this.sunLight.position.copy(focusTarget).addScaledVector(this.sunDirection, 220);
      this.sunLight.target.updateMatrixWorld();
    }

    // Rotate tender radar dish
    if (!this.tasman) this.tenderRadarDish.rotation.y += dt * 1.4;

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

    if (this.tasman) return;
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
