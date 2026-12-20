import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {blisterLength,blisterMuzzle,blisterPivot} from '../game/BlisterAim.ts';

// Each cell is an unrolled rectangle surrounding an octagonal vent. Wrap
// onto the shroud so the near-camera holes reveal the black barrel within.
function jacket() {
  const xyz:number[]=[], normals:number[]=[], indices:number[]=[];
  const outer=[[-1,-1],[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0]];
  const around=6, rows=6, step=.098, radius=.041;
  for(let row=0;row<rows;row++)for(let col=0;col<around;col++){
    const first=xyz.length/3;
    for(const inset of [false,true])for(const [u,v] of outer){
      const arc=inset ? .315/Math.hypot(u,v) : .5;
      const x=-.213-(row+.5)*step+u*arc*step;
      const angle=(col+v*arc)*2*Math.PI/around;
      xyz.push(x,radius*Math.cos(angle),radius*Math.sin(angle));
      normals.push(0,Math.cos(angle),Math.sin(angle));
    }
    for(let k=0;k<8;k++){
      const a=first+k,b=first+(k+1)%8;
      indices.push(a,a+8,b,b,a+8,b+8);
    }
  }
  const result=new T.BufferGeometry();
  result.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  result.setIndex(indices);
  result.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  return result;
}

/** The starboard station has a fixed cradle and one moving barrel batch.
 * Port remains one static batch. Parent is the bubble centred on the waist. */
export function createBlisterGuns(side:number){
  const parts:T.BufferGeometry[]=[];
  const iron=0x323b41, blue=0x48565e, rim=0x869398, black=0x080d10;
  function add(g:T.BufferGeometry,hex:number){
    const color=new T.Color(hex),rgb=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3)color.toArray(rgb,i);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    g.deleteAttribute('uv');
    parts.push(g);
  }
  // Model both barrels along +X, with the shared muzzle midpoint at zero.
  // The receiver, pintle and cross-pin sit behind the gunner's camera.
  add(new T.BoxGeometry(.28,.18,.43).translate(-1.24,-.085,0),iron);
  add(new T.BoxGeometry(.18,.21,.19).translate(-1.23,-.24,0),blue);
  add(new T.CylinderGeometry(.065,.065,.49,12).rotateX(Math.PI/2)
    .translate(-1.225,-.068,0),rim);
  for(const sign of [-1,1]){
    const z=sign*.14;
    add(new T.CylinderGeometry(.046,.046,.02,6).rotateX(Math.PI/2)
      .translate(-1.225,-.068,sign*.25),iron);
    add(new T.BoxGeometry(.54,.153,.145).translate(-1.29,.018,z),blue);
    add(new T.BoxGeometry(.42,.027,.156).translate(-1.3,.103,z),iron);
    add(new T.BoxGeometry(.138,.021,.121).translate(-1.142,.125,z),rim);
  }
  // Suspended yoke. Keep the axle below the eye, clear of the near plane
  // on a steep upward shot. The hinge follows the simulation pivot.
  add(new T.BoxGeometry(.39,.08,.11).translate(-1.03,-.09,0),iron);
  add(new T.CylinderGeometry(.046,.061,.125,10).translate(-blisterLength,-.063,0),blue);
  const base=side>0 ? mergeGeometries(parts) : null;
  if(base)parts.length=0;
  add(new T.CylinderGeometry(.033,.033,.28,10).rotateX(Math.PI/2)
    .translate(-blisterLength,0,0),iron);
  const sleeve=jacket();
  for(const sign of [-1,1]){
    const z=sign*.14;
    function tube(start:number,end:number,r:number,color:number,open=false){
      add(new T.CylinderGeometry(r,r,end-start,10,1,open).rotateZ(-Math.PI/2)
        .translate((start+end)/2,0,z),color);
    }
    tube(-.903,-.807,.057,iron);
    tube(-.825,-.798,.062,rim);
    tube(-.81,-.201,.034,black,true);
    add((sign<0?sleeve.clone():sleeve).translate(0,0,z),blue);
    tube(-.224,-.204,.047,rim);
    tube(-.205,-.056,.032,iron,true);
    tube(-.162,-.149,.034,rim);
    // Rolled muzzle lip and recessed bore; no bright solid end cap.
    const profile=[[.032,-.078],[.043,-.071],[.043,-.006],[.037,0],[.018,0],
      [.015,-.004],[.015,-.027]].map(([r,x])=>new T.Vector2(r,x));
    add(new T.LatheGeometry(profile,10).rotateZ(-Math.PI/2).translate(0,0,z),blue);
    tube(-.05,-.025,.016,black);
    tube(-.068,-.056,.044,rim);
  }
  const guns=mergeGeometries(parts);
  const mesh=new T.Mesh(base??guns,new T.MeshStandardMaterial({
    vertexColors:true,metalness:.43,roughness:.51,
  }));
  mesh.name=side>0?'Starboard waist guns':'Port waist guns';
  const bubble=new T.Vector3(side*1.44,.46,2.75);
  const parked=blisterMuzzle(side,new T.Vector3()).sub(bubble);
  // Retain the original slightly raised, nose-down external silhouette.
  parked.y=.49-bubble.y;
  mesh.position.copy(parked);
  mesh.rotation.set(0,side>0?0:Math.PI,-.14,'YXZ');
  const barrels=base ? new T.Mesh(guns.translate(blisterLength,0,0),mesh.material) : null;
  const pivot=blisterPivot(side,new T.Vector3()).sub(bubble);
  if(barrels){
    barrels.position.x=-blisterLength;
    mesh.add(barrels);
  }
  let deployed=false;
  // Direction is the airframe-local unit bore vector, before dispersion.
  // No second smoothing pass: use the identical aim pose as fire and lead.
  function setAim(direction:T.Vector3|null){
    if(!barrels)return;
    if(!direction){
      if(!deployed)return;
      deployed=false;
      mesh.position.copy(parked);
      mesh.rotation.z=-.14;
      barrels.rotation.set(0,0,0);
      return;
    }
    if(!deployed){
      deployed=true;
      mesh.position.copy(pivot);
      mesh.position.x+=blisterLength;
      mesh.rotation.z=0;
    }
    barrels.rotation.set(0,Math.atan2(-direction.z,direction.x),
      Math.atan2(direction.y,Math.hypot(direction.x,direction.z)),'YXZ');
  }
  return Object.assign(mesh,{setAim});
}
