import {BufferGeometry, Float32BufferAttribute, type Color} from 'three';

// The runway rows interleave left and right, so a repeating colour sequence
// would paint stripes down each side. Vary hue and value without drawing
// from the placement generator or changing any instance transform.
const greens=[0x45643b,0x375b40,0x3e6044,0x4b683c,0x566f3e,0x365646,0x446b48,0x496536];

export function tasmanTreeColor(index:number,out:Color):Color {
  let bits=Math.imul(index+1,0x9e3779b1);
  bits=Math.imul(bits^(bits>>>16),0x85ebca6b);
  return out.setHex(greens[bits>>>29]).multiplyScalar(.88+((bits>>>8)&255)*.001);
}

// [skirt height, longest branch, crown height, light, number of branch tips]
const tiers=[
  [3.05,4.05,8.15,.78,8],
  [5.62,3.63,10.48,.93,8],
  [8.13,2.52,12,1.12,7],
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
  for(const [layer,[y,r,top,light,count]] of tiers.entries()){
    // Rotate the breaks in the foliage between tiers. Instance yaw exposes
    // different sides of the asymmetric crown along a shelterbelt.
    const phase=layer*2.4+rand()*.38;
    const dx=(rand()-.5)*.58, dz=(rand()-.5)*.58;
    const apex=positions.length/3;
    positions.push(dx,top,dz,dx*.4,y-.56,dz*.4);
    colors.push(light*1.19,light*1.16,light, light*.31,light*.39,light*.43);
    for(let j=0;j<count;j++){
      const v=rand();
      const a=phase+tau*(j+(v-.5)*.21)/count;
      // Long drooping tips alternating with shorter, higher recesses leave
      // distinct branch silhouettes even when the tree is only a few pixels tall.
      const tip=j%2===0;
      const radius=r*((tip?.88:.61)+v*.12);
      const height=y+r*((tip?-.16:.14)+.21*v);
      const brightness=light*((tip?.86:.58)+.22*v);
      positions.push(dx*.4+radius*Math.sin(a),height,dz*.4+radius*Math.cos(a));
      colors.push(brightness*(tip?1.1:.88),brightness,brightness*(tip?.81:1.04));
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
