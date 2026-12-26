import {bombFallTime,bombRange} from './BombLead.ts';

type Point = {x:number, z:number};
type Pilot = Point & {y:number};
type Contact = {id:string,position:Point,kind?:'fighter'|'gunboat',hp?:number,maxHp?:number};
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
  blackout?:boolean;
  fuelHp?:number;
  firstSite?:'radar'|'fuel';
}

export const radarSite={x:-32,y:5,z:-1490};
// The standard High approach drifts west between the two release points.
export const fuelSite={x:-70,y:5,z:-2200};
const tankRoof=18;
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
  private fuelPaid=false;
  private strikeAt?:number;

  readonly radarSite:typeof radarSite;
  readonly fuelSite:typeof fuelSite;
  readonly laneX:number;
  readonly patrols:readonly [number,number][];

  constructor(coastalStrike=false,blackout=false,map?:import('../world/PacificMaps').PacificMap){
    // Rift's north headland covers the central shipping lane. Move the whole
    // approach west so low torpedo entries and bomb runs use the same strait.
    this.laneX=map==='rift'?-1400:0;
    this.radarSite={...radarSite,x:radarSite.x+this.laneX};
    this.fuelSite={...fuelSite,x:fuelSite.x+this.laneX};
    this.patrols=[[108+this.laneX,-350],[1200,400],[-1040,400]];
    if(blackout){
      this.state.blackout=true;
      this.state.fuelHp=100;
      this.state.seconds=0;
    }else if(coastalStrike){
      this.state.coastalStrike=true;
      this.state.stage=this.state.route='strike';
      this.state.seconds=10;
    }
  }

  get gunRange(){return this.state.radarHp>0?550:260;}
  get gunInterval(){return this.state.radarHp>0?1.55:3.3;}

  // Ships retain their own short-range guns after the radar goes down.
  damageRadar(amount:number){
    if(!Number.isFinite(amount) || amount<=0)return;
    const s=this.state;
    s.radarHp=Math.max(0,s.radarHp-Math.ceil(amount));
    // Remember the actual kill order even if both sites fall in one tick.
    if(s.blackout && !s.radarHp)s.firstSite??='radar';
  }

  damageFuel(amount:number){
    const s=this.state;
    if(!s.blackout || !s.fuelHp || !Number.isFinite(amount) || amount<=0)return;
    s.fuelHp=Math.max(0,s.fuelHp-Math.ceil(amount));
    if(!s.fuelHp)s.firstSite??='fuel';
  }

  radarHeight(x:number,z:number){
    if(this.state.blackout){
      const r2=(x-this.fuelSite.x)**2+(z-this.fuelSite.z)**2;
      if(r2<=22**2)return this.state.fuelHp?tankRoof:7;
      if(r2<=42**2)return 5;
    }
    return this.mastHeight(x,z);
  }

  private mastHeight(x:number,z:number){
    const dx=x-this.radarSite.x,dz=z-this.radarSite.z;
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
    if(Math.abs(p.x-this.radarSite.x)>23+Math.abs(v.x*dt) ||
       Math.abs(p.z-this.radarSite.z)>31+Math.abs(v.z*dt))return false;
    const steps=Math.max(1,Math.ceil(dt*Math.hypot(v.x,v.y,v.z)));
    for(let i=0;i<=steps;i++){
      const t=i*dt/steps;
      const y=p.y-t*v.y;
      if(y>=0 && y<=this.mastHeight(p.x-t*v.x,p.z-t*v.z))return true;
    }
    return false;
  }

  hitsFuel(p:Pilot,v:Pilot,dt:number){
    if(!this.state.blackout || Math.abs(p.x-this.fuelSite.x)>42+Math.abs(v.x*dt) ||
       Math.abs(p.z-this.fuelSite.z)>42+Math.abs(v.z*dt))return false;
    const steps=Math.max(1,Math.ceil(dt*Math.hypot(v.x,v.y,v.z)));
    for(let i=0;i<=steps;i++){
      const t=i*dt/steps,x=p.x-t*v.x,z=p.z-t*v.z,y=p.y-t*v.y;
      if(y>=0 && (x-this.fuelSite.x)**2+(z-this.fuelSite.z)**2<=42**2 && y<=this.radarHeight(x,z))return true;
    }
    return false;
  }

  /** Project the next release along the aircraft's current ground track.
   * Pass the first window and the cue should lead to the next target, even
   * while the plane itself is still closer to the radar. */
  approach(p:Pilot,v:Pilot){
    const speed=Math.hypot(v.x,v.z);
    if(!this.state.blackout || speed<15)return;
    let next:{name:string,seconds:number,lateral:number}|undefined;
    for(const site of [this.radarSite,this.fuelSite]){
      const radar=site===this.radarSite;
      if(!(radar?this.state.radarHp:this.state.fuelHp))continue;
      const dx=site.x-p.x,dz=site.z-p.z;
      const lateral=(dz*v.x-dx*v.z)/speed;
      const seconds=(dx*v.x+dz*v.z)/(speed*speed)-bombFallTime(p,v,radar?site.y:tankRoof);
      if(seconds<=0 || seconds>9 || Math.abs(lateral)>160 || (next && next.seconds<=seconds))continue;
      next={name:radar?'Radar':'Fuel depot',seconds,lateral};
    }
    return next;
  }

  fuelRun(p:Pilot,v:Pilot){
    if(!this.state.fuelHp)return false;
    const t=bombFallTime(p,v,tankRoof);
    return (p.x+t*v.x-this.fuelSite.x)**2+(p.z+t*v.z-this.fuelSite.z)**2<22**2;
  }

  radarRun(p:Pilot,v:Pilot){
    if(!this.state.radarHp)return false;
    const t=bombFallTime(p,v,this.radarSite.y);
    return (p.x+t*v.x-this.radarSite.x)**2+(p.z+t*v.z-this.radarSite.z)**2<21**2;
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
       (s.blackout!==undefined && typeof s.blackout!=='boolean') ||
       (s.coastalStrike && (s.route!=='strike' || s.stage==='opening' || s.stage==='recon')) ||
       (s.scrambled!==undefined && ![0,2,4,6].includes(s.scrambled)) ||
       !Array.isArray(s.scanned) || s.scanned.length>3 || !s.scanned.every(id=>typeof id==='string'))return;
    if(s.blackout){
      if(s.coastalStrike || s.coastalSunk || s.seconds!==0 || s.scrambled===undefined ||
         s.bonus<0 || s.bonus>1900 || !Number.isInteger(s.bonus) ||
         new Set(s.scanned).size!==s.scanned.length || (s.route!=='recon' && s.scanned.length>0) ||
         ![s.fuelHp,s.radarHp].every(hp=>typeof hp==='number' && Number.isInteger(hp) && hp>=0 && hp<=100) ||
         (s.firstSite!==undefined && s.firstSite!=='radar' && s.firstSite!=='fuel') ||
         (s.firstSite==='radar' && s.radarHp!==0) || (s.firstSite==='fuel' && s.fuelHp!==0) ||
         (!s.firstSite && (s.radarHp===0 || s.fuelHp===0)) ||
         (s.stage==='opening'?s.route!==null:
           !s.firstSite || s.route!==(s.firstSite==='radar'?'strike':'recon') ||
           ((s.stage==='strike'||s.stage==='recon') && s.stage!==s.route)))return;
    }else if(s.fuelHp!==undefined || s.firstSite!==undefined || this.state.blackout)return;
    const state=this.state;
    if(s.blackout){
      state.blackout=true;
      state.fuelHp=s.fuelHp;
      if(s.firstSite)state.firstSite=s.firstSite;
      else delete state.firstSite;
    }
    if(typeof s.radarHp==='number' && Number.isFinite(s.radarHp))state.radarHp=Math.max(0,Math.min(100,s.radarHp));
    state.stage=s.stage;
    state.route=s.route;
    state.seconds=s.seconds;
    state.bonus=s.bonus;
    state.scanned=s.scanned.slice();
    state.coastalStrike=!!s.coastalStrike;
    if(state.coastalStrike && s.coastalSunk)state.coastalSunk=true;
    else delete state.coastalSunk;
    state.scrambled=state.blackout || (!state.coastalStrike && s.route==='strike')?s.scrambled??0:0;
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
    const order=s.stage==='opening' && s.blackout?'Destroy radar for strike · Fuel depot for recon'
      :s.stage==='opening'?'Sink a gunboat · '+s.seconds+'s'
      :s.stage==='strike' && s.blackout?'Strike · Sink '+Math.max(0,unresolved-1)+' more '+(unresolved===2?'gunboat':'gunboats')
      :s.stage==='strike' && s.coastalStrike
        ?s.coastalSunk?'Gunboat sunk · Destroy radar':s.radarHp?'Sink 1 gunboat · Destroy radar':'Radar down · Sink 1 gunboat'
      :s.stage==='strike'?'Strike · Sink '+unresolved+' remaining'
      :s.stage==='recon'?'Recon '+Math.min(2,3-unresolved)+'/2 · Fly 60–450 m'
      :s.stage==='return'?'Overfly tender · 60–450 m':s.blackout?'Operation Blackout complete':s.coastalStrike?'Coastal Strike complete':'Breakwater complete';
    const mark=s.stage==='complete'?undefined:s.stage==='return'?tender:s.coastalSunk?this.radarSite:
      s.blackout && s.stage==='opening'?
        s.fuelHp && (!s.radarHp || Math.hypot(p.x-this.fuelSite.x,p.z-this.fuelSite.z)<
          Math.hypot(p.x-this.radarSite.x,p.z-this.radarSite.z))?this.fuelSite:this.radarSite
        :nearest;
    const target=mark && {x:mark.x,z:mark.z,distance:Math.hypot(mark.x-p.x,mark.z-p.z),
      bearing:(Math.atan2(mark.x-p.x,p.z-mark.z)*180/Math.PI+360)%360};
    return {...s,order,target,pursuers};
  }

  update(time:number,contacts:readonly Contact[],pilots:readonly Pilot[]):number{
    const s=this.state;
    const previous=s.bonus;
    let boats=0,boatHit=false;
    for(const contact of contacts)if(vessel(contact)){
      boats++;
      if(contact.hp!==undefined && contact.maxHp!==undefined && contact.hp<contact.maxHp)boatHit=true;
    }
    if(s.radarHp===0 && !this.radarPaid && s.stage!=='complete'){
      this.radarPaid=true;
      s.bonus+=350;
    }
    if(s.blackout && s.stage!=='complete'){
      if(s.fuelHp===0 && !this.fuelPaid){
        this.fuelPaid=true;
        s.bonus+=450;
      }
      if(s.stage==='opening' && s.firstSite)s.stage=s.route=s.firstSite==='radar'?'strike':'recon';
      // Blackout's fuel supply controls launch permission, independently
      // of the radar. Airborne pairs remain in pursuit after the depot falls.
      if(s.fuelHp && (this.strikeAt!==undefined || s.fuelHp<100 || s.radarHp<100 || boatHit || boats<3)){
        this.strikeAt??=time;
        const elapsed=time-this.strikeAt;
        s.scrambled=Math.max(s.scrambled,elapsed>=30?6:elapsed>=15?4:2);
      }
    }else if(s.coastalStrike && s.stage==='strike'){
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
    if(!s.blackout && !s.coastalStrike && this.strikeAt!==undefined && s.route==='strike' && s.stage!=='complete' && s.radarHp>0){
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
      let cleared=s.coastalStrike?!!s.coastalSunk && s.radarHp===0:s.blackout?boats<=1:boats===0;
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
        s.bonus+=s.blackout?600:500;
      }
    }
    return s.bonus-previous;
  }
}
