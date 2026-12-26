import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {SceneryContacts} from '../world/SceneryContacts.ts';
import {wanakaCourse} from '../world/WanakaGrid.ts';
import {createRunwayLights} from './RunwayLights.ts';

const ivory=0xf5eed4,iron=0x3e5159,glass=0x1a3742,rust=0xa13d29;
const exits=[-324,0,324];
const stands=[-121,-101,-81,-61,64,84,104,124];
const socks=new WeakMap<T.Group,T.Group[]>();

function sheet(w:number,h:number,px:number,py:number,paint:(c:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas');
  canvas.width=px;canvas.height=py;
  const c=canvas.getContext('2d')!;
  c.scale(px/w,py/h);
  c.translate(w/2,h/2);
  paint(c);
  const tex=new T.CanvasTexture(canvas);
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=8;
  return tex;
}

function runway(c:CanvasRenderingContext2D){
  c.fillStyle='#494e50';c.fillRect(-15,-600,30,1200);
  for(let x=-15;x<15;x+=5){
    c.fillStyle='#1a232647';c.fillRect(x,-600,.2,1200);
    c.fillStyle=x%2?'#12181715':'#fffdea0c';c.fillRect(x,-600,5,1200);
  }
  for(let k=0;k<2;k++){
    c.save();
    if(k)c.rotate(Math.PI);
    c.fillStyle='#141f232f';
    for(let i=0;i<140;i++)c.fillRect((i%2?1:-1)*(1.5+i*3.19%2.7),465-i*33.57%182,.19,20+i%27);
    c.fillStyle='#fffdeb';
    c.fillRect(-15,598.2,30,1.8);
    for(let i=0;i<4;i++)for(const side of [-1,1])c.fillRect(side*(2+3*i)-.72,567,1.44,25);
    for(const side of [-1,1])c.fillRect(side*9-2,416,4,32);
    c.font='900 20px Arial,sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.translate(0,541);c.scale(.72,1.55);c.fillText(k?'29':'11',0,0);
    c.restore();
  }
  c.fillStyle='#edead9';
  for(let z=-500;z<510;z+=40)c.fillRect(-.4,z-10,.8,20);
  c.fillRect(-14.5,-600,.65,1200);
  for(const [a,b] of [[-600,-333],[-315,-9],[9,315],[333,600]])c.fillRect(13.85,a,.65,b-a);
}

function meadow(c:CanvasRenderingContext2D){
  c.fillStyle='#989451';c.fillRect(-75,-630,150,1260);
  c.fillStyle='#808947';c.fillRect(-62,-460,30,920);
  for(let i=0;i<120;i++){
    c.fillStyle=i%2?'#e6e09128':'#303d261c';
    c.fillRect(-75+i*1.25,-630,1.25,1260);
  }
  let seed=415;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<11000;i++){
    c.fillStyle=i%2?'#53471c39':'#f7dd8b52';
    c.fillRect(rand()*150-75,rand()*1260-630,rand()*2+1,rand()*5+1);
  }
  c.fillStyle='#f9f5d6';
  for(const edge of [-62,-32])for(let z=-460;z<=460;z+=46)c.fillRect(edge-1,z-2,2,4);
  c.fillStyle='#696a62';c.fillRect(56,-361,19,722);
  c.fillStyle='#ffce52';c.fillRect(65,-334,.8,668);
  for(const z of exits){
    c.fillStyle='#626666';c.fillRect(14,z-9,61,18);
    c.fillStyle='#ffce52';c.fillRect(14,z-.5,61,1);
    for(const dx of [37,39])c.fillRect(dx,z-8,.65,16);
  }
  // Do not leave two nearly coplanar surfaces fighting on a long final.
  c.clearRect(-14.85,-599.8,29.7,1199.6);
}

