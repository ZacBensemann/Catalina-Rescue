import * as T from 'three';
import {pacificMaps,readPacificMap} from '../world/PacificMaps';
import {highlandHeight} from '../../server/highlands.mjs';
import {alpineColor} from './AlpineSurface';
import {groveCards} from './DispatchGroves.ts';

type Island = {x:number,z:number,r:number,h:number,seed:number};

// Frame the NZMK strip without downloading the flight's elevation grid.
const ranges:Island[]=[
  [-3290,-1820,2340,910],[-3490,850,2320,630],[-2180,-4320,2980,1270],
  [3290,-910,2160,535],[3870,-3930,3050,1070],[1510,-6230,3440,1680],
  [-1600,-7700,3580,1920],[-3370,3880,2440,980],
].map(([x,z,r,h],i)=>({x,z,r,h,seed:601+i*113}));

// Two Remarkables crest profiles from queenstown.bin, looking 128° across
// Frankton Arm. Every 480 m, sample the high point in the near/far range.
// Compress depth and sculpt the intervening spurs for this menu diorama.
const remarks=[
  [440,341,333,275,201,286,369,579,801,1021,1087,1013,1152,1384,1480,1550,1598,
    1687,1728,1672,1612,1659,1704,1840,1954,1679,1684,1701,1700,1605,1580,1654,
    1532,1423,1194,1158,981,944,706,530,250,66,41,-4,19,84,310,572,725],
  [454,309,229,212,266,425,602,664,917,1093,1150,1178,1281,1501,1564,1550,1622,
    1675,1592,1414,1307,1389,1471,1570,1681,1687,1779,1729,1750,1701,1754,1758,
    1883,1876,1728,1716,1708,1768,1544,1552,1446,1549,1417,1474,1419,1482,1491,1361,1255]
];

function wakatipu(yaw:number){
  const g=new T.PlaneGeometry(23040,8800,192,84);
  const pos=g.attributes.position;
  const profile=(row:number[],x:number)=>{
    const u=T.MathUtils.clamp(x/480+24,0,47.999);
    const j=Math.floor(u);
    return T.MathUtils.lerp(row[j],row[j+1],u-j);
  };
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),d=5000+pos.getY(i);
    const fold=ridge(x*.00085,d*.00045)-.46;
    const spur=1-Math.abs(ridge(x*.002+fold,d*.00067)-.48)*2.5;
    const crag=ridge(x*.005,d*.003)-.47;
    const near=profile(remarks[0],x+fold*750)-Math.abs(d-4210-fold*1170)*.77;
    const far=profile(remarks[1],x)-Math.abs(d-7280+fold*1440)*.76;
    // Foothills come forward on both sides of the deep blue inlet.
    const headland=580+590*fold-Math.abs(d-2200)*.48-Math.max(0,2300-Math.abs(x))*.39;
    const h=Math.max(-25,Math.max(near,far,headland)+fold*325+crag*205+spur*180-106);
    pos.setXYZ(i,x,h,-d);
  }
  return finishRange(g,yaw);
}

// Frame from the apron, the centreline, or one of three lake overlooks.
// The diorama uses runway-local coordinates, looking down runway 11.
export const wanakaViews:Record<string,{yaw:number,height:number}>={
  cold:{yaw:-1.02,height:0},runway:{yaw:-.39,height:0},air:{yaw:.24,height:185},
  bay:{yaw:1.2,height:335},peaks:{yaw:.87,height:1340},hawea:{yaw:1.55,height:605}
};

