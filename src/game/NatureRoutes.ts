import type {PacificMap} from '../world/PacificMaps';
import {evacRoute} from './EvacRoutes.ts';

export type FieldMode='hurricane'|'search'|'emergency'|'canyon'|'cargo';
export type Fix={x:number,y:number,z:number};
export type Passage=Fix & {nx:number,nz:number,radius:number,name:string};
type Point={x:number,z:number};
export const metres=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
export const heading=(a:Point,b:Point)=>Math.atan2(a.x-b.x,a.z-b.z);
export const blend=(a:number,b:number,f:number)=>a+(b-a)*f;

// A course's first point is the spawn. Use long water corridors for the
// flying boat's 32 m span. Heights select each arch's actual opening.
const channels:Record<PacificMap,number[][]>={
  fjord:[
    [300,68,4530],[505,61,3760],[330,49,3050],[-20,46,2420],[-365,55,1830],
    [-405,60,1170],[-240,44,530],[120,41,-140],[410,60,-770],[395,63,-1440],
    [142,55,-2050],[-225,46,-2650],[-465,39,-3240],[-445,51,-3900],[-244,56,-4600]
  ],
  rift:[
    [-4650,64,110],[-3960,59,350],[-3250,54,410],[-2590,46,215],[-1980,39,-155],
    [-1310,55,-450],[-650,63,-530],[40,57,-340],[650,43,-10],[1240,51,370],
    [1910,66,490],[2590,53,340],[3250,45,-10],[3910,40,-315],[4600,51,-330]
  ],
  reach:[
    [-4150,60,2020],[-3480,58,1640],[-2850,52,1480],[-2150,49,1540],
    [-1510,39,1670],[-820,49,1610],[-275,55,1240],[140,62,690],[245,51,25],
    [43,44,-615],[-185,39,-1270],[-192,55,-1980],[55,60,-2580],[560,46,-3090],[1270,50,-3300]
  ],
  lagoon:[
    [-2900,58,1200],[-2330,55,1320],[-1650,51,1170],[-1090,42,870],[-550,39,670],
    [55,55,655],[710,60,800],[1320,48,750],[1770,41,270],[1760,47,-340],
    [1530,58,-905],[1100,60,-1380],[480,53,-1590],[-165,46,-1570],[-800,41,-1360]
  ],
  coral:[
    [-2680,55,-890],[-2110,55,-1200],[-1430,43,-1190],[-990,40,-1480],[-490,55,-1630],
    [200,63,-1510],[850,47,-1380],[1390,43,-1130],[1710,59,-535],[1650,60,65],
    [1340,49,630],[870,39,1140],[325,46,1390],[-320,59,1460],[-965,55,1300]
  ],
  spires:[
    [-1930,62,1510],[-1300,61,1620],[-750,52,1460],[-222,43,1050],[90,40,540],
    [90,55,-100],[62,61,-600],[64,52,-1190],[341,42,-1720],[912,45,-1900],
    [1510,55,-1650],[1840,64,-1060],[1680,49,-425],[1490,40,240],[1590,53,905]
  ]
};

function passage(p:Fix,before:Point,after:Point,radius:number,name:string):Passage{
  const length=metres(before,after);
  return {...p,nx:(after.x-before.x)/length,nz:(after.z-before.z)/length,radius,name};
}

function arches(map:PacificMap,seed:number){
  const points=channels[map].map(([x,y,z])=>({x,y,z}));
  if(seed&1)points.reverse();
  return {origin:points[0],gates:points.slice(1).map((p,i)=>
    passage(p,points[i],points[i+2]??p,92,'Arch '+(i+1)))};
}

