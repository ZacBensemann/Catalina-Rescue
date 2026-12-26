import * as T from 'three';
import type {WeatherState} from '../types';
import {CloudField,type WeatherOptions} from '../physics/CloudField.ts';
import {cloudAtlas} from './CloudAtlas.ts';

const vertex=/* glsl */`
  attribute vec4 lobe;   // world centre, width
  attribute vec4 shape;  // height, profile (-1 = rain), thickness, illumination
  uniform vec3 strike;
  uniform float flash,rainClock;
  varying vec4 lightData;
  varying vec2 coords;
  varying vec2 local;
  void main(){
    vec3 eye=(viewMatrix*vec4(lobe.xyz,1.)).xyz;
    vec2 up=vec2(viewMatrix[1][0],viewMatrix[1][1]);
    up=length(up)<.001 ? vec2(0.,1.) : normalize(up);
    vec2 right=vec2(up.y,-up.x);
    float height=shape.y<0.?shape.x:mix(shape.x,lobe.w,abs(viewMatrix[1][2]));
    vec2 offset=right*position.x*lobe.w+up*position.y*height;
    float rangeM=length(eye);
    float pulse=flash*(1.-smoothstep(75.,1060.,length(strike-lobe.xyz)));
    // Fade gently into the volume fog before any sheet crosses the eye plane.
    float alpha=shape.z*smoothstep(.17,.64,-eye.z/lobe.w);
    lightData=vec4(shape.w,alpha,rangeM,pulse);
    coords=(vec2(mod(shape.y,2.),floor(shape.y*.5))+.5+position.xy*.994)*.5;
    if(shape.y<0.){
      // Streaks travel down through the fixed shaft, sheared by crosswinds.
      // The atlas blue channel is independent of its four cloud profiles.
      coords=vec2(.5+.66*position.x+.13*position.y,.5+.68*position.y);
      coords+=vec2(.14*sin(shape.w+rainClock*.4),rainClock*.09+shape.w);
    }
    local=position.xy*2.;
    gl_Position=projectionMatrix*vec4(eye.xy+offset,eye.z,1.);
  }
`;

const fragment=/* glsl */`
  uniform sampler2D densityMap;
  uniform float day,storm,mist;
  varying vec4 lightData;
  varying vec2 coords;
  varying vec2 local;
  void main(){
    vec4 field=texture2D(densityMap,coords);
    float alpha=lightData.y;
    vec3 col;
    if(lightData.x<0.){
      // Fragmented trailing curtains, with diffuse bases at the surface.
      float streak=field.b*field.b;
      alpha*=(.17+.76*streak)*(1.-smoothstep(.23,1.,abs(local.x+.12*local.y)))
        *smoothstep(-.93,-.08,local.y+.32*streak)*(1.-smoothstep(.32,1.,local.y));
      col=mix(vec3(.048,.093,.16),vec3(.28,.39,.5),streak);
    }else{
      alpha*=field.a;
      float illumination=clamp(lightData.x*.36+field.r*.82,0.,1.);
      vec3 base=mix(vec3(.21,.29,.4),vec3(.026,.042,.062),storm);
      vec3 rim=mix(vec3(1.18,1.13,1.04),vec3(.34,.4,.5),storm);
      illumination*=mix(1.,smoothstep(-.7,.8,local.y)*.32+.68,storm);
      col=mix(base,rim,illumination*illumination);
      // Warm sun catches the anvil edge above the blue-grey rain shadow.
      float crown=smoothstep(.63,1.2,lightData.x+local.y*.19);
      col+=vec3(.4,.38,.35)*field.g*illumination*(1.-storm*.86);
      col+=storm*crown*vec3(.68,.61,.48)*(.62+field.g)*illumination;
    }
    float distanceHaze=smoothstep(240.,3400.,lightData.z)*.7;
    col=mix(col,mix(vec3(.48,.66,.84),vec3(.26,.34,.43),storm),distanceHaze);
    col=mix(col,vec3(.26,.33,.42),mist*.67);
    col*=mix(vec3(.034,.054,.105),vec3(1.),day);
    col+=lightData.w*vec3(.55,.75,1.1);
    gl_FragColor=vec4(col,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Bolt and branching filaments, rendered as a luminous ribbon with feathered
// edges. No point lights or changes to the scene's lighting shader variants.
function fork(){
  const positions:number[]=[],edges:number[]=[],indices:number[]=[];
  let seed=55;
  const jitter=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)-.5;
  function branch(x:number,y:number,z:number,n:number,side:number){
    for(let i=0;i<=n;i++){
      const k=positions.length/3;
      const w=side===0?1:.4*(1-i/n);
      positions.push(x,y,z,x,y,z);
      edges.push(-1,w,1,w);
      if(i)indices.push(k-2,k-1,k,k,k-1,k+1);
      x+=jitter()*.045+side*.023;
      z+=jitter()*.04;
      y-=1/38;
    }
  }
  branch(0,1,0,38,0);
  for(const row of [4,7,9,16,18,21,25,31]){
    const k=row*6;
    branch(positions[k],positions[k+1],positions[k+2],Math.min(13,38-row),row%2===0?1:-1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('edge',new T.Float32BufferAttribute(edges,2));
  geo.setIndex(indices);
  const mat=new T.ShaderMaterial({
    uniforms:{strength:{value:0}},transparent:true,blending:T.AdditiveBlending,side:T.DoubleSide,
    forceSinglePass:true,depthWrite:false,
    vertexShader:/* glsl */`
      attribute vec2 edge;
      varying float falloff;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        p.x+=edge.x*edge.y*clamp(-p.z*.008,3.,16.);
        falloff=edge.x;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:/* glsl */`
      varying float falloff;
      uniform float strength;
      void main(){
        float core=1.-smoothstep(.01,.18,abs(falloff));
        float halo=1.-smoothstep(0.,1.,abs(falloff));
        gl_FragColor=vec4(mix(vec3(.36,.58,1.),vec3(1.),core),
          strength*(core+.29*halo));
      }`
  });
  const bolt=new T.Mesh(geo,mat);
  bolt.visible=false;
  bolt.name='Storm discharge';
  bolt.renderOrder=-3;
  return bolt;
}

