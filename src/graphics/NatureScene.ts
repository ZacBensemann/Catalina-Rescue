import * as T from 'three';
import {buildEvacPassengers} from '../entities/EvacPassengers.ts';
import type {FieldMode,Fix,Passage} from '../game/NatureRoutes.ts';
import {ArchContacts} from '../game/NatureContacts.ts';
import {gateHalfHeight,inCanyonGate} from '../game/CanyonGate.ts';
import {freightPier} from './FreightDepot.ts';
import {arch, stoneAt} from './NatureArch.ts';
import {archWater,updateArchWater} from './ArchWater.ts';
import {archSpray} from './ArchSpray.ts';
import {attachArchCrown} from './ArchCrown.ts';
import {dressCave} from './CaveSurface.ts';
export {arch};

const tau=2*Math.PI;
const light=(color:number)=>new T.MeshBasicMaterial({color,toneMapped:false});

function orient(obj:T.Object3D,g:Passage){
  obj.position.set(g.x,0,g.z);
  obj.rotation.y=Math.atan2(g.nx,g.nz);
}

// Convert from the oriented lane or dock to ocean coordinates. The
// pontoon sits 70 m to the side of the target at the taxi circle's rim.
type WaveAt=(x:number,z:number)=>number;
function surface(g:Passage,x:number,z:number,waveAt:WaveAt){
  return waveAt(g.x+g.nz*x+g.nx*z,g.z-g.nx*x+g.nz*z);
}

// One mesh per marker, reused as the next turn becomes the active gate.
// Four tapered ribbons leave the flight path clear through the centre.
export function guideMesh(color:T.Color){
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(16*3),3));
  const indices:number[]=[];
  for(let i=0;i<16;i+=4)indices.push(i,i+1,i+2,i,i+2,i+3);
  geometry.setIndex(indices);
  const material=new T.MeshBasicMaterial({color,side:T.DoubleSide,toneMapped:false,fog:false});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Canyon wing guide';
  mesh.visible=false;
  return mesh;
}

