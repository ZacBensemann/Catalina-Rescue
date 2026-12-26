import {
  BufferAttribute,DynamicDrawUsage,InstancedBufferAttribute,InstancedBufferGeometry,
  Mesh,Scene,ShaderMaterial,Vector3
} from 'three';

// Space for an initial hit and a bounce per fragment. All motion runs on
// the replay clock, including the final mist after a fragment has settled.
const count=18,capacity=14*count;
const vertex=/* glsl */`
  uniform float clock;
  attribute vec4 launch;
  attribute vec4 flight;
  attribute vec4 shape;
  varying vec2 local;
  varying vec4 style;
  void main(){
    float t=clock-launch.w, age=t/flight.w;
    bool spray=shape.z>0., trail=shape.y>0.;
    local=position.xy;
    style=vec4(age,shape.yzw);
    if(age<0. || age>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
    float gravity=trail?9.81:(spray?6.:.7);
    float drag=trail?.7:1.8;
    float decay=exp(-drag*t);
    vec3 d=flight.xyz*((1.-decay)/drag);
    d.y-=.5*gravity*t*t;
    if(d.y<-.12){ gl_Position=vec4(2.,2.,2.,1.); return; }
    vec4 p=modelViewMatrix*vec4(launch.xyz+d,1.);
    if(trail){
      vec3 v=flight.xyz*decay-vec3(0.,gravity*t,0.);
      vec2 dir=(mat3(modelViewMatrix)*v).xy;
      float speed=length(dir);
      dir=speed>.001?dir/speed:vec2(0.,1.);
      p.xy+=dir*local.y*(shape.x+.026*speed)+vec2(dir.y,-dir.x)*local.x*shape.x;
    }else{
      vec2 aspect=spray?mix(vec2(.38,1.),vec2(.98,.48),age):vec2(1.,.62);
      p.xy+=local*aspect*shape.x*(.18+.82*sqrt(age));
    }
    gl_Position=projectionMatrix*p;
  }
`;

const fragment=/* glsl */`
  varying vec2 local;
  varying vec4 style;
  void main(){
    float age=style.x,r=length(local);
    bool water=style.z>0.;
    float alpha=1.-smoothstep(.28,1.,age);
    vec3 c=vec3(.76,.91,1.);
    if(style.y>0.){
      alpha*=1.-smoothstep(.08,1.,r);
      if(!water)c=mix(vec3(4.,1.6,.27),vec3(1.,.15,.012),age);
    }else{
      // Roll the mist edge without a second texture or a CPU noise update.
      vec2 u=local*7.+vec2(style.w,-age*3.);
      float billow=sin(u.x+sin(u.y))*cos(u.y+.7*sin(u.x));
      alpha*=.64*smoothstep(0.,.09,age)*(1.-smoothstep(.15,.98,r+.14*billow));
      if(!water)c=vec3(.38,.26,.15);
      c*=.97+.23*local.y+.19*billow;
    }
    gl_FragColor=vec4(c,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function buffer(){
  return new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage);
}

export class CrashContactFX {
  private readonly launch=buffer();
  private readonly flight=buffer();
  private readonly shape=buffer();
  private readonly clock={value:0};
  private readonly mesh:Mesh<InstancedBufferGeometry,ShaderMaterial>;
  private cursor=0;
  private until=0;
  private seed=391;

  constructor(scene:Scene){
    const g=new InstancedBufferGeometry();
    g.setIndex([0,1,2,0,2,3]);
    g.setAttribute('position',new BufferAttribute(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3));
    g.setAttribute('launch',this.launch);
    g.setAttribute('flight',this.flight);
    g.setAttribute('shape',this.shape);
    g.instanceCount=0;
    const m=new ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
      uniforms:{clock:this.clock},transparent:true,depthWrite:false});
    this.mesh=new Mesh(g,m);
    this.mesh.name='Debris contact spray and sparks';
    this.mesh.renderOrder=51;
    this.mesh.visible=this.mesh.frustumCulled=false;
    scene.add(this.mesh);
  }

  private random(){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
    return this.seed/4294967296;
  }

  hit(position:Vector3,velocity:Vector3,water:boolean){
    const speed=Math.hypot(velocity.x,velocity.z);
    const strength=Math.min(1,(speed*.45+Math.abs(velocity.y))/14);
    if(strength<.075)return;
    const heading=Math.atan2(velocity.x,velocity.z);
    const spread=speed<2?Math.PI:water?1.32:.76;
    const dx=Math.sin(heading),dz=Math.cos(heading);
    const scale=.32+.68*strength,drift=Math.min(speed,32);
    for(let i=0;i<count;i++){
      const k=this.cursor+i,trail=i>=7;
      const slice=((trail?i-7:i)+this.random())/(trail?count-7:7);
      const a=heading+spread*(2*slice-1);
      const delay=this.random()*.076;
      const life=(trail?.23:water?.62:.82)+this.random()*(trail?.34:.55);
      const outward=(2+this.random()*6)*strength;
      const forward=drift*(trail?.25+this.random()*.42:.14);
      const rise=(water?3+this.random()*10:trail?1+this.random()*4:.8+this.random()*2)*scale;
      const radius=(trail?(water?.115:.075):water?1.9:2.6)*(.72+this.random()*.6)*scale;
      this.launch.setXYZW(k,position.x,position.y+.12,position.z,this.clock.value+delay);
      this.flight.setXYZW(k,Math.sin(a)*outward+dx*forward,rise,
        Math.cos(a)*outward+dz*forward,life);
      this.shape.setXYZW(k,radius,+trail,+water,this.random()*50);
      this.until=Math.max(this.until,this.clock.value+delay+life);
    }
    this.launch.needsUpdate=this.flight.needsUpdate=this.shape.needsUpdate=true;
    const g=this.mesh.geometry;
    g.instanceCount=Math.max(g.instanceCount,this.cursor+count);
    this.cursor=(this.cursor+count)%capacity;
    this.mesh.visible=true;
  }

  update(dt:number){
    this.clock.value+=dt;
    if(this.mesh.visible && this.clock.value>=this.until){
      this.mesh.visible=false;
      this.mesh.geometry.instanceCount=this.cursor=0;
    }
  }

  dispose(){
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
