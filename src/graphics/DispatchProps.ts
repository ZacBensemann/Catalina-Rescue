import * as T from 'three';
import {FuelDepot} from '../entities/FuelDepot';
import {CoastalRadar} from '../entities/CoastalRadar';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {createCarrier} from '../world/Carrier';
import {Volcano} from './Volcano';
import {FireScene} from './FireScene';
import {fjordInterceptor} from './FjordScene';
import {freightPier} from './FreightDepot';
import {FormationShow} from './FormationShow';
import {arch,stoneAt} from './NatureArch';
import {guideMesh,setGuide} from './NatureScene';
import {gateHalfHeight} from '../game/CanyonGate';
import {dressCave} from './CaveSurface';
import {itinerary} from '../game/NatureRoutes';
import {readPacificMap} from '../world/PacificMaps';
import {NatureWeather} from './NatureWeather';
import {WeatherSystem} from '../physics/WeatherSystem';
import type {DispatchOptions} from './DispatchScene';
import {milfordViews,wanakaViews} from './DispatchLandscape';

// Bake static fittings together. Each independently moving object gets one
// draw and has no texture, material or geometry dependencies on a flight.
class Paint {
  private parts:T.BufferGeometry[]=[];
  shape(g:T.BufferGeometry,color:number,x:number,y:number,z:number,bank=0,heading=0){
    g.rotateZ(bank).rotateY(heading).translate(x,y,z);
    g.deleteAttribute('uv');
    const rgb=new T.Color(color);
    const tint=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<tint.length;i+=3)rgb.toArray(tint,i);
    g.setAttribute('color',new T.BufferAttribute(tint,3));
    this.parts.push(g);
  }
  box(c:number,x:number,y:number,z:number,w:number,h:number,l:number,bank=0,heading=0){
    this.shape(new T.BoxGeometry(w,h,l),c,x,y,z,bank,heading);
  }
  oval(c:number,x:number,y:number,z:number,w:number,h:number,l:number){
    this.shape(new T.SphereGeometry(1,12,6).scale(w,h,l),c,x,y,z);
  }
  finish(name:string,unlit=false){
    const geometry=mergeGeometries(this.parts);
    for(const part of this.parts)part.dispose();
    this.parts.length=0;
    const material=unlit?new T.MeshBasicMaterial({vertexColors:true,toneMapped:false}):
      new T.MeshStandardMaterial({vertexColors:true,roughness:.72});
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;
    mesh.receiveShadow=true;
    return mesh;
  }
}

function fighter(parked:boolean){
  const p=new Paint();
  const coat=0x284969,chalk=0xe6e6d6,amber=0xffbe37;
  p.oval(coat,0,0,.48,.72,.69,4.8);
  p.oval(0x9cafa8,0,-.24,.1,.68,.53,3.88);
  p.oval(0x344c54,0,.71,.54,.51,.63,1.1);
  p.oval(0x90baca,0,.84,.36,.45,.49,.9);
  p.shape(new T.CylinderGeometry(.74,.73,1.36,12).rotateX(Math.PI/2),coat,0,0,-3.04);
  p.shape(new T.CylinderGeometry(.74,.74,.2,12).rotateX(Math.PI/2),amber,0,0,-3.68);
  p.oval(0x172734,0,0,-3.76,.59,.59,.16);
  p.oval(0xa9b4ba,0,0,-3.95,.25,.25,.4);
  p.oval(coat,0,.31,4.4,2.25,.13,.79);
  p.oval(coat,0,1,4.42,.11,1.26,.7);
  p.box(chalk,0,1.56,4.42,.21,.28,1.22);
  for(const s of [-1,1]){
    p.box(coat,s*1.04,-.35,-.51,2.25,.29,2.56,-s*.27);
    p.box(coat,s*4,-.19,-.35,4.2,.22,1.88,s*.216);
    p.oval(coat,s*5.99,.245,-.35,.33,.12,.91);
    p.box(chalk,s*4.82,0,-.35,.52,.24,1.9,s*.216);
    p.box(amber,s*5.33,.107,-.35,.18,.24,1.9,s*.216);
    p.oval(s===1?0x29df9b:0xff3428,s*6.23,.25,-.35,.09,.085,.18);
    for(let i=0;i<3;i++)p.box(0x21282b,s*(2.8+i*.22),-.45+i*.048,-1.39,.065,.065,.32);
  }
  if(parked){
    for(const s of [-1,1]){
      p.box(0x839094,s*1.63,-.89,-1.37,.1,1.25,.1);
      p.oval(0x232526,s*1.63,-1.2,-1.37,.16,.35,.35);
    }
    p.box(0x839094,0,-.62,3.83,.1,1.5,.1);
    p.oval(0x232526,0,-1.35,3.83,.1,.2,.2);
    for(let i=0;i<3;i++){
      const a=i*2*Math.PI/3;
      p.box(0x252b2a,-.82*Math.sin(a),.82*Math.cos(a),-3.89,.14,1.47,.055,a);
    }
  }
  return p.finish('Flight escort');
}

function transport(p:Paint,x:number,z:number){
  const grey=0x657679,ivory=0xe1dfce,iron=0x2b373d;
  p.oval(iron,x,1,z,8.5,5.4,47);
  p.box(grey,x,4,z,13,4.5,60);
  p.box(0x84604a,x,6.4,z,13,.4,60);
  for(let i=0;i<3;i++)p.box(0x796c55,x,7.2,z-21+i*10,10,1.8,7);
  p.box(ivory,x,9,z+10,11,9,11);
  p.box(iron,x,12,z+9,11.5,1.55,11);
  p.box(ivory,x,13.6,z+9,12,1,12);
  p.box(0xbb4e32,x,14,z+19,5,11,5);
  p.box(iron,x,20,z+19,5,2,5);
  for(const dz of [-16,26]){
    p.box(iron,x,13,z+dz,.61,19,.61);
    p.box(iron,x,20,z+dz,8,.4,.4);
  }
  for(const s of [-1,1]){
    p.box(0xc4e4da,x+s*11,.65,z+33,2.2,.22,96,0,s*.16);
    p.box(0xc4e4da,x+s*4,.65,z+69,4,.23,51);
  }
}

