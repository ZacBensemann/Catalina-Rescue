import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {milfordCourse,milfordRunway} from '../world/MilfordGrid.ts';
import type {SceneryContacts} from '../world/SceneryContacts.ts';
import {createRunwayLights} from './RunwayLights.ts';

const pale=0xeee9da,glass=0x20424f,slate=0x334447,teal=0x087677,red=0xd13824,wood=0xa46e48;
const sleeves=new WeakMap<T.Group,T.Mesh[]>();
const pads=[-208,-167,-126,127,168,209],exits=[-98,12,99];
const half=383.5;

// One mipmapped tile shared by asphalt, grass and apron. Keep the grain in
// metres so that the long runway texture only has to carry paint and wear.
function surfaceTile(){
  let seed=7497;
  const noise=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)>>>24;
  const tile=new Uint8Array(256*256*4);
  for(let i=0;i<tile.length;i+=4){
    tile[i]=noise();tile[i+1]=noise();tile[i+2]=noise();tile[i+3]=255;
  }
  const tex=new T.DataTexture(tile,256,256);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.magFilter=T.LinearFilter;
  tex.anisotropy=4;
  tex.needsUpdate=true;
  return tex;
}

function surface(material:T.MeshLambertMaterial,tile:T.DataTexture){
  material.customProgramCacheKey=()=>'milford-pavement';
  material.onBeforeCompile=shader=>{
    shader.uniforms.milfordTile={value:tile};
    shader.vertexShader='varying vec2 vPaving;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vPaving=position.xy;');
    shader.fragmentShader='varying vec2 vPaving; uniform sampler2D milfordTile;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 p=vPaving;
      float turf=smoothstep(.012,.060,diffuseColor.g-diffuseColor.r);
      vec3 fleck=texture2D(milfordTile,p/11.).rgb-.5;
      vec3 clump=texture2D(milfordTile,vec2(p.x*.84+p.y*.54,p.y*.84-p.x*.54)/49.).rgb-.5;
      vec3 wear=texture2D(milfordTile,p/vec2(86.,251.)).rgb-.5;
      float grit=fleck.r*.91+clump.g*.45+wear.r*.16;
      vec3 meadow=vec3(fleck.b*.88+clump.r*.63+wear.b*.50)+vec3(.22,.055,-.17)*clump.g;
      float paint=smoothstep(.23,.73,diffuseColor.r);
      diffuseColor.rgb*=clamp(1.+mix(vec3(grit),meadow,turf)*(1.-.62*paint),.35,1.8);
    `);
  };
}

export function updateMilfordWindsocks(lights:T.Group,windX:number,windZ:number,time:number){
  const speed=Math.hypot(windX,windZ);
  for(const sock of sleeves.get(lights)??[]){
    const beat=time*3.1+sock.position.z;
    sock.rotation.set(1.45-Math.min(1.34,speed*.145)+.06*Math.sin(beat),
      Math.atan2(windX,windZ)-milfordCourse+.1*Math.sin(beat*.7),0,'YXZ');
  }
}

export function createMilfordAirport(scene:T.Scene,contacts:SceneryContacts,detailed:boolean):T.Group{
  const field=new T.Group(),lights=new T.Group();
  field.name='NZMF · Milford Sound';
  field.position.copy(milfordRunway(0,0));
  field.rotation.y=milfordCourse;
  scene.add(field);
  const tile=surfaceTile();
  let seed=6149;
  const rand=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  function panel(name:string,x:number,y:number,z:number,w:number,h:number,width:number,height:number,
    paint:(c:CanvasRenderingContext2D)=>void,sign=false){
    const canvas=document.createElement('canvas');
    canvas.width=detailed?width:width/2;canvas.height=detailed?height:height/2;
    const c=canvas.getContext('2d')!;
    c.scale(canvas.width/w,canvas.height/h);c.translate(w/2,h/2);
    paint(c);
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshLambertMaterial(
      {map,alphaTest:.5,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}));
    if(!sign)surface(mesh.material,tile);
    if(name==='Infield')mesh.material.addEventListener('dispose',()=>tile.dispose());
    mesh.name='NZMF · '+name;
    mesh.position.set(x,y,z);
    if(sign)mesh.rotation.y=-Math.PI/2;
    else mesh.rotation.x=-Math.PI/2;
    mesh.receiveShadow=true;
    field.add(mesh);
  }
  panel('Runway 29/11',0,.048,0,16,half*2,256,4096,c=>{
    c.fillStyle='#515355';c.fillRect(-8,-half,16,2*half);
    for(let i=0;i<4;i++){
      c.fillStyle=i%2?'#302d2b13':'#9195900c';c.fillRect(-8+4*i,-half,4,2*half);
      c.fillStyle='#221c183b';c.fillRect(-8+4*i,-half,.075,2*half);
    }
    // Sealed repairs wander across the laid strips. Shorter cracks branch
    // off, and the most-used wheel paths are darkened by rubber.
    for(let i=0;i<62;i++){
      const x=rand()*16-8,z=rand()*750-375;
      c.strokeStyle='#18181b7d';c.lineWidth=.05+.064*rand();
      c.beginPath();c.moveTo(x,z);
      let a=x,b=z;
      for(let n=0;n<18;n++){
        a+=rand()*.54-.235;b+=rand()*.82;c.lineTo(a,b);
        if(n===8){c.lineTo(a-.54,b+.23);c.lineTo(a-.95,b+.89);c.moveTo(a,b);}
      }
      c.stroke();
    }
    for(const end of [0,1]){
      c.save();c.rotate(Math.PI*end);
      c.fillStyle='#15171928';
      for(let i=0;i<210;i++)c.fillRect((i%2?1:-1)*(.73+rand()*2.05),half-19-rand()*188,.055+rand()*.11,5+rand()*19);
      c.fillStyle='#f2f1e3';c.fillRect(-8,half-1.3,16,1.3);
      for(const x of [-5.9,-3.6,-1.3,1.3,3.6,5.9])c.fillRect(x-.55,half-25,1.1,21);
      c.font='900 12px Arial,sans-serif';c.textAlign='center';c.textBaseline='middle';
      c.translate(0,half-44);c.scale(.65,1.61);c.fillText(end?'11':'29',0,0);
      c.restore();
    }
    c.fillStyle='#e6e6d8';
    for(let i=-9;i<=9;i++)c.fillRect(-.26,i*35-8,.52,16);
    c.fillRect(-7.7,-half,.38,2*half);
    for(const [a,b] of [[-half,-340],[-308,-106],[-90,4],[20,91],[107,308],[340,half]])c.fillRect(7.32,a,.38,b-a);
    // Curved lead-ons from the turning bays and taxiway exits.
    c.lineWidth=.19;c.strokeStyle='#f5bc4c';
    for(const z of [...exits,-324,324]){
      const sign=z>0?1:-1;
      c.beginPath();c.moveTo(8,z);c.quadraticCurveTo(.48,z,.48,z-9*sign);
      c.lineTo(.48,z-12*sign);c.stroke();
    }
    for(let i=0;i<4200;i++){
      c.fillStyle=i%2?'#27252158':'#6b696927';
      c.fillRect(rand()*16-8,rand()*767-half,.04+rand()*.17,.1+rand()*.56);
    }
  });
  panel('Infield',0,.02,0,88,804,256,2048,c=>{
    c.fillStyle='#73834d';c.fillRect(-44,-402,88,804);
    for(let i=0;i<32;i++){
      c.fillStyle=i%2?'#b9c48618':'#263f2610';c.fillRect(-44+2.75*i,-402,2.75,804);
    }
    for(const side of [-1,1]){
      c.fillStyle='#8e894d';c.fillRect(8*side,-half,1.8*side,2*half);
      c.fillStyle='#827963';c.fillRect(8*side,-half,.83*side,2*half);
      c.fillStyle='#37382f';c.fillRect(8*side,-half,.29*side,2*half);
      for(let i=0;i<1800;i++){
        c.fillStyle=i%2?'#b8a57679':'#37412f51';
        c.fillRect((8.2+rand()*2.2)*side,rand()*767-half,side*rand()*.78,rand()*2);
      }
    }
    for(const z of [-324,324]){
      c.beginPath();c.moveTo(8,z-16);c.lineTo(18,z-10);c.lineTo(18,z+10);c.lineTo(8,z+16);
      c.fillStyle='#545758';c.fill();
      c.strokeStyle='#e6e6d8';c.lineWidth=.44;c.stroke();
      c.beginPath();c.moveTo(8,z);c.lineTo(10,z);
      c.arc(10,z+(z>0?6:-6),6,z>0?-Math.PI/2:Math.PI/2,z>0?Math.PI/2:-Math.PI/2,z<0);
      c.lineTo(8,z+(z>0?12:-12));c.strokeStyle='#f5bc4c';c.lineWidth=.32;c.stroke();
    }
    for(const z of exits){
      c.fillStyle='#565e60';c.fillRect(8,z-8,36,16);
      c.fillStyle='#ffd369';c.fillRect(8,z-.18,36,.36);
      for(const x of [28,29])c.fillRect(x,z-8,.45,16);
      for(const x of [26,27])for(let i=0;i<8;i++)c.fillRect(x,z-8+i*2,.45,1.1);
    }
    c.clearRect(-7.95,-half,15.9,2*half);
  });
  panel('Scenic apron',111,.026,0,134,486,512,2048,c=>{
    c.translate(-111,0);
    c.fillStyle='#666c6b';c.fillRect(44,-243,134,486);
    c.fillStyle='#2a32363c';
    for(let x=44;x<178;x+=11)c.fillRect(x,-243,.19,486);
    for(let z=-243;z<243;z+=11)c.fillRect(44,z,134,.22);
    c.fillStyle='#e9b845';c.fillRect(60,-225,.46,450);
    for(const z of exits)c.fillRect(44,z-.18,70,.36);
    for(const z of pads){
      c.strokeStyle='#efedae';c.lineWidth=.85;
      c.beginPath();c.arc(100,z,12,0,2*Math.PI);c.stroke();
      c.fillStyle='#f2f0de';c.fillRect(95,z-.8,10,1.6);
      for(const x of [95,103.5])c.fillRect(x,z-5,1.5,10);
    }
    c.fillStyle='#323c3e';c.fillRect(157,-243,13,486);
    c.fillStyle='#f6efd5';
    for(let z=-240;z<240;z+=9)c.fillRect(163,z,.38,4);
    for(let z=-82;z<=82;z+=20)c.fillRect(78,z,36,.4);
  });

  const matrices:T.Matrix4[]=[],colors:T.Color[]=[],dummy=new T.Object3D();
  function box(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,pitch=0,yaw=0){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(pitch,yaw,0);
    dummy.updateMatrix();matrices.push(dummy.matrix.clone());colors.push(new T.Color(tint));
  }
  function solid(label:string,x:number,z:number,w:number,h:number,d:number,base=0){
    contacts.add(label,milfordRunway(x,-z,field.position.y+base+h/2),w,h,d,milfordCourse);
  }
  // Timber-framed passenger hall, paired workshop bays and flight service cab.
  for(const [z,w,h,d] of [[0,24,5,52],[-76,28,7,37],[75,26,6,39],[-180,29,8,63],[180,29,8,63]]){
    const x=137,front=x-w/2;
    solid(z?'Hangar collision':'Milford terminal',x,z,w+2,h+1.7,d+1);
    box(x,h/2,z,w,h,d,z?0xa2aca1:wood);
    box(front-.12,h*.45,z,.28,h*.74,d-3,z?0x657c7e:glass);
    for(const sign of [-1,1]){
      box(x,h+.78,z+sign*d/4,w+2,.38,d/2+1,slate,sign*Math.atan(3/d));
      for(let i=1;i<=3;i++)box(x,h+.22*i,z,w,.44*i,d*(1-i/4),z?0x859391:wood);
    }
    for(let a=-d/2+2;a<d/2;a+=detailed?4:8)box(front-.33,h*.48,z+a,.5,h*.94,.26,z?slate:pale);
    if(!z){
      box(front-2,3.6,z,4,.25,50,teal);
      for(let a=-22;a<24;a+=5.5)box(front-3.6,1.8,z+a,.19,3.6,.19,wood);
      solid('Terminal awning',front-2,z,4,3.7,50);
    }
  }
  panel('Terminal sign',123.86,4.58,0,30,1.95,1024,64,c=>{
    c.fillStyle='#0c3e44';c.fillRect(-15,-1,30,2);
    c.font='bold 1.42px Arial,sans-serif';c.fillStyle='#fff8dc';
    c.textAlign='center';c.textBaseline='middle';c.fillText('MILFORD SOUND   /   PIOPIOTAHI',0,0);
  },true);
  box(124,4.6,-39,8,9.2,8,pale);
  box(124,10.7,-39,10,3,10,glass);
  for(const y of [9.1,12.3])box(124,y,-39,11,.46,11,slate);
  for(const z of [-43,-39,-35])box(118.91,10.7,z,.24,3,.24,pale);
  box(124,14,-39,.16,4,.16,red);
  solid('Flight service tower',124,-39,11,12.6,11);
  solid('Tower aerial',124,-39,.2,4,.2,12);

  // High-wing sightseeing aircraft parked nose-out between the taxi lanes.
  for(const [i,z] of [-72,-52,-32,48,68].entries()){
    const trim=[red,teal,slate,0xe2a531,teal][i];
    box(99,1.68,z,6.6,1.55,1.74,pale);
    box(98.9,1.99,z,5.24,.64,1.8,glass);
    box(99,1.28,z,6.65,.2,1.81,trim);
    box(104,1.7,z,4.2,.79,.68,pale);
    box(105.67,2.52,z,1.11,2.8,.18,trim);
    box(104.9,2,z,1.45,.18,4.96,pale);
    box(98.8,2.65,z,2.15,.28,14.3,pale);
    box(95.2,1.69,z,1.16,.96,1.24,trim);
    box(94.52,1.62,z,.13,.18,2.64,slate,i+.2);
    box(96.4,.55,z,.21,.97,.23,slate);
    for(const sign of [-1,1]){
      box(98.8,2.66,z+sign*6.8,2.17,.3,.82,trim);
      box(99.25,1.78,z+sign*2.67,.12,4.35,.13,slate,-sign*1.14);
      box(100,.61,z+sign*1.13,.19,1.1,.22,slate,-sign*.54);
      box(100,.36,z+sign*1.4,.6,.65,.33,slate);
      if(detailed)for(let k=0;k<5;k++)box(97.45+k*.83,2,z+sign*.908,.1,.65,.05,pale);
    }
    solid('Scenic flight aircraft',100,z,11.7,3,1.9);
    solid('Scenic flight wing',98.8,z,2.17,.3,14.3,2.5);
  }
  for(const z of [-28,17,32]){
    box(153,1.49,z,2.72,2.42,10.6,pale);
    box(153,1.99,z,2.77,1,10.7,glass);
    box(153,.69,z,2.8,.55,10.8,teal);
    for(const s of [-1,1])box(153,.43,z+s*3.51,2.94,.78,1,slate);
    solid('Shuttle bus',153,z,2.9,2.7,10.8);
  }

  // Two skis, bubble cabin, tail boom and stopped rotors on each occupied pad.
  for(const [i,z] of pads.entries()){
    if(i===1 || i===4)continue;
    const paint=i%2?red:teal;
    box(100,1.65,z,3.8,2,2,paint);
    box(98.35,1.83,z,1.8,1.56,1.92,glass);
    box(100.6,2.69,z,2,.65,1.6,pale);
    box(104.35,1.95,z,6.1,.46,.48,paint);
    box(107.1,2.68,z,.78,2,.22,paint);
    box(107,2.34,z+.25,.15,2,.12,slate);
    for(const sign of [-1,1]){
      box(100,.21,z+sign*1.08,4.9,.13,.15,slate);
      for(const x of [99,101])box(x,.5,z+sign*.92,.13,.85,.14,slate,sign*-.48);
    }
    box(100,3.18,z,.25,.68,.25,slate);
    for(let k=0;k<3;k++)box(100,3.59,z,10.9,.075,.17,slate,0,k*Math.PI/3+i*.6);
    solid('Parked helicopter',100,z,6,3.5,2.3);
    solid('Helicopter rotor',100,z,10.9,.15,10.9,3.5);
  }

  // Sightseeing pier on the north bank, clear of the runway approach.
  // Coordinates are relative to the airport, three metres above the water.
  box(195,-.71,-700,98,.55,8,wood);
  box(240,-.71,-703,9,.55,85,wood);
  for(const x of [170.5,219.5])solid('Harbour pier',x,-700,49,3.4,8,-3);
  for(const z of [-681,-724]){
    solid('Harbour pier',240,z,9,3.4,43,-3);
    for(let i=0;i<5;i++)for(const sign of [-1,1]){
      box(240+sign*4,-1.7,z-18+i*9,.54,4.1,.54,slate);
      box(240+sign*4,.36,z-18+i*9,.58,.26,.58,pale);
    }
  }
  for(let x=162;x<234;x+=8)for(const sign of [-1,1]){
    box(x,-1.9,-700+sign*3.7,.5,4.7,.5,slate);
    box(x+4,.34,-700+sign*3.7,8,.14,.14,pale);
  }
  box(190,1,-700,20,3,6,glass);
  box(190,2.62,-700,21,.38,7,teal);
  solid('Cruise boarding lounge',190,-700,21,3.4,7,-.5);
  for(const z of [-680,-725]){
    const hull=z===-680?teal:red;
    for(const sign of [-1,1]){
      box(252+sign*3.8,-2.87,z,2.4,2.68,32,hull);
      box(252+sign*5.1,1.41,z,.14,.21,25,pale);
    }
    box(252,-1.52,z,10,.85,31,pale);
    box(252,.14,z,9.1,2.54,24,glass);
    box(252,1.56,z,9.84,.51,26,pale);
    box(252,2.84,z-5,6.1,2.16,11,glass);
    box(252,4,z-5,7,.35,12,pale);
    box(252,2.69,z+4,3.4,2.1,3,hull);
    box(252,5.18,z-4,.21,2.5,.21,slate);
    box(252,6.25,z-4,2,.28,.38,pale);
    if(detailed)for(let i=-10;i<=10;i+=2)box(252,.1,z+i,9.25,2.6,.16,pale);
    solid('Cruise ferry',252,z,10,4.8,32,-3);
    solid('Ferry bridge',252,z-5,7,2.6,12,1.7);
  }

  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const fabric=mergeGeometries(Array.from({length:5},(_,i)=>{
    const g=new T.CylinderGeometry(.53-i*.068,.462-i*.068,.88,10,1,true).rotateX(-Math.PI/2).translate(0,0,(i+.5)*.88);
    const color=new T.Color(i%2?pale:0xff4810),rgb=new Float32Array(g.attributes.position.count*3);
    for(let k=0;k<rgb.length;k+=3)color.toArray(rgb,k);
    return g.setAttribute('color',new T.BufferAttribute(rgb,3));
  }));
  const socks:T.Mesh[]=[];
  for(const z of [-298,298]){
    const sock=new T.Mesh(fabric,material);
    sock.position.set(36,7,z);sock.name='NZMF · Windsock';field.add(sock);socks.push(sock);
    box(36,3.5,z,.18,7,.18,pale);box(36,.4,z,.9,.8,.9,red);
    solid('Windsock mast',36,z,.45,7,.45);
  }
  sleeves.set(lights,socks);updateMilfordWindsocks(lights,3,2,0);
  const lamps=createRunwayLights() as T.Points;
  lamps.name='NZMF · Runway lights';
  const pos=lamps.geometry.attributes.position,end=lamps.geometry.attributes.endSign;
  for(let i=0;i<pos.count;i++){
    const x=end.getX(i)?pos.getX(i)*1.25:Math.sign(pos.getX(i))*9.2;
    const z=(pos.getZ(i)-15)*half/405.5;
    pos.setX(i,x);pos.setZ(i,z);
    if(!end.getX(i))box(x,.17,z,.29,.3,.29,pale);
  }
  lights.name='NZMF night lights';lights.visible=false;lights.add(lamps);field.add(lights);
  const fixtures=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshLambertMaterial(),matrices.length);
  matrices.forEach((m,i)=>{fixtures.setMatrixAt(i,m);fixtures.setColorAt(i,colors[i]);});
  fixtures.name='NZMF · Apron and harbour';fixtures.castShadow=fixtures.receiveShadow=true;
  field.add(fixtures);
  return lights;
}