function storm(map:PacificMap,seed:number){
  // Fly one transect and a reciprocal at a different elevation. The
  // turn is outside the eyewall so even a steady 25° bank can line up.
  const dir=seed&1?-1:1;
  const side=seed&2?-1:1;
  const xy=(u:number,v:number,y:number)=>map==='rift'?
    {x:u*dir,y,z:v*side}:{x:v*side,y:y+(map==='reach'?155:0),z:u*dir};
  const origin=xy(1690,-95,375);
  const points:[Fix,string,number][]=[
    [xy(570,-95,375),'Near eyewall',178],
    [xy(0,-75,335),'Eye sounding',185],
    [xy(-570,-55,300),'Far eyewall',178],
    [xy(-1330,-255,340),'Break out',275],
    [xy(-2150,-335,410),'Outer band',320],
    [xy(-2630,255,465),'Turn back',340],
    [xy(-1840,690,505),'High approach',340],
    [xy(-570,145,485),'High eyewall',185],
    [xy(0,85,455),'Eye sounding',180],
    [xy(570,30,420),'Last reading',172],
    [xy(1520,-130,390),'Clear the storm',280]
  ];
  const gates=points.map(([point,label,r],i)=>
    passage(point,points[i-1]?.[0]??origin,points[i+1]?.[0]??point,r,label));
  return {origin,gates};
}

type Ground=(x:number,z:number)=>number;
function bestRun(map:PacificMap,seed:number,ground:Ground){
  // Keep the raft and the entire final approach in clear water. A route
  // safe at cruise height might graze a shoal on a single-engine approach.
  let best=evacRoute(map,seed).pickups.slice(0,2);
  for(let n=0;n<48;n++){
    const [a,b,c]=evacRoute(map,seed+n).pickups;
    for(const [p,q] of [[a,b],[b,c]]){
      const length=metres(p,q);
      if(length>metres(best[0],best[1]))best=[p,q];
      if(length<1530)continue;
      const dx=(q.x-p.x)/length,dz=(q.z-p.z)/length;
      let safe=true;
      for(let s=0;s<=1350 && safe;s+=15)for(let t=-85;t<=85;t+=17){
        const x=p.x+s*dx-t*dz,z=p.z+s*dz+t*dx;
        if(ground(x,z)>-1 || Math.hypot(x,z-260)<50){safe=false;break;}
      }
      if(safe)return [p,q];
    }
  }
  return best;
}

// Surveyed dispatches from the flying-boat chart. The usual evacuation
// route checks A→B→C. Freight pilots can also fly A→C, so this list covers
// only triangles with a clear direct lane and room to depart either site.
export const freightCharts:Record<PacificMap,number[]>={
  lagoon:[0,1,2,5,7,9,10,17,22,31,32,39],
  spires:[5,9,10,31,32,39],
  reach:[0,1,2,5,7,8,9,10,11,13,17,20,22,31,32,35,39,48],
  coral:[1,2,7,17,22],
  fjord:[0,1,2,5,7,8,9,10,11,17,20,22],
  rift:[0,1,2,5,7,8,9,10,11,13,17,20,22,31,32,35,39,48]
};

function freight(map:PacificMap,seed:number){
  const keys=freightCharts[map];
  const route=evacRoute(map,keys[Math.floor((seed>>>0)/3)%keys.length]).pickups;
  const origin={x:0,y:0,z:130};
  origin.y=Math.min(86,Math.max(25,metres(origin,route[0])*.056));
  const gates=route.map((p,i)=>passage({...p,y:1},route[i-1]??origin,p,80,p.name));
  return {origin,gates};
}

export function itinerary(mode:FieldMode,map:PacificMap,seed:number,ground:Ground){
  if(mode==='canyon')return arches(map,seed);
  if(mode==='hurricane')return storm(map,seed);
  if(mode==='cargo')return freight(map,seed);
  // These two legs have already been surveyed for shallow coastal water,
  // approach clearance and ship separation in the evacuation charts.
  const [from,to]=bestRun(map,seed,ground);
  const d=metres(from,to), dx=(to.x-from.x)/d, dz=(to.z-from.z)/d;
  if(mode==='emergency'){
    const distance=Math.min(1030,d-370);
    const origin={x:from.x,y:Math.min(66,distance*.052),z:from.z};
    const site={x:from.x+dx*distance,y:1,z:from.z+dz*distance};
    return {origin,gates:[passage(site,from,to,82,'Rescue lane')]};
  }
  const length=Math.min(3400,d);
  const origin={x:to.x-dx*length,y:137,z:to.z-dz*length};
  const site={x:to.x,y:1,z:to.z};
  return {origin,gates:[passage(site,from,to,68,to.name)]};
}
