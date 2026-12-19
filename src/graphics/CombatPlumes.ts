import * as THREE from 'three';

export interface CombatPlumeOptions {
  pos: THREE.Vector3;
  tex: THREE.Texture;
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
}

export class CombatEffect {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly color = new THREE.Color();
  tex!: THREE.Texture;
  additive = false;
  life = 0;
  maxLife = 0;
  startScale = 0;
  endScale = 0;
  scale = 0;
  baseOpacity = 0;
  opacity = 0;
  rotation = 0;
  rotSpeed = 0;
  gravity = 0;
  drag = 0;
  fadeInFrac = 0;
  depth = 0;
  slot = 0;
  batch!: Batch;

  start(opts:CombatPlumeOptions) {
    this.position.copy(opts.pos);
    if (opts.vel) this.velocity.copy(opts.vel);
    else this.velocity.set(0,0,0);
    this.color.setHex(opts.colorHex);
    this.tex = opts.tex;
    this.additive = !!opts.additive;
    this.maxLife = opts.life;
    this.life = opts.life - (opts.initialAge ?? 0);
    this.scale = this.startScale = opts.startScale;
    this.endScale = opts.endScale;
    this.baseOpacity = opts.opacity;
    this.rotation = Math.random()*Math.PI*2;
    this.rotSpeed = opts.rotSpeed ?? 0;
    this.gravity = opts.gravity ?? 0;
    this.drag = opts.drag ?? 0;
    this.fadeInFrac = opts.fadeInFrac ?? 0;
    this.opacity = this.fadeInFrac ? .01 : opts.opacity;
  }

  step(dt:number) {
    this.life -= dt;
    if (this.life <= 0) return false;
    this.velocity.y -= this.gravity*dt;
    if (this.drag > 0) this.velocity.multiplyScalar(Math.max(0,1-this.drag*dt));
    this.position.addScaledVector(this.velocity,dt);
    this.rotation += this.rotSpeed*dt;
    const t = 1-this.life/this.maxLife;
    this.scale = THREE.MathUtils.lerp(this.startScale,this.endScale,t**.85);
    const alpha = t<this.fadeInFrac ? t/this.fadeInFrac : (1-t)/(1-this.fadeInFrac);
    this.opacity = Math.max(0,alpha)*this.baseOpacity;
    return true;
  }
}

const backToFront = (a:CombatEffect,b:CombatEffect) => a.depth-b.depth;

class Batch {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry,THREE.MeshBasicMaterial>;
  private readonly entries: CombatEffect[] = [];
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly sphere = new THREE.Sphere();
  private readonly extent = new THREE.Sphere();

  constructor(name:string, map:THREE.Texture, additive:boolean, capacity:number) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex([0,1,2, 0,2,3]);
    geo.setAttribute('position',new THREE.Float32BufferAttribute([
      -.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0
    ],3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute([0,0, 1,0, 1,1, 0,1],2));
    this.buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity*9),9);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('puff',new THREE.InterleavedBufferAttribute(this.buffer,4,0));
    geo.setAttribute('color',new THREE.InterleavedBufferAttribute(this.buffer,4,4));
    geo.setAttribute('spin',new THREE.InterleavedBufferAttribute(this.buffer,1,8));
    geo.instanceCount = 0;
    geo.boundingSphere = this.sphere;
    const mat = new THREE.MeshBasicMaterial({
      map, vertexColors:true, transparent:true, depthWrite:false, fog:true,
      blending:additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    // Keep Three's fog, colour space and texture pipeline. Rotate in view
    // space, exactly as for a centred, size-attenuated SpriteMaterial.
    mat.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute vec4 puff; attribute float spin;\n' +
        shader.vertexShader.replace('#include <project_vertex>', `
          vec4 mvPosition = modelViewMatrix * vec4(puff.xyz,1.0);
          float c = cos(spin), s = sin(spin);
          mvPosition.xy += mat2(c,s,-s,c) * position.xy * puff.w;
          gl_Position = projectionMatrix * mvPosition;
        `);
    };
    this.mesh = new THREE.Mesh(geo,mat);
    this.mesh.name = 'combat-'+name;
    this.mesh.visible = false;
    this.mesh.matrixAutoUpdate = false;
    // A muzzle flash should remain visible through its own smoke.
    if (additive) this.mesh.renderOrder = 1;
  }

  private write(e:CombatEffect) {
    const a = this.buffer.array, i = e.slot*9;
    e.position.toArray(a,i);
    a[i+3] = e.scale;
    e.color.toArray(a,i+4);
    a[i+7] = e.opacity;
    a[i+8] = e.rotation;
  }

  add(e:CombatEffect) {
    e.batch = this;
    e.slot = this.entries.length;
    this.entries.push(e);
    this.mesh.geometry.instanceCount = this.entries.length;
    this.mesh.visible = true;
    this.write(e);
    this.sphere.union(this.extent.set(e.position,e.scale*Math.SQRT1_2));
    this.buffer.needsUpdate = true;
  }

  remove(e:CombatEffect) {
    const last = this.entries.pop()!;
    if (last !== e) {
      this.entries[e.slot] = last;
      last.slot = e.slot;
      this.write(last);
      this.buffer.needsUpdate = true;
    }
    this.mesh.geometry.instanceCount = this.entries.length;
    this.mesh.visible = this.entries.length > 0;
    if (!this.mesh.visible) this.sphere.makeEmpty();
  }

  refresh() {
    if (!this.entries.length) return;
    this.sphere.makeEmpty();
    for (let i=0;i<this.entries.length;i++) {
      const e = this.entries[i];
      this.write(e);
      this.sphere.union(this.extent.set(e.position,e.scale*Math.SQRT1_2));
    }
    this.buffer.needsUpdate = true;
  }

  sort(camera:THREE.Camera) {
    if (this.entries.length < 2) return;
    const v = camera.matrixWorldInverse.elements;
    let previous = -Infinity, ordered = true;
    for (let i=0;i<this.entries.length;i++) {
      const e = this.entries[i], p = e.position;
      // Common camera translation cancels for a depth comparison.
      e.depth = v[2]*p.x + v[6]*p.y + v[10]*p.z;
      if (e.depth < previous) ordered = false;
      previous = e.depth;
    }
    if (ordered) return;
    this.entries.sort(backToFront);
    for (let i=0;i<this.entries.length;i++) {
      const e = this.entries[i];
      if (e.slot === i) continue;
      e.slot = i;
      this.write(e);
    }
    this.buffer.needsUpdate = true;
  }
}

