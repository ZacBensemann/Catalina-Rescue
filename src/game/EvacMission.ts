import type {Difficulty} from '../types';

type Point = {x:number,z:number};
type Pickup = Point & {name:string,people:number};
/** World position in metres, horizontal speed in knots. */
export type EvacAircraft = Point & {y:number,onWater:boolean,speed:number};
type Aircraft=EvacAircraft;
export type EvacCondition = 'Standard'|'Aftershocks'|'Heavy lift'|'Ashfall';

export type EvacHud = Point & {
  routeName:string;
  condition:string;
  ashfall?:number;
  team?:{own:number,delivered:number,boarding?:string};
  log:readonly {name:string,people:number,saved:boolean,seconds:number}[];
  phase:'pickup'|'extract'|'success'|'failed';
  hint:'approach'|'land'|'slow'|'loading'|'descend'|'return';
  /** One-based pickup number, retained at the final site during extraction. */
  site:number;
  name:string;
  radius:number;
  distance:number;
  seconds:number;
  window:number;
  speedLimit:number;
  waterSpeed:number;
  loading:number;
  group:number;
  groupsSaved:number;
  aboard:number;
  missed:number;
  total:number;
  score:number;
  /** Centre and outer limit of the surge footprint drawn on the flight map. */
  ventX:number;
  ventZ:number;
  dangerRadius:number;
  /** Seconds to the next pulse, zero during a pulse. Both strengths are 0..1. */
  surgeIn:number;
  surge:number;
  hazard:number;
};

// Each leg includes time for the crossing plus a turn, approach and water taxi.
// The approach allowance tightens as the evacuation progresses.
const tuning = {
  cadet:   {cruise:38,approach:100,load:2,  period:50},
  veteran: {cruise:45,approach:80, load:2.5,period:40},
  ace:     {cruise:52,approach:65, load:3,  period:32},
};
const distance = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.z-b.z);
const epsilon = 1e-8;
const pickupRadius = 80;
function smoothFalloff(fraction:number){
  const t=Math.max(0,Math.min(1,fraction));
  return 1-t*t*(3-2*t);
}

/** Only unpaused simulation time advances the rescue and eruption clocks. */
export class EvacMission {
  readonly hud:EvacHud;
  private readonly sites:readonly Pickup[];
  private readonly tender:Point;
  private readonly ventHeight:number;
  private readonly plumeHeight:number;
  private readonly rules:typeof tuning[Difficulty];
  private readonly cadetGrace:number;
  private pulseEnd:number;
  private pulseIndex=0;
  private loadTime=0;
  private elapsed=0;
  private loaded=0;
  private dryTime=0;
  private gradedSite=0;

  get delivered(){
    return this.hud.phase==='success'?this.hud.aboard:0;
  }

  // Grade the first landing on each final approach. Bouncing on the
  // waves during taxi and takeoff must not earn extra landing bonuses.
  get canGradeLanding(){
    const h=this.hud;
    return h.phase==='pickup' && h.distance<=500 && this.gradedSite!==h.site;
  }

  markLanding(){
    if(this.canGradeLanding)this.gradedSite=this.hud.site;
  }

  // One group must finish boarding the same plane. Changing pilots halfway
  // through cannot transfer another aircraft's seconds on the water.
  resetBoarding(){this.hud.loading=this.loaded=this.dryTime=0;}

  get time(){return this.elapsed;}

  // Wingmen follow the lead's manifest, but keep their own bearing, speed,
  // shore distance and ash exposure. Never accept geography from the wire.
  follow(plane:Aircraft,elapsed:number,phase:EvacHud['phase'],seconds:number,
         window:number,loading:number,stops:readonly {saved:boolean,seconds:number}[]){
    const h=this.hud;
    if(stops.length!==h.log.length){
      h.log=stops.map((s,i)=>({name:this.sites[i].name,people:this.sites[i].people,...s}));
      h.aboard=h.missed=h.groupsSaved=0;
      for(const stop of h.log){
        if(stop.saved){h.groupsSaved++;h.aboard+=stop.people;}
        else h.missed+=stop.people;
      }
      if(stops.length>0)this.target(stops.length,this.sites[stops.length-1]);
    }
    this.elapsed=elapsed;
    h.phase=phase;
    h.seconds=seconds;
    h.window=window;
    h.loading=loading;
    this.guidance(plane);
    this.eruption(plane);
  }

  constructor(sites:readonly Pickup[],tender:Point,volcano:Point & {y?:number},difficulty:Difficulty,
              routeName='Evacuation',condition:EvacCondition='Standard'){
    if(sites.length!==3)throw new Error('Evacuation needs three pickup sites');
    this.sites=sites;
    this.tender=tender;
    this.rules=tuning[difficulty];
    this.cadetGrace=difficulty==='cadet'?6:0;
    this.pulseEnd=condition==='Aftershocks'?24+this.cadetGrace+6:this.rules.period;
    const nearest=Math.min(...sites.map(s=>distance(s,volcano)));
    // Leave the whole pickup circle clear, even when a raft is close to shore.
    const dangerRadius=Math.max(0,nearest-pickupRadius);
    this.ventHeight=volcano.y??0;
    this.plumeHeight=Math.max(350,Math.min(1200,dangerRadius));
    this.hud={
      routeName,condition,log:[],
      phase:'pickup',hint:'approach',site:1,name:'',x:0,z:0,radius:pickupRadius,distance:0,
      seconds:0,window:0,speedLimit:35,waterSpeed:0,loading:0,group:0,groupsSaved:0,aboard:0,
      missed:0,total:sites.reduce((sum,s)=>sum+s.people,0),score:0,
      ventX:volcano.x,ventZ:volcano.z,dangerRadius,
      surgeIn:this.pulseEnd-6,surge:0,hazard:0,
    };
    this.target(0,tender);
  }

