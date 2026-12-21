import * as T from 'three';
import {pacificMaps,readPacificMap} from '../world/PacificMaps';
import {highlandHeight} from '../../server/highlands.mjs';

type Island = {x:number,z:number,r:number,h:number,seed:number};

// Frame the NZMK strip without downloading the flight's elevation grid.
const ranges:Island[]=[
  [-3290,-1820,2340,910],[-3490,850,2320,630],[-2180,-4320,2980,1270],
  [3290,-910,2160,535],[3870,-3930,3050,1070],[1510,-6230,3440,1680],
  [-1600,-7700,3580,1920],[-3370,3880,2440,980],
].map(([x,z,r,h],i)=>({x,z,r,h,seed:601+i*113}));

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
  void main(){
    world=(modelMatrix*vec4(position,1.)).xyz;
    face=normal;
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
`+finish;

const water=common+`
uniform vec3 banks[8];
void main(){
  vec2 p=world.xz;
  vec3 ray=normalize(world-cameraPosition);
  float edge=10.;
  for(int i=0;i<8;i++){
    vec2 delta=p-banks[i].xy;
    edge=min(edge,dot(delta,delta)*banks[i].z);
  }
  float reef=detail(p*.025);
  float shallows=1.-smoothstep(.67,1.74,edge+.52*(reef-.48));
  vec3 colour=mix(deep,coast*(.4+reef*1.04),shallows);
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

export class DispatchLandscape {
  private readonly group=new T.Group();
  private readonly ocean:T.Mesh;
  private readonly dome:T.Mesh;
  private readonly clock={value:0};
  private readonly texture:T.DataTexture;
  private readonly materials:T.ShaderMaterial[]=[];

  constructor(scene:T.Scene,map:string){
    const region=readPacificMap(map);
    // Widen the western channel in the two tight reefs so the menu's
    // rescue flotilla has an uninterrupted passage behind the hero.
    const islands=map==='tasman'?ranges:pacificMaps[region].islands.map(d=>
      (region==='lagoon'||region==='spires') && d.x<0 ? {...d,x:d.x-270} : d);
    const alpine=map==='tasman'||map==='fjord'||map==='rift';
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
      mist:{value:alpine ? .000094 : map==='reach' ? .00016 : .00026},
      deep:{value:new T.Color(alpine?0x10405c:map==='coral'?0x076072:0x084467)},
      coast:{value:new T.Color(alpine?0x288187:0x32caba)},
      banks:{value:islands.map(d=>new T.Vector3(d.x,d.z,1/(d.r*d.r)))}
    };
    const material=(fragmentShader:string)=>{
      const m=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader});
      this.materials.push(m);
      return m;
    };
    const ground=material(land);
    for(const d of islands){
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
    this.ocean=new T.Mesh(new T.PlaneGeometry(26000,26000).rotateX(-Math.PI/2),material(water));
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
    for(const mesh of this.group.children)(mesh as T.Mesh).geometry.dispose();
    for(const m of this.materials)m.dispose();
    this.texture.dispose();
    this.group.clear();
  }
}