// At dispatch distance the whole raft is about as wide as a menu icon.
// Keep the chamber bands, dark floor and raised glove legible at that size.
function rescueDinghy(p:Paint,x:number,z:number){
  const orange=0xff5910,yellow=0xffbd14,web=0x1d2d35,ivory=0xfff4d6;
  const suit=0x4e5d43,leather=0x432d22,heading=Math.atan2(-x,-z);
  const part=(g:T.BufferGeometry,color:number)=>p.shape(g,color,x,0,z,0,heading);
  const box=(color:number,u:number,y:number,v:number,w:number,h:number,d:number,roll=0)=>
    part(new T.BoxGeometry(w,h,d).rotateZ(roll).translate(u,y,v),color);
  const arc=Math.PI/4;
  for(let i=0;i<8;i++){
    // Split the bands into the tube itself so they never flicker in motion.
    for(const band of [false,true]){
      const g=new T.TorusGeometry(4.56,1.28,6,band?1:3,arc*(band?.17:.83));
      part(g.rotateZ(arc*(i+(band?.83:0))).rotateX(Math.PI/2)
        .scale(1.34,.86,.89).translate(0,.90,0),
        band?(i%2?ivory:web):(i%4===0?orange:yellow));
    }
  }
  part(new T.CylinderGeometry(4.12,4.12,.52,16).scale(1.34,1,.89).translate(0,.74,0),web);
  box(orange,2.65,1.49,-.2,1.37,.98,2.1);
  for(const v of [-.84,.44])box(web,2.65,1.51,v,1.43,1.04,.2);
  // Seated pilot in the same olive suit and gold vest as the rescue pods.
  for(const side of [-1,1]){
    box(suit,-.94+side*.42,1.49,1.01,.68,.73,1.74);
    box(leather,-.94+side*.42,1.36,1.98,.61,.61,.82);
  }
  part(new T.CylinderGeometry(.98,.72,1.93,7).scale(1,1,.73).translate(-.94,2.62,0),suit);
  for(const side of [-1,1]){
    box(orange,-.94+side*.4,2.89,.56,.69,1.51,.46,side*.12);
    box(ivory,-.94+side*.43,3.24,.8,.55,.17,.04);
  }
  box(web,-.94,2.45,.82,1.66,.2,.08);
  box(suit,.2,2.81,.19,.5,1.44,.55,.34);
  part(new T.SphereGeometry(.63,7,5).scale(.9,1.13,1).translate(-.94,4.04,.12),0xe9a26b);
  part(new T.SphereGeometry(.65,7,3,0,Math.PI*2,0,Math.PI/2).translate(-.94,4.17,.08),ivory);
  box(web,-.94,4.15,.66,1.1,.29,.17);
  box(suit,-2.15,3.95,0,.59,1.89,.61,.79);
  box(suit,-2.94,5.17,0,.49,1.48,.53,.22);
  box(ivory,-3.06,5.74,0,.56,.31,.56,.22);
  box(leather,-3.16,6.21,0,.55,.76,.48,.15);
  // Burn the signal off the opposite gunwale, clear of the raised arm.
  box(orange,5.94,2.19,0,1.22,.67,.81);
  return new T.Vector3(5.94,2.53,0).applyAxisAngle(T.Object3D.DEFAULT_UP,heading)
    .add(new T.Vector3(x,0,z));
}

function airfield(queenstown=false){
  const p=new Paint(),white=0xf2eee0;
  const length=queenstown?1891:1020;
  const edge=queenstown?22.5:20;
  p.shape(new T.CylinderGeometry(1,1.1,13,34).scale(348,1,queenstown?1180:800),
    queenstown?0x91864f:0x6f8747,0,-2.7,0);
  p.box(queenstown?0x363b40:0x484948,0,3.87,0,edge*2,.22,length);
  p.box(0x8c9081,-91,3.87,-29,145,.21,375);
  for(const s of [-1,1]){
    p.box(white,s*(edge-1.1),3.995,0,.34,.01,length-5);
    for(let i=0;i<6;i++)p.box(white,s*(1.8+i*2.8),3.995,19,1.65,.01,17);
    for(let z=queenstown?-928:-480;z<(queenstown?940:500);z+=36){
      p.box(0x667775,s*(edge+1),4.15,z,.42,.7,.42);
      p.box(white,s*(edge+1),4.6,z,.34,.32,.34);
    }
  }
  for(let z=queenstown?-910:-490;z<(queenstown?920:500);z+=35)p.box(white,0,3.995,z,.48,.01,17);
  for(let i=0;i<6;i++){
    const z=-155+52*i;
    p.box(0x9aaba4,-118,10,z,44,13,41);
    p.box(0x39444b,-95.8,9,z,.6,10.6,35);
    p.box(0x728997,-95.4,13,z,.48,1.35,34);
    for(const s of [-1,1])p.shape(new T.BoxGeometry(46,.55,22.2).rotateX(s*.14),0x607780,-118,17.9,z+s*10.8);
    p.box(0xe8bc43,-70,3.99,z,50,.01,.34);
  }
  p.box(white,-68,14,-181,9,21,9);
  p.box(0x263f49,-68,25,-181,13,5,13);
  p.box(white,-68,28,-181,15,1,15);
  p.box(0xc3462d,-68,32,-181,.6,9,.6);
  for(let i=0;i<97;i++){
    const t=i*2.4;
    p.shape(new T.ConeGeometry(4+i%4,14+i%9,6),i%2?0x304f38:0x456337,
      Math.cos(t)*252,10,Math.sin(t)*595);
  }
  return p.finish(queenstown?'Queenstown · NZQN runway 05/23':'Motueka strip');
}

