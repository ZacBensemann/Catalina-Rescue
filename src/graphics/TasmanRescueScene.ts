import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {buildEvacPassengers} from '../entities/EvacPassengers.ts';
import type {TasmanRescueStatus} from '../game/TasmanRescue';

type XYZ=[number,number,number];
const navy=0x142f42, rubber=0x192329, cream=0xfff6df, orange=0xff5010, silver=0xb7cdcf;

// Bake fittings, seams, rails and paint into one indexed draw per hull.
function kit(){
  const pieces:T.BufferGeometry[]=[];
  function add(g:T.BufferGeometry,hex:number){
    g.deleteAttribute('uv');
    const tint=new T.Color(hex),rgb=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    pieces.push(g);
  }
  function box(hex:number,x:number,y:number,z:number,w:number,h:number,d:number,angle=0){
    add(new T.BoxGeometry(w,h,d).rotateX(angle).translate(x,y,z),hex);
  }
  function rod(hex:number,a:XYZ,b:XYZ,r:number){
    const start=new T.Vector3(...a),axis=new T.Vector3(...b).sub(start);
    const midpoint=start.addScaledVector(axis,.5);
    const shape=new T.CylinderGeometry(r,r,axis.length(),7);
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
    add(shape.translate(midpoint.x,midpoint.y,midpoint.z),hex);
  }
  function finish(name:string){
    const mesh=new T.Mesh(mergeGeometries(pieces),new T.MeshLambertMaterial({vertexColors:true}));
    mesh.name=name;
    for(const part of pieces)part.dispose();
    return mesh;
  }
  return {add,box,rod,finish};
}

function dinghy(){
  const {add,box,rod,finish}=kit();
  add(new T.CylinderGeometry(1.64,1.55,.35,24).scale(1.25,1,1),rubber);
  for(let i=-3;i<=3;i++)box(0x635342,0,.19,i*.37,3.4-.15*i*i,.09,.352);
  const ring=(tint:number,r:number,y:number,arc=Math.PI*2,start=0)=>{
    add(new T.TorusGeometry(1.6,r,8,arc<1?2:48,arc).rotateZ(start)
      .rotateX(Math.PI/2).scale(1.25,1,1).translate(0,y,0),tint);
  };
  ring(0xa52f0b,.27,.12);
  ring(0xff9e0c,.29,.47);
  const line:T.Vector3[]=[];
  for(let i=0;i<12;i++){
    const t=i*Math.PI/6;
    ring(rubber,.297,.47,.09,t-.045);
    ring(cream,.301,.47,.05,t-.025);
    for(let j=0;j<4;j++){
      const a=t+j*Math.PI/24;
      line.push(new T.Vector3(2.41*Math.cos(a),.55-.2*Math.sin(j*Math.PI/4),1.94*Math.sin(a)));
    }
  }
  add(new T.TubeGeometry(new T.CatmullRomCurve3(line,true),72,.022,5,true),cream);
  box(orange,.6,.41,-.2,.61,.35,.46);
  box(cream,.6,.59,-.2,.29,.025,.085);
  box(cream,.6,.59,-.2,.085,.025,.29);
  rod(0xc79a5f,[-1.27,.78,-1.41],[.8,.78,-1.51],.036);
  box(0xe5b655,1.12,.78,-1.52,.63,.06,.21);
  // A clipped distress torch on the outboard tube, clear of both survivors.
  rod(rubber,[1.88,.54,.64],[2.02,1.03,.68],.065);
  rod(orange,[2.02,1.03,.68],[2.09,1.29,.7],.054);
  const raft=finish('Tasman survival dinghy');
  const passengers=buildEvacPassengers(raft.material);
  passengers.show(2);
  passengers.mesh.scale.setScalar(.78);
  passengers.mesh.position.y=-.23;
  raft.add(passengers.mesh);
  return {raft,passengers:passengers.mesh};
}

