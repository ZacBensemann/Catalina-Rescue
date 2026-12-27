import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {wanakaStrip} from '../world/WanakaGrid.ts';

type Height=(x:number,z:number)=>number|null;
type Pair=[number,number];
type Lot=[x:number,y:number,z:number,w:number,h:number,d:number,rotation:number,color:number];
const smooth=T.MathUtils.smoothstep;
const grass=new T.Color(0x8f9950), tussock=new T.Color(0xd3a054), fern=new T.Color(0x657a41);
const beech=new T.Color(0x254338), rock=new T.Color(0x756862), snow=new T.Color(0xeff8ff);
const deep=new T.Color(0x144f77), glacial=new T.Color(0x35adb0), sand=new T.Color(0xe3ca91);

/** Lake-relative elevation. Exposed north faces dry to straw while gullies
 * on the shaded slopes hold snow and support darker ribbons of forest. */
export function wanakaColor(out:T.Color,x:number,z:number,h:number,slope:number,aspect:number){
  if(h<=0){
    out.copy(deep).lerp(glacial,smooth(h,-24,-2)).lerp(sand,smooth(h,-2,0));
    return;
  }
  const spur=Math.sin(.002*x+.0014*z-.002*h);
  const gully=Math.cos(.0046*x-.0078*z+.002*h+2*spur);
  const folds=Math.sin(.022*x+.013*z+gully);
  const exposure=aspect*.55+spur*.28+gully*.28+folds*.13;
  const dry=smooth(h+exposure*240,32,320);
  const shade=(1-smooth(exposure,-.67,.19))*smooth(slope,.025,.3)*(1-smooth(h,535,805));
  out.copy(grass).lerp(tussock,dry)
    .lerp(fern,.68*(1-smooth(exposure,-.35,.13)))
    .lerp(beech,shade)
    .lerp(rock,Math.max(smooth(slope,.47,1.03),smooth(h,745,1210)))
    .multiplyScalar(1+.09*folds+.05*gully+.075*aspect)
    .lerp(snow,smooth(h-172*aspect+gully*112+spur*62+folds*53,1110,1490)*(1-smooth(slope,.74,1.38)))
    .lerp(sand,.85*(1-smooth(h,1,8))*(1-smooth(slope,.1,.45)));
}

// A compact palette of indexed, vertex-shaded silhouettes. Each species
// is instanced across the entire district without additional leaf textures.
function shape(){
  const positions:number[]=[],colors:number[]=[],index:number[]=[];
  function point(x:number,y:number,z:number,l:number){
    positions.push(x,y,z);
    colors.push(l,l,l);
    return positions.length/3-1;
  }
  function quad(a:number,b:number,c:number,d:number){index.push(a,b,c,a,c,d);}
  function finish(){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
  }
  return {point,quad,index,finish};
}

function tree(pine:boolean,detailed:boolean){
  const {point,quad,index,finish}=shape();
  const n=detailed?5:4;
  function band(r:number,h:number,angle:number,light:number){
    const start=point(r*Math.sin(angle),h,r*Math.cos(angle),light);
    for(let i=1;i<n;i++){
      const a=angle+i*2*Math.PI/n;
      point(r*Math.sin(a),h+i%2*r*.19,r*Math.cos(a),light*(1-.08*i));
    }
    return start;
  }
  function join(a:number,b:number){
    for(let i=0;i<n;i++)quad(a+i,a+(i+1)%n,b+(i+1)%n,b+i);
  }
  function crown(a:number,y:number){
    const tip=point(.23,y,-.14,1.48);
    for(let i=0;i<n;i++)index.push(a+i,a+(i+1)%n,tip);
  }
  for(let i=0;i<3;i++){
    const a=i*Math.PI*2/3;
    point(.39*Math.sin(a),-2,.39*Math.cos(a),.16);
    point(.26*Math.sin(a),5,.26*Math.cos(a),.23);
    quad(i*2,(i*2+2)%6,(i*2+3)%6,i*2+1);
  }
  if(pine){
    crown(band(5.7,2.8,0,.45),13.5);
    if(detailed)crown(band(4.4,7,.5,.86),17.2);
    crown(band(3.45,detailed?11.4:8,1,1.07),21.1);
  }else{
    const a=band(2.2,3,0,.29),b=band(3.8,10,.35,.97);
    join(a,b);
    if(detailed){
      const c=band(2.75,16,.68,1.32);
      join(b,c);crown(c,21);
    }else crown(b,21);
  }
  return finish();
}

