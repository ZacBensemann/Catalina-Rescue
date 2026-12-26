import type { WeatherState } from '../types';

type Point={x:number,y:number,z:number};
export type WeatherOptions={
  hurricane:boolean;
  seed?:number;
  cloudBase?:number;
  thunder?:(distance:number,pan:number)=>void;
};

const tau=2*Math.PI;
function smooth(low:number,high:number,x:number){
  const t=Math.max(0,Math.min(1,(x-low)/(high-low)));
  return t*t*(3-2*t);
}
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const tile=7400;
function wrap(x:number){return x-tile*Math.floor(x/tile+.5);}

/** The same cell drives the rendered billows, local immersion and rain shaft.
 * x/z are absolute world coordinates. base is the bottom of the cloud deck. */
export type Cell={
  x:number;z:number;base:number;radius:number;height:number;opacity:number;
  initialX:number;initialZ:number;phase:number;tower:number;storm:number;wall:boolean;
};

/** No random draws during flight. A wingman joining a moving front can
 * reconstruct the cloud field from the shared clock and dispatch seed. */
export class CloudField {
  readonly cells:Cell[]=[];
  readonly hurricane:boolean;
  readonly cloudBase:number;
  readonly seed:number;
  private lastTime?:number;
  private exposure=0;
  immersion=0;
  wall=0;
  localStorm=0;
  icing=0;

