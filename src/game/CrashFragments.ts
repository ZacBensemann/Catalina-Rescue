import {Box3,BufferAttribute,BufferGeometry,DoubleSide,InstancedMesh,
  Matrix4,Mesh,MeshStandardMaterial,Object3D,Quaternion,Scene,Vector3} from 'three';

type Piece={
  mesh:Mesh,velocity:Vector3,spin:Vector3,extent:Vector3,resting:boolean
};

// Aircraft are batched by paint, so detaching meshes directly would send
// both wings and half the tail flying together. Split triangles in aircraft
// space, then render the wreck with one draw per independently tumbling part.
function split(source:Object3D){
  const bounds=new Box3(),local=new Matrix4(),p=new Vector3();
  const skins:{positions:Float32Array,index:BufferAttribute|null}[]=[];
  let triangles=0;
  source.updateWorldMatrix(true,true);
  const inverse=source.matrixWorld.clone().invert();
  source.traverse(obj=>{
    // Include FPV-hidden airframe groups but omit prop blur, glass, lamps
    // and small instanced fittings. No source buffer or material is edited.
    if(!(obj instanceof Mesh) || obj instanceof InstancedMesh || !obj.visible)return;
    for(let parent=obj.parent;parent && parent!==source;parent=parent.parent){
      if(parent.userData.interior)return;
    }
    const material=Array.isArray(obj.material)?obj.material[0]:obj.material;
    if(!material?.visible || material.transparent && material.opacity<.75)return;
    const geo:BufferGeometry=obj.geometry;
    const attr=geo.getAttribute('position');
    if(!attr)return;
    const positions=new Float32Array(attr.count*3);
    local.multiplyMatrices(inverse,obj.matrixWorld);
    for(let i=0;i<attr.count;i++){
      p.fromBufferAttribute(attr,i).applyMatrix4(local).toArray(positions,i*3);
      bounds.expandByPoint(p);
    }
    skins.push({positions,index:geo.index});
    triangles+=Math.floor((geo.index?.count??attr.count)/3);
  });
  const span=Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x));
  // Classify once, then write directly into the exact-size GPU attributes.
  // One byte per triangle avoids growing seven JS arrays on the impact frame.
  const sections=new Uint8Array(triangles),offsets=new Uint32Array(7);
  let face=0;
  for(const {positions:v,index} of skins){
    const n=index?.count??v.length/3;
    for(let i=0;i+2<n;i+=3){
      const a=(index?index.getX(i):i)*3;
      const b=(index?index.getX(i+1):i+1)*3;
      const c=(index?index.getX(i+2):i+2)*3;
      const x=(v[a]+v[b]+v[c])/3,z=(v[a+2]+v[b+2]+v[c+2])/3;
      // Tail, nose, outer wings, engine/wing roots, centre section.
      const section=z>bounds.max.z*.56?1:z<bounds.min.z*.56?2:
        Math.abs(x)>span*.48?(x<0?3:4):Math.abs(x)>span*.2?(x<0?5:6):0;
      sections[face++]=section;
      offsets[section]+=9;
    }
  }
  const parts=Array.from(offsets,size=>new Float32Array(size));
  offsets.fill(0);
  face=0;
  for(const {positions:v,index} of skins){
    const n=index?.count??v.length/3;
    for(let i=0;i+2<n;i+=3){
      const section=sections[face++],out=parts[section];
      let at=offsets[section];
      for(let j=i;j<i+3;j++){
        const a=(index?index.getX(j):j)*3;
        out[at++]=v[a];out[at++]=v[a+1];out[at++]=v[a+2];
      }
      offsets[section]=at;
    }
  }
  return parts;
}

export class CrashFragments {
  private readonly pieces:Piece[]=[];
  private readonly scorch=new MeshStandardMaterial({
    color:0x504943,metalness:.46,roughness:.77,side:DoubleSide,flatShading:true
  });
  private readonly up=new Vector3();
  private readonly inverse=new Quaternion();

  constructor(scene:Scene,source:Object3D,origin:Vector3,rotation:Quaternion,velocity:Vector3){
    const parts=split(source);
    for(let i=0;i<parts.length;i++){
      if(!parts[i].length)continue;
      const geo=new BufferGeometry();
      const vertices=parts[i];
      geo.setAttribute('position',new BufferAttribute(vertices,3));
      geo.computeBoundingBox();
      const center=geo.boundingBox!.getCenter(new Vector3());
      const extent=geo.boundingBox!.getSize(new Vector3()).multiplyScalar(.5);
      // Pure translation needs no matrix multiplication or second bounds scan.
      for(let j=0;j<vertices.length;j+=3){
        vertices[j]-=center.x;
        vertices[j+1]-=center.y;
        vertices[j+2]-=center.z;
      }
      geo.boundingBox!.min.sub(center);
      geo.boundingBox!.max.sub(center);
      const mesh=new Mesh(geo,this.scorch);
      mesh.name='Crash fragment '+i;
      mesh.position.copy(center).applyQuaternion(rotation).add(origin);
      mesh.quaternion.copy(rotation);
      const sign=i%2===0?1:-1;
      const kick=center.clone().normalize().multiplyScalar(i===0?1:7+i*.9).applyQuaternion(rotation);
      kick.addScaledVector(velocity,.24).clampLength(0,36);
      kick.y=Math.max(kick.y,0)+(i===0?3:6+i*1.35);
      const spin=new Vector3(.4+i*.37,sign*(.32+i*.19),sign*(.6+i*.46));
      this.pieces.push({mesh,velocity:kick,spin,extent,resting:false});
      scene.add(mesh);
    }
  }

  update(dt:number,surface:(x:number,z:number)=>number){
    const elapsed=Math.min(dt,.25);
    const count=Math.ceil(elapsed*60);
    if(count<=0)return;
    const h=elapsed/count;
    for(const part of this.pieces){
      const {mesh,velocity:v,spin,extent}=part;
      const p=mesh.position;
      for(let i=0;i<count && !part.resting;i++){
        v.multiplyScalar(1-.54*h);
        v.y-=9.81*h;
        p.addScaledVector(v,h);
        mesh.rotateX(spin.x*h).rotateY(spin.y*h).rotateZ(spin.z*h);
        // Project the rotating part's half extents onto vertical. A
        // banking wing should strike tip first instead of at its pivot.
        const up=this.up.set(0,1,0).applyQuaternion(this.inverse.copy(mesh.quaternion).invert());
        const bottom=Math.abs(up.x)*extent.x+Math.abs(up.y)*extent.y+Math.abs(up.z)*extent.z;
        const contact=surface(p.x,p.z)+bottom*.72;
        if(p.y>=contact)continue;
        p.y=contact;
        if(v.y>=0)continue;
        v.multiplyScalar(.56);
        v.y*=-.45;
        spin.multiplyScalar(.44);
        part.resting=v.lengthSq()<.6;
      }
    }
  }

  dispose(){
    for(const {mesh} of this.pieces){
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.pieces.length=0;
    this.scorch.dispose();
  }
}
