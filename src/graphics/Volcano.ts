import * as T from 'three';

type Height = (x:number,z:number)=>number;
type Peak = {x:number,z:number,y?:number};

// The same small, periodic volume drives the shape and the finer surface
// detail of the ash. Sampling in plume space keeps it continuous around a puff.
function noiseVolume(random:()=>number){
  const bytes=new Uint8Array(32*32*32);
  for(let i=0;i<bytes.length;i++)bytes[i]=random()*256;
  const noise=new T.Data3DTexture(bytes,32,32,32);
  noise.format=T.RedFormat;
  noise.wrapS=noise.wrapT=noise.wrapR=T.RepeatWrapping;
  noise.magFilter=T.LinearFilter;
  noise.minFilter=T.LinearMipmapLinearFilter;
  noise.generateMipmaps=true;
  noise.needsUpdate=true;
  return noise;
}

function summit(p:Peak,height:Height){
  let x=p.x,z=p.z,y=height(x,z);
  for(let step=p.y===undefined?16:2;step>=.25;step*=.5){
    const cx=x,cz=z;
    for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
      const h=height(cx+i*step,cz+j*step);
      if(h>y){x=cx+i*step;z=cz+j*step;y=h;}
    }
  }
  return new T.Vector3(x,y,z);
}

// Lay channels along the actual terrain triangles once. Search a fan below
// each point and prefer downhill slopes within each stream's drainage sector.
function lava(peak:T.Vector3,height:Height,scale:number,random:()=>number){
  const vertices:number[]=[],uv:number[]=[],faces:number[]=[];
  const ground=(x:number,z:number)=>height(peak.x+x,peak.z+z)-peak.y;
  const step=scale*.014;
  function channel(x:number,z:number,bearing:number,width:number,length:number,fork:boolean){
    let heading=bearing,travel=0;
    const offset=random()*34;
    for(let row=0;row<=length;row++){
      const y=ground(x,z);
      const spread=width*(1-.57*row/length)*(.97+.19*Math.sin(offset+row*.46)+.13*random());
      const start=vertices.length/3;
      const c=Math.cos(heading),s=Math.sin(heading);
      for(let j=-3;j<=3;j++){
        const across=j/3,dx=x-s*across*spread,dz=z+c*across*spread;
        const lift=step*(.18+.31*(1-across*across));
        vertices.push(dx,ground(dx,dz)+lift,dz);
        uv.push(across,offset+travel/scale);
        if(row && j>-3){
          const n=start+j+3;
          faces.push(n-8,n-1,n,n-8,n,n-7);
        }
      }
      if(y+peak.y<.35)break;
      if(fork && row===17)channel(x,z,heading+.48,width*.56,52,false);
      let best=Infinity,aim=heading;
      for(let i=-3;i<=3;i++){
        const a=bearing+i*.28;
        const drop=(ground(x+step*2*Math.cos(a),z+step*2*Math.sin(a))-y)/step;
        const score=drop+Math.abs(a-heading)*.65+i*i*.058+random()*.24;
        if(score<best){best=score;aim=a;}
      }
      heading+=(aim-heading)*.48;
      x+=Math.cos(heading)*step;
      z+=Math.sin(heading)*step;
      travel+=Math.hypot(step,ground(x,z)-y);
    }
  }
  for(let i=0;i<7;i++){
    const bearing=(i+random()*.42)*Math.PI*2/7;
    channel(0,0,bearing,scale*(.033+random()*.042),85+Math.floor(random()*59),i%2===0);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(faces);
  return geometry;
}

function cloudBatch(base:T.BufferGeometry,count:number,random:()=>number,scale:number){
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',base.getAttribute('position'));
  const seeds=new Float32Array(4*count);
  for(let i=0;i<count;i++){
    seeds[i*4]=i/count;
    for(let j=1;j<4;j++)seeds[i*4+j]=random();
  }
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4));
  geometry.instanceCount=count;
  geometry.boundingSphere=new T.Sphere(new T.Vector3(scale,2.6*scale,0),6*scale);
  return geometry;
}

