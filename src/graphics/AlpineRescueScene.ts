import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {buildEvacPassengers} from '../entities/EvacPassengers.ts';
import {alpineRoutes} from '../game/AlpineRoutes.ts';

type XYZ=[number,number,number];
type Height=(x:number,z:number)=>number|null;
const gold=0xffbf00, orange=0xff4406, dark=0x18212c, tape=0xfff9dd;

// One static draw per site, including all the narrow contrast trim.
function fittings(){
  const parts:T.BufferGeometry[]=[];
  function add(geometry:T.BufferGeometry,color:number){
    const rgb=new Float32Array(geometry.attributes.position.count*3);
    const tint=new T.Color(color);
    for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i);
    geometry.deleteAttribute('uv');
    geometry.setAttribute('color',new T.BufferAttribute(rgb,3));
    parts.push(geometry);
  }
  function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
    add(new T.BoxGeometry(w,h,d).translate(x,y,z),color);
  }
  function rod(color:number,a:XYZ,b:XYZ,r:number){
    const p=new T.Vector3(...a),v=new T.Vector3(...b).sub(p);
    p.addScaledVector(v,.5);
    const g=new T.CylinderGeometry(r,r,v.length(),6);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),v.normalize()));
    add(g.translate(p.x,p.y,p.z),color);
  }
  function finish(name:string){
    const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}));
    for(const g of parts)g.dispose();
    mesh.name=name;
    return mesh;
  }
  return {add,box,rod,finish,count:()=>parts.reduce((sum,g)=>sum+g.index!.count,0)};
}

function camp(x:number,z:number,y:number,height:Height){
  const {add,rod,box,finish,count}=fittings();
  const ground=(u:number,v:number)=>(height(x+u,z+v)??y)-y;
  // Two-tone tunnel tent with a recessed vestibule, guy ropes and sewn pole sleeves.
  const cx=-3,cz=-1;
  let floor=-Infinity;
  for(const i of [-1,1])for(const j of [-1,1])floor=Math.max(floor,ground(cx+i*1.6,cz+j*2));
  const arch=(w:number,h:number,d:number,offset:number,color:number)=>{
    const g=new T.CylinderGeometry(1,1,d,12,1,false,-Math.PI/2,Math.PI)
      .rotateX(-Math.PI/2).scale(w,h,1).translate(cx,floor,cz+offset);
    add(g,color);
  };
  arch(1.64,1.86,4,0,gold);
  arch(1.65,1.87,1.24,0,orange);
  arch(1.12,1.52,.08,2,orange);
  arch(.89,1.34,.08,2.05,dark);
  for(const v of [-1.96,-.64,.64,1.96]){
    add(new T.TorusGeometry(1,.018,5,12,Math.PI).scale(1.66,1.88,1.7).translate(cx,floor,cz+v),dark);
    for(const s of [-1,1]){
      const u=cx+s*2.62;
      rod(tape,[cx+s*1.33,floor+1.12,cz+v],[u,ground(u,cz+v),cz+v],.014);
    }
  }
  const skirt=new T.BoxGeometry(3.35,1,4.23).translate(cx,floor-.51,cz);
  const p=skirt.attributes.position;
  for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)<floor-.5?ground(p.getX(i),p.getZ(i))-.24:floor);
  skirt.computeVertexNormals();
  add(skirt,0x575756);
  box(dark,cx,floor-.04,cz,3.29,.1,4.2);

  function climber(u:number,v:number,jacket:number,signal:boolean){
    const a=ground(u,v);
    for(const s of [-1,1]){
      box(dark,u+s*.19,a+.08,v+.05,.19,.2,.36);
      rod(0x27384e,[u+s*.19,a+.15,v],[u+s*.1,a+.9,v],.102);
      const elbow:XYZ=[u+s*.44,a+(signal?1.64:1.06),v+.05];
      rod(jacket,[u+s*.19,a+1.32,v],elbow,.106);
      rod(jacket,elbow,[u+s*.51,a+(signal?1.94:.83),v+.22],.09);
      box(dark,u+s*.51,a+(signal?2:.8),v+.22,.14,.17,.15);
    }
    box(dark,u,a+1.2,v-.26,.47,.76,.29);
    add(new T.SphereGeometry(1,8,6).scale(.32,.46,.23).translate(u,a+1.13,v),jacket);
    box(dark,u,a+.96,v,.55,.078,.44);
    box(tape,u,a+1.24,v+.21,.36,.06,.04);
    add(new T.SphereGeometry(.18,8,6).translate(u,a+1.6,v),0xc98158);
    box(dark,u,a+1.62,v+.12,.29,.09,.13);
    add(new T.SphereGeometry(.209,8,4,0,Math.PI*2,0,Math.PI/2).translate(u,a+1.665,v),tape);
  }
  rod(dark,[0,-.2,0],[0,5,0],.058);
  for(let i=0;i<5;i++)rod(tape,[0,i,0],[0,i+.48,0],.062);
  box(orange,0,5,0,.33,.26,.33);
  const empty=count();
  climber(-1,2.5,orange,true);
  climber(1.45,1.16,0x14aac8,false);
  climber(3.1,2.49,gold,true);
  const mesh=finish('Alpine bivouac');
  mesh.position.set(x,y,z);
  return {mesh,empty};
}

