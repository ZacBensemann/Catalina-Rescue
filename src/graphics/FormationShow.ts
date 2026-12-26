import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {ShowGate} from '../game/FormationChallenge.ts';

type Point={x:number,y:number,z:number};
const tau=2*Math.PI;
const red=0xdd3622,cream=0xfff2c8,navy=0x15344d;

/** A low-cost aerobatic lead. Single vertex-coloured shell with raised
 * cockpit, radial cowling, tapered surfaces and a striped rudder. */
function showPlane(){
  const body=new T.Group();
  const pieces:T.BufferGeometry[]=[];
  function paint(geo:T.BufferGeometry,tint:number){
    const g=geo.index?geo.toNonIndexed():geo;
    if(g!==geo)geo.dispose();
    g.deleteAttribute('uv');
    const c=new T.Color(tint),colors=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)c.toArray(colors,i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    pieces.push(g);
  }
  const pod=(x:number,y:number,z:number,a:number,b:number,c:number,color:number)=>
    paint(new T.SphereGeometry(1,18,12).scale(a,b,c).translate(x,y,z),color);
  pod(0,.1,-.7,1.02,1.12,4.85,red);
  pod(0,.3,.9,.78,.79,4.75,cream);
  pod(0,1,.15,.68,.85,1.49,navy);
  pod(0,1,.35,.7,.87,.1,cream);
  for(const [z,r,len,color] of [[-4.05,1.11,1.48,red],[-4.7,1.13,.21,cream],[-4.84,.94,.09,navy]]){
    paint(new T.CylinderGeometry(r,r,len,26).rotateX(Math.PI/2).translate(0,.04,z),color);
  }
  pod(0,.04,-4.94,.4,.4,.65,cream);
  const panel=(x:number,y:number,z:number,width:number,height:number,depth:number,color:number,slope=0)=>
    paint(new T.BoxGeometry(width,height,depth).rotateZ(slope).translate(x,y,z),color);
  for(const side of [-1,1]){
    for(let i=0;i<8;i++){
      const t=(i+.5)/8;
      panel(side*(.68+t*7),-.45+.52*t,-.82+.45*t,.92,.32-.17*t,3.25-1.9*t,
        i===4 || i===6?cream:red,side*.074);
    }
    pod(7.65*side,.07,-.37,.42,.14,.67,cream);
    pod(side*1.33,.56,4.49,2.1,.15,.85,red);
  }
  pod(0,1.05,4.72,.18,1.68,.93,red);
  panel(0,1.7,4.72,.39,.25,1.7,cream);
  panel(0,2.09,4.72,.34,.16,1.43,navy);
  const shell=mergeGeometries(pieces);
  pieces.forEach(g=>g.dispose());
  body.add(new T.Mesh(shell,new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.12})));
  const disc=new T.Mesh(new T.CircleGeometry(2.06,36),new T.MeshBasicMaterial({
    color:0xa3dce7,side:T.DoubleSide,transparent:true,opacity:.15,depthWrite:false}));
  disc.position.set(0,.04,-4.95);
  body.add(disc);
  return body;
}

