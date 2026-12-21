// Quick Play is driven by the same clock as the arena. No room timers or
// browser timeouts survive a stop, a host transfer or an offline pause.
const maps=['lagoon','spires','coral','reach','fjord','rift'];
const modes=['ffa','teams','carrier','control','hop'];
const weather=['golden_clear','dynamic','tropical_squall'];
const aircraft=['spitfire','mustang','zero','corsair'];
const replayMs=4000, votingMs=15000;

function configure(base,round,{map,mode,weather,model}){
  const teams=mode!=='ffa';
  // A single Quick Play roster splits across the two teams in the same
  // interleaved order used by botRoster. Keep the original for later FFA.
  const {pool}=base;
  const split=teams && pool.allies===undefined;
  const allies=teams?(pool.allies??Math.floor(pool.count/2)):0;
  const enemies=pool.count-(split?allies:0);
  const enemyModels=split?pool.models.filter((_,i)=>!(i%2)):pool.models;
  const allyModels=split?pool.models.filter((_,i)=>i%2):base.allyModels;
  return {...base,map,model,teams,control:mode==='control'||mode==='hop',
    rotating:mode==='hop',carrierStart:mode==='carrier',minutes:5,killLimit:0,
    manualRespawn:true,ffaLimits:true,allies,enemies,enemyModels,allyModels,
    quickPlay:{round,mode,weather}};
}

export function firstRound(settings,allies){
  const {map,teams,carrierStart,control,rotating}=settings;
  const mode=!teams?'ffa':carrierStart?'carrier':rotating?'hop':control?'control':'teams';
  const models=Array.from({length:settings.enemies},(_,i)=>settings.enemyModels[i%settings.enemyModels.length]);
  const pool={count:settings.enemies,models,allies};
  return configure({...settings,pool},1,{map,mode,weather:weather[0],
    model:carrierStart?'corsair':settings.model});
}

function choices(a){
  const {mode,round}=a.settings.quickPlay;
  return [1,2,3].map(offset=>{
    const next=modes[(modes.indexOf(mode)+offset)%modes.length];
    return {map:maps[(maps.indexOf(a.map)+offset)%maps.length],mode:next,
      weather:weather[(round+offset-1)%weather.length],
      model:next==='carrier'?'corsair':aircraft[(round+offset-2)%aircraft.length]};
  });
}

export function castVote(a,id,choice,now){
  const vote=a.settings.quickPlay?.vote;
  if(!vote || now>=a.voteEnd || !Number.isInteger(choice) || choice<0 || choice>=vote.options.length)return;
  vote.ballots[id]=choice;
}

export function advancePlaylist(a,now){
  const state=a.settings.quickPlay;
  if(!state.vote){
    a.replayEnd??=now+replayMs;
    if(now<a.replayEnd)return;
    // If the CPU stalled during the replay, still give a full voting period.
    a.voteEnd=now+votingMs;
    state.vote={seconds:15,options:choices(a),ballots:Object.create(null)};
    a.finalBroadcast=undefined;
    return;
  }
  const {options,ballots}=state.vote;
  state.vote.seconds=Math.max(0,Math.ceil((a.voteEnd-now)/1000));
  for(const id of Object.keys(ballots))if(!a.rows.has(id))delete ballots[id];
  if(now<a.voteEnd)return;
  const counts=[0,0,0];
  for(const i of Object.values(ballots))counts[i]++;
  // The first option follows the normal map and mode rotation. If tied,
  // prefer the earliest tied option, never a lower-ranked or unvoted one.
  const winner=counts.indexOf(Math.max(...counts));
  return configure(a.settings,state.round+1,options[winner]);
}