function liferaft(){
  const {add,box,rod,finish}=fittings();
  add(new T.CylinderGeometry(1.98,1.91,.37,12).scale(1.27,1,1),dark);
  const ring=(r:number,h:number,color:number,start=0,arc=Math.PI*2)=>{
    add(new T.TorusGeometry(2,r,8,arc<1?2:36,arc).rotateZ(start)
      .rotateX(Math.PI/2).scale(1.27,1,1).translate(0,h,0),color);
  };
  ring(.33,.12,0xc83b0a);
  ring(.33,.57,gold);
  for(let i=0;i<12;i++){
    const angle=i*Math.PI/6;
    ring(.34,.57,dark,angle-.06,.12);
    ring(.35,.57,tape,angle-.036,.072);
  }
  box(orange,0,.38,-1.26,1.14,.44,.63);
  for(const s of [-1,1])box(dark,s*.39,.39,-1.26,.054,.47,.65);
  box(tape,0,.61,-1.26,.41,.045,.13);
  box(tape,0,.61,-1.26,.13,.045,.41);
  rod(dark,[0,.2,-1.81],[0,2.05,-1.81],.042);
  box(orange,0,2.06,-1.81,.26,.26,.26);
  const raft=finish('Wakatipu rescue raft');
  const party=buildEvacPassengers(raft.material);
  party.show(3);
  party.mesh.position.y=-.31;
  party.mesh.scale.setScalar(.86);
  raft.add(party.mesh);
  return {raft,people:party.mesh};
}

// The ground light, rising smoke, and a drifting parachute flare share one
// draw. Keep a minimum apparent diameter for acquisition from across the lake.
function signal(){
  const count=48;
  const geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array((count+2)*3),3);
  for(let i=0;i<count+2;i++)pos.setX(i,(i-2)/count);
  geo.setAttribute('position',pos);
  geo.boundingSphere=new T.Sphere(new T.Vector3(15,70,0),105);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{clock:{value:0},gain:{value:1},scale:{value:1}},
    vertexShader:`
      uniform float clock,scale;
      varying float light,alpha;
      void main(){
        float i=position.x;
        float size;
        vec3 offset=vec3(0.);
        light=0.;
        if(i<0.){
          float t=mod(clock,19.);
          if(i<-.03){
            light=.52+.48*pow(.5+.5*cos(clock*8.),6.);
            size=2.+light;
          }else{
            light=1.;
            offset=vec3(1.3*t,(153.-5.*t)*(1.-pow(max(0.,1.-t*.64),2.)),sin(t*.45)*2.);
            size=6.+sin(clock*22.);
            light*=1.-smoothstep(11.,13.,t);
          }
          alpha=light;
        }else{
          float a=fract(clock*.087+i);
          float curl=sin(13.*a-clock*.88);
          offset=a*vec3(30.+8.*curl+3.*sin(i*130.),97.,6.*cos(a*17.-clock)+3.*sin(i*151.));
          size=(2.+35.*a)*(1.+.16*sin(16.*a-clock*1.8));
          alpha=.61*(1.-smoothstep(.25,1.,a));
        }
        vec4 eye=modelViewMatrix*vec4(offset,1.);
        float farView=smoothstep(150.,2100.,-eye.z);
        float minimum=i<0.?mix(13.,26.+12.*light,farView):1.+6.*farView;
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(size*scale/max(1.,-eye.z),minimum,225.);
      }`,
    fragmentShader:`
      uniform float gain;
      varying float light,alpha;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=length(p);
        float bloom=max(0.,1.-r*r);
        vec3 color=vec3(1.,.038,.008);
        float opacity=bloom*bloom;
        if(light>0.){
          float star=exp(-36.*min(abs(p.x),abs(p.y)))*bloom;
          color=mix(color,vec3(1.,1.,.76),min(1.,star+1.-smoothstep(.11,.29,r)));
          opacity=min(1.,opacity*.54+star+1.-smoothstep(.22,.5,r));
        }
        gl_FragColor=vec4(color,gain*opacity*alpha);
        #include <colorspace_fragment>
      }`
  });
  const plume=new T.Points(geo,material),size=new T.Vector2();
  plume.onBeforeRender=(renderer,_,camera)=>{
    material.uniforms.scale.value=.5*renderer.getDrawingBufferSize(size).y*camera.projectionMatrix.elements[5];
  };
  return plume;
}

