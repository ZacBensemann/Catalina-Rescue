import * as THREE from 'three';
import type {PacificMap} from './PacificMaps.ts';

// Surveyed lips on the inner walls of the glacial inlets and fault valleys.
// [east and south offsets in metres, angle from east, horizontal run].
// Start and landing heights come from the flight collision mesh.
const lips:Record<number,[number,number,number,number]>={
  421:[511,365,60,200],431:[-521,298,135,200],
  443:[917,524,60,375],457:[-771,643,90,270],
  467:[-124,-747,255,270],479:[130,-777,285,270],
  487:[672,192,60,270],499:[-492,197,135,450],
  503:[0,296,120,200],521:[-390,-156,255,120],
  541:[135,-1076,45,270],547:[-386,-256,210,250],
  563:[-1012,633,285,240],571:[-422,279,150,240],
  587:[-854,459,285,220],599:[-658,-94,180,270]
};

const vertexShader=`
  #include <fog_pars_vertex>
  uniform float uTime;
  attribute vec3 flow;
  varying vec2 vUv;
  varying vec3 vFlow;
  void main(){
    vec3 p=position;
    vUv=uv;
    vFlow=flow;
    float size=flow.z;
    if(size>0.0){
      // A steady cycle of overlapping updrafts.
      float age=fract(uTime*0.135+flow.x);
      p+=size*vec3(age*0.38,age*0.59,age*0.16);
      vFlow.y=age;
    }else{
      float stream=uv.y-uTime*flow.y;
      p.xz+=uv.y*(1.0-uv.y)*vec2(9.0,5.0)*sin(14.0*stream+flow.x);
    }
    vec4 mvPosition=modelViewMatrix*vec4(p,1.0);
    if(size>0.0)mvPosition.xy+=(uv-0.5)*size*(0.65+vFlow.y);
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }`;

const fragmentShader=`
  #include <fog_pars_fragment>
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vFlow;
  void main(){
    float phase=vFlow.x;
    float alpha,foam;
    if(vFlow.z>0.0){
      vec2 q=vUv*2.0-1.0;
      float cloud=max(0.0,1.0-dot(q,q));
      float life=4.0*vFlow.y*(1.0-vFlow.y);
      alpha=cloud*cloud*life*(0.31+0.07*sin(q.x*7.0+q.y*5.0+phase));
      foam=0.8;
    }else{
      float travel=vUv.y-uTime*vFlow.y;
      float crossFlow=vUv.x+0.022*sin(17.0*travel+phase);
      float edge=smoothstep(0.0,0.18,min(crossFlow,1.0-crossFlow));
      float threads=sin(47.0*crossFlow+phase+sin(11.0*travel));
      float flecks=sin(92.0*crossFlow+25.0*travel+phase);
      float spray=smoothstep(0.38,1.0,vUv.y);
      foam=clamp(0.54+threads*0.22+flecks*0.18+spray*0.2,0.0,1.0);
      alpha=edge*(0.52+0.44*foam)*(1.0-spray*0.52);
    }
    vec3 tint=mix(vec3(0.27,0.57,0.64),vec3(0.94,1.0,1.0),foam);
    #ifdef USE_FOG
      tint*=0.16+0.84*smoothstep(0.03,0.54,fogColor.b);
    #endif
    gl_FragColor=vec4(tint,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

export class Cascades {
  private readonly clock={value:0};

  constructor(group:THREE.Group,map:PacificMap,islands:{x:number,z:number,r:number,h:number,seed:number}[],
              ground:(x:number,z:number)=>number){
    if(map!=='fjord' && map!=='rift')return;
    const pos:number[]=[],uv:number[]=[],flow:number[]=[],indices:number[]=[];
    const quad=(i:number,n:number)=>indices.push(i,i+1,i+n,i+n,i+1,i+n+1);
    for(const island of islands){
      const site=lips[island.seed];
      if(!site)continue;
      const [east,south,angle,run]=site;
      const dx=Math.cos(angle*Math.PI/180),dz=Math.sin(angle*Math.PI/180);
      const x=island.x+east,z=island.z+south;
      const lip=ground(x,z),endX=x+dx*run,endZ=z+dz*run;
      const pool=Math.max(0,ground(endX,endZ)),drop=lip-pool;
      if(!(drop>90))continue;
      const width=Math.min(72,drop*.105),rate=Math.sqrt(4.905/drop);
      const seed=island.seed;
      // The sheet breaks around the lip into a main flow and two thinner
      // side streams. Equal time steps produce accelerating vertical travel.
      for(const branch of [0,-1,1]){
        const cols=branch?2:5,rows=24;
        const span=width*(branch===0 ? 1 : branch<0 ? .29 : .16);
        const start=pos.length+1,stride=(cols+1)*3;
        for(let j=0;j<=rows;j++){
          const t=j/rows;
          for(let i=0;i<=cols;i++){
            const u=i/cols;
            const across=width*branch*(.67+.43*t)+(u-.5)*span*(1+t*t*.72);
            const reach=run*t*(1-.11*Math.abs(branch))+span*.09*Math.sin(6*u+seed)*t;
            const px=x+dx*reach-dz*across,pz=z+dz*reach+dx*across;
            const floor=Math.max(0,ground(px,pz));
            if(j<rows && i<cols)quad(pos.length/3,cols+1);
            pos.push(px,floor,pz);
            uv.push(u,t);
            flow.push(seed+branch*13,rate,0);
          }
        }
        // Each strand starts at its own lip height. Trace back from the foot
        // so a protruding ledge cannot make the stream flow uphill.
        for(let i=0;i<=cols;i++){
          const top=start+i*3,bottom=top+rows*stride;
          const head=pos[top]-.35,foot=pos[bottom]-1;
          pos[top]=head;
          pos[bottom]=foot;
          for(let j=rows-1;j>0;j--){
            const k=top+j*stride,t=j/rows;
            const arc=head-(head-foot)*t*t;
            const y=Math.max(pos[k]+1.4,Math.min(pos[k]+drop*.14,arc));
            pos[k]=Math.min(head,Math.max(y,pos[k+stride]));
          }
        }
      }
      for(let i=0;i<9;i++){
        const across=width*(i%3-1)*.72;
        const ahead=width*(.08+.15*Math.floor(i/3));
        const px=endX+ahead*dx-across*dz,pz=endZ+ahead*dz+across*dx;
        const size=width*(1.55+.52*Math.sin(seed+i*8));
        quad(pos.length/3,2);
        for(let k=0;k<4;k++){
          pos.push(px,pool+size*.03,pz);
          uv.push(k%2,k>>1);
          flow.push(seed*.013+i*.382,0,size);
        }
      }
    }
    if(!pos.length)return;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setAttribute('flow',new THREE.Float32BufferAttribute(flow,3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    geometry.boundingSphere!.radius+=250;
    const material=new THREE.ShaderMaterial({
      uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uTime:this.clock},
      vertexShader,fragmentShader,fog:true,transparent:true,depthWrite:false,
      side:THREE.DoubleSide,forceSinglePass:true
    });
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name='Mountain cascades';
    group.add(mesh);
  }

  update(time:number):void{this.clock.value=time;}
}
