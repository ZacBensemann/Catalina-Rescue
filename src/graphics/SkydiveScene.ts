import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {MOTUEKA,type DropZone,type Skydive} from '../game/Skydive.ts';
import type {JumpLook} from '../game/JumpLook.ts';
import {JumpBody} from './JumpBody.ts';
import {JumpWing} from './JumpWing.ts';

const ink=0x142331, leather=0x283033, seam=0x64777c, tape=0xffefc3;
const blaze=0xff5512, gold=0xffbd22, metal=0xc6d5d7, tau=Math.PI*2;
type Point=[number,number,number];

// One indexed draw for each rigid piece, including stitching and hardware.
function batch(){
  const parts:T.BufferGeometry[]=[];
  function add(g:T.BufferGeometry,color:number){
    const c=new T.Color(color),data=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<data.length;i+=3)c.toArray(data,i);
    g.deleteAttribute('uv');
    g.setAttribute('color',new T.BufferAttribute(data,3));
    parts.push(g);
  }
  function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,angle=0){
    add(new T.BoxGeometry(w,h,d).rotateZ(angle).translate(x,y,z),color);
  }
  function oval(color:number,x:number,y:number,z:number,w:number,h:number,d:number,angle=0){
    add(new T.SphereGeometry(1,10,7).scale(w,h,d).rotateZ(angle).translate(x,y,z),color);
  }
  function rod(color:number,a:Point,b:Point,r:number,end=r){
    const from=new T.Vector3(...a),axis=new T.Vector3(...b).sub(from);
    const mid=from.addScaledVector(axis,.5);
    const g=new T.CylinderGeometry(end,r,axis.length(),10);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
    add(g.translate(mid.x,mid.y,mid.z),color);
  }
  function finish(name:string){
    const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshLambertMaterial({vertexColors:true}));
    mesh.name=name;
    for(const g of parts)g.dispose();
    return mesh;
  }
  return {add,box,oval,rod,finish};
}

