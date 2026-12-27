import {BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D} from 'three';

// The runway rows interleave left and right, so a repeating colour sequence
// would paint stripes down each side. Vary hue and value without drawing
// from the placement generator or changing any instance transform.
// Cool blue-green mature trees, deep conifers and warmer new growth.
const greens=[0x39663d,0x285d43,0x457639,0x526e32,0x648443,0x30574c,0x35724b,0x506d40];

export function tasmanTreeColor(index:number,out:Color):Color {
  let bits=Math.imul(index+1,0x9e3779b1);
  bits=Math.imul(bits^(bits>>>16),0x85ebca6b);
  return out.setHex(greens[bits>>>29]).multiplyScalar(.88+((bits>>>8)&255)*.001);
}

// Two opposing boughs support the upright leader. The offset crests remain
// visible beside it from overhead, where concentric skirts look like rings.
// [height, lateral offset, radius, crest, light, rim vertices]
const crowns=[
  [3.25,1.16,3.27,8.6,.85,8],
  [4.36,-1.38,3.11,9.55,.99,8],
  [6.95,.12,2.86,12,1.14,7],
] as const;

/** A closed skirt above and below each whorl. All 8,000 instances share
 * 35 vertices and 52 triangles. Preserve the previous 35 seeded samples so
 * every following tree, obstacle and clump of grass stays in place. */