function milfordScenery(start:string){
  const p=new Paint(),white=0xf0f1e3;
  if(start==='bay'||start==='falls'||start==='peaks'){
    // Small excursion launches under the cliffs give a sense of scale.
    for(const [x,z,h] of [[-94,-777,.29],[147,-1365,-.38],[29,-1970,.22]]){
      const hull=(w:number,height:number,d:number,y:number,c:number)=>
        p.box(c,x,y,z,w,height,d,0,h);
      hull(9,3,34,1,0x112d39);
      hull(9.6,1.2,35,2.5,white);
      hull(8,4.2,25,4.8,white);
      for(const y of [4,6])hull(8.1,1.3,25.2,y,0x234256);
      hull(9,.42,27,7.1,white);
      hull(5,2,8,8.2,white);
      hull(.35,5,.35,11,0xffbf5b);
      for(const s of [-1,1]){
        const wake=new T.PlaneGeometry(3,65).rotateX(-Math.PI/2)
          .rotateY(s*.21).translate(s*11,.3,40).rotateY(h);
        p.shape(wake,0x83b7b4,x,0,z);
      }
    }
    const boats=p.finish('Piopiotahi · scenic launches');
    boats.rotation.y=milfordViews[start].yaw;
    return boats;
  }
  // NZMF 11/29. Keep the narrow sealed strip and terminal on a forested
  // alluvial apron, with the water on the threshold side.
  for(let i=0;i<3;i++){
    const terrace=new T.CylinderGeometry(1,1.05,7,38).scale(344-17*i,1,624-24*i);
    p.shape(terrace,[0x6b7978,0x737b60,0x526d36][i],42,-1.5+i*.9,-39);
  }
  p.box(0x778256,3,3.84,0,72,.08,811);
  p.box(0x343c41,0,3.91,0,16,.16,767);
  p.box(0x647071,92,3.88,-34,102,.16,352);
  for(let k=-10;k<=10;k++)p.box(white,0,4,34*k,.48,.01,15);
  for(const s of [-1,1]){
    p.box(white,s*7.55,4,0,.21,.01,758);
    for(const z of [-371,371])for(let j=0;j<3;j++)p.box(white,s*(1.4+2*j),4,z,1.2,.01,16);
    for(let z=-362;z<=362;z+=24)p.box(white,s*9,4.23,z,.42,.6,.42);
    p.box(0x626c6a,28,3.9,s*114,42,.16,13);
    p.box(0xe6b845,28,4,s*114,42,.02,.36);
  }
  for(let k=0;k<4;k++){
    const z=-162+65*k;
    p.box(0x999f99,119,9,z,30,10,55);
    p.box(0x203338,103.9,8.8,z,.3,8.8,49);
    for(const s of [-1,1])p.shape(new T.BoxGeometry(33,.66,29).rotateX(.18*s),
      k===1?0x933f2b:0x354b52,119,16.5,z+s*14);
  }
  p.box(white,89,11,92,8.5,14,8.5);
  p.box(0x28444f,89,20,92,12,5,12);
  p.box(white,89,23,92,14,1,14);
  for(let i=0;i<185;i++){
    const a=i*2.4,r=.73+.24*Math.sin(i*19)**2,h=13+11*Math.cos(i*7)**2;
    const x=42+280*r*Math.cos(a),z=-39+550*r*Math.sin(a);
    if(Math.abs(x)<53 || (x>0 && x<154 && Math.abs(z)<240))continue;
    p.shape(new T.ConeGeometry(7+i%5,h,6),[0x264332,0x35563b,0x49673f][i%3],x,3+h/2,z);
  }
  const field=p.finish('Milford Sound · NZMF');
  if(start==='air')field.position.z=-890;
  return field;
}

function poplar(p:Paint,x:number,z:number,base:number,i:number){
  const h=12+Math.sin(i*14.7)*2.5+(i%5);
  const radius=h*.16;
  p.box(0x594330,x,base+h*.21,z,.46,h*.42,.46);
  const tint=[0xc4891f,0xe7ad2d,0xcc7019,0xe7be40,0xa89934][i%5];
  p.shape(new T.SphereGeometry(1,6,5).scale(radius,h*.405,radius*.9),
    tint,x,base+h*.61,z,Math.sin(i*4)*.055);
  p.shape(new T.SphereGeometry(1,5,4).scale(radius*.71,h*.28,radius*.68),
    0xffc747,x-radius*.35,base+h*.77,z-radius*.15);
}

// Aerial view of the dry terraces beside NZWF. All paddocks share edges
// and the same draw as the runway. Sloping gravel margins meet the lake.
function wanakaTerraces(p:Paint){
  let seed=723;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pasture=[0x908341,0xb89756,0x7b8544,0x8e914c,0x947543,0x758445,0xb7a363,0xa28a49];
  const xs=[-1050,-845,-620,-455,-294,-214,-88,153,328,528,760,980];
  const zs=[-1230,-960,-805,-635,-406,-184,60,260,460,631,727,918,1140];
  const flat=(x:number,z:number)=>new T.Vector3(x,3.8,z);
  function quad(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3,color:number){
    const g=new T.BufferGeometry().setFromPoints([a,b,c,d]);
    g.setIndex([0,1,2,0,2,3]);
    g.computeVertexNormals();
    p.shape(g,color,0,0,0);
  }
  const rows=zs.map(rowZ=>xs.map(x=>{
    let z=rowZ;
    const edge=Math.abs(x)>760 || Math.abs(z)>918;
    // Taper whole rows at the water rather than pushing individual corner
    // points through adjacent parcels and reversing their winding.
    if(Math.abs(z)>918){
      x*=1-Math.max(0,Math.abs(z)-920)*.00055;
      z+=random()*78-39-Math.sign(z)*Math.abs(x)*.09;
    }
    if(Math.abs(x)>760)x+=72*random()-36;
    if(!edge && (Math.abs(x)>310 || Math.abs(z)>720)){
      x+=random()*54-27;
      z+=random()*68-34;
    }
    return flat(x,z);
  }));
  for(let j=1;j<rows.length;j++){
    for(let i=1;i<xs.length;i++){
      const a=rows[j-1][i-1],b=rows[j][i-1],c=rows[j][i],d=rows[j-1][i];
      const strip=i===7 && j>=4 && j<=9;
      const tint=strip?0x9b914f:pasture[Math.floor(random()*pasture.length)];
      const furrows=!strip && (i+j*2)%4===0;
      if(!furrows)quad(a,b,c,d,tint);
      else for(let k=0;k<16;k++){
        const t=k/16,u=(k+1)/16;
        quad(a.clone().lerp(d,t),b.clone().lerp(c,t),b.clone().lerp(c,u),a.clone().lerp(d,u),k%2?tint:0x87904e);
      }
    }
  }
  const shore=[...rows[0],...rows.slice(1).map(r=>r[r.length-1]),
    ...rows[rows.length-1].slice(0,-1).reverse(),...rows.slice(1,-1).reverse().map(r=>r[0])];
  for(let i=0;i<shore.length;i++){
    const a=shore[i],b=shore[(i+1)%shore.length];
    quad(a,b,b.clone().multiplyScalar(1.04).setY(-1),a.clone().multiplyScalar(1.04).setY(-1),0xb4a078);
  }
  // The road skirts the airfield, then bends around the southern fields.
  const bends=[[-263,-939],[-263,-418],[-238,-176],[-238,550],[-300,720],[-655,899]];
  for(let i=1;i<bends.length;i++){
    const [x,z]=bends[i-1],[xx,zz]=bends[i],yaw=Math.atan2(xx-x,zz-z);
    for(const verge of [true,false])p.shape(new T.PlaneGeometry(verge?14:8,Math.hypot(xx-x,zz-z)+4)
      .rotateX(-Math.PI/2),verge?0xc4ac78:0x67665a,(x+xx)/2,verge?3.91:4.01,(z+zz)/2,0,yaw);
  }
  // Cypress shelter belts have long, cool shadows baked into the ground.
  for(const [x,z,dx,dz,n] of [[-297,-393,0,13,31],[-608,252,12,0,24],[-446,475,0,12,20],
    [-217,477,0,11,14],[-286,718,14,0,32],[181,-622,0,14,25],[211,450,14,0,23],[-423,-813,13,0,41]]){
    for(let i=0;i<n;i++){
      const px=x+i*dx+random()*5,pz=z+i*dz+random()*5,h=11+random()*12;
      p.shape(new T.ConeGeometry(6+random()*3,h,5),i%3?0x344932:0x535b32,px,3.8+h/2,pz);
      p.shape(new T.CircleGeometry(1,6).scale(5,h*.74,1).rotateX(-Math.PI/2),
        0x545434,px+h*.51,3.92,pz+h*.32,0,1.02);
    }
  }
  for(const [x,z] of [[-347,502],[-530,-359],[256,397],[-356,602]]){
    p.box(0xd0bb93,x,8,z,31,8.5,17);
    for(const s of [-1,1])p.shape(new T.BoxGeometry(33,.9,10).rotateX(.32*s),
      x===-347?0x934a32:0x758184,x,13.6,z+s*4.6);
  }
  // Repeat the jump mat's white and orange outer panels and blue core.
  const tau=Math.PI*2;
  const ring=(r:number,R:number,tint:number,a=0,arc=tau)=>{
    p.shape(new T.RingGeometry(r,R,Math.ceil(64*arc/tau),1,a,arc).rotateX(-Math.PI/2),
      tint,-148,4.05,348);
  };
  const navy=0x103657,orange=0xff5718,snow=0xfff9eb;
  ring(0,7,orange);ring(7,11,snow);ring(11,18,0x007e9e);ring(18,22,orange);ring(22,25,snow);
  ring(43,46,navy);
  for(let i=0;i<24;i++)ring(46,51,i%2?orange:snow,i*tau/24,tau/24);
  for(let i=0;i<8;i++)for(const s of [-1,1]){
    const panel=new T.BoxGeometry(3,.04,11).rotateY(s*.64).translate(s*3,0,34).rotateY(i*tau/8);
    p.shape(panel,i%2?0x086984:snow,-148,4.05,348);
  }
}

