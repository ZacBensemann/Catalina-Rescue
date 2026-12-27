import * as T from 'three';
import type {FireHud} from '../game/FireMission';

type Point={x:number,y:number,z:number};
type Height=(x:number,z:number)=>number;
type Uniforms=Record<string,T.IUniform>;
type FireView=Pick<FireHud,'windX'|'windZ'|'cells'|'village'|'radius'|'drops'|'scooping'>;

// A periodic four-octave field. Fine turbulence and broad ridges in the
// same sample keep the smoke and fire inexpensive on a phone.
function turbulence(random:()=>number){
  const size=128;
  const bytes=new Uint8Array(size*size*4);
  const values=new Float32Array(size*size);
  const smooth=(t:number)=>t*t*(3-2*t);
  for(let stride=8;stride>=1;stride/=2){
    const n=size/stride;
    const lattice=Float32Array.from({length:n*n},random);
    const at=(x:number,y:number)=>lattice[(x%n)+(y%n)*n];
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const i=Math.floor(x/stride),j=Math.floor(y/stride);
      const u=smooth(x/stride-i),v=smooth(y/stride-j);
      const a=at(i,j)*(1-u)+at(i+1,j)*u;
      const b=at(i,j+1)*(1-u)+at(i+1,j+1)*u;
      values[y*size+x]+=(a*(1-v)+b*v)*stride/15;
    }
  }
  for(let i=0;i<values.length;i++){
    bytes[4*i]=values[i]*255;
    bytes[4*i+1]=values[(i+2175)%values.length]*255;
    bytes[4*i+2]=values[(i+10907)%values.length]*255;
    bytes[4*i+3]=255;
  }
  const texture=new T.DataTexture(bytes,size,size);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

// A hillside village assembled from one batch of painted, instanced
// timbers. Walk the shore for stable foundations instead of flattening
// terrain. The central lookout and red roof give the pilot a landmark.
function village(site:Point,height:Height,random:()=>number){
  const boxes:T.Matrix4[]=[],tints:T.Color[]=[];
  const obj=new T.Object3D();
  const center=new T.Vector3();
  const up=new T.Vector3(0,1,0);
  let yaw=0;
  function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,slope=0){
    obj.position.set(x,y,z).applyAxisAngle(up,yaw).add(center);
    obj.scale.set(w,h,d);
    obj.rotation.set(0,yaw,slope,'YXZ');
    obj.updateMatrix();
    boxes.push(obj.matrix.clone());
    tints.push(new T.Color(color));
  }
  const iron=0x344351,cream=0xffe9ba,scarlet=0xd74127;
  center.copy(site);
  for(const x of [-1.7,1.7])for(const z of [-1.7,1.7]){
    box(iron,x,1,z,.43,16,.43);
    box(cream,x,9.8,z,.21,2.6,.21);
  }
  box(cream,0,8.1,0,5.2,.5,5.2);
  box(iron,0,9.6,0,3.9,2.5,3.9);
  box(scarlet,0,11,0,5,.55,5);
  box(cream,0,13,0,.24,4,.24);
  box(scarlet,0,15,0,.52,1,.52);
  // Sample several different bearings for each house, avoiding steep
  // cliffs and deep water. The extra plinth reaches the low corner.
  const occupied:Point[]=[site];
  for(let i=0;i<8;i++){
    let best=Infinity;
    for(let k=0;k<24;k++){
      const a=(i+.6*random())*Math.PI*.25;
      const r=12+random()*16;
      const x=site.x+Math.cos(a)*r,z=site.z+Math.sin(a)*r;
      if(occupied.some(p=>Math.hypot(p.x-x,p.z-z)<12))continue;
      const y=height(x,z);
      if(y<.6)continue;
      const grade=Math.max(Math.abs(height(x-4,z)-height(x+4,z)),
        Math.abs(height(x,z-4)-height(x,z+4)),Math.abs(y-site.y)*.31);
      if(grade>=best || grade>6)continue;
      best=grade;
      center.set(x,y,z);
      yaw=-a;
    }
    if(!Number.isFinite(best))continue;
    occupied.push(center.clone());
    const roof=[scarlet,0x19758a,0x527a76,0xc76131][i%4];
    const floor=best*.47+.6;
    box(0x736151,0,floor-2,0,6.2,4,8.4);
    box(cream,0,floor+1.67,0,6.1,3.4,8.3);
    box(iron,0,floor+1.24,4.16,1.65,2.48,.17);
    for(const sign of [-1,1]){
      box(0x274258,sign*3.08,floor+1.9,0,.12,1.34,5.4);
      box(cream,sign*3.17,floor+1.9,0,.13,1.35,.27);
      box(0x835733,sign*1.44,floor+3.5,0,3.2,.66,8.25,sign*-.38);
      box(roof,sign*1.62,floor+4,0,3.77,.32,9.45,sign*-.38);
    }
    box(cream,0,floor+4.68,0,.3,.16,9.6);
  }
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.88}),boxes.length);
  for(let i=0;i<boxes.length;i++){
    mesh.setMatrixAt(i,boxes[i]);
    mesh.setColorAt(i,tints[i]);
  }
  mesh.receiveShadow=true;
  mesh.name='Coastal settlement and lookout';
  return mesh;
}

