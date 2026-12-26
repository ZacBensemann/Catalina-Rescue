import {BufferGeometry, Float32BufferAttribute, type Color} from 'three';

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
  [3.45,1.15,2.96,8.3,.85,8],
  [4.52,-1.35,2.74,9.55,.99,8],
  [7.23,.12,2.63,12,1.14,7],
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
      const radius=r*((tip?.84:.57)+v*.16);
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