// A deckhand calling the bridge, with a coil of floating line in the free
// hand. Work in metres from the boot soles and face aft towards the pickup.
// Bake directly into the launch so the crew inherits its pitch and heave.
function deckhand(add:ReturnType<typeof kit>['add']){
  const suit=0xd84b15,vest=0xffad16,tape=0xe4ecdc,seal=0x222e34;
  const face=0xb8754e,helmet=0xe44618,lens=0x142731,rope=0xf5c140;
  function part(g:T.BufferGeometry,color:number){
    add(g.rotateY(-.62).translate(0,1.31,4.76),color);
  }
  // Elliptical cross-sections shape the jacket, jaw, helmet and boots.
  function profile(color:number,x:number,z:number,rows:[number,number,number,number][],n=10){
    const pos:number[]=[],indices:number[]=[];
    for(const [y,w,d,offset] of rows){
      const start=pos.length/3;
      for(let i=0;i<n;i++){
        const angle=2*Math.PI*i/n;
        pos.push(x+w*Math.sin(angle),y,z+offset+d*Math.cos(angle));
        if(start){
          const a=start+i,b=start+(i+1)%n;
          indices.push(a-n,b-n,b,b,a,a-n);
        }
      }
    }
    const k=pos.length/3-n;
    for(let i=1;i<n-1;i++)indices.push(0,i+1,i,k,k+i,k+i+1);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    part(g,color);
  }
  function joint(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
    part(new T.SphereGeometry(1,8,5).scale(w,h,d).translate(x,y,z),color);
  }
  function panel(color:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0){
    part(new T.BoxGeometry(w,h,d).rotateZ(roll).translate(x,y,z),color);
  }
  function link(color:number,a:XYZ,b:XYZ,r:number,end=r){
    const start=new T.Vector3(...a),dir=new T.Vector3(...b).sub(start);
    const mid=start.addScaledVector(dir,.5);
    const g=new T.CylinderGeometry(end,r,dir.length(),8);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize()));
    part(g.translate(mid.x,mid.y,mid.z),color);
  }
  // Offset the feet and soften the knees for a braced stance on a wet deck.
  for(const side of [-1,1]){
    const x=side*.177,z=-side*.095;
    const knee:XYZ=[side*.143,.52,z+.067];
    profile(seal,x,z,[[0,.073,.141,.048],[.042,.077,.148,.048],
      [.102,.072,.129,.038],[.148,.068,.08,0],[.25,.076,.078,0]],8);
    link(suit,[x,.19,z],knee,.081,.095);
    link(tape,[x,.232,z+.009],[x,.273,z+.017],.084);
    link(suit,knee,[side*.099,.93,0],.093,.12);
    joint(navy,knee[0],knee[1],knee[2]+.048,.083,.119,.062);
    panel(navy,side*.191,.793,.017,.057,.158,.168,side*.09);
  }
  profile(suit,0,0,[[.835,.202,.131,-.019],[.956,.222,.15,0],
    [1.066,.181,.128,.011],[1.321,.218,.153,.034],[1.448,.249,.124,.052],
    [1.495,.099,.076,.052]]);
  profile(navy,0,.037,[[1.009,.214,.152,0],[1.27,.233,.184,0],
    [1.426,.249,.162,.018],[1.507,.146,.105,.019]]);
  for(const side of [-1,1]){
    profile(vest,.105*side,.114,[[1.052,.079,.102,0],[1.18,.103,.121,.004],
      [1.39,.117,.126,.016],[1.476,.078,.093,-.02]],8);
    panel(tape,side*.111,1.358,.247,.138,.057,.016,side*.088);
    panel(tape,side*.112,1.339,-.109,.108,.14,.024,side*.13);
  }
  profile(seal,0,.049,[[1.099,.234,.205,0],[1.152,.23,.207,0]]);
  panel(silver,0,1.126,.253,.079,.047,.021);
  panel(rubber,0,1.279,.222,.024,.224,.024);
  link(seal,[0,1.45,.049],[0,1.584,.071],.097,.079);
  profile(face,0,.075,[[1.511,.044,.054,.048],[1.546,.077,.088,.029],
    [1.606,.093,.107,.013],[1.697,.095,.109,0],[1.747,.06,.071,0]]);
  joint(face,0,1.582,.192,.021,.034,.028);
  panel(0x663e30,0,1.551,.191,.049,.007,.009);
  for(const s of [-1,1]){
    joint(lens,s*.044,1.621,.178,.05,.032,.022);
    panel(0x729bac,s*.044,1.633,.199,.047,.006,.003,s*.11);
    joint(seal,s*.098,1.612,.063,.029,.063,.051);
    link(seal,[s*.096,1.603,.098],[s*.04,1.513,.124],.011);
  }
  panel(seal,0,1.627,.194,.032,.01,.009);
  profile(helmet,0,.066,[[1.637,.119,.131,0],[1.703,.121,.136,0],
    [1.762,.099,.115,0],[1.79,.05,.071,0]],12);
  profile(tape,0,.066,[[1.678,.123,.138,0],[1.698,.124,.139,0]],12);
  panel(helmet,0,1.653,.174,.205,.018,.104);
  // Bent elbow, radio against the cheek, aerial clear of the visor.
  link(suit,[-.202,1.407,.049],[-.308,1.169,.205],.091,.072);
  link(suit,[-.308,1.169,.205],[-.176,1.411,.269],.079,.057);
  link(tape,[-.216,1.333,.251],[-.195,1.373,.26],.068);
  joint(seal,-.151,1.437,.262,.056,.084,.047);
  panel(navy,-.105,1.477,.24,.075,.167,.048,-.17);
  link(seal,[-.115,1.538,.24],[-.147,1.718,.24],.008);
  panel(silver,-.093,1.518,.266,.044,.024,.009);
  link(suit,[.206,1.41,.046],[.296,1.132,.005],.096,.074);
  link(suit,[.296,1.132,.005],[.37,1.048,.262],.076,.055);
  link(tape,[.348,1.076,.172],[.359,1.064,.215],.069);
  joint(seal,.373,1.037,.298,.059,.055,.072);
  for(let i=0;i<4;i++)part(new T.TorusGeometry(.14+i*.005,.012,5,16)
    .scale(.72,1.41,1).rotateY(.47+i*.06).translate(.37,.842,.263+i*.023),i%2?rope:0xe89815);
  link(rope,[.392,.958,.361],[.496,.614,.341],.012);
}

