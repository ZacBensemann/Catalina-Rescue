import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {TorpedoShot} from '../game/TorpedoRack.ts';
import {waveSetGLSL} from '../world/WaveSets.ts';

// A single opaque draw for the air-dropped body, inspection bands,
// stabilisers and bronze tail. Nose faces down the local negative Z axis.
function body(){
  const parts:T.BufferGeometry[]=[];
  const tint=new T.Color();
  function add(part:T.BufferGeometry,hex:number){
    part.deleteAttribute('uv');
    const color=new Float32Array(part.attributes.position.count*3);
    tint.setHex(hex);
    for(let i=0;i<color.length;i+=3)tint.toArray(color,i);
    part.setAttribute('color',new T.BufferAttribute(color,3));
    parts.push(part);
  }
  const steel=0x8a9a99,gunmetal=0x34424a,brass=0xd49746;
  function shell(hex:number,...profile:[number,number][]){
    add(new T.LatheGeometry(profile.map(([z,r])=>new T.Vector2(r,z)),16).rotateX(Math.PI/2),hex);
  }
  shell(0xe77e20,[-2.6,0],[-2.56,.12],[-2.46,.211],[-2.31,.273],[-2.18,.29]);
  shell(gunmetal,[-2.18,.29],[-1.45,.29]);
  shell(0xe1e1ce,[-1.45,.29],[-1.36,.29]);
  shell(steel,[-1.36,.29],[1.14,.29],[1.57,.264],[1.92,.174],[2.29,.08]);
  shell(gunmetal,[2.29,.08],[2.52,.08],[2.58,0]);
  for(const z of [-2.18,-1.28,.84,1.14])shell(gunmetal,[z-.02,.293],[z+.02,.293]);
  for(let i=0;i<4;i++){
    const angle=i*Math.PI/2;
    add(new T.BoxGeometry(.036,.38,.68).translate(0,.279,1.97).rotateZ(angle),gunmetal);
    add(new T.BoxGeometry(.05,.064,.68).translate(0,.47,1.97).rotateZ(angle),0xe7ae4c);
    add(new T.BoxGeometry(.13,.25,.032).rotateY(.56).translate(0,.175,2.4).rotateZ(angle),brass);
  }
  add(new T.TorusGeometry(.31,.023,5,16).translate(0,0,2.4),steel);
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.36}));
  mesh.name='Torpedo';
  return mesh;
}

// A strip of froth and short-lived bow spray share one transparent draw.
// The strip grows only over water already crossed by the projectile.
function wash(){
  const positions:number[]=[],seeds:number[]=[],indices:number[]=[];
  const rows=54;
  for(let i=0;i<=rows;i++){
    for(let j=0;j<=4;j++){
      positions.push(j*.5-1,i/rows,0);
      seeds.push(0,0);
      const n=i*5+j;
      if(i<rows && j<4)indices.push(n,n+5,n+1,n+1,n+5,n+6);
    }
  }
  for(let i=0;i<40;i++){
    const n=positions.length/3;
    for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      positions.push(x,y,1);
      seeds.push(i/40,(i*17%41)/41);
    }
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('seed',new T.Float32BufferAttribute(seeds,2));
  geometry.setIndex(indices);
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,0,66),75);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),clock:{value:0},sea:{value:1},run:{value:0}},
    vertexShader:`
      #include <fog_pars_vertex>
      attribute vec2 seed;
      uniform float clock,sea,run;
      varying vec2 local;
      varying float spray;
      ${waveSetGLSL}
      float swell(float x,float z,float t){
        float a=x*.036-z*.028+t*2.1,b=-x*.024-z*.031+t*1.72;
        float h=.9*sin(x*.017+z*.008+t*1.45)+.72*cos(-x*.009+z*.021+t*1.18)
          +.48*sin((x+z)*.013-t*.92)+.22*sin(a)+.18*cos(b)+.1*sin(x*.052+z*.015-t*2.45)
          +.25*sin(x*.109+z*.237-t*1.6+1.45*sin(a))+.15*cos(x*.308-z*.142+t*1.82+1.27*cos(b));
        return sea*setHeight(h,waveSet(x,z,t).x);
      }
      void main(){
        float age=fract(seed.x+clock*1.7);
        bool drop=position.z>.5;
        float along=drop?min(run,age*13.)-1.:position.y*min(run,132.);
        float x=drop?sign(seed.y-.5)*(.35+age*(1.35+seed.y)):position.x*(1.3+along*.091);
        vec4 world=modelMatrix*vec4(x,0.,along,1.);
        world.y=swell(world.x,world.z,clock)+.22;
        if(drop)world.y+=age*(1.-age)*(2.+seed.y*4.);
        vec4 mvPosition=viewMatrix*world;
        if(drop)mvPosition.xy+=position.xy*(.14+age*.63);
        local=drop?position.xy:vec2(position.x,along);
        spray=drop?1.-age:-1.;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform float clock,run;
      varying vec2 local;
      varying float spray;
      void main(){
        float alpha;
        if(spray>=0.){
          alpha=spray*(1.-smoothstep(.05,1.,dot(local,local)));
        }else{
          float z=local.y,t=z-clock*4.;
          float x=local.x*(1.3+z*.091);
          float noise=sin(x*5.1+t*1.8)+cos(x*3.7-t*3.1)+sin(7.*x+4.*t+sin(t*.51));
          float crest=abs(abs(local.x)-.61+noise*.044);
          float wake=1.-smoothstep(.02,.32,crest);
          float bubbles=1.-smoothstep(.08,.57,abs(local.x+noise*.055));
          float fade=1.-smoothstep(.73,1.,z/max(.01,min(run,132.)));
          alpha=fade*(.68+.103*noise)*max(wake,bubbles)*(1.-smoothstep(.84,1.,abs(local.x)));
        }
        gl_FragColor=vec4(mix(vec3(.11,.55,.65),vec3(.99,1.,1.),smoothstep(.08,.62,alpha)),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Torpedo foam and spray';
  return mesh;
}

export class TorpedoTrail {
  readonly root=new T.Group();
  private readonly model=body();
  private readonly trail=wash();

  constructor(scene:T.Scene){
    this.root.visible=false;
    this.root.add(this.model,this.trail);
    scene.add(this.root);
  }

  update(shot:TorpedoShot,time:number,seaState=1){
    this.root.visible=true;
    this.root.position.set(shot.x,shot.y,shot.z);
    this.root.rotation.y=Math.atan2(-shot.vx,-shot.vz);
    const water=shot.phase==='water';
    this.model.rotation.x=water?0:Math.atan2(shot.vy,Math.hypot(shot.vx,shot.vz));
    this.model.position.y=water?-.14:0;
    this.trail.visible=water;
    if(!water)return;
    const uniforms=this.trail.material.uniforms;
    uniforms.clock.value=time;
    uniforms.run.value=shot.run;
    uniforms.sea.value=seaState;
  }

  hide(){this.root.visible=false;}

  dispose(){
    this.root.removeFromParent();
    for(const part of [this.model,this.trail]){
      part.geometry.dispose();
      part.material.dispose();
    }
  }
}