// The strip runs down local -Z, as do the preview aircraft. Keep the
// approach view over the threshold and move the hangars to the far side.
function wanakaField(start:string){
  const p=new Paint(),white=0xeee9d6;
  if(start==='air')wanakaTerraces(p);
  else p.shape(new T.CylinderGeometry(1,1.06,14,36).scale(720,1,1140),0x977c46,0,-3.2,0);
  p.box(0x818244,-56,3.86,0,48,.12,1020);
  p.box(0x383e42,0,3.89,0,30,.18,1200);
  p.box(0x807e6e,93,3.86,-52,96,.18,344);
  for(const side of [-1,1]){
    p.box(white,side*14.42,4,0,.24,.015,1197);
    for(let z=-580;z<=580;z+=55){
      p.box(white,side*16,4.16,z,.38,.7,.38);
      p.box(0xe9bb3c,-56+side*24,4.09,z*.84,1,.4,2.2);
    }
    for(const end of [-555,555])for(let j=0;j<5;j++)p.box(white,side*(1.7+j*2.47),4,end,1.48,.015,19);
    p.box(white,side*3,4,533,1.15,.015,9);
    p.box(white,side*3-.56,4,528.65,2.25,.015,1.2);
  }
  for(let z=-508;z<555;z+=39)p.box(white,0,4,z,.52,.015,18);
  for(let j=0;j<5;j++){
    const z=-174+j*64;
    p.box(j%2?0x859097:0xc2bda9,108,10,z,43,12.6,54);
    p.box(0x263944,86,9.65,z,1.3,10.8,46);
    for(let k=-3;k<=3;k++)p.box(0x81929b,85.2,10,z+k*6.4,.46,10.9,.24);
    p.box(0x8aaabd,85.3,13,z,.6,1.1,45);
    for(const s of [-1,1]){
      const roof=new T.BoxGeometry(46,.72,28.6).rotateX(s*.16);
      p.shape(roof,j===2?0x913d28:0x4b5f66,108,18.35,z+s*13.8);
    }
    p.box(0xbcb690,45,3.86,z,61,.18,17);
    p.box(0xf1c04b,45,3.98,z,60,.02,.3);
  }
  // Striped windsock, windbreaks and a low row of tussock-coloured hangars.
  p.box(white,33,8.6,-46,.17,9.6,.17);
  for(let j=0;j<6;j++){
    const tube=new T.CylinderGeometry(.53-j*.052,.58-j*.052,.75,8).rotateZ(-Math.PI/2-.13);
    p.shape(tube,j%2?white:0xe54c22,33.37+j*.74,13.29-j*.097,-46);
  }
  for(let i=0;i<38;i++){
    poplar(p,55+Math.sin(i)*2,-225-i*7.5,3.8,i);
    poplar(p,-108+Math.cos(i)*3,-160+i*10,3.8,i+3);
  }
  for(let i=0;i<10;i++)poplar(p,48+i*3.6,-18-i*.12,3.8,i+7);
  const field=p.finish('Wānaka · NZWF 11/29 and grass strip');
  if(start==='air')field.position.z=-1130;
  return field;
}

function wanakaShore(start:string){
  const p=new Paint(),bay=start==='bay';
  const x=bay?-128:202,z=bay?-770:-1180;
  // Three overlapping benches give the gravel spit a pale waterline.
  for(let i=0;i<3;i++){
    const radius=1-i*.07;
    p.shape(new T.CylinderGeometry(1,1.14,7,26).scale(247*radius,1,91*radius),
      [0x8b9287,0xc6b587,0x77743a][i],x+i*4,-2.6+i*1.53,z-i*3,0,bay?.34:-.45);
  }
  for(let i=0;i<39;i++){
    const d=6*i-114;
    poplar(p,x+d,z-d*Math.tan(bay?.34:-.45)+Math.sin(i)*21,3.9,i);
  }
  if(bay){
    for(let i=0;i<6;i++){
      const sx=42+i*18,sz=-560+i*36;
      p.oval(0xf8f5dc,sx,1,sz,3.1,1.8,8.4);
      p.box(0xb9b39f,sx,8,sz,.28,16,.28);
      p.shape(new T.ConeGeometry(3.1,13,4).scale(1,1,.1),i===2?0xef5333:0xf7f5db,sx+2,9,sz,.27);
    }
  }
  const coast=p.finish(bay?'Glendhu Bay · autumn moorings':'Hāwea · poplar spit');
  coast.rotation.y=wanakaViews[start].yaw;
  return coast;
}

