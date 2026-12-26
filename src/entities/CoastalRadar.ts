import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type Point=[number,number,number];
const steel=0x414749, red=0xb83626, white=0xe1dece, concrete=0x928e7f, coal=0x232421;

// Bake the station by moving assembly, keeping a single vertex-colour draw per pivot.
class Assembly {
  private pieces:T.BufferGeometry[]=[];
  part(g:T.BufferGeometry,p:Point,tint:number){
    g.translate(...p);
    g.deleteAttribute('uv');
    const colors=new Float32Array(g.attributes.position.count*3);
    const color=new T.Color(tint);
    for(let i=0;i<colors.length;i+=3)color.toArray(colors,i);
    g.setAttribute('color',new T.BufferAttribute(colors,3));
    this.pieces.push(g.index?g.toNonIndexed():g);
  }
  box(p:Point,size:Point,tint:number,yaw=0){
    this.part(new T.BoxGeometry(...size).rotateY(yaw),p,tint);
  }
  bar(a:Point,b:Point,r:number,tint:number,n=5){
    const start=new T.Vector3(...a), delta=new T.Vector3(...b).sub(start);
    const cylinder=new T.CylinderGeometry(r,r,delta.length(),n);
    cylinder.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()));
    this.part(cylinder,start.lerp(new T.Vector3(...b),.5).toArray(),tint);
  }
  bake(parent:T.Object3D){
    const mesh=new T.Mesh(mergeGeometries(this.pieces),new T.MeshStandardMaterial({vertexColors:true,roughness:.8}));
    mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
}

export class CoastalRadar {
  private readonly mast:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  private readonly array:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
  private readonly beacon=new T.Mesh(new T.SphereGeometry(.36,8,6),new T.MeshBasicMaterial({color:0xff3521,toneMapped:false}));
  private readonly wreckage:T.Mesh;
  private readonly gun?:{mount:T.Mesh,barrels:T.Mesh};
  private time=0;
  private collapse=0;

