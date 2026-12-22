const durations=new Set([1,3,5,7,10,15]);

// Deaths and seat order break display ties only, never a match tie.
export function soloLeader(a){
  let best=-1,leader;
  for(const row of a.rows.values()){
    const score=row.kills;
    if(score>best){best=score;leader=row;}
    else if(score===best)leader=undefined;
  }
  return leader;
}

// The relay's elapsed wall clock is independent of rendering and of the
// simulation step cap. Resolve the last tick's hits before checking time.
export function roundClock(a,now){
  if(a.finalClock)return a.finalClock;
  const minutes=a.settings.minutes;
  const timed=durations.has(minutes);
  const remaining=timed?Math.max(0,Math.ceil((a.started+minutes*60000-now)/1000)):undefined;
  let overtime=!!a.clock?.overtime;
  if(!a.teams && !a.winner && (a.killLimit || remaining===0)){
    const leader=soloLeader(a);
    if(leader && (remaining===0 || leader.kills>=a.killLimit)){
      a.winner='ffa';
      a.winnerId=leader.id;
      a.winnerName=leader.name;
      a.bullets.length=0;
    }else if(remaining===0)overtime=true;
  }
  if(!timed)return;
  if(a.teams && !remaining && !a.winner){
    const score=a.flags??a.zone??a.teams;
    if(a.flags && score.red===score.blue)a.winner='draw';
    else if(score.red===score.blue)overtime=true;
    else a.winner=score.red>score.blue?'red':'blue';
  }
  if(a.clock?.seconds!==remaining || a.clock.overtime!==overtime)a.clock={seconds:remaining,overtime};
  if(a.winner)a.finalClock=a.clock;
  return a.clock;
}