  constructor(options:WeatherOptions){
    this.hurricane=options.hurricane;
    this.cloudBase=Math.min(1900,Math.max(75,options.cloudBase??350));
    this.seed=(options.seed??1437)>>>0;
    let state=this.seed;
    const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    const cell=(x:number,z:number,base:number,radius:number,tower:number,wall=false)=>{
      this.cells.push({initialX:x,initialZ:z,x,z,base,radius,tower,phase:random()*tau,wall,
        height:0,opacity:0,storm:0});
    };
    if(this.hurricane){
      // Eyewall and three trailing spiral arms. The cloud bottoms descend
      // inland from the arms to the wall. Keep the central eye flyable.
      for(let i=0;i<16;i++){
        const a=i*tau/16, r=565+random()*38;
        cell(r*Math.cos(a),r*Math.sin(a),Math.min(125,this.cloudBase*.32)+random()*35,
          246+random()*42,.68+random()*.32,true);
      }
      for(let arm=0;arm<3;arm++)for(let i=0;i<5;i++){
        const a=(arm+.18)*tau/3-.27*i,r=826+166*i;
        cell(r*Math.cos(a),r*Math.sin(a),this.cloudBase*(.45+i*.12),280+random()*62,.34+random()*.42);
      }
      // Curl the spiral into three broad feeder bands. Preserve the seed and
      // placement of the original inner track for existing mission routes.
      for(let arm=0;arm<3;arm++)for(let i=0;i<8;i++){
        const a=(arm+.18)*tau/3-1.32-.16*i,r=1790+354*i;
        cell(r*Math.cos(a),r*Math.sin(a),this.cloudBase*(1+.36*random()),
          408+i*42+random()*65,.44+.52*random());
      }
    }else{
      for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
        const x=(i+.38*(random()-.5))*tile/7,z=(j+.45*(random()-.5))*tile/7;
        cell(x,z,this.cloudBase+random()*72,380+224*random(),.2+.8*random());
      }
    }
  }

  /** Returns a local copy. Do not modify the relay's ambient sample.
   * A new point in the same field may see a different shower and wind. */
  sample(time:number,p:Point,ambient:WeatherState,wind:Point):WeatherState {
    const dt=this.lastTime===undefined?0:Math.min(.25,Math.max(0,time-this.lastTime));
    if(this.lastTime!==undefined && time<this.lastTime-.45)this.icing=this.exposure=0;
    this.lastTime=time;
    const hurricane=this.hurricane;
    const r=Math.hypot(p.x,p.z);
    const turn=time*.018;
    const ca=Math.cos(turn),sa=Math.sin(turn);
    const clear=ambient.preset==='golden_clear';
    const build=clear?0:smooth(.45,.81,ambient.cloudCover);
    let vapor=0,rain=0;
    for(const c of this.cells){
      if(hurricane){
        c.x=c.initialX*ca-c.initialZ*sa;
        c.z=c.initialZ*ca+c.initialX*sa;
        // Trailing edges thin out into broken scud before the approach.
        const fringe=smooth(930,1690,Math.hypot(c.x,c.z));
        const feeder=smooth(1570,2280,Math.hypot(c.x,c.z));
        const swell=.5+.5*Math.cos(c.phase+time*.027);
        c.opacity=1-fringe*.66+feeder*(.2+.31*swell);
        c.storm=c.wall?1:.72-fringe*.51+feeder*(.11+.24*swell);
      }else{
        // Persistent high level trade flow. Wrap only beyond the visible
        // fringe so the field can be crossed indefinitely without popping.
        c.x=p.x+wrap(c.initialX-time*8.4-p.x);
        c.z=p.z+wrap(c.initialZ+time*3.3-p.z);
        const growth=.5+.5*Math.sin(c.phase+time*.036);
        c.storm=build*(.56+.44*growth);
        c.opacity=(.26+.62*growth+.69*build)*(1-smooth(2660,3650,Math.hypot(c.x-p.x,c.z-p.z)));
        c.opacity=Math.min(1,c.opacity);
      }
      // An updraft grows vertically above its existing low cloud base. Keep
      // the eye open above 2.5 km and the fair-weather cloud sizes unchanged.
      c.height=(c.wall?530:147)+c.tower*(190+675*c.storm+700*c.storm*c.storm)
        +24*Math.cos(c.phase+time*.049);
      const dx=p.x-c.x,dz=p.z-c.z;
      const d2=(dx*dx+dz*dz)/(c.radius*c.radius);
      if(d2>1.7)continue;
      const y=(p.y-c.base)/c.height;
      const layer=smooth(-.03,.15,y)*(1-smooth(.65,1.02,y));
      vapor=Math.max(vapor,c.opacity*layer*(1-smooth(.15,1.02,d2)));
      rain=Math.max(rain,c.storm*(1-smooth(.28,1.7,d2))*(1-smooth(.38,.95,y)));
    }

    // Leave a calm, bright pocket within a 360 m eye. The rotating ring
    // persists between the individual overlapping cloud towers.
    const eye=hurricane?1-smooth(295,470,r):0;
    const wall=hurricane?smooth(360,530,r)*(1-smooth(610,800,r)):0;
    this.wall=wall;
    const altitude=smooth(45,230,p.y)*(1-smooth(790,1300,p.y));
    this.immersion=Math.max(vapor*(1-eye),wall*altitude*.87);
    const local=this.localStorm=Math.max(rain*(1-eye),wall*(1-smooth(720,1250,p.y)));

    // Sustained exposure to moisture in the cloud, not flying through
    // surface rain. A brief fly-through never costs power. Dry air thaws it.
    const cold=(hurricane||!clear)?this.immersion*smooth(130,300,p.y):0;
    const wet=smooth(.18,.53,cold);
    this.exposure=Math.min(12,Math.max(0,this.exposure+dt*(wet-2*(1-wet))));
    this.icing=Math.max(0,Math.min(1,this.icing+dt*((this.exposure>=12?wet:0)/45-(1-wet)/26)));

    const w={...ambient};
    const high=1-smooth(this.cloudBase+550,this.cloudBase+1200,p.y);
    const squall=hurricane?Math.max(.13*high,local)*(1-eye):Math.max(high*ambient.rainIntensity,local*.81);
    w.rainIntensity=squall;
    w.cloudCover=mix(Math.min(.85,Math.max(w.cloudCover,.45+local*.4)),.37,eye);
    w.gustStrength=mix(Math.max(w.gustStrength,local*.94),.08,eye);
    w.turbulence=mix(Math.max(w.turbulence,local*.9),.07,eye);
    const haze=ambient.visibilityFog*mix(1,.32,eye);
    w.visibilityFog=haze+squall*(hurricane?.00078:.00026)+this.immersion*(hurricane?.0046:.0055);

    const lift=smooth(4,75,p.y);
    const swirl=wall*high*lift*10/Math.max(1,r);
    const eddy=local*lift;
    const retain=1-eye*.86;
    const wx=-p.z*swirl+eddy*2.5*Math.sin(time*1.13+p.x*.013);
    const wz=p.x*swirl+eddy*2.5*Math.cos(time*1.66+p.z*.008);
    // Honour an explicitly calm free-flight session.
    if(hurricane || w.windSpeedKnots>.01){
      wind.x=wind.x*retain+wx;
      wind.z=wind.z*retain+wz;
      wind.y=wind.y*retain+eddy*(Math.sin(time*1.83+p.x*.015)*2.1-.28);
      w.windX=w.windX*retain+wx;
      w.windZ=w.windZ*retain+wz;
      w.windSpeedKnots=Math.hypot(w.windX,w.windZ)*1.94384;
      w.windFromDeg=(Math.atan2(-w.windX,w.windZ)*180/Math.PI+360)%360;
    }
    return w;
  }
}
