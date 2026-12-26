import {bombFallTime,bombRange} from './BombLead.ts';

type Point = {x:number, z:number};
type Pilot = Point & {y:number};
type Contact = {id:string,position:Point,kind?:'fighter'|'gunboat',hp?:number};
// Older patrol snapshots only carried vessel positions. Newer frames also
// include aircraft and contacts awaiting removal after a lethal hit.
const alive=(c:Contact)=>c.hp===undefined || c.hp>0;
const vessel=(c:Contact)=>(c.kind===undefined || c.kind==='gunboat') && alive(c);

export interface BreakwaterState {
  stage:'opening'|'strike'|'recon'|'return'|'complete';
  route:'strike'|'recon'|null;
  seconds:number;
  scanned:string[];
  bonus:number;
  radarHp:number;
  scrambled:number;
  coastalStrike:boolean;
  coastalSunk?:boolean;
}

export const radarSite={x:-32,y:5,z:-1490};
const deadline=45;
const tender={x:0,z:260};

// Match the circular patrol in MissionEntities. Predict the release window
// at sea level, leaving the pilot responsible for intervening terrain.
export function onBombRun(p:Pilot,v:Pilot,contacts:readonly (Contact & {yaw:number})[]){
  return contacts.some(boat=>vessel(boat) && bombRange(p,v,boat)<24);
}

function overflight(pilots:readonly Pilot[], target:Point, radius:number){
  for(const p of pilots){
    const dx=p.x-target.x, dz=p.z-target.z;
    if(p.y>=60 && p.y<=450 && dx*dx+dz*dz<=radius*radius)return true;
  }
  return false;
}

/** The lead supplies launch-relative simulation time and the full patrol roster. */
export class Breakwater {
  readonly state:BreakwaterState={
    stage:'opening',route:null,seconds:deadline,scanned:[],bonus:0,radarHp:100,scrambled:0,coastalStrike:false
  };

  private radarPaid=false;
  private strikeAt?:number;

  constructor(coastalStrike=false){
    if(coastalStrike){
      this.state.coastalStrike=true;
      this.state.stage=this.state.route='strike';
      this.state.seconds=10;
    }
  }

  get gunRange(){return this.state.radarHp>0?550:260;}
  get gunInterval(){return this.state.radarHp>0?1.55:3.3;}

  // Ships retain their own short-range guns after the radar goes down.
  damageRadar(amount:number){
    if(Number.isFinite(amount) && amount>0)this.state.radarHp=Math.max(0,this.state.radarHp-Math.ceil(amount));
  }

  radarHeight(x:number,z:number){
    const dx=x-radarSite.x,dz=z-radarSite.z;
    if(Math.abs(dx)<2.6 && dz>22 && dz<31)return 2.6;
    const d=dx*dx+dz*dz;
    if(d>23**2)return -10;
    if(this.state.coastalStrike && this.state.radarHp && (dx-10)**2+dz*dz<=4.4**2)return 12.5;
    if(d<=6**2 && this.state.radarHp)return 37;
    if(Math.abs(dx)<5.4 && dz>4 && dz<10.5)return 10.6;
    return d<=12**2?7:5;
  }

  // Test along the full frame segment, including low frame-rate strafing passes.
  hitsRadar(p:Pilot,v:Pilot,dt:number){
    if(Math.abs(p.x-radarSite.x)>23+Math.abs(v.x*dt) ||
       Math.abs(p.z-radarSite.z)>31+Math.abs(v.z*dt))return false;
    const steps=Math.max(1,Math.ceil(dt*Math.hypot(v.x,v.y,v.z)));
    for(let i=0;i<=steps;i++){
      const t=i*dt/steps;
      const y=p.y-t*v.y;
      if(y>=0 && y<=this.radarHeight(p.x-t*v.x,p.z-t*v.z))return true;
    }
    return false;
  }

  radarRun(p:Pilot,v:Pilot){
    if(!this.state.radarHp)return false;
    const t=bombFallTime(p,v,radarSite.y);
    return (p.x+t*v.x-radarSite.x)**2+(p.z+t*v.z-radarSite.z)**2<21**2;
  }

  // Guests only display the lead's orders. Never advance a second clock locally.
  sync(raw:unknown){
    const s=raw as Partial<BreakwaterState>|undefined;
    if(!s || !s.stage || !['opening','strike','recon','return','complete'].includes(s.stage) ||
       (s.route!==null && s.route!=='strike' && s.route!=='recon') ||
       typeof s.seconds!=='number' || !Number.isFinite(s.seconds) ||
       typeof s.bonus!=='number' || !Number.isFinite(s.bonus) ||
       (s.coastalStrike!==undefined && typeof s.coastalStrike!=='boolean') ||
       (s.coastalSunk!==undefined && typeof s.coastalSunk!=='boolean') ||
       (s.coastalStrike && (s.route!=='strike' || s.stage==='opening' || s.stage==='recon')) ||
       (s.scrambled!==undefined && ![0,2,4,6].includes(s.scrambled)) ||
       !Array.isArray(s.scanned) || s.scanned.length>3 || !s.scanned.every(id=>typeof id==='string'))return;
    const state=this.state;
    if(typeof s.radarHp==='number' && Number.isFinite(s.radarHp))state.radarHp=Math.max(0,Math.min(100,s.radarHp));
    state.stage=s.stage;
    state.route=s.route;
    state.seconds=s.seconds;
    state.bonus=s.bonus;
    state.scanned=s.scanned;
    state.coastalStrike=!!s.coastalStrike;
    if(state.coastalStrike && s.coastalSunk)state.coastalSunk=true;
    else delete state.coastalSunk;
    state.scrambled=!state.coastalStrike && s.route==='strike'?s.scrambled??0:0;
  }

