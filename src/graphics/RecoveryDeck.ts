import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createCarrier} from '../world/Carrier.ts';
import {waveSetGLSL} from '../world/WaveSets.ts';

type Approach={phase:string,shipX:number,shipZ:number,wire:number,glide:number,distance:number};
type Point={x:number,y:number,z:number};
const traps=[90,78,66],lane=-4;

// The officer stands on the port gallery facing astern. Bake the fixed pose
// into the hull's vertex colours. Only the sleeves, hands and paddles move.
function signalOfficer(hull:T.Mesh){
  const parts=[hull.geometry];
  const suit=0x334960,navy=0x182b37,boot=0x27231f,skin=0xb86f44;
  const vest=0xffbc16,ivory=0xfff2d5;
  function add(g:T.BufferGeometry,color:number,x:number,y:number,z:number){
    g.translate(-18.6+x,18+y,112+z);
    g.deleteAttribute('uv');
    const c=new T.Color(color),rgb=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    parts.push(g);
  }
  function oval(c:number,x:number,y:number,z:number,w:number,h:number,d:number){
    add(new T.SphereGeometry(1,8,5).scale(w,h,d),c,x,y,z);
  }
  function box(c:number,x:number,y:number,z:number,w:number,h:number,d:number){
    add(new T.BoxGeometry(w,h,d),c,x,y,z);
  }
  for(const side of [-1,1]){
    // Feet apart, one boot slightly forward, knees bent into the wind.
    const x=side*.19,z=side*.075;
    add(new T.BoxGeometry(.166,.061,.32).rotateY(side*.16),boot,x,.03,z+.05);
    oval(boot,x,.101,z+.053,.092,.084,.172);
    add(new T.CylinderGeometry(.096,.081,.405,8).rotateX(.12).rotateZ(side*.07),
      navy,x*.93,.31,z+.02);
    oval(suit,x*.85,.496,z+.044,.103,.112,.103);
    add(new T.CylinderGeometry(.128,.095,.41,8).rotateX(-.18-z).rotateZ(side*.14),
      navy,x*.72,.675,z*.65+.006);
    box(0x425368,x*.72,.67,z*.65+.111,.145,.126,.032);
    oval(suit,side*.233,1.338,0,.094,.096,.097);
  }
  oval(navy,0,.86,-.026,.223,.149,.156);
  add(new T.CylinderGeometry(.265,.196,.47,10).scale(1,1,.69),suit,0,1.113,0);
  add(new T.CylinderGeometry(.219,.227,.082,10).scale(1,1,.75),boot,0,.94,0);
  box(0xa6a997,0,.94,.168,.084,.063,.023);
  oval(vest,0,1.278,-.061,.262,.155,.147);
  for(const s of [-1,1]){
    oval(vest,s*.118,1.205,.099,.123,.245,.11);
    box(ivory,s*.118,1.248,.208,.137,.049,.014);
    box(navy,s*.118,1.124,.199,.19,.038,.012);
  }
  box(0x8c4932,0,1.419,.012,.135,.14,.123);
  oval(skin,0,1.55,.039,.122,.153,.127);
  oval(skin,0,1.549,.16,.032,.04,.033);
  oval(0x162638,0,1.593,.12,.134,.054,.069);
  for(const s of [-1,1]){
    oval(navy,s*.13,1.565,.014,.052,.084,.078);
    oval(0xff6422,s*.156,1.565,.014,.036,.066,.059);
  }
  oval(ivory,0,1.685,.024,.165,.129,.171);
  oval(0xff561a,0,1.692,.024,.042,.128,.173);
  box(ivory,0,1.655,.138,.282,.026,.126);
  hull.geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
}