function coastguard(){
  const {add,box,rod,finish}=kit();
  // Flared topsides and raised bow. Local -Z is forward.
  function hull(tint:number,bottom:number,top:number,width:number){
    const g=new T.BoxGeometry(1,1,10.8,1,1,18);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const z=p.getZ(i),bow=Math.max(0,(.6-z)/6),y=p.getY(i)>0?top:bottom;
      const beam=width*(1-.965*bow**3)*(1+Math.min(0,y-.65)*.21);
      p.setXYZ(i,p.getX(i)*beam,y+.61*bow**3,z);
    }
    g.computeVertexNormals();
    add(g,tint);
  }
  hull(navy,-1.14,.4,3.55);
  hull(orange,.4,1.04,3.55);
  hull(rubber,1.04,1.23,3.74);
  hull(cream,1.23,1.31,3.53);
  box(cream,0,1.88,-.18,2.75,1.15,4.87);
  box(navy,0,2.86,-.18,2.64,1.02,4.36);
  box(orange,0,3.43,-.18,2.97,.2,4.89);
  box(cream,0,3.56,-.18,2.83,.09,4.77);
  for(const s of [-1,1]){
    // Forward and side glazing, cabin pillars and life rings.
    box(0x285972,s*.65,2.89,-2.377,1.18,.84,.045);
    box(0x82b8c4,s*.65,3.19,-2.41,1.18,.065,.03);
    for(const z of [-1.59,-.18,1.23]){
      box(0x336780,s*1.325,2.87,z,.04,.78,1.23);
      box(0x94bdc8,s*1.35,3.17,z,.02,.07,1.22);
    }
    box(orange,s*1.38,1.84,-.16,.03,.25,4.65);
    box(orange,s*1.41,1.86,-.82,.05,.69,.22);
    add(new T.TorusGeometry(.36,.1,6,20).rotateY(Math.PI/2).translate(s*1.46,1.89,1.38),orange);
    for(const sign of [-1,1])box(cream,s*1.47,1.89,1.38+sign*.36,.21,.13,.18);
    const rail:XYZ[]=[[0,2.32,-5.22],[s*1.04,2.17,-4.04],[s*1.53,1.95,-2.54],
      [s*1.68,1.95,-.33],[s*1.68,1.95,2.28],[s*1.68,1.95,3.56],[s*1.68,1.95,5.1]];
    rail.forEach((a,i)=>{
      rod(silver,[a[0],a[1]-.66,a[2]],a,.032);
      if(i)rod(silver,rail[i-1],a,.037);
    });
    rod(silver,[s*.68,3.61,.6],[0,4.86,.6],.056);
    rod(silver,[s*.98,3.6,.9],[s*1.34,5.82,.75],.018);
    box(s<0?0xff1820:0x27faac,s*1.31,3.72,-1.36,.18,.18,.32);
    // Aft lockers and outboards.
    box(navy,s*.85,1.58,3.6,1.14,.6,1.65);
    box(cream,s*.85,1.93,3.6,1.19,.16,1.71);
    box(rubber,s*.62,.85,5.68,.78,1.53,.75,.12);
    box(silver,s*.62,1.32,5.67,.8,.14,.78,.12);
  }
  rod(silver,[0,3.6,.6],[0,5.25,.6],.082);
  box(cream,0,4.78,.6,1.67,.21,.32);
  box(navy,0,3.81,-1.15,1.4,.2,.4);
  deckhand(add);
  return finish('Coastguard rescue launch');
}