// x/z offset in cell radii, height fraction, width factor, height factor.
// Lower spreading body with a curled cap and higher overshooting lobes.
const billows=[
  [0,0,.23,2.55,.62],
  [.46,.34,.21,1.58,.53],
  [-.48,-.27,.22,1.56,.48],
  [-.08,.22,.46,1.96,.86],
  [.25,-.12,.61,1.52,.72],
  [-.26,.04,.68,1.43,.8],
  [.02,.01,.83,1.53,.51],
];

// Ascending squall, flared anvil and detached cap. Units match billows.
// A wall uses six lobes, an inner band four, a distant feeder only one.
const towers=[
  [0,0,.135,2.78,.39],
  [.04,.06,.39,2.32,.64],
  [-.13,.12,.65,2.29,.65],
  [.04,-.06,.86,3.08,.34],
  [-.45,-.17,.24,1.73,.46],
  [.29,.11,.92,1.53,.29],
  [.46,.04,.54,1.64,.52],
];

/** Persistent cloud layer. One sorted instanced draw, plus one draw only
 * while a discharge is visible. Sampling and movement use simulation time. */
export class NatureWeather {
  readonly field:CloudField;
  get icing(){return this.field.icing;}
  private readonly layer:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>;
  private readonly bolt=fork();
  private readonly atlas=cloudAtlas();
  private readonly strike=new T.Vector3();
  private readonly right=new T.Vector3();
  private readonly lobe:T.InstancedBufferAttribute;
  private readonly shape:T.InstancedBufferAttribute;
  private readonly thunder?:WeatherOptions['thunder'];
  private readonly reduced=typeof matchMedia!=='undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly drawOrder:number[];
  private readonly distanceSq:Float32Array;
  private lastAttempt=-1;
  private strikeAt=-Infinity;
  private lastTime=-1;