function circuit(){
  const p=new Paint();
  for(let i=1;i<=3;i++){
    const x=-86*i,z=-68*i,y=120+12*i;
    p.shape(new T.TorusGeometry(38,1.1,6,56),i===1?0xffb236:0x8fdfd8,x,y,z,0,.76);
    for(let j=0;j<8;j++)p.shape(new T.TorusGeometry(38,1.32,5,4,Math.PI/20),0xfff9d8,x,y,z,j*Math.PI/4,.76);
  }
  return p.finish('Circuit gates',true);
}

// A small, wind-bent rescue flare. One billboard with feathered smoke puffs,
// shared by all animation frames, instead of a transparent mesh per particle.
function smoke(){
  const canvas=document.createElement('canvas');
  canvas.width=128; canvas.height=256;
  const ctx=canvas.getContext('2d')!;
  for(let i=0;i<65;i++){
    const f=i/65, r=6+29*f;
    const x=38+49*f*f+Math.sin(i*.49)*r*.42, y=252-220*f;
    const gradient=ctx.createRadialGradient(x,y,0,x,y,r);
    gradient.addColorStop(0,'#ff6916');
    gradient.addColorStop(.55,'#ff5715a6');
    gradient.addColorStop(1,'#ff3b0000');
    ctx.globalAlpha=(1-f)*.85;
    ctx.fillStyle=gradient;
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const plume=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,toneMapped:false}));
  plume.center.set(.3,0);
  plume.scale.set(51,102,1);
  plume.position.set(-350,2,-286);
  return plume;
}

// Build a single dark, fluted cone. Sample the same triangles for the lava
// so its channels stay on the rock even when the preview is rescaled.
function eruption(root:T.Group){
  const size=1440, segments=72, stride=segments+1, step=2*size/segments;
  const cone=new T.PlaneGeometry(2*size,2*size,segments,segments).rotateX(-Math.PI/2);
  const pos=cone.attributes.position;
  const colours=new T.BufferAttribute(new Float32Array(3*pos.count),3);
  const stone=new T.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i);
    const r=Math.hypot(x,z)/1200,a=Math.atan2(z,x);
    const ridge=Math.sin(10*a+1.8*r)+.55*Math.sin(19*a-4*r)+.34*Math.cos(37*a);
    const slope=Math.max(0,1-r*(1+.086*ridge));
    const height=1090*slope**1.45-22+Math.min(1,r*9)*12*Math.sin(i*12.7);
    pos.setY(i,height);
    stone.setHex(height<65?0x46443c:0x403738).multiplyScalar(.88+.23*ridge);
    const glow=Math.max(0,1-5*r)**3;
    colours.setXYZ(i,stone.r+3*glow,stone.g+.28*glow,stone.b);
  }
  cone.setAttribute('color',colours);
  cone.computeVertexNormals();
  root.add(new T.Mesh(cone,new T.MeshLambertMaterial({vertexColors:true,flatShading:true})));
  const height=(x:number,z:number)=>{
    const u=(x+size)/step,v=(z+size)/step;
    if(u<0 || v<0 || u>=segments || v>=segments)return -22;
    const i=Math.floor(u)+stride*Math.floor(v),dx=u%1,dz=v%1;
    const a=pos.getY(i),b=pos.getY(i+stride),c=pos.getY(i+stride+1),d=pos.getY(i+1);
    return dx+dz<=1?a+(b-a)*dz+(d-a)*dx:c+(b-c)*(1-dx)+(d-c)*(1-dz);
  };
  return new Volcano(root,{x:0,y:height(0,0),z:0},height,new T.Vector3(-.699,.52,-.49));
}

// A ridge behind the hero aircraft, in the same coordinate frame as the
// dispatch ocean. Use the flight renderer for all fire and smoke effects.
function fireRidge(root:T.Group){
  const segments=86;
  const terrain=new T.PlaneGeometry(450,450,segments,segments).rotateX(-Math.PI/2);
  const height=(x:number,z:number)=>{
    const dx=x+254,dz=z+112;
    const shoulder=Math.max(0,1-Math.hypot(dx,dz)/185);
    const hill= -13+Math.pow(shoulder,.85)*(145+8*Math.sin(x*.073)+5*Math.cos(z*.141)
      +6*Math.sin((x+z)*.18)+3*Math.sin(x*.71+z*.26));
    return T.MathUtils.lerp(68,hill,T.MathUtils.smoothstep(Math.hypot(x+180,z+69),20,44));
  };
  const pos=terrain.attributes.position;
  const colors=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  const color=new T.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i)-254,z=pos.getZ(i)-112,y=height(x,z);
    pos.setXYZ(i,x,y,z);
    color.setHex(y<9?0xe7c48c:y>83?0x525533:0x386038).multiplyScalar(.85+.35*Math.cos(x+z));
    colors.setXYZ(i,color.r,color.g,color.b);
  }
  terrain.setAttribute('color',colors);
  terrain.computeVertexNormals();
  root.add(new T.Mesh(terrain,new T.MeshLambertMaterial({vertexColors:true,flatShading:true})));
  const forest=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
    new T.MeshLambertMaterial({flatShading:true}),680);
  const tree=new T.Object3D();
  let planted=0;
  for(let i=0;i<forest.count;i++){
    const a=i*2.39996,r=5.9*Math.sqrt(i)+5*Math.sin(235*i);
    const x=-254+Math.cos(a)*r,z=-112+Math.sin(a)*r,y=height(x,z);
    if(y<8||y>103 || Math.hypot(x+180,z+69)<24)continue;
    const size=5.1+2.7*Math.sin(i*13);
    tree.position.set(x,y+size*.37,z);
    tree.scale.set(size,size*1.35,size);
    tree.rotation.y=a;
    tree.updateMatrix();
    forest.setMatrixAt(planted,tree.matrix);
    forest.setColorAt(planted++,color.setHex(i%3?0x4c7539:0x79812e).multiplyScalar(.89+.35*Math.sin(i)));
  }
  forest.count=planted;
  root.add(forest);
  const spot=(x:number,z:number)=>({x,z,y:height(x,z)});
  const cells=[[-245,-75],[-251,-109],[-253,-143],[-219,-106]].map(([x,z])=>({
    ...spot(x,z),heat:.88,wet:0
  }));
  const front={cells,village:spot(-180,-69),windX:-6,windZ:4,radius:38,drops:[],scooping:false};
  const scene=new FireScene(root,height,new T.Vector3(-.699,.52,-.49));
  return {update:(t:number)=>scene.update(t+5,front,root.position,root.position),dispose:()=>scene.dispose()};
}