// A single soft point cloud for each moving effect. Positions are local,
// retaining sub-metre precision even at the outer edges of the Tasman map.
function spray(count:number,flare=false,beacon=false){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3));
  g.setAttribute('size',new T.BufferAttribute(new Float32Array(count),1));
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{scale:{value:500},opacity:{value:1},pulse:{value:0}},
    vertexShader:`
      attribute float size;
      uniform float scale,pulse;
      varying float spark,fade;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        float farView=smoothstep(190.,1500.,-p.z);
        float apparent=abs(size)*scale/max(1.,-p.z);
        float minimum=${beacon?'mix(12.,32.+10.*pulse,farView)':flare?'1.+11.*farView':'1.'};
        gl_PointSize=clamp(apparent,minimum,230.);
        spark=step(size,0.);
        fade=${beacon?'mix(smoothstep(110.,370.,-p.z),1.,spark)':flare?'mix(1.-.92*smoothstep(1.,10.,size),1.,spark)':'1.'};
      }`,
    fragmentShader:`
      varying float spark,fade;
      uniform float opacity,pulse;
      void main(){
        vec2 d=2.*gl_PointCoord-1.;
        float q=max(0.,1.-dot(d,d));
        ${beacon?`
        // A small incandescent core and amber bloom remain distinct
        // against both pale sea mist and dark, rain-covered water.
        float r=length(d);
        float core=1.-smoothstep(.09,.26,r);
        float rays=exp(-38.*min(abs(d.x),abs(d.y)))*q*pulse;
        vec3 tint=mix(vec3(1.,.05,.002),vec3(1.,1.,.69),min(1.,core+rays));
        float glow=.51*q*q+1.-smoothstep(.19,.46,r)+rays;
        gl_FragColor=vec4(tint,fade*min(1.,glow*(.72+.6*pulse)));
        `:`
        vec3 tint=${flare?'mix(vec3(.98,.055,.008),vec3(1.,1.,.63),spark*smoothstep(.45,.93,q))':'vec3(.78,.97,1.)'};
        gl_FragColor=vec4(tint,opacity*fade*q*q*(${flare?'.32':'.49'}+spark));
        `}
        #include <colorspace_fragment>
      }`
  });
  const points=new T.Points(g,mat),size=new T.Vector2();
  points.frustumCulled=false;
  points.onBeforeRender=(renderer,_,cam)=>{
    mat.uniforms.scale.value=.5*renderer.getDrawingBufferSize(size).y*cam.projectionMatrix.elements[5];
  };
  return points;
}

class RescueDinghy{
  readonly boat=dinghy();
  private smoke=spray(50,true);
  private beacon?:ReturnType<typeof spray>;
  private age=100;
  private time=0;
  private phase?:TasmanRescueStatus['phase'];

  constructor(remote=false){
    this.smoke.position.set(2.09,1.29,.7);
    this.smoke.visible=false;
    this.boat.raft.add(this.smoke);
    if(remote){
      // Keep a bright point above the spray at distance. Depth testing
      // stays on so a ridge still hides a survivor behind it.
      const beacon=this.beacon=spray(2,true,true);
      beacon.name='Raft distress strobe';
      beacon.position.copy(this.smoke.position);
      beacon.geometry.attributes.size.setX(0,-.46);
      beacon.geometry.attributes.size.setX(1,1.1);
      beacon.renderOrder=1;
      beacon.visible=false;
      this.boat.raft.add(beacon);
    }
  }