function ripples(){
  return new T.Mesh(new T.PlaneGeometry(20,17).rotateX(-Math.PI/2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock:{value:0}},
    vertexShader:`
      varying vec2 v;
      void main(){
        v=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 v;
      uniform float clock;
      void main(){
        float d=length(v);
        float a=atan(v.y,v.x);
        float ring=fract(d*4.-clock*.66+.09*sin(7.*a-clock)+.045*cos(16.*a+clock));
        float foam=(1.-smoothstep(.0,.095,abs(ring-.5)))*(.42+.24*sin(11.*a+clock));
        gl_FragColor=vec4(.76,.94,.99,foam*(1.-smoothstep(.25,1.,d)));
        #include <colorspace_fragment>
      }`
  }));
}

type Phase='search'|'approach'|'pickup'|'saved'|'lost';
export class AlpineRescueScene{
  private root=new T.Group();
  private flag=new T.Mesh(new T.PlaneGeometry(3.4,1.62,20,3).translate(1.7,0,0),
    new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  private ridge=signal();
  private lake=signal();
  private boat=liferaft();
  private rings=ripples();
  private base:ReturnType<typeof camp>;
  private started=false;
  private atCamp=true;

  constructor(scene:T.Scene,index:number,height:Height){
    const {ridge,raft}=alpineRoutes[index];
    this.base=camp(ridge.x,ridge.z,height(ridge.x,ridge.z)??ridge.y,height);
    const base=this.base.mesh;
    const uv=this.flag.geometry.attributes.uv,rgb=new Float32Array(uv.count*3);
    for(let i=0;i<uv.count;i++){
      const band=Math.floor(uv.getX(i)*6);
      new T.Color(band===1||band===4?tape:orange).toArray(rgb,i*3);
    }
    this.flag.geometry.setAttribute('color',new T.BufferAttribute(rgb,3));
    this.flag.position.set(0,3.97,0);
    this.ridge.position.y=5.16;
    base.add(this.flag,this.ridge);
    this.boat.raft.position.set(raft.x,0,raft.z);
    this.rings.position.copy(this.boat.raft.position);
    this.lake.position.set(0,2.2,-1.81);
    this.lake.visible=false;
    this.boat.people.visible=false;
    this.lake.material.uniforms.gain.value=0;
    this.boat.raft.add(this.lake);
    this.root.add(base,this.boat.raft,this.rings);
    scene.add(this.root);
  }

  update(dt:number,time:number,phase:Phase,waterHeight:number){
    const {raft,people}=this.boat;
    if(phase!=='lost')this.atCamp=phase==='search';
    this.base.mesh.geometry.setDrawRange(0,this.atCamp?Infinity:this.base.empty);
    people.visible=!this.atCamp&&phase!=='saved';
    raft.position.y=waterHeight+.055*Math.sin(time*2.3);
    raft.rotation.set(.035*Math.cos(time*1.8),.28+.09*Math.sin(time*.54),.043*Math.sin(time*1.47));
    this.rings.position.y=waterHeight+.08;
    this.rings.material.uniforms.clock.value=time;
    const {position,uv}=this.flag.geometry.attributes;
    for(let i=0;i<position.count;i++){
      const u=uv.getX(i),v=uv.getY(i),phase=u*8-time*5;
      position.setY(i,(v-.5)*1.62+u*(.14*Math.sin(phase)-.22));
      position.setZ(i,u*(.37*Math.cos(phase+v)+.12*Math.sin(2*phase)));
    }
    this.flag.geometry.computeVertexNormals();
    position.needsUpdate=true;
    this.pulse(this.ridge,phase==='search',dt);
    this.pulse(this.lake,phase==='approach'||phase==='pickup',dt);
    this.started=true;
  }

  private pulse(marker:ReturnType<typeof signal>,active:boolean,dt:number){
    const {clock,gain}=marker.material.uniforms;
    if(active&&!marker.visible)clock.value=0;
    clock.value+=dt;
    gain.value=this.started?T.MathUtils.clamp(gain.value+(active?3:-.65)*dt,0,1):Number(active);
    marker.visible=gain.value>0;
  }

  dispose(){
    this.root.removeFromParent();
    const materials=new Set<T.Material>();
    this.root.traverse(o=>{
      if(o instanceof T.Mesh || o instanceof T.Points){
        o.geometry.dispose();
        materials.add(o.material);
      }
    });
    for(const m of materials)m.dispose();
  }
}