// Stylised folded ranges. Project the lake inlets, low moraine and far
// snowfields onto one grid so the entire skyline is a single draw call.
function wanaka(start:string){
  const g=new T.PlaneGeometry(22000,10100,184,88);
  const pos=g.attributes.position;
  const peak=start==='peaks',east=start==='hawea',bay=start==='bay';
  const seed=peak?23:east?51:bay?9:72;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),d=5600+pos.getY(i);
    const fold=ridge(x*.00072+seed,d*.00043)-.47;
    const notch=ridge(x*.0019,d*.00085+seed)-.47;
    const crag=ridge(x*.0062+seed,d*.0041)-.47;
    const line=x+fold*640;
    // A sharp snow cornice broken into secondary summits. Low saddles
    // keep the blue silhouette of the further range visible through gaps.
    const summit=peak?540:east?-1840:bay?1230:-550;
    const snow=2570-Math.min(1150,Math.abs(line-summit)*.45)
      -Math.abs(d-7970+fold*1430)*.98+notch*730;
    const saddle=Math.abs(line+(east?1200:-370));
    const spine=(peak?1860:1320)-Math.max(0,1080-saddle*.48)
      -Math.abs(d-4940+Math.sin(line*.00068)*680+fold*970)*.66;
    const inlet=east?460+Math.sin(d*.0016)*360:bay?-590:280;
    const shoulder=Math.abs(line-inlet)-(east?720:bay?1150:1610);
    const spur=(peak?1140:635)-Math.abs(d-2350+fold*1500)*.48+
      Math.min(0,shoulder*.72);
    const mass=Math.max(snow,spine,spur)+fold*604+notch*241+crag*194;
    // Push the shore away from the strip. Keep a clear channel through
    // the centre of Hāwea, flanked by two steep opposing spurs.
    const cut=east?Math.max(0,1-Math.abs(x-inlet)/850)*770:0;
    const h=mass-cut-Math.max(0,(peak||east||bay?900:2170)-d)*1.7;
    pos.setXYZ(i,x,Math.max(-30,h),-d);
  }
  return finishRange(g,(wanakaViews[start]??wanakaViews.air).yaw);
}

export const milfordViews:Record<string,{yaw:number,height:number}>={
  cold:{yaw:-.89,height:0},runway:{yaw:-.32,height:0},air:{yaw:.20,height:145},
  bay:{yaw:.83,height:214},peaks:{yaw:1.05,height:790},falls:{yaw:-.76,height:172}
};

// Compress the fiord in depth. The two banks have independent folds, with
// more vertices at the vertical faces than at the distant mountain tops.
function milford(start:string,yaw:number){
  const close=start==='falls',high=start==='peaks',field=!close&&!high&&start!=='bay';
  const grid=new T.PlaneGeometry(2,2,144,128);
  const pos=grid.attributes.position;
  const seed=close?19:high?44:field?31:7;
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i),v=(pos.getY(i)+1)*.5;
    const d=120+2500*v+6340*v*v;
    const side=Math.sign(u),along=Math.abs(u);
    const rough=ridge(d*.0018+seed,side+u*1.1)-.46;
    const shore=close?415:field?710:high?640:490;
    const arc=Math.sin(d*.00142+seed)*145+Math.sin(d*.00271)*70;
    const falls=close && side>0?1-T.MathUtils.smoothstep(Math.abs(d-2090),150,610):0;
    const wall=T.MathUtils.lerp(shore+arc*side+rough*236,310+rough*85,falls);
    const inset=along*510+along**3*8300-115;
    const x=side*(wall+inset);
    const fold=ridge(x*.00115+seed,d*.00084)-.47;
    const ravine=Math.abs(ridge(x*.0037+fold,d*.0025)-.44);
    const ridgeLine=(high?3480:4780)+fold*850;
    const summit=high?1630:1400;
    const spire=summit-Math.abs(x-(high?-915:1220)+fold*345)*.95-Math.abs(d-ridgeLine)*.90;
    const remote=1780-Math.abs(d-7670+fold*1650)*.76+rough*940;
    const ledge=side>0?2580:3410;
    const flank=(high?1240:820)-Math.abs(d-ledge+fold*1060)*.54+fold*640+rough*310;
    // Open a continuous S bend between the spurs. Keep Stirling's plunge
    // vertical while the lower, wooded headlands dip down into the fiord.
    const slope=(high?1.48:.89)+fold*.84+falls*6+Math.max(0,inset-190)*.0012;
    const wallHeight=inset*slope+rough*95;
    const shoulder=Math.min(wallHeight,Math.max(125+rough*210,flank,falls*650));
    const spurs=Math.min(spire+fold*285-ravine*270,wallHeight+Math.max(0,inset)*1.6);
    const backdrop=Math.max(spurs,remote+fold*285-ravine*270);
    const mask=field?Math.max(0,1760-d)*.67:0;
    pos.setXYZ(i,x,Math.max(-32,Math.max(shoulder,backdrop)-mask),-d);
  }
  grid.computeVertexNormals();
  grid.rotateY(yaw);
  return grid;
}

