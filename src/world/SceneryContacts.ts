import {gullHeight, mitchellProbes, mustangProbes, zeroProbes} from '../physics/AirframeContacts.ts';
import { Quaternion, Vector3 } from 'three';

type Obstacle = {
  centre: Vector3;
  half: Vector3;
  inverse: Quaternion;
  label: string;
};

const axes = ['x','y','z'] as const;
const bucket = (metres: number) => Math.floor(metres / 64);
const key = (x:number,z:number) => x * 4096 + z;

// Sweep short sections of the wing and fuselage between simulation steps.
// Transform into each object's own frame so rotated hangars have real gaps.
export class SceneryContacts {
  private cells = new Map<number, Obstacle[]>();
  private before = new Vector3();
  private orientation = new Quaternion();
  private a = new Vector3();
  private b = new Vector3();
  private axis = new Vector3(0,1,0);

  add(label:string, centre:Vector3, width:number, height:number, depth:number, yaw=0) {
    const id = key(bucket(centre.x),bucket(centre.z));
    const list = this.cells.get(id) ?? [];
    list.push({label, centre: centre.clone(), half: new Vector3(width,height,depth).multiplyScalar(.5),
      inverse: new Quaternion().setFromAxisAngle(this.axis,-yaw)});
    this.cells.set(id,list);
  }

  begin(position:Vector3, rotation:Quaternion) {
    this.before.copy(position);
    this.orientation.copy(rotation);
  }

  check(position:Vector3, rotation:Quaternion, model:'cessna'|'spitfire'|'corsair'|'zero'|'mustang'|'mitchell'|'catalina') {
    const cx=bucket(position.x), cz=bucket(position.z);
    const pby=model==='catalina';
    const corsair=model==='corsair';
    const span=pby?15.8:corsair?6.25:model==='cessna'?5.5:5.62;
    const wingY=pby?2.9:model==='cessna'?.8:-.35;
    for(let x=cx-1;x<=cx+1;x++) for(let z=cz-1;z<=cz+1;z++){
      const items=this.cells.get(key(x,z));
      if(!items) continue;
      for(const obj of items) {
        if(obj.centre.distanceToSquared(position)>55*55) continue;
        if(model==='mitchell'||model==='zero'||model==='mustang'){
          for(const v of model==='mitchell'?mitchellProbes:model==='mustang'?mustangProbes:zeroProbes){
            if(this.hit(obj,position,rotation,v.x,v.y,v.z,v.x === 0 ? .65 : .43))return obj.label;
          }
          continue;
        }
        const n=Math.ceil(span/.95);
        for(let i=-n;i<=n;i++){
          const dx=span*i/n;
          if(this.hit(obj,position,rotation,dx,corsair?gullHeight(dx):wingY,corsair?-.4:0,.48))return obj.label;
        }
        for(let i=pby?-8:corsair?-4:-3;i<=(pby?10:corsair?6:4);i++){
          if(this.hit(obj,position,rotation,0,0,i,pby?1.15:.64))return obj.label;
        }
      }
    }
    return '';
  }

  // The jumper has a narrow upright body, without the aircraft wing probes.
  jumper(position:Vector3){
    const cx=bucket(position.x),cz=bucket(position.z);
    for(let x=cx-1;x<=cx+1;x++)for(let z=cz-1;z<=cz+1;z++){
      const items=this.cells.get(key(x,z));
      if(!items)continue;
      for(const o of items){
        const p=this.a.copy(position).sub(o.centre).applyQuaternion(o.inverse);
        if(Math.abs(p.x)<o.half.x+.35 && Math.abs(p.z)<o.half.z+.35 &&
           p.y<o.half.y && p.y+1.8>-o.half.y)return o.label;
      }
    }
    return '';
  }

  private hit(o:Obstacle, p:Vector3, q:Quaternion, x:number,y:number,z:number,r:number) {
    const a=this.a.set(x,y,z).applyQuaternion(this.orientation).add(this.before).sub(o.centre).applyQuaternion(o.inverse);
    const delta=this.b.set(x,y,z).applyQuaternion(q).add(p).sub(o.centre).applyQuaternion(o.inverse).sub(a);
    let enter=0,exit=1;
    for(const axis of axes){
      const h=o.half[axis]+r,v=delta[axis],s=a[axis];
      if(Math.abs(v)<1e-8){
        if(Math.abs(s)>h)return false;
        continue;
      }
      const near=(-h-s)/v,far=(h-s)/v;
      enter=Math.max(enter,Math.min(near,far));
      exit=Math.min(exit,Math.max(near,far));
      if(enter>exit)return false;
    }
    return true;
  }
}
