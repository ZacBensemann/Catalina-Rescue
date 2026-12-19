import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {FormationPlane,type Fracture} from './FormationPlane.ts';

// Reuse the actual broken airframe. Only the two private fracture geometries
// are bent and baked. The flying aircraft's shared rotors and paint stay intact.
function salvage(section:Fracture){
  const plane=new FormationPlane(section);
  const hull=(plane.root.children[0] as T.Mesh).geometry;
  const fragment=plane.debris!.geometry;
  const tail=section===2,side=tail?1:section;
  const parts=[hull,fragment];
  const soot=new T.Color(0x242225),hot=new T.Color(0x824727);
  const tint=new T.Color();
  for(const g of parts){
    const {position:p,color:c}=g.attributes;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const noise=Math.sin(x*7+y*4+z*11);
      const burn=g===fragment ? .56 : Math.max(0,1-Math.hypot(x-side*4,z+3)/6);
      tint.fromBufferAttribute(c,i).multiplyScalar(.52+.13*noise)
        .lerp(soot,Math.min(1,.18+.87*burn));
      if(burn>.55 && noise>.87)tint.lerp(hot,.42);
      c.setXYZ(i,tint.r,tint.g,tint.b);
      if(g===fragment)continue;
      // Crushed keel, buckled nose and a collapsed pylon on the burnt side.
      const nose=Math.max(0,-z-5);
      const fold=Math.max(0,Math.min(1,(y-1.3)/1.4));
      const sag=.67+.105*x*side+Math.max(0,Math.abs(x)-7)*.25;
      p.setXYZ(i,x+side*.066*nose*nose,
        .37+y*.83-fold*sag-.085*nose*nose+.08*noise,
        z+.12*nose*nose+burn*.17*noise);
    }
    g.computeVertexNormals();
  }
  if(tail)fragment.rotateZ(-.38).rotateX(.65).rotateY(-.6).translate(2,.52,11);
  else fragment.rotateZ(-side*.14).rotateY(side*.51).translate(side*10,.34,3.5);

  function spar(x:number,y:number,z:number,w:number,h:number,d:number,roll:number,pitch:number,color:number){
    const g=new T.BoxGeometry(w,h,d).rotateZ(roll).rotateX(pitch).translate(x,y,z);
    g.deleteAttribute('uv');
    const colors=new Float32Array(g.attributes.position.count*3);
    tint.setHex(color);
    for(let i=0;i<colors.length;i+=3)tint.toArray(colors,i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    parts.push(g);
  }
  // Ripped aluminium ribs and the last bent prop blade on the high nacelle.
  for(let i=0;i<5;i++){
    const skew=Math.sin(i*4);
    const paint=i%2?0x997055:0x9da3a1;
    if(tail)spar((i-2)*.21,1.56,9,.09,.12,1.6,0,.35*skew,paint);
    else spar(side*6.91,1.76,-2.65+i*.78,1.55,.12,.16,skew*.45,0,paint);
  }
  spar(-side*4.43,3.43,-4.47,.24,1.7,.095,side*.72,-.17,0x393b39);
  spar(-side*3.48,2.34,-4.44,.22,1.12,.095,side*.74,.25,0x22242a);
  const geometry=mergeGeometries(parts);
  plane.disposeFracture();
  for(let i=2;i<parts.length;i++)parts[i].dispose();
  geometry.computeBoundingSphere();
  return geometry;
}

// Keep at most three CPU templates so successive kills don't rebuild lathed
// sections mid-flight. Every visible site owns its own disposable GPU buffers.
const templates=new Map<Fracture,T.BufferGeometry>();
export function createCatalinaWreck(section:number):T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>{
  const cut=section===2?2:section===1?1:-1;
  let geometry=templates.get(cut);
  if(!geometry){
    geometry=salvage(cut);
    templates.set(cut,geometry);
  }
  return new T.Mesh(geometry.clone(),new T.MeshStandardMaterial({
    vertexColors:true,roughness:.89,metalness:.18
  }));
}
