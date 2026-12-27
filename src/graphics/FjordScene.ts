import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {silhouette} from '../game/FighterLOD.ts';
import {fjordRoutes} from '../game/FjordRoutes.ts';
import type {FjordState} from '../game/FjordPursuit.ts';
import {floatMilfordHull,type WaveAt} from './MilfordCruises.ts';

type XYZ=[number,number,number];
const navy=0x182f40,steel=0x6f8995,white=0xf5f3d9,glass=0x244453,orange=0xff6815;
const mint=0x46ffbe,red=0xd52b21;
const yAxis=new T.Vector3(0,1,0);
const calm:WaveAt=()=>0;

// One opaque draw per craft. The two interceptors share all GPU resources.
function parts(){
  const pieces:T.BufferGeometry[]=[];
  function paint(g:T.BufferGeometry,hex:number){
    const color=new T.Color(hex),rgb=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3)color.toArray(rgb,i);
    g.deleteAttribute('uv');
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    pieces.push(g);
  }
  function block(hex:number,x:number,y:number,z:number,w:number,h:number,d:number,bank=0){
    paint(new T.BoxGeometry(w,h,d).rotateZ(bank).translate(x,y,z),hex);
  }
  function post(hex:number,a:XYZ,b:XYZ,r:number){
    const c=new T.Vector3(...a),delta=new T.Vector3(...b).sub(c);
    c.addScaledVector(delta,.5);
    const g=new T.CylinderGeometry(r,r,delta.length(),6);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(yAxis,delta.normalize()));
    paint(g.translate(c.x,c.y,c.z),hex);
  }
  function finish(name:string){
    const mesh=new T.Mesh(mergeGeometries(pieces),new T.MeshLambertMaterial({vertexColors:true}));
    for(const p of pieces)p.dispose();
    mesh.name=name;
    return mesh;
  }
  return {pieces,block,post,paint,finish};
}

function patrol(detailed:boolean){
  const {block,post,paint,finish}=parts();
  // Long raised bow, short cutaway stern, survey bridge and a striped
  // foredeck for recognition during a steep camera pass.
  function hull(hex:number,low:number,high:number,width:number){
    const g=new T.BoxGeometry(1,1,45,1,1,detailed?18:9);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const z=p.getZ(i),bow=Math.max(0,(-z-5)/17.5)**1.75;
      const y=p.getY(i)>0?high:low;
      const w=width*(1-.984*bow)*(1+.095*Math.min(0,y-1));
      p.setXYZ(i,p.getX(i)*w,y+bow*1.85,z);
    }
    g.computeVertexNormals();
    paint(g,hex);
  }
  hull(0x863226,-2.7,.37,10);
  hull(navy,.37,3.17,10);
  hull(orange,3.17,3.56,10.06);
  hull(steel,3.56,3.78,10.18);
  block(0xadbec0,0,5.05,1,8.7,2.55,20);
  block(navy,0,6.43,1,9.15,.29,20.5);
  block(white,0,7.11,-3,7.2,1.2,9.2);
  block(glass,0,8.46,-3,7.69,1.65,9.74);
  block(white,0,9.39,-3,8.34,.3,10.4);
  block(orange,0,9.56,-3,6.7,.14,8.8);
  block(white,0,9.65,-3,1.35,.08,8.65);
  block(steel,0,8.68,7.37,3.3,4.36,3.27);
  block(navy,0,10.7,7.37,3.41,.85,3.42);
  for(let i=-2;i<=2;i++)block(white,i*1.81,8.46,-7.89,.14,1.7,.17);
  post(navy,[0,6.56,3],[0,19,3],.23);
  for(let j=0;j<3;j++)block(j===1?navy:white,0,4.03+j*.21,-11-j*1.42,5,.13,.98);
  for(const s of [-1,1]){
    post(steel,[s*2.7,6.5,4.4],[0,15,3],.18);
    post(navy,[s*3,9.48,-5.22],[s*3.24,14,-5.22],.048);
    block(s<0?red:mint,s*4,9.77,-7,.32,.43,.42);
    for(let j=0;j<5;j++){
      block(white,s*3.86,8.48,j*2.34-7.7,.13,1.71,.17);
      block(glass,s*4.35,5.42,j*3.42-6.4,.12,.82,2.23);
    }
    block(orange,s*3.14,7.17,7.4,1.37,1.3,5);
    block(white,s*3.14,7.66,7.4,1.46,.52,.61);
    block(white,s*4.94,1.92,-2,.18,2.61,1.24);
    if(detailed){
      post(white,[s*4.79,4.97,-5],[s*4.79,4.97,22],.053);
      post(white,[s*4.79,4.97,-5],[s*3.64,5.6,-14],.053);
      post(white,[s*3.64,5.6,-14],[0,6.77,-22.4],.053);
      for(let i=-5;i<=22;i+=3)post(white,[s*4.79,3.74,i],[s*4.79,5,i],.053);
    }
  }
  for(const h of [13,16.4])block(steel,0,h,3,6,.28,.4);
  block(white,0,17,3,4,.8,1.53);
  block(navy,0,4.1,16,6,.68,5);
  block(orange,0,4.6,16,1.31,.46,1.31);
  return finish('Pursuit · survey cutter');
}