  update(dt:number,status:TasmanRescueStatus,waveY:number){
    const t=this.time+=dt;
    const {raft,passengers}=this.boat;
    raft.position.y=waveY+.05*Math.sin(t*2.1);
    raft.rotation.z=.043*Math.sin(t*1.9);
    raft.rotation.x=.032*Math.cos(t*1.4);
    const {phase}=status;
    const active=phase==='approach'||phase==='flare'||phase==='pickup';
    // A nearby crew can advance directly from SOS to flare range in one tick.
    if(phase!==this.phase && (phase==='approach'||phase==='pickup'||
      (phase==='flare' && this.phase!=='approach')))this.age=0;
    this.phase=phase;
    if(passengers.parent===raft)passengers.visible=phase!=='saved';
    const age=this.age+=dt;
    if(this.beacon){
      this.beacon.visible=active;
      this.beacon.material.uniforms.pulse.value=Math.cos(t*4)**8;
      // A parachute flare above the column clears the cockpit coaming.
      // Let it drift downwind as it burns, then launch a fresh signal.
      const flight=age%18;
      const lift=1-(1-Math.min(1,flight/1.2))**2;
      const altitude=lift*(99-3.6*flight);
      const {position}=this.beacon.geometry.attributes;
      position.setXYZ(1,.77*flight,altitude,1.5*Math.sin(flight*.52));
      position.needsUpdate=true;
    }
    const sustained=!!this.beacon && active;
    this.smoke.visible=active && (sustained || age<5.6);
    if(!this.smoke.visible)return;
    const {position,size}=this.smoke.geometry.attributes;
    this.smoke.material.uniforms.opacity.value=1-(sustained?.35:1)*T.MathUtils.smoothstep(age,4,5.6);
    position.setXYZ(0,0,0,0);
    size.setX(0,-.68-.09*Math.sin(age*29));
    for(let i=1;i<position.count;i++){
      const a=(age*(sustained?.16:.4)+i/position.count)%1;
      const life=Math.min(1,age*(sustained?.72:.4))*a;
      const drift=life*(2.5+.49*Math.sin(i*19-age*1.8));
      const curl=life*Math.sin(15*life-age*1.4);
      position.setXYZ(i,sustained?drift*4+2*curl:drift,life*(sustained?61:10),
        life*Math.cos(i*12+age)+(sustained?2*curl:0));
      const puff=1+.19*Math.sin(28*life-age*2.1);
      size.setX(i,sustained?.6+life*(12+2*curl)*puff:.22+life*3.5*puff);
    }
    position.needsUpdate=size.needsUpdate=true;
  }
}

/** The flying pilot keeps the normal chase or cockpit camera. */
export function createTasmanRaft(scene:T.Scene,origin:T.Vector3){
  const target=new RescueDinghy(true);
  target.boat.raft.position.copy(origin);
  scene.add(target.boat.raft);
  return {update:(dt:number,status:TasmanRescueStatus,waveY:number)=>target.update(dt,status,waveY)};
}

export class TasmanRescueScene{
  private root=new T.Group();
  private dinghy=new RescueDinghy();
  private raft=this.dinghy.boat.raft;
  private launch=coastguard();
  private wake=spray(164);
  private lamp=new T.Mesh(new T.SphereGeometry(.2,8,6),new T.MeshBasicMaterial({color:0x65ccff,toneMapped:false}));
  private clock=0;
  private thrust=0;
  private phase?:TasmanRescueStatus['phase'];
  private eye=new T.Vector3();
  private target=new T.Vector3();
  private bearing:number;
  private tracked=false;
  private close=0;
  private recovered=0;
  private elevation=0;
  pilot?:T.Vector3;
  waveHeight?:(x:number,z:number)=>number;

  constructor(scene:T.Scene,origin:T.Vector3,heading:number){
    this.root.position.set(origin.x,0,origin.z);
    this.root.rotation.y=heading;
    this.bearing=heading;
    this.raft.rotation.y=-.1;
    this.lamp.position.set(0,4.06,-1.15);
    this.launch.add(this.lamp,this.wake);
    this.root.add(this.launch,this.raft);
    scene.add(this.root);
  }

