import {Cascades} from './Cascades.ts';
import {dressCave} from '../graphics/CaveSurface.ts';
import {makeRange} from './MissionRange.ts';
import {shapeCanopy} from './CanopySites.ts';
import {distantCrown,openGroveSite} from './PacificGroves.ts';
import type {CoastDetail} from './CoastDetail.ts';
import * as THREE from 'three';
import {bindTasmanCoast} from '../graphics/TasmanCoast.ts';
import { Twilight } from '../graphics/Twilight';
import { RainField } from '../graphics/RainField.ts';
import { Seabirds } from './Seabirds.ts';
import { AircraftShadow } from '../graphics/AircraftShadow';
import { FoliageWind } from './Tasman';
import {primeIsland} from '../../server/rescue-ground.mjs';
import {highlandHeight} from '../../server/highlands.mjs';
import {pacificMaps,type PacificMap} from './PacificMaps';
import {oceanSegments,oceanIndices,oceanRanges,oceanLevel} from './OceanGrid';
import {setHeight,waveSet,waveSetGLSL} from './WaveSets.ts';
import {headlandSpray} from '../graphics/HeadlandSpray.ts';
import { IslandInfo, WeatherState } from '../types';
import { createEnvironmentTextures, EnvironmentTextureBundle } from '../graphics/EnvironmentTextures';