// Geometry uploads precede Mesh.onBeforeRender. Share a single scene hook
// across concurrent emitters so removal order can't resurrect a retired hook.
type RenderHook = THREE.Scene['onBeforeRender'];
const passes = new WeakMap<RenderHook, {before:RenderHook, batches:Batch[]}>();

function sortPass(scene:THREE.Scene) {
  const before = scene.onBeforeRender;
  const existing = passes.get(before);
  if (existing) return existing;
  const batches:Batch[] = [];
  const hook:RenderHook = (renderer,world,camera,geometry,material,group) => {
    before.call(scene,renderer,world,camera,geometry,material,group);
    for (let i=0;i<batches.length;i++) batches[i].sort(camera);
  };
  const pass = {before,batches};
  passes.set(hook,pass);
  scene.onBeforeRender = hook;
  return pass;
}

export class CombatPlumes {
  readonly effects: CombatEffect[] = [];
  private readonly spare: CombatEffect[];
  private readonly smoke: Batch;
  private readonly glow: Batch;
  private readonly spray: Batch;

  constructor(scene:THREE.Scene, smoke:THREE.Texture, glow:THREE.Texture, spray:THREE.Texture, capacity=360) {
    this.spare = Array.from({length:capacity},()=>new CombatEffect());
    this.smoke = new Batch('smoke',smoke,false,capacity);
    this.glow = new Batch('glow',glow,true,capacity);
    this.spray = new Batch('spray',spray,false,capacity);
    scene.add(this.smoke.mesh,this.glow.mesh,this.spray.mesh);
    const pass = sortPass(scene);
    pass.batches.push(this.smoke,this.spray);
    const detach = () => {
      this.smoke.mesh.removeEventListener('removed',detach);
      pass.batches.splice(pass.batches.indexOf(this.smoke),2);
      this.clear();
      // A renderer installed after us may wrap the hook. Leave its callback
      // intact; the retired pass holds no particle, texture or mesh references.
      if (!pass.batches.length && passes.get(scene.onBeforeRender) === pass) {
        passes.delete(scene.onBeforeRender);
        scene.onBeforeRender = pass.before;
      }
    };
    this.smoke.mesh.addEventListener('removed',detach);
  }

  emit(opts:CombatPlumeOptions) {
    let e = this.spare.pop();
    if (!e) {
      e = this.effects.shift()!;
      e.batch.remove(e);
    }
    e.start(opts);
    const batch = e.additive ? this.glow : e.tex===this.spray.mesh.material.map ? this.spray : this.smoke;
    batch.add(e);
    this.effects.push(e);
  }

  update(dt:number) {
    if (!this.effects.length) return;
    let count = 0;
    for (let i=0;i<this.effects.length;i++) {
      const e = this.effects[i];
      if (e.step(dt)) this.effects[count++] = e;
      else {
        e.batch.remove(e);
        this.spare.push(e);
      }
    }
    this.effects.length = count;
    this.smoke.refresh();
    this.glow.refresh();
    this.spray.refresh();
  }

  clear() {
    while (this.effects.length) {
      const e = this.effects.pop()!;
      e.batch.remove(e);
      this.spare.push(e);
    }
  }
}
