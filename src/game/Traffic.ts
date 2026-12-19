type Aircraft={id:string,hp:number,team?:string,pose:number[]|null};

// Compare relative flight paths over the next 2.8 seconds. Use the same
// relay sample for both planes so local interpolation can't shift the pass.
export function collisionWarning(own:Aircraft|undefined,rows:readonly Aircraft[]):string {
  if(!own?.pose || own.hp<=0)return '';
  const p=own.pose;
  for(const other of rows){
    if(other.id===own.id || other.hp<=0 || !other.pose || (own.team && own.team===other.team))continue;
    const q=other.pose;
    const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2];
    const u=q[7]-p[7],v=q[8]-p[8],w=q[9]-p[9];
    const closing=-(x*u+y*v+z*w);
    if(closing<=0)continue;
    const t=Math.min(2.8,closing/(u*u+v*v+w*w));
    const dx=x+t*u,dy=y+t*v,dz=z+t*w;
    if(dx*dx+dy*dy+dz*dz<=30*30)return 'TRAFFIC / BREAK AWAY';
  }
  return '';
}