export function fjordInterceptor(){
  const {pieces,paint,block,finish}=parts();
  const airframe=silhouette('mustang');
  const body=airframe.geometry;
  const bands=body.userData.fighterBands;
  const color=new T.Color(red);
  for(let i=0;i<bands.length;i+=2){
    for(let k=bands[i];k<bands[i+1];k++)body.attributes.color.setXYZ(k,color.r,color.g,color.b);
  }
  pieces.push(body);
  airframe.material.dispose();
  for(const s of [-1,1]){
    block(red,s*1.76,.39,4.46,.53,.23,.91);
    block(0x151b24,s*.46,.27,-2.23,.08,.16,1.4);
    block(navy,s*.29,.99,.87,.06,.39,.12);
    block(white,s*.089,1.38,4.65,.025,.14,1.03);
  }
  paint(new T.SphereGeometry(1,9,5).scale(.53,.41,1.13).translate(0,-.44,.45),steel);
  const fighter=finish('Pursuit · interceptor');
  const prop=new T.Mesh(new T.CircleGeometry(1.73,24),new T.MeshBasicMaterial({
    transparent:true,depthWrite:false,opacity:.19,side:T.DoubleSide,color:0xd9e6e5}));
  prop.position.set(0,.18,-3.92);
  fighter.add(prop);
  return fighter;
}

function exitBuoys(){
  const {block,post,paint,finish}=parts();
  for(const s of [-1,1]){
    const x=79*s;
    paint(new T.CylinderGeometry(2.7,3.1,2.4,10).translate(x,.4,0),navy);
    paint(new T.CylinderGeometry(2.74,2.74,1,10).translate(x,1.8,0),mint);
    for(const side of [-1,1])post(white,[x+side*1.84,2,0],[x,8,0],.18);
    block(mint,x,8.1,0,1.6,1.3,1.6);
  }
  return finish('Pursuit · safe channel');
}

