import * as T from 'three';
import type {SceneryContacts} from '../world/SceneryContacts.ts';
import {createRunwayLights} from './RunwayLights.ts';

const length=1891,width=45,course=-78*Math.PI/180,elevation=47;
const exits=[618,295,-295,-618];

// Canvas coordinates are runway metres, with +Z at the 05 threshold.
function paint(w:number,h:number,px:number,py:number,draw:(c:CanvasRenderingContext2D)=>void){
  const sheet=document.createElement('canvas');
  sheet.width=px;
  sheet.height=py;
  const c=sheet.getContext('2d')!;
  c.scale(px/w,py/h);
  c.translate(w/2,h/2);
  draw(c);
  const texture=new T.CanvasTexture(sheet);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=8;
  return texture;
}

function runway(c:CanvasRenderingContext2D){
  c.fillStyle='#45484a';
  c.fillRect(-width/2,-length/2,width,length);
  let seed=73;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  // Paving passes, aggregate, patch repairs and rubber on each landing zone.
  for(let x=-22.5;x<22.5;x+=4.5){
    c.fillStyle=random()>.5?'#8087871a':'#26262818';
    c.fillRect(x,-946,4.5,length+1);
    c.fillStyle='#161d223b';
    c.fillRect(x,-946,.18,length+1);
  }
  for(let i=0;i<15000;i++){
    c.fillStyle=i%2?'#e5dfc612':'#0d12131c';
    c.fillRect(random()*45-22.5,random()*length-946,.18+random()*.3,random()*3+.25);
  }
  for(const sign of [-1,1]){
    c.save();
    if(sign<0)c.rotate(Math.PI);
    c.translate(0,length/2);
    c.fillStyle='#f5f4ea';
    c.textAlign='center';c.textBaseline='middle';
    c.save();
    c.translate(0,-63);c.scale(.62,1.66);
    c.font='900 25px Arial, sans-serif';
    c.fillText(sign>0?'05':'23',0,0);
    c.restore();
    for(let i=0;i<210;i++){
      const x=(i%2?1:-1)*(1.7+random()*2.5);
      c.fillStyle='#13131923';
      c.fillRect(x,-110-random()*280,.15+random()*.27,-random()*85);
    }
    c.restore();
  }
}

