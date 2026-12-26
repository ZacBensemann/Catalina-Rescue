import * as T from 'three';

type Height=(x:number,z:number)=>number|null;
type Pilot={x:number,y:number,z:number};
type Path={x:number,z:number,width:number,length:number,r:number};

// Rounded paths parametrised by metres. +Z is south. There is no teleport
// at either end of the service lane and a vehicle always faces its turn.
export const serviceLane={x:42,z:-86,width:13,length:256,r:6.5};
export function lap(p:Path){
  return 2*(p.width+p.length-4*p.r)+2*Math.PI*p.r;
}
export function onLane(p:Path,s:number){
  const {r,x,z}=p,w=p.width-2*r,d=p.length-2*r,arc=r*Math.PI/2;
  const perimeter=lap(p);
  s=(s%perimeter+perimeter)%perimeter;
  for(let side=0;side<4;side++){
    const u=side===0?1:side===2?-1:0;
    const v=side===1?1:side===3?-1:0;
    const length=side%2?d:w;
    const cx=x+r+(side<2?w:0),cz=z+r+(side===1||side===2?d:0);
    if(s<length)return {x:cx+v*r+u*(s-length),z:cz-u*r+v*(s-length),u,v};
    s-=length;
    if(s<=arc || side===3){
      const a=s/r+side*Math.PI/2;
      return {x:cx+Math.sin(a)*r,z:cz-Math.cos(a)*r,u:Math.cos(a),v:Math.sin(a)};
    }
    s-=arc;
  }
  throw Error('Invalid service lane');
}

// Reserve street space on the gaps in the 42 x 41 m house grid. Reject
// steep, flooded or tree-blocked routes without altering the scenery seed.
export function streets(height:Height,trees:T.InstancedMesh){
  const blocked=new Set<number>();
  const cell=(x:number,z:number)=>Math.floor(x/10)*10000+Math.floor(z/10);
  const m=new T.Matrix4();
  for(let i=0;i<trees.count;i++){
    trees.getMatrixAt(i,m);
    const x=m.elements[12],z=m.elements[14];
    if(x<570||x>2630||z< -3260||z>540)continue;
    for(let dx=-7;dx<=7;dx+=7)for(let dz=-7;dz<=7;dz+=7)blocked.add(cell(x+dx,z+dz));
  }
  const routes:Path[]=[];
  const clear=(p:Path)=>{
    // Keep traffic within the built-up blocks, off the open approach strip.
    // On the 042-degree alignment the cross coordinate increases with x and z.
    const cross=p.x*.743145+p.z*.669131;
    if(cross<145 && cross+p.width*.743145+p.length*.669131> -145)return false;
    let last=0;
    for(let d=0;d<lap(p);d+=5){
      const {x,z}=onLane(p,d);
      const y=height(x,z);
      if(!y || y<2 || y>65 || (d && Math.abs(last-y)>1.1) || blocked.has(cell(x,z)))return false;
      last=y;
    }
    return true;
  };
  for(let row=0;row<82;row+=16)for(let col=0;col<40;col+=14){
    search:for(let a=0;a<7;a++)for(let b=0;b<7;b++){
      const route={x:671+(col+b)*42,z:479.5-(row+a+6)*41,width:42*5,length:41*6,r:11};
      if(clear(route)){routes.push(route);break search;}
    }
  }
  return routes;
}

