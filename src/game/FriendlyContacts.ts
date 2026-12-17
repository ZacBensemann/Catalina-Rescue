import {Matrix4,Quaternion,Vector3} from 'three';
import {OBB} from 'three/examples/jsm/math/OBB.js';

type Pose = {position:Vector3,quaternion:Quaternion};
type Track = Pose & {previous:Vector3,rotation:Quaternion,frame:number};
const parts = [
  // Centre and half extents of hull, parasol wing, tailplane and fin.
  [0,0,0, 1.25,1.25,9.1], [0,3,-1, 13.7,.23,1.55],
  [0,2,8, 4.6,.2,1.1], [0,2,8, .25,2,1.1]
];
const boxes=()=>parts.map(([, , ,x,y,z])=>new OBB(new Vector3(),new Vector3(x,y,z)));

// One owner per sortie. Keep the narrow phase off the normal formation flight path.
export class FriendlyContacts {
  private tracks=new Map<string,Track>();
  private touching=new Set<string>();
  private frame=0;
  private a=boxes();
  private b=boxes();
  private matrix=new Matrix4();
  private q=new Quaternion();
  private p=new Vector3();

  record(id:string,pose:Pose){
    let t=this.tracks.get(id);
    if(!t){
      t={position:pose.position.clone(),quaternion:pose.quaternion.clone(),
        previous:new Vector3(),rotation:new Quaternion(),frame:this.frame};
      this.tracks.set(id,t);
    }
    t.previous.copy(t.position);
    t.rotation.copy(t.quaternion);
    t.position.copy(pose.position);
    t.quaternion.copy(pose.quaternion);
    t.frame=this.frame;
    // A relay correction or respawn must not hit everything along its path.
    if(t.position.distanceToSquared(t.previous)>400){
      t.previous.copy(t.position);
      t.rotation.copy(t.quaternion);
    }
  }

  private place(out:OBB[],t:Track,u:number){
    this.q.slerpQuaternions(t.rotation,t.quaternion,u);
    this.matrix.makeRotationFromQuaternion(this.q);
    this.p.lerpVectors(t.previous,t.position,u);
    for(let i=0;i<out.length;i++){
      out[i].center.fromArray(parts[i]).applyQuaternion(this.q).add(this.p);
      out[i].rotation.setFromMatrix4(this.matrix);
    }
  }

  private overlaps(a:Track,b:Track){
    const travel=a.position.distanceTo(a.previous)+b.position.distanceTo(b.previous);
    if(a.position.distanceToSquared(b.position)>(30+travel)**2)return false;
    const arc=14*(a.rotation.angleTo(a.quaternion)+b.rotation.angleTo(b.quaternion));
    const steps=Math.min(96,Math.max(1,Math.ceil((travel+arc)/.4)));
    for(let i=1;i<=steps;i++){
      this.place(this.a,a,i/steps);
      this.place(this.b,b,i/steps);
      for(const x of this.a)for(const y of this.b)if(x.intersectsOBB(y))return true;
    }
    return false;
  }

  resolve(hit:(id:string)=>void){
    for(const [id,t] of this.tracks)if(t.frame!==this.frame)this.tracks.delete(id);
    this.frame++;
    const active=new Set<string>();
    for(const [i,a] of this.tracks)for(const [j,b] of this.tracks){
      if(i>=j || !this.overlaps(a,b))continue;
      const key=i+'|'+j;
      active.add(key);
      if(!this.touching.has(key)){hit(i); hit(j);}
    }
    this.touching=active;
  }
}