function cottage(){
  const {point,quad,index,finish}=shape();
  for(const side of [-1,1]){
    const x=side*.5,z=side*.5;
    const a=point(-x,0,z,.49);
    point(x,0,z,.49);point(x,.72,z,1.2);point(-x,.72,z,1.2);
    quad(a,a+1,a+2,a+3);
    const b=point(x,0,z,.66);
    point(x,0,-z,.66);point(x,.72,-z,1);point(x,.72,z,1);point(x,1,0,1);
    quad(b,b+1,b+2,b+3);index.push(b+3,b+2,b+4);
    const c=point(-x*1.08,.68,z*1.12,.23);
    point(x*1.08,.68,z*1.12,.23);point(x*1.08,1,0,.44);point(-x*1.08,1,0,.44);
    quad(c,c+1,c+2,c+3);
    for(const k of [-.24,.24]){
      const d=point(k-x*.31,.32,z*1.01,.072);
      point(k+x*.31,.32,z*1.01,.072);point(k+x*.31,.55,z*1.01,.19);point(k-x*.31,.55,z*1.01,.19);
      quad(d,d+1,d+2,d+3);
    }
  }
  return finish();
}

function batch(scene:T.Scene,name:string,geo:T.BufferGeometry,lots:Lot[]){
  if(!lots.length){geo.dispose();return;}
  const mat=new T.MeshLambertMaterial({vertexColors:!!geo.attributes.color});
  const mesh=new T.InstancedMesh(geo,mat,lots.length);
  const pose=new T.Matrix4(),tint=new T.Color(),size=new T.Vector3();
  lots.forEach(([x,y,z,w,h,d,angle,color],i)=>{
    pose.makeRotationY(angle).scale(size.set(w,h,d)).setPosition(x,y,z);
    mesh.setMatrixAt(i,pose);mesh.setColorAt(i,tint.setHex(color));
  });
  mesh.name='Wānaka · '+name;
  scene.add(mesh);
}

// The little leaning willow stands alone in the shallows opposite the
// waterfront. Crooked limbs and broken tufts make it legible against water.
function willow(scene:T.Scene,x:number,z:number){
  const pieces:T.BufferGeometry[]=[];
  function add(g:T.BufferGeometry,tint:number){
    const rgb=new Float32Array(3*g.attributes.position.count);
    const color=new T.Color(tint);
    for(let i=0;i<rgb.length;i+=3)color.toArray(rgb,i);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    pieces.push(g);
  }
  function limb(a:T.Vector3,b:T.Vector3,r:number){
    const axis=b.clone().sub(a),p=b.clone().lerp(a,.5);
    const g=new T.CylinderGeometry(r*.62,r,axis.length(),6);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
    add(g.translate(p.x,p.y,p.z),0x57402d);
  }
  const bend=new T.Vector3(.5,1.8,0),fork=new T.Vector3(1.64,2.6,.17);
  limb(new T.Vector3(0,-4,0),bend,.32);limb(bend,fork,.25);
  for(let i=0;i<9;i++){
    const a=i*2.4,r=i%2?2.96:1.6;
    const tip=new T.Vector3(1.63+Math.cos(a)*r,i%2?4.3:5.7,Math.sin(a)*r);
    const crook=fork.clone().lerp(tip,.6);
    crook.y-=.46;
    limb(fork,crook,.15);limb(crook,tip,.088);
    for(let j=0;j<3;j++){
      const leafy=tip.clone().add(new T.Vector3(.95*Math.sin(a+j),.39*Math.cos(i+j),.94*Math.cos(a+j)));
      limb(tip,leafy,.046);
      add(new T.SphereGeometry(1,6,4).scale(1.14,.64,.92).translate(leafy.x,leafy.y,leafy.z),
        [0xc5af37,0x958932,0xe7aa32,0x907b20][(i+j)%4]);
    }
  }
  const mesh=new T.Mesh(mergeGeometries(pieces),new T.MeshLambertMaterial({vertexColors:true}));
  mesh.position.set(x,0,z);mesh.name='That Wānaka Tree';
  scene.add(mesh);
  pieces.forEach(g=>g.dispose());
}