// Scatter clustered beech crowns over the actual triangles. A single
// instanced draw gives a ragged canopy silhouette even against the water.
function beech(grid:T.PlaneGeometry,yaw:number){
  const p=grid.attributes.position,idx=grid.index!.array;
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),q=new T.Vector3();
  const s=Math.sin(yaw),co=Math.cos(yaw);
  const wood=new T.InstancedMesh(new T.IcosahedronGeometry(1),
    new T.MeshLambertMaterial({flatShading:true}),3400);
  const matrix=new T.Matrix4(),tint=new T.Color();
  let count=0,seed=145;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=idx.length-3;i>=0 && count<wood.count;i-=3){
    a.fromBufferAttribute(p,idx[i]);
    const d=-s*a.x-co*a.z,x=co*a.x-s*a.z;
    if(a.y<0 || a.y>530 || d>4470 || Math.abs(x)>d*.59 || Math.abs(d-2090)<95 && x>0)continue;
    b.fromBufferAttribute(p,idx[i+1]).sub(a);
    c.fromBufferAttribute(p,idx[i+2]).sub(a);
    const area=Math.abs(b.x*c.z-b.z*c.x)*.5;
    // Keep round crowns on wooded ledges, clear of the sheer falls.
    if(Math.hypot(b.y*c.z-b.z*c.y,b.x*c.y-b.y*c.x)>area*3.2)continue;
    const density=.23+.77*Math.sin(x*.012+d*.003)**2;
    const n=Math.min(10,Math.floor(area*density/195+random()));
    for(let k=0;k<n && count<wood.count;k++){
      const u=Math.sqrt(random()),v=random();
      q.copy(a).addScaledVector(b,u*(1-v)).addScaledVector(c,u*v);
      if(q.y<2 || q.y>410+random()*115)continue;
      const r=7+11*random();
      q.y+=r*.35;
      matrix.makeScale(r,r*(.85+random()*.42),r*.96).setPosition(q);
      wood.setMatrixAt(count,matrix);
      wood.setColorAt(count++,tint.setHex([0x12452e,0x24502b,0x375e28,0x193e2a,0x44722e][Math.floor(random()*5)]));
    }
  }
  wood.count=count;
  wood.name='Piopiotahi · beech canopy';
  return wood;
}