function roadMesh(routes:Path[],height:Height){
  const points:number[]=[],colors:number[]=[],faces:number[]=[];
  const stone=new T.Color(0x999684),seal=new T.Color(0x777b78),stripe=new T.Color(0xe3debb);
  for(const route of routes){
    const n=Math.ceil(lap(route)/5);
    for(let i=0;i<=n;i++){
      const {x,z,u,v}=onLane(route,lap(route)*i/n);
      for(const [edge,width,col] of [[-4.6,.9,stone],[-3.7,7.4,seal],[3.7,.9,stone],[-.13,.26,stripe]] as const){
        const index=points.length/3;
        for(const d of [edge,edge+width]){
          const px=x+v*d,pz=z-u*d;
          points.push(px,(height(px,pz)??0)+(col===stripe ? .19 : .13),pz);
          colors.push(col.r,col.g,col.b);
        }
        if(i && (col!==stripe || i%2===0))faces.push(index-8,index,index+1,index-8,index+1,index-7);
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,new T.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  mesh.name='Motueka streets';
  return mesh;
}

const tyre=0x24262a,metal=0x647481,glass=0x264359,chalk=0xf0f1df,amber=0xffa81c,navy=0x23364b;
// Only a few independently culled batches, including the lamps. No dynamic
// shadow passes. Reuse all temporary transforms on the update path.
class Batch {
  readonly group=new T.Group();
  private frame=new T.Matrix4();
  private obj=new T.Object3D();
  private tint=new T.Color();
  private boxes:T.InstancedMesh;
  private round:T.InstancedMesh;
  private lamps:T.InstancedMesh;
  private contact?:T.InstancedMesh;
  private meshes:T.InstancedMesh[];
  constructor(capacity:number,close=false){
    const paint=new T.MeshLambertMaterial();
    this.boxes=new T.InstancedMesh(new T.BoxGeometry(),paint,capacity);
    this.round=new T.InstancedMesh(new T.SphereGeometry(.5,8,6),paint,capacity);
    this.lamps=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({toneMapped:false}),capacity);
    this.meshes=[this.boxes,this.round,this.lamps];
    if(close){
      // A single soft contact pass anchors the wheels and boots to the
      // runway at walking distance without a moving shadow map.
      const shade=new T.MeshBasicMaterial({transparent:true,depthWrite:false,opacity:.54,color:0x111419});
      shade.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n diffuseColor.a*=1.-smoothstep(.38,1.,length(localXZ));');
        shader.fragmentShader='varying vec2 localXZ;\n'+shader.fragmentShader;
        shader.vertexShader='varying vec2 localXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n localXZ=2.*position.xz;');
      };
      this.contact=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),shade,32);
      this.meshes.push(this.contact);
    }
    for(const m of this.meshes){
      m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.group.add(m);
    }
  }
  begin(){
    for(const m of this.meshes)m.count=0;
  }
  frameAt(x:number,y:number,z:number,yaw:number){
    this.frame.makeRotationY(yaw).setPosition(x,y,z);
  }
  shadow(width:number,length:number){
    if(!this.contact)return;
    const m=this.obj.matrix.makeScale(width,1,length).setPosition(0,.026,0);
    this.contact.setMatrixAt(this.contact.count++,m.premultiply(this.frame));
  }
  box(c:number,x:number,y:number,z:number,w:number,h:number,l:number,kind=0,tilt=0){
    const m=kind===1?this.round:kind===2?this.lamps:this.boxes;
    const o=this.obj;
    o.position.set(x,y,z);
    o.rotation.set(tilt,0,0);
    o.scale.set(w,h,l);
    o.updateMatrix();
    m.setColorAt(m.count,this.tint.setHex(c));
    m.setMatrixAt(m.count++,o.matrix.premultiply(this.frame));
  }
  finish(){
    for(const m of this.meshes){
      m.visible=m.count>0;
      if(!m.visible)continue;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0,16*m.count);
      m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor){
        m.instanceColor.clearUpdateRanges();
        m.instanceColor.addUpdateRange(0,3*m.count);
        m.instanceColor.needsUpdate=true;
      }
      m.computeBoundingSphere();
    }
  }

  vehicle(colour:number,service:boolean,night:boolean,time:number){
    this.shadow(3.1,6.1);
    this.box(tyre,0,.41,0,1.78,.3,4.34);
    this.box(colour,0,.79,0,1.96,.64,4.57);
    this.box(glass,0,1.37,service ? .99 : 0,1.73,.61,service?1.4:2.63);
    this.box(colour,0,1.71,service ? .99 : 0,1.8,.13,service?1.51:2.66);
    for(const sign of [-1,1]){
      this.box(night?0xfff3cc:chalk,sign*.72,.84,2.30,.39,.18,.09,2);
      this.box(0xec311e,sign*.8,.82,-2.3,.27,.22,.09,2);
      this.box(colour,sign*.87,1.36,service ? .38 : 0,.08,.6,.11);
      for(const z of [-1.46,1.46]){
        this.box(tyre,sign*.94,.37,z,.37,.76,.76,1);
        this.box(metal,sign*1.085,.37,z,.1,.41,.41,1);
      }
    }
    if(service){
      this.box(chalk,0,1.36,-1,1.87,.71,2.34);
      this.box(amber,0,.92,0,1.99,.23,4.48);
      this.box(tyre,0,1.81,.98,1.37,.09,.34);
      this.box(time%1.1<.42?0xffce34:0xaf540f,0,1.92,.98,1.25,.16,.28,2);
      this.box(metal,0,.49,2.31,2,.19,.12);
      this.box(tyre,0,.81,2.31,.8,.33,.1);
    }
  }

  crew(step:number,wave:number,phase:number){
    this.shadow(.84,.65);
    const skin=0xb57648,vest=0xff7f13;
    this.box(navy,0,.97,0,.39,.29,.28,1);
    this.box(vest,0,1.24,0,.48,.61,.32,1);
    this.box(chalk,0,1.13,0,.45,.068,.31,1);
    this.box(skin,0,1.62,0,.23,.29,.24,1);
    this.box(amber,0,1.745,.02,.28,.17,.32,1);
    this.box(amber,0,1.714,.144,.25,.027,.14);
    this.box(tyre,0,1.638,.101,.21,.06,.064);
    for(const d of [-1,1]){
      this.box(navy,d*.12,.5,d*.09*step,.194,.91,.22,1,-d*.26*step);
      this.box(tyre,d*.12,.137,d*.21*step+.036,.19,.18,.36,1);
      this.box(tyre,d*.121,1.65,-.018,.073,.135,.14,1);
      const angle=d===1?wave*(2.47+.24*Math.sin(phase*5.5)):0;
      const a=angle-.24*d*step,b=a+.37+.33*wave;
      const elbowY=1.41-.305*Math.cos(a),elbowZ=.305*Math.sin(a);
      this.box(navy,d*.244,(1.41+elbowY)/2,elbowZ/2,.16,.41,.16,1,-a);
      this.box(vest,d*.258,elbowY-.146*Math.cos(b),elbowZ+.146*Math.sin(b),.135,.39,.135,1,-b);
      this.box(skin,d*.258,elbowY-.31*Math.cos(b),elbowZ+.31*Math.sin(b),.11,.16,.11,1,-b);
    }
  }
}