// Use the same 20 m plots for the district streets and the nearby woodland.
const plot=(x:number,z:number)=>Math.floor(x/20)+Math.floor(z/20)*4096;

export function createWanakaLandscape(scene:T.Scene,height:Height,detailed:boolean,developed?:Set<number>):T.CanvasTexture{
  // A single decal covers town and the approach through the Cardrona
  // valley. Transparent outside the plots, no second terrain or road pass.
  const canvas=document.createElement('canvas');
  canvas.width=detailed?2048:1024;canvas.height=canvas.width/2;
  const ctx=canvas.getContext('2d')!,scale=canvas.width/16384;
  ctx.setTransform(scale,0,0,scale,12288*scale,6144*scale);
  ctx.lineCap=ctx.lineJoin='round';
  const pines:Lot[]=[],gold:Lot[]=[],homes:Lot[]=[],boats:Lot[]=[];
  const pick=(colors:number[])=>colors[Math.floor(random()*colors.length)];
  const pineTones=[0x234036,0x355237,0x244d3f,0x506338];
  const amber=[0xe5951d,0xf7c536,0xd36717,0xe8b052,0xb49727,0xa4a13e];
  const siding=[0xffefd9,0xd9c3a7,0xb49171,0xa8babe,0xfbfcf4,0xbfcccd];
  let seed=421355;
  function random(){return (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;}
  function airport(x:number,z:number){
    const {cross,along}=wanakaStrip(x,z);
    return (Math.abs(cross)<360&&Math.abs(along)<820)||(Math.abs(cross)<160&&Math.abs(along)<2450);
  }
  function plant(x:number,z:number,evergreen:boolean,size=1){
    const y=height(x,z);
    if(y===null||y<1||y>860||airport(x,z))return;
    const w=(.75+.44*random())*size;
    const h=(.67+.58*random())*size;
    (evergreen?pines:gold).push([x,y,z,w,h,w,random()*6.28,pick(evergreen?pineTones:amber)]);
    if(x< -12288||x>4096||z< -6144||z>2048)return;
    ctx.fillStyle='#16281769';ctx.beginPath();
    ctx.ellipse(x-3*w,z+4*w,4*w,10*h,.56,0,2*Math.PI);ctx.fill();
  }

  const fields=['#cc9f55','#adbb56','#97ab57','#759950','#668d44','#dfb371','#9c9e45','#c9c478'];
  function farms(cx:number,cz:number,nx:number,nz:number,angle:number){
    const c=Math.cos(angle),s=Math.sin(angle);
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const w=425,d=266;
      const u=(i-(nx-1)*.5)*w+(j%2)*141,v=(j-(nz-1)*.5)*d;
      const x=cx+c*u-s*v,z=cz+s*u+c*v;
      const y=height(x,z);
      if(!y||y<12||y>145||airport(x,z)||random()<.07)continue;
      if([-1,1].some(a=>[-1,1].some(b=>Math.abs((height(x+a*204,z+b*130)??-150)-y)>26)))continue;
      ctx.save();ctx.translate(x,z);ctx.rotate(angle);
      ctx.globalAlpha=.68;
      ctx.fillStyle=fields[Math.floor(random()*fields.length)];
      ctx.fillRect(-w/2,-d/2,w,d);
      ctx.fillStyle='#424a29';
      ctx.fillRect(-w/2,-d/2,w,6);ctx.fillRect(-w/2,-d/2,5,d);
      if(random()<.46){
        ctx.fillStyle='#f6e7b739';
        for(let k=-w*.48;k<w*.45;k+=27)ctx.fillRect(k,-d*.47,10,d*.93);
      }
      ctx.restore();
      if(random()<.34){
        const ever=random()<.31;
        for(let k=-w*.49;k<w*.49;k+=detailed?19:32){
          const off=-d/2+random()*3;
          if(random()>.095)plant(x+c*k-s*off,z+s*k+c*off,ever,.9);
        }
      }
      if(random()<.2)homes.push([x,y-2,z,28,10,14,-angle,pick(siding)]);
    }
  }
  farms(-4020,-785,12,17,.16);
  farms(-850,-3320,9,15,.08);
  farms(2810,-4310,6,9,.19);
  farms(-7840,-340,5,7,-.2);

  const streets=new Path2D(),trunk=new Path2D(),reserved=new Set<number>();
  function road(points:Pair[],path=trunk){
    let drawing=false;
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],dx=points[i][0]-x,dz=points[i][1]-z;
      const steps=Math.ceil(Math.hypot(dx,dz)/10);
      for(let j=0;j<=steps;j++){
        const a=x+dx*j/steps,b=z+dz*j/steps;
        if((height(a,b)??0)<1){drawing=false;continue;}
        developed?.add(plot(a,b));
        if(path===trunk)reserved.add(Math.floor(a/20)+Math.floor(b/20)*1024);
        if(drawing)path.lineTo(a,b);else path.moveTo(a,b);
        drawing=true;
      }
    }
  }

  function village(cx:number,cz:number,nx:number,nz:number,angle:number,urban=false){
    const c=Math.cos(angle),s=Math.sin(angle);
    const world=(u:number,v:number):Pair=>[cx+c*u+s*v,cz-s*u+c*v];
    const pitch=36;
    for(let j=0;j<=nz;j+=2)road([world(-nx*18,j*pitch-nz*18),world(nx*18,j*pitch-nz*18)],streets);
    for(let i=0;i<=nx;i+=5)road([world(i*pitch-nx*18,-nz*18),world(i*pitch-nx*18,nz*18)],streets);
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const u=(i+.5)*pitch-nx*18,v=(j+.5)*pitch-nz*18;
      const [x,z]=world(u,v);
      const y=height(x,z);
      if(!y||y<3||y>87)continue;
      const [a,b]=world(u+12,v+10),[e,f]=world(u-12,v-10);
      const high=height(a,b),low=height(e,f);
      if(!high||!low||Math.abs(high-low)>5)continue;
      ctx.save();ctx.translate(x,z);ctx.rotate(-angle);
      ctx.fillStyle=random()<.54?'#556d41b4':'#999e64dc';ctx.fillRect(-17,-17,34,34);
      ctx.fillStyle='#1c2b2a88';ctx.fillRect(-13,-5,21,16);ctx.restore();
      if(random()<(detailed?.72:.43)){
        const h=urban?10:6;
        homes.push([x,Math.min(y,low,high)-.59,z,14+random()*6,h+random()*6,11+random()*6,angle,pick(siding)]);
      }
      if(random()<(detailed?.14:.06))plant(a,b,random()<.55,.65);
    }
  }
  village(-8400,-3080,20,18,.02,true);
  village(-8740,-2240,35,22,.02);
  village(-8870,-4070,20,24,.33);
  village(-10510,-2390,20,20,.43);
  village(-7470,-2270,20,16,-.2);
  village(-5860,-5100,15,14,.34);
  road([[-11660,-3630],[-10680,-3130],[-10460,-2670],[-10110,-2440],[-9540,-2450],
    [-9100,-2600],[-8780,-2860],[-8430,-2730],[-8170,-2750],[-7600,-2620],[-7000,-2490],
    [-6080,-2030],[-4510,-1460],[-3100,-1080],[-2520,-970],[-1250,-570],[-740,-160],[-410,420],
    [425,1120],[1400,1510],[2680,1880]]);
  road([[-8780,-2860],[-8590,-3300],[-8920,-3780],[-9300,-4250],[-9560,-4520],[-9300,-5050],[-9210,-6000]]);
  road([[-7000,-2490],[-6360,-2660],[-6020,-3120],[-5720,-4730],[-5300,-5420],[-3920,-6110]]);
  road([[-1250,-570],[-1510,-1530],[-1070,-2870],[-1660,-5200],[-1820,-6070]]);
  for(const path of [streets,trunk]){
    const w=path===streets?7:13;
    ctx.strokeStyle='#d6c2a4';ctx.lineWidth=w+4;ctx.stroke(path);
    ctx.strokeStyle='#515458';ctx.lineWidth=w;ctx.stroke(path);
  }
  ctx.strokeStyle='#ffedbe';ctx.setLineDash([13,9]);ctx.lineWidth=1.6;ctx.stroke(trunk);

  // Follow each real shoreline rather than laying a second shoreline mask
  // over the water. Break up rows into stands with uneven ages and spacing.
  function shore(x:number,z:number,step:number){
    if(height(x,z)===null)return;
    for(let i=1;i<=260;i++){
      const u=x+i*step;
      if(height(u,z)===null)return u;
    }
  }
  for(const [x,lo,hi,step] of [
    [-8000,-6000,-3050,-20],[-12000,-3980,-2780,20],
    [14800,-31500,-14300,-80],[-4650,-33500,-15600,80],
    [-22100,-18900,-7060,80],[-3970,-29200,-10100,-80]
  ]){
    const near=hi> -4000;
    for(let z=lo;z<hi;z+=near?54:280){
      if(random()<.28)continue;
      const edge=shore(x,z,step);
      if(edge===undefined)continue;
      for(let i=0;i<(detailed?4:2);i++){
        const u=edge-Math.sign(step)*(11+random()*(near?37:166));
        plant(u,z+(random()-.5)*(near?52:189),random()<(near?.19:.72));
      }
    }
  }
  // Clumps of Douglas fir along sheltered draws and on the saddle
  // between the two lakes. Omit isolated, exposed summits.
  for(let i=0;i<(detailed?72:32);i++){
    const x=random()*32400-21200,z=5400-random()*26700;
    const y=height(x,z);
    if(!y||y<110||y>690)continue;
    const a=random()*Math.PI,c=Math.cos(a),s=Math.sin(a);
    for(let j=0;j<26;j++){
      const u=(random()-.5)*153,v=(random()-.5)*53;
      plant(x+c*u-s*v,z+s*u+c*v,true,1.15);
    }
  }

  const bank=shore(-11200,-3340,4);
  if(bank!==undefined)willow(scene,bank+16,-3340);
  const quay=shore(-8480,-3780,-4);
  if(quay!==undefined){
    const timber=0x90674a;
    boats.push([quay-27,.91,-3780,72,.68,3.2,0,timber]);
    for(const side of [-1,1]){
      for(const offset of [23,41,59]){
        const x=quay-offset;
        boats.push([x,.91,-3780+side*14,2,.52,27,0,timber]);
        for(const span of [6,13,20]){
          const z=-3780+side*span;
          if(height(x+12,z)!==null)continue;
          boats.push([x+6,.48,z,9.7,1.42,3.6,0,random()>.22?0xeeeade:0x2c4558]);
          boats.push([x+6,1.35,z,5,1.04,2.87,0,0xf8f6eb]);
          boats.push([x+6,1.61,z,4.58,.36,2.92,0,0x304f5b]);
          if(random()<.69)boats.push([x+4,6,z,.19,11,.19,0,0xe3e6e9]);
        }
      }
    }
  }
  function offRoad([x,,z]:Lot){
    const a=Math.floor(x/20),b=Math.floor(z/20);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)if(reserved.has(a+i+(b+j)*1024))return false;
    return true;
  }
  batch(scene,'Shelter belts',tree(false,detailed),gold.filter(offRoad));
  batch(scene,'Evergreen stands',tree(true,detailed),pines.filter(offRoad));
  batch(scene,'Lake houses and farmsteads',cottage(),homes.filter(offRoad));
  if(developed)for(const [x,,z] of homes)developed.add(plot(x,z));
  batch(scene,'Marina',new T.BoxGeometry(),boats);
  const texture=new T.CanvasTexture(canvas);
  texture.name='Wanaka';texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