// One static grove batch for all the land in a preview. The grids already
// include the lake-view rotations, so sample the rendered triangles directly.
function previewGroves(land:T.Group,map:string,alpine:boolean,mist:number){
  const limit=2400,perGrid=Math.floor(limit/land.children.length);
  const pine=map==='fjord'||map==='rift',reef=map==='coral';
  const scale=alpine?18:map==='reach'?9:reef?3.7:4.85;
  const palette=pine?[0x2f624c,0x417657,0x648551]:
    alpine?[0x486346,0x677845,0x8b9559]:
    reef?[0x628937,0x8eae46,0xa9bc5f]:[0x397946,0x54853c,0x79a344];
  const wood=groveCards(limit,pine,!alpine);
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),q=new T.Vector3();
  const matrix=new T.Matrix4(),size=new T.Vector3(),tint=new T.Color();
  const haze=new T.Color().setRGB(.28,.43,.56);
  let seed=7141,count=0;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const grid of land.children as T.Mesh<T.PlaneGeometry>[]){
    const g=grid.geometry,p=g.attributes.position,idx=g.index!.array;
    const {widthSegments:n,heightSegments:m}=g.parameters;
    const end=count+perGrid;
    // A common centre, colour and age for each thicket, with gaps between
    // stands. Offsets in grid space keep the group together on rotated hills.
    for(let j=0;j<perGrid*3 && count<end;j++){
      const cx=random()*n,cz=random()*m,age=.74+.58*random(),tone=random();
      const stems=3+Math.floor(random()*6);
      for(let k=0;k<stems && count<end;k++){
        const u=cx+(random()-.5)*2.4,v=cz+(random()-.5)*2.4;
        if(u<0||u>=n||v<0||v>=m)continue;
        const x=Math.floor(u),z=Math.floor(v),dx=u-x,dz=v-z;
        const second=dx+dz>1;
        const i=6*(z*n+x)+(second?3:0);
        // PlaneGeometry splits each quad as (NW,SW,NE) and (SW,SE,NE).
        a.fromBufferAttribute(p,idx[i]);
        if(a.y<0||a.y>850)continue;
        b.fromBufferAttribute(p,idx[i+1]).sub(a);
        c.fromBufferAttribute(p,idx[i+2]).sub(a);
        const area=Math.abs(b.x*c.z-b.z*c.x);
        if(Math.hypot(b.y*c.z-b.z*c.y,b.x*c.y-b.y*c.x)>area*(alpine?.86:1.08))continue;
        q.copy(a).addScaledVector(b,second?dx+dz-1:dz).addScaledVector(c,second?1-dz:dx);
        q.add(grid.position);
        const distance=Math.hypot(q.x,q.z);
        if(q.y<(alpine?9:4)||q.y>575+random()*200||distance>7200)continue;
        const r=scale*age*(.63+.66*random());
        size.set(r,r*(pine?1.48:reef?.75:1.04)*(.79+random()*.51),r*(.71+.43*random()));
        matrix.makeRotationY(random()*Math.PI*2).scale(size).setPosition(q);
        wood.setMatrixAt(count,matrix);
        const shade=Math.floor(3*(tone*.72+.28*random()));
        tint.setHex(palette[shade]).multiplyScalar(.76+.59*random());
        wood.setColorAt(count++,tint.lerp(haze,1-Math.exp(-mist*distance)));
      }
    }
  }
  wood.count=count;
  wood.name='Preview hillside groves';
  return wood;
}

function finishRange(g:T.PlaneGeometry,yaw:number){
  const pos=g.attributes.position;
  const colors=new Float32Array(pos.count*3);
  const c=new T.Color();
  g.computeVertexNormals();
  const n=g.attributes.normal;
  for(let i=0;i<pos.count;i++){
    const slope=Math.hypot(n.getX(i),n.getZ(i))/Math.max(.01,n.getY(i));
    alpineColor(c,pos.getX(i),pos.getZ(i),pos.getY(i),slope,n.getZ(i)*.62-n.getX(i)*.79);
    c.toArray(colors,i*3);
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3));
  g.rotateY(yaw);
  return g;
}

// The same lattice and four octaves as PacificWorld. Only sample at mesh
// construction, with a coarser grid for far headlands in the menu.
function hash(x:number,y:number){
  const n=Math.sin(x*127.1+y*311.7)*43758.5453123;
  return n-Math.floor(n);
}

function ridge(x:number,z:number){
  let n=0;
  for(let i=0;i<4;i++){
    const u=Math.floor(x),v=Math.floor(z);
    const a=T.MathUtils.smoothstep(x-u,0,1),b=T.MathUtils.smoothstep(z-v,0,1);
    const lo=T.MathUtils.lerp(hash(u,v),hash(u+1,v),a);
    const hi=T.MathUtils.lerp(hash(u,v+1),hash(u+1,v+1),a);
    n+=T.MathUtils.lerp(lo,hi,b)*(.5/(1<<i));
    x*=2.05; z*=2.05;
  }
  return n;
}