function landingZone(zone:DropZone){
  const {add,box,rod,finish}=batch();
  const alpine=zone.x!==MOTUEKA.x || zone.z!==MOTUEKA.z;
  const lake=0x007e9e,navy=0x103657,snow=0xfff9eb;
  const ring=(r:number,R:number,color:number,y=.02,start=0,arc=tau)=>{
    add(new T.RingGeometry(r,R,Math.ceil(128*arc/tau),1,start,arc).rotateX(-Math.PI/2).translate(0,y,0),color);
  };
  // The 100 m boundary leaves grass between the sighting panels. A soft
  // chequered mat and four inbound arrowheads identify the centre.
  ring(alpine?44:46,47,alpine?navy:tape);
  ring(23,24.3,tape);
  ring(0,4,blaze);
  ring(4,6,tape);
  ring(6,7,ink);
  ring(10,14,alpine?lake:blaze);
  ring(14,16,tape);
  if(alpine){
    // Large, high-contrast fabric sectors read through haze at jump height.
    // The blue pad and four snow-capped pennants echo the lake and ridges.
    ring(16,18,navy);
    ring(18,22,blaze);
    ring(22,23,navy);
    for(let i=0;i<4;i++){
      const a=tau*(i+.5)/4;
      const panel=(width:number,length:number,r:number,color:number,y:number)=>{
        add(new T.BoxGeometry(width,.012,length).translate(0,y,r).rotateY(a),color);
      };
      panel(12,16,35,navy,.025);
      panel(11.5,12.6,33.8,lake,.04);
      panel(11.5,1.7,41.6,blaze,.04);
      // A folded V on each panel points inward. The dark hem and white
      // chevron stay in the same indexed mesh as the field markings.
      for(const side of [-1,1]){
        add(new T.BoxGeometry(2.2,.012,10).rotateY(side*.49)
          .translate(side*2.3,.057,34.4).rotateY(a),snow);
        for(const end of [-1,1])add(new T.BoxGeometry(.36,.04,.6)
          .translate(side*5.56,.068,35+end*7.5).rotateY(a),metal);
      }
    }
  }
  for(let i=0;i<32;i++){
    const a=tau*i/32;
    ring(47,50,i%2?blaze:tape,.04,a+.007,tau/32-.014);
    ring(7,10,i%2?ink:tape,.04,a,tau/32);
    if(i%8===0){
      for(const side of [-1,1]){
        add(new T.BoxGeometry(2.5,.05,10).rotateY(side*.64)
          .translate(side*2.84,.055,32).rotateY(a),tape);
      }
      add(new T.BoxGeometry(3.5,.055,7.5).translate(0,.055,39).rotateY(a),blaze);
    }
  }
  // Creases in the centre pad, seam tape and reinforced tie-downs.
  for(let i=0;i<16;i++){
    const a=i*tau/16;
    add(new T.BoxGeometry(.026,.016,5.92).translate(0,.047,13).rotateY(a),alpine?navy:0xb4471c);
    add(new T.BoxGeometry(.36,.06,.67).translate(0,.05,15.7).rotateY(a),ink);
    add(new T.TorusGeometry(.11,.026,5,10).rotateX(Math.PI/2).translate(0,.09,15.82).rotateY(a),metal);
  }
  ring(0,.6,tape,.06);
  ring(.6,.86,ink,.06);
  // Keep the windsock outside the scoring area, clear of the paved strip.
  box(ink,-42,.12,36,1.4,.24,1.4);
  rod(metal,[-42,0,36],[-42,8,36],.12,.074);
  for(let i=0;i<4;i++)rod(blaze,[-42,i*2,36],[-42,i*2+1,36],.127-.011*i);
  const ground=finish((alpine?'Wānaka':'Motueka')+' precision landing zone');
  ground.position.set(zone.x,zone.y+.065,zone.z);
  ground.receiveShadow=true;
  ground.material.polygonOffset=true;
  ground.material.polygonOffsetFactor=-2;
  ground.material.polygonOffsetUnits=-4;
  const sock=batch();
  for(let i=0;i<6;i++){
    sock.add(new T.CylinderGeometry(.52-.05*i,.47-.05*i,.77,16,1,true)
      .rotateX(-Math.PI/2).translate(0,0,-1.05-.77*i),i%2?tape:blaze);
  }
  sock.add(new T.TorusGeometry(.52,.023,5,24).translate(0,0,-.67),metal);
  for(const s of [-1,1])sock.rod(ink,[0,0,0],[s*.5,0,-.67],.017);
  const sleeve=sock.finish('Striped windsock');
  sleeve.position.set(-42,8,36);
  sleeve.material.side=T.DoubleSide;
  ground.add(sleeve);
  return {ground,sleeve};
}

// Right forearm in metres, seen from the back of the hand. Mirror for port.
function sleeve(watch:boolean){
  const {rod,box,oval,finish}=batch();
  // Continue past the lower crop on tall phone displays.
  rod(0x1d4661,[0,-1.9,0],[0,-.487,0],.19,.105);
  rod(0x1d4661,[0,-.49,0],[0,-.048,0],.105,.064);
  for(let i=0;i<4;i++){
    const r=.069+i*.007;
    oval(0x275776,0,-.083-i*.073,0,r,.042,r*.95,(i%2?1:-1)*.18);
  }
  for(const s of [-1,1]){
    rod(blaze,[s*.066,-.46,.084],[s*.043,-.05,.055],.009);
    rod(tape,[s*.082,-.46,.06],[s*.056,-.05,.037],.004);
  }
  rod(leather,[0,-.078,0],[0,.012,0],.076,.054);
  rod(ink,[0,-.043,0],[0,-.012,0],.073,.065);
  box(0x3e4b50,0,-.029,.065,.092,.026,.009);
  box(blaze,-.029,-.029,.071,.023,.02,.004);
  for(let i=0;i<5;i++)box(tape,-.009+i*.011,-.029,.071,.005,.003,.004);
  if(watch){
    rod(ink,[0,-.192,0],[0,-.114,0],.087,.083);
    const disk=(r:number,y:number,color:number)=>{
      rod(color,[0,-.15,y],[0,-.15,y+.009],r);
    };
    disk(.062,.081,metal);disk(.057,.091,ink);disk(.05,.101,tape);
    for(let i=0;i<40;i++){
      const a=i*tau/40;
      box(i>0&&i<6?blaze:ink,.041*Math.sin(a),-.15+.041*Math.cos(a),.111,
        i%5?.0016:.0037,i%5?.006:.013,.002,-a);
    }
    disk(.007,.114,ink);
  }
  return finish(watch?'Altimeter sleeve':'Jumpsuit sleeve');
}

