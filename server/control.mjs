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
  delete zone.airfield;
  delete zone.claim;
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
  if(elapsedSeconds-dtSeconds>=.75)delete zone.claim;
  if(!zone.rotating)return score(zone,rows,dtSeconds);

  // Rotate on the round clock. After a delayed tick only the most recent
  // simulation interval has valid occupancy, so skip the gap without scoring.
  let ms=Number.isFinite(dtSeconds)?Math.max(0,Math.round(dtSeconds*1000)):0;
  const gap=Number.isFinite(elapsedSeconds)?Math.max(0,Math.round(elapsedSeconds*1000)-ms):0;
  if(gap){
    const offset=sectorMs-Math.round(zone.remaining*1000)+gap;
    if(offset>=sectorMs)setSector(zone,(zone.sector-1+Math.floor(offset/sectorMs))%sites.length);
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
      delete zone.claim;
      zone.status='contested';
      return;
    }
    holder=team;
  }
  // One six-second uninterrupted hold opens a forward airfield. Empty
  // airspace preserves ownership, but an enemy incursion blocks launches
  // immediately. Each moving sector has a fresh field.
  if(holder!==zone.status || holder==='open')delete zone.claim;
  zone.status=holder;
  if(holder==='open' || !Number.isFinite(dtSeconds) || dtSeconds<=0)return;
  if(zone.airfield!==holder){
    zone.claim=Math.min(6,Math.round(((zone.claim??0)+dtSeconds)*1000)/1000);
    if(zone.claim===6)zone.airfield=holder;
  }
  // Use the millisecond resolution of tickArena without accumulating float drift.
  zone[holder]=Math.min(zone.goal,Math.round((zone[holder]+dtSeconds)*1000)/1000);
  if(zone[holder]>=zone.goal)return holder;
}

// Choose an approach lane once per life on the referee, shared by bots,
// local pilots and online pilots. At 72 m/s neither lane reaches the
// scoring circle before the two-second protection window expires.
export function reinforcement(zone,row,rows,map){
  const forward=zone.airfield===row.team && (zone.status===row.team || zone.status==='open');
  const radius=zone.radius+(forward?180:550);
  // The most distant channel approach lies at 2650 m radial distance.
  // The highland ceiling there is 633 m. Storm Reach peaks below 610 m.
  const altitude=map==='fjord'||map==='rift'||map==='reach'?790:550;
  let best,clearance=-1;
  // Give simultaneous arrivals different lanes. Look ahead through shield
  // expiry to avoid placing a replacement in the path of active traffic.
  for(let i=0;i<32;i++){
    const yaw=((row.slot*2+i*11)%32)*Math.PI/16;
    const dx=Math.sin(yaw),dz=Math.cos(yaw);
    const x=Math.round(zone.x+radius*dx),z=Math.round(zone.z+radius*dz);
    let nearest=Infinity;
    for(const other of rows.values()){
      if(!other.hp || other===row)continue;
      const p=other.pose??other.reinforce;
      if(!p)continue;
      const vx=72*dx+(p[7]??-72*Math.sin(p[3])),vy=p[8]??0,vz=72*dz+(p[9]??-72*Math.cos(p[3]));
      const ax=x-p[0],ay=altitude-p[1],az=z-p[2];
      const t=Math.max(0,Math.min(2,(ax*vx+ay*vy+az*vz)/(vx*vx+vy*vy+vz*vz||1)));
      nearest=Math.min(nearest,(ax-vx*t)**2+(ay-vy*t)**2+(az-vz*t)**2);
    }
    if(nearest>clearance){
      best=[x,altitude,z,Math.round(yaw*10000)/10000];
      clearance=nearest;
      if(nearest>=240*240)break;
    }
  }
  return best;
}