export function setGuide(guide:T.Mesh,g:Passage){
  const p=guide.geometry.attributes.position;
  const half=gateHalfHeight(g);
  let i=0;
  function ribbon(x0:number,y0:number,x1:number,y1:number,w0:number,w1:number){
    p.setXYZ(i++,x0,y0-w0,0);
    p.setXYZ(i++,x0,y0+w0,0);
    p.setXYZ(i++,x1,y1+w1,0);
    p.setXYZ(i++,x1,y1-w1,0);
  }
  const bank=g.maneuver==='left'||g.maneuver==='right';
  // Gate-local +Z points down the course, so +X is the pilot's left.
  // Aim for 35 degrees in world space, within the bank bonus window.
  // Shorten the guides in low gates instead of flattening the bank.
  const slope=(g.maneuver==='left'?-1:1)*.7*g.radius/half;
  const reach=Math.min(.8,.78/Math.abs(slope));
  const up=g.maneuver==='climb'?1:-1;
  for(const side of [-1,1]){
    if(bank){
      for(const [a,b] of [[.26,.7],[.78,1]]){
        const x0=side*a*reach,x1=side*b*reach;
        ribbon(x0,x0*slope,x1,x1*slope,.078,.057);
      }
    }else{
      const x=side*.56;
      for(const d of [-1,1])ribbon(x,.23*up,x+d*.17,-.16*up,.1,.075);
    }
  }
  p.needsUpdate=true;
  guide.geometry.computeBoundingSphere();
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
  private wash?:ReturnType<typeof archWater>;
  private spray?:ReturnType<typeof archSpray>;
  private readonly canyon:boolean;
  readonly obstacles:ArchContacts[]=[];

  constructor(mode:FieldMode,gates:Passage[],zone:number,band:number){
    this.gates=gates;
    this.canyon=mode==='canyon';
    this.group.name='Forces of Nature · '+mode;
    if(mode==='search')this.buildRaft();
    if(mode==='cargo'){
      this.docks=freightPier();
      orient(this.docks.relief,gates[1]);
      this.group.add(this.docks.group,this.docks.relief);
    }
    if(mode==='emergency')this.buildLane(gates[0],zone);
    if(mode==='canyon' || mode==='hurricane'){
      if(this.canyon && gates.some(g=>!g.maneuver)){
        const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.95});
        dressCave(material);
        const arches:Passage[]=[],rocks:T.BufferGeometry[]=[];
        gates.forEach((g,i)=>{
          if(g.maneuver)return;
          const rock=new T.Mesh(arch(g,i),material);
          this.obstacles.push(new ArchContacts(g,rock.geometry));
          rock.name='Basalt arch '+(i+1);
          orient(rock,g);
          this.group.add(rock);
          attachArchCrown(rock,g);
          arches.push(g);
          rocks.push(rock.geometry);
        });
        this.wash=archWater(arches,rocks);
        this.spray=archSpray(arches,rocks);
        this.group.add(this.wash,this.spray.points);
      }
      for(const root of [this.marker,this.preview]){
        const material=light(root===this.marker?0xffbd36:0x8ef7ed);
        const buffer:number[]=[];
        // A dashed ellipse traces the inside of the stone. Storm stations
        // use horizontal sampling bands and a vertical centre cross instead.
        for(let i=0;i<48;i++){
          const a=i*tau/48,b=a+.72*tau/48;
          if(mode==='canyon'){
            buffer.push(Math.cos(a)*.66,Math.sin(a)*.73,0,Math.cos(b)*.66,Math.sin(b)*.73,0);
          }else{
            for(const y of [-1,1])buffer.push(Math.cos(a),y,Math.sin(a),Math.cos(b),y,Math.sin(b));
          }
        }
        const geom=new T.BufferGeometry();
        geom.setAttribute('position',new T.Float32BufferAttribute(buffer,3));
        const outline=new T.LineBasicMaterial({color:material.color,toneMapped:false});
        if(this.canyon)outline.fog=material.fog=false;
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
        if(this.canyon)root.add(guideMesh(material.color));
        root.scale.y=mode==='hurricane'?band:0;
        this.group.add(root);
      }
      if(this.canyon)this.pass(0,0);
    }
  }

  inOpening(g:Passage,dx:number,y:number){
    return inCanyonGate(g,this.gates.indexOf(g),dx,y);
  }

  waves(time:number,seaState:number,windX=0,windZ=0,daylight=1){
    if(this.wash)updateArchWater(this.wash,time,seaState,daylight);
    this.spray?.update(time,seaState,windX,windZ,daylight);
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
        if(this.canyon){
          const guide=root.children[3] as T.Mesh;
          guide.visible=!!g.maneuver;
          root.children[1].visible=root.children[2].visible=!guide.visible;
          root.scale.y=guide.visible?gateHalfHeight(g):g.y;
          if(guide.visible)setGuide(guide,g);
          // Trace the full open window with rounded corners. Rebuild both
          // halves when switching back to a roof with uneven clearance.
          const line=(root.children[0] as T.LineSegments).geometry;
          const p=line.getAttribute('position');
          const gate=this.gates.indexOf(g);
          for(let j=0;j<p.count;j++){
            const angle=(Math.floor(j/2)+(j%2)*.72)*tau/48;
            const x=Math.cos(angle),y=Math.sin(angle);
            if(guide.visible){
              const r=(x**6+y**6)**(-1/6);
              p.setXY(j,x*r,y*r);
            }else{
              const upper=(stoneAt(g,.66*x*g.radius,gate)-7)/g.y-1;
              p.setXY(j,.66*x,Math.min(.73*y,upper));
            }
          }
          p.needsUpdate=true;
          line.computeBoundingSphere();
        }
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

  buoys(t:number,waveAt?:WaveAt){
    this.floats.forEach((buoy,i)=>{
      const p=buoy.position;
      p.y=.4+(waveAt?surface(this.gates[0],p.x,p.z,waveAt):Math.sin(t*1.22+i)*.58);
      buoy.rotation.z=Math.cos(t*1.44+i)*.11;
    });
  }

  cargo(t:number,second:boolean,priority:boolean,waveAt?:WaveAt){
    const docks=this.docks!;
    const destination=this.gates[second?2:0];
    orient(docks.group,destination);
    docks.relief.visible=priority;
    for(const pier of [docks.group,docks.relief]){
      if(!pier.visible)continue;
      const deck=pier.children[0],g=pier===docks.group?destination:this.gates[1];
      const {x,z}=deck.position;
      if(waveAt){
        deck.position.y=.5+surface(g,x,z,waveAt);
        // Average the slope across the deck's beam and length so the
        // entire structure rides long swells without chasing short chop.
        deck.rotation.z=Math.atan2(surface(g,x+5,z,waveAt)-surface(g,x-5,z,waveAt),10);
        deck.rotation.x=Math.atan2(surface(g,x,z-11,waveAt)-surface(g,x,z+11,waveAt),22);
      }else{
        deck.position.y=.5+.55*Math.sin(1.55*t);
        deck.rotation.set(0,0,.038*Math.cos(t*1.44));
      }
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

  raft(q:Fix,t:number,found:boolean,waveAt?:WaveAt){
    this.boat.position.set(q.x,q.y,q.z);
    // Sample across the footprint. Yaw remains independent of the swell.
    const pitch=waveAt?Math.atan2(waveAt(q.x,q.z-2)-waveAt(q.x,q.z+2),4):0;
    const roll=waveAt?Math.atan2(waveAt(q.x+2,q.z)-waveAt(q.x-2,q.z),4):.07*Math.sin(2*t);
    this.boat.rotation.set(pitch,.13*t,roll,'ZXY');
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
      this.tmp.position.set(q.x+f*13+Math.sin(6*f+t)*f*3,2+(1-f)*q.y+f*(found?47:height),q.z+f*6);
      this.tmp.scale.set(size,size*1.5,size);
      this.tmp.updateMatrix();
      smoke.setMatrixAt(i,this.tmp.matrix);
    }
    smoke.instanceMatrix.needsUpdate=true;
  }

  dispose(){
    this.group.removeFromParent();
    this.wash?.material.map?.dispose();
    this.wash=undefined;
    this.spray=undefined;
    const assets=new Set<T.BufferGeometry|T.Material>();
    this.group.traverse(o=>{
      if(o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points){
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