function glove(grip:boolean){
  const {box,rod,oval,finish}=batch();
  oval(leather,0,.05,0,.061,.085,.039);
  oval(0x48555a,0,.064,.023,.054,.057,.021);
  // Articulated fingers, darker rubber tips and reinforced knuckles.
  const lengths=[.086,.097,.089,.071];
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.027,y=.104-.006*Math.abs(i-1),l=lengths[i];
    const end=x*(grip?1.03:1.69);
    const joint:Point=[(x+end)/2,y+l*(grip?.33:.54),grip?-.017:.003];
    const tip:Point=[end,y+l*(grip?.18:1),grip?-.062:-.009];
    rod(leather,[x,y-.024,0],joint,.017,.015);
    rod(ink,joint,tip,.015,.013);
    oval(ink,...tip,.013,.014,.014);
    oval(0x586365,...joint,.015,.012,.016);
    oval(ink,x,y-.01,.026,.014,.019,.011);
    box(i===0?blaze:seam,x,y-.012,.037,.014,.006,.003);
  }
  const thumb:Point=grip?[-.042,.086,-.05]:[-.101,.09,-.004];
  rod(leather,[-.028,.029,0],[-.065,.054,-.01],.028,.022);
  rod(ink,[-.065,.054,-.01],thumb,.022,.017);
  oval(ink,...thumb,.018,.018,.018);
  box(ink,0,.047,.044,.068,.03,.005);
  for(const side of [-1,1])box(gold,side*.012,.047,.048,.029,.006,.002,-side*.48);
  if(grip){
    rod(gold,[-.088,.091,-.042],[.088,.091,-.042],.018);
    for(const s of [-1,1]){
      rod(gold,[s*.078,.091,-.042],[0,.212,-.04],.009);
      rod(ink,[s*.069,.091,-.042],[s*.089,.091,-.042],.019);
    }
    rod(tape,[0,.21,-.04],[.056,1.9,-.29],.003);
  }
  return finish(grip?'Steering toggle':'Freefall glove');
}

function riser(){
  const {box,rod,finish}=batch();
  box(ink,0,-.18,0,.049,1.7,.011);
  box(seam,0,.034,.008,.033,.91,.006);
  for(const s of [-1,1]){
    box(gold,s*.015,.04,.012,.003,.84,.003);
    box(metal,s*.031,.058,.009,.01,.112,.016);
    box(metal,0,.058+s*.05,.009,.063,.01,.016);
  }
  box(ink,0,.058,.017,.045,.022,.009);
  for(let i=-2;i<=2;i++)rod(tape,[0,.45,0],[i*.17,1.7,-.25],.003);
  return finish('Harness webbing');
}

export class SkydiveScene{
  private readonly camera:T.PerspectiveCamera;
  private readonly zone:ReturnType<typeof landingZone>;
  private readonly rig=new T.Group();
  private readonly jumper=new T.Group();
  private body?:JumpBody;
  private wing?:JumpWing;
  private readonly focus=new T.Vector3();
  private readonly hands=[-1,1].map(side=>{
    const hand=new T.Group(),open=glove(false),closed=glove(true),strap=riser();
    hand.add(sleeve(side<0),open,closed);
    return {side,hand,open,closed,strap};
  });
  private readonly needle=new T.Mesh(new T.BoxGeometry(.004,.039,.002).translate(0,.019,0),
    new T.MeshBasicMaterial({color:0xbf2210}));
  private time=0;
  private elapsed=0;
  private deployment=0;
  private touchdown=0;
  private bank=0;
  private lastYaw?:number;

