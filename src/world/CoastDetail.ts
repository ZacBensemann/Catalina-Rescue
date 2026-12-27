import * as THREE from 'three';

type DetailOptions={nearLimit?:number;enter?:number;leave?:number;refresh?:number};

/** Partition one static coastal batch. Source order is immutable, including
 * the matching instance tints, so a camera reversal never loses an instance. */
export class CoastDetail {
  private readonly base:THREE.InstancedMesh;
  private readonly near:THREE.InstancedMesh;
  private readonly matrices:Float32Array;
  private readonly colors?:Float32Array;
  private readonly positions:Float64Array;
  private readonly close:Uint8Array;
  private readonly replaced?:Uint32Array;
  private readonly enterSq:number;
  private readonly leaveSq:number;
  private readonly refreshSq:number;
  private replacementCount=0;
  private readonly last=new THREE.Vector3(Infinity,Infinity,Infinity);
  private disposed=false;

  constructor(base:THREE.InstancedMesh, detail:THREE.Mesh,
    {nearLimit,enter=150,leave=180,refresh=20}:DetailOptions={}){
    this.base=base;
    this.enterSq=enter**2;
    this.leaveSq=leave**2;
    this.refreshSq=refresh**2;
    const count=base.count;
    const capacity=Math.min(count,nearLimit??count);
    if(capacity<count)this.replaced=new Uint32Array(capacity);
    const near=this.near=new THREE.InstancedMesh(detail.geometry,detail.material,capacity);
    near.name=base.name==='range-canopy'?'near-range-canopy':'near-'+detail.name;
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
      near.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3);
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
    const {base,near,positions,close,matrices,colors,enterSq,leaveSq,refreshSq}=this;
    near.visible=base.visible && near.count>0;
    if(!base.visible || this.last.distanceToSquared(camera)<refreshSq)return;
    this.last.copy(camera);
    let changed=false,nearCount=0;
    const capacity=near.instanceMatrix.count;
    for(let i=0,j=0;i<close.length;i++,j+=3){
      const x=positions[j]-camera.x,y=positions[j+1]-camera.y,z=positions[j+2]-camera.z;
      const next=nearCount<capacity && x*x+y*y+z*z<=(close[i]?leaveSq:enterSq)?1:0;
      nearCount+=next;
      if(next!==close[i]){
        close[i]=next;
        changed=true;
      }
    }
    if(!changed)return;

    // On a large ridgeline only a handful of trees are close. Restore the
    // previous holes and fill the new ones from the far batch's hidden tail.
    // This avoids copying and uploading the whole range on each crossing.
    const sparse=this.replaced;
    base.count=sparse?close.length-nearCount:0;
    near.count=0;
    let end=close.length;
    if(sparse){
      for(let k=0;k<this.replacementCount;k++)this.writeFar(sparse[k],sparse[k]);
      this.replacementCount=0;
    }
    for(let i=0;i<close.length;i++){
      if(sparse){
        if(!close[i])continue;
        if(i<base.count){
          do {end--;} while(close[end]);
          this.writeFar(i,end);
          sparse[this.replacementCount++]=i;
        }
      }
      const target=close[i]?near:base;
      const slot=target.count++;
      const out=target.instanceMatrix.array;
      for(let k=0;k<16;k++)out[slot*16+k]=matrices[i*16+k];
      if(colors && target.instanceColor){
        const tint=target.instanceColor.array;
        for(let k=0;k<3;k++)tint[slot*3+k]=colors[i*3+k];
      }
    }
    if(base.count && !sparse){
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

  private writeFar(slot:number,source:number){
    const {instanceMatrix,instanceColor}=this.base;
    for(let k=0;k<16;k++)instanceMatrix.array[slot*16+k]=this.matrices[source*16+k];
    instanceMatrix.addUpdateRange(slot*16,16);
    instanceMatrix.needsUpdate=true;
    if(this.colors && instanceColor){
      for(let k=0;k<3;k++)instanceColor.array[slot*3+k]=this.colors[source*3+k];
      instanceColor.addUpdateRange(slot*3,3);
      instanceColor.needsUpdate=true;
    }
  }

  dispose():void {
    if(this.disposed)return;
    this.disposed=true;
    const {base,near}=this;
    base.count=this.close.length;
    base.instanceMatrix.array.set(this.matrices);
    base.instanceMatrix.clearUpdateRanges();
    base.instanceMatrix.needsUpdate=true;
    if(this.colors && base.instanceColor){
      base.instanceColor.array.set(this.colors);
      base.instanceColor.clearUpdateRanges();
      base.instanceColor.needsUpdate=true;
    }
    near.removeFromParent();
    near.dispose(); // Geometry and material belong to the shared detail asset.
  }
}
