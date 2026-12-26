/** Optional additions to v1 flights. Old logbooks retain their exact shape. */
export const serviceAwards=[
  {id:'deck',name:'Deckhand',goal:'Catch a carrier wire and stop on deck.'},
  {id:'ditch',name:'Ditching Expert',goal:'Complete an emergency water landing.'},
  {id:'low',name:'Under the Radar',goal:'Fly 10 km below 30 m above land or water.'},
  {id:'glide',name:'The Sound of Silence',goal:'Glide at idle for 10 seconds, then land safely.'},
  {id:'prayer',name:'On a Prayer',goal:'Land safely with both engines disabled.'},
  {id:'wing',name:'One Wing Wonder',goal:'Stay airborne for 30 seconds with major wing damage.'},
  {id:'storm',name:'Storm Rider',goal:'Fly through 1 km of severe storm and emerge safely.'},
  {id:'guardian',name:'Guardian Angel',goal:'Rescue a downed human pilot.'},
  {id:'crew',name:'Band of Brothers',goal:'Win a mission with human pilot, gunner and operations crew.'},
  {id:'survivor',name:'The Last One Home',goal:'Win a team battle as your side’s only surviving pilot.'},
] as const;
export type AwardId=typeof serviceAwards[number]['id'];
export type ServiceRecord={awards?:AwardId[],lowMetres?:number,landings?:number,peakMetres?:number};
const limits={lowMetres:1e12,landings:1e7,peakMetres:100000};
const keys=Object.keys(limits) as (keyof typeof limits)[];

export function normalizeService(raw:unknown):ServiceRecord|undefined{
  if(!raw || typeof raw!=='object' || Array.isArray(raw))return;
  const clean:ServiceRecord={};
  for(const [key,v] of Object.entries(raw)){
    if(key==='awards'){
      if(!Array.isArray(v) || !v.length || v.length>serviceAwards.length ||
         !v.every(id=>serviceAwards.some(a=>a.id===id)) || new Set(v).size!==v.length)return;
      clean.awards=[...v];
    }else if(key==='lowMetres'||key==='landings'||key==='peakMetres'){
      if(!Number.isSafeInteger(v)||v<0||v>limits[key])return;
      clean[key]=v;
    }else return;
  }
  return Object.keys(clean).length?clean:undefined;
}

export function mergeService(a?:ServiceRecord,b?:ServiceRecord):ServiceRecord|undefined{
  if(!a&&!b)return;
  const combined:ServiceRecord={};
  for(const key of keys){
    if(a?.[key]===undefined && b?.[key]===undefined)continue;
    const x=a?.[key]??0,y=b?.[key]??0;
    combined[key]=Math.min(limits[key],key==='peakMetres'?Math.max(x,y):x+y);
  }
  const awards=new Set([...(a?.awards??[]),...(b?.awards??[])]);
  if((combined.lowMetres??0)>=10000)awards.add('low');
  if(awards.size)combined.awards=[...awards];
  return combined;
}