  constructor(scene:T.Scene,camera:T.PerspectiveCamera,zone:DropZone=MOTUEKA){
    this.camera=camera;
    this.zone=landingZone(zone);
    this.needle.position.set(0,-.15,.115);
    this.hands[0].hand.add(this.needle);
    for(const {hand,strap} of this.hands)this.rig.add(hand,strap);
    this.rig.visible=false;
    scene.add(this.zone.ground,this.rig,this.jumper);
  }

  update(s:Skydive|undefined,dt:number,look?:JumpLook,chase=false,surface?:(x:number,z:number)=>number){
    const t=this.time+=dt;
    this.zone.sleeve.rotation.set(-.91+.08*Math.sin(t*3.7),.94+.14*Math.sin(t*1.6),0,'YXZ');
    this.rig.visible=!!s && !chase;
    this.jumper.visible=!!s;
    if(!s)return;
    if(!this.body || !this.wing){
      this.body=new JumpBody();
      this.wing=new JumpWing();
      this.jumper.add(this.body.root,this.wing.root);
    }
    const age=this.elapsed+=dt;
    const speed=T.MathUtils.clamp(-s.vy/50,0,1);
    const exit=T.MathUtils.smoothstep(age,0,1.55);
    const landed=s.phase==='landed';
    if(s.phase==='opening')this.deployment+=dt;
    if(s.phase==='canopy'||landed)this.deployment=2;
    if(landed)this.touchdown+=dt;
    const open=T.MathUtils.smoothstep(this.deployment,0,1.75);
    const shock=Math.sin(Math.PI*open);
    const sink=T.MathUtils.smoothstep(this.touchdown,0,.55);
    this.rig.visible=!chase && sink<1;
    const delta=s.yaw-(this.lastYaw??s.yaw);
    this.lastYaw=s.yaw;
    const steering=T.MathUtils.clamp(Math.atan2(Math.sin(delta),Math.cos(delta))/Math.max(.001,dt),-1,1);
    this.bank=T.MathUtils.damp(this.bank,open===1?s.steering:steering,5,dt);
    const bank=this.bank,brake=Math.max(s.flare,s.brake*open);
    const pitch=s.pitch*open*(1-sink);
    const roll=T.MathUtils.lerp(.32*bank,s.bank,open);
    // Rotate around the harness, keeping the fabric, hands and suspension
    // lines in the same local frame throughout a full rotation.
    this.jumper.rotation.set(pitch,-s.yaw,-roll,'YXZ');
    this.jumper.position.set(0,-1,0).applyQuaternion(this.jumper.quaternion);
    this.jumper.position.x+=s.x;
    this.jumper.position.y+=s.y+1;
    this.jumper.position.z+=s.z;
    this.body.root.visible=chase;
    this.body.update(open,bank,brake,age,landed);
    this.wing.update(open,bank,brake,age,landed,this.body.gripLeft,this.body.gripRight);

    // Look into the fall, then pitch up as the lines take the opening load.
    // Preserve the pilot's own heading even when the target is behind them.
    const cam=this.camera;
    const slope=Math.atan2(Math.max(0,s.agl),Math.max(1,s.distance));
    const dive=-.08+exit*(T.MathUtils.clamp(slope,.78,1.28)+.08);
    const glide=T.MathUtils.clamp(slope,.44,1.06);
    const view=T.MathUtils.lerp(dive,glide,open)-.27*shock;
    const bounce=Math.sin(this.touchdown*14)*Math.exp(-this.touchdown*5);
    const stumble=s.safe?0:sink;
    const shake=speed*.006;
    const fov=(chase?58+6*speed:70+speed*13-5*shock)+Math.max(0,1-cam.aspect)*18;
    if(Math.abs(cam.fov-fov)>.02){cam.fov=fov;cam.updateProjectionMatrix();}
    if(chase){
      // Follow the midpoint of the lines. Keep a stable horizon while the
      // athlete rolls and pull out early enough for the opening shock.
      const compact=T.MathUtils.smoothstep(cam.aspect,1.7,2.1);
      this.focus.set(0,1+(2.98+.35*compact)*T.MathUtils.smoothstep(open,0,.52)*(1-sink),0);
      this.jumper.localToWorld(this.focus);
      const range=(3.45+(7.25+compact)*T.MathUtils.smoothstep(open,0,.62)) /
        Math.min(1,Math.max(.45,cam.aspect*1.06));
      const heading=s.yaw+(look?.yaw??0);
      const base=-.36-.28*(1-open);
      const elevation=-(look?.pitch(base)??base);
      const horizontal=range*Math.cos(elevation);
      cam.position.set(-Math.sin(heading)*horizontal,range*Math.sin(elevation),
        Math.cos(heading)*horizontal).add(this.focus);
      if(surface && s.agl<range+12)cam.position.y=Math.max(cam.position.y,
        surface(cam.position.x,cam.position.z)+.55);
      cam.lookAt(this.focus);
      cam.updateMatrixWorld();
      return;
    }
    cam.position.set(0,1.52-.9*(1-open)-.27*bounce-.88*stumble,0);
    this.jumper.localToWorld(cam.position);
    const base=-T.MathUtils.lerp(view,.32,sink)+shake*Math.sin(t*21)-.11*bounce+.55*pitch;
    const yaw=-s.yaw+.37*(1-exit);
    const tilt=.14*(1-exit)-roll+shake*Math.sin(t*17)+.68*stumble;
    cam.rotation.set(base,yaw,tilt,'YXZ');
    this.rig.position.copy(cam.position);
    this.rig.quaternion.copy(cam.quaternion);
    if(look)cam.rotation.set(look.pitch(base),yaw-look.yaw,tilt,'YXZ');
    cam.updateMatrixWorld();

    // Compose in the camera's local frustum so portrait and wide screens
    // both leave the ground and the touch steering controls unobstructed.
    const height=.55*Math.tan(T.MathUtils.degToRad(cam.fov*.5));
    const width=height*cam.aspect,scale=Math.min(height*1.86,width*1.2);
    const reach=T.MathUtils.smoothstep(open,.06,.54);
    const liftWrist=.19*(1-reach)*T.MathUtils.smoothstep(cam.aspect,1.77,2.08);
    for(const {side,hand,open:spread,closed,strap} of this.hands){
      const pull=Math.max(0,side*this.bank)*reach;
      const wobble=Math.sin(t*4.3+side)*.015+speed*.016*Math.sin(t*13+side);
      hand.position.set(side*width*(.565+.12*reach+wobble),
        height*(-.39+liftWrist+.25*reach+.08*shock-.23*pull-.17*brake-1.4*sink+wobble),-.55);
      hand.scale.set(side*scale,scale,scale);
      hand.rotation.set(-.27+.2*reach,.09*side,side*(.36-.22*reach+.055*Math.sin(3*t+side)));
      spread.visible=reach<.53;
      closed.visible=!spread.visible;
      strap.visible=closed.visible && sink<.8;
      strap.position.set(side*width*.82,height*(.16+.2*shock-sink),-.57);
      strap.rotation.z=-side*.105;
      strap.scale.set(scale,Math.max(scale,height*1.65),scale);
    }
    // The left sleeve is mirrored, so positive rotation reads clockwise.
    this.needle.rotation.z=tau*(s.agl/1000);
  }

  dispose(){
    this.body?.dispose();
    this.wing?.dispose();
    this.jumper.removeFromParent();
    for(const root of [this.zone.ground,this.rig]){
      root.removeFromParent();
      root.traverse(o=>{
        if(o instanceof T.Mesh){o.geometry.dispose();o.material.dispose();}
      });
    }
  }
}