// Rounded, staggered fabric wings, an exposed radial nose, fixed wheels
// and a small open cockpit. Bake the static display aircraft into one draw.
function airshow(){
  const parts:T.BufferGeometry[]=[];
  function add(geo:T.BufferGeometry,x:number,y:number,z:number,tint:number){
    const g=geo.index?geo.toNonIndexed():geo;
    g.translate(x,y,z);
    const colour=new T.Color(tint),rgb=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3)colour.toArray(rgb,i);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    parts.push(g);
  }
  const oval=(x:number,y:number,z:number)=>new T.SphereGeometry(1,10,6).scale(x,y,z);
  const box=(w:number,h:number,d:number)=>new T.BoxGeometry(w,h,d);
  for(const [i,z] of stands.entries()){
    const coat=[0xe1a228,0xbe3026,0x234d61,0xe9dcc3][i%4];
    const wing=i%3===1?ivory:coat;
    const x=122;
    add(new T.CylinderGeometry(.72,.19,7,10).rotateZ(Math.PI/2).rotateZ(-.1),x,1.37,z,coat);
    add(oval(.65,.29,.38),x-1,1.95,z,0x252829);
    add(oval(.31,.29,.4),x-1.6,2.05,z,0x749498);
    add(oval(1,.16,2.04),x+3,.98,z,wing);
    add(oval(.8,1.12,.13),x+3.1,1.45,z,coat);
    add(box(.11,.88,.12).rotateZ(.4),x+2.94,.62,z,iron);
    add(new T.CylinderGeometry(.17,.17,.14,8).rotateX(Math.PI/2),x+3.11,.22,z,0x211f1d);
    add(new T.CylinderGeometry(.78,.78,.76,12).rotateZ(Math.PI/2),x-3.45,1.72,z,iron);
    add(oval(.12,1.42,.15).rotateX(i*.64),x-3.95,1.72,z,0x77472a);
    add(oval(.26,.26,.26),x-4.02,1.72,z,ivory);
    for(const sign of [-1,1]){
      add(box(.1,1.32,.11).rotateX(-sign*.54),x-1.86,1,z+sign*.76,iron);
      add(new T.CylinderGeometry(.36,.36,.22,10).rotateX(Math.PI/2),x-1.86,.43,z+sign*1.05,0x211f1d);
      add(box(.12,1.72,.1).rotateZ(-.25),x-1.46,2.02,z+sign*3.62,iron);
    }
    for(const upper of [false,true]){
      const y=upper?2.84:1.21,dx=upper?-1.78:-1.28;
      add(oval(1.2,.18,6.3),x+dx,y,z,wing);
      for(const sign of [-1,1])add(oval(.68,.13,.68),x+dx,y+.048,z+sign*4.56,wing===ivory?rust:ivory);
    }
  }
  const group=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}));
  group.name='NZWF · Vintage biplanes';
  group.castShadow=true;
  return group;
}

export function updateWanakaWindsocks(lights:T.Group,windX:number,windZ:number,time:number){
  const speed=Math.hypot(windX,windZ);
  const yaw=Math.atan2(windX,windZ)-wanakaCourse;
  for(const sock of socks.get(lights)??[]){
    const t=time*2.7+sock.position.z;
    sock.rotation.set(1.45-Math.min(1.35,speed*.14)+.053*Math.sin(t),yaw+.09*Math.sin(.79*t),0,'YXZ');
  }
}

