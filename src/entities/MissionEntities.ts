import {wreckHull} from './WreckHull';
import {wreckSlick} from './WreckSlick';
import {wreckMotion} from '../game/WreckMotion';
import {crossedHull} from '../game/Duel';
import {escortsId} from '../game/FlightScores.ts';
import {arenaWeapons} from '../../server/weapons.mjs';
import {AIR_WINCH_RANGE,approachRing} from '../mechanics/RescueWinchSystem.ts';
import type {Escorts} from '../game/Escorts';
import { fighterAim, type EnemyTacticsAI } from '../ai/EnemyTacticsAI';
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Difficulty, ObjectiveType, WeatherState } from '../types';
import { PacificWorld } from '../world/PacificWorld';

export interface WorldObjective {
  id: string;
  type: ObjectiveType;
  label: string;
  position: THREE.Vector3;
  progress: number;
  completed: boolean;
  mesh: THREE.Group;
  ring: THREE.Mesh;
  ringSampleAt?: number;
  smokeTimer: number;
  flareCanister?: THREE.Object3D;
  survivorArm?: THREE.Object3D;
}

function objectiveRing(radius:number,color:number){
  const geometry=approachRing(radius,1.25,24);
  const material=new THREE.MeshBasicMaterial({
    color,transparent:true,opacity:.28,depthWrite:false,side:THREE.DoubleSide
  });
  material.forceSinglePass=true;
  (geometry.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius+=1;
  return new THREE.Mesh(geometry,material);
}

export interface EnemyUnit {
  id: string;
  kind: 'fighter' | 'gunboat';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  bank: number;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  smokeTimer: number;
  contrailTimer: number;
  orbitOffset: number;
  mesh: THREE.Group;
  prop?: THREE.Group;
}

export interface Projectile {
  rival?:boolean;
  shooter?:string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fromPlayer: boolean;
  damage: number;
  splashRadius: number;
  life: number;
  contrailTimer: number;
  mesh: THREE.Object3D;
}

export interface SoftEffect {
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  rotSpeed: number;
  gravity: number;
  drag: number;
  fadeInFrac: number;
}

function createBillowingSmokeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Bake a turbulent density field once. Sample its gradient for self-shadowing
  // so large nearby billows keep detail without per-frame fragment noise.
  const field = new Float32Array(size * size);
  const lattice = new Float32Array(128 * 128);
  let seed = 93;
  for (let i = 0; i < lattice.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    lattice[i] = seed / 4294967296;
  }
  const at = (x: number, y: number) => lattice[(x & 127) + (y & 127) * 128];
  function noise(x: number, y: number) {
    const u = Math.floor(x), v = Math.floor(y);
    const a = THREE.MathUtils.smoothstep(x - u, 0, 1);
    const b = THREE.MathUtils.smoothstep(y - v, 0, 1);
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(at(u,v), at(u+1,v), a),
      THREE.MathUtils.lerp(at(u,v+1), at(u+1,v+1), a), b);
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x / size - 0.5, dy = y / size - 0.5;
      const radius = Math.hypot(dx, dy);
      let turbulence = 0;
      for (let f = 4; f <= 128; f *= 2) {
        turbulence += (noise(dx * f + 6.4, dy * f + 9.8) - 0.5) * 3 / f;
      }
      field[y * size + x] = THREE.MathUtils.smoothstep(0.38 - radius + turbulence * 0.58, 0, 0.31)
        * (1 - THREE.MathUtils.smoothstep(radius, 0.37, 0.495));
    }
  }
  const pixels = ctx.createImageData(size, size);
  for (let i = size; i < field.length - size; i++) {
    const shade = 210 + (field[i + size] - field[i - size]) * 420 + 26 * field[i];
    pixels.data.set([shade, shade * 0.96, shade * 0.91, 255 * field[i]], 4 * i);
  }
  ctx.putImageData(pixels, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGlowCoreTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 240, 1.0)');
  grad.addColorStop(0.24, 'rgba(255, 220, 130, 0.92)');
  grad.addColorStop(0.55, 'rgba(255, 128, 32, 0.45)');
  grad.addColorStop(1, 'rgba(255, 80, 10, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle starburst spikes for crisp muzzle flashes & flare ignitions
  ctx.save();
  ctx.translate(half, half);
  ctx.fillStyle = 'rgba(255, 250, 220, 0.55)';
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.ellipse(0, 0, half * 0.85, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWaterSprayTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const base = ctx.createRadialGradient(64, 68, 4, 64, 64, 58);
  base.addColorStop(0, 'rgba(245, 252, 255, 0.92)');
  base.addColorStop(0.45, 'rgba(218, 244, 252, 0.58)');
  base.addColorStop(0.8, 'rgba(185, 232, 245, 0.16)');
  base.addColorStop(1, 'rgba(185, 232, 245, 0.0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Frothy sea-spray droplets
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.4;
    const dist = 10 + ((i * 19) % 38);
    const r = 2 + (i % 4);
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * dist, 64 + Math.sin(a) * dist, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPropBlurTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 6, half, half, half - 4);
  grad.addColorStop(0, 'rgba(30, 34, 38, 0.45)');
  grad.addColorStop(0.7, 'rgba(42, 48, 54, 0.22)');
  grad.addColorStop(0.92, 'rgba(235, 210, 120, 0.36)'); // yellow prop-tip blur ring
  grad.addColorStop(1, 'rgba(235, 210, 120, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half - 4, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class MissionEntities {
  onFighterHit?:(enemy:string,shooter:string|undefined,destroyed:boolean)=>void;
  onDuelShot?:(shot:Projectile,dt:number)=>boolean;
  onShot?:(origin:THREE.Vector3,direction:THREE.Vector3,speed:number,kind:number)=>void;
  public objectives: WorldObjective[] = [];
  public enemies: EnemyUnit[] = [];
  public arenaRounds = false;
  public soloDogfight = false;
  public gunHits = 0;
  public personalKills = 0;
  public personalAssists = 0;
  private damagedFighters = new WeakSet<EnemyUnit>();
  public projectiles: Projectile[] = [];
  public effects: SoftEffect[] = [];

  private scene: THREE.Scene;
  private world: PacificWorld;
  private readonly maxEffects = 360;
  private readonly spareEffects:SoftEffect[]=[];
  readonly sunkBoats:[string,number,number,number,number][]=[];
  private readonly wrecks:{hull:THREE.Group,slick:THREE.Mesh,born:number,phase:number,next:number}[]=[];
  private leadTime?:number;

  private sink(id:string,x:number,z:number,yaw:number,born:number){
    if(this.sunkBoats.length>=8 || this.sunkBoats.some(row=>row[0]===id))return;
    this.sunkBoats.push([id,x,z,yaw,born]);
    const first=this.wrecks[0];
    const hull=first?first.hull.clone():wreckHull();
    const slick=first?first.slick.clone():wreckSlick();
    hull.position.set(x,0,z);
    slick.position.copy(hull.position);
    hull.rotation.order='YXZ';
    hull.rotation.y=slick.rotation.y=yaw;
    this.scene.add(hull,slick);
    this.wrecks.push({hull,slick,born,phase:yaw,next:0});
  }

  syncWrecks(rows:unknown,time:number){
    this.leadTime=time;
    if(!Array.isArray(rows) || rows.length===this.sunkBoats.length)return;
    for(const row of rows.slice(0,8)){
      if(!Array.isArray(row)||row.length!==5||typeof row[0]!=='string'||!row.slice(1).every(Number.isFinite))continue;
      this.sink(row[0],row[1],row[2],row[3],row[4]);
    }
  }

  private updateWrecks(time:number,sea:number,windX:number,windZ:number){
    for(const w of this.wrecks){
      const p=w.hull.position,age=Math.max(0,(this.leadTime??time)-w.born);
      const motion=wreckMotion(age,w.phase);
      const surface=this.sampleWaveHeight(p.x,p.z,time,sea);
      p.y=surface-motion.depth;
      w.slick.position.y=surface+.12;
      w.hull.rotation.x=motion.pitch;
      w.hull.rotation.z=motion.roll;
      if(motion.smoke>.01 && age>=w.next){
        w.next=age+.16+.38*(1-motion.smoke);
        const origin=new THREE.Vector3(p.x,p.y+2.6,p.z);
        if(age<7)this.spawnFireFlash(origin,0xff7622,6*motion.smoke,.26);
        this.spawnSoftSmoke(origin,0x2e2c29,4,19,3.5,.72*motion.smoke,new THREE.Vector3(windX*.65,7,windZ*.65));
      }
    }
  }


  // Glowing bloom-friendly golden tracer streaks (inner core + outer aura)
  private playerCoreGeo = new THREE.BoxGeometry(0.16, 0.16, 9.2);
  private playerAuraGeo = new THREE.BoxGeometry(0.42, 0.42, 11.4);
  private enemyCoreGeo = new THREE.BoxGeometry(0.18, 0.18, 7.2);
  private enemyAuraGeo = new THREE.BoxGeometry(0.44, 0.44, 9.0);

  private playerCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.85, 1.55) });
  private playerAuraMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 1.55, 0.35),
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private flakCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.55) });
  private flakAuraMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 0.85, 0.18),
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private enemyCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.15, 0.55) });
  private enemyAuraMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.5, 0.35, 0.22),
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  private billowSmokeTex: THREE.CanvasTexture;
  private glowCoreTex: THREE.CanvasTexture;
  private waterSprayTex: THREE.CanvasTexture;
  private propBlurTex: THREE.CanvasTexture;

  constructor(scene: THREE.Scene, world: PacificWorld, private tactics: EnemyTacticsAI) {
    this.scene = scene;
    this.world = world;
    this.billowSmokeTex = createBillowingSmokeTexture();
    this.glowCoreTex = createGlowCoreTexture();
    this.waterSprayTex = createWaterSprayTexture();
    this.propBlurTex = createPropBlurTexture();
  }

  private sampleWaveHeight(x: number, z: number, time: number, seaState?: number): number {
    const fn = this.world.getWaveHeight as (x: number, z: number, time: number, seaState?: number) => number;
    return fn.call(this.world, x, z, time, seaState);
  }

  public spawnMission(
    rescueCount: number,
    mineCount: number,
    enemyFighters: number,
    enemyGunboats: number,
    difficulty: Difficulty
  ): void {
    this.gunHits = 0;
    this.personalKills = this.personalAssists = 0;
    this.damagedFighters = new WeakSet();
    const usedPositions: Array<{ x: number; z: number }> = [
      { x: this.world.tenderPosition.x, z: this.world.tenderPosition.z },
      { x: 0, z: 130 },
    ];

    const pickClearWaterSpot = (minDist: number, maxDist: number): THREE.Vector3 => {
      for (let attempt = 0; attempt < 40; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const r = minDist + Math.random() * (maxDist - minDist);
        const x = Math.cos(angle) * r;
        const z = -220 + Math.sin(angle) * r;

        let blocked = false;
        for (const isl of this.world.islands) {
          if (Math.hypot(x - isl.x, z - isl.z) < isl.radius + 85) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        for (const u of usedPositions) {
          if (Math.hypot(x - u.x, z - u.z) < 210) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          usedPositions.push({ x, z });
          return new THREE.Vector3(x, 0, z);
        }
      }
      return new THREE.Vector3((Math.random() - 0.5) * 600, 0, -280 - Math.random() * 400);
    };

    this.plumeReady = false;
    // Place hero rescue raft directly ahead so the iconic billowing orange smoke plume greets the player!
    if (rescueCount >= 1) {
      const heroRaftPos = new THREE.Vector3(28, 0, -245);
      usedPositions.push({ x: heroRaftPos.x, z: heroRaftPos.z });
      this.createRescueRaft('rescue-1', 'RESCUE POD #1', heroRaftPos);

    }

    for (let i = 1; i < rescueCount; i++) {
      const pos = pickClearWaterSpot(280, 780);
      this.createRescueRaft(`rescue-${i + 1}`, `RESCUE POD #${i + 1}`, pos);
    }

    for (let i = 0; i < mineCount; i++) {
      const pos = pickClearWaterSpot(260, 820);
      this.createSeaMine(`mine-${i + 1}`, `SEA MINE #${i + 1}`, pos);
    }

    const hpMult = difficulty === 'ace' ? 1.35 : difficulty === 'veteran' ? 1.0 : 0.72;
    for (let i = 0; i < enemyFighters; i++) {
      const pos = pickClearWaterSpot(380, 920);
      pos.y = 75 + Math.random() * 65;
      this.createEnemyFighter(`fighter-${i + 1}`, pos, Math.round(52 * hpMult));
    }

    for (let i = 0; i < enemyGunboats; i++) {
      const pos = pickClearWaterSpot(300, 820);
      this.createEnemyGunboat(`gunboat-${i + 1}`, pos, Math.round(95 * hpMult));
    }
  }

  private plumeReady = false;

  private emitSignal(origin: THREE.Vector3, windX: number, windZ: number, age = 0): void {
    const gust = (Math.random() - 0.5) * 3;
    const velocity = new THREE.Vector3(windX * 1.25 + gust, 12 + Math.random() * 3, windZ * 1.25 - gust);
    this.spawnEffect({
      pos: origin.clone().addScaledVector(velocity, age),
      tex: this.billowSmokeTex,
      colorHex: Math.random() > 0.4 ? 0xff5e0c : 0xff8426,
      startScale: 5,
      endScale: 34 + Math.random() * 10,
      life: 6.2,
      initialAge: age,
      opacity: 0.86,
      vel: velocity,
      rotSpeed: (Math.random() - 0.5) * 0.65,
      fadeInFrac: 0.035,
    });
  }

  private rescueModel?: { hull: THREE.Mesh; arm: THREE.Mesh };

  private buildRescueModel() {
    const parts:THREE.BufferGeometry[]=[];
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.68});
    const paint=(g:THREE.BufferGeometry,hex:number)=>{
      const color=new THREE.Color(hex);
      const rgb=new Float32Array(g.attributes.position.count*3);
      for(let i=0;i<rgb.length;i+=3)color.toArray(rgb,i);
      g.setAttribute('color',new THREE.BufferAttribute(rgb,3));
      parts.push(g);
    };
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,roll=0)=>{
      paint(new THREE.BoxGeometry(w,h,d).rotateZ(roll).translate(x,y,z),tint);
    };
    const oval=(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,roll=0)=>{
      paint(new THREE.SphereGeometry(1,7,h<.18 ? 4 : 5).scale(w,h,d).rotateZ(roll).translate(x,y,z),tint);
    };
    const bake=()=>{
      const mesh=new THREE.Mesh(mergeGeometries(parts),material);
      parts.length=0;
      return mesh;
    };
    const canvas=0x314b50,webbing=0x232e34,signal=0xff5916,reflector=0xfff5d8;
    // Lower the gunwale so the vest and waving hand read from water level.
    // Each chamber has a short, high-contrast band visible from overhead.
    const arc=Math.PI/4;
    for(let i=0;i<8;i++){
      const chamber=i*arc;
      for(const band of [false,true]){
        const g=new THREE.TorusGeometry(3.15,.84,10,band ? 1 : 4,arc*(band ? .16 : .84));
        g.rotateZ(chamber+(band ? .84*arc : 0)).rotateX(Math.PI/2)
          .scale(1.21,.9,.86).translate(0,.63,0);
        paint(g,band?(i%2?reflector:webbing):(i%4===0?signal:0xffbc14));
      }
    }
    paint(new THREE.CylinderGeometry(2.74,2.74,.32,24).scale(1.21,1,.86).translate(0,.48,0),canvas);
    // Dark perimeter lifeline attached at the chamber seams.
    paint(new THREE.TorusGeometry(3.98,.057,4,32).rotateX(Math.PI/2).scale(1.21,1,.86)
      .translate(0,.78,0),webbing);
    for(let i=0;i<8;i++){
      const angle=arc*(i+.92);
      box(4.77*Math.cos(angle),.8,3.4*Math.sin(angle),.23,.23,.23,signal);
    }
    // A strapped survival pack and the airman's low thwart.
    box(-1.77,.93,-.24,.82,.56,1.36,signal);
    for(const z of [-.67,.19])box(-1.77,.94,z,.86,.58,.12,webbing);
    box(.1,.92,-.18,1.75,.54,.79,0x576b50);

    // Seated pilot facing the incoming aircraft, legs bent and boots forward.
    const suit=0x586347,leather=0x492f20,skin=0xda8e5a,vest=0xff9910;
    for(const side of [-1,1]){
      const x=.16+side*.23;
      oval(x,1.23,.24,.2,.18,.54,suit);
      box(x,.99,.67,.31,.5,.3,suit);
      box(x,.77,.79,.33,.25,.5,leather);
    }
    oval(.16,1.79,0,.46,.73,.35,suit);
    for(const side of [-1,1]){
      oval(.16+side*.22,1.94,.23,.21,.49,.2,vest,side*.11);
      box(.16+side*.22,2.08,.425,.19,.085,.025,reflector);
    }
    box(.16,1.71,.368,.85,.104,.11,webbing);
    box(.16,1.71,.435,.135,.115,.035,0xafb8b4);
    oval(-.38,1.88,.02,.165,.42,.17,suit,-.26);
    oval(-.48,1.52,.27,.15,.16,.37,suit);
    oval(-.43,1.48,.63,.135,.13,.17,leather);
    // Leather flying cap, ear pads and goggles pushed above the eyes.
    oval(.16,2.56,.04,.285,.35,.28,leather);
    oval(.16,2.52,.168,.242,.28,.216,skin);
    for(const side of [-1,1]){
      oval(.16+side*.26,2.54,.064,.075,.144,.116,webbing);
      oval(.16+side*.12,2.73,.289,.127,.088,.061,0x324958);
      box(.16+side*.12,2.756,.345,.092,.023,.018,0xb2dfec);
      box(.16+side*.09,2.56,.366,.051,.034,.024,leather);
    }
    oval(.16,2.49,.375,.049,.058,.05,skin);
    const hull=bake();

    // Local shoulder coordinates keep the glove and cuff on the existing wave.
    oval(.06,.27,0,.156,.43,.17,suit,-.22);
    oval(.114,.79,0,.135,.36,.14,suit,.04);
    box(.11,1.02,0,.253,.1,.245,reflector);
    oval(.1,1.22,0,.143,.209,.105,leather);
    oval(-.03,1.18,.01,.064,.133,.075,leather,.58);
    return {hull,arm:bake()};
  }

  private createRescueRaft(id: string, label: string, pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    // Share both baked meshes across pods, with an independent shoulder pivot.
    const model=this.rescueModel??=this.buildRescueModel();
    const armPivot=model.arm.clone();
    armPivot.position.set(.58,2.17,.02);
    group.add(model.hull.clone(),armPivot);

    // Floating orange smoke flare canister bobbing beside the raft (exact match to concept art!)
    const flareCanister = new THREE.Group();
    flareCanister.position.set(-4.4, 0.35, 1.2);

    const canisterBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.46, 0.72),
      new THREE.MeshStandardMaterial({
        color: 0xff5a18,
        emissive: new THREE.Color(0x882400),
        emissiveIntensity: 0.8,
        roughness: 0.4,
      })
    );
    flareCanister.add(canisterBody);

    const flareTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 10, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.85, 0.45) })
    );
    flareTip.position.set(0.15, 0.55, 0);
    flareCanister.add(flareTip);

    // Subtle additive glow sprite over the burning canister nozzle
    const flareHaloMat = new THREE.SpriteMaterial({
      map: this.glowCoreTex,
      color: 0xff9b28,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flareHalo = new THREE.Sprite(flareHaloMat);
    flareHalo.position.set(0.15, 0.75, 0);
    flareHalo.scale.set(4.5, 4.5, 1);
    flareCanister.add(flareHalo);

    group.add(flareCanister);

    const ring = objectiveRing(AIR_WINCH_RANGE,0xffbd65);
    group.add(ring);

    this.scene.add(group);
    this.objectives.push({
      id,
      type: 'rescue',
      label,
      position: pos.clone(),
      progress: 0,
      completed: false,
      mesh: group,
      ring,
      smokeTimer: 0,
      flareCanister,
      survivorArm: armPivot,
    });
  }

  private createSeaMine(id: string, label: string, pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const mineMat = new THREE.MeshStandardMaterial({ color: 0x262d34, roughness: 0.42, metalness: 0.76 });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(3.3, 1), mineMat);
    core.position.y = 1.2;
    group.add(core);

    const hornMat = new THREE.MeshStandardMaterial({ color: 0xa63124, roughness: 0.4, metalness: 0.45 });
    const dirs = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1],
      [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7],
    ];
    for (const [dx, dy, dz] of dirs) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.1, 6), hornMat);
      horn.position.set(dx * 3.5, 1.2 + dy * 3.5, dz * 3.5);
      horn.lookAt(dx * 8, 1.2 + dy * 8, dz * 8);
      horn.rotateX(Math.PI / 2);
      group.add(horn);
    }

    // Bloom-glowing red hazard beacon
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 10, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.35, 0.25) })
    );
    beacon.position.y = 5.6;
    group.add(beacon);

    const ring = objectiveRing(76,0xff6358); // SeaMineDefusal DEFUSE_MAX_RANGE
    group.add(ring);

    this.scene.add(group);
    this.objectives.push({
      id,
      type: 'mine',
      label,
      position: pos.clone(),
      progress: 0,
      completed: false,
      mesh: group,
      ring,
      smokeTimer: 0,
    });
  }

  private createEnemyFighter(id: string, pos: THREE.Vector3, maxHp: number): void {
    // Detailed WWII Mitsubishi A6M Zero Fighter
    const group = new THREE.Group();
    group.position.copy(pos);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4f5e4b, roughness: 0.46, metalness: 0.3 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0x9aa49c, roughness: 0.52, metalness: 0.22 });
    const cowlMat = new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.38, metalness: 0.65 });
    const hinomaruMat = new THREE.MeshStandardMaterial({ color: 0xc92525, roughness: 0.42 });
    const whiteRimMat = new THREE.MeshStandardMaterial({ color: 0xe6eae5, roughness: 0.55 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x92dcf5, roughness: 0.12, metalness: 0.85 });

    // Sculpted tapered fuselage
    const profile = [
      new THREE.Vector2(0.12, -5.2),
      new THREE.Vector2(0.88, -4.8),
      new THREE.Vector2(1.06, -3.2),
      new THREE.Vector2(1.04, -1.2),
      new THREE.Vector2(0.86, 1.2),
      new THREE.Vector2(0.42, 4.4),
      new THREE.Vector2(0.08, 5.4),
    ];
    const fuseGeo = new THREE.LatheGeometry(profile, 14);
    fuseGeo.rotateX(Math.PI / 2);
    group.add(new THREE.Mesh(fuseGeo, bodyMat));

    // Tapered matte-black radial engine cowling + recessed face + spinner
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 1.06, 1.55, 14), cowlMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.position.z = -4.25;
    group.add(cowl);

    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 10), bellyMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -5.4;
    group.add(spinner);

    // Framed greenhouse bubble canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 8), glassMat);
    canopy.scale.set(0.76, 0.72, 1.95);
    canopy.position.set(0, 0.82, -0.45);
    group.add(canopy);

    for (const fz of [-1.0, -0.45, 0.15]) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.045, 5, 12, Math.PI), bodyMat);
      frame.position.set(0, 0.75, fz);
      group.add(frame);
    }

    // Tapered low elliptical wings with subtle dihedral + crisp Hinomaru roundels
    for (const s of [-1, 1]) {
      const innerWing = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 2.55), bodyMat);
      innerWing.position.set(s * 1.9, -0.22, -1.25);
      innerWing.rotation.z = s * 0.06;
      group.add(innerWing);

      const outerWing = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.18, 1.78), bodyMat);
      outerWing.position.set(s * 4.8, 0.0, -1.0);
      outerWing.rotation.z = s * 0.09;
      outerWing.rotation.y = s * -0.08;
      group.add(outerWing);

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.16, 10), bodyMat);
      tip.scale.set(0.6, 1, 1.1);
      tip.position.set(s * 6.35, 0.14, -0.82);
      tip.rotation.z = s * 0.09;
      group.add(tip);

      // Wing Hinomaru (white outline + crimson sun disc)
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 0.21, 16), whiteRimMat);
      rim.position.set(s * 4.25, -0.02, -1.05);
      rim.rotation.z = s * 0.08;
      group.add(rim);

      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.25, 16), hinomaruMat);
      disc.position.set(s * 4.25, -0.02, -1.05);
      disc.rotation.z = s * 0.08;
      group.add(disc);

      // Fuselage side Hinomaru
      const sideDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.14, 12), hinomaruMat);
      sideDisc.rotation.z = Math.PI / 2;
      sideDisc.position.set(s * 0.74, 0.1, 1.75);
      group.add(sideDisc);
    }

    // Tailfin & horizontal stabilizer
    const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.35, 1.85), bodyMat);
    vTail.position.set(0, 1.15, 4.35);
    group.add(vTail);

    const rudderStripe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.42, 1.25), hinomaruMat);
    rudderStripe.position.set(0, 1.45, 4.5);
    group.add(rudderStripe);

    const hTail = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.16, 1.25), bodyMat);
    hTail.position.set(0, 0.25, 4.35);
    group.add(hTail);

    // 3-blade propeller + translucent spinning prop blur disc
    const prop = new THREE.Group();
    prop.position.z = -5.12;
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.17, 1.55, 0.05), cowlMat);
      blade.position.y = 0.72;
      const holder = new THREE.Group();
      holder.rotation.z = (b * Math.PI * 2) / 3;
      holder.add(blade);
      prop.add(holder);
    }
    const blurDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 18),
      new THREE.MeshBasicMaterial({
        map: this.propBlurTex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    prop.add(blurDisc);
    group.add(prop);

    this.scene.add(group);
    this.enemies.push({
      id,
      kind: 'fighter',
      position: pos.clone(),
      velocity: new THREE.Vector3(0, 0, -45),
      yaw: Math.random() * Math.PI * 2,
      pitch: 0,
      bank: 0,
      hp: maxHp,
      maxHp,
      fireCooldown: 1.5 + Math.random() * 2,
      smokeTimer: 0,
      contrailTimer: 0,
      orbitOffset: Math.random() * Math.PI * 2,
      mesh: group,
      prop,
    });
  }

  private createEnemyGunboat(id: string, pos: THREE.Vector3, maxHp: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x3b464f, roughness: 0.6, metalness: 0.38 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x525d63, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xb8372b, roughness: 0.48 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 25), hullMat);
    hull.position.y = 1.4;
    group.add(hull);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.22, 23.5), deckMat);
    deck.position.y = 3.05;
    group.add(deck);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(4.8, 8, 4), hullMat);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.scale.set(1, 1, 0.48);
    bow.position.set(0, 1.4, -15.5);
    group.add(bow);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.4, 6.4), hullMat);
    bridge.position.set(0, 4.5, 2.0);
    group.add(bridge);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 6.5, 6), hullMat);
    mast.position.set(0, 8.8, 2.8);
    group.add(mast);

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 1.7, 10), trimMat);
    turret.position.set(0, 3.7, -6.5);
    group.add(turret);

    // Twin AA barrels
    for (const sx of [-0.35, 0.35]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 6), hullMat);
      barrel.rotation.x = Math.PI / 3;
      barrel.position.set(sx, 4.8, -7.8);
      group.add(barrel);
    }

    this.scene.add(group);
    this.enemies.push({
      id,
      kind: 'gunboat',
      position: pos.clone(),
      velocity: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      pitch: 0,
      bank: 0,
      hp: maxHp,
      maxHp,
      fireCooldown: 2 + Math.random() * 2,
      smokeTimer: 0,
      contrailTimer: 0,
      orbitOffset: Math.random() * Math.PI * 2,
      mesh: group,
    });
  }

  private buildTracerMesh(isPlayer: boolean, isFlak: boolean): THREE.Group {
    const g = new THREE.Group();
    if (isPlayer) {
      g.add(new THREE.Mesh(this.playerCoreGeo, isFlak ? this.flakCoreMat : this.playerCoreMat));
      g.add(new THREE.Mesh(this.playerAuraGeo, isFlak ? this.flakAuraMat : this.playerAuraMat));
    } else {
      g.add(new THREE.Mesh(this.enemyCoreGeo, this.enemyCoreMat));
      g.add(new THREE.Mesh(this.enemyAuraGeo, this.enemyAuraMat));
    }
    return g;
  }

  public spawnPlayerProjectile(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    speed: number,
    damage: number,
    splashRadius: number,
    replay=false, rival=false, shooter?:string
  ): void {
    if(!replay)this.onShot?.(origin,direction,speed,splashRadius>0?2:1);
    const isFlak = splashRadius > 0;
    const mesh = this.buildTracerMesh(true, isFlak);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(direction));
    this.scene.add(mesh);

    // Bright starburst muzzle flash + tiny gunsmoke wisp
    this.spawnFireFlash(origin, isFlak ? 0xffae42 : 0xffe880, isFlak ? 4.4 : 3.1, 0.085);
    this.spawnEffect({
      pos: origin.clone().addScaledVector(direction, 1.5),
      tex: this.billowSmokeTex,
      colorHex: 0xdfe6eb,
      startScale: 1.0,
      endScale: 3.4,
      life: 0.28,
      opacity: 0.34,
      vel: direction.clone().multiplyScalar(12).add(new THREE.Vector3(0, 1.8, 0)),
      rotSpeed: (Math.random() - 0.5) * 2.0,
    });

    this.projectiles.push({
      position: origin.clone(),
      velocity: direction.clone().normalize().multiplyScalar(speed),
      fromPlayer: true, rival, shooter,
      damage,
      splashRadius,
      // Both local fire and remote tracers use the shared arena trajectory.
      life: isFlak ? 1.75 : this.arenaRounds ? arenaWeapons.fifty_cal.lifeSeconds : 2.3,
      contrailTimer: 0,
      mesh,
    });
  }

  public spawnEnemyProjectile(origin: THREE.Vector3, direction: THREE.Vector3, speed: number, damage: number, replay=false): void {
    if(!replay)this.onShot?.(origin,direction,speed,0);
    const mesh = this.buildTracerMesh(false, false);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(direction));
    this.scene.add(mesh);

    this.spawnFireFlash(origin, 0xff7b42, 2.8, 0.075);

    this.projectiles.push({
      position: origin.clone(),
      velocity: direction.clone().normalize().multiplyScalar(speed),
      fromPlayer: false,
      damage,
      splashRadius: 0,
      life: 2.6,
      contrailTimer: 0,
      mesh,
    });
  }

  private spawnEffect(opts: {
    pos: THREE.Vector3;
    tex: THREE.CanvasTexture;
    colorHex: number;
    startScale: number;
    endScale: number;
    life: number;
    opacity: number;
    vel?: THREE.Vector3;
    additive?: boolean;
    rotSpeed?: number;
    gravity?: number;
    drag?: number;
    initialAge?: number;
    fadeInFrac?: number;
  }): void {
    // Hidden spares stay attached for the scene's normal GPU teardown.
    let effect=this.spareEffects.pop();
    if(!effect && this.effects.length>=this.maxEffects)effect=this.effects.shift();
    if(!effect){
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({transparent:true,depthWrite:false}));
      this.scene.add(sprite);
      effect={sprite,velocity:new THREE.Vector3(),life:0,maxLife:0,startScale:0,endScale:0,
        baseOpacity:0,rotSpeed:0,gravity:0,drag:0,fadeInFrac:0};
    }
    const sp=effect.sprite,mat=sp.material;
    sp.visible=true;
    sp.position.copy(opts.pos);
    sp.scale.set(opts.startScale,opts.startScale,1);
    mat.map=opts.tex;
    mat.color.setHex(opts.colorHex);
    mat.opacity=opts.fadeInFrac ? .01 : opts.opacity;
    mat.blending=opts.additive?THREE.AdditiveBlending:THREE.NormalBlending;
    mat.rotation=Math.random()*Math.PI*2;
    if(opts.vel)effect.velocity.copy(opts.vel);
    else effect.velocity.set(0,0,0);
    effect.life=opts.life-(opts.initialAge??0);
    effect.maxLife=opts.life;
    effect.startScale=opts.startScale;
    effect.endScale=opts.endScale;
    effect.baseOpacity=opts.opacity;
    effect.rotSpeed=opts.rotSpeed??0;
    effect.gravity=opts.gravity??0;
    effect.drag=opts.drag??0;
    effect.fadeInFrac=opts.fadeInFrac??0;
    this.effects.push(effect);
  }

  public spawnEngineFlame(pos:THREE.Vector3,vel:THREE.Vector3,spread:boolean):void {
    const scale=(spread?4.8:3.3)*(0.85+Math.random()*.3);
    this.spawnEffect({pos,vel,tex:this.glowCoreTex,colorHex:0xff6a19,startScale:scale,
      endScale:scale*.6,life:.32,opacity:.98,additive:true,rotSpeed:2,drag:.6});
  }

  public spawnFireFlash(pos: THREE.Vector3, colorHex: number, scale: number, life: number): void {
    this.spawnEffect({
      pos,
      tex: this.glowCoreTex,
      colorHex,
      startScale: scale,
      endScale: scale * 1.65,
      life,
      opacity: 0.96,
      additive: true,
      rotSpeed: (Math.random() - 0.5) * 3.0,
    });
  }

  public spawnSoftSmoke(
    pos: THREE.Vector3,
    colorHex: number,
    startScale: number,
    endScale: number,
    life: number,
    opacity = 0.68,
    vel = new THREE.Vector3(3.8, 12.5, -1.8)
  ): void {
    this.spawnEffect({
      pos,
      tex: this.billowSmokeTex,
      colorHex,
      startScale,
      endScale,
      life,
      opacity,
      vel,
      rotSpeed: (Math.random() - 0.5) * 0.65,
      fadeInFrac: 0.12,
    });
  }

  public spawnWaterSplash(pos: THREE.Vector3, size = 1.0): void {
    // Tall dramatic vertical white ocean water-splash geyser + foaming base
    const basePos = new THREE.Vector3(pos.x, pos.y + 0.6, pos.z);
    for (let i = 0; i < 6; i++) {
      const upSpeed = (14 + Math.random() * 18) * size;
      this.spawnEffect({
        pos: basePos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.2 * size, i * 0.8, (Math.random() - 0.5) * 2.2 * size)),
        tex: this.waterSprayTex,
        colorHex: 0xf4fcff,
        startScale: (2.2 + Math.random() * 1.8) * size,
        endScale: (6.5 + Math.random() * 3.5) * size,
        life: 0.72 + Math.random() * 0.35,
        opacity: 0.86,
        vel: new THREE.Vector3((Math.random() - 0.5) * 6.5 * size, upSpeed, (Math.random() - 0.5) * 6.5 * size),
        gravity: 28,
        drag: 0.6,
        rotSpeed: (Math.random() - 0.5) * 1.8,
      });
    }
    // Expanding foamy surface collar
    this.spawnEffect({
      pos: basePos,
      tex: this.waterSprayTex,
      colorHex: 0xdff7ff,
      startScale: 3.0 * size,
      endScale: 13.5 * size,
      life: 0.9,
      opacity: 0.62,
      vel: new THREE.Vector3(0, 0.8, 0),
    });
  }

  public spawnFlakBurst(pos: THREE.Vector3, scale = 1.0): void {
    // Authentic WWII AA flak burst: blazing orange core + dark jagged black smoke puff
    this.spawnFireFlash(pos, 0xffaa33, 12 * scale, 0.22);
    for (let i = 0; i < 4; i++) {
      this.spawnEffect({
        pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3)),
        tex: this.glowCoreTex,
        colorHex: 0xff6218,
        startScale: 4.5 * scale,
        endScale: 11 * scale,
        life: 0.32 + Math.random() * 0.16,
        opacity: 0.92,
        vel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        additive: true,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.spawnEffect({
        pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4)),
        tex: this.billowSmokeTex,
        colorHex: i % 2 === 0 ? 0x1b1e22 : 0x2c3036,
        startScale: 6.5 * scale,
        endScale: 20 * scale,
        life: 2.2 + Math.random() * 1.1,
        opacity: 0.82,
        vel: new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.3) * 8, (Math.random() - 0.5) * 10),
        drag: 1.8,
        rotSpeed: (Math.random() - 0.5) * 0.7,
        fadeInFrac: 0.06,
      });
    }
  }

  public spawnExplosion(pos: THREE.Vector3, colorHex = 0xff7b29, count = 12, scale = 5.5): void {
    // Bright additive shockwave core flash
    this.spawnFireFlash(pos, 0xfff3b0, scale * 3.0, 0.26);

    for (let i = 0; i < count; i++) {
      const isFire = i < count * 0.55;
      const s0 = scale * (0.65 + Math.random() * 0.65);
      const life = isFire ? 0.5 + Math.random() * 0.38 : 1.35 + Math.random() * 0.75;
      this.spawnEffect({
        pos: pos.clone(),
        tex: isFire ? this.glowCoreTex : this.billowSmokeTex,
        colorHex: isFire ? colorHex : 0x22262b,
        startScale: s0,
        endScale: s0 * (isFire ? 2.5 : 3.8),
        life,
        opacity: isFire ? 0.94 : 0.78,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 34,
          (Math.random() - 0.15) * 30,
          (Math.random() - 0.5) * 34
        ),
        additive: isFire,
        drag: isFire ? 1.4 : 1.1,
        rotSpeed: (Math.random() - 0.5) * 1.2,
      });
    }
  }

  public update(
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    difficulty: Difficulty,
    onPlayerHit: (dmg: number) => void,
    onEnemyKilled: (enemy: EnemyUnit) => void,
    weather?: WeatherState,
    shared?: {enemies: import('../net/MultiplayerProtocol').EnemySnapshot[]},
    escorts?:Escorts
  ): void {
    const windX = weather ? weather.windX : 5.4;
    const windZ = weather ? weather.windZ : -2.4;
    const seaState = weather ? weather.seaState : 1.0;

    // 1. Update objectives bobbing & billowing sunlit orange rescue smoke plumes
    for (const obj of this.objectives) {
      if (obj.completed) {
        obj.mesh.visible = false;
        continue;
      }
      const wy = this.sampleWaveHeight(obj.position.x, obj.position.z, time, seaState);
      obj.position.y = wy;
      obj.mesh.position.y = wy;
      obj.mesh.rotation.z = Math.sin(time * 2.1 + obj.position.x) * 0.09;
      obj.mesh.rotation.x = Math.cos(time * 1.7 + obj.position.z) * 0.07;

      // A small tilt at the raft would lift the far side of an 80 m circle
      // through the aircraft. Cancel that tilt and follow the local swell
      // at each end of the dashes, sharing the sample across their width.
      const ring=obj.ring;
      ring.quaternion.copy(obj.mesh.quaternion).invert();
      ring.position.set(0,-wy,0).applyQuaternion(ring.quaternion);
      const rangeSq=playerPos.distanceToSquared(obj.position);
      const approach=THREE.MathUtils.smoothstep(rangeSq,40**2,135**2);
      const mat=ring.material as THREE.MeshBasicMaterial;
      mat.opacity=obj.type==='mine' ? .16+approach*(.17+.08*Math.sin(time*3)) : .1+approach*.22;
      if(time>=(obj.ringSampleAt??0)){
        const points=ring.geometry.attributes.position;
        const stride=points.count/2;
        for(let i=0;i<stride-1;i++){
          const x=obj.position.x+points.getX(i)*ring.scale.x;
          const z=obj.position.z+points.getZ(i)*ring.scale.z;
          const y=this.sampleWaveHeight(x,z,time,seaState)+.48;
          points.setY(i,y);
          points.setY(i+stride,y);
        }
        points.needsUpdate=true;
        obj.ringSampleAt=time+(rangeSq<300**2 ? .08 : .25);
      }

      if (obj.type === 'rescue') {
        if (obj.survivorArm) {
          obj.survivorArm.rotation.z = -0.35 + Math.sin(time * 6.5 + obj.position.x) * 0.45;
        }
        if (obj.flareCanister) {
          obj.flareCanister.position.y = 0.35 + Math.sin(time * 3.4 + obj.position.z) * 0.28;
          obj.flareCanister.rotation.z = Math.sin(time * 2.8) * 0.18;
        }

        // Seed with the live wind so the plume never splits when the mission starts.
        if (!this.plumeReady) {
          const origin = obj.position.clone().add(new THREE.Vector3(-4.3, 1.25, 1.2));
          for (let age = 0; age < 6.1; age += 0.14) this.emitSignal(origin, windX, windZ, age);
        }
        obj.smokeTimer += dt;
        if (obj.smokeTimer >= 0.14) {
          obj.smokeTimer -= 0.14;
          // Emit directly from floating orange flare canister beside the raft
          const emitPos = new THREE.Vector3(
            obj.position.x - 4.3 + (Math.random() - 0.5) * 0.7,
            obj.position.y + 1.25,
            obj.position.z + 1.2 + (Math.random() - 0.5) * 0.7
          );

          // Inner glowing sunlit tangerine core puff
          this.spawnEffect({
            pos: emitPos,
            tex: this.glowCoreTex,
            colorHex: 0xff8a24,
            startScale: 2.6,
            endScale: 9.5,
            life: 1.15,
            opacity: 0.72,
            vel: new THREE.Vector3(windX * 0.65 + (Math.random() - 0.5) * 1.8, 12.0, windZ * 0.65 + (Math.random() - 0.5) * 1.8),
            additive: true,
            rotSpeed: (Math.random() - 0.5) * 1.2,
          });

          this.emitSignal(emitPos, windX, windZ);
        }
      }
    }

    this.plumeReady = true;

    // 2. Update enemies
    const fireRateMult = difficulty === 'ace' ? 0.7 : difficulty === 'veteran' ? 1.0 : 1.45;
    const enemyDmg = difficulty === 'ace' ? 8 : difficulty === 'veteran' ? 6 : 4;

    // Damage from the mission director can also remove an aircraft.
    if(shared) for(const enemy of this.enemies){
      const snap=shared.enemies.find(e=>e.id===enemy.id);
      if(!snap){enemy.hp=0;continue;}
      // Held frames and catch-up after delayed packets must not change gun lead.
      if(snap.vel)enemy.velocity.copy(snap.vel).clampLength(0,160);
      else enemy.velocity.copy(snap.pos).sub(enemy.position).multiplyScalar(1/Math.max(.001,dt)).clampLength(0,160);
      enemy.position.copy(snap.pos);
      enemy.yaw=snap.yaw;
      enemy.pitch=snap.pitch??0;
      enemy.bank=snap.bank??0;
      enemy.hp=Math.max(.001,enemy.maxHp*snap.hpRatio);
      enemy.mesh.position.copy(enemy.position);
      enemy.mesh.rotation.set(enemy.pitch,enemy.yaw,enemy.bank,'YXZ');
    }
    for (let i=this.enemies.length-1;i>=0;i--) {
      const lost=this.enemies[i];
      if (lost.hp>0) continue;
      if(!shared && lost.kind==='gunboat')this.sink(lost.id,lost.position.x,lost.position.z,lost.yaw,time);
      this.scene.remove(lost.mesh);
      this.enemies.splice(i,1);
      onEnemyKilled(lost);
    }
    for (const enemy of this.enemies) {
      const escort=enemy.kind==='fighter'&&!shared ? escorts?.opponent(Number(enemy.id.split('-')[1])-1,enemy.position,playerPos) : undefined;
      const targetPos=escort?.position??playerPos;
      const targetVel=escort?.velocity??playerVel;
      const toPlayer = targetPos.clone().sub(enemy.position);
      const dist = toPlayer.length();

      // Heavy black oil-smoke + flame trail when below 50% HP!
      if (enemy.hp < enemy.maxHp * 0.5) {
        enemy.smokeTimer += dt;
        const crit = enemy.hp < enemy.maxHp * 0.25;
        if (enemy.smokeTimer > (crit ? 0.055 : 0.085)) {
          enemy.smokeTimer = 0;
          this.spawnEffect({
            pos: enemy.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.2, (Math.random() - 0.5) * 1.2)),
            tex: this.billowSmokeTex,
            colorHex: 0x181b1f,
            startScale: 2.6,
            endScale: 13.5,
            life: 1.9,
            opacity: 0.74,
            vel: new THREE.Vector3(windX * 0.35, 3.5, windZ * 0.35),
            rotSpeed: (Math.random() - 0.5) * 1.0,
            fadeInFrac: 0.08,
          });
          if (crit || Math.random() < 0.55) {
            this.spawnFireFlash(
              enemy.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.0, 0.1, (Math.random() - 0.5) * 1.0)),
              0xff701a,
              crit ? 4.2 : 2.8,
              0.22
            );
          }
        }
      }

      if (enemy.kind === 'fighter') {
        if (enemy.prop) enemy.prop.rotation.z += dt * 46;

        if(shared) continue;
        const next = this.tactics.stepFighter(enemy, dt, time, targetPos, targetVel, difficulty, this.world.islands,
          this.soloDogfight && !escort);
        enemy.yaw = next.yaw;
        enemy.pitch = next.pitch;
        enemy.bank = next.roll;
        enemy.velocity.copy(next.velocity);
        enemy.position.copy(next.position);
        const clearance = this.world.getIslandCollisionHeight(enemy.position.x, enemy.position.z) + 9;
        enemy.position.y = Math.max(clearance, enemy.position.y);

        enemy.mesh.position.copy(enemy.position);
        enemy.mesh.rotation.order = 'YXZ';
        enemy.mesh.rotation.set(enemy.pitch, enemy.yaw, enemy.bank);

        // Subtle wingtip condensation contrails during hard banks
        if (Math.abs(enemy.bank) > 0.36) {
          enemy.contrailTimer += dt;
          if (enemy.contrailTimer > 0.045) {
            enemy.contrailTimer = 0;
            const right = new THREE.Vector3(1, 0, 0).applyEuler(enemy.mesh.rotation);
            for (const s of [-1, 1]) {
              const tipPos = enemy.position.clone().addScaledVector(right, s * 6.2);
              this.spawnEffect({
                pos: tipPos,
                tex: this.billowSmokeTex,
                colorHex: 0xf0f7fc,
                startScale: 0.75,
                endScale: 2.6,
                life: 0.55,
                opacity: 0.28,
                vel: new THREE.Vector3(0, 0.2, 0),
              });
            }
          }
        }

        enemy.fireCooldown -= dt;
        if (!next.overshooting && enemy.fireCooldown <= 0 && dist < 390) {
          const forward = enemy.velocity.clone().normalize();
          const dirToPlayer = toPlayer.clone().normalize();
          if (forward.dot(dirToPlayer) > 0.72) {
            const nosePos = enemy.position.clone().addScaledVector(forward, 5.2);
            const aimDir = fighterAim(nosePos,targetPos,targetVel,185,difficulty);
            this.spawnEnemyProjectile(nosePos, aimDir, 185, enemyDmg);
            enemy.fireCooldown = 0.85 * fireRateMult;
          }
        }
      } else {
        if(shared)continue; // The lead already advances patrols and replicates their shots.
        enemy.yaw += dt * 0.14;
        const speed = 11;
        enemy.velocity.set(-Math.sin(enemy.yaw) * speed, 0, -Math.cos(enemy.yaw) * speed);
        enemy.position.addScaledVector(enemy.velocity, dt);
        enemy.position.y = this.sampleWaveHeight(enemy.position.x, enemy.position.z, time, seaState);
        enemy.mesh.position.copy(enemy.position);
        enemy.mesh.rotation.set(0, enemy.yaw, Math.sin(time * 1.8 + enemy.orbitOffset) * 0.05);

        enemy.fireCooldown -= dt;
        if (enemy.fireCooldown <= 0 && dist < (this.world.coastalDefence?.gunRange??430)) {
          const leadPos = playerPos.clone().addScaledVector(playerVel, (dist / 165) * 0.5);
          const origin = enemy.position.clone().add(new THREE.Vector3(0, 4.8, 0));
          const aimDir = leadPos.sub(origin).normalize();
          aimDir.x += (Math.random() - 0.5) * 0.08;
          aimDir.y += (Math.random() - 0.5) * 0.08;
          this.spawnEnemyProjectile(origin, aimDir, 165, enemyDmg + 2);
          enemy.fireCooldown = (this.world.coastalDefence?.gunInterval??1.65) * fireRateMult;
        }
      }
    }

    // 3. Update projectiles, tracer smoke contrails, water splashes & AA flak bursts
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      // Subtle golden/white smoke contrails trailing behind tracers (matches gameplay & FPV images!)
      p.contrailTimer += dt;
      if (p.contrailTimer > 0.042) {
        p.contrailTimer = 0;
        this.spawnEffect({
          pos: p.position.clone(),
          tex: this.billowSmokeTex,
          colorHex: p.fromPlayer ? 0xf5efe0 : 0xe8d8d0,
          startScale: p.splashRadius > 0 ? 0.9 : 0.55,
          endScale: p.splashRadius > 0 ? 3.2 : 1.8,
          life: 0.36,
          opacity: 0.26,
          vel: new THREE.Vector3(windX * 0.15, 0.4, windZ * 0.15),
        });
      }

      const waveY = this.sampleWaveHeight(p.position.x, p.position.z, time, seaState);
      let remove = false;

      if (p.position.y <= waveY + 0.3) {
        this.spawnWaterSplash(new THREE.Vector3(p.position.x, waveY, p.position.z), p.splashRadius > 0 ? 1.5 : 0.95);
        remove = true;
      } else if (p.life <= 0) {
        if (p.splashRadius > 0) {
          this.spawnFlakBurst(p.position, 1.0);
        }
        remove = true;
      }

      const radar=this.world.coastalDefence;
      if(!remove && p.fromPlayer && radar?.hitsRadar(p.position,p.velocity,dt)){
        if(!shared && radar.state.radarHp)radar.damageRadar(p.damage);
        this.spawnFireFlash(p.position,0xffad4c,4,.12);
        remove=true;
      }
      if(!remove && p.fromPlayer && !shared && this.onDuelShot?.(p,dt)){
        this.spawnExplosion(p.position,0xffc548,5,3.4);
        remove=true;
      }
      if (!remove && p.fromPlayer) {
        for (let eIdx = this.enemies.length - 1; eIdx >= 0; eIdx--) {
          const enemy = this.enemies[eIdx];
          const hitRadius = (enemy.kind === 'gunboat' ? 14.5 : 10.5) + p.splashRadius;
          if (crossedHull(p.position,p.velocity,dt,enemy.position,enemy.velocity,hitRadius)) {
            if(!shared && p.damage>0){
              // Local aircraft guns (including its crew) have no remote
              // shooter ID. Escorts and wingmen keep their own credit.
              if(enemy.kind==='fighter' && enemy.hp>0 && !p.rival){
                const lethal=p.damage>=enemy.hp;
                if(p.shooter===undefined){
                  this.gunHits++;
                  if(lethal)this.personalKills++;
                  else this.damagedFighters.add(enemy);
                }else if(lethal && p.shooter===escortsId && this.damagedFighters.has(enemy)){
                  // Like co-op, the pilot contributes once per target. Tender
                  // fire and environmental losses never enter this branch.
                  this.personalAssists++;
                }
              }
              enemy.hp -= p.damage;
              this.onFighterHit?.(enemy.id,p.shooter,enemy.hp<=0);
            }
            if (p.splashRadius > 0) {
              this.spawnFlakBurst(p.position, 1.15);
            } else {
              this.spawnExplosion(p.position, 0xffe066, 5, 3.2);
            }
            remove = true;
            if (enemy.hp <= 0) {
              this.spawnExplosion(enemy.position, 0xff5a1f, 16, 8.2);
              if(!shared && enemy.kind==='gunboat')this.sink(enemy.id,enemy.position.x,enemy.position.z,enemy.yaw,time);
              this.scene.remove(enemy.mesh);
              this.enemies.splice(eIdx, 1);
              onEnemyKilled(enemy);
            }
            break;
          }
        }
      } else if (!remove && !p.fromPlayer) {
        if (escorts?.absorb(p.position,p.velocity,dt,p.damage,this)) {
          remove=true;
        } else if (crossedHull(p.position,p.velocity,dt,playerPos,playerVel,10.5)) {
          if(!shared && p.damage>0)onPlayerHit(p.damage);
          this.spawnExplosion(p.position, 0xff4d4d, 5, 3.4);
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    if(this.wrecks.length)this.updateWrecks(time,seaState,windX,windZ);
    this.updateEffects(dt);
  }

  public updateEffects(dt:number){
    // 4. Update billowing smoke, water geysers & explosion sprites
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const ef = this.effects[i];
      ef.life -= dt;
      if (ef.life <= 0) {
        ef.sprite.visible=false;
        this.spareEffects.push(ef);
        this.effects.splice(i, 1);
      } else {
        if (ef.gravity !== 0) {
          ef.velocity.y -= ef.gravity * dt;
        }
        if (ef.drag > 0) {
          const damp = Math.max(0, 1 - ef.drag * dt);
          ef.velocity.multiplyScalar(damp);
        }
        ef.sprite.position.addScaledVector(ef.velocity, dt);

        const t = 1 - ef.life / ef.maxLife;
        const s = THREE.MathUtils.lerp(ef.startScale, ef.endScale, Math.pow(t, 0.85));
        ef.sprite.scale.set(s, s, 1);

        const mat = ef.sprite.material as THREE.SpriteMaterial;
        if (ef.rotSpeed !== 0) {
          mat.rotation += ef.rotSpeed * dt;
        }

        let alpha = 1 - t;
        if (ef.fadeInFrac > 0 && t < ef.fadeInFrac) {
          alpha = t / ef.fadeInFrac;
        } else if (ef.fadeInFrac > 0) {
          alpha = (1 - t) / (1 - ef.fadeInFrac);
        }
        mat.opacity = Math.max(0, alpha) * ef.baseOpacity;
      }
    }
  }
}
