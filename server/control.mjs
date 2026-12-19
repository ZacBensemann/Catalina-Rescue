// All four Pacific arenas spawn opposing flights on a 460 m ring about origin.
export function createControl(_map){
  return {x:0,z:0,radius:800,ceiling:1500,red:0,blue:0,goal:60,status:'open'};
}

// The arena clock filters stale poses and spawn protection before this step.
// One clock per team, regardless of how many aircraft are in the cylinder.
export function advanceControl(zone,rows,dtSeconds){
  if(zone.red>=zone.goal)return 'red';
  if(zone.blue>=zone.goal)return 'blue';
  let holder='open';
  for(const row of rows){
    if(!(row.hp>0) || row.bailed || !row.pose)continue;
    const {team,pose:[x,y,z]}=row;
    if(team!=='red' && team!=='blue')continue;
    if(!(y>=10 && y<=zone.ceiling && (x-zone.x)**2+(z-zone.z)**2<=zone.radius**2))continue;
    if(holder!=='open' && holder!==team){
      zone.status='contested';
      return;
    }
    holder=team;
  }
  zone.status=holder;
  if(holder==='open' || !Number.isFinite(dtSeconds) || dtSeconds<=0)return;
  // Use the millisecond resolution of tickArena without accumulating float drift.
  zone[holder]=Math.min(zone.goal,Math.round((zone[holder]+dtSeconds)*1000)/1000);
  if(zone[holder]>=zone.goal)return holder;
}