function layer(name:string,geometry:T.BufferGeometry,uniforms:Uniforms,vertex:string,fragment:string){
  const material=new T.ShaderMaterial({
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...uniforms},
    transparent:true,depthWrite:false,fog:true,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform float time,spacing;
      uniform vec2 wind;
      uniform vec3 sun;
      uniform vec3 front[FRONTS];
      `+vertex+`
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D turbulence;
      uniform float time;
      uniform vec3 sun;
      `+fragment+`
        if(alpha<.006)discard;
        gl_FragColor=vec4(colour,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
    defines:{FRONTS:uniforms.front.value.length}
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;
  mesh.frustumCulled=false;
  return mesh;
}

// Drape water-darkened firebreaks and charred patches over the actual
// collision surface. Edges are torn up with the same field as the fire.
function ground(hud:FireView,height:Height,uniforms:Uniforms){
  const pos:number[]=[],cell:number[]=[],idx:number[]=[];
  const seg=14;
  for(const [i,c] of hud.cells.entries()){
    for(let j=0;j<=seg;j++)for(let k=0;k<=seg;k++){
      const u=k/seg-.5,v=j/seg-.5;
      const x=c.x+u*hud.radius*1.42,z=c.z+v*hud.radius*1.42;
      const n=pos.length/3;
      pos.push(x,height(x,z)+.19,z);
      cell.push(u*2,v*2,i);
      if(j && k)idx.push(n-seg-2,n-1,n,n-seg-2,n,n-seg-1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('cell',new T.Float32BufferAttribute(cell,3));
  geo.setIndex(idx);
  const mesh=layer('Wet ground and blackened brush',geo,uniforms, /* glsl */ `
    attribute vec3 cell;
    varying vec2 p,field;
    varying vec3 levels;
    void main(){
      p=cell.xy;
      field=position.xz*.026;
      levels=front[int(cell.z)];
      vec4 mvPosition=viewMatrix*vec4(position,1.);
  `, /* glsl */ `
    varying vec2 p,field;
    varying vec3 levels;
    void main(){
      vec3 n=texture2D(turbulence,field).rgb;
      float edge=1.-smoothstep(.49,1.08,length(p)+.64*(n.r-.5));
      float wet=levels.y, ember=levels.x*(1.-wet);
      vec3 colour=mix(vec3(.031,.018,.009),vec3(.01,.084,.097),wet);
      float fuel=n.g+.25*n.b;
      float seam=1.-smoothstep(.01,.08,abs(fuel-.67));
      float pulse=.8+.2*sin(time*4.+n.r*14.);
      colour+=vec3(2.3,.235,.008)*ember*pulse*(.18+seam+smoothstep(.58,.88,fuel));
      float alpha=edge*.86*max(wet,levels.z);
  `);
  mesh.material.polygonOffset=true;
  mesh.material.polygonOffsetFactor=-1;
  mesh.material.polygonOffsetUnits=-1;
  mesh.renderOrder=-3;
  return mesh;
}

function quads(){
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  return geo;
}

const plumeSeconds=14;
const puffsPerCell=16;

// Each puff keeps the heat and moisture it had when it left the hillside.
// Only update recycled slots, so a drop can't bleach the airborne column.
function emitSmoke(geo:T.BufferGeometry,hud:FireView,steam:number[],time:number,previous?:number){
  const {emission,seed}=geo.attributes;
  let changed=false;
  for(let i=0;i<emission.count;i++){
    const phase=seed.getX(i);
    if(previous!==undefined && Math.floor(phase+time/plumeSeconds)===Math.floor(phase+previous/plumeSeconds))continue;
    const id=Math.floor(i/puffsPerCell);
    const heat=Math.fround(hud.cells[id].heat),vapour=Math.fround(steam[id]);
    if(emission.getX(i)===heat && emission.getY(i)===vapour)continue;
    emission.setXY(i,heat,vapour);
    changed=true;
  }
  if(changed)emission.needsUpdate=true;
}

function fire(hud:FireView,height:Height,uniforms:Uniforms,random:()=>number,smoke:boolean){
  const geo=quads(),base:number[]=[],seeds:number[]=[];
  const count=smoke?puffsPerCell:30;
  for(const [i,c] of hud.cells.entries()){
    for(let j=0;j<count;j++){
      const theta=2.39996*j+i;
      const dist=hud.radius*.54*Math.sqrt((j%9)/9);
      const x=c.x+dist*Math.cos(theta),z=c.z+dist*Math.sin(theta);
      base.push(x,Math.max(.15,height(x,z)),z,i);
      seeds.push(smoke?(j/count+i*.381966)%1:j/count,random(),random(),random());
    }
  }
  geo.instanceCount=base.length/4;
  geo.setAttribute('base',new T.InstancedBufferAttribute(new Float32Array(base),4));
  geo.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seeds),4));
  if(smoke)geo.setAttribute('emission',
    new T.InstancedBufferAttribute(new Float32Array(geo.instanceCount*2),2).setUsage(T.DynamicDrawUsage));
  const mesh=layer(smoke?'Windblown smoke and steam':'Flame fronts and embers',geo,uniforms, /* glsl */ `
    attribute vec4 base,seed;
    #ifdef SMOKE
      attribute vec2 emission;
      varying vec3 lightDir;
    #endif
    varying vec2 p,field;
    varying vec3 data;
    void main(){
      float sizeM=min(45.,spacing);
      float turn=seed.y*6.283+time*.15;
      vec2 dir=vec2(cos(turn),sin(turn));
      p=position.xy;
      vec3 origin=base.xyz;
      vec2 radius;
      // Keep fire upright and the illuminated edge sunward when banking.
      vec2 up=vec2(viewMatrix[1][0],viewMatrix[1][1]);
      up=length(up)>.001?normalize(up):vec2(0.,1.);
      vec2 right=vec2(up.y,-up.x);
      #ifdef SMOKE
        float age=fract(seed.x+time/${plumeSeconds}.);
        float heat=emission.x, steam=emission.y;
        float lift=age*(1.2-.2*age);
        float f=max(heat,.62*steam);
        float size=sizeM*(.47+1.42*age)*(.81+seed.z*.42)*sqrt(f);
        origin.y+=sizeM*(.29+lift*(1.35+4.15*heat+seed.w*.6));
        origin.xz+=wind*(age*age*10.+age*2.6)+dir*sizeM*(.06+age*.48);
        radius=vec2(size,size*(1.13-.32*age));
        float alpha=smoothstep(0.,.065,age)*(1.-smoothstep(.59,1.,age+steam*.31))*
          max(heat,.75*steam)*smoothstep(.45,1.22,distance(cameraPosition,origin)/max(size,.1));
        if(alpha<.006)radius=vec2(0.);
        data=vec3(age,alpha,steam);
        field=mat2(dir.x,-dir.y,dir.y,dir.x)*p*.16+seed.zw;
        vec3 light=mat3(viewMatrix)*sun;
        lightDir=vec3(dot(light.xy,right),dot(light.xy,up),light.z);
      #else
        float heat=front[int(base.w)].x;
        float phase=time*2.9+seed.y*17.;
        float lengthM=sizeM*sqrt(heat)*(.74+.4*seed.w+.14*sin(phase));
        bool spark=seed.x>.39;
        if(spark){
          float age=fract(seed.z+time*(.35+seed.y*.5));
          origin.xz+=wind*age*1.4+dir*sizeM*.19*age;
          origin.y+=age*lengthM*(.7+seed.z*.87);
          radius=vec2(.19,.54)*heat*(1.-age);
          data=vec3(0.,heat,-1.);
        }else{
          origin.y+=lengthM*.4;
          origin.xz+=wind*.39*(1.+p.y)*sqrt(heat);
          radius=vec2(lengthM*(.24+.12*seed.z),lengthM*.63);
          data=vec3(phase,heat,seed.w);
        }
        field=vec2(.21*p.x,.26*p.y-time*.52)+seed.yz*3.;
      #endif
      vec4 mvPosition=viewMatrix*vec4(origin,1.);
      mvPosition.xy+=right*p.x*radius.x+up*p.y*radius.y;
  `, /* glsl */ `
    varying vec2 p,field;
    varying vec3 data;
    #ifdef SMOKE
      varying vec3 lightDir;
    #endif
    void main(){
      vec3 n=texture2D(turbulence,field).rgb;
      float r=dot(p,p);
      #ifdef SMOKE
        vec3 detail=texture2D(turbulence,field*2.7+vec2(.04,-.14)*data.x).rgb;
        float billow=dot(n,vec3(.74,.26,0.))+.42*(detail.g-.5);
        float density=.77-r+(billow-.5)*1.74;
        float alpha=.87*data.y*smoothstep(-.05,.69,density)*(1.-smoothstep(.63,1.,r));
        vec3 normal=normalize(vec3(p,sqrt(max(0.,1.-r)))+(n-.5)*1.35+(detail-.5)*.53);
        float lit=dot(normal,lightDir)*.48+.5;
        float rim=(1.-smoothstep(.05,.64,density))*lit;
        vec3 dark=mix(vec3(.022,.018,.017),vec3(.31,.36,.42),data.z);
        vec3 bright=mix(vec3(.53,.438,.34),vec3(1.25,1.28,1.31),data.z);
        vec3 colour=mix(dark,bright,lit*lit*(.36+.61*data.x)+.39*rim)*(.58+billow);
        colour+=vec3(1.46,.181,.012)*(1.-data.z)*pow(1.-data.x,7.)*max(.0,-p.y+.32);
      #else
        float h=p.y*.5+.5;
        float x=p.x+(n.g-.5)*(.58+.4*h)+sin(data.x+3.*h)*h*.18;
        float core=.91-h-abs(x)*.84+(n.x-.5)*.94+(n.z-.5)*.66;
        float alpha=smoothstep(-.13,.24,core)*smoothstep(0.,.19,h)*(1.-smoothstep(.78,1.,r));
        float hot=smoothstep(.03,.74,core);
        vec3 colour=vec3(1.76,.022,.002)+vec3(6.8,1.53,.051)*hot*hot;
        colour+=vec3(1.4,1.22,.48)*smoothstep(.74,1.02,core);
        if(data.z<0.){colour=vec3(6.,1.3,.14);alpha=1.-smoothstep(.01,1.,r);}
        alpha*=min(1.,data.y*2.4);
      #endif
  `);
  if(smoke)mesh.material.defines.SMOKE=1;
  mesh.renderOrder=smoke?-2:-1;
  return mesh;
}

// A water load opens as a trailing curtain, then fans into droplets and a
// low impact cloud. One draw covers the local wake and up to 16 crew drops.
const perLoad=128, maxLoads=17;
function spray(uniforms:Uniforms,random:()=>number){
  const geo=quads();
  const seeds=new Float32Array(perLoad*maxLoads*4);
  for(let i=0;i<seeds.length;i+=4){
    seeds[i]=((i/4)%perLoad)/perLoad;
    seeds[i+1]=random();
    seeds[i+2]=random();
    seeds[i+3]=random();
  }
  geo.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4));
  for(const key of ['launch','landing','timing']){
    const data=new T.InstancedBufferAttribute(new Float32Array(maxLoads*4),4,false,perLoad);
    geo.setAttribute(key,data.setUsage(T.DynamicDrawUsage));
  }
  geo.instanceCount=0;
  return layer('Scoop wake and falling water',geo,uniforms, /* glsl */ `
    attribute vec4 seed,launch,landing,timing;
    varying vec2 p,field;
    varying float strength;
    void main(){
      vec3 center;
      float radius;
      p=position.xy;
      float side=seed.z<.5?-1.:1.;
      if(timing.z<0.){
        // Spray curls outwards from both sides of the keel.
        vec2 forward=landing.xz;
        forward/=max(.1,length(forward));
        float age=fract(seed.x+time*.91);
        vec2 across=vec2(forward.y,-forward.x)*side;
        center=launch.xyz-landing.xyz*(age*1.2+.08);
        center.xz+=across*(1.4+(4.+seed.w*6.)*age);
        center.y=clamp(launch.y-.85,.15,1.35)+age*(1.-age)*(2.+15.*seed.y);
        radius=.42+age*(1.8+seed.z*2.3);
        strength=(1.-age)*timing.x;
      }else{
        float seconds=max(timing.y,.01);
        float age=clamp(timing.x/seconds,0.,1.);
        float fall=clamp(age-seed.x*.72*sin(age*3.14159)/max(2.,seconds),0.,1.);
        center=mix(launch.xyz,landing.xyz,fall);
        center.y+=4.905*seconds*seconds*fall*(1.-fall);
        float spread=.85+age*(4.+spacing*.27);
        vec2 radial=vec2(cos(seed.y*6.283),sin(seed.y*6.283));
        center.xz+=radial*spread*seed.z;
        center.y+=(seed.w-.65)*spread;
        float splash=max(0.,timing.x-seconds);
        center.xz+=splash*radial*(4.+seed.w*10.);
        center.y+=splash*(1.-splash*.42)*(11.+seed.x*8.);
        radius=(.55+spread*.41+splash*4.)*(.57+.73*seed.x)*timing.z;
        strength=(.64+.36*seed.w)*(1.-smoothstep(.08,1.94,splash));
      }
      field=p*.21+seed.zw+time*.12;
      vec4 mvPosition=viewMatrix*vec4(center,1.);
      // Cull the spray that would fill the camera at release or when
      // peeking directly through the wake during a touch-and-go.
      radius*=smoothstep(.2,.95,-mvPosition.z/max(.001,radius));
      mvPosition.xy+=p*radius;
  `, /* glsl */ `
    varying vec2 p,field;
    varying float strength;
    void main(){
      vec3 n=texture2D(turbulence,field).rgb;
      float a=dot(p,p);
      float alpha=.56*strength*smoothstep(.04,.88,1.-a+(n.g-.5)*1.36)*(1.-smoothstep(.71,1.,a));
      vec3 colour=mix(vec3(.22,.57,.75),vec3(1.39,1.61,1.7),smoothstep(.13,.88,n.r+p.y*.2));
  `);
}

