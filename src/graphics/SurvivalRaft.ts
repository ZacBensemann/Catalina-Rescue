import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Point=[number,number,number];

// Origin at the seated pilot's chest, 46 cm above the water surface.
function build(){
  const parts:T.BufferGeometry[]=[];
  const tint=new T.Color();
  function add(g:T.BufferGeometry,hex:number){
    g.deleteAttribute('uv');
    const p=g.attributes.position,colors=new Float32Array(p.count*3);
    tint.setHex(hex);
    for(let i=0;i<p.count;i++){
      // Darken the wet fabric near the waterline and the recessed footwell.
      const light=.6+.4*T.MathUtils.smoothstep(p.getY(i),-.47,-.08);
      colors[3*i]=tint.r*light;
      colors[3*i+1]=tint.g*light;
      colors[3*i+2]=tint.b*light;
    }
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    parts.push(g);
  }
  function box(hex:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0){
    add(new T.BoxGeometry(w,h,d).rotateZ(roll).translate(x,y,z),hex);
  }
  function oval(hex:number,x:number,y:number,z:number,w:number,h:number,d:number){
    add(new T.SphereGeometry(1,8,5).scale(w,h,d).translate(x,y,z),hex);
  }
  function rod(hex:number,a:Point,b:Point,r:number,end=r){
    const from=new T.Vector3(...a),to=new T.Vector3(...b),axis=to.clone().sub(from);
    const g=new T.CylinderGeometry(end,r,axis.length(),7);
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize());
    const middle=from.lerp(to,.5);
    add(g.applyQuaternion(q).translate(middle.x,middle.y,middle.z),hex);
  }
  const rubber=0x292d2d,ivory=0xfff3ce,yellow=0xffc20e,orange=0xff5910;
  const olive=0x526043,leather=0x3d281e,wood=0xd89344;
  oval(0x5c5139,0,-.39,-.29,.75,.095,1.02);
  for(let i=-2;i<=2;i++)box(0x8f7946,0,-.305,-.27+i*.23,.96,.053,.21);

  // Lift straps with small retroreflective panels over the yellow tube.
  function ring(radius:number,arc:number,segments:number,angle:number,hex:number){
    const g=new T.TorusGeometry(.74,radius,8,segments,arc);
    g.rotateZ(angle-arc/2).rotateX(Math.PI/2).scale(1,1,1.31).translate(0,-.29,-.29);
    add(g,hex);
  }
  ring(.21,Math.PI*2,40,0,yellow);
  const line:T.Vector3[]=[];
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    ring(.215,.15,2,a,rubber);
    ring(.219,.087,1,a,ivory);
    for(let j=0;j<4;j++){
      const f=a+j*Math.PI/16;
      line.push(new T.Vector3(.971*Math.cos(f),-.18-.122*Math.sin(j*Math.PI/4),1.275*Math.sin(f)-.29));
    }
  }
  add(new T.TubeGeometry(new T.CatmullRomCurve3(line,true),48,.015,4,true),ivory);
  // Rescue kit and strapped wooden paddle.
  box(0xb62613,.406,-.172,-.49,.218,.24,.36);
  box(orange,.406,-.052,-.49,.227,.043,.37);
  box(ivory,.406,-.029,-.49,.135,.006,.042);
  box(ivory,.406,-.029,-.49,.042,.006,.165);
  rod(wood,[-.64,-.029,.42],[-.64,-.029,-.875],.024);
  rod(leather,[-.717,-.029,.42],[-.563,-.029,.42],.031);
  oval(wood,-.64,-.029,-.976,.108,.027,.276);
  box(orange,-.64,-.029,-1.121,.157,.048,.062);
  for(const z of [.12,-.65])box(rubber,-.64,-.075,z,.12,.163,.048);

  // Bent knees, laced boots and an inflated split-front life vest. The
  // pilot braces one hand on the paddle and signals with the other.
  oval(olive,0,.001,.01,.247,.345,.17);
  oval(orange,0,.268,.045,.28,.101,.194);
  for(const s of [-1,1]){
    rod(olive,[s*.115,-.19,0],[s*.136,-.053,-.355],.128,.106);
    rod(olive,[s*.136,-.053,-.355],[s*.156,-.214,-.714],.104,.08);
    oval(leather,s*.156,-.144,-.764,.093,.154,.111);
    box(rubber,s*.156,-.14,-.85,.162,.232,.035);
    oval(orange,s*.123,.105,-.123,.116,.233,.106);
    box(yellow,s*.124,.122,-.221,.119,.216,.022);
    box(ivory,s*.124,.185,-.234,.123,.042,.014);
    box(0x233034,s*.116,.045,-.221,.228,.044,.026);
  }
  box(0x98b1af,0,.045,-.242,.071,.059,.024);
  rod(olive,[-.218,.223,0],[-.399,.034,-.079],.09,.078);
  rod(olive,[-.399,.034,-.079],[-.599,.008,-.199],.078,.064);
  oval(leather,-.635,.003,-.207,.072,.066,.091);
  rod(olive,[.211,.237,0],[.353,.435,.022],.096,.079);
  rod(olive,[.353,.435,.022],[.4,.661,-.044],.08,.064);
  oval(leather,.405,.696,-.045,.075,.084,.068);
  // The top of the handle is the existing RescueFlare emission point.
  rod(0xcb2a16,[.394,.619,-.044],[.42,.78,-.05],.036);
  oval(leather,0,.47,.012,.154,.177,.158);
  oval(0xd29669,0,.438,-.089,.109,.132,.099);
  oval(ivory,0,.559,0,.161,.118,.168);
  box(orange,0,.646,-.001,.053,.05,.171);
  box(leather,0,.477,-.155,.245,.062,.044);
  for(const s of [-1,1]){
    oval(leather,s*.143,.454,.002,.035,.075,.066);
    oval(0x143047,s*.061,.477,-.181,.057,.044,.025);
    box(0xaad7d8,s*.061,.49,-.204,.045,.009,.006);
  }
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  geometry.computeBoundingSphere();
  return {geometry,material:new T.MeshLambertMaterial({vertexColors:true}),users:new Set<T.Mesh>()};
}

// One immutable geometry and material for the whole room. Each survivor
// has its own transform and signal without duplicating the underlying mesh.
let shared:ReturnType<typeof build>|undefined;
export function survivalRaft(){
  const assets=shared??=build();
  const raft=new T.Mesh(assets.geometry,assets.material);
  assets.users.add(raft);
  raft.name='Survivor raft';
  return raft;
}

export function releaseRaft(raft:ReturnType<typeof survivalRaft>){
  raft.removeFromParent();
  if(shared && shared.users.delete(raft) && shared.users.size===0){
    shared.geometry.dispose();
    shared.material.dispose();
    shared=undefined;
  }
}
