import type {EvacCondition} from './EvacMission';
import type {PacificMap} from '../world/PacificMaps';

export type EvacPickup={name:string,x:number,z:number,people:number};
export type EvacRoute={
  name:string;
  volcano:{x:number,y:number,z:number};
  pickups:EvacPickup[];
};

type Site=[name:string,x:number,z:number];
type Chart={
  name:string;
  summit:[x:number,y:number,z:number];
  approach:Site[];
  sectors:[outbound:Site,homeward:Site,reversible:boolean][];
};

// Metres east and south of map origin. Summit coordinates are measured on
// PacificWorld's actual triangle grids, not the nominal centres of islands.
// Each opening raft can lead to any sector on its chart. One-way sectors
// avoid blocked passes and keep a full evacuation under 12 km.
const charts:Record<PacificMap,Chart>={
  lagoon:{
    name:'Cinder Passage',summit:[-175.03,200.23,-765.01],
    approach:[['Bell Buoy',10,-345],['Cinder Bay',55,-405],['Palm Shoal',-30,-315]],
    sectors:[
      [['East Roads',995,1350],['West Roads',-945,1280],true],
      [['Blackwater',890,-1240],['Ash Point',230,-465],false],
      [['South Bank',-650,1490],['Lightship',590,1010],true],
    ]
  },
  spires:{
    name:'Needle Sound',summit:[406.98,275.61,16.69],
    approach:[['Shale Inlet',43,-432],['Raven Rock',50,-553],['North Gate',25,-630]],
    sectors:[
      [['Outer Shelf',1300,-1050],['Split Rock',-10,-220],false],
      [['Far Horizon',1780,-1160],['Needle Bend',230,-660],false],
      [['South Gate',148,955],['Deep Sound',221,1810],true],
    ]
  },
  coral:{
    name:'Ember Reef',summit:[781.62,36.39,-205.81],
    approach:[['Shell Cay',72,-535],['Pearl Key',-62,-430],['Clearwater',5,-350]],
    sectors:[
      [['North Reef',720,-1550],['Pearl Cut',370,-1050],true],
      [['Outer Crown',1460,-673],['Ember Pass',485,-435],false],
      [['South Reef',595,1540],['Sunrise Bank',1160,1110],false],
    ]
  },
  reach:{
    name:'Thunder Strait',summit:[706.17,540.33,-1460.86],
    approach:[['Steam Bay',35,-1120],['Signal Cape',-130,-1350],['Old Anchorage',-35,-940]],
    sectors:[
      [['North Drift',-520,-3530],['Gale Point',-285,-2280],true],
      [['Thunder Head',1940,1080],['Storm Bank',-1540,1240],true],
      [['Southern Cross',1730,2930],['Home Shoal',530,1080],true],
    ]
  },
  fjord:{
    name:'Basalt Narrows',summit:[-2610,608,-470],
    approach:[['First Sound',-105,-1390],['Beacon Bend',110,-1180],['Basalt Bay',0,-860]],
    sectors:[
      [['Falls Reach',-870,-4010],['Coldwater',220,-2850],true],
      [['Hanging Cove',1180,-2250],['South Arm',-720,2980],false],
      [['Seal Inlet',-730,-3360],['Granite Point',820,2150],false],
    ]
  },
  rift:{
    name:'Fault Line',summit:[380,595,-2620],
    approach:[['Fault Bay',-95,-805],['Steam Shelf',110,-765],['Inner Reach',20,-580]],
    sectors:[
      [['Eastern Cut',3690,-490],['Crater Inlet',1850,-1070],true],
      [['West Channel',-3950,-300],['Ridge End',-1580,-1400],true],
      [['East Bluff',2720,-540],['Outer Roads',-2490,280],true],
    ]
  }
};

/** Replay a dispatch from its unsigned mission seed without consuming world RNG. */
export function evacRoute(map:PacificMap,seed:number):EvacRoute{
  const chart=charts[map];
  const [x,y,z]=chart.summit;
  // Mix all seed bits before the first draw so adjacent replay seeds also
  // change the opening approach (Mulberry32).
  let state=seed>>>0;
  const roll=(count:number)=>{
    state=(state+0x6d2b79f5)>>>0;
    let t=Math.imul(state^(state>>>15),state|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return Math.floor(((t^(t>>>14))>>>0)/4294967296*count);
  };
  const first=chart.approach[roll(chart.approach.length)];
  const [out,home,reversible]=chart.sectors[roll(chart.sectors.length)];
  const sites=reversible && roll(2) ? [first,home,out] : [first,out,home];
  return {name:chart.name,volcano:{x,y,z},
    pickups:sites.map(([name,x,z])=>({name,x,z,people:1+roll(5)}))};
}

const incidents:EvacCondition[]=['Standard','Heavy lift','Aftershocks','Ashfall'];
export function dispatchEvac(map:PacificMap,seed:number,choice:EvacCondition|'Random'='Random'){
  const route=evacRoute(map,seed);
  const condition=choice==='Random'?incidents[(seed>>>0)%incidents.length]:choice;
  if(condition==='Heavy lift'){
    // Each raft carries a larger party. The tender can take all 18 people.
    for(const group of route.pickups)group.people=4+group.people%3;
  }
  return {...route,condition};
}

/** New route must change actual geography even if the random draw repeats. */
export function nextEvacSeed(map:PacificMap,previous:number){
  const old=evacRoute(map,previous);
  let seed=Math.floor(Math.random()*0x100000000);
  for(let n=0;n<128;n++,seed=(seed+1)>>>0){
    const candidate=evacRoute(map,seed);
    if(candidate.pickups.every((p,i)=>p.name!==old.pickups[i].name))return seed;
  }
  return seed;
}

/** An irregular drifting band advects past the pilot. Climbing above it
 * restores the horizon. Keep the waterline visible for the last few metres. */
export function ashfallAt(t:number,x:number,y:number,z:number,seed:number){
  const phase=t*.092+x*.0019-z*.0011+Math.sin(t*.033+z*.002)*.8+(seed%103)*.038;
  const band=Math.min(1,Math.max(0,(Math.sin(phase)+.22)*.98));
  const altitude=Math.min(1,Math.max(0,(660-y)/320),.24+Math.max(0,y)/75);
  const arrival=Math.min(1,Math.max(0,(t-12)/12));
  return arrival*altitude*band*band*(3-2*band);
}