  constructor(scene:T.Object3D,position:T.Vector3,coastalStrike=false){
    const base=new T.Group();
    base.position.copy(position);
    scene.add(base);

    const site=new Assembly();
    const debris=new Assembly();
    if(coastalStrike)this.gun=this.gunPit(base,site,debris);
    // Deep retaining wall for uneven coastal terrain.
    site.part(new T.CylinderGeometry(17,23,12,16),[0,-6,0],0x464942);
    for(let i=0;i<30;i++){
      const a=i*Math.PI/15;
      const rock=new T.DodecahedronGeometry(1).scale(2.9,2.5+(i%4)*.55,3.2)
        .rotateZ(.22*Math.sin(i)).rotateY(a);
      site.part(rock,[18.8*Math.cos(a),-4,18.8*Math.sin(a)],[0x5e6154,0x777462,0x52554e][i%3]);
    }
    site.bar([0,-.65,0],[0,.06,0],17.3,0x74746a,16);
    site.box([0,-2.72,24],[5,.66,14],0x80654c);
    for(const side of [-1,1])for(let j=0;j<5;j++){
      const z=17+j*3.35;
      site.bar([side*2.3,-12,z],[side*2.3,-1.6,z],.29,0x4f4033);
      site.bar([side*2.3,-1.9,z],[side*2.3,-1.58,z],.3,white);
    }
    for(let j=0;j<9;j++)site.box([0,-.18-j*.3,16+j*.6],[3.5,.4,.74],concrete);
    site.bar([0,-12,0],[0,.8,0],12,0x69685e,16);
    site.bar([0,.8,0],[0,1.1,0],12.3,concrete,16);
    site.box([0,2.7,7.2],[10,3.2,5.3],0x787766);
    site.box([0,4.45,7.2],[10.8,.55,6],0x555747);
    site.box([-2.9,2.32,9.89],[1.7,2.44,.14],steel);
    for(const side of [-1,1]){
      site.box([side*5.05,3.25,7.2],[.12,.55,3.8],coal);
      site.box([side*4.6,2.65,9.9],[.66,3.1,.56],concrete);
      site.bar([side*3.8,4.7,7],[side*3.8,5.6,7],.33,coal);
    }
    site.box([1.4,3.2,9.88],[4.6,.59,.16],coal);
    for(let i=0;i<5;i++)site.box([-.6+i,3.2,9.98],[.77,.31,.06],0xe3af56);
    for(let i=0;i<36;i++)for(let row=0;row<2;row++){
      const a=(i+row*.5)*Math.PI/27;
      const sack=new T.SphereGeometry(1,6,4).scale(.47,.29,.74).rotateY(a);

      // Low earthen revetment around the exposed side.
      site.part(sack,[10.9*Math.cos(a),1.32+row*.39,-10.9*Math.sin(a)],
        [0x978262,0xb3a27b,0x998e71][(i+row)%3]);
    }
    site.bake(base);

    const tower=new Assembly();
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
    const foot=(i:number,k:number):Point=>{
      const r=3.4-.34*k;
      return [corners[i%4][0]*r,1.1+4*k,corners[i%4][1]*r];
    };
    for(let i=0;i<4;i++){
      tower.box(foot(i,0),[1.5,1.6,1.5],concrete);
      for(let k=0;k<6;k++){
        const tint=k%2?red:white;
        tower.bar(foot(i,k),foot(i,k+1),.21,tint);
        tower.bar(foot(i,k+1),foot(i+1,k+1),.14,tint);
        tower.bar(foot(i,k),foot(i+1,k+1),.097,tint);
        tower.bar(foot(i+1,k),foot(i,k+1),.097,tint);
      }
    }
    for(const x of [-.4,.4])tower.bar([x,1,1],[x,25,1],.08,steel);
    for(let i=0;i<39;i++)tower.bar([-.4,1+i*.62,1],[.4,1+i*.62,1],.055,steel);
    tower.box([0,25,0],[5,.44,5],steel);
    tower.bar([0,25,0],[0,27,0],.84,white,12);
    tower.bar([0,26,0],[0,26.7,0],.89,red,12);
    this.mast=tower.bake(base);

    // Broadside steel reflector with bowed horizontal ribs and paired feeds.
    const reflector=new Assembly();
    reflector.bar([0,-2.4,0],[0,2.8,0],.23,steel);
    for(let i=-9;i<=9;i++){
      const x=i*.65,z=x*x*.038;
      reflector.bar([x,-1.9,z],[x,1.9,z],.074,steel);
      if(i%3===0)reflector.bar([x,-1.8,z],[0,0,-1],.1,steel);
    }
    for(const y of [-1.9,-.9,0,.9,1.9]){
      for(let i=-3;i<3;i++){
        const x=i*1.95,b=x+1.95;
        reflector.bar([x,y,x*x*.038],[b,y,b*b*.038],.118,y===0?white:steel);
      }
    }
    for(const s of [-1,1]){
      reflector.bar([s*4,-1.8,.6],[0,0,3.5],.09,steel);
      reflector.bar([s*4,1.8,.6],[0,0,3.5],.09,steel);
      reflector.box([s*.48,0,3.5],[.94,.26,.3],white);
    }
    this.array=reflector.bake(this.mast);
    this.array.position.y=29;
    this.beacon.position.y=2.84;
    this.array.add(this.beacon);

    for(let i=0;i<18;i++){
      const a=i*2.4,r=2+i%6;
      debris.box([Math.cos(a)*r,1.3+(i%3)*.24,Math.sin(a)*r-1],[.56,.6,2+i%3],i%2?coal:steel,a);
    }
    this.wreckage=debris.bake(base);
    this.wreckage.visible=false;
  }

