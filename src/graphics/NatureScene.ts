import * as T from 'three';
import {buildEvacPassengers} from '../entities/EvacPassengers.ts';
import type {FieldMode,Fix,Passage} from '../game/NatureRoutes.ts';
import {ArchContacts} from '../game/NatureContacts.ts';
import {freightPier} from './FreightDepot.ts';
import {arch, stoneAt} from './NatureArch.ts';
import {archWater} from './ArchWater.ts';
import {dressCave} from './CaveSurface.ts';
export {arch};

const tau=2*Math.PI;
const light=(color:number)=>new T.MeshBasicMaterial({color,toneMapped:false});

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
  private wash?:ReturnType<typeof archWater>;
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
        const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.95});
        if(gates.length)dressCave(material);
        const rocks=gates.map((g,i)=>{
          const rock=new T.Mesh(arch(g,i),material);
          this.obstacles.push(new ArchContacts(g,rock.geometry));
          rock.name='Basalt arch '+(i+1);
          orient(rock,g);
          this.group.add(rock);
          return rock.geometry;
        });
        if(rocks.length){
          this.wash=archWater(gates,rocks);
          this.group.add(this.wash);
        }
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
    return y<stoneAt(g,dx,this.gates.indexOf(g));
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
        if(this.obstacles.length){
          root.scale.y=g.y;
          // Fit the dashed upper arc beneath this gate's uneven ceiling.
          const line=(root.children[0] as T.LineSegments).geometry;
          const p=line.getAttribute('position');
          const gate=this.gates.indexOf(g);
          for(let j=0;j<p.count/2;j++){
            const x=p.getX(j)*g.radius;
            const angle=(Math.floor(j/2)+(j%2)*.72)*tau/48;
            p.setY(j,Math.min(.73*Math.sin(angle),(stoneAt(g,x,gate)-7)/g.y-1));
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
    this.wash?.material.map?.dispose();
    this.wash=undefined;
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
