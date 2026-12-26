import * as T from 'three';
import {buildEvacPassengers} from '../entities/EvacPassengers.ts';
import type {FieldMode,Fix,Passage} from '../game/NatureRoutes.ts';
import {ArchContacts} from '../game/NatureContacts.ts';
import {freightPier} from './FreightDepot.ts';

const tau=2*Math.PI;
const light=(color:number)=>new T.MeshBasicMaterial({color,toneMapped:false});
const stoneAt=(g:Passage,x:number)=>2*g.y*Math.sqrt(Math.max(0,1-(x/g.radius)**2));
const outerWidth=218;
function crest(g:Passage,x:number){
  const phase=g.x*.017+g.z*.01;
  const ridge=2*g.y+34+14*Math.sin(.023*x+phase)+8*Math.sin(.056*x-phase*3);
  // Raised rock stacks to either side of the channel, fading to a low shelf.
  const foot=Math.max(0,Math.min(1,(outerWidth-Math.abs(x))/52));
  const stack=Math.exp(-(((Math.abs(x)-138)/51)**2))*(45+35*Math.sin(phase+.013*x));
  return (ridge+stack)*Math.sqrt(foot);
}

// Sweep a stack of weathered rock strata around the clear arch profile.
// Vertex colours keep the wet tide line, undersides and moss texture
// independent of the shadow map and do not require additional textures.
export function arch(g:Passage,index:number){
  const geo=new T.BufferGeometry(),vertices:number[]=[],colours:number[]=[],triangles:number[]=[];
  const color=new T.Color();
  const steps=72;
  const fuzz=(u:number,v:number)=>Math.sin(u*31.47+v*56.24+index*6.12)*.55+
    Math.sin(u*9.17+v*1.55+index)*.3+Math.sin(u*.51+v*2.18)*.15;
  for(let i=0;i<=steps;i++){
    const x=(2*i/steps-1)*outerWidth;
    const base=Math.abs(x)>g.radius?-10:stoneAt(g,x);
    const top=crest(g,x);
    const wave=fuzz(i,3),depth=37+Math.sin(x*.063+index)*7+3*wave;
    const count=20;
    for(let j=0;j<count;j++){
      const f=(10-Math.abs(j-10))/10,edge=Math.sin(Math.PI*f);
      const n=fuzz(i,j);
      const height=(i===0 || i===steps)?-11:base+(top-base)*f+n*edge*5;
      const width=depth*Math.pow(edge,.33)*(1+n*.17+Math.sin(height*.11)*.08);
      vertices.push(x+n*edge*3,height,j<10?width:-width);
      const moss=f>.78 || (f>.54 && n+wave*.7>.41);
      const granite=Math.sin(x*.033+index)+Math.sin(height*.083);
      color.setHex(height<4?0x254443:moss?(n<.13?0x426330:0x64843b):f<.16?0x384247:
        granite<-.4?0x606567:0x827b70).multiplyScalar((.89+.44*n)*Math.min(1,.62+f*1.28));
      colours.push(color.r,color.g,color.b);
      if(i){
        const k=i*count+j,l=i*count+(j+1)%count;
        triangles.push(k-count,k,l,l,l-count,k-count);
      }
    }
  }
  // Cluster a few low crowns into the ridge, baked into the same draw.
  for(let i=0;i<150;i++){
    const x=179*Math.sin(i*9.8+index),n=fuzz(i,8),r=4.7+2*n;
    if(Math.sin(x*.056+index)<-.64)continue;
    const y=crest(g,x)-2,z=13*fuzz(i,2),start=vertices.length/3;
    color.setHex(n<0?0x345520:0x4c742a).multiplyScalar(1+n*.45);
    vertices.push(x+n*2,y+r*1.6,z);
    colours.push(color.r*1.5,color.g*1.5,color.b*1.5);
    for(let k=0;k<5;k++){
      vertices.push(x+r*Math.cos(k*tau/5),y+fuzz(i,k),z+r*Math.sin(k*tau/5));
      colours.push(color.r*.58,color.g*.61,color.b*.58);
      triangles.push(start,start+1+(k+1)%5,start+k+1);
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colours,3));
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  return geo;
}

function orient(obj:T.Object3D,g:Passage){
  obj.position.set(g.x,0,g.z);
  obj.rotation.y=Math.atan2(g.nx,g.nz);
}