/** A fixed number of GPU batches regardless of the fireline length. Only
 * per-cell values, the low-volume drop list and the clock change in flight. */
export class FireScene{
  private readonly root=new T.Group();
  private readonly clock={value:0};
  private readonly wind=new T.Vector2();
  private readonly front:T.Vector3[]=[];
  private readonly previousHeat:number[]=[];
  private readonly steam:number[]=[];
  private readonly noise:T.DataTexture;
  private readonly random:()=>number;
  private readonly height:Height;
  private readonly sun:T.Vector3;
  private wake=0;
  private water?:ReturnType<typeof spray>;
  private smoke?:ReturnType<typeof fire>;

  constructor(scene:T.Object3D,height:Height,sun=new T.Vector3(.54,.32,-.78).normalize()){
    this.height=height;
    this.sun=sun;
    let state=145561;
    this.random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
    this.noise=turbulence(this.random);
    this.root.name='Wildfire response';
    scene.add(this.root);
  }

  private initialize(hud:FireView){
    for(const cell of hud.cells){
      this.front.push(new T.Vector3(cell.heat,cell.wet,cell.heat>0?1:0));
      this.previousHeat.push(cell.heat);
      this.steam.push(0);
    }
    const uniforms={time:this.clock,wind:{value:this.wind},front:{value:this.front},
      sun:{value:this.sun},spacing:{value:hud.radius},turbulence:{value:this.noise}};
    this.water=spray(uniforms,this.random);
    this.root.add(village(hud.village,this.height,this.random),ground(hud,this.height,uniforms));
    this.smoke=fire(hud,this.height,uniforms,this.random,true);
    this.root.add(this.smoke,fire(hud,this.height,uniforms,this.random,false),this.water);
  }