  guide(contacts:readonly Contact[],p:Point){
    const s=this.state;
    const firstPass=s.coastalStrike?s.stage==='strike' && s.seconds>0:s.stage==='opening' && s.seconds>35;
    let nearest:Point|undefined;
    let best=Infinity, unresolved=0,pursuers=0;
    for(const boat of contacts){
      if(boat.kind==='fighter'){
        if(alive(boat))pursuers++;
        continue;
      }
      if(!vessel(boat))continue;
      if(s.stage==='recon' && s.scanned.includes(boat.id))continue;
      unresolved++;
      const d=(boat.position.x-p.x)**2+(boat.position.z-p.z)**2;
      if(firstPass && boat.id==='gunboat-1'){nearest=boat.position;best=-1;}
      if(d<best){nearest=boat.position;best=d;}
    }
    const order=s.stage==='opening'?'Sink a gunboat · '+s.seconds+'s'
      :s.stage==='strike' && s.coastalStrike
        ?s.coastalSunk?'Gunboat sunk · Destroy radar':s.radarHp?'Sink 1 gunboat · Destroy radar':'Radar down · Sink 1 gunboat'
      :s.stage==='strike'?'Strike · Sink '+unresolved+' remaining'
      :s.stage==='recon'?'Recon '+Math.min(2,3-unresolved)+'/2 · Fly 60–450 m'
      :s.stage==='return'?'Overfly tender · 60–450 m':s.coastalStrike?'Coastal Strike complete':'Breakwater complete';
    const mark=s.stage==='complete'?undefined:s.stage==='return'?tender:s.coastalSunk?radarSite:nearest;
    const target=mark && {x:mark.x,z:mark.z,distance:Math.hypot(mark.x-p.x,mark.z-p.z),
      bearing:(Math.atan2(mark.x-p.x,p.z-mark.z)*180/Math.PI+360)%360};
    return {...s,order,target,pursuers};
  }

  update(time:number,contacts:readonly Contact[],pilots:readonly Pilot[]):number{
    const s=this.state;
    const previous=s.bonus;
    let boats=0;
    for(const contact of contacts)if(vessel(contact))boats++;
    if(s.radarHp===0 && !this.radarPaid && s.stage!=='complete'){
      this.radarPaid=true;
      s.bonus+=350;
    }
    if(s.coastalStrike && s.stage==='strike'){
      // This countdown changes the preferred marker only. Both targets
      // remain valid in either order, without the Breakwater deadline.
      s.seconds=Math.max(0,Math.ceil(10-time));
      if(!s.coastalSunk && boats<3){
        s.coastalSunk=true;
        s.bonus+=250;
      }
    }else if(s.stage==='opening'){
      s.seconds=Math.max(0,Math.ceil(deadline-time));
      if(boats<3 && time<=deadline){
        s.stage=s.route='strike';
        this.strikeAt=time;
        s.scrambled=2;
        s.seconds=0;
        s.bonus+=250;
      }else if(time>=deadline){
        s.stage=s.route='recon';
      }
    }

    // Authorise pairs by elapsed simulation time, independent of frame rate
    // and losses. The first patrol launches even with the radar offline.
    if(!s.coastalStrike && this.strikeAt!==undefined && s.route==='strike' && s.stage!=='complete' && s.radarHp>0){
      const elapsed=time-this.strikeAt;
      s.scrambled=Math.max(s.scrambled,elapsed>=14?6:elapsed>=7?4:2);
    }

    if(s.stage==='return'){
      // A pilot already near the tender must still see the return order first.
      if(overflight(pilots,tender,300)){
        s.stage='complete';
        s.bonus+=500;
      }
    }else if(s.stage==='strike' || s.stage==='recon'){
      let cleared=s.coastalStrike?!!s.coastalSunk && s.radarHp===0:boats===0;
      if(s.stage==='recon'){
        // Counting only unresolved vessels prevents a scanned wreck counting twice.
        let unresolved=0;
        for(const boat of contacts){
          if(!vessel(boat))continue;
          if(s.scanned.includes(boat.id))continue;
          if(overflight(pilots,boat.position,230))s.scanned.push(boat.id);
          else unresolved++;
        }
        cleared=unresolved<=1;
      }
      if(cleared){
        s.stage='return';
        s.seconds=0;
        s.bonus+=500;
      }
    }
    return s.bonus-previous;
  }
}