  private target(index:number,from:Point){
    const h=this.hud,site=this.sites[index];
    const point=site??this.tender;
    h.phase=site?'pickup':'extract';
    h.site=Math.min(index+1,this.sites.length);
    h.name=site?.name??'Seaplane tender';
    h.group=site?.people??0;
    h.x=point.x;
    h.z=point.z;
    h.radius=site?pickupRadius:115;
    h.distance=distance(from,point);
    h.hint=site?'approach':'return';
    const heavy=h.condition==='Heavy lift';
    this.loadTime=this.rules.load+(heavy?Math.min(.9,h.group*.1):0);
    // Leave time to turn a loaded Catalina on the water. At Ace cruise
    // speed, long crossings otherwise cut into the final taxi and boarding.
    const taxiAllowance=index===0?0:(heavy?12:0)+(this.rules===tuning.ace?12:0);
    // On short hops the plane barely reaches cruise before descending.
    const crossing=Math.max(site && index>0?40:0,Math.ceil(h.distance/this.rules.cruise));
    h.seconds=h.window=crossing+this.rules.approach-index*6+taxiAllowance;
    h.loading=this.loaded=this.dryTime=0;
  }

  private finishSite(saved:boolean){
    const h=this.hud;
    const seconds=Math.round((h.window-h.seconds)*1e6)/1e6;
    h.log=[...h.log,{name:h.name,people:h.group,saved,seconds}];
    if(saved){
      h.aboard+=h.group;
      h.groupsSaved++;
      h.score+=h.group*100;
    }else h.missed+=h.group;
    if(h.site===this.sites.length && !h.aboard){
      h.phase='failed';
      h.loading=0;
    }else this.target(h.site,this.sites[h.site-1]);
  }

  private guidance(plane:Aircraft){
    const h=this.hud;
    h.distance=distance(h,plane);
    h.waterSpeed=plane.speed;
    if(h.phase==='extract'){
      h.hint=plane.y>=100?'descend':'return';
    }else{
      h.hint=h.distance>h.radius?'approach':!plane.onWater?'land':
        plane.speed>h.speedLimit?'slow':'loading';
    }
  }

  private eruption(plane:Aircraft){
    const h=this.hud;
    // Snap only the displayed clock to microseconds so 60 one-sixtieth
    // steps agree with a one-second step on both edges of a pulse.
    const time=Math.round(this.elapsed*1e6)/1e6;
    // Advance from the previous boundary, not the current frame. Shorten
    // aftershocks by two seconds per cycle, keeping at least 8 s of clear air.
    while(time>=this.pulseEnd){
      this.pulseIndex++;
      this.pulseEnd+=h.condition==='Aftershocks'
        ?Math.max(14,24-2*this.pulseIndex)+this.cadetGrace:this.rules.period;
    }
    const until=this.pulseEnd-time;
    // A six-second plume swells and subsides smoothly. Later pulses hit harder.
    h.surgeIn=Math.max(0,until-6);
    h.surge=until>=6?0:Math.sin(Math.PI*until/6)*Math.min(1,.55+.15*this.pulseIndex);
    h.hazard=0;
    if(!h.surge || !h.dangerRadius || plane.onWater || plane.y<=5)return;
    // A broad core around the summit fades smoothly towards the marked edge.
    // Sheltered water and flight well above the ash column are safe.
    const radial=Math.hypot(plane.x-h.ventX,plane.z-h.ventZ)/h.dangerRadius;
    const airborne=smoothFalloff((45-plane.y)/40);
    const aloft=smoothFalloff(2*(plane.y-this.ventHeight)/this.plumeHeight-1);
    h.hazard=h.surge*smoothFalloff(radial*radial)*airborne*aloft;
  }

  update(dt:number,plane:Aircraft,allowDelivery=true):EvacHud {
    const h=this.hud;
    if(h.phase==='success'||h.phase==='failed'||!Number.isFinite(dt)||dt<0)return h;
    if(dt===0){
      this.guidance(plane);
      this.eruption(plane);
      return h;
    }
    let remaining=dt;
    // Split a long step at each deadline. Only the time spent in the active
    // window counts towards loading, even when a frame crosses two sites.
    do{
      this.guidance(plane);
      if(allowDelivery && h.phase==='extract' && h.distance<=h.radius && plane.y<100){
        h.phase='success';
        h.score+=h.aboard*100+(h.missed===0?500:0);
        break;
      }
      const loading=h.phase==='pickup' && h.hint==='loading';
      const step=Math.min(remaining,h.seconds,loading?this.loadTime-this.loaded:Infinity);
      this.elapsed+=step;
      h.seconds=Math.max(0,h.seconds-step);
      remaining-=step;
      if(loading){
        this.loaded+=step;
        this.dryTime=0;
      }else if(h.hint==='land' && plane.speed<=h.speedLimit && plane.y<6){
        // A wave can briefly lift the hull. Pause progress without awarding
        // any boarding time while the floatplane is clear of the water.
        this.dryTime+=step;
        if(this.dryTime>.5+epsilon)this.loaded=0;
      }else this.loaded=this.dryTime=0;
      h.loading=this.loaded/this.loadTime;
      if(loading && this.loaded+epsilon>=this.loadTime)this.finishSite(true);
      else if(h.seconds<=epsilon){
        h.seconds=0;
        if(h.phase==='extract'){
          h.phase='failed';
          break;
        }
        this.finishSite(false);
        if(!h.aboard && h.missed===h.total)break;
      }else break;
      this.guidance(plane);
    }while(remaining>epsilon);
    this.eruption(plane);
    return h;
  }
}
