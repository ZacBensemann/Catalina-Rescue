// Equal 1.3 km legs over the southern approaches keep all three centres
// clear of terrain, including the taller northern ridges of Storm Reach.
const sites=[[0,0],[650,1126],[-650,1126]];
// Keep the complete 800 m orbit over water along each highland channel.
const fjordSites=[[0,0],[0,-1300],[0,1300]];
const riftSites=[[0,0],[-1300,0],[1300,0]];
const route=Symbol('control route');
const sectorMs=30000;

function setSector(zone,index){
  const path=zone[route]??sites;
  zone.sector=index+1;
  [zone.x,zone.z]=path[index];
  [zone.nextX,zone.nextZ]=path[(index+1)%path.length];
  zone.remaining=sectorMs/1000;
}

// Pacific arenas spawn opposing flights on a 460 m ring about origin.
export function createControl(map,rotating=false){
  const zone={x:0,z:0,radius:800,ceiling:1500,red:0,blue:0,goal:60,status:'open'};
  if(rotating===true){
    zone.rotating=true;
    if(map==='fjord')zone[route]=fjordSites;
    if(map==='rift')zone[route]=riftSites;
    setSector(zone,0);
  }
  return zone;
}

// The arena clock filters stale poses and spawn protection before this step.
// One clock per team, regardless of how many aircraft are in the cylinder.
export function advanceControl(zone,rows,dtSeconds,elapsedSeconds=dtSeconds){
  if(zone.red>=zone.goal)return 'red';
  if(zone.blue>=zone.goal)return 'blue';
  if(!zone.rotating)return score(zone,rows,dtSeconds);

  // Rotate on the round clock. After a delayed tick only the most recent
  // simulation interval has valid occupancy, so skip the gap without scoring.
  let ms=Number.isFinite(dtSeconds)?Math.max(0,Math.round(dtSeconds*1000)):0;
  const gap=Number.isFinite(elapsedSeconds)?Math.max(0,Math.round(elapsedSeconds*1000)-ms):0;
  if(gap){
    const offset=sectorMs-Math.round(zone.remaining*1000)+gap;
    setSector(zone,(zone.sector-1+Math.floor(offset/sectorMs))%sites.length);
    zone.remaining=(sectorMs-offset%sectorMs)/1000;
  }
  while(ms>0){
    const left=Math.round(zone.remaining*1000);
    const slice=Math.min(ms,left);
    const winner=score(zone,rows,slice/1000);
    zone.remaining=(left-slice)/1000;
    if(winner)return winner;
    if(slice<left)return;
    setSector(zone,zone.sector%sites.length);
    ms-=slice;
  }
  // An exact boundary should display the new occupants immediately.
  return score(zone,rows,0);
}

function score(zone,rows,dtSeconds){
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