// Broken beech crowns and low scrub share one silhouette. The darkest ring
// is below the canopy so taller stands have a shaded interior from the air.
function beechCrown(){
  const {point,quad,index,finish}=shape();
  for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3;
    point(.42*Math.sin(a),-1,.42*Math.cos(a),.18);
    point(.28*Math.sin(a),6,.28*Math.cos(a),.27);
    quad(i*2,(i*2+2)%6,(i*2+3)%6,i*2+1);
  }
  const top=point(.8,16,-.8,1.56);
  for(let i=0;i<5;i++){
    const a=i*2*Math.PI/5,b=a+.32;
    point(5.7*Math.sin(a),3+i%2,5.7*Math.cos(a),.33);
    point(4.8*Math.sin(b),10+(i*2)%5,4.8*Math.cos(b),i%2?1.23:.84);
    const j=7+i*2,k=7+(i*2+2)%10;
    quad(j,k,k+1,j+1);
    index.push(j+1,k+1,top);
  }
  return finish();
}

/** Keep only the cells around the pilot. Each cell has its own random
 * sequence, so circling back never relocates individual trees. */
export function createWanakaGroves(scene:T.Scene,height:Height,detailed:boolean,developed:Set<number>){
  const width=640,radius=4,perStand=detailed?23:11;
  const capacity=(2*radius+1)**2*3*perStand;
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  // Shrink the outermost band before the next cell swap. Even the outer
  // branches of a stand disappear inside the full-resolution terrain.
  const limit=detailed?2350:2150;
  mat.customProgramCacheKey=()=>'wanaka-beech-'+limit;
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float rangeXZ=length(instanceMatrix[3].xz-cameraPosition.xz);
      transformed*=1.-smoothstep(${limit-550}.0,${limit}.0,rangeXZ);
    `);
  };
  const trees=new T.InstancedMesh(beechCrown(),mat,capacity);
  trees.count=0;
  trees.name='Wānaka · Beech and scrub';
  trees.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // This moving batch always straddles the camera. Avoid a stale sphere
  // after a long flight or a spawn on the far side of the lakes.
  trees.frustumCulled=false;
  scene.add(trees);
  const leaves=[0x264637,0x365c3e,0x476735,0x597040,0x5e793c];
  const scrub=[0x71783c,0x7b7336,0x8a843d,0x635e31];
  const tint=new T.Color(),pose=new T.Matrix4(),size=new T.Vector3();
  trees.setColorAt(0,tint);
  trees.instanceColor!.setUsage(T.DynamicDrawUsage);
  type Grove={matrices:Float32Array,colors:Float32Array};
  function populate(cx:number,cz:number){
    let seed=Math.imul(cx,73856093)^Math.imul(cz,19349663)^0x95c719;
    function random(){return ((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;}
    // Pack once on entry. A crossing reuses the neighbouring cell buffers.
    const matrices=new Float32Array(perStand*3*16),colors=new Float32Array(perStand*3*3);
    let count=0;
    for(let i=0;i<3;i++){
      const x=(cx+random())*width,z=(cz+random())*width;
      const y=height(x,z);
      if(y===null||y>775)continue;
      const dx=(height(x+40,z)??y)-(height(x-40,z)??y);
      const dz=(height(x,z+40)??y)-(height(x,z-40)??y);
      const angle=(dx||dz?Math.atan2(dx,-dz):random()*Math.PI)+random()*.8-.4;
      const c=Math.cos(angle),s=Math.sin(angle);
      const dry=y>625||dz>20||random()<.18;
      const spread=50+random()*95,depth=19+random()*38;
      for(let j=0;j<perStand;j++){
        const u=random()*2-1,v=(random()*2-1)*depth*(1-u*u);
        const a=x+c*u*spread-s*v,b=z+s*u*spread+c*v;
        const h=height(a,b);
        if(h===null||h<4||h>788)continue;
        const {cross,along}=wanakaStrip(a,b);
        if(Math.abs(cross)<390&&Math.abs(along)<850||Math.abs(cross)<190&&Math.abs(along)<2600)continue;
        const cell=plot(a,b);
        let occupied=false;
        for(let n=-1;n<=1;n++)for(let m=-1;m<=1;m++)
          if(developed.has(cell+n+4096*m))occupied=true;
        if(occupied)continue;
        // Both lakes return null. Reject shore overhangs and steep bluffs.
        if(Math.abs((height(a+9,b)??-100)-h)>6||Math.abs((height(a-9,b)??-100)-h)>6||
           Math.abs((height(a,b+9)??-100)-h)>6||Math.abs((height(a,b-9)??-100)-h)>6)continue;
        const low=dry||random()<.14+.44*u*u;
        const palette=low?scrub:leaves;
        const w=(low?.5:.87)+random()*.62;
        const tall=low?.19+random()*.28:.72+random()*.74;
        const d=w*(.81+random()*.34);
        pose.makeRotationY(random()*Math.PI*2).scale(size.set(w,tall,d)).setPosition(a,h,b)
          .toArray(matrices,count*16);
        tint.setHex(palette[Math.floor(random()*palette.length)]).toArray(colors,count*3);
        count++;
      }
    }
    return {matrices:matrices.subarray(0,count*16),colors:colors.subarray(0,count*3)};
  }
  let lastX=NaN,lastZ=NaN,cells=new Map<number,Grove>();
  // Half-cell steps bound the distance travelled before the next upload.
  const movement=Math.SQRT2*width/4;
  const poses=trees.instanceMatrix.array,tints=trees.instanceColor!.array;
  return (x:number,z:number)=>{
    const cx=Math.floor(2*x/width),cz=Math.floor(2*z/width);
    if(cx===lastX&&cz===lastZ)return;
    lastX=cx;lastZ=cz;
    const next=new Map<number,Grove>();
    const ox=(cx+.5)*width/2,oz=(cz+.5)*width/2;
    const col=Math.floor(cx/2),row=Math.floor(cz/2);
    let count=0;
    for(let j=row-radius;j<=row+radius;j++)for(let i=col-radius;i<=col+radius;i++){
      const dx=Math.max(0,Math.abs((i+.5)*width-ox)-width/2);
      const dz=Math.max(0,Math.abs((j+.5)*width-oz)-width/2);
      if(dx*dx+dz*dz>(limit+movement+160)**2)continue;
      const key=j*4096+i;
      const grove=cells.get(key)??populate(i,j);
      next.set(key,grove);
      const {matrices,colors}=grove;
      for(let p=0,q=0;p<matrices.length;p+=16,q+=3){
        if((matrices[p+12]-ox)**2+(matrices[p+14]-oz)**2>(limit+movement)**2)continue;
        for(let k=0;k<16;k++)poses[count*16+k]=matrices[p+k];
        for(let k=0;k<3;k++)tints[count*3+k]=colors[q+k];
        count++;
      }
    }
    cells=next;
    trees.count=count;
    trees.instanceMatrix.needsUpdate=true;
    trees.instanceColor!.needsUpdate=true;
  };
}
