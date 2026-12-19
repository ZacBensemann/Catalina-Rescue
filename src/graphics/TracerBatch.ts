import {
  AdditiveBlending, BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute,
  InstancedMesh, Matrix4, MeshBasicMaterial, NormalBlending, Vector3, type Scene,
} from 'three';

type Shot = {
  position: Vector3;
  velocity: Vector3;
  fromPlayer: boolean;
  splashRadius: number;
};

// 16 pilots × 10 shots/s × 3.6 s = 576 concurrent arena rounds. A burst
// beyond this reserve can only displace older visuals, never simulation data.
const capacity = 1024;
const origin = new Vector3();
const up = new Vector3(0, 1, 0);
const player = {
  core: new Vector3(.16, .16, 9.2), aura: new Vector3(.42, .42, 11.4),
  hot: [3.2, 2.85, 1.55, 1], glow: [2.4, 1.55, .35, .55],
};
const flak = {...player, hot: [3.2, 1.7, .55, 1], glow: [2.6, .85, .18, .62]};
const enemy = {
  core: new Vector3(.18, .18, 7.2), aura: new Vector3(.44, .44, 9),
  hot: [3, 1.15, .55, 1], glow: [2.5, .35, .22, .52],
};

function upload(attribute: InstancedBufferAttribute, count: number) {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

// A short nose and a long tail around a six-sided shoulder. Both tips are
// centred on the trajectory. Same 12 triangles as a box, only eight vertices.
function streakGeometry(glow: boolean) {
  const positions = [0, 0, -.5, 0, 0, .5];
  const indices: number[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    // Both layers put their broadest point ~30% of a core length forward.
    positions.push(.5 * Math.cos(angle), .5 * Math.sin(angle), glow ? .24 : .30);
    const current = 2 + i, next = 2 + (i + 1) % 6;
    indices.push(0, next, current, 1, current, next);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

function shadeStreak(material: MeshBasicMaterial, glow: boolean) {
  if (!glow) {
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `
        #include <color_vertex>
        // Interpolation keeps a warm fading tail behind a white-hot nose.
        vColor.rgb *= position.z < 0. ? vec3(.26,.095,.035) : vec3(1.25,1.25,1.35);
      `);
    };
    return;
  }
  material.onBeforeCompile = shader => {
    // Signed distance across the projected streak. The interpolated value
    // rolls the glow off on both sides without sampling a texture.
    const varying = 'varying float vAcross;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      mat4 pose = modelViewMatrix * instanceMatrix;
      vec2 view = vec2(dot(pose[0].xyz,pose[3].xyz), dot(pose[1].xyz,pose[3].xyz));
      vec2 side = vec2(-view.y,view.x) / max(length(view),.0001);
      vAcross = 2.2 * dot(position.xy,side);
      vColor.a *= position.z < 0. ? 0. : (position.z > .4 ? .12 : .85);
      // Preserve a visible glint at long range without moving either tip.
      transformed.xy *= 1. + 2.5 * smoothstep(90.,900.,-pose[3].z);
    `);
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float falloff = max(0.,1. - vAcross * vAcross);
      diffuseColor.a *= falloff * falloff;
    `);
  };
}

class Layer {
  readonly mesh: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  // A four-channel instanced vertex colour keeps each aura's original opacity.
  readonly tint = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);

  constructor(scene: Scene, glow: boolean) {
    const geometry = streakGeometry(glow);
    geometry.setAttribute('color', this.tint.setUsage(DynamicDrawUsage));
    const material = new MeshBasicMaterial({
      vertexColors: true, transparent: glow, depthWrite: !glow,
      blending: glow ? AdditiveBlending : NormalBlending,
    });
    shadeStreak(material, glow);
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.name = glow ? 'Tracer auras' : 'Tracer cores';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // Tracers move in world coordinates. A cached bounding sphere from the
    // first burst would incorrectly hide shots after flying to another island.
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  finish(count: number) {
    this.mesh.visible = count > 0;
    this.mesh.count = count;
    if (!count) return;
    upload(this.mesh.instanceMatrix, count);
    upload(this.tint, count);
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** Rendering only. One opaque core pass and one additive halo pass. */
export class TracerBatch {
  private readonly scene: Scene;
  private cores?: Layer;
  private auras?: Layer;
  private readonly pose = new Matrix4();
  private readonly scaled = new Matrix4();

  constructor(scene: Scene) {
    this.scene = scene;
  }

  /** Put both material variants in the initial program compilation pass. */
  prepare() {
    if (!this.cores) (this.cores = new Layer(this.scene,false)).finish(0);
    if (!this.auras) (this.auras = new Layer(this.scene,true)).finish(0);
  }

  sync(shots: readonly Shot[]) {
    if (!shots.length) return this.clear();
    const cores = this.cores ??= new Layer(this.scene, false);
    const auras = this.auras ??= new Layer(this.scene, true);
    const first = Math.max(0, shots.length - capacity);
    for (let i = first; i < shots.length; i++) {
      const shot = shots[i], index = i - first;
      const style = !shot.fromPlayer ? enemy : shot.splashRadius > 0 ? flak : player;
      // Match a Group.lookAt(position + direction), with local +Z forward.
      this.pose.lookAt(shot.velocity, origin, up).setPosition(shot.position);
      cores.mesh.setMatrixAt(index, this.scaled.copy(this.pose).scale(style.core));
      auras.mesh.setMatrixAt(index, this.scaled.copy(this.pose).scale(style.aura));
      cores.tint.set(style.hot, index * 4);
      auras.tint.set(style.glow, index * 4);
    }
    cores.finish(shots.length - first);
    auras.finish(shots.length - first);
  }

  clear() {
    this.cores?.finish(0);
    this.auras?.finish(0);
  }

  dispose() {
    this.cores?.dispose();
    this.auras?.dispose();
    this.cores = this.auras = undefined;
  }
}
