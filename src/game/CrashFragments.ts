import {Box3,BufferAttribute,BufferGeometry,DoubleSide,InstancedMesh,
  Matrix4,Mesh,MeshStandardMaterial,Object3D,Quaternion,Scene,Vector3,type Color,
  type InterleavedBufferAttribute} from 'three';

type Piece={
  mesh:Mesh,velocity:Vector3,spin:Vector3,extent:Vector3,resting:boolean,
  contacted:boolean,submerged:boolean
};

// Aircraft are batched by paint, so detaching meshes directly would send
// both wings and half the tail flying together. Split triangles in aircraft
// space, then render the wreck with one draw per independently tumbling part.
function split(source:Object3D){
  const bounds=new Box3(),local=new Matrix4(),p=new Vector3();
  const skins:{positions:Float32Array,index:BufferAttribute|null,tint?:Color,
    paint?:BufferAttribute|InterleavedBufferAttribute}[]=[];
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
    skins.push({positions,index:geo.index,tint:material.color,
      paint:material.vertexColors?geo.getAttribute('color'):undefined});
    triangles+=Math.floor((geo.index?.count??attr.count)/3);
  });
  const span=Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x));
  const nose=bounds.min.z*.56,tail=bounds.max.z*.56,root=span*.2,wing=span*.48;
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
      const section=z>tail?1:z<nose?2:
        Math.abs(x)>wing?(x<0?3:4):Math.abs(x)>root?(x<0?5:6):0;
      sections[face++]=section;
      offsets[section]+=9;
    }
  }
  const parts=Array.from(offsets,size=>({vertices:new Float32Array(size),colors:new Uint8Array(size)}));
  // Store linear RGB in three bytes per vertex. The wing tips and tail keep
  // more of their original paint than the engine bays and charred centre.
  const retention=[12,63,20,84,84,30,30];
  const edgeScale=1/Math.max(.08,span*.022);
  offsets.fill(0);
  face=0;
  for(const {positions:v,index,tint,paint} of skins){
    const red=Math.min(1,tint?.r??1),green=Math.min(1,tint?.g??1),blue=Math.min(1,tint?.b??1);
    const n=index?.count??v.length/3;
    for(let i=0;i+2<n;i+=3){
      const section=sections[face++],{vertices:out,colors}=parts[section];
      let at=offsets[section];
      for(let j=i;j<i+3;j++){
        const k=index?index.getX(j):j,a=k*3;
        // The split planes expose bright alloy bordered by a narrow band
        // of scorched paint. Shade in aircraft space so adjoining triangles
        // agree even on the mirrored wing and after the fragments rotate.
        const x=Math.abs(v[a]),z=v[a+2];
        const cut=Math.min(Math.abs(tail-z),Math.abs(z-nose));
        const d=(section===1 || section===2 ? cut :
          Math.min(cut,Math.abs(x-root),Math.abs(x-wing)))*edgeScale;
        const bare=Math.max(0,1-d);
        const keep=retention[section]*Math.min(1,d*.32);
        colors[at]=11+bare*100+keep*(paint?Math.min(1,red*paint.getX(k)):red);
        colors[at+1]=7+bare*106+keep*(paint?Math.min(1,green*paint.getY(k)):green);
        colors[at+2]=5+bare*112+keep*(paint?Math.min(1,blue*paint.getZ(k)):blue);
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
    vertexColors:true,metalness:.46,roughness:.65,side:DoubleSide,flatShading:true
  });
  private readonly up=new Vector3();
  private readonly inverse=new Quaternion();
  private center?:Vector3;

  /** Live centre-section position for the local camera. */
  get centerPiece():Vector3|undefined{return this.center;}

  constructor(scene:Scene,source:Object3D,origin:Vector3,rotation:Quaternion,velocity:Vector3){
    const parts=split(source);
    for(let i=0;i<parts.length;i++){
      const {vertices,colors}=parts[i];
      if(!vertices.length)continue;
      const geo=new BufferGeometry();
      geo.setAttribute('position',new BufferAttribute(vertices,3));
      geo.setAttribute('color',new BufferAttribute(colors,3,true));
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
      if(i===0)this.center=mesh.position;
      mesh.quaternion.copy(rotation);
      const sign=i%2===0?1:-1;
      const kick=center.clone().normalize().multiplyScalar(i===0?1:7+i*.9).applyQuaternion(rotation);
      kick.addScaledVector(velocity,.24).clampLength(0,36);
      kick.y=Math.max(kick.y,0)+(i===0?3:6+i*1.35);
      const spin=new Vector3(.4+i*.37,sign*(.32+i*.19),sign*(.6+i*.46));
      this.pieces.push({mesh,velocity:kick,spin,extent,resting:false,contacted:false,submerged:false});
      scene.add(mesh);
    }
  }

  update(dt:number,surface:(x:number,z:number)=>number,water=false,
    onContact?:(position:Vector3,velocity:Vector3,water:boolean)=>void){
    const elapsed=Math.min(dt,.25);
    const count=Math.ceil(elapsed*60);
    if(count<=0)return;
    const h=elapsed/count;
    const waterDrag=Math.exp(-3.8*h),skidDrag=Math.exp(-.85*h),spinDrag=Math.exp(-4*h);
    for(const part of this.pieces){
      const {mesh,velocity:v,spin,extent}=part;
      const p=mesh.position;
      for(let i=0;i<count && !part.resting;i++){
        if(part.submerged){
          // The wake quickly arrests the throw. The wreck settles through
          // the surface instead of riding every subsequent wave crest.
          v.x*=waterDrag;
          v.z*=waterDrag;
          v.y=-1.4+(v.y+1.4)*waterDrag;
          spin.multiplyScalar(waterDrag);
        }else{
          v.multiplyScalar(1-.54*h);
          v.y-=9.81*h;
        }
        p.addScaledVector(v,h);
        mesh.rotateX(spin.x*h).rotateY(spin.y*h).rotateZ(spin.z*h);
        if(part.submerged)continue;
        // Project the rotating part's half extents onto vertical. A
        // banking wing should strike tip first instead of at its pivot.
        const up=this.up.set(0,1,0).applyQuaternion(this.inverse.copy(mesh.quaternion).invert());
        const bottom=Math.abs(up.x)*extent.x+Math.abs(up.y)*extent.y+Math.abs(up.z)*extent.z;
        const floor=surface(p.x,p.z);
        const contact=floor+bottom*.72;
        if(p.y>=contact)continue;
        p.y=contact;
        if(v.y>=0)continue;
        if(!part.contacted){
          part.contacted=true;
          onContact?.(new Vector3(p.x,floor,p.z),v.clone(),water);
        }
        if(water){
          part.submerged=true;
          v.x*=.42;
          v.z*=.42;
          v.y=Math.max(-5,Math.min(-1.4,v.y*.26));
          spin.multiplyScalar(.32);
          continue;
        }
        // A hard strike sheds some momentum once. During a skid use
        // time-based friction rather than a fixed impulse every frame.
        const hard=v.y < -3;
        const speed=Math.hypot(v.x,v.z);
        const drag=hard?.78:Math.max(0,skidDrag-4.5*h/Math.max(.001,speed));
        v.x*=drag;
        v.z*=drag;
        v.y=hard?-v.y*.18:0;
        spin.multiplyScalar(hard?.46:spinDrag);
        part.resting=!hard && v.lengthSq()<.04 && spin.lengthSq()<.04;
      }
    }
  }

  dispose(){
    for(const {mesh} of this.pieces){
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.pieces.length=0;
    this.center=undefined;
    this.scorch.dispose();
  }
}