const shared=/* glsl */`
  uniform highp sampler3D volume;
  uniform float clockS, surge, powerK, unitM;
  uniform vec3 sun;
  float noiseAt(vec3 p){return texture(volume,p/32.).r;}
  float flash(){return exp(-surge*1.25);}
`;
const project=/* glsl */`
    vec4 mvPosition=modelViewMatrix*vec4(pointM,1.);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`;
const output=/* glsl */`
    gl_FragColor=vec4(colour,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const riverVertex=/* glsl */`
  varying vec2 flow;
  void main(){
    flow=uv;
    vec3 pointM=position;
`;
const riverFragment=/* glsl */`
  varying vec2 flow;
  void main(){
    float motion=flow.y-clockS*.079;
    vec3 q=vec3(flow.x*1.8,motion*15.,clockS*.085);
    float crust=noiseAt(q)*.54+noiseAt(q*2.9)*.29+noiseAt(q*8.4)*.17;
    float edge=abs(flow.x)+.23*(noiseAt(q*.56)-.5);
    float hot=(1.-smoothstep(.36,.97,edge))*(1.-smoothstep(.51,.73,crust));
    vec3 rock=vec3(.032,.018,.014)*(.35+crust);
    vec3 molten=vec3(2.3,.052,.002)*hot+vec3(4.,1.16,.035)*pow(hot,4.);
    vec3 colour=rock+molten*(.5+.55*powerK+.75*flash());
`;

// A rising column feeds a spreading, downwind anvil. Three-dimensional
// deformations use the very same field as the shading, even across UV seams.
const smokeVertex=/* glsl */`
  attribute vec4 seed;
  varying vec3 sampleP, facing;
  varying vec3 lightData;
  void main(){
    bool blast=seed.x>.84;
    // Uniformly stagger the inner train so even after several minutes the
    // vent never appears detached from the rest of the column.
    bool inner=seed.x<.26;
    float age=inner?fract(seed.x*108./29.+clockS*.055):
      fract((seed.x-.26)/.58+clockS*(.049+.014*seed.w));
    if(blast)age=clamp((surge-seed.z*.35)/6.,0.,1.);
    float spread=age*age;
    float theta=seed.y*6.283185+age*(3.+seed.z*2.4);
    float curl=age*33.-clockS*1.37;
    float lobe=.5+.5*sin(curl+1.4*seed.w);
    float radius=(.084+1.58*age-.64*spread)*(.49+.73*seed.w)*(.7+.49*lobe);
    float dist=(.025+age*1.75)*(.43+.73*seed.z);
    float h=age*(4.35-1.68*age)*(.77+.43*seed.w);
    float drift=spread*3.2;
    if(inner){
      dist*=.11;
      radius=(.093+.79*age)*(.77+.49*lobe);
      h=age*(4.35-1.68*age);
    }
    if(blast){
      h=age*(3.1-1.2*age)*(.34+seed.w);
      dist=age*(1.5-age)*(.83+seed.z);
      radius=(.09+.54*age)*(.65+seed.w*.59);
      drift=age*.45;
    }
    radius*=smoothstep(0.,.019,age)*(1.-smoothstep(.78,1.,age));
    vec3 center=vec3(drift+cos(theta)*dist,h,-.35*drift+sin(theta)*dist);
    center.xz+=age*.44*vec2(sin(curl*.56),cos(curl*.71));
    vec3 n=position;
    float spin=clockS*(.2+seed.z*.23);
    n.xy=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*n.xy;
    sampleP=n*2.1+seed.yzw*15.+vec3(.0,-clockS*.19,.0);
    float folds=noiseAt(sampleP)*.65+noiseAt(sampleP*1.92)*.35;
    vec3 offset=n*radius*(.55+.9*folds);
    offset.x+=offset.y*age*.79;
    vec3 p=center+offset;
    p.y*=.77+.26*powerK;
    facing=n;
    lightData=vec3(p.y,folds,blast?1.-age:seed.z*.23);
    vec3 pointM=p*unitM;
`;
const smokeFragment=/* glsl */`
  varying vec3 sampleP,facing,lightData;
  void main(){
    vec3 n=normalize(facing);
    float h=max(0.,lightData.x);
    float grit=noiseAt(sampleP*3.8)*.64+noiseAt(sampleP*9.7)*.25+noiseAt(sampleP*21.)*.11;
    float grain=grit-.5;
    float ridges=lightData.y-.5;
    float lighting=smoothstep(-.55,1.15,dot(sun,n)+.8*ridges+.61*grain);
    float dust=smoothstep(.27,2.94,h);
    vec3 dark=mix(vec3(.021,.019,.023),vec3(.105,.108,.125),dust);
    vec3 lit=mix(vec3(.17,.138,.117),vec3(.52,.46,.39),dust);
    vec3 colour=mix(dark,lit,lighting)*(.93+.98*grain+.84*ridges);
    float flame=max(0.,.81-h*(1.64-.46*powerK)+grain*.94+.78*lightData.z-.34*n.y+.45*ridges);
    float burn=(.66+.52*powerK+1.6*flash())*flame*flame;
    colour+=burn*(vec3(2.2,.084,.005)+vec3(1.25,.39,.012)*flame*flame);
`;

// Eruption jets entrain fine ash. Stagger parcels along each arcing jet,
// allowing the cool ends to stretch and shear away from the hot source.
const wispVertex=/* glsl */`
  attribute vec4 seed;
  varying vec3 dustP;
  varying vec3 density;
  void main(){
    float jet=floor(seed.x*9.+.001);
    float path=seed.x*9.-jet;
    float age=fract(path+clockS*(.156+.069*fract(jet*.61)));
    float angle=jet*2.4+.46*sin(.76*clockS-3.*age+jet);
    vec3 radial=vec3(cos(angle),0.,sin(angle));
    float reach=.6+fract(jet*.73)*1.42;
    float lift=.39+fract(jet*.42)*1.1;
    vec3 center=radial*reach*age+vec3(.49*age*age,age*(2.3-1.68*age)*lift,0.);
    float radius=(.032+.16*age)*(.73+seed.y*.64);
    vec3 p=center+radius*(position+seed.yzw-.5);
    p+=radial*(position.y*.097);
    vec3 pointM=p*unitM;
    vec3 eye=cameraPosition-(modelMatrix*vec4(center*unitM,1.)).xyz;
    float fade=smoothstep(.0,.12,age)*(1.-smoothstep(.54,1.,age));
    density=vec3(age,fade,max(0.,dot(position,normalize(eye))));
    dustP=position*1.76+seed.yzw*13.-vec3(0.,clockS*.37,0.);
`;
const wispFragment=/* glsl */`
  varying vec3 dustP,density;
  void main(){
    float dust=.68*noiseAt(dustP)+.32*noiseAt(dustP*4.2);
    float heat=1.-smoothstep(.04,.34+.18*flash(),density.x);
    float opacity=density.y*density.z*smoothstep(.23,.74,dust)*(.72+.22*heat);
    vec3 colour=mix(vec3(.085,.075,.067),vec3(3.4,.32,.009),heat*heat)*(.53+dust);
`;

// Ballistic spindle-shaped clasts follow their velocity. The same batch
// includes small flakes carried aloft then deposited on the lee side.
const debrisVertex=/* glsl */`
  attribute vec4 seed;
  varying vec3 light;
  void main(){
    bool ash=seed.x>.49;
    bool blast=seed.x<.15;
    float theta=seed.y*6.283185;
    vec3 dir=vec3(cos(theta),0.,sin(theta));
    float g=9.81/unitM;
    float velocity=sqrt(2.*g*(.23+seed.w*1.16)*(.57+.52*powerK));
    float life=2.*velocity/g+3.3;
    float t=blast?surge-seed.z*.85:mod(seed.z*life+clockS,life);
    float side=(.31+.94*seed.z+float(blast)*.35)*sqrt(g*.22);
    vec3 p=dir*(.053+side*t);
    p.y=t*(velocity-.5*g*t);
    vec3 axis=normalize(dir*side+vec3(0.,velocity-g*t,0.));
    float size=.0035+.011*pow(seed.w,4.);
    float trail=.015+.071*(1.-smoothstep(0.,1.,t/life));
    if(blast){size*=1.65;trail*=1.68;}
    float hot=(1.-smoothstep(.27,.92,t/life))*(.75+.25*position.y);
    if(blast && (t<0. || t>life)){size=0.;trail=0.;p=vec3(0.);}
    if(ash){
      float a=fract(clockS*(.024+.013*seed.w)+seed.z);
      p=vec3(a*3.,3.9*(1.-a)*(.46+.7*seed.w),-.94*a)+dir*(.24+1.6*seed.w);
      p.xz+=.05*vec2(sin(clockS+theta),cos(clockS*.72+theta));
      size=(.001+.0028*seed.z)*smoothstep(0.,.12,a)*(1.-smoothstep(.8,1.,a));
      trail=size*1.57;
      hot=0.;
    }
    vec3 right=vec3(dir.z,0.,-dir.x);
    vec3 pointM=unitM*(p+right*(position.x*size)+axis*(position.y*trail)+cross(right,axis)*(position.z*size));
    light=vec3(.044,.032,.028)+hot*vec3(7.5,.46,.006)+pow(hot,4.)*vec3(6.,2.1,.25);
`;
const debrisFragment=/* glsl */`
  varying vec3 light;
  void main(){
    vec3 colour=light;
`;

/** All distances are in metres. Four static batches, only clock uniforms
 * change in flight. No offscreen pass, lights or per-particle CPU updates. */
export class Volcano{
  private readonly root=new T.Group();
  private readonly time={value:0};
  private readonly power={value:1};
  private readonly surge={value:100};
  private lastBlast=-100;
  private readonly noise:T.Data3DTexture;
  private readonly meshes:T.Mesh<T.BufferGeometry,T.ShaderMaterial>[]=[];

  constructor(scene:T.Object3D, peak:Peak, heightAt:Height, sun=new T.Vector3(.54,.32,-.78).normalize()){
    let state=319437;
    const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
    const origin=summit(peak,heightAt);
    const unit=T.MathUtils.clamp(89+origin.y*.31,98,382);
    this.root.position.copy(origin);
    this.root.name='Erupting summit';
    this.noise=noiseVolume(random);
    const add=(name:string,geometry:T.BufferGeometry,vertex:string,fragment:string)=>{
      const wisps=vertex===wispVertex;
      const material=new T.ShaderMaterial({
        uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),clockS:this.time,powerK:this.power,
          surge:this.surge,unitM:{value:unit},volume:{value:this.noise},sun:{value:sun}},
        fog:true,
        transparent:wisps,depthWrite:!wisps,
        side:vertex===riverVertex?T.DoubleSide:T.FrontSide,
        vertexShader:'#include <fog_pars_vertex>\n'+shared+vertex+project,
        fragmentShader:'#include <fog_pars_fragment>\n'+shared+fragment+
          (wisps?output.replace('vec4(colour,1.)','vec4(colour,opacity)'):output)
      });
      const mesh=new T.Mesh(geometry,material);
      mesh.name=name;
      this.root.add(mesh);
      this.meshes.push(mesh);
    };
    add('Lava channels',lava(origin,heightAt,unit,random),riverVertex,riverFragment);
    add('Ash column',cloudBatch(new T.IcosahedronGeometry(1,3),108,random,unit),smokeVertex,smokeFragment);
    add('Cinders and tephra',cloudBatch(new T.OctahedronGeometry(1),1152,random,unit),debrisVertex,debrisFragment);
    add('Ash streamers',cloudBatch(new T.IcosahedronGeometry(1,1),108,random,unit),wispVertex,wispFragment);
    scene.add(this.root);
  }

  burst(){
    this.lastBlast=this.time.value;
    this.surge.value=0;
  }

  update(elapsedSeconds:number,intensity=1){
    this.time.value=elapsedSeconds;
    this.surge.value=Math.max(0,elapsedSeconds-this.lastBlast);
    this.power.value=T.MathUtils.clamp(intensity,0,1);
  }

  dispose(){
    this.root.removeFromParent();
    for(const mesh of this.meshes){
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.noise.dispose();
  }
}
