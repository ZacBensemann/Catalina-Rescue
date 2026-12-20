import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {LoadoutConfig} from '../types';

// Station along the hull, half-beam, sill, crown and inner deck, in local metres.
const stations = [
  [-6.36,.87,1.17,1.56,1.56],
  [-5.53,1.04,1.20,2.27,1.62],
  [-4.33,1.12,1.22,2.32,1.71],
  [-3.51,1.09,1.24,2.20,1.73],
  [-3.03,.90,1.25,1.69,1.69],
];

// Cross sections run from port to starboard. The same points also anchor
// each frame so the windscreen stays seated against the tapered roof.
function shell(rows:T.Vector3[][]) {
  const columns=rows[0].length;
  const indices:number[]=[];
  for(let j=1;j<rows.length;j++) for(let i=1;i<columns;i++){
    const p=(j-1)*columns+i-1;
    indices.push(p,p+columns,p+1,p+1,p+columns,p+columns+1);
  }
  const geometry=new T.BufferGeometry().setFromPoints(rows.flat());
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Chase-only hardware. Two batches, both hidden with the rest of the hull in FPV. */
export function addCatalinaCanopy(parent:T.Group,glass:T.Material,turret:LoadoutConfig['turret'],paint=0x8395a1) {
  const opaque:T.BufferGeometry[]=[];
  const dark=0x17232a, steel=0x76858a, rubber=0x101921, bronze=0x89613f;
  const up=new T.Vector3(0,1,0);
  function add(g:T.BufferGeometry,tint:number) {
    g.deleteAttribute('uv');
    const color=new T.Color(tint), values=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<values.length;i+=3)color.toArray(values,i);
    g.setAttribute('color',new T.BufferAttribute(values,3));
    opaque.push(g);
  }
  function strut(a:T.Vector3,b:T.Vector3,r:number,tint:number) {
    const direction=b.clone().sub(a);
    const length=direction.length();
    const q=new T.Quaternion().setFromUnitVectors(up,direction.normalize());
    const middle=a.clone().lerp(b,.5);
    add(new T.CylinderGeometry(r,r,length+r*.42,6)
      .applyQuaternion(q).translate(middle.x,middle.y,middle.z),tint);
  }
  const arch=[[-1,0],[-.96,.54],[-.78,.85],[-.46,.98],[0,1],
              [.46,.98],[.78,.85],[.96,.54],[1,0]];
  const panes=stations.map(([z,w,y,h])=>arch.map(([x,v])=>new T.Vector3(x*w,y+(h-y)*v,z)));
  for(let j=0;j<panes.length;j++){
    const row=panes[j];
    for(let i=1;i<row.length;i++)strut(row[i-1],row[i],.033,paint);
    if(j===0)continue;
    for(const i of [0,2,4,6,8])strut(panes[j-1][i],row[i],(i===0||i===8) ? .043 : .023,paint);
  }
  // The solid flying-boat hull runs beneath the glass. A dark coaming just
  // above its curved skin provides contrast for the two headset silhouettes.
  const liner=stations.map(([z,w,y,,deck],i)=>i===0 || i===stations.length-1 ? panes[i] :
    arch.map(([x])=>new T.Vector3(w*x,y+(deck-y)*(1-x*x),z)));
  add(shell(liner),dark);
  for(const x of [-.39,.39]){
    add(new T.SphereGeometry(.23,10,6).scale(1,.68,.72).translate(x,1.707,-4.80),0x474532);
    add(new T.SphereGeometry(.17,12,8).scale(.95,1.13,1).translate(x,1.956,-4.81),bronze);
    add(new T.BoxGeometry(.27,.062,.064).translate(x,1.978,-4.955),rubber);
    for(const sign of [-1,1]){
      add(new T.CylinderGeometry(.075,.075,.044,10).rotateZ(Math.PI/2)
        .translate(x+sign*.15,1.949,-4.80),rubber);
    }
    add(new T.TorusGeometry(.159,.018,5,12,Math.PI).scale(1,1.25,1)
      .translate(x,1.95,-4.8),rubber);
  }

  // Glazed bow cupola around a recessed dark cradle. The existing muzzle
  // centres, weapon lengths and diameters stay on their original axes.
  const dome=new T.SphereGeometry(.89,24,12).translate(0,.74,-8.92);
  add(new T.SphereGeometry(.85,18,10).scale(1,.78,1).translate(0,.74,-8.92),dark);
  add(new T.TorusGeometry(.89,.035,6,24).translate(0,.74,-8.92),paint);
  add(new T.TorusGeometry(.764,.038,6,24).rotateX(Math.PI/2).translate(0,1.20,-8.92),paint);
  add(new T.TorusGeometry(.89,.024,6,16,Math.PI).rotateY(Math.PI/2).translate(0,.74,-8.92),steel);
  add(new T.BoxGeometry(.69,.39,.24).translate(0,.64,-9.74),dark);
  const length=turret==='flak'?1.95:turret==='autocannon'?2.55:1.75;
  const radius=turret==='flak' ? .13 : .065, muzzle=-9.85-length/2;
  for(const x of [-.15,.15]){
    const barrel=(r:number,z:number,depth:number,color:number)=>
      add(new T.CylinderGeometry(r,r,depth,12).rotateX(Math.PI/2).translate(x,.64,z),color);
    barrel(radius,-9.84,length-.02,rubber);
    barrel(.148,-9.89,.12,steel);
    barrel(radius+.011,-9.963,.042,dark);
    barrel(radius+.014,muzzle+.078,.15,0x384146);
    barrel(radius*.73,muzzle+.003,.006,0x040608);
  }
  const frame=new T.Mesh(mergeGeometries(opaque),new T.MeshStandardMaterial({
    vertexColors:true,roughness:.57,metalness:.29,
  }));
  frame.name='Catalina canopy frame and bow mount';
  dome.deleteAttribute('uv');
  const glazing=new T.Mesh(mergeGeometries([shell(panes),dome]),glass);
  glazing.name='Catalina cockpit and bow glazing';
  parent.add(frame,glazing);
}