  constructor(scene:T.Scene,options:WeatherOptions){
    this.field=new CloudField(options);
    this.thunder=options.thunder;
    const count=this.field.cells.length;
    this.drawOrder=Array.from({length:count},(_,i)=>i);
    this.distanceSq=new Float32Array(count);
    const geo=new T.InstancedBufferGeometry();
    this.atlas.wrapT=T.RepeatWrapping;
    geo.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,-.5,.5,0,.5,.5,0],3));
    geo.setIndex([0,1,2,2,1,3]);
    const capacity=count*(billows.length+1);
    this.lobe=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    this.shape=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('lobe',this.lobe);
    geo.setAttribute('shape',this.shape);
    geo.instanceCount=0;
    const mat=new T.ShaderMaterial({
      uniforms:{densityMap:{value:this.atlas},day:{value:1},storm:{value:0},mist:{value:0},rainClock:{value:0},
        strike:{value:this.strike},flash:{value:0}},
      vertexShader:vertex,fragmentShader:fragment,
      transparent:true,depthWrite:false,
    });
    this.layer=new T.Mesh(geo,mat);
    this.layer.name='Pacific cloud banks';
    this.layer.frustumCulled=false;
    this.layer.renderOrder=-4;
    scene.add(this.layer,this.bolt);
  }

  update(time:number,position:T.Vector3,ambient:WeatherState,wind:T.Vector3,camera:T.Camera){
    const w=this.field.sample(time,position,ambient,wind);
    const uniforms=this.layer.material.uniforms;
    const cells=this.field.cells;
    const hurricane=this.field.hurricane;
    const cam=camera.position;
    for(let i=0;i<cells.length;i++){
      const c=cells[i];
      this.distanceSq[i]=(cam.x-c.x)**2+(cam.y-c.base-c.height*.4)**2+(cam.z-c.z)**2;
    }
    this.drawOrder.sort((a,b)=>this.distanceSq[b]-this.distanceSq[a]);
    let k=0;
    for(const i of this.drawOrder){
      const c=cells[i];
      if(c.opacity<.012)continue;
      const radius=c.radius;
      const sa=Math.sin(c.phase),ca=Math.cos(c.phase);
      const distant=T.MathUtils.smoothstep(this.distanceSq[i],2400**2,3180**2);
      const strength=T.MathUtils.smoothstep(c.storm,.1,.72);
      const radial=hurricane?Math.hypot(c.x,c.z):0;
      const outer=radial>1700;
      const limit=outer?1:hurricane?(c.wall?6:4):distant===1?4:billows.length;
      if(c.storm>.07){
        const depth=c.base+c.height*.26;
        this.lobe.setXYZW(k,c.x,depth*.49,c.z,radius*1.87);
        this.shape.setXYZW(k++,depth*1.32,-1,c.opacity*c.storm*.63,-1-c.phase);
      }
      for(let j=0;j<limit;j++){
        const q=billows[j],t=towers[j];
        const top=outer?.42:q[2]+(t[2]-q[2])*strength;
        const lean=top*top*strength;
        const dx=q[0]+(t[0]-q[0])*strength,dz=q[1]+(t[1]-q[1])*strength;
        // Rising air fans out from the eye and lags the rotating base.
        const x=c.x+(dx*ca-dz*sa)*radius+lean*(hurricane?.69*c.x+.21*c.z:-radius*.46);
        const z=c.z+(dx*sa+dz*ca)*radius+lean*(hurricane?.69*c.z-.21*c.x:radius*.21);
        const width=outer?2.8:q[3]+(t[3]-q[3])*strength;
        const height=outer?1.16:q[4]+(t[4]-q[4])*strength;
        this.lobe.setXYZW(k,x,c.base+c.height*top,z,width*radius);
        const fade=j<4||c.wall?1:1-distant;
        this.shape.setXYZW(k++,height*c.height,(i+j)%4,c.opacity*(.79+.13*c.storm)*fade,top);
      }
    }
    this.layer.geometry.instanceCount=k;
    this.lobe.needsUpdate=this.shape.needsUpdate=true;
    uniforms.day.value=T.MathUtils.smoothstep(w.sunElevation,-.25,.22);
    uniforms.mist.value=this.field.immersion;
    uniforms.rainClock.value=this.reduced?0:time;
    uniforms.storm.value=hurricane?.34+.54*T.MathUtils.smoothstep(Math.hypot(cam.x,cam.z),295,535)
      :T.MathUtils.smoothstep(w.cloudCover,.42,.86);
    // Strike times are irregular but repeatable. Do not replay a thunderclap
    // on joining an existing flight, on pause, or after a clock correction.
    const period=hurricane?10:14;
    const index=Math.floor(time/period);
    const salt=((Math.imul(index^this.field.seed,2654435761)>>>0)/4294967296);
    const start=index*period+2.9+salt*3.6;
    if(time>=start && this.lastTime<start && this.lastAttempt<index){
      this.lastAttempt=index;
      if(time-start<.6){
        const cell=hurricane?cells[Math.floor(salt*16)]:cells[(17+index*13)%cells.length];
        if(cell.storm>.4 && cell.opacity>.27){
          const h=cell.base+cell.height*.37;
          this.bolt.position.set(cell.x,0,cell.z);
          this.bolt.scale.set(h,h,h);
          this.bolt.rotation.y=salt*6.28;
          this.strike.set(cell.x,h,cell.z);
          this.strikeAt=start;
          const delta=this.right.copy(this.strike).sub(cam);
          const distance=delta.length();
          const pan=(delta.x*camera.matrixWorld.elements[0]+delta.y*camera.matrixWorld.elements[1]+
            delta.z*camera.matrixWorld.elements[2])/Math.max(distance,1);
          this.thunder?.(distance,pan);
        }
      }
    }
    this.lastTime=time;
    const age=time-this.strikeAt;
    const glow=age<0||age>1?0:Math.exp(-age*5.4);
    uniforms.flash.value=this.reduced?0:glow;
    this.bolt.visible=glow>.09&&!this.reduced;
    this.bolt.material.uniforms.strength.value=glow;
    return w;
  }

  dispose(){
    this.layer.removeFromParent();
    this.bolt.removeFromParent();
    this.layer.geometry.dispose();
    this.layer.material.dispose();
    this.bolt.geometry.dispose();
    this.bolt.material.dispose();
    this.atlas.dispose();
  }
}
