import * as THREE from 'three';
import {scarMounts} from './ScarMounts.ts';
import {createScarAtlas} from './ScarPaint.ts';

// One hit leaves a small cluster. More serious damage adds torn metal at
// separate points, without moving or replacing the original perforations.
function stage(damage:number) {
  return !Number.isFinite(damage) || damage <= 0 ? 0 : damage < 30 ? 1 : damage < 60 ? 2 : 3;
}

export class BattleScars {
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry,THREE.MeshBasicMaterial>;
  private readonly tiles: THREE.InstancedBufferAttribute;
  private readonly marks;
  private left = 0;
  private right = 0;
  private tail = 0;

  constructor(parent:THREE.Object3D, model:string) {
    const mounts = scarMounts(model);
    const geo = new THREE.PlaneGeometry(2,2);
    this.tiles = new THREE.InstancedBufferAttribute(new Float32Array(mounts.length*2),2);
    geo.setAttribute('scarTile',this.tiles);
    const mat = new THREE.MeshBasicMaterial({
      map:createScarAtlas(), transparent:true, depthWrite:false, toneMapped:false,
      polygonOffset:true, polygonOffsetFactor:-.5, polygonOffsetUnits:-1,
    });
    mat.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute vec2 scarTile;\n' + shader.vertexShader.replace(
        '#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = (vMapUv + scarTile) * 0.5;');
    };

    // Crash fragments skip instanced meshes. Keep these cosmetic patches out
    // of picking, collision queries and shadow maps as well.
    const mesh = this.mesh = new THREE.InstancedMesh(geo,mat,mounts.length);
    mesh.name = 'battle-scars';
    mesh.raycast = () => {};
    mesh.matrixAutoUpdate = false;
    const order = {left:0,right:0,tail:0};
    const up = new THREE.Vector3(), across = new THREE.Vector3(), forward = new THREE.Vector3();
    this.marks = mounts.map(({part,position,normal,radius},i) => {
      const rank = ++order[part];
      // Project the nose direction onto the local skin. The atlas soot
      // trails toward -V, so it stays aft even on the Corsair gull wing.
      up.fromArray(normal).normalize();
      forward.set(0,0,-1).projectOnPlane(up).normalize();
      across.crossVectors(forward,up);
      const matrix = new THREE.Matrix4().makeBasis(across,forward,up)
        .scale(new THREE.Vector3(radius,radius,1))
        .setPosition(position[0],position[1],position[2]);
      mesh.setMatrixAt(i,matrix);
      const tile = (rank===1 ? 0 : 2) + ((rank + (part==='right' ? 1 : 0)) % 2);
      return {part,rank,matrix,tile};
    });
    // Bound every possible combination once, before compacting live marks.
    mesh.computeBoundingSphere();
    mesh.count = 0;
    mesh.visible = false;
    parent.add(mesh);
  }

  update(left:number, right:number, tail:number) {
    const l = stage(left), r = stage(right), t = stage(tail);
    if (this.left===l && this.right===r && this.tail===t) return;
    this.left=l;
    this.right=r;
    this.tail=t;
    let count = 0;
    for (let i=0;i<this.marks.length;i++) {
      const mark = this.marks[i];
      if (this[mark.part] < mark.rank) continue;
      this.mesh.setMatrixAt(count,mark.matrix);
      this.tiles.setXY(count,mark.tile & 1,mark.tile >> 1);
      count++;
    }
    this.mesh.count = count;
    this.mesh.visible = count>0;
    if (count) this.mesh.instanceMatrix.needsUpdate = this.tiles.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}
