import type {PacificMap} from '../world/PacificMaps';
import {profileKey,profilesSessionOnly} from './Profiles.ts';

export const DISPATCH_ROUTES=[
  {id:'storm',title:'Eye of the Storm'},
  {id:'wildfire',title:'Fireline'},
  {id:'relief',title:'Island Lifeline'},
] as const;
export type DispatchRoute=typeof DISPATCH_ROUTES[number]['id'];
export type DispatchMission='fire'|'hurricane'|'search'|'cargo'|'emergency'|'canyon';
type Result={mission:DispatchMission,success:boolean,score:number};
export type DispatchState={
  route:DispatchRoute,title:string,token:string,step:1|2|3,next?:DispatchMission,
  map:PacificMap,seed:number,brief:string,sessionOnly:boolean,
  results:Result[],wins:number,score:number,complete:boolean,summary:string,
};

// Each row has two possible follow-ups. A success selects 2i+1, a setback
// selects 2i+2. All four final flights end the operation, even on a loss.
type Flight=[DispatchMission,PacificMap,string];
const routes:Record<DispatchRoute,Flight[]>={
  storm:[
    ['hurricane','reach','Sample the eye before the storm reaches the relief fleet.'],
    ['cargo','coral','Your readings opened a relief corridor. Fly supplies to the depots.'],
    ['search','spires','The fleet lost contact with a launch in the storm. Find the raft.'],
    ['search','lagoon','The depots are stocked. A fishing crew is still missing offshore.'],
    ['emergency','lagoon','The delivery fell through. Bring the damaged aircraft down on one engine.'],
    ['canyon','fjord','Crew aboard. Scout a low route out for the remaining rescue flights.'],
    ['cargo','rift','The search continues by boat. Supply the shore teams before nightfall.'],
  ],
  wildfire:[
    ['fire','spires','Hold the fire back from the village while families head for the shore.'],
    ['search','lagoon','The village is safe. Find the last evacuation raft.'],
    ['cargo','coral','The front broke through. Supply the evacuation depots.'],
    ['cargo','rift','The last raft is in. Resupply the crews rebuilding the valley.'],
    ['canyon','fjord','Smoke closed the search area. Scout the channel for a second approach.'],
    ['canyon','reach','Ground crews have supplies. Check the low route through the ridges.'],
    ['emergency','lagoon','The supply run failed. Put the stricken aircraft down between the buoys.'],
  ],
  relief:[
    ['cargo','lagoon','Reopen the island supply line with two depot deliveries.'],
    ['canyon','rift','The depots are open. Survey a shortcut through the valley.'],
    ['search','coral','A supply boat took over the run and went missing. Locate its crew.'],
    ['fire','reach','The shortcut is clear. Join the water bombers protecting the village.'],
    ['hurricane','spires','The pass is closed. Sample the storm threatening the offshore route.'],
    ['fire','fjord','The crew is safe. A new fire threatens the coastal settlement.'],
    ['emergency','spires','A patrol boat has taken over the search. Land on the remaining engine.'],
  ],
};

// Save only the route, run identifier and completed outcomes. Rebuild the
// next flight and totals rather than trusting mission IDs or cached scores.
type Save={route:DispatchRoute,run:number,outcomes:[boolean,number][]};
const key='mayday.dispatch.v1';
const pending=new Map<string,string|null>();
const maxScore=1_000_000_000;
function valid(data:Save){
  return DISPATCH_ROUTES.some(r=>r.id===data?.route) && Number.isSafeInteger(data.run) &&
    data.run>=0 && data.run<=0xffffffff && Array.isArray(data.outcomes) && data.outcomes.length<=3 &&
    data.outcomes.every(row=>Array.isArray(row) && row.length===2 && typeof row[0]==='boolean' &&
      Number.isSafeInteger(row[1]) && row[1]>=0 && row[1]<=maxScore);
}
function load(id:string):Save|undefined{
  try{
    const raw=pending.has(id)?pending.get(id):localStorage.getItem(profileKey(key,id));
    if(!raw || raw.length>512)return;
    const data=JSON.parse(raw);
    if(valid(data))return data;
  }catch{/* Missing or unreadable saves leave the route picker available. */}
}
function save(id:string,data?:Save){
  const raw=data?JSON.stringify(data):null;
  if(!profilesSessionOnly()){
    try{
      if(raw===null)localStorage.removeItem(profileKey(key,id));
      else localStorage.setItem(profileKey(key,id),raw);
      pending.delete(id);
      return;
    }catch{/* Keep progress playable for this tab even when storage fills. */}
  }
  pending.set(id,raw);
}

function describe(id:string,{route,run,outcomes}:Save):DispatchState{
  const title=DISPATCH_ROUTES.find(r=>r.id===route)!.title;
  let index=0,wins=0,score=0;
  const results=outcomes.map(([success,points])=>{
    const [mission]=routes[route][index];
    wins+=Number(success);
    score+=points;
    if(index<3)index=2*index+(success?1:2);
    return {mission,success,score:points};
  });
  const step=results.length===0?1:results.length===1?2:3;
  const complete=results.length===3;
  const [mission,map,orders]=routes[route][index];
  const summary=(complete?'Operation complete':'Flight '+step+' of 3')+' · '+wins+'/3 successful · '+score+' pts';
  return {route,title,token:[id,route,run,results.length].join(':'),step,next:complete?undefined:mission,
    map,seed:(run+Math.imul(index,0x9e3779b9))>>>0,brief:complete?summary:orders,
    results,wins,score,complete,summary,sessionOnly:pending.has(id)};
}

export function dispatchRead(id:string){
  const data=load(id);
  return data && describe(id,data);
}
export function dispatchPreview(id:string,route:DispatchRoute):DispatchState{
  const preview=describe(id,{route,run:0,outcomes:[]});
  return {...preview,token:'',sessionOnly:profilesSessionOnly() || pending.has(id)};
}
export function dispatchStart(id:string,route:DispatchRoute='storm'):DispatchState{
  const prior=load(id);
  const random=Math.floor(Math.random()*0x100000000);
  const run=prior?.run===random?(random+1)>>>0:random;
  const data:Save={route,run,outcomes:[]};
  save(id,data);
  return describe(id,data);
}
export function dispatchFinish(id:string,token:string,success:boolean,score=0){
  const data=load(id);
  if(!data)return;
  const state=describe(id,data);
  if(state.complete || token!==state.token || typeof success!=='boolean')return state;
  const points=Number.isFinite(score)?Math.max(0,Math.min(maxScore,Math.round(score))):0;
  data.outcomes.push([success,points]);
  save(id,data);
  return describe(id,data);
}
export function dispatchReplay(id:string){
  const prior=load(id);
  return prior && dispatchStart(id,prior.route);
}
export function dispatchClear(id:string){save(id);}