function elevation(map:string,d:Island,x:number,z:number) {
  if(map==='fjord'||map==='rift')return highlandHeight(map,d,x,z);
  const r=Math.hypot(x,z)/d.r;
  if(r>1.23)return -8;
  if(map==='tasman'){
    const crest=ridge(x*.0016+d.seed,z*.0013);
    return -14+d.h*Math.pow(Math.max(0,1-r),.9)*(.45+crest*1.16);
  }
  const radius=r+(ridge((x+d.seed*31)*.012,(z-d.seed*17)*.012)-.5)*.36;
  if(radius>=1.05)return -4;
  const t=1-radius/1.05;
  const rock=ridge((x+d.seed*53)*.018,(z+d.seed*29)*.018);
  const crag=ridge((x-d.seed*19)*.048,(z+d.seed*41)*.048);
  const h=map==='coral' ? -3+d.h*t**1.12*(.36+rock*.52)+crag*t*6
    : map==='spires' ? -4+d.h*(.18*t+.82*T.MathUtils.smoothstep(t,.12,.62))*(.52+rock*.61)+crag*t*19
    : -4+t**1.38*d.h*(.30+rock*1.26)+crag*32*t+Math.sin(x*.073+rock*6)*t*12;
  return radius<.16 && h>d.h*.65 ? h-(.16-radius)*78 : h;
}

const vertexShader=`
  varying vec3 world;
  varying vec3 face;
  #ifdef USE_COLOR
    varying vec3 tint;
  #endif
  void main(){
    world=(modelMatrix*vec4(position,1.)).xyz;
    face=normal;
    #ifdef USE_COLOR
      tint=color;
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }
`;
const common=`
  varying vec3 world;
  varying vec3 face;
  uniform float time;
  uniform float mist;
  uniform sampler2D grain;
  uniform vec3 deep;
  uniform vec3 coast;
  const vec3 sun=vec3(-.699,.52,-.49);
  const vec3 haze=vec3(.36,.56,.72);
  float noiseAt(vec2 p){return texture2D(grain,p/256.).x;}
  float detail(vec2 p){
    return .52*noiseAt(p)+.26*noiseAt(p*2.17)+.15*noiseAt(p*4.67)+.07*noiseAt(p*9.42);
  }
  vec3 horizon(vec3 ray){
    return haze+vec3(.61,.315,.078)*pow(max(0.,dot(ray,sun)),4.);
  }
`;
const finish=`
  gl_FragColor=vec4(colour,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const sky=common+`
