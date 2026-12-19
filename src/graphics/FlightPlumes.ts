import * as THREE from 'three';

// Each batch has a single lifetime. Keep particles in birth order so expiry
// only advances the head of the ring, with no object creation or array shifts.
export class FlightPlumes {
  private readonly slots;
  private readonly lifetime: number;
  private readonly gravity: number;
  private first = 0;
  private count = 0;
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshBasicMaterial>;
  private readonly puff: THREE.InstancedBufferAttribute;
  private readonly color: THREE.InstancedBufferAttribute;
  private readonly bounds = new THREE.Box3();

  constructor(parent: THREE.Object3D, map: THREE.Texture, lifetime: number, gravity: number, interval: number) {
    this.lifetime = lifetime;
    this.gravity = gravity;
    // Port and starboard each emit once per interval.
    const capacity = 2 * Math.ceil(lifetime / interval);
    this.slots = Array.from({length:capacity}, () => ({
      position:new THREE.Vector3(), velocity:new THREE.Vector3(),
      life:0, start:0, end:0, opacity:0,
    }));
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex([0,1,2, 0,2,3]);
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      -.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0
    ],3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0,0, 1,0, 1,1, 0,1],2));
    this.puff = new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4);
    this.color = new THREE.InstancedBufferAttribute(new Float32Array(capacity*4).fill(1),4);
    geo.setAttribute('puff',this.puff.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color',this.color.setUsage(THREE.DynamicDrawUsage));
    geo.instanceCount = 0;
    geo.boundingSphere = new THREE.Sphere();

    // Only replace projection. The built-in material keeps sprite-style fog,
    // normal alpha blending, tone mapping and a map visible to mission disposal.
    const material = new THREE.MeshBasicMaterial({map, vertexColors:true, transparent:true, depthWrite:false});
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute vec4 puff;\n' + shader.vertexShader.replace('#include <project_vertex>', `
        vec4 mvPosition = modelViewMatrix * vec4(puff.xyz, 1.0);
        mvPosition.xy += position.xy * puff.w;
        gl_Position = projectionMatrix * mvPosition;
      `);
    };
    this.mesh = new THREE.Mesh(geo,material);
    // Follow aircraft visibility, but leave the trail behind in world space.
    this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  emit(origin:THREE.Vector3, vx:number, vy:number, vz:number, start:number, end:number, opacity:number) {
    if (this.count === this.slots.length) return;
    const p = this.slots[(this.first + this.count++) % this.slots.length];
    p.position.copy(origin);
    p.velocity.set(vx,vy,vz);
    p.life = this.lifetime;
    p.start = start;
    p.end = end;
    p.opacity = opacity;
  }

  update(dt:number) {
    if (!this.count) return;
    this.bounds.makeEmpty();
    let live = 0, widest = 0;
    for (let i=0; i<this.count; i++) {
      const p = this.slots[(this.first+i) % this.slots.length];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.position.addScaledVector(p.velocity,dt);
      p.velocity.y -= this.gravity*dt;
      const remaining = p.life / this.lifetime;
      const size = THREE.MathUtils.lerp(p.end,p.start,remaining);
      this.puff.setXYZW(live,p.position.x,p.position.y,p.position.z,size);
      this.color.setW(live,remaining*p.opacity);
      this.bounds.expandByPoint(p.position);
      widest = Math.max(widest,size);
      live++;
    }
    this.first = (this.first + this.count - live) % this.slots.length;
    this.count = this.mesh.geometry.instanceCount = live;
    this.mesh.visible = live > 0;
    if (!live) return;
    // Include the billboard corners in culling and use the plume's actual
    // centre for transparent sorting instead of the origin of the scene.
    this.bounds.getBoundingSphere(this.mesh.geometry.boundingSphere!).radius += widest * Math.SQRT1_2;
    this.puff.needsUpdate = this.color.needsUpdate = true;
  }
}