  update(time:number,hud:FireView,position:Point,velocity:Point){
    if(!hud.cells.length)return;
    const previous=this.smoke?this.clock.value:undefined;
    if(!this.water)this.initialize(hud);
    const dt=Math.max(0,time-this.clock.value);
    this.clock.value=time;
    this.wind.set(hud.windX,hud.windZ);
    for(let i=0;i<hud.cells.length;i++){
      const c=hud.cells[i],level=this.front[i];
      const heat=c.heat>0 ? .29+.71*c.heat : 0;
      // Wetness retains the strongest dose. A weaker overlapping drop
      // can still cool the fire, so compare heat before flame smoothing.
      const cooling=c.wet>0?this.previousHeat[i]-c.heat:0;
      const dose=Math.max(0,c.wet-level.y,cooling);
      this.previousHeat[i]=c.heat;
      this.steam[i]=Math.max(0,this.steam[i]-dt/8,Math.sqrt(dose*level.x));
      level.x+=(heat-level.x)*(1-Math.exp(-dt*5));
      level.y=c.wet;
      if(c.heat>0)level.z=1;
    }
    emitSmoke(this.smoke!.geometry,hud,this.steam,time,previous);
    this.wake=hud.scooping?1:Math.max(0,this.wake-dt*2.5);
    const geo=this.water!.geometry;
    const {launch,landing,timing}=geo.attributes;
    let index=0;
    if(this.wake>0){
      launch.setXYZW(index,position.x,position.y,position.z,0);
      landing.setXYZW(index,velocity.x,0,velocity.z,0);
      timing.setXYZW(index,this.wake,0,-1,0);
      index++;
    }
    for(const d of hud.drops){
      if(index>=maxLoads)break;
      launch.setXYZW(index,d.from.x,d.from.y,d.from.z,0);
      landing.setXYZW(index,d.to.x,d.to.y,d.to.z,0);
      timing.setXYZW(index,d.elapsed,d.seconds,Math.sqrt(d.litres/2000),0);
      index++;
    }
    if(index)launch.needsUpdate=landing.needsUpdate=timing.needsUpdate=true;
    (geo as T.InstancedBufferGeometry).instanceCount=perLoad*index;
    this.water!.visible=index>0;
  }

  dispose(){
    this.root.removeFromParent();
    for(const mesh of this.root.children){
      if(mesh instanceof T.Mesh){
        if(mesh instanceof T.InstancedMesh)mesh.dispose();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
    this.root.clear();
    this.noise.dispose();
  }
}
