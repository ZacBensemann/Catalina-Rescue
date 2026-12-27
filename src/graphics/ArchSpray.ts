import * as T from 'three';
import type {Passage} from '../game/NatureRoutes.ts';
import {archSurge,archWaterline} from './ArchWater.ts';

/** One fixed set of launch sites for the entire course. The foam and
 * spray share the same sea-level intersections and incoming swells. */
export function archSpray(gates:Passage[],rocks:T.BufferGeometry[]){
  const positions:number[]=[],jets:number[]=[];
  let seed=4756;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  gates.forEach((g,i)=>{
    // Carry spacing across triangles so small facets don't spray more
    // than a long wall. The ascending crossing comes first, so (dz,-dx)
    // points out of the cliff, including inside the vaulted openings.
    let distance=random()*3.6;
    archWaterline(rocks[i],(x,z,u,v)=>{
      const dx=(u-x)*g.nz+(v-z)*g.nx,dz=(v-z)*g.nz-(u-x)*g.nx;
      const length=Math.hypot(dx,dz);
      if(!length)return;
      const px=g.x+x*g.nz+z*g.nx,pz=g.z+z*g.nz-x*g.nx;
      for(;distance<length;distance+=2.4+random()*2.4){
        positions.push(px+dx*distance/length,0,pz+dz*distance/length);
        jets.push(dz/length,-dx/length,random(),random());
      }
      distance-=length;
    });
  });
  return breakingSpray(positions,jets,'Canyon breaking spray');
}

export function breakingSpray(positions:number[],jets:number[],name:string){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('jet',new T.Float32BufferAttribute(jets,4));
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius+=65;
  const uniforms={...T.UniformsUtils.clone(T.UniformsLib.fog),
    time:{value:0},seaState:{value:1},pixels:{value:500},
    daylight:{value:1},upwind:{value:new T.Vector2()}};
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,fog:true,uniforms,
    vertexShader:`
      attribute vec4 jet;
      uniform float time,seaState,pixels;
      uniform vec2 upwind;
      varying vec3 spray;
      #include <fog_pars_vertex>
      ${archSurge}
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=vec4(2.,2.,2.,1.);
        gl_PointSize=1.;
        if(mvPosition.z>50. || mvPosition.z< -2600.)return;
        float storm=smoothstep(.65,1.8,seaState);
        float period=2.45+1.15*jet.w;
        float age=fract(time/period+jet.z)*period;
        // Sample the swell at launch. The airborne spray then follows
        // its own arc even after the incoming crest has fallen away.
        float wave=surge(position.xz,time-age);
        float force=smoothstep(.34-.12*storm,.91-.08*storm,wave);
        force*=1.+.39*min(0.,dot(upwind,jet.xy));
        if(force<.015)return;
        float bead=step(.77,jet.w);
        float speed=4.+force*(7.+6.*jet.w+4.*storm);
        float phase=age*9.81/(2.*speed);
        if(phase>=1.)return;
        vec2 drift=jet.xy*(2.+4.5*force)+vec2(-jet.y,jet.x)*(jet.z-.5)*6.;
        vec2 outflow=jet.xy*(.7+.8*seaState)+drift*age;
        float height=.5+wave*seaState*1.55+age*(speed-4.905*age);
        mvPosition+=modelViewMatrix*vec4(outflow.x,height,outflow.y,0.);
        float fade=smoothstep(0.,.16,age)*(1.-smoothstep(.36,1.,max(phase,age/period)));
        fade*=smoothstep(8.,42.,-mvPosition.z)*(1.-smoothstep(1200.,2600.,-mvPosition.z));
        float width=mix((4.6+8.*phase)*(.75+.54*force+.37*storm),1.1+jet.z,bead);
        gl_PointSize=clamp(width*pixels/max(1.,-mvPosition.z),1.,108.);
        gl_Position=projectionMatrix*mvPosition;
        spray=vec3(fade*force*(.61+.22*storm+.28*bead),jet.z*31.+age,bead);
        #include <fog_vertex>
      }`,
    fragmentShader:`
      varying vec3 spray;
      uniform float daylight;
      #include <fog_pars_fragment>
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        float r=dot(d,d);
        float curl=sin(d.x*8.+spray.y)*sin(d.y*11.-spray.y);
        float rim=1.-smoothstep(.02,1.,r+.23*curl*(1.-spray.z));
        vec3 tint=mix(vec3(.48,.78,.82),vec3(.96,1.,1.),.56-.32*d.y+.12*curl);
        gl_FragColor=vec4(tint*daylight,spray.x*rim*rim);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const points=new T.Points(geometry,material),size=new T.Vector2();
  points.name=name;
  points.onBeforeRender=(renderer,_scene,camera)=>{
    uniforms.pixels.value=.5*renderer.getDrawingBufferSize(size).y*camera.projectionMatrix.elements[5];
  };
  function update(time:number,seaState:number,windX=0,windZ=0,daylight=1){
    uniforms.time.value=time;
    uniforms.seaState.value=seaState;
    uniforms.upwind.value.set(-windX/9,-windZ/9).clampLength(0,1);
    uniforms.daylight.value=.026+.974*daylight;
    points.visible=seaState>0 && geometry.attributes.position.count>0;
  }
  return {points,update};
}