function canyon(root:T.Group,map:string,reverse=false){
  const {origin,gates}=itinerary('canyon',readPacificMap(map),reverse?1:0,()=>0);
  const first=gates[0];
  const yaw=Math.atan2(origin.x-first.x,origin.z-first.z);
  const material=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.95});
  dressCave(material);
  let height=0;
  for(let i=0;i<2;i++){
    const gate=gates[i];
    if(gate.maneuver){
      const cue=guideMesh(new T.Color(0x8ef7ed));
      setGuide(cue,gate);
      cue.position.set(gate.x,gate.y,gate.z);
      cue.scale.set(gate.radius,gateHalfHeight(gate),1);
      cue.rotation.y=Math.atan2(gate.nx,gate.nz);
      cue.visible=true;
      root.add(cue);
      continue;
    }
    const stone=new T.Mesh(arch(gate,i),material);
    stone.name=gate.name;
    stone.position.set(gate.x,0,gate.z);
    stone.rotation.y=Math.atan2(gate.nx,gate.nz);
    if(!i){
      stone.geometry.computeBoundingBox();
      height=stone.geometry.boundingBox!.max.y-gate.y;
    }
    root.add(stone);
    // Widen the in-flight dashed guide slightly for the reduced menu scale.
    const points:number[]=[];
    for(let j=0;j<48;j++){
      for(const k of [0,1,2,0,2,3]){
        const a=(j+(k===1||k===2 ? .72 : 0))*Math.PI/24;
        const band=k<2?-1.25:1.25;
        const x=Math.cos(a)*(.66*gate.radius+band);
        const y=Math.min(Math.sin(a)*(.73*gate.y+band),stoneAt(gate,x,i)-7-gate.y);
        points.push(x,y,0);
      }
    }
    for(const side of [-1,1]){
      const a=side*.38*gate.radius,b=side*.58*gate.radius;
      points.push(a,-1.6,0,b,-1.6,0,b,1.6,0,a,-1.6,0,b,1.6,0,a,1.6,0);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
    const guide=new T.Mesh(geometry,new T.MeshBasicMaterial({
      color:i?0x8ef7ed:0xffbd36,toneMapped:false,side:T.DoubleSide
    }));
    guide.position.y=gate.y;
    stone.add(guide);
  }
  return {first,yaw,height};
}

