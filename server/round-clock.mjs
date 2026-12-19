const durations=new Set([1,3,5,10,15]);

// The relay's elapsed wall clock is independent of rendering and of the
// simulation step cap. Resolve the last tick's hits before checking time.
export function roundClock(a,now){
  const minutes=a.settings.minutes;
  if(!a.teams || !durations.has(minutes))return;
  if(a.finalClock)return a.finalClock;
  const remaining=Math.max(0,Math.ceil((a.started+minutes*60000-now)/1000));
  let overtime=!!a.clock?.overtime;
  if(!remaining && !a.winner){
    const score=a.zone??a.teams;
    if(score.red===score.blue)overtime=true;
    else a.winner=score.red>score.blue?'red':'blue';
  }
  if(a.clock?.seconds!==remaining || a.clock.overtime!==overtime)a.clock={seconds:remaining,overtime};
  if(a.winner)a.finalClock=a.clock;
  return a.clock;
}