// A single atlas and a single submission for signage, runway paint, mown turf
// and the cut grass along the pavement. The markings have real geometry so
// their edges stay sharp at grazing angles, independent of the tarmac mip.
function fieldDetails(detailed:boolean){
  let seed=7501;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const size=detailed?1024:512;
  const atlas=paint(1024,1024,size,size,c=>{
    c.translate(-512,-512);
    c.fillStyle='#fff';c.fillRect(0,0,1024,1024);
    c.textAlign='center';c.textBaseline='middle';
    c.fillStyle='#152d38';c.fillRect(0,0,1024,96);
    c.fillStyle='#fff9dd';c.font='bold 65px Arial, sans-serif';
    c.fillText('QUEENSTOWN   AIRPORT',512,52,980);
    c.fillStyle='#293e46';c.fillRect(0,96,1024,128);
    c.fillStyle='#f8d081';c.font='900 80px Arial, sans-serif';
    c.fillText('NZQN',256,165);
    c.fillStyle='#f5f4e1';c.fillText('AIR  CHARTER',768,165,472);
    for(let i=0;i<4;i++){
      c.fillStyle='#ffd139';c.fillRect(256*i,224,256,208);
      c.fillStyle='#12181a';c.font='900 79px Arial, sans-serif';
      c.fillText('← '+('ABCD'[i]),256*i+128,279);
      c.fillText('ABCD'[i]+' →',256*i+128,383);
    }
    // Narrow dry edge, parallel mower cuts, bare tufts and weathering.
    for(let y=512;y<1024;y++){
      const t=(y-512)/512;
      const v=4*Math.sin(y*.19)+8*Math.sin(y*.041)+rand()*9;
      const wear=Math.max(0,1-t*9);
      c.fillStyle='rgb('+Math.round(130+v+28*wear)+','+Math.round(143+v-13*wear)+','+Math.round(75+v+13*wear)+')';
      c.fillRect(0,y,1024,1);
    }
    for(let i=0;i<12500;i++){
      c.fillStyle=i%2?'#433b3030':'#f4d08c42';
      c.fillRect(rand()*1024,512+rand()*512,rand()*7+1,rand()*2+.5);
    }
  });
  const p:number[]=[],uv:number[]=[],rgb:number[]=[],indices:number[]=[];
  const tint=new T.Color();
  function vertex(x:number,y:number,z:number,u:number,v:number,color:number){
    p.push(x,y,z);uv.push(u/1024,1-v/1024);
    tint.setHex(color).toArray(rgb,rgb.length);
  }
  function face(){
    const i=p.length/3;
    indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  function panel(x:number,y:number,z:number,w:number,h:number,yaw:number,u:number,v:number,du:number,dv:number){
    const dx=Math.cos(yaw)*w/2,dz=-Math.sin(yaw)*w/2;
    face();
    vertex(x-dx,y+h/2,z-dz,u+4,v+4,0xffffff);
    vertex(x-dx,y-h/2,z-dz,u+4,v+dv-4,0xffffff);
    vertex(x+dx,y-h/2,z+dz,u+du-4,v+dv-4,0xffffff);
    vertex(x+dx,y+h/2,z+dz,u+du-4,v+4,0xffffff);
  }
  panel(-163.3,10,0,58,5,Math.PI/2,0,0,1024,96);
  const ivory=0xeeeadd;
  function stripe(x:number,z:number,w:number,d:number){
    face();
    vertex(x-w/2,.064,z-d/2,512,472,ivory);
    vertex(x-w/2,.064,z+d/2,512,472,ivory);
    vertex(x+w/2,.064,z+d/2,512,472,ivory);
    vertex(x+w/2,.064,z-d/2,512,472,ivory);
  }
  for(let z=-810;z<=810;z+=60)stripe(0,z,1,30);
  for(const side of [-1,1]){
    panel(-174,6,side*462.1,38,7,side===1?0:Math.PI,0,96,512,128);
    panel(-150.45,8.85,side*441,32,2.5,Math.PI/2,512,96,512,128);
    stripe(side*21.6,0,1,length-4);
    stripe(0,side*(length/2-1),width,2);
    for(const end of [-1,1]){
      for(let i=0;i<6;i++)stripe(side*(2.5+3.2*i),end*(length/2-22),1.8,30);
      stripe(side*12,end*(length/2-322.5),6,45);
      for(const z of [150,450,600])for(let n=0;n<(z===150?3:z===450?2:1);n++)
        stripe(side*(9+2.9*n),end*(length/2-z-11.5),1.7,23);
    }
    // Leave an actual gap at each cross-taxiway instead of painting over it.
    const runs=side>0? [[-946,946]] : [[-946,-630],[-606,-307],[-283,283],[307,606],[630,946]];
    for(const [a,b] of runs){
      const count=Math.ceil((b-a)/82);
      for(let i=0;i<count;i++){
        const z=a+(b-a)*i/count,end=a+(b-a)*(i+1)/count;
        const u=i%2===0?2:1022;
        face();
        vertex(side*22.5,.034,z,u,516,0xffffff);
        vertex(side*22.5,.034,end,1024-u,516,0xffffff);
        vertex(side*69,.034,end,1024-u,1020,0xffffff);
        vertex(side*69,.034,z,u,1020,0xffffff);
        if(detailed)for(let k=0;k<65;k++){
          const x=side*(22.8+rand()**2*6),along=z+.25+rand()*(end-z-.5);
          const base=p.length/3;
          vertex(x,.02,along-.22,512,472,0x515c33);
          vertex(x,.02,along+.22,512,472,0x606f33);
          vertex(x+.14,.12+rand()*.22,along+.1,512,472,k%3?0xa9b863:0xceb476);
          indices.push(base,base+1,base+2);
        }
      }
    }
  }
  for(const [i,z] of exits.entries()){
    panel(-28,.67,z+23.16,3.25,1.16,0,256*i,224,256,104);
    panel(-28,.67,z+22.84,3.25,1.16,Math.PI,256*i,328,256,104);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({map:atlas,vertexColors:true,roughness:.94,
    side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}));
  mesh.receiveShadow=true;
  mesh.name='NZQN · Signs, strip markings and shoulders';
  return mesh;
}

function apron(c:CanvasRenderingContext2D){
  // This surface spans x=-214..-22.5 in runway coordinates.
  c.translate(118.25,0);
  c.fillStyle='#55595a';
  c.fillRect(-101,-638,23,1276);
  for(const z of exits){
    c.fillRect(-90,z-12,68,24);
    c.beginPath();c.arc(-89.5,z,17,0,Math.PI*2);c.fill();
  }
  c.fillStyle='#777976';
  c.fillRect(-211,-485,110,970);
  c.fillStyle='#a49e91';
  c.fillRect(-196,-197,95,394);
  c.fillStyle='#403d383b';
  for(let x=-196;x< -101;x+=9)c.fillRect(x,-197,.23,394);
  for(let z=-197;z<197;z+=9)c.fillRect(-196,z,95,.35);
  c.strokeStyle='#f1c240';
  c.lineWidth=.64;
  c.beginPath();c.moveTo(-89.5,-618);c.lineTo(-89.5,618);
  for(const z of exits){
    const sign=Math.sign(z);
    c.moveTo(-22,z);c.lineTo(-67,z);
    c.quadraticCurveTo(-89.5,z,-89.5,z-sign*23);
    for(const x of [-57,-59]){c.moveTo(x,z-11);c.lineTo(x,z+11);}
  }
  c.stroke();
  for(let i=0;i<7;i++){
    const z=(i-3)*51;
    c.fillStyle='#f3edda';
    c.fillRect(-155,z-22,51,.7);c.fillRect(-155,z+22,51,.7);
    c.fillStyle='#f5c33e';
    c.fillRect(-89.5-60,z-.39,60,.78);c.fillRect(-150,z-4,1,8);
    c.fillStyle='#343b3e';c.fillRect(-115,z-11,10,8);
    c.fillStyle='#fdd14d';c.font='bold 7px Arial';c.textAlign='center';
    c.fillText(String(i+1),-110,z-4.5);
  }
  c.fillStyle='#f1eee6';
  for(let z=-182;z<180;z+=8)c.fillRect(-161,z,1,4);
}

export function createQueenstownAirport(scene:T.Scene,contacts:SceneryContacts,detailed:boolean):T.Group{
  const field=new T.Group();
  field.name='NZQN · Queenstown Airport';
  field.position.y=elevation;
  field.rotation.y=course;
  scene.add(field);
  function pavement(name:string,w:number,h:number,x:number,texture:T.Texture,cutout=false){
    const surface=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({
      map:texture,roughness:.89,alphaTest:cutout?.45:0,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
    }));
    surface.rotation.x=-Math.PI/2;
    surface.position.set(x,.04,0);
    surface.name=name;
    surface.receiveShadow=true;
    field.add(surface);
  }
  pavement('NZQN runway 05/23',width,length,0,paint(width,length,detailed?256:128,detailed?4096:2048,runway));
  pavement('NZQN taxiways and stands',191.5,1300,-118.25,paint(191.5,1300,detailed?512:256,detailed?2048:1024,apron),true);

  // Batch the terminal, tower, hangars and service equipment into a single draw.
  const pieces:{matrix:T.Matrix4,color:T.Color}[]=[];
  const dummy=new T.Object3D();
  function block(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,roll=0,yaw=0,pitch=0){
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(pitch,yaw,roll);
    dummy.updateMatrix();
    pieces.push({matrix:dummy.matrix.clone(),color:new T.Color(tint)});
  }
  function solid(label:string,x:number,z:number,w:number,h:number,d:number,bottom=0){
    const centre=new T.Vector3(x,bottom+h/2,z).applyQuaternion(field.quaternion).add(field.position);
    contacts.add(label,centre,w,h,d,course);
  }
  // Seven modular bays keep individual collision volumes small enough for
  // SceneryContacts' spatial buckets. Folded rooflines echo the mountains.
  for(let i=-3;i<=3;i++){
    const z=i*44;
    const h=i===0?14:Math.abs(i)===1?11:9;
    solid('Terminal collision',-185,z,40,h,44);
    block(-185,h/2,z,40,h,44,0x434c50);
    block(-164.8,h*.59,z,.65,h*.65,43,0x366277);
    block(-164.4,h*.74,z,.35,h*.2,43,0x70a4b0);
    block(-163.8,3.8,z,5,.55,44,0xb8bbaf);
    block(-164.2,1.7,z,.7,3.3,9,0x1b2b30);
    for(let k=-20;k<=20;k+=detailed?4:10)
      block(-164, h/2,z+k,.66,h,.48,k%10===0?0x9f6238:0xd9d2bb);
    for(const side of [-1,1]){
      block(-185,h+1,z+side*11,44,.8,22.4,i%2?0x899194:0x657782,0,0,side*.09);
      solid('Terminal roof',-185,z+side*11,44,1.8,22,h);
      if(detailed)for(let j=-18;j<=18;j+=4)
        block(-185+j,h+1.44,z+side*11,.2,.2,22,0xb6bfbd,0,0,side*.09);
    }
  }
  field.add(fieldDetails(detailed));
  // Low breakaway signs and inset lamp bases are not solid aircraft obstacles.
  for(const z of exits)block(-28,.67,z+23,3.45,1.32,.24,0x262b28);

  for(const side of [-1,1])for(let i=0;i<5;i++){
    const z=side*(237+i*51),h=8+(i%3)*2;
    solid('Hangar collision',-174,z,46,h+1.8,43);
    block(-174,h/2,z,45,h,42,0xb9b9ac);
    for(const slope of [-1,1])block(-174,h+.8,z+slope*10.5,46,.7,21.6,
      (i+side)%3?0x435965:0x924d37,0,0,slope*.09);
    block(-151.3,h*.43,z,.6,h*.86,35,0x243943);
    for(let j=-2;j<=2;j++){
      block(-150.9,h*.41,z+6.7*j,.3,h*.82,6.48,0x808d91);
      block(-150.7,h*.65,z+6.7*j,.2,h*.12,5.9,0x283f4b);
    }
  }
  // Cantilevered control cab, observation deck and aerial mast.
  const tx=-180,tz=-187;
  solid('Control tower',tx,tz,8,24,8);
  solid('Control tower cab',tx,tz,15,8,15,24);
  solid('Tower aerial',tx,tz,.5,9,.5,32);
  block(tx,12,tz,8,24,8,0xd6d6c9);
  block(tx+4,12,tz,.6,24,4,0x414d53);
  block(tx,24,tz,14,2.2,14,0x44565e);
  block(tx,25.6,tz,16,.9,16,0xe2dfc9);
  block(tx,28.4,tz,12,5,12,0x27556b);
  for(let j=0;j<4;j++){
    const a=j*Math.PI/2;
    block(tx+6.2*Math.cos(a),29,tz-6.2*Math.sin(a),.5,2,12,0x77aeba,0,a);
    for(let k=-6;k<=6;k+=3)
      block(tx+6.4*Math.cos(a)+k*Math.sin(a),28.4,tz-6.4*Math.sin(a)+k*Math.cos(a),.32,5,.32,0x182a33);
  }
  block(tx,31.3,tz,15,1.3,15,0xe2e0d1);
  for(let i=0;i<6;i++)block(tx,32.75+1.5*i,tz,.46,1.5,.46,i%2?0xc33627:0xeee7cf);
  block(tx,41,tz,.8,.55,.8,0xf14a2d);
  for(const z of [-128,-23,80,132]){
    solid('Airport service vehicle',-158,z,2.4,2.45,5.6);
    block(-158,1.3,z,2.4,1.8,5.6,0xf6b231);
    block(-158,2,z-1,2.45,.8,2.8,0x284452);
    block(-158,2.46,z-1,2.45,.18,2.8,0xfff2cf);
    for(const side of [-1,1])block(-158,.48,z+side*1.8,2.56,.92,.92,0x1e2024);
  }
  // Reuse the directional threshold shader. Positions are local to the field.
  const lights=new T.Group();
  lights.name='NZQN night lights';
  const lamps=createRunwayLights() as T.Points;
  lamps.name='NZQN runway 05/23 lights';
  const pos=lamps.geometry.getAttribute('position'),end=lamps.geometry.getAttribute('endSign');
  for(let i=0;i<pos.count;i++){
    pos.setX(i,end.getX(i)?pos.getX(i)*width/12:Math.sign(pos.getX(i))*23.5);
    pos.setZ(i,(pos.getZ(i)-15)*length/811);
    const x=pos.getX(i),z=pos.getZ(i);
    if(end.getX(i))continue;
    block(x,.05,z,.76,.1,.76,0x69685e);
    block(x,.15,z,.27,.17,.27,0xf2a72f);
    block(x,.265,z,.36,.09,.36,0xfff7cf);
  }
  const fixtures=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.74}),pieces.length);
  fixtures.name='NZQN · North apron buildings';
  pieces.forEach(({matrix,color},i)=>{fixtures.setMatrixAt(i,matrix);fixtures.setColorAt(i,color);});
  fixtures.castShadow=fixtures.receiveShadow=true;
  field.add(fixtures);
  lights.add(lamps);
  lights.visible=false;
  field.add(lights);
  return lights;
}
