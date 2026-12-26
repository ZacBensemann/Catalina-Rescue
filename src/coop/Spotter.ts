type Point={x:number,y:number,z:number};
type Contact={position:Point,label:string};
const reach=3000;
const cone=Math.cos(6*Math.PI/180);
const finite=(v:number)=>Number.isFinite(v)?v:0;

/** Use a world-space ray so zoom and aspect ratio do not change the pick.
 * Copy the position: a radio call marks where the contact was spotted. */
export function pickSpot(contacts:readonly Contact[],origin:Point,direction:Point):Contact {
  const x=finite(origin.x),y=finite(origin.y),z=finite(origin.z);
  const length=Math.hypot(direction.x,direction.y,direction.z);
  if(!(length>0 && Number.isFinite(length)) || x!==origin.x || y!==origin.y || z!==origin.z){
    return {label:'Sector',position:{x,y:Math.max(0,y),z:z-1000}};
  }
  const dx=direction.x/length,dy=direction.y/length,dz=direction.z/length;
  let best:Contact|undefined,alignment=cone,range=Infinity;
  for(const contact of contacts){
    const p=contact.position;
    const a=p.x-x,b=p.y-y,c=p.z-z;
    const distance=Math.hypot(a,b,c);
    if(!(distance>=1 && distance<=reach))continue;
    const cosine=(a*dx+b*dy+c*dz)/distance;
    if(cosine<cone)continue;
    if(!best || cosine>alignment+1e-10 || (Math.abs(cosine-alignment)<=1e-10 && distance<range)){
      best=contact;
      alignment=cosine;
      range=distance;
    }
  }
  if(best){
    const p=best.position;
    return {label:best.label,position:{x:p.x,y:p.y,z:p.z}};
  }
  const sea=dy<0?-y/dy:Infinity;
  if(sea>=1 && sea<=reach)return {label:'Sector',position:{x:x+sea*dx,y:0,z:z+sea*dz}};
  return {label:'Sector',position:{x:x+1000*dx,y:Math.max(0,y+1000*dy),z:z+1000*dz}};
}

/** Project along the bearing to the edge of the safe HUD rectangle. A
 * perspective projection reverses both axes behind the camera. */
export function projectSpot(x:number,y:number,inFront:boolean):{x:number,y:number}{
  if(!Number.isFinite(x) || !Number.isFinite(y))return {x:.5,y:inFront ? .5 : .86};
  const dx=x-.5,dy=y-.5;
  const scale=Math.min(.42/Math.abs(dx),.36/Math.abs(dy));
  if(inFront && scale>=1)return {x,y};
  if(scale>1e9)return {x:.5,y:.86};
  const sign=inFront?1:-1;
  return {
    x:Math.max(.08,Math.min(.92,.5+sign*dx*scale)),
    y:Math.max(.14,Math.min(.86,.5+sign*dy*scale))
  };
}
