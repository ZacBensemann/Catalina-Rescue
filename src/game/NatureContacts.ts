import {Quaternion,Ray,Vector3,type BufferGeometry} from 'three';
import type {Fix,Passage} from './NatureRoutes.ts';

// The Catalina's high wing, tip floats, keel, nose and tail. Probe positions
// follow AirframeContacts, extended to the outside faces of the two floats.
const probes=[
  ...Array.from({length:21},(_,i)=>new Vector3((i-10)*1.32,3.15,-1)),
  ...[-1,1].flatMap(side=>[new Vector3(side*13.5,3.16,-1.1),
    new Vector3(side*12,3.3,-2.35),new Vector3(side*12,3.3,.25),
    new Vector3(side*5,2,8)]),
  ...Array.from({length:9},(_,i)=>new Vector3(0,-1.65,-i)),
  ...Array.from({length:9},(_,i)=>new Vector3(0,0,i+1)),
  new Vector3(0,5,9),new Vector3(0,1,-8)
];
const reach=16; // all airframe probes stay inside this sphere at any bank

/** Index each local arch by horizontal strip, including the tree canopies.
 * Nothing is allocated per frame and most frames reject all arches by depth. */
export class ArchContacts{
  private readonly bins:number[][];
  private readonly min:Vector3;
  private readonly max:Vector3;
  private readonly gate:Passage;
  private readonly geometry:BufferGeometry;
  private readonly a=new Vector3();
  private readonly b=new Vector3();
  private readonly c=new Vector3();
  private readonly result=new Vector3();
  private readonly ray=new Ray();
  private readonly previous=new Vector3();
  private readonly next=new Vector3();

  constructor(gate:Passage,geometry:BufferGeometry){
    this.gate=gate;
    this.geometry=geometry;
    // Long tunnels and high cliffs vary in depth and span, including trees.
    // Derive broad-phase bounds from the same vertices the pilot sees.
    geometry.computeBoundingBox();
    const {min,max}=geometry.boundingBox!;
    this.min=min;
    this.max=max;
    this.bins=Array.from({length:1+Math.floor((max.x-min.x)/16)},()=>[]);
    const idx=geometry.index!,pos=geometry.attributes.position;
    for(let t=0;t<idx.count;t+=3){
      const a=pos.getX(idx.getX(t)),b=pos.getX(idx.getX(t+1)),c=pos.getX(idx.getX(t+2));
      const last=this.slot(Math.max(a,b,c));
      for(let i=this.slot(Math.min(a,b,c));i<=last;i++)this.bins[i].push(t);
    }
  }

  private slot(x:number){
    return Math.max(0,Math.min(this.bins.length-1,Math.floor((x-this.min.x)/16)));
  }

  private local(out:Vector3,probe:Vector3,p:Fix,rotation:Quaternion){
    const g=this.gate;
    out.copy(probe).applyQuaternion(rotation);
    const x=p.x-g.x+out.x,z=p.z-g.z+out.z;
    out.set(x*g.nz-z*g.nx,p.y+out.y,x*g.nx+z*g.nz);
  }

  intersects(from:Fix,to:Fix,start:Quaternion,end:Quaternion){
    const g=this.gate;
    const h0=(from.x-g.x)*g.nx+(from.z-g.z)*g.nz;
    const h1=(to.x-g.x)*g.nx+(to.z-g.z)*g.nz;
    if(Math.min(h0,h1)>this.max.z+reach || Math.max(h0,h1)<this.min.z-reach ||
       Math.min(from.y,to.y)>this.max.y+reach || Math.max(from.y,to.y)<this.min.y-reach)return false;
    const idx=this.geometry.index!,pos=this.geometry.attributes.position;
    const a=this.previous,b=this.next,r=this.ray;
    for(const probe of probes){
      this.local(a,probe,from,start);
      this.local(b,probe,to,end);
      if(Math.min(a.x,b.x)>this.max.x || Math.max(a.x,b.x)<this.min.x)continue;
      r.origin.copy(a);
      r.direction.subVectors(b,a);
      const lengthSq=r.direction.lengthSq();
      if(lengthSq<1e-10)continue;
      r.direction.normalize();
      const last=this.slot(Math.max(a.x,b.x)),lo=Math.min(a.y,b.y),hi=Math.max(a.y,b.y);
      for(let i=this.slot(Math.min(a.x,b.x));i<=last;i++)for(const t of this.bins[i]){
        const j=idx.getX(t),k=idx.getX(t+1),l=idx.getX(t+2);
        const y=pos.getY(j),v=pos.getY(k),w=pos.getY(l);
        if(lo>Math.max(y,v,w)||hi<Math.min(y,v,w))continue;
        this.a.fromBufferAttribute(pos,j);
        this.b.fromBufferAttribute(pos,k);
        this.c.fromBufferAttribute(pos,l);
        if(r.intersectTriangle(this.a,this.b,this.c,false,this.result) &&
          this.result.distanceToSquared(a)<=lengthSq+1e-8)return true;
      }
    }
    return false;
  }
}