// Depth-tested soft points share a single draw. A negative type marks
// lamps, which keep a small visible core in a long approach.
function effects(){
  const geometry=new T.BufferGeometry();
  const position=new T.BufferAttribute(new Float32Array(384*3),3).setUsage(T.DynamicDrawUsage);
  const style=new T.BufferAttribute(new Float32Array(384*3),3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position',position);
  geometry.setAttribute('style',style);
  const material=new T.ShaderMaterial({
    uniforms:{scale:{value:600}},transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      uniform float scale;
      attribute vec3 style;
      varying vec3 tint;
      varying float alpha,lamp;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*eye;
        lamp=step(style.z,-.5);
        float pixels=style.x*scale/max(1.,-eye.z);
        gl_PointSize=clamp(pixels,1.+lamp*23.,164.);
        float id=abs(style.z);
        tint=id<.5?vec3(.76,.94,1.):id<1.5?vec3(1.,.135,.007):vec3(.04,1.,.6);
        alpha=style.y*mix(smoothstep(.18,1.2,pixels),1.,lamp);
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying float alpha,lamp;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float q=max(0.,1.-dot(p,p));
        float core=lamp*smoothstep(.79,.985,q);
        gl_FragColor=vec4(mix(tint,vec3(1.),core),alpha*min(1.,q*q+core));
        #include <colorspace_fragment>
      }`
  });
  const points=new T.Points(geometry,material),buffer=new T.Vector2();
  points.name='Pursuit · signal and vapour';
  points.frustumCulled=false;
  points.onBeforeRender=(renderer,_,camera)=>{
    material.uniforms.scale.value=.5*renderer.getDrawingBufferSize(buffer).y*camera.projectionMatrix.elements[5];
  };
  let count=0;
  function dot(p:T.Vector3,w:number,opacity:number,type=0){
    position.setXYZ(count,p.x,p.y,p.z);
    style.setXYZ(count++,w,opacity,type);
  }
  function flush(){
    points.visible=count!==0;
    geometry.setDrawRange(0,count);
    position.needsUpdate=style.needsUpdate=true;
    count=0;
  }
  flush();
  return {points,dot,flush};
}

// Open navigation brackets mark the suggested altitude. They are deliberately
// much smaller than the actual turn radius and leave the flight path clear.
function bearing(){
  const parts:T.BufferGeometry[]=[];
  for(const s of [-1,1]){
    for(const y of [-1,1]){
      parts.push(new T.BoxGeometry(24,2.8,2.8).rotateZ(y*s*.51).translate(63*s,y*6,0));
    }
    parts.push(new T.BoxGeometry(13,2,2).translate(88*s,0,0));
  }
  const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshBasicMaterial({
    color:0xffdc87,transparent:true,depthWrite:false,toneMapped:false}));
  mesh.name='Pursuit · route cue';
  parts.forEach(g=>g.dispose());
  return mesh;
}

export class FjordScene{
  private readonly group=new T.Group();
  private readonly boat:T.Mesh;
  private readonly exit=exitBuoys();
  private readonly cue=bearing();
  private readonly fog=effects();
  private readonly route:typeof fjordRoutes[number];
  private readonly craft=[fjordInterceptor()];
  private readonly wings=Array.from({length:128},()=>({p:new T.Vector3(),born:-2,strength:0}));
  private readonly p=new T.Vector3();
  private readonly rotation=new T.Quaternion();
  private readonly angles=new T.Euler(0,0,0,'YXZ');
  private readonly count:number;
  private time=0;
  private next=0;
  private head=0;
  private smoke=1;

  constructor(scene:T.Scene,routeIndex:number,detailed:boolean){
    this.count=detailed?72:38;
    this.route=fjordRoutes[routeIndex];
    const points=this.route.points,first=points[0],second=points[1];
    const last=points[points.length-1],before=points[points.length-2];
    this.boat=patrol(detailed);
    this.boat.position.set(first.x,0,first.z);
    this.boat.rotation.set(0,Math.atan2(first.x-second.x,first.z-second.z),0,'YXZ');
    this.exit.position.set(last.x,0,last.z);
    this.exit.rotation.y=Math.atan2(before.x-last.x,before.z-last.z);
    this.craft.push(this.craft[0].clone());
    for(const plane of this.craft)plane.visible=false;
    this.cue.visible=false;
    this.group.name='Fjord pursuit';
    this.group.add(this.boat,this.exit,this.cue,this.fog.points,...this.craft);
    scene.add(this.group);
  }

  // Follow the smoothed visual positions when projecting the rear-view markers.
  visibleContacts(visit:(position:T.Vector3)=>void){
    for(const plane of this.craft)if(plane.visible)visit(plane.position);
  }

  update(dt:number,state:FjordState,pilot:T.Vector3,waveAt:WaveAt=calm){
    const t=this.time+=dt;
    const route=this.route.points,point=route[state.point];
    const escaping=state.phase==='escape',final=escaping && state.point===route.length-1;
    const {p,boat,exit,cue,fog}=this;
    this.smoke=state.phase==='recon'?1:Math.max(0,this.smoke-dt*.75);
    boat.visible=boat.position.distanceToSquared(pilot)<4800**2;
    if(boat.visible){
      floatMilfordHull(boat,waveAt,16,4.4);
      boat.updateMatrix();
      for(let i=0;i<this.count;i++){
        const age=(t*.14+i/this.count)%1;
        const side=i%3===0?0:(i%2?1:-1);
        p.set(side*(4.8+age*13)+Math.sin(i*44+age*8)*(1.5+age*2),0,(side?-11:22)+age*87);
        p.applyMatrix4(boat.matrix);
        p.y=waveAt(p.x,p.z)+.36+.18*Math.cos(i+t*3);
        fog.dot(p,3.7+3*age,.72*(1-age));
      }
      if(this.smoke>0){
        p.set(0,19,3).applyMatrix4(boat.matrix);
        fog.dot(p,2.4,this.smoke*(.68+.32*Math.cos(t*8)),-1);
        this.plume(boat,0,5,16,1,this.smoke);
      }
    }
    exit.visible=final || state.phase==='safe';
    if(exit.visible){
      // Tilt the existing single batch about its centre so each buoy
      // and its signal lamp ride the local water, 158 metres apart.
      const {x,z}=exit.position,yaw=exit.rotation.y;
      const dx=79*Math.cos(yaw),dz=-79*Math.sin(yaw);
      const left=waveAt(x-dx,z-dz),right=waveAt(x+dx,z+dz);
      exit.position.y=(left+right)*.5;
      exit.rotation.set(0,yaw,Math.asin(T.MathUtils.clamp((right-left)/158,-1,1)),'YXZ');
      exit.updateMatrix();
      for(const side of [-1,1]){
        p.set(side*79,9,0).applyMatrix4(exit.matrix);
        fog.dot(p,3,.84+.16*Math.sin(7*t),-2);
        this.plume(exit,side*79,9,0,2,.78);
      }
    }
    cue.visible=escaping && !!point;
    if(cue.visible){
      cue.position.set(point.x,point.y,point.z);
      cue.rotation.y=Math.atan2(pilot.x-point.x,pilot.z-point.z);
      cue.material.color.setHex(final?mint:0xffdc87);
      cue.material.opacity=(.64+.095*Math.cos(t*3))*T.MathUtils.smoothstep(pilot.distanceTo(cue.position),80,355);
    }
    const emit=t>=this.next;
    for(let i=0;i<2;i++){
      const pose=state.hunters[i],mesh=this.craft[i];
      if(!escaping || !pose){mesh.visible=false;continue;}
      p.set(pose.x,pose.y,pose.z);
      this.rotation.setFromEuler(this.angles.set(pose.pitch,pose.heading,pose.bank));
      const blend=!mesh.visible || mesh.position.distanceToSquared(p)>125**2?1:1-Math.exp(-19*dt);
      mesh.position.lerp(p,blend);
      mesh.quaternion.slerp(this.rotation,blend);
      mesh.visible=true;
      mesh.children[0].visible=pilot.distanceToSquared(mesh.position)<240**2;
      if(!emit)continue;
      for(const s of [-1,1]){
        const trail=this.wings[this.head++%this.wings.length];
        trail.p.set(s*5.6,.24,-.1).applyQuaternion(mesh.quaternion).add(mesh.position);
        trail.born=t;
        trail.strength=.08+.33*T.MathUtils.smoothstep(Math.abs(pose.bank),.24,1);
      }
    }
    if(emit)this.next=Math.max(this.next+.028,t);
    if(escaping)for(const trail of this.wings){
      const age=(t-trail.born)/.86;
      if(age<1)fog.dot(trail.p,4.1+age*2.7,(1-age)*trail.strength);
    }
    fog.flush();
  }

  private plume(mesh:T.Mesh,x:number,y:number,z:number,type:number,opacity:number){
    const t=this.time,n=this.count/2;
    for(let i=0;i<n;i++){
      const age=(t*.128+i/n)%1;
      const p=this.p.set(x,y,z).applyMatrix4(mesh.matrix);
      p.x+=age*(18+4*Math.sin(age*15-t*1.4)+Math.sin(i*51)*2);
      p.y+=age*78;
      p.z+=age*(7+4*Math.sin(age*16-t*1.7));
      this.fog.dot(p,2.4+age*(23+4*Math.cos(age*12+t)),opacity*(1-age*.92),type);
    }
  }

  dispose(){
    this.group.removeFromParent();
    const assets=new Set<T.BufferGeometry|T.Material>();
    this.group.traverse(o=>{
      if(o instanceof T.Mesh || o instanceof T.Points){
        assets.add(o.geometry);
        assets.add(o.material);
      }
    });
    for(const resource of assets)resource.dispose();
  }
}
