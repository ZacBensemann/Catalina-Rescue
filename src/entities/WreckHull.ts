import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A grounded stern and a twisted foredeck, baked into one opaque draw.
export function wreckHull():THREE.Group {
  const root=new THREE.Group();
  const parts:THREE.BufferGeometry[]=[];
  const soot=0x232529, rust=0x864b35, steel=0x465059, edge=0x82766b;
  function plate(x:number,y:number,z:number,w:number,h:number,l:number,
                 paint:number,roll=0,pitch=0,yaw=0){
    const g=new THREE.BoxGeometry(w,h,l);
    g.rotateZ(roll).rotateX(pitch).rotateY(yaw).translate(x,y,z);
    const tint=new THREE.Color(paint);
    const colors=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)tint.toArray(colors,i);
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    parts.push(g);
  }

  plate(0,-.65,7,6.6,3.4,16,steel);
  plate(0,1.07,7,6.4,.15,15.9,soot);
  plate(0,-.15,-8.6,6.3,3.4,5.6,steel,-.09,.06);
  for(const side of [-1,1]){
    // A torn midsection leaves the frames open to the sea.
    plate(side*2.9,-.36,-3.4,.32,.5,6,rust);
    for(let i=0;i<5;i++){
      const z=-1.35-i;
      plate(side*2.96,.36,z,.23,1.9+.65*Math.sin(i*4+side),.25,edge,.27*Math.sin(i));
      plate(side*3.13,.62,z,.11,1.55,.79,i%2?soot:rust,side*.42,i*.14);
    }
    plate(side*1.6,.05,-13.26,.29,3.4,5.1,steel,0,0,side*.66);
    plate(side*3.31,.73,7,.08,.23,15.9,rust);
    plate(side*3.09,1.63,10,.08,.08,8,edge,0,.08);
    for(let z=6;z<15;z+=2)plate(side*3.09,1.38,z,.09,.91,.09,edge);
    plate(side*2.2,1.42,13,.5,.54,.5,soot);
  }
  for(let i=0;i<5;i++)plate(0,1.57,-11.7-i*.75,5.7-i*1.22,.22,.79,soot);
  // Slumped twin mount still points over the bow.
  plate(0,2,-8.3,2.8,1.1,2.5,0x762f25,-.14);
  for(const x of [-.35,.35])plate(x,2.42,-10.5,.18,.18,3.6,soot,0,-.12,.29);
  plate(0,2.16,2.2,4.3,2.2,5.6,soot);
  for(const x of [-2,-.72,.72,2])plate(x,3.7,-.49,.16,1.1,.16,steel,.16);
  for(const z of [1,2.6,4.7])plate(-2,3.7,z,.18,1.14,.18,rust);
  plate(0,4.2,2,4.7,.23,5.8,steel,-.14,.045);
  plate(.75,5.38,2.8,.32,3.5,.32,soot,-.52,.13);
  plate(1.22,6.06,2.9,3.6,.14,.16,edge,-.52);
  for(let i=0;i<6;i++)plate(Math.sin(i*4)*1.75,1.34,6+i,.9,.25,2.1,i%2?rust:steel,.25,i*.12,i);

  const mesh=new THREE.Mesh(mergeGeometries(parts),
    new THREE.MeshStandardMaterial({vertexColors:true,metalness:.28,roughness:.84}));
  mesh.rotation.set(.074,0,-.29);
  mesh.receiveShadow=true;
  root.add(mesh);
  return root;
}