  private gunPit(base:T.Group,site:Assembly,debris:Assembly){
    // Concrete pit with an exposed loading gap towards the dock.
    const olive=0x59614c, edge=0x88927e, yellow=0xe0a73d;
    site.part(new T.CylinderGeometry(4.6,5.2,2.5,12),[10,1.25,0],0x575949);
    site.bar([10,2.5,0],[10,2.82,0],4.75,concrete,12);
    site.bar([10,2.82,0],[10,2.9,0],3.6,steel,16);
    site.bar([10,2.9,0],[10,3.55,0],2.1,coal,12);
    for(let i=1;i<12;i++){
      const a=i*Math.PI/6,x=10+4.32*Math.sin(a),z=4.32*Math.cos(a);
      site.box([x,3.28,z],[2.2,1,.65],concrete,a);
      site.box([x,3.84,z],[2.24,.16,.72],i===1||i===11?yellow:0xb1a995,a);
    }
    for(let i=0;i<5;i++)site.box([10,2.6-i*.54,4.5+i*.5],[1.75,.56,.53],concrete);

    // Central trunnion on the referee's firing ray, 6 m above the site datum.
    const carriage=new Assembly(),guns=new Assembly();
    carriage.bar([0,-2.5,0],[0,-2,0],2.38,olive,16);
    carriage.box([0,-1.65,0],[3.75,.7,2.7],olive);
    for(const side of [-1,1]){
      const x=side*.76;
      carriage.box([side*1.45,-.65,0],[.42,2.72,2.8],olive);
      carriage.box([side*1.45,.72,0],[.52,.1,2.9],edge);
      carriage.bar([side*1.65,0,0],[side*1.85,0,0],.54,steel,10);
      carriage.bar([side*1.85,0,0],[side*1.92,0,0],.25,edge,8);
      carriage.box([side*1.99,-.85,1.28],[1.47,3.6,.28],olive,side*.24);
      carriage.box([side*1.99,.97,1.28],[1.49,.1,.32],edge,side*.24);
      carriage.box([side*1.99,.56,1.45],[.84,.16,.08],coal,side*.24);
      guns.box([x,0,-.57],[.83,.96,2.2],steel);
      guns.bar([x,0,0],[x,0,2.35],.34,0x353833,10);
      guns.bar([x,0,2.35],[x,0,5.3],.22,steel,10);
      guns.bar([x,0,4.64],[x,0,4.84],.234,yellow,10);
      guns.bar([x,0,5.08],[x,0,5.72],.33,coal,10);
      guns.bar([x,0,5.71],[x,0,5.75],.22,0x090b09,10);
      guns.bar([x,-.48,.32],[x,-.48,2.82],.135,edge,8);
    }
    const mount=carriage.bake(base),barrels=guns.bake(mount);
    mount.name='Coastal gun mount';
    barrels.name='Twin barrels';
    mount.position.set(10,6,0);
    barrels.rotation.x=-.3;

    // Burnt rim and scattered shield plates share the collapsed mast draw.
    debris.part(new T.CylinderGeometry(4,3.25,.48,14),[10,3.71,0],0x302b25);
    debris.bar([10,3.95,0],[10,3.98,0],2.84,0x161512,14);
    for(let i=0;i<9;i++){
      const a=i*2.4,r=1+i%3;
      debris.part(new T.BoxGeometry(1,.27,1.8).rotateX(.35+i*.16).rotateY(a),
        [10+r*Math.sin(a),4.03,r*Math.cos(a)],i%2?coal:0x534a3e);
    }
    debris.bar([10,4.22,0],[14,4.37,-3],.23,coal,8);
    return {mount,barrels};
  }

  sync(dt:number,hp:number,target?:{x:number,y:number,z:number}){
    this.time+=dt;
    this.beacon.visible=hp>0 && this.time%1.45<.28;
    if(this.gun){
      const {mount,barrels}=this.gun;
      mount.visible=hp>0;
      if(hp>0 && target){
        const base=mount.parent!.position;
        const dx=target.x-base.x-10,dz=target.z-base.z;
        mount.rotation.y=Math.atan2(dx,dz);
        barrels.rotation.x=-Math.max(0,Math.atan2(target.y-base.y-6,Math.hypot(dx,dz)));
      }
    }
    if(hp>0){
      this.array.rotation.y+=dt*(hp<40?.45:1.08);
      return;
    }
    if(this.collapse>=1)return;
    this.collapse=Math.min(1,this.collapse+dt*.8);
    const t=this.collapse*this.collapse;
    this.mast.rotation.x=-.28*t;
    this.mast.scale.y=1-.87*t;
    this.mast.position.z=-4*t;
    this.array.rotation.z=-.65*t;
    this.mast.material.color.setScalar(1-.9*t);
    this.array.material.color.copy(this.mast.material.color);
    this.wreckage.visible=t>.45;
  }
}