export function createWanakaAirport(scene:T.Scene,contacts:SceneryContacts,detailed:boolean):T.Group{
  const field=new T.Group(),lights=new T.Group();
  field.name='NZWF · Wānaka Airport';
  field.rotation.y=wanakaCourse;
  field.position.y=71;
  scene.add(field);
  const boxes:T.Matrix4[]=[],colors:T.Color[]=[],dummy=new T.Object3D();
  function block(x:number,y:number,z:number,w:number,h:number,d:number,color:number,pitch=0){
    dummy.position.set(x,y,z);dummy.rotation.x=pitch;dummy.scale.set(w,h,d);dummy.updateMatrix();
    boxes.push(dummy.matrix.clone());colors.push(new T.Color(color));
  }
  function solid(label:string,x:number,z:number,w:number,h:number,d:number){
    const point=new T.Vector3(x,h/2,z).applyQuaternion(field.quaternion).add(field.position);
    contacts.add(label,point,w,h,d,wanakaCourse);
  }
  function panel(name:string,x:number,y:number,z:number,w:number,h:number,map:T.CanvasTexture,sign=false){
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshLambertMaterial({map,alphaTest:name==='Grass strip'?.5:0,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
    mesh.name='NZWF · '+name;
    mesh.position.set(x,y,z);
    if(sign)mesh.rotation.y=-Math.PI/2;
    else mesh.rotation.x=-Math.PI/2;
    mesh.receiveShadow=true;
    field.add(mesh);
  }
  panel('Grass strip',0,.022,0,150,1260,sheet(150,1260,detailed?256:128,detailed?2048:1024,meadow));
  panel('Runway 11/29',0,.053,0,30,1200,sheet(30,1200,detailed?256:128,detailed?4096:2048,runway));
  panel('Apron',155,.029,0,160,722,sheet(160,722,detailed?512:256,detailed?2048:1024,c=>{
    c.fillStyle='#717576';c.fillRect(-80,-361,160,722);
    c.fillStyle='#171f2444';
    for(let z=-361;z<361;z+=14)c.fillRect(-80,z,160,.31);
    for(let x=-80;x<80;x+=12)c.fillRect(x,-361,.26,722);
    for(const z of exits){c.fillStyle='#ffce52';c.fillRect(-80,z-.5,100,1);}
    for(let z=-300;z<=300;z+=20){
      c.fillStyle='#f6eed4';c.fillRect(-47,z,30,.45);
      c.fillStyle='#f5b535';c.fillRect(-70,z-10,39,.5);c.fillRect(-34,z-14,.5,8);
    }
    c.fillStyle='#f8bc53';c.fillRect(-70,-328,.8,656);
    c.fillStyle='#3f454a';c.fillRect(65,-361,15,722);
    for(let z=-357;z<360;z+=12){c.fillStyle='#f8efd5';c.fillRect(72,z,.4,5);}
  }));
  // Paired sawtooth workshops alongside the larger exhibition hall.
  for(let i=-5;i<=5;i++){
    const main=i===0,x=main?178:175,z=i*59,w=main?64:48,h=main?14:9+Math.abs(i%3);
    solid(main?'Aviation museum':'Hangar collision',x,z,w+2,h+3,54);
    block(x,h/2,z,w,h,52,main?0xc6b398:0xc4c5b5);
    for(const side of [-1,1]){
      block(x,h+1.35,z+side*13.3,w+2,.6,27,main?rust:i%3?iron:0x677b7c,side*.1);
      if(detailed)for(let j=-18;j<=18;j+=12)
        block(x+j,h+1.69,z+side*13.3,2,.12,20,0xb2c9ca,side*.1);
    }
    const front=x-w/2;
    block(front-.1,h*.39,z,.42,h*.78,45,iron);
    for(let j=-3;j<=3;j++){
      block(front-.34,h*.37,z+j*6.2,.22,h*.74,6,main?glass:0x899392);
      block(front-.49,h*.55,z+j*6.2,.12,h*.17,5.95,0x385f70);
    }
    if(main){
      block(front-3,4,z,7,.6,48,rust);
      for(let j=-2;j<=2;j++)block(front-6,2,z+j*11,.3,4,.3,ivory);
      solid('Museum veranda',front-3,z,7,4.3,48);
    }
  }
  panel('Heritage hall',145.32,11.85,0,48,3.7,sheet(48,3.7,1024,96,c=>{
    c.fillStyle='#20353c';c.fillRect(-24,-2,48,4);
    c.fillStyle='#ffebbb';c.font='900 2.55px Arial,sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.fillText('WĀNAKA   •   AVIATION MUSEUM',0,.1,46);
  }),true);
  field.add(airshow());
  for(const z of stands)solid('Parked biplane',122,z,8.6,3.1,12.6);
  // Alternating flashes share a single sleeve geometry per mast.
  const sleeves:T.Group[]=[];
  const sleeveParts:T.BufferGeometry[]=[];
  for(let i=0;i<5;i++){
    const g=new T.CylinderGeometry(.64-.075*i,.565-.075*i,1,10,1,true).rotateX(-Math.PI/2).translate(0,0,i+.5);
    const color=new T.Color(i%2?ivory:0xff490b);
    const rgb=new Float32Array(g.attributes.position.count*3);
    for(let j=0;j<rgb.length;j+=3)color.toArray(rgb,j);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));sleeveParts.push(g);
  }
  const sleeve=mergeGeometries(sleeveParts),cloth=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  for(const z of [-421,421]){
    const pivot=new T.Group();
    pivot.name='NZWF · Windsock';
    pivot.position.set(42,8,z);
    pivot.add(new T.Mesh(sleeve,cloth));
    sleeves.push(pivot);field.add(pivot);
    block(42,4,z,.17,8,.17,ivory);
    block(42,.45,z,.84,.9,.84,rust);
    solid('Windsock mast',42,z,.48,8,.48);
  }
  socks.set(lights,sleeves);
  updateWanakaWindsocks(lights,4,0,0);
  const lamps=createRunwayLights() as T.Points;
  lamps.name='NZWF · Runway lights';
  const pos=lamps.geometry.attributes.position,end=lamps.geometry.attributes.endSign;
  for(let i=0;i<pos.count;i++){
    const x=end.getX(i)?pos.getX(i)*2.5:Math.sign(pos.getX(i))*16.2,z=(pos.getZ(i)-15)*1200/811;
    pos.setX(i,x);pos.setZ(i,z);
    if(!end.getX(i)){
      block(x,.13,z,.36,.24,.36,iron);
      block(x,.28,z,.26,.13,.26,ivory);
    }
  }
  const fixtures=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),boxes.length);
  boxes.forEach((m,i)=>{fixtures.setMatrixAt(i,m);fixtures.setColorAt(i,colors[i]);});
  fixtures.name='NZWF · Hangar row';
  fixtures.castShadow=fixtures.receiveShadow=true;
  field.add(fixtures);
  lights.name='NZWF night lights';
  lights.add(lamps);
  lights.visible=false;
  field.add(lights);
  return lights;
}