  update(dt:number,status:TasmanRescueStatus,camera:T.PerspectiveCamera):void{
    const t=this.clock+=dt;
    const {phase,distance}=status;
    const {x,z}=this.root.position,yaw=this.root.rotation.y;
    const sea=this.waveHeight?.(x,z)??0;
    this.launch.visible=!status.human;
    if(status.human){
      this.wake.visible=this.lamp.visible=false;
      this.dinghy.update(dt,status,sea);
      this.followPilot(dt,phase==='saved',sea,camera);
      return;
    }
    if(phase==='saved' && this.phase!==phase){
      // Cut to the two survivors seated on the launch's aft lockers.
      const people=this.dinghy.boat.passengers;
      this.launch.add(people);
      // Flatten the diagonal seating row onto the pair of aft locker lids.
      people.rotation.y=-.59;
      people.scale.setScalar(.68);
      people.position.set(0,2.01-.64*people.scale.y,3.6);
    }
    this.phase=phase;
    const near=1-T.MathUtils.smoothstep(distance,0,35);
    const d=distance<10?5+.05*distance*distance:distance;
    const launchSea=this.waveHeight?.(x+Math.sin(yaw)*d,z+Math.cos(yaw)*d)??0;
    this.dinghy.update(dt,status,sea);
    this.launch.position.set(0,launchSea+.08*Math.sin(t*1.75),d);
    this.launch.rotation.set(.025*Math.cos(t*1.75),-near*1.55,.028*Math.sin(t*2.2),'YXZ');
    this.lamp.visible=t%1<.13 || (t%1>.23 && t%1<.36);
    const drive=phase==='approach'?1:phase==='pickup'?.73:0;
    this.thrust=T.MathUtils.damp(this.thrust,drive*(1-near),3,dt);
    this.foam(this.thrust);

    // Hold the dinghy on the left third, then ease back as the launch
    // comes broadside. Reduce lateral offset on portrait screens.
    const aspect=Math.max(.35,camera.aspect);
    const narrow=Math.min(1,aspect/1.45);
    const fov=43+near*6;
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    const back=(7.3+near*3.8)/narrow;
    this.eye.set(-3.4-.34*Math.sin(.25*t),sea+2.94+near*1.7,-back);
    this.target.set(0,sea+1.27,near*1.6+3.3);
    if(phase==='saved'){
      this.eye.set(-9/narrow,launchSea+4.3,-2.1/narrow);
      this.target.set(-2.1,launchSea+2.2,d);
    }
    camera.position.copy(this.root.localToWorld(this.eye));
    camera.up.set(0,1,0);
    camera.lookAt(this.root.localToWorld(this.target));
  }

  private followPilot(dt:number,saved:boolean,sea:number,camera:T.PerspectiveCamera){
    const origin=this.root.position,p=this.pilot;
    let distance=Infinity,altitude=0;
    if(p){
      const dx=p.x-origin.x,dz=p.z-origin.z;
      distance=Math.hypot(dx,dz);
      altitude=Math.max(0,p.y-sea);
      // Follow the short arc across north. Hold the last heading when
      // passing directly overhead or when an interpolated pose drops out.
      if(distance>3){
        const angle=Math.atan2(dx,dz)-this.bearing;
        this.bearing+=Math.atan2(Math.sin(angle),Math.cos(angle))*(this.tracked?1-Math.exp(-5*dt):1);
      }
    }
    this.recovered=saved?Math.min(1,this.recovered+dt):0;
    const settle=T.MathUtils.smoothstep(this.recovered,0,1);
    const close=1-T.MathUtils.smoothstep(distance,12,95)*(1-settle);
    this.close=this.tracked?T.MathUtils.damp(this.close,close,4,dt):close;
    const narrow=Math.min(1,Math.max(.35,camera.aspect)/1.45);
    const back=(7.6+this.close*17)/narrow;
    const height=3.1+this.close*(4.5+2.3*settle);
    const rise=Math.min(.72,Math.atan2(altitude,distance+back));
    this.elevation=this.tracked?T.MathUtils.damp(this.elevation,rise,4,dt):rise;
    this.tracked=true;
    const fov=46+this.close*10+this.elevation*28;
    if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
    const c=Math.cos(this.bearing),s=Math.sin(this.bearing);
    const side=-3.3-this.close*(5+6*settle);
    const ahead=3.2+this.close*(4+3*settle);
    camera.position.set(origin.x+side*c-back*s,sea+height,origin.z-side*s-back*c);
    this.target.set(origin.x+ahead*s,sea+1.4+(back+ahead)*Math.tan(this.elevation*.5),origin.z+ahead*c);
    camera.up.set(0,1,0);
    camera.lookAt(this.target);
  }

  private foam(power:number){
    this.wake.visible=power>.01;
    if(!this.wake.visible)return;
    this.wake.material.uniforms.opacity.value=power;
    const {position,size}=this.wake.geometry.attributes;
    for(let i=0;i<position.count;i++){
      const f=(i/position.count+this.clock*.42)%1;
      const s=i%2?1:-1;
      const bow=i%3!==0;
      const x=bow?s*(.62+5.8*f+Math.sin(i*17)*(.14+.44*f)):Math.sin(i*17)*(1.5+f);
      const y=.14+(bow?.53:.29)*Math.abs(Math.sin(i*4+f*9))*(1-f);
      position.setXYZ(i,x,y,(bow?-4.2:5.6)+f*23);
      size.setX(i,(bow?1.37:2.25)*Math.sqrt(1-f));
    }
    position.needsUpdate=size.needsUpdate=true;
  }
}