// Separate the sea-level wake from the pitching hull. A single translucent
// surface carries the bow waves, two propeller trails and spreading foam.
function recoveryDeck(root:T.Group){
  const ship=createCarrier();
  const paint=new Paint();
  // Match the three traps and offset landing lane in RecoveryDeck.
  for(const z of [90,78,66]){
    paint.box(0x262627,-2,18.18,z,29,.22,.32);
    for(const x of [-16.5,12.5])paint.box(0xffaf33,x,18.2,z,1,.35,.8);
  }
  for(const side of [-1,1]){
    for(let i=0;i<11;i++)paint.box(0xffe8a0,-4+side*11,18.19,130-i*9,.44,.3,1.6);
    for(let i=0;i<7;i++)paint.box(0xff4c22,side*(11+i*1.2),18.15,135,.9,.42,.72);
  }
  // The recovery camera sees straight into the aft hangar. Add its
  // shutter, catwalk, trusses and stern number to the same static batch.
  const iron=0x283a43,rail=0x96a9ae;
  paint.box(iron,0,12.5,127.3,16,6.1,.5);
  for(let i=0;i<8;i++)paint.box(0x556773,0,10.2+i*.64,127.62,13.8,.52,.12);
  paint.box(rail,0,9,128.8,21,.46,4);
  for(const y of [9.8,10.45])paint.box(rail,0,y,130.74,21,.09,.09);
  for(let x=-10;x<=10;x+=2)paint.box(rail,x,9.67,130.74,.09,1.5,.09);
  paint.box(0x2f424a,0,1.16,127.18,18,1.85,.18);
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const foot=5+i*2.4,span=4+i*2.1;
      paint.box(iron,side*(foot+span/2),12.5,129,.47,Math.hypot(7,span),.65,-side*Math.atan2(span,7));
      paint.box(0xffcc7d,side*(2+i*2.2),15.59,129.32,.91,.26,.4);
    }
    for(let i=0;i<4;i++)paint.oval(iron,side*(3.3+i*1.37),6.75,127.22,.28,.28,.18);
  }
  for(const [x,y,w,h,roll] of [[-1.65,6.2,.44,2.1,0],[-.55,5.45,.44,3.35,0],[-1.1,5.2,1.54,.44,0],
    [1.22,6.92,1.78,.44,0],[1.43,5.4,.45,3.24,-.34]]){
    paint.box(0xb7c4bd,x,y,127.26,w,h,.12,roll);
  }
  // The stern approach also shows the signal officer at the same station
  // as RecoveryDeck. Keep the paddles level for the lined-up preview.
  for(const s of [-1,1]){
    paint.box(iron,-18.6+s*.17,18.46,112,.22,.92,.29);
    paint.box(0x334960,-18.6+s*.57,19.34,112,.68,.16,.18);
    paint.box(0xff5818,-18.6+s*1.07,19.34,112,.38,.34,.05);
    paint.box(0xffdd58,-18.6+s*1.07,19.34,112.03,.24,.2,.02);
  }
  paint.box(0xffca1c,-18.6,19.12,112,.56,.65,.39);
  paint.box(0x8c5432,-18.6,19.57,112,.28,.32,.28);
  paint.box(0xfff5d8,-18.6,19.77,112,.36,.17,.36);
  ship.add(paint.finish('Arresting wires and landing lights',true));
  const data=new Uint8Array(128*128);
  let seed=31;
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  const spray=new T.DataTexture(data,128,128,T.RedFormat);
  spray.wrapS=spray.wrapT=T.RepeatWrapping;
  spray.magFilter=spray.minFilter=T.LinearFilter;
  spray.needsUpdate=true;
  const time={value:0};
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{time,grain:{value:spray}},
    vertexShader:`
      varying vec2 metres;
      void main(){
        metres=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 metres;
      uniform sampler2D grain;
      uniform float time;
      void main(){
        vec2 p=metres-vec2(0.,time*13.);
        float n=texture2D(grain,p*vec2(.004,.002)).r*.62+
                texture2D(grain,p*vec2(.019,.011)).r*.38;
        float x=abs(metres.x+3.*(n-.5));
        float aft=metres.y-125.;
        float edge=abs(x-14.-max(0.,metres.y+70.)*.085);
        float wall=(1.-smoothstep(.5,6.,edge))*smoothstep(-130.,-65.,metres.y);
        float gap=abs(x-5.-max(0.,aft)*.054);
        float churn=smoothstep(-1.,7.,aft)*(1.-smoothstep(1.,7.+max(0.,aft)*.08,gap));
        float foam=max(wall,churn)*(1.-smoothstep(10.,140.,aft));
        if(foam<.01)discard;
        gl_FragColor=vec4(mix(vec3(.12,.65,.74),vec3(.97,1.,1.),smoothstep(.26,.72,n)),
                         foam*(.22+.72*smoothstep(.18,.79,n)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const wake=new T.Mesh(new T.PlaneGeometry(110,410).rotateX(-Math.PI/2).translate(0,.15,65),material);
  wake.name='Carrier wake';
  root.add(ship,wake);
  return {
    update(t:number){
      time.value=t;
      // The camera tracks a gear-down Corsair just aft of the ramp.
      ship.position.z=wake.position.z=-210+8*Math.sin(t*.24);
      ship.position.y=.33*Math.sin(t*.74);
      ship.rotation.set(.003*Math.cos(t*.53),0,.011*Math.sin(t*.68));
    },
    dispose(){spray.dispose();}
  };
}

export class DispatchProps {
  private readonly root=new T.Group();
  readonly canyon?:ReturnType<typeof canyon>;
  private readonly escorts:T.Mesh[]=[];
  private hunters?:T.Mesh[];
  private depot?:FuelDepot;
  private battery?:CoastalRadar;
  private flare?:T.Sprite;
  private volcano?:Volcano;
  private fire?:ReturnType<typeof fireRidge>;
  private cargo?:ReturnType<typeof freightPier>;
  private precision?:FormationShow;
  private recovery?:ReturnType<typeof recoveryDeck>;
  private lastShowTime=0;
  private readonly leadPosition=new T.Vector3();
  private readonly leadHeading=new T.Vector3();
  private storm?:{weather:NatureWeather,ambient:WeatherSystem,wind:T.Vector3};

  constructor(scene:T.Scene,opts:DispatchOptions){
    this.root.name='Dispatch scenery';
    scene.add(this.root);
    if(opts.sortie==='qualification'){
      this.recovery=recoveryDeck(this.root);
      this.update(0);
      return;
    }
    if(opts.carrier){
      const ship=createCarrier();
      ship.position.set(4,0,-105);
      this.root.add(ship);
    }
    if(opts.sortie==='volcano'||opts.sortie==='coop-volcano')this.volcano=eruption(this.root);
    else if(opts.sortie==='fire'||opts.sortie==='coop-fire')this.fire=fireRidge(this.root);
    else if(opts.sortie==='cargo'){
      this.cargo=freightPier();
      const {group,relief}=this.cargo;
      group.name='Island Freight · delivery pier';
      group.position.set(-277,0,-118);
      group.rotation.y=-.22;
      group.scale.setScalar(1.61);
      relief.name='Island Freight · relief stop';
      relief.position.set(-531,0,-124);
      relief.rotation.y=-.22;
      relief.scale.setScalar(1.16);
      this.root.add(group,relief);
    }
    else if(opts.sortie==='precision'){
      // Use the same lead, smoke and bank markers as the flight. Keep the
      // aerobatic pass just above the Catalina in the open part of the menu.
      this.precision=new FormationShow([{x:0,y:0,z:0,bank:20,at:0}],13,false);
      const {group}=this.precision;
      group.position.set(-65,128,-29);
      group.rotation.y=.57;
      this.root.add(group);
    }
    else if(opts.sortie==='canyon')this.canyon=canyon(this.root,opts.map,opts.canyonReverse);
    else if(opts.sortie==='hurricane'){
      this.storm={weather:new NatureWeather(scene,{hurricane:true,cloudBase:210}),
        ambient:new WeatherSystem('tropical_squall'),wind:new T.Vector3()};
    }
    else if(opts.sortie==='tasman'){
      if(opts.fjord){
        const hunter=fjordInterceptor();
        this.hunters=[hunter,hunter.clone()];
        this.root.add(...this.hunters);
      }
      if(opts.milford)this.root.add(milfordScenery(opts.start));
      else if(opts.wanaka){
        if(opts.start==='bay'||opts.start==='hawea')this.root.add(wanakaShore(opts.start));
        else if(opts.start!=='peaks')this.root.add(wanakaField(opts.start));
      }else if(!opts.queenstown || opts.start==='runway' || opts.start==='cold')this.root.add(airfield(opts.queenstown));
    }
    else if(opts.sortie==='dogfight' || opts.sortie==='tag' || opts.sortie==='coop-tag'){
      if(opts.map==='tasman')this.root.add(airfield());
      const escort=fighter(opts.carrier);
      this.escorts.push(escort,escort.clone());
      this.root.add(...this.escorts);
      if(opts.carrier){
        // Park the standby pair on the far side of the launch rail.
        this.escorts.forEach((plane,i)=>{
          plane.position.set(-8,19.55,-18-i*18);
          plane.rotation.y=.42;
          plane.castShadow=true;
        });
        this.escorts.length=0;
      }
    }else if(opts.sortie==='circuit')this.root.add(circuit());
    else if(!opts.carrier && (opts.sortie==='run' || opts.sortie==='search' || opts.sortie==='emergency'
      || opts.sortie==='custom' || opts.naval==='3' || opts.naval==='breakwater' || opts.naval==='coastal' || opts.naval==='blackout')){
      const p=new Paint();
      if(opts.sortie!=='search')transport(p,-395,-241);
      if(opts.sortie==='run' || opts.sortie==='custom'||opts.sortie==='search'){
        const [x,z]=opts.sortie==='search'?[-185,-63]:[-350,-286];
        const signal=rescueDinghy(p,x,z);
        this.flare=smoke();
        this.flare.position.copy(signal);
        if(opts.sortie==='search')this.flare.scale.set(35,65,1);
        this.root.add(this.flare);
      }else if(opts.sortie==='emergency'){
        for(let i=0;i<7;i++)for(const side of [-1,1]){
          const x=-122-i*29+side*11,z=-55-i*13-side*25;
          p.oval(i===0?0xff6517:0xffaa20,x,1,z,3,3.8,3);
          p.oval(0xfff4d5,x,2,z,3.1,.58,3.1);
        }
      }else{
        if(opts.naval==='blackout'){
          this.depot=new FuelDepot(this.root);
          this.depot.root.position.set(-330,5,-330);
          this.battery=new CoastalRadar(this.root,new T.Vector3(-222,5,-275),false);
        }else if(opts.naval==='coastal')this.battery=new CoastalRadar(this.root,new T.Vector3(-330,5,-330),true);
        else transport(p,-330,-330);
        transport(p,-438,-355);
      }
      this.root.add(p.finish('Pacific shipping'));
    }
    this.update(0);
  }

  // Use the mean camera orbit rather than tracking its oscillations. This
  // keeps the island planted in the water while the pilot's view moves.
  frameVolcano(span:number,range:number,planeY:number,offset:number){
    if(!this.volcano)return;
    const yaw=1.15,pitch=.204;
    const height=121+range*Math.sin(pitch);
    const depth=T.MathUtils.clamp(height/(Math.sin(pitch)+.16*span),205,410);
    const reach=depth-range*Math.cos(pitch);
    const summit=height+depth*(Math.min(.3,planeY*.47)*span-Math.tan(pitch));
    const radius=depth*.46;
    this.root.position.set(-Math.sin(yaw)*reach+Math.cos(yaw)*offset*depth,0,
      -Math.cos(yaw)*reach-Math.sin(yaw)*offset*depth);
    this.root.scale.set(radius/1200,Math.max(65,summit)/1068,radius/1200);
  }

  update(seconds:number,camera?:T.PerspectiveCamera){
    this.recovery?.update(seconds);
    if(this.battery){
      this.battery.sync(Math.min(.12,Math.max(0,seconds-this.lastShowTime)),100,camera?.position);
      this.lastShowTime=seconds;
    }
    this.volcano?.update(seconds,.86+.14*Math.sin(seconds*.64));
    this.fire?.update(seconds);
    if(this.cargo){
      const {group,relief}=this.cargo;
      group.children[2].position.y=16+Math.sin(seconds*1.5)*1.7;
      relief.children[2].position.y=16+Math.cos(seconds*1.5)*1.7;
      group.children[0].rotation.z=Math.sin(seconds*.75)*.034;
      relief.children[0].rotation.z=Math.cos(seconds*.81)*.034;
    }
    if(this.precision){
      const phase=seconds*.68;
      this.leadPosition.set(Math.sin(phase)*3,Math.sin(phase*2)*1.8,-Math.cos(phase)*8);
      this.leadHeading.set(.19*Math.cos(phase),.12*Math.cos(phase*2),-1);
      this.precision.update(Math.min(.12,Math.max(0,seconds-this.lastShowTime)),0,
        this.leadPosition,this.leadHeading,20+Math.sin(phase)*17);
      this.lastShowTime=seconds;
    }
    if(this.storm && camera){
      const {weather,ambient,wind}=this.storm;
      wind.set(0,0,0);
      weather.update(seconds,camera.position,ambient.getState(),wind,camera);
    }
    if(this.hunters && camera){
      // Camera-space echelon keeps both banked silhouettes above the
      // Corsair even when a docked room narrows the gap between panels.
      const projection=camera.projectionMatrix.elements;
      const aspect=camera.aspect;
      const yaw=Math.atan2(camera.matrixWorld.elements[8],camera.matrixWorld.elements[10]);
      for(let i=0;i<2;i++){
        const f=this.hunters[i],side=i?1:-1;
        f.visible=aspect>=1;
        if(!f.visible)continue;
        const phase=.45*seconds+1.2*i;
        const w=Math.min(.076,.108/aspect)*(i?.8:1);
        const depth=5.65*projection[0]/w;
        const offset=side*(w*1.11+.012*Math.sin(phase));
        const line=(i?.248:.322)+.022*Math.cos(phase);
        f.position.set(offset*2*depth/projection[0],(1-2*line+projection[9])*depth/projection[5],-depth)
          .applyMatrix4(camera.matrixWorld);
        f.rotation.set(-.029,yaw+Math.PI+side*.31,side*.34+.15*Math.sin(phase),'YXZ');
      }
    }
    for(let i=0;i<this.escorts.length;i++){
      const f=this.escorts[i],phase=seconds*.32+i*1.4;
      f.position.set(i?-46:-58,(i?119:124)+Math.sin(phase)*1.6,(i?-42:-18)+Math.sin(phase*.7)*4);
      f.rotation.z=(i?.13:-.13)+Math.cos(phase)*.09;
    }
    if(this.flare)this.flare.material.rotation=Math.sin(seconds*.47)*.09;
  }

  dispose(){
    this.root.removeFromParent();
    this.depot?.dispose();
    this.recovery?.dispose();
    this.recovery=undefined;
    this.precision?.dispose();
    this.precision=undefined;
    this.cargo=undefined;
    this.volcano?.dispose();
    this.volcano=undefined;
    this.fire?.dispose();
    this.fire=undefined;
    this.storm?.weather.dispose();
    this.storm=undefined;
    const geometry=new Set<T.BufferGeometry>();
    const materials=new Set<T.Material>();
    const textures=new Set<T.Texture>();
    this.root.traverse(obj=>{
      // Sprite geometry is shared globally by Three.
      if(obj instanceof T.InstancedMesh)obj.dispose();
      if(obj instanceof T.Mesh)geometry.add(obj.geometry);
      if(obj instanceof T.Mesh || obj instanceof T.Sprite){
        const m=obj.material;
        if(m.map)textures.add(m.map);
        materials.add(m);
      }
    });
    for(const g of geometry)g.dispose();
    for(const m of materials)m.dispose();
    for(const t of textures)t.dispose();
    this.root.clear();
    this.escorts.length=0;
    this.flare=undefined;
  }
}