// The normal chart is centred on the catapult. Overpaint the aft landing
// area in the same atlas so the painted lane lines up with the hook physics.
function landingArea(deck:T.Mesh<T.PlaneGeometry,T.MeshStandardMaterial>){
  const texture=deck.material.map;
  if(!texture)return;
  const c=(texture.image as HTMLCanvasElement).getContext('2d');
  if(!c)return;
  c.save();
  c.setTransform(384/38,0,0,2304/270,192,1152);
  c.fillStyle='#3e4649ed';
  c.fillRect(-17.4,38,34.8,97);
  for(let z=38;z<135;z+=.36){
    c.fillStyle='rgba(216,200,166,'+(.12+.055*Math.sin(z*31))+')';
    c.fillRect(-17.4,z,34.8,.33);
  }
  c.fillStyle='#e9e6cf';
  for(const side of [-1,1]){
    c.fillRect(lane+side*11-.155,38,.31,97);
    for(let x=7;x<11;x++)c.fillRect(lane+side*x-.28,125,.56,9);
    for(let z=45;z<123;z+=8)c.fillRect(lane+side*11-.7,z,1.4,.33);
  }
  for(let z=39;z<135;z+=6){
    c.fillStyle='#fbc53c';
    c.fillRect(lane-.23,z,.46,4);
  }
  for(const [index,z] of traps.entries()){
    c.fillStyle='#202b2b';
    c.fillRect(-17,z-.16,31,.32);
    c.fillStyle='#ffca40';
    c.font='bold 3.8px sans-serif';
    c.fillText(String(index+1),10,z+1);
    for(const x of [-17,12])c.fillRect(x,z-.65,2,1.3);
  }
  c.fillStyle='#1216171a';
  for(let i=0;i<76;i++)c.fillRect(lane+(i%2?1:-1)*(1.75+.53*Math.cos(i*12)),39+(i*31)%34,.14,12+(i*37)%24);
  c.restore();
  texture.needsUpdate=true;
}