export class TasmanActivity{
  private apron=new Batch(380,true);
  private town=new Batch(1500);
  private routes:Path[];
  private clock=-1;
  private station=114;
  private awareness=new Float32Array(8);
  private height:Height;
  private course:number;
  constructor(airport:T.Group,scene:T.Scene,trees:T.InstancedMesh,height:Height,course:number){
    this.height=height;
    this.course=course;
    this.apron.group.name='NZMK ground services';
    this.town.group.name='Motueka traffic';
    this.routes=streets(height,trees);
    airport.add(this.apron.group);
    scene.add(roadMesh(this.routes,height),this.town.group);
    this.update(0,false);
  }
  update(t:number,night:boolean,pilot?:Pilot){
    const dt=this.clock<0?0:Math.min(.2,Math.max(0,t-this.clock));
    if(this.clock>=0 && t>=this.clock && dt<1/30)return;
    this.clock=t;
    const x=pilot?.x??0,z=pilot?.z??0,y=pilot?.y??11;
    this.apron.group.visible=Math.hypot(x,z,y-11)<1900;
    this.town.group.visible=Math.hypot(x-1500,z+1250,y-11)<3800;
    if(this.apron.group.visible){
      const c=Math.cos(this.course),s=Math.sin(this.course);
      this.apronFrame(t,dt,night,c*x-s*z,s*x+c*z,y-11);
    }
    if(this.town.group.visible)this.townFrame(t,night,x,z);
  }
  private apronFrame(t:number,dt:number,night:boolean,x:number,z:number,alt:number){
    const b=this.apron;
    b.begin();
    const before=onLane(serviceLane,this.station);
    const near=Math.hypot(x-before.x,z-before.z,alt);
    // A service truck yields to taxiing aircraft. Stay east of the yellow
    // taxi stripe and outside the opening of even the widest hangar.
    const speed=5*T.MathUtils.smoothstep(near,23,43);
    this.station=(this.station+speed*dt)%lap(serviceLane);
    const lane=onLane(serviceLane,this.station);
    b.frameAt(lane.x,.058,lane.z,Math.atan2(lane.u,lane.v));
    b.vehicle(chalk,true,night,t);
    b.frameAt(28,.027,341,-2.49);
    b.vehicle(0xcb3f27,true,night,t+.34);
    for(let i=0;i<8;i++){
      const nearEnd=i>=6;
      const bx=nearEnd?22+2*(i-6):61+i%2*3;
      const bz=nearEnd?338+5*(i-6):i*42-76;
      const distance=Math.hypot(x-bx,z-bz,alt*1.5);
      const response=1-T.MathUtils.smoothstep(distance,54,138);
      const attention=this.awareness[i]+=(response-this.awareness[i])*(1-Math.exp(-dt*5));
      const phase=t+i*1.9;
      const walk=nearEnd?0:Math.cos(phase*.39);
      const pz=bz+(nearEnd?0:8*Math.sin(phase*.39));
      const yaw=Math.atan2(x-bx,z-pz);
      b.frameAt(bx,nearEnd ? .022 : .05,pz,attention>.32?yaw:nearEnd?-1.4:walk<0?Math.PI:0);
      b.crew(Math.sin(phase*8)*walk,attention,phase);
      for(const sign of [-1,1]){
        b.frameAt(bx-.7,nearEnd ? .022 : .052,bz+sign*(nearEnd?1.3:9.5),0);
        b.shadow(.78,.78);
        b.box(tyre,0,.04,0,.43,.08,.43);
        b.box(0xfe6415,0,.235,0,.28,.38,.28);
        b.box(chalk,0,.44,0,.2,.11,.2);
        b.box(0xfe6415,0,.553,0,.15,.13,.15);
      }
    }
    b.finish();
  }
  private townFrame(t:number,night:boolean,east:number,south:number){
    const b=this.town;
    b.begin();
    const paints=[0xd04026,0x427691,chalk,0xe3ac51,navy,0x91a47c];
    for(let i=0;i<this.routes.length;i++){
      const road=this.routes[i];
      if(Math.hypot(road.x+road.width/2-east,road.z+road.length/2-south)>1700)continue;
      for(let j=0;j<6;j++){
        const dir=j%2?1:-1;
        const a=onLane(road,t*(j%2?10.8:-9.8)+i*135+j*lap(road)/6);
        const x=a.x+a.v*dir*1.8,z=a.z-a.u*dir*1.8;
        b.frameAt(x,(this.height(x,z)??0)+.15,z,Math.atan2(a.u*dir,a.v*dir));
        b.vehicle(paints[(i+j)%paints.length],false,night,t);
      }
    }
    b.finish();
  }
}
