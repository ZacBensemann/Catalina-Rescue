import {
  AdditiveBlending, BufferAttribute, DataTexture, DoubleSide, Group, InstancedBufferAttribute,
  InstancedBufferGeometry, LinearFilter, Mesh, NormalBlending, RedFormat,
  RepeatWrapping, Scene, ShaderMaterial, Vector3
} from 'three';

// The impact and its afterburn share one clock, independent of the stopped
// flight simulation. Motion is analytic so low frame rates don't skip bursts.
const vertex = /* glsl */ `
  uniform float clock;
  attribute vec4 launch; // initial offset and delay
  attribute vec4 flight; // velocity and lifetime
  attribute vec4 shape;  // diameter, phase, kind and gravity
  attribute vec3 tint;
  varying vec2 uvLocal;
  varying vec4 style;
  varying vec3 pigment;
  void main(){
    float t = clock-launch.w;
    float age = t/flight.w;
    float kind = shape.z;
    style = vec4(age,shape.y,kind,age*.34);
    pigment = tint;
    uvLocal = position.xy;
    if(age<0. || age>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
    if(kind==5.) {
      // The scorch shares the haze batch. Its flight.xz holds terrain grade.
      vec2 offset=position.xy*shape.x;
      style.w=0.;
      gl_Position=projectionMatrix*modelViewMatrix*
        vec4(offset.x,launch.y+dot(offset,flight.xz),offset.y,1.);
      return;
    }
    float drag = kind==2. ? .65 : 1.8;
    float travel = (1.-exp(-drag*t))/drag;
    vec3 p = launch.xyz + flight.xyz*travel;
    p.y -= .5*shape.w*t*t;
    float size = shape.x*(.24+.76*sqrt(age));
    if(kind==0. || kind==4.) { // smoke, dust and spray
      p.y += t*t*1.1;
      p.x += t*1.8;
    }
    if(kind==1.) { // fuel fire
      p.y += 2.*t;
      size *= 1.35-.7*age;
      // Faster rising lobes roll through their grain faster. Bake the
      // cooling edge into vertex color, leaving a hot core below it.
      style.w=age*(.52+flight.y*.025);
      pigment.g*=1.2-.58*position.y-.42*age;
    }
    vec4 center = modelViewMatrix*vec4(p,1.);
    if(kind==2.) {
      // Project the instantaneous velocity into the camera plane for streaks.
      vec3 v = flight.xyz*exp(-drag*t)-vec3(0.,shape.w*t,0.);
      vec2 dir = (mat3(modelViewMatrix)*v).xy;
      float speed = length(dir);
      dir /= max(.001,speed);
      center.xy += dir*position.y*(shape.x+.026*speed)
        + vec2(-dir.y,dir.x)*position.x*shape.x;
      if(p.y<0.) { gl_Position=vec4(2.,2.,2.,1.); return; }
    } else if(kind==3.) {
      center = modelViewMatrix*vec4(p+vec3(position.x,0.,position.y)*size,1.);
    } else if(kind==4.) {
      // Narrow jets fan out and settle into a low sheet of mist.
      float height=.62-.36*age;
      center.xy+=position.xy*size*vec2(.16/height,height);
      pigment*=.9+.22*position.y;
    } else {
      center.xy += position.xy*.5*size;
      if(kind==0. && shape.w>0.) center.y-=position.y*.18*size;
    }
    gl_Position=projectionMatrix*center;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D grain;
  varying vec2 uvLocal;
  varying vec4 style;
  varying vec3 pigment;
  void main(){
    float age=style.x, phase=style.y, kind=style.z;
    float r=length(uvLocal);
    float opacity=1.-smoothstep(.36,1.,age);
    vec3 color=pigment;
    if(kind==2.) {
      opacity*=1.-smoothstep(.12,1.,r);
    } else {
      vec2 uv=uvLocal+vec2(phase,phase*.41-style.w);
      float fleck=texture2D(grain,uv*.36).r;
      float n=.6*texture2D(grain,uv*.058).r
             +.27*texture2D(grain,uv*.14).r
             +.13*fleck;
      if(kind==5.) {
        // Fixed grain leaves a charred core and a broken, feathered perimeter.
        float edge=r+.42*(n-.5)+.13*abs(uvLocal.y);
        opacity=(1.-smoothstep(.14,.84,edge))*(.58+.27*fleck);
        opacity*=smoothstep(0.,.055,age)*(1.-smoothstep(.91,1.,age));
      } else if(kind==3.) {
        // A bright breaking crest leaves broken foam on the inside.
        float band=r-.85+.12*(n-.5);
        float crest=1.-smoothstep(.008,.054,abs(band));
        float foam=max(0.,1.-abs(band+.085)*9.)*fleck;
        opacity*=(.28+.52*n)*crest+.52*foam;
      } else {
        float mass=1.-r+(n-.5)*.66;
        opacity*=smoothstep(.06,.55,mass);
        if(kind==0. || kind==4.) {
          color*=.55+n+uvLocal.y*.32;
          opacity*=.69*smoothstep(0.,.11,age);
        } else {
          float heat=clamp(mass+.18-age*.88-.18*uvLocal.y,0.,1.);
          color=mix(pigment,vec3(4.,2.3,.75),heat*heat);
          opacity*=.34+.34*heat;
        }
      }
    }
    gl_FragColor=vec4(color,opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

type Ground=(x:number,z:number)=>number|null|undefined;

// Fit one quad at impact, before the billowing dust. Reject discontinuities,
// curved or steep slopes, and low shores where waves may cross the surface.
function addScorch(haze:number[],origin:Vector3,ground:Ground){
  const {x,y,z}=origin,r=7.5;
  if(!Number.isFinite(y) || y<4)return;
  const east=ground(x+r,z),south=ground(x,z+r);
  if(east==null || south==null)return;
  const dx=(east-y)/r,dz=(south-y)/r;
  if(!(Math.hypot(dx,dz)<=.25))return;
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
    const u=i*r/2,v=j*r/2;
    const h=ground(x+u,z+v);
    if(h==null || h<4 || !(Math.abs(h-y-dx*u-dz*v)<.035))return;
  }
  // Clear the thin runway overlay as well as the terrain depth buffer.
  haze.push(0,.085,0,0, dx,0,dz,3.2, r,0,5,0, .018,.011,.007);
}

export class CrashBlast {
  private root=new Group();
  private clock={value:0};
  private grain:DataTexture;
  private batches:Mesh<InstancedBufferGeometry,ShaderMaterial>[]=[];

  constructor(scene:Scene,origin:Vector3,water:boolean,ground?:Ground){
    this.root.position.copy(origin);
    scene.add(this.root);
    // Seed locally to keep replays reproducible without changing game RNG.
    let seed=179;
    const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    this.grain=new DataTexture(Uint8Array.from({length:128*128},()=>rand()*256),128,128,RedFormat);
    this.grain.wrapS=this.grain.wrapT=RepeatWrapping;
    this.grain.minFilter=this.grain.magFilter=LinearFilter;
    this.grain.needsUpdate=true;
    const haze:number[]=[],fire:number[]=[];
    if(!water && ground)addScorch(haze,origin,ground);
    // Each row supplies one instance. Emit outward from the impact point.
    const emit=(out:number[],kind:number,delay:number,life:number,size:number,
      radius:number,speed:number,rise:number,gravity:number,r:number,g:number,b:number)=>{
      const a=rand()*Math.PI*2, x=Math.cos(a),z=Math.sin(a);
      out.push(x*radius,kind===3 ? .28 : 1+rand(),z*radius,delay,
        x*speed,rise,z*speed,life,size,rand()*50,kind,gravity,r,g,b);
    };
    for(let i=0;i<19;i++){
      emit(fire,1,rand()*.14,.55+rand()*.62,9+rand()*8,rand(),rand()*17,4+rand()*15,0,2,.16,.012);
      emit(haze,0,.08+rand()*.6,2.9+rand(),11+rand()*9,rand()*2,rand()*14,4+rand()*13,0,.055,.049,.046);
    }
    for(let i=0;i<95;i++){
      emit(fire,2,rand()*.15,.45+rand()*1.2,.048+rand()*.084,1,8+rand()*31,3+rand()*29,16,4,1.1,.13);
      if(water)emit(haze,2,rand()*.23,1.3+rand(),.1+rand()*.26,2,4+rand()*19,7+rand()*26,14,.79,.94,1);
      else emit(haze,2,rand()*.12,1.2+rand(),.08+rand()*.21,1,3+rand()*17,3+rand()*16,13,.063,.041,.026);
    }
    for(let i=0;i<23;i++){
      if(water)emit(haze,4,rand()*.2,1.4+rand(),8+rand()*6,3,9+rand()*16,6+rand()*17,6,.74,.88,.96);
      else emit(haze,0,rand()*.24,1.8+rand(),10+rand()*9,3,10+rand()*19,rand()*5,1.7,.38,.26,.15);
    }
    if(water)for(let i=0;i<3;i++)emit(haze,3,i*.42,2.3,22,0,0,0,0,.86,.98,1);
    for(let i=0;i<48;i++){
      const time=i*.065;
      if(water && time>1.1)break;
      emit(fire,1,time,.44+rand()*.37,4+rand()*6,rand()*5,1,4+rand()*8,0,1.9,.1,.008);
      if(i%3===0)emit(haze,0,time,2.4,10+rand()*5,rand()*3,1,8+rand()*7,0,.033,.03,.032);
    }
    this.batch(haze,false);
    this.batch(fire,true);
  }

  private batch(data:number[],glow:boolean){
    const geometry=new InstancedBufferGeometry();
    geometry.setIndex([0,1,2,0,2,3]);
    geometry.setAttribute('position',new BufferAttribute(
      new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3));
    geometry.instanceCount=data.length/15;
    let offset=0;
    for(const name of ['launch','flight','shape','tint']){
      const width=name==='tint'?3:4;
      const values=data.filter((_,i)=>i%15>=offset && i%15<offset+width);
      geometry.setAttribute(name,new InstancedBufferAttribute(Float32Array.from(values),width));
      offset+=width;
    }
    const material=new ShaderMaterial({
      vertexShader:vertex,fragmentShader:fragment,
      uniforms:{clock:this.clock,grain:{value:this.grain}},
      blending:glow?AdditiveBlending:NormalBlending,transparent:true,depthWrite:false,side:DoubleSide
    });
    material.forceSinglePass=true;
    const mesh=new Mesh(geometry,material);
    mesh.frustumCulled=false;
    mesh.renderOrder=glow?52:51;
    this.batches.push(mesh);
    this.root.add(mesh);
  }

  update(dt:number){this.clock.value+=dt;}

  dispose(){
    this.root.removeFromParent();
    this.grain.dispose();
    for(const mesh of this.batches){
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.batches.length=0;
  }
}