// Two wingtip trails in one draw. Each sample is a soft, expanding puff,
// fading with age instead of abruptly clipping off the end of a ribbon.
function smoke(){
  const count=280;
  const geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  const born=new T.BufferAttribute(new Float32Array(count).fill(-10),1).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',pos);
  geo.setAttribute('birth',born);
  geo.setAttribute('side',new T.BufferAttribute(Float32Array.from({length:count},(_,i)=>i%2),1));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{clock:{value:0},pixels:{value:600}},
    vertexShader:`
      uniform float clock,pixels;
      attribute float birth,side;
      varying float age,wing;
      void main(){
        age=clamp((clock-birth)/3.8,0.,1.);
        wing=side;
        vec3 p=position;
        p.x+=age*(5.+sin(birth*7.));
        p.y+=age*(2.+cos(birth*4.));
        vec4 view=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(pixels*(3.1+age*5.)/max(1.,-view.z),1.,120.);
      }`,
    fragmentShader:`
      varying float age,wing;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float a=1.-smoothstep(.035,.5,length(p));
        vec3 tint=mix(vec3(1.,.13,.044),vec3(.025,.66,1.),wing);
        gl_FragColor=vec4(mix(tint,vec3(1.),age*.66),a*.58*(1.-age)*(1.-age));
        #include <colorspace_fragment>
      }`,
  });
  const points=new T.Points(geo,material);
  points.frustumCulled=false;
  const size=new T.Vector2();
  points.onBeforeRender=(renderer,scene,camera)=>{
    material.uniforms.pixels.value=renderer.getDrawingBufferSize(size).y*camera.projectionMatrix.elements[5]*.5;
  };
  const wing=new T.Vector3();
  let index=0,next=0;
  const push=(lead:T.Group,time:number)=>{
    material.uniforms.clock.value=time;
    if(time<next)return;
    next=Math.max(time,next+.028);
    for(const side of [-1,1]){
      wing.set(side*7.7,.09,.1).applyQuaternion(lead.quaternion).add(lead.position);
      pos.setXYZ(index,wing.x,wing.y,wing.z);
      born.setX(index,time);
      index=(index+1)%count;
    }
    pos.needsUpdate=born.needsUpdate=true;
  };
  return {points,push};
}

function hoop(radius:number,active:boolean){
  const mesh=new T.Group();
  const body=new T.MeshBasicMaterial({color:active?0xffb540:0xa5f7fc,toneMapped:false,
    transparent:true,opacity:active?.94:.45,depthWrite:false,side:T.DoubleSide});
  const tabs=new T.MeshBasicMaterial({color:active?0xfff4ce:0xc2eef8,toneMapped:false,
    transparent:true,opacity:active?.96:.58,depthWrite:false,side:T.DoubleSide});
  mesh.add(new T.Mesh(new T.RingGeometry(radius*.963,radius,96),body));
  const shapes:T.BufferGeometry[]=[];
  for(let i=0;i<24;i++){
    const a=tau*i/24;
    shapes.push(new T.PlaneGeometry(i%6===0?.28*radius:radius*.06,i%6===0?radius*.05:radius*.022)
      .translate((i%6===0?.835:.944)*radius,0,0).rotateZ(a));
  }
  // The pair of broad pointers present the target roll angle to the pilot.
  for(const sign of [-1,1]){
    shapes.push(new T.PlaneGeometry(.20*radius,.055*radius).translate(sign*.59*radius,0,0));
  }
  mesh.add(new T.Mesh(mergeGeometries(shapes),tabs));
  shapes.forEach(g=>g.dispose());
  return mesh;
}

export class FormationShow{
  readonly group=new T.Group();
  private readonly lead=showPlane();
  private readonly trail=smoke();
  private readonly hoops:T.Group[];
  private readonly gates:ShowGate[];
  private readonly east:boolean;
  private index=-1;
  private time=0;

  constructor(gates:ShowGate[],radius:number,east:boolean){
    this.group.name='Formation display';
    this.lead.name='Display leader';
    this.gates=gates;
    this.east=east;
    this.hoops=[hoop(radius,true),hoop(radius,false),hoop(radius,false)];
    this.group.add(this.lead,this.trail.points,...this.hoops);
  }

  update(dt:number,index:number,p:Point,tangent:Point,bank:number){
    this.time+=dt;
    this.lead.position.set(p.x,p.y,p.z);
    this.lead.rotation.set(Math.atan2(tangent.y,Math.hypot(tangent.x,tangent.z)),
      Math.atan2(-tangent.x,-tangent.z),-bank*Math.PI/180,'YXZ');
    this.trail.push(this.lead,this.time);
    if(this.index===index)return;
    this.index=index;
    this.hoops.forEach((ring,i)=>{
      const g=this.gates[index+i];
      ring.visible=!!g;
      if(!g)return;
      ring.position.set(g.x,g.y,g.z);
      ring.rotation.set(0,this.east?-Math.PI/2:0,-g.bank*Math.PI/180,'YXZ');
    });
  }

  dispose(){
    this.group.removeFromParent();
    this.group.traverse(o=>{
      if(o instanceof T.Mesh || o instanceof T.Points){
        o.geometry.dispose();
        o.material.dispose();
      }
    });
  }
}