export class NatureScene{
  readonly group=new T.Group();
  private marker=new T.Group();
  private preview=new T.Group();
  private boat=new T.Group();
  private flare=new T.Group();
  private vapor?:T.InstancedMesh;
  private tmp=new T.Object3D();
  private floats:T.Object3D[]=[];
  private gates:Passage[];
  private current=-1;
  private docks?:ReturnType<typeof freightPier>;
  readonly obstacles:ArchContacts[]=[];

  constructor(mode:FieldMode,gates:Passage[],zone:number,band:number){
    this.gates=gates;
    this.group.name='Forces of Nature · '+mode;
    if(mode==='search')this.buildRaft();
    if(mode==='cargo'){
      this.docks=freightPier();
      orient(this.docks.relief,gates[1]);
      this.group.add(this.docks.group,this.docks.relief);
    }
    if(mode==='emergency')this.buildLane(gates[0],zone);
    if(mode==='canyon' || mode==='hurricane'){
      if(mode==='canyon'){
        const material=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,side:T.DoubleSide,roughness:.95});
        gates.forEach((g,i)=>{
          const rock=new T.Mesh(arch(g,i),material);
          this.obstacles.push(new ArchContacts(g,rock.geometry));
          rock.name='Basalt arch '+(i+1);
          orient(rock,g);
          this.group.add(rock);
        });
      }
      for(const root of [this.marker,this.preview]){
        const material=light(root===this.marker?0xffbd36:0x8ef7ed);
        const buffer:number[]=[];
        // A dashed ellipse traces the inside of the stone. Storm stations
        // use horizontal sampling bands and a vertical centre cross instead.
        for(let i=0;i<48;i++){
          const a=i*tau/48,b=a+.72*tau/48;
          if(mode==='canyon'){
            buffer.push(Math.cos(a)*.76,Math.sin(a)*.8,0,Math.cos(b)*.76,Math.sin(b)*.8,0);
          }else{
            for(const y of [-1,1])buffer.push(Math.cos(a),y,Math.sin(a),Math.cos(b),y,Math.sin(b));
          }
        }
        const geom=new T.BufferGeometry();
        geom.setAttribute('position',new T.Float32BufferAttribute(buffer,3));
        const outline=new T.LineBasicMaterial({color:material.color,toneMapped:false});
        if(mode==='hurricane'){
          // Render the instrument overlay after the transparent eyewall.
          // Depth testing still hides it behind the plane and terrain.
          for(const mark of [outline,material]){
            mark.transparent=true;
            mark.fog=false;
            mark.depthWrite=false;
            mark.opacity=root===this.marker?1:.42;
          }
          root.renderOrder=root===this.marker?2:1;
        }
        root.add(new T.LineSegments(geom,outline));
        const bar=new T.BoxGeometry(1,1,1);
        for(const d of [-1,1]){
          const flag=new T.Mesh(bar,material);
          flag.position.x=d*.48;
          flag.scale.set(.205,.043,.023);
          root.add(flag);
          if(mode==='hurricane'){
            const tick=new T.Mesh(bar,material);
            tick.position.y=d*.7;
            tick.scale.set(.018,.28,.018);
            root.add(tick);
          }
        }
        root.scale.y=mode==='hurricane'?band:0;
        this.group.add(root);
      }
    }
  }

  inOpening(g:Passage,dx:number,y:number){
    return y<stoneAt(g,dx);
  }

  pass(index:number,_t:number){
    if(index===this.current)return;
    this.current=index;
    for(const [root,g] of [[this.marker,this.gates[index]],[this.preview,this.gates[index+1]]] as const){
      root.visible=!!g;
      if(g){
        orient(root,g);
        root.position.y=g.y;
        root.scale.x=root.scale.z=g.radius;
        if(g.name.startsWith('Arch '))root.scale.y=g.y;
      }
    }
  }

  private buildLane(g:Passage,length:number){
    const lane=new T.Group();
    orient(lane,g);
    this.group.add(lane);
    const base=new T.CylinderGeometry(1.75,2.6,2,9);
    const pole=new T.CylinderGeometry(.25,.35,8,6);
    const flag=new T.BoxGeometry(1,1.8,4);
    const orange=light(0xff6418),white=light(0xffedbd);
    for(const side of [-1,1])for(const d of [-1,-.5,0,.5,1]){
      const buoy=new T.Group();
      buoy.position.set(side*g.radius,0,d*length);
      const shaft=new T.Mesh(pole,white),pennant=new T.Mesh(flag,d===0?white:orange);
      shaft.position.y=4;
      pennant.position.set(0,7,1.8);
      buoy.add(new T.Mesh(base,orange),shaft,pennant);
      lane.add(buoy);
      this.floats.push(buoy);
    }
    const corners=new T.BufferGeometry();
    corners.setAttribute('position',new T.Float32BufferAttribute([
      -g.radius,3,-length,-g.radius,3,length,g.radius,3,length,g.radius,3,-length
    ],3));
    lane.add(new T.LineLoop(corners,new T.LineBasicMaterial({color:0xffbf48,toneMapped:false})));
  }

  buoys(t:number){
    this.floats.forEach((buoy,i)=>{
      buoy.position.y=1.4+Math.sin(t*1.22+i)*.58;
      buoy.rotation.z=Math.cos(t*1.44+i)*.11;
    });
  }

  cargo(t:number,second:boolean,priority:boolean){
    const docks=this.docks!;
    orient(docks.group,this.gates[second?2:0]);
    docks.relief.visible=priority;
    for(const pier of [docks.group,docks.relief]){
      pier.children[0].position.y=.5+.55*Math.sin(1.55*t);
      pier.children[0].rotation.z=.038*Math.cos(t*1.44);
      pier.children[2].rotation.y=t;
      pier.children[2].position.y=26+Math.sin(t*2)*2.5;
    }
  }

  private buildRaft(){
    const helpers=buildEvacPassengers(new T.MeshStandardMaterial({vertexColors:true,roughness:.8}));
    helpers.show(3);
    const rim=new T.Mesh(new T.TorusGeometry(2.44,.52,8,12),new T.MeshStandardMaterial({color:0xff8400}));
    rim.rotation.x=Math.PI*.5;
    rim.scale.x=1.28;
    rim.position.y=.47;
    const floor=new T.Mesh(new T.CylinderGeometry(2.6,2.6,.42,12),new T.MeshStandardMaterial({color:0x213035}));
    floor.scale.x=1.24;
    floor.position.y=.18;
    this.boat.add(rim,floor,helpers.mesh);
    const hot=new T.Mesh(new T.SphereGeometry(2.1,8,6),light(0xfff7cf));
    const halo=new T.Mesh(new T.SphereGeometry(5,8,6),new T.MeshBasicMaterial({
      transparent:true,opacity:.62,depthWrite:false,color:0xff481b,blending:T.AdditiveBlending,toneMapped:false
    }));
    this.flare.add(hot,halo);
    this.vapor=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial({
      color:0xff461b,transparent:true,opacity:.45,depthWrite:false,toneMapped:false
    }),18);
    this.vapor.frustumCulled=false;
    this.group.add(this.boat,this.flare,this.vapor);
  }

  raft(q:Fix,t:number,found:boolean){
    this.boat.position.set(q.x,q.y+.23,q.z);
    this.boat.rotation.z=.07*Math.sin(2*t);
    this.boat.rotation.y=.13*t;
    const cycle=t%14;
    const height=22+94*Math.sin(Math.PI*Math.min(1,cycle/5));
    this.flare.visible=cycle<5;
    this.flare.position.set(q.x,height,q.z);
    const smoke=this.vapor!;
    smoke.visible=found || cycle<8;
    if(!smoke.visible)return;
    for(let i=0;i<smoke.count;i++){
      const f=(i/smoke.count+t*.26)%1;
      const size=1.4+f*5;
      this.tmp.position.set(q.x+f*13+Math.sin(6*f+t)*f*3,2+f*(found?47:height),q.z+f*6);
      this.tmp.scale.set(size,size*1.5,size);
      this.tmp.updateMatrix();
      smoke.setMatrixAt(i,this.tmp.matrix);
    }
    smoke.instanceMatrix.needsUpdate=true;
  }

  dispose(){
    this.group.removeFromParent();
    const assets=new Set<T.BufferGeometry|T.Material>();
    this.group.traverse(o=>{
      if(o instanceof T.Mesh || o instanceof T.Line){
        assets.add(o.geometry);
        for(const material of Array.isArray(o.material)?o.material:[o.material])assets.add(material);
      }
      if(o instanceof T.InstancedMesh)o.dispose();
    });
    for(const resource of assets)resource.dispose();
    this.obstacles.length=0;
    this.group.clear();
  }
}