// Use vertical projections on cliffs so bedding and fissures keep the same
// physical scale on a 13 km mountain mesh and a 200 m cave entrance.
function applyStrata(shader:Parameters<THREE.Material['onBeforeCompile']>[0]){
  shader.vertexShader='varying vec3 vStrata;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nvStrata=(modelMatrix*vec4(position,1.)).xyz;');
  shader.fragmentShader='varying vec3 vStrata;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec3 face=abs(normalize(cross(dFdx(vStrata),dFdy(vStrata))));
    vec2 bed=vec2(vStrata.x*.14+vStrata.z*.08,vStrata.y);
    vec2 shelf=vec2(vStrata.x*.75+vStrata.z*.6,vStrata.y*1.8+bed.x);
    float grain=texture2D(roughnessMap,shelf/116.).r;
    float cleft=texture2D(roughnessMap,vec2(vStrata.z-vStrata.x,vStrata.y*.44+bed.x)/240.).r;
    float walls=1.-smoothstep(.25,.9,face.y);
    float damp=smoothstep(.51,.82,cleft*.68+grain*.32)*walls;
    diffuseColor.rgb*=mix(1.,clamp(.12+grain*1.04+cleft*.61,.32,1.48),.42+.58*walls);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.38,.75,.34),damp);
  `);
}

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
const dayKey=new THREE.Color(0xfff1d9);
const lowKey=new THREE.Color(0xff9c5e);
const skyTop=new THREE.Color(0x1f6aa8);
const stormFog=new THREE.Color(0x7c8f9b);
const warmFog=new THREE.Color(0xfab487);
const nightFog=new THREE.Color(0x283c55);
const probeBearing=Math.atan2(.54,-.78);
// Noordhoek sun centroid at U=.60049. Convert the equirectangular angle
// from +X toward +Z to the scene's bearing from +Z toward +X.
const photoBearing=Math.PI/2-(.60049-.5)*Math.PI*2;
const whiteMist=new THREE.Color(0xf4f9fc);

// Four by two 129-vertex tiles, one metre per byte. Propagate distance
// from dry terrain, so breakers curl into bays instead of drawing circles
// around nominal island radii. This is built once, only on Pacific maps.
function surfAtlas(grids:{size:number,segs:number,pos:THREE.BufferAttribute}[]){
  const side=129,width=side*4,data=new Uint8ClampedArray(width*side*2);
  grids.forEach(({size,segs,pos},tile)=>{
    const n=segs+1,cell=size/segs,diag=cell*Math.SQRT2;
    const ranges=new Float32Array(n*n);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=j*n+i;
      let d=pos.getY(k)>=0?0:255;
      if(i)d=Math.min(d,ranges[k-1]+cell);
      if(j){
        d=Math.min(d,ranges[k-n]+cell);
        if(i)d=Math.min(d,ranges[k-n-1]+diag);
        if(i<segs)d=Math.min(d,ranges[k-n+1]+diag);
      }
      ranges[k]=d;
    }
    const offset=(tile%4)*side+Math.floor(tile/4)*side*width;
    for(let j=segs;j>=0;j--)for(let i=segs;i>=0;i--){
      const k=j*n+i;
      let d=ranges[k];
      if(i<segs)d=Math.min(d,ranges[k+1]+cell);
      if(j<segs){
        d=Math.min(d,ranges[k+n]+cell);
        if(i)d=Math.min(d,ranges[k+n-1]+diag);
        if(i<segs)d=Math.min(d,ranges[k+n+1]+diag);
      }
      ranges[k]=d;
      data[offset+i+j*width]=Math.max(0,d-cell*.5);
    }
  });
  const map=new THREE.DataTexture(new Uint8Array(data.buffer),width,side*2,THREE.RedFormat);
  map.minFilter=map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export class PacificWorld {
  public readonly group = new THREE.Group();
  public readonly islands: IslandInfo[] = [];
  coastalDefence?:import('../game/Breakwater').Breakwater;
  public readonly tenderPosition = new THREE.Vector3(0, 0, 260);
  /** Local suspended ash affects ocean, skyline and terrain together. */
  public ash = 0;
  private readonly ashColour = new THREE.Color(0x95837a);
  public readonly tenderRadius = 115;
  public readonly sunDirection = new THREE.Vector3(0.54, 0.32, -0.78).normalize();
  public readonly windVector = new THREE.Vector3(4.5, 0, -2.2);
  private coastLayers?:CoastDetail[];
  public updateCoast(eye:THREE.Vector3){
    if(this.tasman)return;
    if(!this.coastLayers){
      this.coastLayers=[];
      void import('./CoastModels.ts')
        .then(({loadCoastModels})=>loadCoastModels(this.group,this.foliageWind,this.map))
        .then(layers=>{this.coastLayers=layers;})
        .catch(error=>console.warn('Using standard coastal scenery',error));
    }
    for(const layer of this.coastLayers)layer.update(eye);
  }

  private readonly foliageWind = new FoliageWind();
  public sunLight!: THREE.DirectionalLight;

  private scene: THREE.Scene;
  private textures!: EnvironmentTextureBundle;
  private hour?: number;
  private bounce!: THREE.DirectionalLight;
  private readonly lightLevel = {value: 1};
  get daylight(){return this.lightLevel.value;}
  private readonly horizonFog = {value: new THREE.Color(0xb8dce8)};
  private readonly outputFog = {value: new THREE.Color(0xb8dce8)};
  private readonly mist = {value:0};
  private readonly twilight = {value: 0};
  private readonly cloudDrift = {value: new THREE.Vector2()};
  private readonly dayEnvironment: number;
  private hemiLight!: THREE.HemisphereLight;
  private readonly orbit=new Twilight();
  private readonly aircraftShadow=new AircraftShadow();
  private skyUniforms!: {
    uPhotoSky: {value: THREE.Texture|null};
    uPhotoTurns: {value: number};
    uPhotoStrength: {value: number};
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uCloudCover: { value: number };
    uStorminess: { value: number };
  };
  private oceanUniforms!: {
    uTime: { value: number };
    uSeaState: { value: number };
    uWindward: { value: THREE.Vector2 };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyHorizon: { value: THREE.Color };
    uSkyZenith: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uAircraftPos: { value: THREE.Vector3 };
    uShadowFrame: { value: THREE.Vector4 };
    uShadowAlpha: { value: number };
    uWake: { value: THREE.Vector4[] };
    uWakeBounds: { value: THREE.Vector4 };
    uIslands: { value: THREE.Vector4[] };
  };
  private tenderBeaconRing!: THREE.Mesh;
  private tenderRadarDish!: THREE.Group;
  private valleyMists: Array<{ sprite: THREE.Sprite; baseX: number; baseZ: number; phase: number }> = [];
  private readonly rain:RainField;
  private readonly cascades?:Cascades;
  private readonly seabirds?:Seabirds;
  private readonly breakers?:ReturnType<typeof headlandSpray>;

  constructor(scene: THREE.Scene, private readonly tasman = false, private readonly map:PacificMap='lagoon',private readonly lakeShore?:Uint8Array,
    private readonly fjordRelief?:Uint8Array) {
    this.scene = scene;
    this.dayEnvironment = scene.environmentIntensity;
    if (!tasman) this.textures = createEnvironmentTextures();
    if (!tasman) for (const d of pacificMaps[this.map].islands) {
      this.islands.push({ x: d.x, z: d.z, radius: d.r, peakHeight: d.h });
    }
    this.setupTropicalAtmosphere(scene);
    if(!tasman)this.buildVolcanicIslands();
    this.buildAAAOcean();
    if (!tasman) {
      const height=(x:number,z:number)=>this.getIslandCollisionHeight(x,z);
      this.breakers=headlandSpray(this.terrainGrids,height);
      if(this.breakers)this.group.add(this.breakers.points);
      this.buildSeaplaneTender();
      if(this.map==='rift'||this.map==='fjord'){
        this.cascades=new Cascades(this.group,this.map,pacificMaps[this.map].islands,(x,z)=>this.getIslandCollisionHeight(x,z));
      }
      this.seabirds=new Seabirds(this.islands,(x,z)=>this.getIslandCollisionHeight(x,z));
      this.group.add(this.seabirds.mesh);
    }
    this.rain=new RainField();
    this.group.add(this.rain.lines);
    scene.add(this.group);
  }

  private setupTropicalAtmosphere(scene: THREE.Scene): void {
    const fogColor = new THREE.Color(0xb8dce8);
    scene.background = fogColor;
    scene.fog = new THREE.FogExp2(0xb8dce8, 0.00027);

    this.skyUniforms = {
      uPhotoSky:{value:null},
      uPhotoTurns:{value:0},
      uPhotoStrength:{value:0},
      uTime: { value: 0 },
      uSunDir: { value: this.sunDirection.clone() },
      uCloudCover: { value: 0.48 },
      uStorminess: { value: 0.0 },
    };

    const skyGeo = new THREE.SphereGeometry(3800, 48, 32);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { ...this.skyUniforms, uMoonDir:{value:this.orbit.moon}, uLattice:{value:oceanLattice}, uDay: this.lightLevel, uTwilight: this.twilight, uDrift: this.cloudDrift, uHorizonFog: this.outputFog, uMist:this.mist },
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
        uniform vec3 uMoonDir;
        uniform float uCloudCover;
        uniform float uStorminess;
        uniform float uDay;
        uniform float uTwilight;
        uniform vec2 uDrift;
        uniform vec3 uHorizonFog;
        uniform float uMist;
        uniform sampler2D uPhotoSky;
        uniform float uPhotoTurns;
        uniform float uPhotoStrength;
        varying vec3 vDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        // The same noise tile as the sea, offset so that a cloud does not
        // reproduce the pattern on the water. One bilinear read per octave.
        uniform sampler2D uLattice;
        float vnoise(vec2 p) {
          vec2 u = smoothstep(0.0,1.0,fract(p));
          return texture2D(uLattice,(floor(p)+u+vec2(103.5,91.5))/256.0).r;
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

          // Keep the recorded coastline and low sun (4.09 degrees) below
          // the blend. The moving solar disc, weather and ash render over
          // this background in their normal order, even at high altitude.
          if (uPhotoStrength>0.0 && y>0.10) {
            float u=atan(d.z,d.x+0.000001)*0.1591549431+0.5+uPhotoTurns;
            // Use only sky above 25 degrees. Luminance masking the hills
            // leaves a hard, stationary edge in the moving cloud layer.
            float v=0.64+asin(min(1.0,y))*0.2291831181;
            vec3 photo=texture2D(uPhotoSky,vec2(fract(u),v)).rgb;
            // Roll off the HDR shoulders while preserving cloud colours.
            float peak=max(photo.r,max(photo.g,photo.b));
            photo/=1.0+max(0.0,peak-0.76)*0.85;
            col=mix(col,photo,uPhotoStrength*smoothstep(0.10,0.28,y));
          }

          float sunDot = max(dot(d, sunDir), 0.0);
          float sunVis = 1.0 - uStorminess * 0.86;
          float squall = smoothstep(0.18,0.83,uStorminess);
          float stormCover = 0.0;
          float warm = uTwilight*sunVis;
          float facing = smoothstep(-0.65,0.97,dot(d,sunDir));
          // Violet in the earth shadow, copper along the solar horizon.
          vec3 twilightHue = mix(vec3(0.34,0.20,0.38), vec3(1.08,0.32,0.088),facing);
          vec3 scatter = mix(vec3(1.0),vec3(1.22,0.66,0.39),warm*facing);
          col = mix(col,twilightHue,warm*0.86*exp(-4.4*y));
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
              height += squall*0.054*towers*(1.0-smoothstep(0.22,0.30,d.y));
              float cap = height - d.y;
              float cloud = smoothstep(-0.012,0.014,cap) *
                smoothstep(0.024,0.069,d.y) * smoothstep(0.29,0.68,towers+detail*0.21);
              float shade = smoothstep(0.05,0.21,d.y) * 0.87 + (detail-0.48)*1.72 + 0.3*(tufts-0.5);
              float silver = (1.0-smoothstep(0.0,0.025,cap))*sunVis;
              vec3 baseCol = mix(vec3(0.29,0.36,0.46),vec3(0.13,0.18,0.24),uStorminess);
              vec3 capCol = mix(vec3(1.18,1.10,0.95),vec3(0.48,0.54,0.61),uStorminess);
              vec3 deck = mix(baseCol*(1.0-0.5*warm), capCol*scatter, clamp(shade+silver*0.46,0.0,1.0));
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
            float thresh = mix(0.765, 0.39, uCloudCover) - 0.045*squall;
            float density = smoothstep(thresh - 0.027, thresh + 0.045, shape);
            float occlusion = fbm(q + wind);
            float edge = smoothstep(-0.10, 0.15, mass - occlusion + (billow - 0.5) * 0.26);
            // Deep undersides below the sunward lobes and a thin scattering rim.
            float relief = smoothstep(0.28,0.72,billow) - smoothstep(0.42,0.78,occlusion);
            float lit = clamp(0.48 + edge * 0.66 - density * 0.40 + relief*0.36, 0.0, 1.0);
            // Reuse both cloud layers to shade the low, rain-bearing shelf.
            // Leave gaps around its bright edges and keep the horizon clear.
            float shelf = squall*smoothstep(0.07,0.20,d.y);
            float bank = smoothstep(0.29,0.74,high*0.64+occlusion*0.36);
            stormCover = shelf*max(density,bank);
            col = mix(col,vec3(0.067,0.112,0.17),shelf*bank*0.78);
            lit *= 1.0-shelf*(0.28+bank*0.43);
            vec3 cloudDark = mix(vec3(0.22,0.30,0.43), vec3(0.045,0.072,0.105), uStorminess);
            vec3 cloudLit = mix(vec3(1.15,1.04,0.86),vec3(0.54,0.61,0.68), uStorminess);
            vec3 cloudCol = mix(cloudDark*(1.0-0.6*warm), cloudLit*scatter, lit);
            float rim = density*(1.0-density)*4.0;
            cloudCol += scatter * rim * (0.09+0.51*pow(sunDot,9.0))*sunVis;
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
          col += vec3(0.69,0.20,0.045)*warm*pow(sunDot,6.0)*exp(-5.4*y);
          if (uDay < 0.999) {
            vec3 night = mix(vec3(0.022,0.044,0.091),vec3(0.0009,0.0027,0.013),smoothstep(0.0,0.48,y));
            // Spherical star field anchored in world space. Moonlight illuminates the same
            // cloud shapes that obscure the stars as a front passes overhead.
            float overcast = max(stormCover,smoothstep(0.4,0.85,col.r) * smoothstep(0.04,0.23,y));
            vec2 lattice = d.xz / (1.0 + y) * 310.0;
            float seed = hash(floor(lattice));
            float star = 1.0 - smoothstep(0.02,0.19,length(fract(lattice)-vec2(0.5)));
            float stars = star * smoothstep(0.967,1.0,seed) * smoothstep(0.035,0.20,y);
            night += stars * vec3(0.50,0.61,0.78) * (1.0-overcast) * sunVis;
            night += col * vec3(0.025,0.041,0.080);
            float moonDot = clamp(dot(d,uMoonDir),0.0,1.0);
            float silver = smoothstep(0.99976,0.99985,moonDot);
            float halo = pow(moonDot,112.0);
            night += vec3(0.68,0.79,1.0)*sunVis*(1.0-0.9*overcast)*(silver+0.093*halo);
            col = mix(night,col,uDay);
          }
          col = mix(uHorizonFog, col, smoothstep(0.0,0.063+0.04*uStorminess,d.y)*(1.0-uMist));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    // Match Three's terrain fog in dense rain. Without the compositor the
    // ocean and sky render directly to sRGB and need the same conversion.
    sky.onBeforeRender=renderer=>this.setFogOutput(renderer);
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
      uWindward: { value:new THREE.Vector2() },
      uSunDir: { value: this.sunDirection.clone() },
      uSunColor: { value: new THREE.Color(0xfff0d2) },
      uSkyHorizon: { value: new THREE.Color(0xc8e6f0) },
      uSkyZenith: { value: new THREE.Color(0x1f6aa8) },
      uFogColor: this.outputFog,
      uFogDensity: { value: 0.00027 },
      uAircraftPos: { value: new THREE.Vector3(0, 36, 130) },
      uShadowFrame: { value: this.aircraftShadow.transform },
      uShadowAlpha: { value: 0 },
      uWake: { value: Array.from({ length: 19 }, () => new THREE.Vector4(0,0,-10,0)) },
      uWakeBounds: { value: new THREE.Vector4() },
      uIslands: { value: islandVecs },
    };

    const oceanMat = new THREE.ShaderMaterial({
      // Drawn after land, so leave equal-depth shoreline pixels to the terrain.
      depthFunc: THREE.LessDepth,
      defines: this.tasman ? { TASMAN: 1 } : this.map==='coral' ? { CORAL: 1 } :
        this.map==='fjord' || this.map==='rift' ? { HIGHLAND: 1 } : {},
      uniforms: { ...this.oceanUniforms, uDay: this.lightLevel, uLattice:{value:oceanLattice},
        uTender:{value:this.tenderPosition} },
      vertexShader: `
        uniform float uTime;
        uniform float uSeaState;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vWaveCrest;
        varying float vSetStrength;
        ${waveSetGLSL}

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
          float rawHeight = (
            sin(p1) * 0.90 +
            cos(p2) * 0.72 +
            sin(p3) * 0.48 +
            sin(p4) * 0.22 +
            cos(p5) * 0.18 +
            sin(p6) * 0.10 + chopHeight
          );
          vec3 packet=waveSet(x,z,uTime);
          vSetStrength=packet.x;
          float h=setHeight(rawHeight,packet.x)*ss;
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

          // Chain rule for setHeight, including the moving envelope slope.
          float ratio=rawHeight*rawHeight/9.;
          vec2 slope=vec2(dhdx,dhdz)*(1.+(.56*packet.x-.34)*(1.-3.*ratio))
            +packet.yz*(ss*.56*rawHeight*(1.-ratio));
          vNormal = normalize(vec3(-slope.x * 1.85, 1.0, -slope.y * 1.85));
          vWaveCrest = clamp(0.47 + h / max(ss,0.5)*0.12 + chopHeight*(.43+.48*packet.x),0.0,1.0);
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
        uniform vec4 uShadowFrame;
        uniform float uShadowAlpha;
        uniform vec4 uWake[19];
        uniform vec4 uWakeBounds;
        uniform vec4 uIslands[8];
        uniform vec2 uWindward;
        uniform sampler2D uSurfDistance;
        uniform vec3 uTender;
        uniform float uDay;

        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying float vWaveCrest;
        varying float vSetStrength;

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
          // A low-angle view compresses far swell into bright horizontal
          // lines. Fade sooner for those rays, keeping the overhead view.
          float foreshortening = mix(0.39,1.0,smoothstep(0.015,0.24,abs(V.y)));
          float swell = 1.0-smoothstep(680.0,2100.0,dist/foreshortening);
          float localSea=uSeaState*(.68+.64*vSetStrength);
          vec3 N = normalize(mix(vec3(0.,1.,0.),vNormal,swell) - vec3(chop.x,0.0,chop.y)*detailFade*sqrt(localSea));
          float crest = mix(0.47,vWaveCrest,swell);
          vec3 R = reflect(-V, N);
          float invHorizontal=1.0/max(length(R.xz),0.001);
          vec2 viewDir = R.xz * invHorizontal;
          float reflectedLand = 0.0;
          // The distant normal is flat for stability. Keep the reflection
          // soft there with the same filtered ripples used for foam.
          float blur = 1.0 - swell;
          float scatter = (h0-0.5)*blur;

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
          vec4 nearest=vec4(0.);
          for (int i = 0; i < 8; i++) {
            vec2 delta = p - uIslands[i].xy;
            float dIsl = length(delta);
            float rad = uIslands[i].z;
            // Approximate reflected relief without a second world render.
            float along = dot(-delta,viewDir);
            float crossTrack = abs(dot(delta,vec2(-viewDir.y,viewDir.x)));
            float silhouette = 1.0-smoothstep(0.0,1.03,crossTrack/rad);
            float ridge = uIslands[i].w*silhouette*(0.79+scatter*0.26);
            float rayY = abs(R.y)*along*invHorizontal;
            float softness = 24.0+blur*(0.26*uIslands[i].w+0.024*max(along,0.0));
            float reflected = smoothstep(0.0,softness,ridge-rayY);
            reflectedLand = max(reflectedLand,step(0.0,along)*reflected*silhouette);
            float edge=dIsl-rad;
            if(edge<shore){
              nearest=vec4(delta,rad,float(i));
              shore=edge;
            }
            // Two islands can have different radii. Compare relative depth
            // independently so adjacent reef shelves blend continuously.
            coastalDistance=min(coastalDistance,edge/rad);
          }
          #ifdef HIGHLAND
          // A kilometre-wide peak does not need a kilometre-wide surf zone.
          // Preserve the submerged shelf but fade unresolved breakers.
          coastalDistance=max(coastalDistance,shore/520.0);
          #endif
          float bank = coastalDistance + (reef-0.5)*0.18;
          shallow=max(shallow,1.0-smoothstep(-0.12,0.68,bank));
          float surfDetail=1.-smoothstep(3.,15.,fwidth(shore));
          if(shore<100.+.08*nearest.z && surfDetail>0.){
            float segments=88.;
            #ifdef HIGHLAND
              segments=nearest.z>2100.?128.:96.;
            #endif
            vec2 tile=vec2(mod(nearest.w,4.),floor(nearest.w*.25));
            float size=nearest.z*2.15;
            vec2 uv=clamp(nearest.xy/size+.5,0.,1.);
            float range=255.*texture2D(uSurfDistance,(tile*129.+uv*segments+.5)/vec2(516.,258.)).r;
            range+=length(nearest.xy-(uv-.5)*size);
            vec2 face=nearest.xy/max(1.,length(nearest.xy));
            float exposure=.69+.31*dot(face,uWindward);
            float power=exposure*smoothstep(.25,1.58,localSea);
            float wash=1.-smoothstep(4.,27.+44.*power,range);
            // Swell shoals on its approach, then runs seaward in broken
            // streams. Windward beaches take a wider, stronger impact.
            float ripple=range+(reef-.5)*8.+(h0-.5)*3.;
            float lip=sin(ripple*.235+uTime*1.45);
            float back=sin(ripple*.31-uTime*1.18);
            float runup=smoothstep(.42,.94,lip+.31*(crest-.47));
            float retreat=smoothstep(.1,.93,back)*(.16+.36*h0)*(1.-runup);
            shoreSurf=max(shoreSurf,surfDetail*wash*(.31+.82*power)*(runup+retreat));
          }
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
          waterBody *= mix(0.106,1.0,uDay);
          waterBody *= 0.62 + 0.55*smoothstep(0.24,0.76,vnoise(p*0.003 + uTime*0.013)+0.12*(reef-0.5));
          float F0 = 0.042;
          float fresnel = F0 + (1.0 - F0) * pow(1.0 - max(dot(N, V), 0.0), 3.8);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.55, max(R.y, 0.0)));
          skyRefl += uSunColor * pow(max(dot(R, L), 0.0), 21.0) * 0.18;

          #ifdef FJORD
            // Broken mountain reflections through the wind ripples.
            reflectedLand *= .92+.14*scatter;
            skyRefl *= .91;
          #else
            reflectedLand *= 1.0-0.59*blur+0.24*scatter;
          #endif
          #ifdef FJORD
            // The opposite ridge fades into the same sky as the real peak.
            float veil=.33*smoothstep(1100.,5800.,reflectedProfile.y);
            vec3 slopeLight=mix(reflectedSlope*mix(.045,1.,uDay),uSkyHorizon,veil);
            skyRefl = mix(skyRefl,slopeLight,reflectedLand*.94);
          #else
            skyRefl = mix(skyRefl,vec3(0.045,0.105,0.085),reflectedLand*0.83);
          #endif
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
          float whitecap = smoothstep(0.68 - (localSea - 1.0) * 0.10, 0.89, crest + (foamNoise - 0.42) * 0.34 + (foamStreak - 0.5) * 0.18) * detailFade;
          float lace = smoothstep(0.76,0.91,h0 + 0.28*foamStreak);
          whitecap = max(whitecap,lace*detailFade*smoothstep(0.5,0.85,foamNoise));
          vec2 shear = fronts*vec2(0.37,1.75)+vec2(uTime*0.23, h0*3.0-uTime*0.64);
          float bubbles = vnoise(shear) * 0.7 + vnoise(shear*2.85)*0.3;
          float filaments = smoothstep(0.39,0.72,bubbles + (foamStreak-0.5)*0.36);
          float spindrift = smoothstep(0.64,0.84,crest+0.27*(bubbles-0.5));
          float breaker = shoreSurf * (0.38+0.64*filaments)*(.55+.84*vSetStrength);
          // White water breaks into streaks instead of painting a continuous
          // sheet over every calm crest. Squalls retain full foam coverage.
          float windFoam = smoothstep(0.65,1.65,localSea);
          float caps=(whitecap*(0.08+filaments)+0.20*spindrift*detailFade)
            * mix(0.41,1.05,windFoam);
          float totalFoam = clamp(caps*(0.28+0.72*fine)*swell+breaker,0.0,0.94);

          #ifndef TASMAN
          // The tender is moored. Swell laps against the waterline box,
          // reaching the raised, tapered prow only on a high wave.
          vec2 hull = p-uTender.xz;
          if (abs(hull.x)<16.0 && hull.y>-80.0 && hull.y<53.0 && fine>0.0) {
            float side = abs(hull.x);
            float edge = max(side-11.5,abs(hull.y)-49.0);
            float bow = max(abs(hull.y+62.0)-14.0,(side*2.36-hull.y-76.0)*0.39);
            float width = 0.52+foamNoise*1.14+windFoam*0.72;
            float wash = (1.0-smoothstep(0.0,width,abs(edge)))*smoothstep(-1.12,-0.65,vWorldPos.y);
            wash = max(wash,(1.0-smoothstep(0.0,width,abs(bow)))*smoothstep(0.9,1.25,vWorldPos.y));
            float lap = smoothstep(0.20,0.87,crest+0.24*(foamStreak-0.5));
            totalFoam = max(totalFoam,wash*fine*lap*(0.15+0.59*filaments));
          }
          #endif

          // Project the current airframe onto the displaced wave, in units of
          // half-span and half-length. Skip silhouette work above the haze.
          float shAlpha = 0.0;
          if (uShadowAlpha > 0.001) {
            vec2 center = uAircraftPos.xz - L.xz * ((uAircraftPos.y-vWorldPos.y) / max(L.y, 0.28));
            vec2 delta = vWorldPos.xz - center;
            vec2 body = vec2(abs(dot(delta,uShadowFrame.xy)),dot(delta,uShadowFrame.zw));
            if (max(body.x,abs(body.y)) < 1.5) {
              float blur = 0.035 + max(uAircraftPos.y,0.0)*0.003;
              float wing = max(body.x-0.99,abs(body.y+0.13-body.x*0.05)-0.22+0.11*body.x);
              float tail = max(body.x-0.34,abs(body.y-0.79)-0.13+body.x*0.2);
              float fuselage = max(body.x-0.115+0.074*smoothstep(0.1,0.88,body.y),abs(body.y)-0.97);
              float sdf = min(min(wing,tail),fuselage);
              shAlpha = uShadowAlpha*(1.0-smoothstep(-blur,blur,sdf));
            }
          }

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
            // Curling spray on the two rails with a broken, aerated trail
            // between them. Only pixels in the local wake pay for this noise.
            vec2 ripples = p*1.95 + vec2(uTime*0.2,h0);
            float froth = vnoise(ripples) + 0.42*vnoise(ripples*3.2);
            float fleck = smoothstep(0.26,1.05,froth);
            float rail = edge*(0.48+0.53*fleck);
            float boil = churn*(0.14+0.54*fleck)*(1.0-smoothstep(0.0,3.2,age));
            wakeAlpha = strength*max(rail,boil);
            col = mix(col,vec3(0.14,0.62,0.56)*mix(0.1,1.0,uDay),strength*churn*0.55);
          }

          col *= (1.0 - shAlpha);
          col = mix(col, vec3(0.95, 0.99, 1.0)*mix(0.085,1.0,uDay), clamp(totalFoam + wakeAlpha*(0.72+0.48*filaments), 0.0, 0.95));

          // Seen above the trade-wind layer, the long sight line to
          // the sea passes through less haze. Retain a blue horizon and
          // broad cloud shadows, but keep the original squall visibility.
          float thinAir = smoothstep(140.0,1150.0,cameraPosition.y)
                        * (1.0-smoothstep(0.00019,0.00046,uFogDensity));
          // Both flight and crew cameras are perspective. Reciprocal fragment
          // W gives the same forward depth as terrain FogExp2 at wide angles.
          // Keep radial distance for wave detail and the offshore fade.
          float distanceInMist = (uFogDensity/gl_FragCoord.w)*(1.0-0.39*thinAir);
          float fogFactor = 1.0-exp(-distanceInMist*distanceInMist);
          float offshore = smoothstep(800.0,3400.0,dist);
          fogFactor *= 1.0-0.26*thinAir*offshore;
          col *= 1.0 + (0.13-0.42*reef)*offshore*thinAir;
          fogFactor = max(fogFactor,smoothstep(18500.0,34000.0,dist));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    if(this.tasman)bindTasmanCoast(oceanMat,this.lakeShore,this.fjordRelief);
    else{
      const surf=surfAtlas(this.terrainGrids);
      oceanMat.uniforms.uSurfDistance={value:surf};
      oceanMat.addEventListener('dispose',()=>surf.dispose());
    }
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.onBeforeRender=renderer=>this.setFogOutput(renderer);
    // Let opaque terrain and cockpit depth reject hidden water before shading.
    // Sky follows at 99, then Three draws transparent wakes, mist and glazing.
    this.oceanMesh.renderOrder = 98;
    this.group.add(this.oceanMesh);
  }

  private setFogOutput(renderer:THREE.WebGLRenderer){
    const output=this.outputFog.value.copy(this.horizonFog.value);
    const density=this.oceanUniforms.uFogDensity.value;
    if(density>.00042 && !renderer.getRenderTarget() && renderer.outputColorSpace===THREE.SRGBColorSpace){
      output.convertLinearToSRGB().lerp(this.horizonFog.value,1-THREE.MathUtils.smoothstep(density,.00042,.00085));
    }
  }

  public elevatedWater?:(x:number,z:number)=>number;
  public getWaveHeight(x: number, z: number, time: number, seaState = 1.0): number {
    const upper=this.elevatedWater?.(x,z);
    if(upper)return upper;
    const p1 = x * 0.017 + z * 0.008 + time * 1.45;
    const p2 = -x * 0.009 + z * 0.021 + time * 1.18;
    const p3 = (x + z) * 0.013 - time * 0.92;
    const p4 = x * 0.036 - z * 0.028 + time * 2.1;
    const p5 = -x * 0.024 - z * 0.031 + time * 1.72;
    const p6 = x * 0.052 + z * 0.015 - time * 2.45;
    const rawHeight = Math.sin(p1) * 0.9 +
        Math.cos(p2) * 0.72 +
        Math.sin(p3) * 0.48 +
        Math.sin(p4) * 0.22 +
        Math.cos(p5) * 0.18 +
        Math.sin(p6) * 0.1 +
        0.25*Math.sin(x*0.109 + z*0.237 - time*1.60 + 1.45*Math.sin(p4)) +
        0.15*Math.cos(x*0.308 - z*0.142 + time*1.82 + 1.27*Math.cos(p5));
    return seaState*setHeight(rawHeight,waveSet(x,z,time));
  }

  public getWaveNormal(
    x: number,
    z: number,
    time: number,
    seaState = 1.0,
    out = new THREE.Vector3()
  ): THREE.Vector3 {
    if(this.elevatedWater?.(x,z))return out.set(0,1,0);
    const eps = 1.2;
    const hL = this.getWaveHeight(x - eps, z, time, seaState);
    const hR = this.getWaveHeight(x + eps, z, time, seaState);
    const hD = this.getWaveHeight(x, z - eps, time, seaState);
    const hU = this.getWaveHeight(x, z + eps, time, seaState);
    return out.set((hL - hR) / (2 * eps), 1, (hD - hU) / (2 * eps)).normalize();
  }

  private terrainGrids: { x:number; z:number; size:number; segs:number; pos:THREE.BufferAttribute }[] = [];

  private buildVolcanicIslands(): void {
    const fade=THREE.MathUtils.smoothstep;
    const wetSand=new THREE.Color(0xb18c64),shell=new THREE.Color(0xf5dfac);
    const dune=new THREE.Color(0xbca75e),scrub=new THREE.Color(0x889343);
    const jungle=new THREE.Color(0x346533),scree=new THREE.Color(0x897761);
    const basalt=new THREE.Color(0x575d60),tuff=new THREE.Color(0xb69572);
    const highland=this.map==='fjord' || this.map==='rift' ? this.map : undefined;
    const alpine=new THREE.Color(0x5d715e),snow=new THREE.Color(0xe7eff8);
    if(highland){
      jungle.setHex(highland==='fjord'?0x245347:0x467039);
      scrub.setHex(highland==='fjord'?0x627956:0x9d984c);
      basalt.setHex(highland==='fjord'?0x536274:0x70594e);
      tuff.setHex(highland==='fjord'?0x979e9d:0xba8764);
    }
    const mineral=new THREE.Color();
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      bumpMap: this.textures.bumpMap,
      bumpScale: 0.76,
      roughnessMap: this.textures.roughnessMap,
      roughness: 0.9,
      metalness: 0.02,
    });

    terrainMat.onBeforeCompile = shader => {
      applyStrata(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        diffuseColor.rgb *= clamp(0.39 + 1.14*texelRoughness.r,0.48,1.42);
      `);
    };
    terrainMat.customProgramCacheKey = () => 'basalt-detail-v2';

    const palmTrunkMatrices: THREE.Matrix4[] = [];
    const palmFrondMatrices: THREE.Matrix4[] = [];
    const bushMatrices: THREE.Matrix4[] = [];
    const crownColors: THREE.Color[] = [];
    const boulderMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const plantPalm=(x:number,h:number,z:number,scale:number,leanX:number,leanZ:number,yaw:number,seed:number)=>{
      dummy.position.set(x,h-.6,z);
      dummy.rotation.set(leanX,yaw,leanZ);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      palmTrunkMatrices.push(dummy.matrix.clone());
      const tip=new THREE.Vector3(0,8.92,0).applyMatrix4(dummy.matrix);
      for(let f=0;f<8;f++){
        dummy.position.copy(tip);
        dummy.rotation.set(-.48+.8*hash2(f,seed),yaw+f*Math.PI/4,0,'YXZ');
        dummy.updateMatrix();
        palmFrondMatrices.push(dummy.matrix.clone());
      }
    };

    for (const d of pacificMaps[this.map].islands) {
      const firstPalm=palmTrunkMatrices.length;
      const segs = highland ? (d.r>2100 ? 128 : 96) : 88;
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
        col.setHex(0x1db8b2);
        if (highland || effR < 1.08) {
          const t = Math.max(0, 1 - effR / 1.05);
          const ridge = fbm2((lx + d.seed * 53) * 0.018, (lz + d.seed * 29) * 0.018);
          const crag = fbm2((lx - d.seed * 19) * 0.048, (lz + d.seed * 41) * 0.048);
          if(highland){
            h=highlandHeight(highland,d,lx,lz);
          }else{
            h = -4 + Math.pow(t, 1.38) * d.h * (0.30 + ridge * 1.26) + crag * 32 * t + Math.sin(lx*0.073 + ridge*6.0)*t*12;
            if(this.map==='coral'){
              h=-3+d.h*Math.pow(t,1.12)*(.36+ridge*.52)+crag*t*6;
            }else if(this.map==='spires'){
              const shoulder=THREE.MathUtils.smoothstep(t,.12,.62);
              h=-4+d.h*(.18*t+.82*shoulder)*(.52+ridge*.61)+crag*t*19;
            }
            if (effR < 0.16 && h > d.h * 0.65) h -= (0.16 - effR) * 78;
          }
          // Reuse the height noise so sheltered bays collect broad sweeps of
          // shell sand, while the grassy berm reaches lower on rocky points.
          const pocket=THREE.MathUtils.clamp(.5+warp*3+crag-ridge,0,1);
          const berm=3.6+pocket*5.4;
          const moisture=fade(ridge*.6+crag*.4,.22,.65);
          col.lerp(wetSand,fade(h,-1.6,.6))
            .lerp(shell,fade(h,.45,1.7+pocket))
            .lerp(dune,fade(h,berm-2.1,berm))
            .lerp(scrub,fade(h,berm-1,berm+1.6))
            .lerp(jungle,fade(h,berm,berm+5)*(.36+.64*moisture))
            .lerp(scree,fade(h/d.h-.3*crag,.33,.58));
          col.multiplyScalar(.82+.32*crag);
        }
        pos.setY(i, h);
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

          plantPalm(d.x+lx,h,d.z+lz,scale,leanX,leanZ,baseYaw,lx);
        }
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const peak=primeIsland(this.map,d.seed,pos.array);
      const peakX=d.x+(peak===undefined?0:pos.getX(peak)),peakZ=d.z+(peak===undefined?0:pos.getZ(peak));
      // Younger palms cluster around mature ones in sheltered pockets. Sample
      // the complete island first so offsets never land over an unfinished row.
      const mature=palmTrunkMatrices.length;
      for(let p=firstPalm;p<mature;p++){
        const e=palmTrunkMatrices[p].elements;
        const x=e[12],z=e[14],h=e[13]+.6;
        if(hash2(x+d.seed,z+4)>.4)continue;
        const angle=hash2(z,x)*Math.PI*2,step=8+hash2(x,z)*6;
        const tx=x+step*Math.cos(angle),tz=z+step*Math.sin(angle);
        if(!openGroveSite(tx,tz,peakX,peakZ))continue;
        const height=this.getIslandCollisionHeight(tx,tz);
        if(height<4.5 || height>25 || Math.abs(height-h)>.48*step)continue;
        plantPalm(tx,height,tz,.72+.42*hash2(tx,tz),.24*hash2(x,z-3),-.18,angle,tx);
      }
      const info=this.islands?.[this.terrainGrids.length-1];
      if(info && peak!==undefined)info.summit={
        x:d.x+pos.getX(peak),z:d.z+pos.getZ(peak),metres:Math.ceil(pos.getY(peak))
      };
      geo.computeVertexNormals();
      // Expose weathered basalt along sharply cut ridges, with warm sandy margins.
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
        const vein=noise2(lx*.046+d.seed,lz*.043+h*.009);
        const rockFace=fade(slope+.15*(vein-.5),.14,.48);
        // Ochre seams dip gently across cooler basalt. Scale the spacing
        // with the grid so large Storm Reach cliffs retain coherent bands.
        const layer=Math.sin((h+.08*lx-.05*lz)*42/d.r+vein*3.1+d.seed);
        mineral.copy(basalt).lerp(tuff,.36*vein+.39*fade(layer,.12,.98));
        const grain=.9+hash2(i,d.seed)*.23;
        // Leave ambient bounce in the gullies. Directional lighting will
        // already shade the reverse slope when the material is rendered.
        col.fromArray(colors,i*3);
        if(highland)col.lerp(alpine,fade(h+vein*140,420,920)*.62);
        col.lerp(mineral,rockFace);
        if(highland==='fjord'){
          // Wind-scoured ridges and snow retained on sheltered high ledges.
          const bed=h+100*vein+layer*38-420*slope;
          col.lerp(snow,fade(bed,906,1170));
        }
        col.multiplyScalar(grain*(.49+.51*light)).toArray(colors,i*3);

        // Leave steep cliff faces bare. Group forest by moisture and aspect,
        // with smaller wind-pruned trees near exposed ridges.
        const moisture = fbm2((lx+d.seed)*0.037, lz*0.037);
        const cover=fade(moisture,.12,.63)*(1-fade(slope,.15,.48));
        const density=this.map==='coral' ? .46 : highland ? .43 : 1;
        if(h<6 || h>d.h*(.46+.46*moisture) || hash2(lx+7,lz+d.seed)>cover*density)continue;
        // Break the grid into small irregular stands. A shared drift pulls
        // neighbouring crowns together, with lower scrub between taller fans.
        const step=d.r*2.15/segs;
        const driftX=.18*Math.sin(lz/step*.71+d.seed);
        const driftZ=.18*Math.cos(lx/step*.58+d.seed);
        const x=d.x+lx+step*(driftX+.48*(hash2(i,d.seed+4)-.5));
        const z=d.z+lz+step*(driftZ+.48*(hash2(i,d.seed+7)-.5));
        if(!openGroveSite(x,z,peakX,peakZ))continue;
        const ground=this.getIslandCollisionHeight(x,z);
        if(ground<5.5)continue;
        const cs = (highland?2.25:1)*(2.35 + hash2(lx,lz+9)*3.9) * (1 - 0.32*slope);
        const spread=highland?1.7:this.map==='reach'?1.46:1.12;
        dummy.position.set(x,ground+cs*(.22-.68*slope),z);
        dummy.rotation.set(0, hash2(lx,lz)*6,0);
        dummy.scale.set(cs*1.14*spread,cs*(.62+hash2(lx+3,lz)*.82),cs*spread);
        dummy.updateMatrix();
        bushMatrices.push(dummy.matrix.clone());
        const warmth = THREE.MathUtils.clamp(0.72 - moisture + hash2(lz,lx)*0.52,0,1);
        crownColors.push(new THREE.Color().setRGB(0.77+warmth*1.7,0.83+warmth*0.48,0.87-warmth*0.46)
          .multiplyScalar(light*(0.62+hash2(i,33)*0.86)));
      }

      const mesh = new THREE.Mesh(geo, terrainMat);
      mesh.name='island-terrain';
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
        this.valleyMists.push({ sprite: sp, baseX: mx, baseZ: sp.position.z, phase: d.seed + m * 2.1 });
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
      rockInst.name='coast-rock';
      this.group.add(rockInst);
    }

    // Instanced tropical jungle canopy clusters
    if (bushMatrices.length > 0) {
      const bushGeo=distantCrown();
      const bushMat = new THREE.MeshStandardMaterial({
        map: this.textures.canopyMap,
        color: 0xffefbe,
        vertexColors: true,
        roughness: 0.88,
      });
      this.foliageWind.bind(bushGeo,bushMat,y=>.64*((y+1)*.5)**2);
      const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushMatrices.length);
      bushMatrices.forEach((m, idx) => {
        shapeCanopy(this.map,m,crownColors[idx]);
        bushInst.setMatrixAt(idx, m);
        bushInst.setColorAt(idx, crownColors[idx]);
      });
      bushInst.instanceMatrix.needsUpdate = true;
      bushInst.name='coast-canopy';
      this.group.add(bushInst);
    }

    // Instanced coconut palm trunks + arched 8-frond crowns
    if (palmTrunkMatrices.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.24, 0.56, 9.0, 6);
      trunkGeo.translate(0, 4.5, 0);
      // Retain the six-sided taper and crown cap. The base is below ground.
      trunkGeo.setDrawRange(0, trunkGeo.groups[2].start);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmTrunkMatrices.length);
      palmTrunkMatrices.forEach((m, idx) => trunkInst.setMatrixAt(idx, m));
      trunkInst.instanceMatrix.needsUpdate = true;
      trunkInst.name='coast-trunk';
      this.group.add(trunkInst);

      // Four spans retain the curved midrib and staggered leaf edges. Each end
      // converges to one vertex, avoiding the collapsed quads of a plane.
      const frondGeo = new THREE.BufferGeometry();
      const positions:number[]=[], tint:number[]=[], indices:number[]=[];
      const spans=4;
      let prev=0;
      for(let row=0;row<=spans;row++){
        const t=1-row/spans, arch=Math.sin(t*Math.PI);
        const height=arch*1.2-Math.pow(t,1.9)*1.65;
        const width=.825*arch*(row%2 ? .78 : 1.12);
        const end=row===0 || row===spans;
        const center=positions.length/3+(end?0:1);
        const extent=end?0:1;
        for(let side=-extent;side<=extent;side++){
          const edge=side*width;
          positions.push(edge,height-Math.abs(edge)*.4,6.2*t);
          const s=.39+t*.72+(side===0 ? .36 : 0);
          tint.push(s*(.7+t*.6),s,s*.78);
        }
        if(row===1)indices.push(prev,center-1,center, prev,center,center+1);
        else if(row===spans)indices.push(prev-1,center,prev, prev,center,prev+1);
        else if(row>1){
          for(let side=-1;side<=0;side++){
            const a=prev+side,b=center+side;
            indices.push(a,b,a+1, b,b+1,a+1);
          }
        }
        prev=center;
      }
      frondGeo.setIndex(indices);
      frondGeo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      frondGeo.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
      frondGeo.computeVertexNormals();
      const frondMat = new THREE.MeshStandardMaterial({ color: 0x648238, vertexColors:true, roughness: 0.78, side: THREE.DoubleSide });
      this.foliageWind.bind(frondGeo,frondMat,(_,z)=>1.95*(z/6.2)**1.5);
      const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, palmFrondMatrices.length);
      palmFrondMatrices.forEach((m, idx) => frondInst.setMatrixAt(idx, m));
      frondInst.instanceMatrix.needsUpdate = true;
      frondInst.name='coast-frond';
      this.group.add(frondInst);
    }
  }

  private buildSeaplaneTender(): void {
    const ship = new THREE.Group();
    ship.position.copy(this.tenderPosition);

    ship.name = 'Seaplane tender';
    // One opaque batch for the ship, another for the rotating scanner.
    // Bake the shadow below each overhang into the lower edge of its panels.
    const steel = new THREE.MeshStandardMaterial({vertexColors:true, roughness:.62, metalness:.32});
    const xyz:number[]=[], normals:number[]=[], rgb:number[]=[], indices:number[]=[];
    const unit=new THREE.BoxGeometry(), tint=new THREE.Color();
    const add=(g:THREE.BufferGeometry,color:number,x:number,y:number,z:number,w=1,h=1,l=1,angle=0)=>{
      const {position:p,normal:n}=g.attributes, start=xyz.length/3;
      const sn=Math.sin(angle),cs=Math.cos(angle);
      tint.setHex(color);
      for(let i=0;i<p.count;i++){
        const py=p.getY(i)*h,pz=p.getZ(i)*l;
        xyz.push(x+p.getX(i)*w,y+py*cs-pz*sn,z+py*sn+pz*cs);
        normals.push(n.getX(i),n.getY(i)*cs-n.getZ(i)*sn,n.getY(i)*sn+n.getZ(i)*cs);
        const light=py<0 ? .66 : 1;
        rgb.push(tint.r*light,tint.g*light,tint.b*light);
      }
      const index=g.index!;
      for(let i=0;i<index.count;i++)indices.push(start+index.getX(i));
      if(g!==unit)g.dispose();
    };
    const box=(color:number,x:number,y:number,z:number,w:number,h:number,l:number,tilt=0)=>
      add(unit,color,x,y,z,w,h,l,tilt);
    const bake=(parent:THREE.Group,name:string)=>{
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
      geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
      geo.setIndex(indices);
      const mesh=new THREE.Mesh(geo,steel);
      mesh.name=name;
      parent.add(mesh);
      xyz.length=normals.length=rgb.length=indices.length=0;
    };
    const hull=0x476072, house=0x8b9da3, ivory=0xe3dfc6, dark=0x1e303a, ochre=0xe3a02e;
    box(0x8b3429,0,.5,0,23,3.2,98);
    box(hull,0,5.2,0,23.92,7.5,95.96);
    box(dark,0,2.19,0,24,.72,96);
    box(0x35434a,0,9.2,0,22.2,1.2,92);
    // The prow narrows to the tip used by AirframeContacts.tenderHeight.
    const bow=new THREE.BoxGeometry(23.72,8.56,28.06);
    const points=bow.attributes.position;
    for(let i=0;i<points.count;i++)if(points.getZ(i)<0){
      points.setX(i,points.getX(i)*.001);
      if(points.getY(i)>0)points.setY(i,0);
    }
    bow.computeVertexNormals();
    add(bow,hull,0,5.2,-61.97);

    // Bridge wings, shaded windows, overhanging brows and running lights.
    box(house,0,14.5,-14,14.6,10,25.6);
    box(dark,0,18.5,-14,14.8,.4,25.8);
    box(0x536b75,0,19.18,-14,15,.64,26);
    box(house,0,22,-16,10.5,7,13.5);
    box(0x385461,0,24.35,-16,10.8,1.36,13.8);
    box(ivory,0,25.24,-16,11,.52,14);
    for(const side of [-1,1]){
      for(let i=-3;i<=3;i++){
        box(i%3 ? 0x142a36 : 0x244552,i*1.42,24.35,-16+side*6.93,1.19,1.07,.09);
        box(0x142b35,side*5.43,24.35,-16+i*1.82,.09,1.07,1.54);
      }
      box(side<0?0xdc4b39:0x39b88e,side*7.31,18.03,-25,.25,.49,.78);
      for(let i=0;i<9;i++){
        box(dark,side*7.31,16.4,-24+i*2.55,.08,1.12,1.71);
        box(0x233742,side*11.96,6.7,-39+i*9,.08,.77,1.38);
      }
      // Deck edge, tie-down points and recovery lanes flank the landing circle.
      box(ivory,side*10.56,9.82,0,.17,.06,89);
      box(ochre,side*8.98,9.82,25,.29,.06,39);
      for(let z=-40;z<=40;z+=8){
        box(dark,side*9.8,9.84,z,.55,.1,.83);
        box(house,side*9.8,9.94,z,.24,.14,.58);
      }
      box(dark,side*4.2,9.83,-36,5.5,.12,10);
      box(0x667c85,side*4.2,9.92,-36,5.1,.1,9.6);
      for(let i=-2;i<=2;i++)box(house,side*4.2,9.99,-36+i*1.74,5.16,.08,.2);
    }
    for(const z of [13.8,16.1,31.9,34.2,36.5,38.8,41.1,43.4])
      box(ivory,0,9.83,z,.35,.06,1.27);

    // Aft seaplane landing circle deck marking
    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(6.5, 7.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xf7c948, side: THREE.DoubleSide })
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(0, 9.85, 24);
    ship.add(padRing);

    // Banded stack, soot-black cap and mast fittings.
    add(new THREE.CylinderGeometry(2.65,3,11,16),hull,0,15.25,8);
    add(new THREE.CylinderGeometry(2.62,2.66,1.3,16),ivory,0,21.4,8);
    add(new THREE.CylinderGeometry(2.6,2.63,2.45,16),dark,0,23.275,8);
    add(new THREE.CylinderGeometry(2.25,2.25,.08,16),0x111719,0,24.49,8);
    add(new THREE.CylinderGeometry(.35,.75,28,8),house,0,32,-16);
    for(const y of [28,36,44])add(new THREE.CylinderGeometry(.84,.78,.48,10),dark,0,y,-16);

    // The stern recovery crane follows the existing sloping collision bar.
    add(new THREE.CylinderGeometry(.95,.98,2.7,10),dark,0,11,28.4);
    for(const side of [-1,1]){
      for(const edge of [-1,1])box(ochre,side*.65,16+edge*.59,38,.25,.24,22,-.38);
      for(let i=-5;i<=5;i++){
        const z=38+i*1.84;
        box(ochre,side*.65,16+(z-38)*.4,z,.18,.2,2.25,-.38+(i%2 ? .56 : -.56));
      }
    }
    box(ochre,0,12.16,28.4,1.75,1.62,1.1,-.38);
    box(dark,0,19.94,47.85,1.64,1.37,1.14,-.38);
    bake(ship,'Tender hull and deck fittings');

    // Rotating naval search radar dish on top of mast
    this.tenderRadarDish = new THREE.Group();
    this.tenderRadarDish.position.set(0, 46, -16);
    box(dark,0,0,0,8.5,1.34,.34);
    for(const y of [-.69,.69])box(ivory,0,y,0,8.5,.2,.5);
    for(let i=-4;i<=4;i++)box(house,i,0,0,.14,1.36,.47);
    bake(this.tenderRadarDish,'Search radar');
    unit.dispose();
    ship.add(this.tenderRadarDish);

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

  regionalTerrain?:{height(x:number,z:number):number|null};
  get hasTender(){return !this.tasman;}
  public rangeChart?:HTMLCanvasElement;
  public addMissionRange(route:{x:number,z:number}[],storm:boolean){
    const terrain=this.group.getObjectByName('island-terrain');
    if(!(terrain instanceof THREE.Mesh))return;
    const {geo,grid,crowns}=makeRange(this.map,route,storm,fbm2);
    const ridgeMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.93});
    dressCave(ridgeMaterial,true);
    const cliffs=new THREE.Mesh(geo,ridgeMaterial);
    cliffs.name='Mission ridgelines';
    cliffs.receiveShadow=true;
    this.group.add(cliffs);
    this.terrainGrids.push(grid);
    // Draw the actual height grid once. Keep the channel clear on both
    // the moving map and the expanded chart, even at full zoom.
    if(typeof document!=='undefined'){
      const chart=this.rangeChart=document.createElement('canvas');
      const n=chart.width=chart.height=grid.segs+1;
      const ctx=chart.getContext('2d')!;
      const pixels=ctx.createImageData(n,n);
      for(let i=0;i<grid.pos.count;i++){
        const h=grid.pos.getY(i);
        if(h<=0)continue;
        const shade=geo.attributes.normal.getX(i)*26;
        const t=Math.min(1,h/1650);
        pixels.data.set([63+144*t+shade,115+91*t+shade,76+126*t+shade,255],4*i);
      }
      ctx.putImageData(pixels,0,0);
    }
    const forest=this.group.getObjectByName('coast-canopy');
    if(forest instanceof THREE.InstancedMesh && crowns.length){
      const trees=new THREE.InstancedMesh(forest.geometry,forest.material,crowns.length);
      trees.name='range-canopy';
      const tint=new THREE.Color();
      crowns.forEach((matrix,i)=>{
        shapeCanopy(this.map,matrix,tint.setRGB(1,1,1));
        trees.setMatrixAt(i,matrix);
        trees.setColorAt(i,tint);
      });
      this.group.add(trees);
    }
  }

  public getIslandCollisionHeight(x: number, z: number): number {
    if(this.regionalTerrain)return this.regionalTerrain.height(x,z)??-10;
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

  /** The loader owns both the panorama and its prefiltered lighting probe. */
  public setPhotoSky(texture:THREE.Texture|null):void{
    this.skyUniforms.uPhotoSky.value=texture;
    this.alignEnvironment();
  }

  private alignEnvironment(){
    const u=this.skyUniforms;
    const bearing=Math.atan2(this.sunDirection.x,this.sunDirection.z);
    if(!u.uPhotoSky.value){
      this.scene.environmentRotation.y=this.hour===undefined?0:bearing-probeBearing;
      u.uPhotoStrength.value=0;
      return;
    }
    // Three samples the PMREM with the inverse Y rotation. The equivalent
    // equirectangular lookup adds that rotation in turns to longitude.
    const angle=bearing-photoBearing;
    this.scene.environmentRotation.y=angle;
    u.uPhotoTurns.value=angle/(2*Math.PI);
    u.uPhotoStrength.value=.9*THREE.MathUtils.smoothstep(this.lightLevel.value,.35,.98)
      *(1-this.twilight.value*.88)*(1-THREE.MathUtils.smoothstep(u.uStorminess.value,.08,.76))
      *(1-THREE.MathUtils.smoothstep(this.ash,0,.8));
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
    const {hour:localHour,daylight,twilight:dusk,sun,key}=this.orbit.setHour(hour);
    this.hour=localHour;
    this.lightLevel.value=daylight;
    this.twilight.value=dusk;
    this.sunDirection.copy(key);
    this.skyUniforms.uSunDir.value.copy(sun);
    this.oceanUniforms.uSunDir.value.copy(this.sunDirection);
    this.hemiLight.intensity = 0.19 + daylight*0.91;
    this.bounce.intensity = 0.055 + daylight*0.665;
    this.scene.environmentIntensity = this.dayEnvironment * (0.14+daylight*0.86);
    this.sunLight.color.setHex(0x9bbcff).lerp(dayKey,daylight)
      .lerp(lowKey,dusk*daylight);
    this.oceanUniforms.uSkyZenith.value.setHex(0x091534).lerp(skyTop,daylight);
  }

  public update(
    time: number,
    dt: number,
    extractionReady: boolean,
    focusTarget?: THREE.Vector3,
    orientation: THREE.Quaternion | undefined = undefined,
    isOnWater = false,
    weather?: WeatherState,
    model = 'catalina'
  ): void {
    const direct=this.hour===undefined ? 1 : this.orbit.intensity;
    const seaState = weather?.seaState ?? 1.0;
    const cloudCover = weather?.cloudCover ?? 0.48;
    const rain = weather?.rainIntensity ?? 0;
    const storminess = Math.min(1, rain * 0.85 + Math.max(0, cloudCover - 0.55) * 1.1);

    this.oceanUniforms.uTime.value = time;
    this.oceanUniforms.uSeaState.value = seaState;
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
      const highland=this.map==='fjord'||this.map==='rift';
      const density = highland && !this.tasman ? weather.visibilityFog*(.46+.37*storminess)
        : this.tasman ? weather.visibilityFog * (0.205 + storminess*0.74)
        : (weather.visibilityFog * (0.75+0.25*storminess) + (this.map==='reach'?0.00004:0.00032)*storminess)
          / (1 + Math.max(0,(focusTarget?.y??0)-350) / (1450+2200*storminess));
      const localDensity=density+this.ash*.0032;
      this.oceanUniforms.uFogDensity.value = localDensity;
      this.mist.value=THREE.MathUtils.smoothstep(localDensity,.0015,.0047);
      const fogCol = this.horizonFog.value;
      fogCol.setHex(0x8cbada).lerp(stormFog, storminess * 0.7)
        .lerp(warmFog, this.twilight.value*0.55)
        .lerp(nightFog, 1-day);
      if(this.ash)fogCol.lerp(this.ashColour,this.ash*.85);
      this.oceanUniforms.uSkyHorizon.value.copy(fogCol);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(fogCol);
        this.scene.fog.density = localDensity;
      }
      if (this.hour === undefined) {
        const elevation = weather.sunElevation;
        const scale = Math.cos(elevation) / Math.hypot(0.54,0.78);
        this.sunDirection.set(0.54 * scale, Math.sin(elevation), -0.78 * scale);
        this.skyUniforms.uSunDir.value.copy(this.sunDirection);
        this.oceanUniforms.uSunDir.value.copy(this.sunDirection);
      }
      this.oceanUniforms.uSunColor.value.copy(this.sunLight.color)
        .multiplyScalar(direct*(1 - storminess*0.87)*(0.12+0.88*day));
      this.sunLight.intensity = direct*(0.36 + day*2.19) * (1 - storminess * 0.55);
    }

    this.alignEnvironment();
    const height = focusTarget?.y ?? Infinity;
    this.oceanUniforms.uShadowAlpha.value = orientation && height < 145 && height > -1
      ? direct*this.aircraftShadow.update(model,orientation,this.sunDirection)
        * (1-THREE.MathUtils.smoothstep(height,0,145)) * (0.12+0.53*this.lightLevel.value) * (1-0.8*storminess)
      : 0;
    if (focusTarget) {
      this.oceanUniforms.uAircraftPos.value.copy(focusTarget);
      this.sunLight.target.position.copy(focusTarget);
      this.sunLight.position.copy(focusTarget).addScaledVector(this.sunDirection, 220);
      this.sunLight.target.updateMatrixWorld();
    }

    // Rotate tender radar dish
    if (!this.tasman) this.tenderRadarDish.rotation.y += dt * 1.4;

    // Drift downwind in squalls, keeping each wisp anchored near its ridge.
    const squall=THREE.MathUtils.smoothstep(storminess,.18,.83);
    const windX=weather?.windX??0,windZ=weather?.windZ??0;
    // Fade directionality in light airs, avoiding a flicker through zero.
    this.oceanUniforms.uWindward.value.set(-windX,-windZ).divideScalar(Math.max(6,Math.hypot(windX,windZ)));
    this.breakers?.update(time,seaState,windX,windZ,this.lightLevel.value);
    const drift=squall/Math.max(12,Math.hypot(windX,windZ));
    for (const m of this.valleyMists) {
      m.sprite.material.color.copy(this.horizonFog.value).lerp(whiteMist,0.65*this.lightLevel.value);
      m.sprite.material.opacity=(0.12+0.18*storminess)*(0.25+0.75*this.lightLevel.value);
      const sway=Math.sin(time*.25+m.phase)*18;
      m.sprite.position.x=m.baseX+sway*(1-squall)+windX*drift*(24+sway);
      m.sprite.position.z=m.baseZ+windZ*drift*(24+sway);
    }

    this.rain.update(dt,focusTarget,rain,windX,windZ,this.lightLevel.value);
    this.cascades?.update(time);
    this.seabirds?.update(time,focusTarget,orientation,windX,windZ,rain,this.lightLevel.value,this.ash);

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