void main(){
  vec3 ray=normalize(world-cameraPosition);
  float y=max(ray.y,0.);
  vec3 colour=mix(horizon(ray),vec3(.035,.185,.356),1.-exp(-3.15*y));
  float light=max(0.,dot(ray,sun));
  colour+=vec3(1.,.72,.45)*(.58*pow(light,17.)+2.*pow(light,144.)+6.*pow(light,4600.));
  // Two cloud layers sliding at different depths. A second density sample
  // toward the sun picks out the bright edges of the low cloud bank.
  vec2 p=ray.xz/(y+.08)*3.7+vec2(.025*time,16.);
  float body=detail(p)+.14*(1.-smoothstep(.05,.4,y));
  float lit=detail(p+vec2(-.31,-.21));
  vec3 cloud=mix(vec3(.31,.416,.535),vec3(1.52,1.42,1.25),smoothstep(-.21,.17,body-lit-.055));
  cloud+=vec3(.75,.42,.15)*light*light;
  float veil=smoothstep(.52,.85,detail(p*vec2(1.2,5.1)+time*.022))*.33;
  colour=mix(colour,vec3(1.2,1.25,1.3),veil);
  colour=mix(colour,cloud,smoothstep(.50,.68,body)*smoothstep(0.,.09,y));
  colour=mix(horizon(ray),colour,smoothstep(0.,.075,y));
  #ifdef FIORD
    colour=mix(colour,vec3(.07,.28,.55)+cloud*.23,.18+.19*smoothstep(.31,.72,body));
  #endif
`+finish;

const water=common+`
uniform vec3 banks[8];
void main(){
  vec2 p=world.xz;
  vec3 ray=normalize(world-cameraPosition);
  #ifdef LAKE
  float shallows=smoothstep(700.,2100.,length(p))*.36;
  vec3 colour=mix(deep,coast,shallows);
  #else
  float edge=10.;
  for(int i=0;i<8;i++){
    vec2 delta=p-banks[i].xy;
    edge=min(edge,dot(delta,delta)*banks[i].z);
  }
  float reef=detail(p*.025);
  float shallows=1.-smoothstep(.67,1.74,edge+.52*(reef-.48));
  vec3 colour=mix(deep,coast*(.4+reef*1.04),shallows);
  #endif
  vec2 phase=p*vec2(.072,.19);
  vec2 waves=texture2D(grain,(phase+vec2(time*.25,time*.4))/256.).rg-.5;
  waves+=.54*(texture2D(grain,(phase.yx*2.7-vec2(time*.47,time*.06))/256.).gb-.5);
  waves+=.33*(texture2D(grain,(phase*7.+time*.86)/256.).ba-.5);
  vec3 normalDir=normalize(vec3(waves.x*.21,1.,waves.y*.245));
  float fresnel=pow(1.-clamp(dot(normalDir,-ray),0.,1.),4.);
  colour=mix(colour,vec3(.33,.56,.67),.034+.44*fresnel);
  float spark=max(0.,dot(reflect(ray,normalDir),sun));
  colour+=vec3(1.,.76,.39)*(3.5*pow(spark,135.)+.11*pow(spark,12.));
  colour+=vec3(.45,.72,.75)*smoothstep(.49,.76,waves.y)*(.23+shallows);
  colour=mix(colour,horizon(ray),1.-exp(-length(cameraPosition-world)*mist*.52));
  #ifdef FIORD
    // A dark mountain reflection breaks into silver streaks at grazing angles.
    float bankside=abs(dot(ray.xz,vec2(fiord.y,-fiord.x)))+waves.x*.12;
    colour=mix(colour,vec3(.012,.148,.195),.43);
    colour*=1.-.49*smoothstep(.05,.32,bankside);
    float foam=length(p+fiord.xy*fiord.z-vec2(fiord.y,-fiord.x)*310.);
    colour+=vec3(.3,.48,.51)*(1.-smoothstep(12.,95.,foam))*step(400.,fiord.w)*(.44+waves.y);
  #endif
`+finish;

const land=common+`
void main(){
  vec3 n=normalize(face);
  float h=world.y;
  vec2 p=world.xz;
  float canopy=detail(p*.09);
  float sand=1.-smoothstep(1.,5.+6.*canopy,h);
  float rock=smoothstep(.1,.64,1.-n.y+.21*canopy);
  vec3 colour=mix(vec3(.022,.084,.058),vec3(.17,.31,.065),smoothstep(.18,.83,canopy));
  float stone=detail(p*.048+vec2(h*.042,h*.013));
  colour=mix(colour,vec3(.26,.235,.205)*(.32+1.28*stone),rock);
  colour=mix(colour,vec3(.81,.69,.465),sand*(1.-rock));
  colour=mix(colour,vec3(.9,.935,.98),smoothstep(790.,1030.,h+285.*canopy-225.*rock));
  colour*=vec3(.45,.58,.76)+vec3(1.42,1.19,.83)*max(0.,dot(n,sun));
  colour*=.57+.84*noiseAt(p*.45+h*.085);
  float distanceM=length(cameraPosition-world);
  colour=mix(colour,horizon(normalize(world-cameraPosition)),1.-exp(-distanceM*mist));
`+finish;

const alpineLand=common+`
varying vec3 tint;
void main(){
  vec3 n=normalize(face);
  float h=world.y;
  vec2 p=world.xz;
  float vein=detail(vec2(.68*p.x-.51*p.y,h*3.+.33*p.x+.71*p.y)*.039);
  float gravel=noiseAt(p*.26+h*.14);
  float shelf=smoothstep(.48,.94,n.y+.46*(vein-.5));
  float drift=smoothstep(1160.,1510.,h+430.*(vein-.5)+165.*(gravel-.5))*shelf;
  vec3 colour=mix(tint,vec3(.09,.106,.13),smoothstep(820.,1260.,h)*.82);
  colour*=.36+vein*.96+gravel*.31;
  colour=mix(colour,vec3(.9,.94,1.),drift);
  vec3 ray=normalize(world-cameraPosition);
  vec3 key=normalize(vec3(ray.z*.8-ray.x*.33,.83,-ray.x*.8-ray.z*.33));
  colour*=vec3(.37,.52,.75)+vec3(1.29,1.07,.79)*max(0.,dot(n,key));
  colour=mix(colour,vec3(.345,.51,.74),1.-exp(-length(cameraPosition-world)*mist));
`+finish;

// Use the same noise texture as the water and sky for folded granite,
// low beech forest, drifting cloud and falling water. The waterfall is
// projected on the actual cliff, so no floating mist sprites or z fighting.
const fiordLand=common+`
void main(){
  vec3 n=normalize(face);
  float h=world.y;
  vec2 p=vec2(dot(world.xz,vec2(fiord.y,-fiord.x)),dot(world.xz,-fiord.xy));
  float rock=detail(vec2(p.y+.16*h,p.x*.59+h*.24)*.025);
  float wood=detail(vec2(p.x+p.y,h+.36*p.y)*.094);
  float shelf=smoothstep(.22,.55,n.y+.31*(rock-.5));
  float grove=smoothstep(.26,.74,shelf*.79+wood*.55)*(1.-smoothstep(510.,1070.,h+160.*rock));
  vec3 colour=mix(vec3(.074,.088,.107)*(.21+1.64*rock),
                  mix(vec3(.002,.026,.014),vec3(.064,.198,.036),wood*wood),grove);
  float ice=smoothstep(1120.,1540.,h+510.*(rock-.5))*smoothstep(.21,.57,n.y);
  colour=mix(colour,vec3(.8,.89,1.),ice);
  vec3 key=normalize(vec3(-fiord.y*.73+fiord.x*.48,.69,fiord.x*.73+fiord.y*.48));
  colour*=vec3(.36,.54,.69)+vec3(1.49,1.28,1.)*max(0.,dot(n,key));
  colour*=.53+.92*wood;
  // The central plume fans out into spray at the waterline. Fine threads
  // either side break up with the same downhill motion.
  float height=p.x<0.?220.:fiord.w;
  float band=p.y-(p.x<0.?3040.:fiord.z);
  if(abs(band)<180. && h<height && abs(p.x)>180. && n.y<.61){
    float drop=1.-h/height;
    float flow=texture2D(grain,vec2(band*.43,h*.046+time*2.8)/256.).x;
    float r=abs(band+10.*sin(drop*4.6)+5.*(rock-.5));
    float width=11.+28.*drop*drop+8.*flow;
    float plume=1.-smoothstep(width*.24,width,r);
    float spray=1.-smoothstep(0.,90.,length(vec2(band,h*1.6)));
    float thread=(1.-smoothstep(1.,6.,abs(r-54.)))*rock*.67;
    colour=mix(colour,vec3(.82,.95,1.),clamp((plume*(.64+.36*flow)+thread+spray*.55)*smoothstep(0.,.06,drop),0.,1.));
  }
  float haze=1.-exp(-length(cameraPosition-world)*mist);
  float cloud=detail(vec2(p.x*.0016+.033*time,h*.007+p.y*.00068));
  haze+=.13*smoothstep(.41,.74,cloud)*(1.-smoothstep(25.,270.,abs(h-765.)));
  colour=mix(colour,vec3(.23,.395,.54),min(.96,haze));
`+finish;

export class DispatchLandscape {
  private readonly group=new T.Group();
  private readonly ocean:T.Mesh;
  private readonly dome:T.Mesh;
  private readonly clock={value:0};
  private readonly texture:T.DataTexture;
  private readonly materials:T.ShaderMaterial[]=[];

  constructor(scene:T.Scene,map:string,airborne=false,start='runway'){
    const region=readPacificMap(map);
    const fiord=map==='milford',southern=map==='wanaka',lake=map==='queenstown'||southern||fiord;
    const yaw=fiord?(milfordViews[start]??milfordViews.bay).yaw:0;
    // Widen the western channel in the two tight reefs so the menu's
    // rescue flotilla has an uninterrupted passage behind the hero.
    const islands=map==='tasman'?ranges:pacificMaps[region].islands.map(d=>
      (region==='lagoon'||region==='spires') && d.x<0 ? {...d,x:d.x-270} : d);
    const alpine=lake||map==='tasman'||map==='fjord'||map==='rift';
    const pixels=new Uint8Array(256*256*4);
    let seed=211;
    for(let i=0;i<pixels.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      pixels[i]=seed>>>24;
    }
    const texture=this.texture=new T.DataTexture(pixels,256,256);
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.generateMipmaps=true;
    texture.magFilter=T.LinearFilter;
    texture.minFilter=T.LinearMipmapLinearFilter;
    texture.needsUpdate=true;
    const uniforms={
      time:this.clock, grain:{value:texture},
      mist:{value:fiord?.000055:lake ? .000057 : alpine ? .000094 : map==='reach' ? .00016 : .00026},
      fiord:{value:new T.Vector4(Math.sin(yaw),Math.cos(yaw),2090,start==='falls'?450:230)},
      deep:{value:new T.Color(fiord?0x03476b:southern?(start==='hawea'?0x056474:0x084962):lake?0x093f62:alpine?0x10405c:map==='coral'?0x076072:0x084467)},
      coast:{value:new T.Color(fiord?0x197873:southern?0x39b6aa:lake?0x12869a:alpine?0x288187:0x32caba)},
      banks:{value:islands.map(d=>new T.Vector3(d.x,d.z,1/(d.r*d.r)))}
    };
    const material=(fragmentShader:string)=>{
      const m=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader:fiord?'#define FIORD\nuniform vec4 fiord;\n'+fragmentShader:fragmentShader});
      this.materials.push(m);
      return m;
    };
    const ground=material(fiord?fiordLand:lake?alpineLand:land);
    if(fiord){
      const backdrop=new T.Mesh(milford(start,yaw),ground);
      backdrop.name='Milford Sound · Piopiotahi';
      this.group.add(backdrop,beech(backdrop.geometry,yaw));
    }else if(lake){
      ground.vertexColors=true;
      const backdrop=new T.Mesh(southern?wanaka(start):wakatipu(airborne?1.15:-.5),ground);
      backdrop.name=southern?(start==='hawea'?'Lake Hāwea':'Wānaka · Southern Alps'):'Lake Wakatipu · The Remarkables';
      this.group.add(backdrop);
    }else for(const d of islands){
      const segments=Math.hypot(d.x,d.z)<d.r*4?52:34;
      const g=new T.PlaneGeometry(2.15*d.r,2.15*d.r,segments,segments);
      g.rotateX(-Math.PI/2);
      const pos=g.attributes.position;
      for(let i=0;i<pos.count;i++)pos.setY(i,elevation(map,d,pos.getX(i),pos.getZ(i)));
      g.computeVertexNormals();
      const island=new T.Mesh(g,ground);
      island.position.set(d.x,0,d.z);
      this.group.add(island);
    }
    if(!fiord)this.group.add(previewGroves(this.group,map,alpine,uniforms.mist.value));
    const surface=material(water);
    if(lake)surface.defines={LAKE:1};
    this.ocean=new T.Mesh(new T.PlaneGeometry(26000,26000).rotateX(-Math.PI/2),surface);
    this.ocean.renderOrder=2;
    const atmosphere=material(sky);
    atmosphere.side=T.BackSide;
    atmosphere.depthWrite=false;
    this.dome=new T.Mesh(new T.SphereGeometry(19500,32,16),atmosphere);
    this.dome.renderOrder=3;
    this.group.add(this.ocean,this.dome);
    scene.add(this.group);
  }

  update(seconds:number,camera:T.PerspectiveCamera){
    this.clock.value=seconds;
    this.dome.position.copy(camera.position);
  }

  dispose(){
    this.group.removeFromParent();
    for(const mesh of this.group.children){
      if(mesh instanceof T.InstancedMesh){
        if(!Array.isArray(mesh.material))mesh.material.dispose();
        mesh.dispose();
      }
      (mesh as T.Mesh).geometry.dispose();
    }
    for(const m of this.materials)m.dispose();
    this.texture.dispose();
    this.group.clear();
  }
}
