type Point = {x:number, z:number};
type Pilot = Point & {y:number};
type Boat = {id:string, position:Point};

export interface BreakwaterState {
  stage:'opening'|'strike'|'recon'|'return'|'complete';
  route:'strike'|'recon'|null;
  seconds:number;
  scanned:string[];
  bonus:number;
}

const deadline=45;
const tender={x:0,z:260};

// Match the circular patrol in MissionEntities. Predict the release window
// at sea level, leaving the pilot responsible for intervening terrain.
export function onBombRun(p:Pilot,v:Pilot,boats:readonly (Boat & {yaw:number})[]){
  const t=(v.y+Math.sqrt(v.y*v.y+19.62*Math.max(0,p.y)))/9.81;
  for(const boat of boats){
    const a=boat.yaw,b=a+.14*t;
    const dx=p.x+v.x*t-boat.position.x-11/.14*(Math.cos(b)-Math.cos(a));
    const dz=p.z+v.z*t-boat.position.z+11/.14*(Math.sin(b)-Math.sin(a));
    if(dx*dx+dz*dz<24**2)return true;
  }
  return false;
}

function overflight(pilots:readonly Pilot[], target:Point, radius:number){
  for(const p of pilots){
    const dx=p.x-target.x, dz=p.z-target.z;
    if(p.y>=60 && p.y<=450 && dx*dx+dz*dz<=radius*radius)return true;
  }
  return false;
}

/** The lead supplies launch-relative simulation time and the surviving gunboats. */
export class Breakwater {
  readonly state:BreakwaterState={
    stage:'opening',route:null,seconds:deadline,scanned:[],bonus:0
  };

  // Guests only display the lead's orders. Never advance a second clock locally.
  sync(raw:unknown){
    const s=raw as Partial<BreakwaterState>|undefined;
    if(!s || !s.stage || !['opening','strike','recon','return','complete'].includes(s.stage) ||
       (s.route!==null && s.route!=='strike' && s.route!=='recon') ||
       typeof s.seconds!=='number' || !Number.isFinite(s.seconds) ||
       typeof s.bonus!=='number' || !Number.isFinite(s.bonus) ||
       !Array.isArray(s.scanned) || s.scanned.length>3 || !s.scanned.every(id=>typeof id==='string'))return;
    const state=this.state;
    state.stage=s.stage;
    state.route=s.route;
    state.seconds=s.seconds;
    state.bonus=s.bonus;
    state.scanned=s.scanned;
  }

  guide(boats:readonly Boat[],p:Point){
    const s=this.state;
    let nearest:Point|undefined;
    let best=Infinity, unresolved=0;
    for(const boat of boats){
      if(s.stage==='recon' && s.scanned.includes(boat.id))continue;
      unresolved++;
      const d=(boat.position.x-p.x)**2+(boat.position.z-p.z)**2;
      if(s.stage==='opening' && s.seconds>35 && boat.id==='gunboat-1'){nearest=boat.position;break;}
      if(d<best){nearest=boat.position;best=d;}
    }
    const order=s.stage==='opening'?'Sink a gunboat · '+s.seconds+'s'
      :s.stage==='strike'?'Strike · Sink '+boats.length+' remaining'
      :s.stage==='recon'?'Recon '+Math.min(2,3-unresolved)+'/2 · Fly 60–450 m'
      :s.stage==='return'?'Overfly tender · 60–450 m':'Breakwater complete';
    const mark=s.stage==='complete'?undefined:s.stage==='return'?tender:nearest;
    const target=mark && {x:mark.x,z:mark.z,distance:Math.hypot(mark.x-p.x,mark.z-p.z),
      bearing:(Math.atan2(mark.x-p.x,p.z-mark.z)*180/Math.PI+360)%360};
    return {...s,order,target};
  }

  update(time:number,boats:readonly Boat[],pilots:readonly Pilot[]):number{
    const s=this.state;
    const previous=s.bonus;
    if(s.stage==='opening'){
      s.seconds=Math.max(0,Math.ceil(deadline-time));
      if(boats.length<3 && time<=deadline){
        s.stage=s.route='strike';
        s.seconds=0;
        s.bonus+=250;
      }else if(time>=deadline){
        s.stage=s.route='recon';
      }
    }

    if(s.stage==='return'){
      // A pilot already near the tender must still see the return order first.
      if(overflight(pilots,tender,300)){
        s.stage='complete';
        s.bonus+=500;
      }
    }else if(s.stage==='strike' || s.stage==='recon'){
      let cleared=boats.length===0;
      if(s.stage==='recon'){
        // Counting only unresolved vessels prevents a scanned wreck counting twice.
        let unresolved=0;
        for(const boat of boats){
          if(s.scanned.includes(boat.id))continue;
          if(overflight(pilots,boat.position,230))s.scanned.push(boat.id);
          else unresolved++;
        }
        cleared=unresolved<=1;
      }
      if(cleared){
        s.stage='return';
        s.bonus+=500;
      }
    }
    return s.bonus-previous;
  }
}
