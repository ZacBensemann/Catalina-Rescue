import * as THREE from 'three';

const enterSq=150**2, leaveSq=180**2, refreshSq=20**2;

/** Partition one static coastal batch. Source order is immutable, including
 * the matching instance tints, so a camera reversal never loses an instance. */
export class CoastDetail {
  private readonly base:THREE.InstancedMesh;
  private readonly near:THREE.InstancedMesh;
  private readonly matrices:Float32Array;
  private readonly colors?:Float32Array;
  private readonly positions:Float64Array;
  private readonly close:Uint8Array;
  private readonly last=new THREE.Vector3(Infinity,Infinity,Infinity);
  private disposed=false;

  constructor(base:THREE.InstancedMesh, detail:THREE.Mesh){
    this.base=base;
    const count=base.count;
    const near=this.near=new THREE.InstancedMesh(detail.geometry,detail.material,count);
    near.name='near-'+detail.name;
    near.layers.mask=base.layers.mask;
    near.castShadow=base.castShadow;
    near.receiveShadow=base.receiveShadow;
    near.renderOrder=base.renderOrder;
    near.frustumCulled=base.frustumCulled;
    near.count=0;
    near.visible=false;
    near.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if(base.instanceColor){
      this.colors=new Float32Array(base.instanceColor.array);
      near.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(count*3),3);
      near.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    this.matrices=new Float32Array(base.instanceMatrix.array);
    this.close=new Uint8Array(count);
    this.positions=new Float64Array(count*3);
    base.updateWorldMatrix(true,false);
    near.matrixAutoUpdate=false;
    near.matrix.copy(base.matrix);
    const p=new THREE.Vector3();
    for(let i=0;i<count;i++){
      p.fromArray(this.matrices,16*i+12).applyMatrix4(base.matrixWorld).toArray(this.positions,i*3);
    }
    // Keep conservative full bounds on the far batch even if its first
    // rendered frame has no distant instances. Reuse the near sphere.
    base.computeBoundingSphere();
    near.computeBoundingSphere();
    base.parent?.add(near);
  }

  update(camera:THREE.Vector3):void {
    if(this.disposed)return;
    const {base,near,positions,close,matrices,colors}=this;
    near.visible=base.visible && near.count>0;
    if(!base.visible || this.last.distanceToSquared(camera)<refreshSq)return;
    this.last.copy(camera);
    let changed=false;
    for(let i=0,j=0;i<close.length;i++,j+=3){
      const x=positions[j]-camera.x,y=positions[j+1]-camera.y,z=positions[j+2]-camera.z;
      const next=x*x+y*y+z*z<=(close[i]?leaveSq:enterSq)?1:0;
      if(next!==close[i]){
        close[i]=next;
        changed=true;
      }
    }
    if(!changed)return;

    base.count=near.count=0;
    for(let i=0;i<close.length;i++){
      const target=close[i]?near:base;
      const slot=target.count++;
      const out=target.instanceMatrix.array;
      for(let k=0;k<16;k++)out[slot*16+k]=matrices[i*16+k];
      if(colors && target.instanceColor){
        const tint=target.instanceColor.array;
        for(let k=0;k<3;k++)tint[slot*3+k]=colors[i*3+k];
      }
    }
    if(base.count){
      base.instanceMatrix.needsUpdate=true;
      if(base.instanceColor)base.instanceColor.needsUpdate=true;
    }
    if(near.count){
      near.instanceMatrix.needsUpdate=true;
      if(near.instanceColor)near.instanceColor.needsUpdate=true;
      near.computeBoundingSphere();
    }
    near.visible=near.count>0;
  }

  dispose():void {
    if(this.disposed)return;
    this.disposed=true;
    const {base,near}=this;
    base.count=this.close.length;
    base.instanceMatrix.array.set(this.matrices);
    base.instanceMatrix.needsUpdate=true;
    if(this.colors && base.instanceColor){
      base.instanceColor.array.set(this.colors);
      base.instanceColor.needsUpdate=true;
    }
    near.removeFromParent();
    near.dispose(); // Geometry and material belong to the shared detail asset.
  }
}
