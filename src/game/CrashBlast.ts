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
    style = vec4(age,shape.y,kind,t);
    pigment = tint;
    uvLocal = position.xy;
    if(age<0. || age>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
    float drag = kind==2. ? .65 : 1.8;
    float travel = (1.-exp(-drag*t))/drag;
    vec3 p = launch.xyz + flight.xyz*travel;
    p.y -= .5*shape.w*t*t;
    float size = shape.x*(.24+.76*sqrt(age));
    if(kind==0.) { // smoke and dust
      p.y += t*t*1.1;
      p.x += t*1.8;
    }
    if(kind==1.) { // fuel fire
      p.y += 2.*t;
      size *= 1.35-.7*age;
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
      vec2 uv=uvLocal+vec2(phase,phase*.41-age*.34);
      float n=.6*texture2D(grain,uv*.058).r
             +.27*texture2D(grain,uv*.14).r
             +.13*texture2D(grain,uv*.36).r;
      if(kind==3.) {
        float band=abs(r-.85+.12*(n-.5));
        opacity*=.6*(1.-smoothstep(.015,.085,band))*n;
      } else {
        float mass=1.-r+(n-.5)*.66;
        opacity*=smoothstep(.06,.55,mass);
        if(kind==0.) {
          color*=.55+n+uvLocal.y*.32;
          opacity*=.69*smoothstep(0.,.11,age);
        } else {
          float heat=clamp(mass+.18-age*.88,0.,1.);
          color=mix(pigment,vec3(4.,1.7,.35),heat*heat);
          opacity*=.57;
        }
      }
    }
    gl_FragColor=vec4(color,opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class CrashBlast {
  private root=new Group();
  private clock={value:0};
  private grain:DataTexture;
  private batches:Mesh<InstancedBufferGeometry,ShaderMaterial>[]=[];

  constructor(scene:Scene,origin:Vector3,water:boolean){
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
      if(water)emit(haze,0,rand()*.2,1.4+rand(),8+rand()*6,3,9+rand()*16,6+rand()*17,6,.74,.88,.96);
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