// One translucent sheet follows the Pacific swell. Counter-scroll the
// foam in the ship's frame so it hangs behind the moving stern.
function wake(){
  const geometry=new T.PlaneGeometry(1,1,20,150).rotateX(-Math.PI/2);
  const p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const z=(p.getZ(i)+.5)*640-134;
    p.setXYZ(i,p.getX(i)*(10+Math.min(38,(z+134)*.7)+Math.max(0,z-75)*.47),0,z);
  }
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock:{value:0},sea:{value:1}},
    vertexShader:`
      uniform float clock,sea;
      varying vec2 local;
      ${waveSetGLSL}
      void main(){
        local=position.xz;
        vec4 p=modelMatrix*vec4(position,1.);
        float x=p.x,z=p.z,t=clock;
        float h=.9*sin(x*.017+z*.008+t*1.45)+.72*cos(-x*.009+z*.021+t*1.18)
          +.48*sin((x+z)*.013-t*.92)+.22*sin(x*.036-z*.028+t*2.1)
          +.18*cos(-x*.024-z*.031+t*1.72)+.1*sin(x*.052+z*.015-t*2.45);
        p.y+=.29+sea*setHeight(h,waveSet(x,z,t).x);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 local;
      uniform float clock;
      void main(){
        float z=local.y,t=z-clock*7.,x=abs(local.x);
        float edge=min(14.,(z+134.)*.26)+max(0.,z-76.)*.14;
        float ripple=sin(local.x*1.7+t*.6)+cos(t*.43-local.x*1.26)+sin(t*2.6+sin(local.x*4.));
        float dist=abs(x-edge+ripple*.62);
        float wash=1.-smoothstep(.2,4.+max(0.,z-108.)*.056,dist);
        float prop=(1.-smoothstep(2.,10.+max(0.,z-128.)*.095,abs(x-4.+ripple)))*smoothstep(119.,139.,z);
        float foam=max(wash,prop)*(.57+.115*ripple)*smoothstep(-134.,-123.,z)*(1.-smoothstep(145.,505.,z));
        gl_FragColor=vec4(mix(vec3(.17,.56,.62),vec3(.97,1.,1.),smoothstep(.12,.72,foam)),foam);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Propeller wash';
  return mesh;
}

// Two green reference bars and a vertically displaced amber ball, all
// visible from astern. A low approach or a wave-off switches to red.
function lamps(){
  const xyz:number[]=[],modes:number[]=[];
  function add(x:number,y:number,z:number,mode:number){xyz.push(x,y,z);modes.push(mode);}
  for(const side of [-1,1]){
    for(let i=1;i<=5;i++)add(-19.7+side*(.68+i*.52),20.8,107.2,1);
    for(let z=41;z<=134;z+=6)add(lane+side*11,18.08,z,2);
    for(let i=1;i<=7;i++)add(lane+side*i*1.65,18.09,134.93,3);
  }
  add(-19.7,20.8,107.25,0);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('mode',new T.Float32BufferAttribute(modes,1));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,
    uniforms:{offset:{value:0},waveOff:{value:0},clock:{value:0},scale:{value:600}},
    vertexShader:`
      attribute float mode;
      uniform float offset,waveOff,clock,scale;
      varying vec3 tint;
      void main(){
        vec3 p=position;
        if(mode==0.)p.y+=offset;
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        float distanceScale=scale/max(1.,-v.z);
        float r=mode==0.?2.3:(mode==1.?1.04:.59);
        gl_PointSize=clamp(r*distanceScale,mode==0.?6.:(mode==1.?2.:1.5),48.);
        tint=mode==0.?(offset< -1.1?vec3(1.,.01,.001):vec3(1.,.42,.015)):vec3(.02,1.,.36);
        if(mode==2.)tint=vec3(.45,.67,1.)*(.32+.68*pow(fract(p.z/24.+clock*1.4),4.));
        if(waveOff>0.)tint=vec3(1.,.012,.002)*(.52+.48*cos(clock*17.));
      }`,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        float r=length(gl_PointCoord*2.-1.);
        gl_FragColor=vec4(tint,1.-smoothstep(.18,1.,r));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Points(geometry,material),size=new T.Vector2();
  mesh.name='Optical landing lights';
  mesh.onBeforeRender=(renderer,_scene,camera)=>{
    material.uniforms.scale.value=.5*renderer.getDrawingBufferSize(size).y*camera.projectionMatrix.elements[5];
  };
  return mesh;
}

export class RecoveryDeck {
  readonly root=createCarrier();
  private foam=wake();
  private lights=lamps();
  private rig=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.7}),96);
  private pose=new T.Object3D();
  private tint=new T.Color();
  private fixed=0;
  private armAngle=0;
  private wire=-1;
  private hookX=0;
  private hookZ=0;
  private lastTime=0;

  constructor(scene:T.Scene){
    landingArea(this.root.children[1] as T.Mesh<T.PlaneGeometry,T.MeshStandardMaterial>);
    this.rig.count=0;
    this.rig.name='Arresting gear and landing signal officer';
    this.rig.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.rig.frustumCulled=false;
    this.root.add(this.foam,this.lights,this.rig);
    scene.add(this.root);
    const steel=0x556b77,dark=0x182b37,white=0xf3efce;
    for(const z of traps){
      for(const x of [-16.5,12.5]){
        this.box(dark,x,18.12,z,1.45,.21,1.25);
        this.box(0xffad27,x,18.24,z,1.16,.08,.36);
      }
    }
    // Port-side light bank and landing signal officer's gallery.
    this.box(steel,-20,17.82,109,4,.36,10);
    this.box(steel,-19.7,19.3,106.8,.37,3,.45);
    this.box(dark,-19.7,20.8,106.8,7.4,.6,.56);
    this.box(dark,-19.7,20.8,106.81,.86,4.75,.6);
    for(let i=-3;i<=3;i++)this.box(steel,-19.7,20.8+i*.65,107.12,.6,.41,.05);
    for(let z=104;z<=114;z+=2)this.box(steel,-21.9,18.52,z,.075,1.04,.075);
    this.box(white,-21.9,19.04,109,.08,.08,10);
    signalOfficer(this.root.children[0] as T.Mesh);
    this.box(steel,18,39,-28,.12,7,.12);
    this.fixed=this.rig.count;
  }

  private box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,roll=0,yaw=0,pitch=0){
    const o=this.pose,i=this.rig.count++;
    o.position.set(x,y,z);
    o.scale.set(w,h,d);
    o.rotation.set(pitch,yaw,roll,'YXZ');
    o.updateMatrix();
    this.rig.setMatrixAt(i,o.matrix);
    this.rig.setColorAt(i,this.tint.setHex(color));
  }

  update(hud:Approach,position:Point,time:number,wind?:Point,seaState=1){
    this.root.position.set(hud.shipX,0,hud.shipZ);
    this.foam.material.uniforms.clock.value=time;
    this.foam.material.uniforms.sea.value=seaState;
    const x=position.x-hud.shipX,z=position.z-hud.shipZ;
    const range=x*x+position.y*position.y+z*z;
    const waveOff=hud.phase==='bolter'||hud.phase==='failed';
    const offset=T.MathUtils.clamp(hud.glide/Math.max(1,Math.abs(hud.distance)*.008),-2,2);
    this.lights.visible=z>35 && (hud.phase==='approach'||waveOff);
    const lamps=this.lights.material.uniforms;
    lamps.clock.value=time;
    lamps.offset.value=offset;
    lamps.waveOff.value=waveOff?1:0;
    const dt=T.MathUtils.clamp(time-this.lastTime,0,.25);
    this.lastTime=time;
    this.rig.visible=range<1000*1000;
    if(!this.rig.visible)return;
    this.rig.count=this.fixed;
    // The hook pulls the selected cable out into a V. On release the
    // purchase reels draw the bight back to its original deck station.
    if(hud.wire>0 && hud.phase==='arrest'){
      this.wire=hud.wire-1;
      this.hookX=T.MathUtils.clamp(x,-15,11);
      this.hookZ=Math.min(z+4,traps[this.wire]);
    }else if(this.wire>=0){
      this.hookZ+=dt*34;
      if(this.hookZ>=traps[this.wire])this.wire=-1;
    }
    for(let i=0;i<traps.length;i++){
      const hx=i===this.wire?this.hookX:lane,hz=i===this.wire?this.hookZ:traps[i];
      for(const anchor of [-16.5,12.5]){
        const dx=anchor-hx,dz=traps[i]-hz,angle=Math.atan2(dx,dz);
        this.box(0x11191b,hx+dx*.5,18.102,hz+dz*.5,.127,.12,Math.hypot(dx,dz),0,angle);
        this.box(0xb5c5ca,hx+dx*.5,18.167,hz+dz*.5,.05,.018,Math.hypot(dx,dz),0,angle);
      }
    }
    const angle=waveOff ? 1.35+.45*Math.sin(time*10) : T.MathUtils.clamp(-offset*.55,-.84,.92);
    this.armAngle+=(angle-this.armAngle)*(1-Math.exp(-dt*9));
    const c=Math.cos(this.armAngle),s=Math.sin(this.armAngle);
    for(const side of [-1,1]){
      // Bend the elbow just below the signal axis, keeping the original
      // paddle centres and the wave-off arc clear of the optical reference.
      this.box(0x334960,-18.6+side*(.24+c*.155+s*.018),19.34+s*.155-c*.018,112,.34,.142,.156,side*(this.armAngle-.116));
      this.box(0x415c70,-18.6+side*(.24+c*.43+s*.018),19.34+s*.43-c*.018,112,.277,.117,.131,side*(this.armAngle+.15));
      this.box(0xffedca,-18.6+side*(.24+c*.517),19.34+s*.517,112,.05,.121,.138,side*this.armAngle);
      this.box(0x38281e,-18.6+side*(.24+c*.609),19.34+s*.609,112,.145,.108,.119,side*this.armAngle);
      this.box(0xfd6525,-18.6+side*(.24+c*.83),19.34+s*.83,112,.38,.34,.048,side*this.armAngle);
      this.box(0xffd75a,-18.6+side*(.24+c*.83),19.34+s*.83,112.026,.26,.22,.012,side*this.armAngle);
    }
    // Striped wind sleeve streams in the apparent wind over the moving deck.
    const wx=wind?.x??0,wz=(wind?.z??0)+7;
    const yaw=Math.atan2(wx,wz),sag=1.42/(1+Math.hypot(wx,wz)*.47);
    let px=18,py=42.3,pz=-28;
    for(let i=0;i<9;i++){
      const pitch=sag*(.35+i*.12)+.11*Math.sin(time*6-i*.87);
      const a=yaw+.095*Math.sin(time*4-i*.54);
      const dx=Math.sin(a)*Math.cos(pitch)*.45,dz=Math.cos(a)*Math.cos(pitch)*.45,dy=-Math.sin(pitch)*.45;
      this.box(i%2?0xfff5d4:0xee491b,px+dx*.5,py+dy*.5,pz+dz*.5,.91-i*.065,.91-i*.065,.47,0,a,pitch);
      px+=dx;py+=dy;pz+=dz;
    }
    this.rig.instanceMatrix.needsUpdate=true;
  }

  dispose(){
    this.root.removeFromParent();
    this.rig.dispose();
    this.root.traverse(node=>{
      if(node instanceof T.Mesh || node instanceof T.Points){
        node.geometry.dispose();
        node.material.map?.dispose();
        node.material.dispose();
      }
    });
  }
}