export function tasmanPine(rand:()=>number):BufferGeometry {
  const positions:number[]=[],colors:number[]=[],faces:number[]=[];
  const tau=Math.PI*2;
  // A short tapered trunk. Warm vertex multipliers offset the needle tint.
  for(let i=0;i<3;i++){
    const a=tau*i/3, radius=.36+rand()*.08;
    const x=radius*Math.sin(a),z=radius*Math.cos(a);
    positions.push(x,-.5,z,x*.72,3.7,z*.72);
    colors.push(.68,.21,.19, .46,.14,.13);
    const k=2*i,next=(k+2)%6;
    faces.push(k,next,k+1,k+1,next,next+1);
  }
  for(const [layer,[y,offset,r,top,light,count]] of crowns.entries()){
    const phase=layer*2.12+rand()*.43;
    const dx=offset*1.24+(rand()-.5)*.43, dz=(rand()-.5)*.78;
    const apex=positions.length/3;
    positions.push(dx,top,dz,offset*.76,y-.65,dz*.5);
    colors.push(light*1.55,light*1.36,light*.84, light*.19,light*.29,light*.34);
    for(let j=0;j<count;j++){
      const v=rand();
      const a=phase+tau*(j+(v-.5)*.36)/count;
      // Broaden across the fork and leave cool shaded notches where branches meet.
      const tip=j%2===0;
      const radius=r*((tip?.84:.69)+v*.16);
      const height=y+r*((tip?-.28:.18)+.29*v);
      const brightness=light*((tip?.86:.35)+.26*v);
      const x=offset+radius*Math.sin(a),z=radius*Math.cos(a)*(layer===2?1:1.18);
      positions.push(x,height,z);
      colors.push(brightness*(tip?1.17:.71),brightness,brightness*(tip?.72:1.22));
      const k=apex+2+j,next=apex+2+(j+1)%count;
      faces.push(apex,k,next,apex+1,next,k);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

// A low, asymmetric crown with a broken ridgeline. The underside sinks into
// the slope. The light leeward tips and shaded skirt share one vertex palette.
function scrubCrown(){
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([
    -.18,.26,1, .89,.47,.55, .96,.19,-.56, .13,.36,-1, -.83,.45,-.64, -1,.29,.38,
    .19,1,.38, -.15,.86,-.43, 0,-.86,0
  ],3));
  geometry.setAttribute('color',new Float32BufferAttribute([
    .38,.56,.37, .69,.78,.58, .3,.48,.44, .5,.61,.38, .76,.81,.48, .39,.6,.52,
    1.58,1.3,.78, 1.2,1.08,.87, .14,.27,.32
  ],3));
  const faces=[0,1,6,1,2,6,2,7,6,2,3,7,3,4,7,4,5,7,5,6,7,5,0,6];
  for(let i=0;i<6;i++)faces.push(8,(i+1)%6,i);
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

type Height=(x:number,z:number)=>number|null;
type Strip=(x:number,z:number)=>{cross:number,along:number};

// Only low ground cover. Keep all trunks, home sites, traffic routes and
// collision volumes on the original placement stream. No per-frame CPU work.
export function tasmanGroves(trees:InstancedMesh,hedges:[number,number,number][],
  height:Height,strip:Strip){
  const mesh=new InstancedMesh(scrubCrown(),new MeshStandardMaterial({
    vertexColors:true,roughness:1
  }),4096);
  mesh.name='Motueka hedges and scrub';
  let seed=61453,n=0;
  const random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const dummy=new Object3D(),color=new Color();
  function shrub(x:number,z:number,w:number,h:number,d:number,angle:number,tint:number){
    if(n>=mesh.instanceMatrix.count)return;
    const {cross,along}=strip(x,z);
    if(Math.abs(cross)<166 && Math.abs(along)<926)return;
    if(x>560 && x<2640 && z> -3420 && z<620)return;
    const y=height(x,z);
    if(y===null || y<2.5)return;
    // Reject banks steep enough to expose the roots on the downhill side.
    const r=Math.max(w,d);
    for(const a of [-r,r])for(const b of [-r,r]){
      const ground=height(x+a,z+b);
      if(ground===null || ground<2 || Math.abs(ground-y)>h*.7)return;
    }
    dummy.position.set(x,y-.12,z);
    dummy.rotation.y=angle;
    dummy.scale.set(w,h,d);
    dummy.updateMatrix();
    mesh.setColorAt(n,color.setHex(tint).multiplyScalar(.78+random()*.45));
    mesh.setMatrixAt(n++,dummy.matrix);
  }
  // Stagger the low second row beside the airfield windbreaks. Leave gaps
  // between groups so the lower tree trunks still show through on approach.
  const points=trees.instanceMatrix.array;
  for(let i=0;i<trees.count;i++){
    const k=16*i,x=points[k+12],z=points[k+14];
    const {cross,along}=strip(x,z);
    if(Math.abs(cross)<177 && Math.abs(along)<515){
      const warm=Math.sin(along*.061+Math.sign(cross))>.08;
      for(let j=0;j<3;j++){
        if(random()<.21)continue;
        shrub(x+random()*7-3.5,z+random()*7-3.5,1.6+random(),1.3+random()*1.6,
          2+random()*1.65,random()*Math.PI,warm?0x708944:0x436e43);
      }
    }
  }
  // Match the existing orchard edges and skip the two north-south road
  // corridors outside this valley. The paint pass already splits at gates.
  for(const [x,start,end] of hedges){
    if(x< -1000 || x>550)continue;
    const hue=random()<.5?0x5a7432:0x41663d;
    const tall=1.6+random()*.95;
    for(let z=Math.max(-1350,start)+4.5;z<Math.min(1350,end)-4.5;z+=4.4+random()*2){
      if(random()<.055)continue;
      shrub(x+1+random(),z,1.73+random(),tall*(.68+random()*.48),
        3.15+random()*1.1,random()*.32-.16,hue);
    }
  }
  // Fill wooded slopes in irregular drifts around mature trees. Leave the
  // low alluvial farms open and vary the density with the local relief.
  for(let i=0;i<trees.count;i++){
    const k=16*i,x=points[k+12],z=points[k+14],y=points[k+13];
    if(y<48 || y>920 || Math.sin(x*.017)+Math.cos(z*.022)<-.4)continue;
    const hue=random()<.52?0x355f42:0x4f733e;
    for(let j=0;j<4;j++){
      const a=random()*Math.PI*2,r=2+random()*6;
      shrub(x+r*Math.sin(a),z+r*Math.cos(a),2+random()*2,1.7+random()*1.3,
        2.6+random()*2.1,a,hue);
    }
  }
  mesh.count=n;
  return mesh;
}
