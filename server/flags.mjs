// Use the two outer Island Hop sites, clear of the highland ridges.
export function createFlags(map){
  // Fjord's red launch deck is at the positive end of the channel.
  const base=side=>map==='fjord'?{x:0,z:-side*1300}:
    map==='rift'?{x:side*1300,z:0}:{x:side*650,z:1126};
  return {red:0,blue:0,goal:3,radius:240,ceiling:1000,bases:{red:base(-1),blue:base(1)}};
}

const other=team=>team==='red'?'blue':'red';
const label=team=>team==='red'?'Red':'Blue';

function inside(row,base,flags){
  const [x,y,z]=row.pose;
  return !row.onWater && y>=10 && y<=flags.ceiling &&
    (x-base.x)**2+(z-base.z)**2<=flags.radius**2;
}

// Resolve after damage. A flag belongs to one aircraft life, never a socket's
// replacement or a respawn. Only the public carrier id enters the snapshot.
export function advanceFlags(a,now,livePoseMs){
  const f=a.flags;
  let message='';
  function announce(line){
    message=message?message+' · '+line:line;
  }
  const eligible=r=>r?.hp && !r.bailed && !r.onDeck && r.pose && r.at>=r.shield && now-r.at<=livePoseMs;
  for(const row of a.rows.values()){
    const enemy=other(row.team),base=f.bases[enemy];
    const entered=eligible(row) && inside(row,base,f);
    // A second pilot parked in the circle must fly out and back in after
    // the flag returns. Never chain a pickup and a return in one tick.
    if(entered && row.flagEntry!==row.life && !base.carrier){
      base.carrier=row.id;
      row.flagLife=row.life;
      announce(row.name+' took the '+label(enemy)+' flag');
    }
    row.flagEntry=entered?row.life:undefined;
  }
  for(const team of ['red','blue']){
    const base=f.bases[team];
    if(!base.carrier)continue;
    const row=a.rows.get(base.carrier),enemy=other(team);
    if(!eligible(row) || row.team!==enemy || row.flagLife!==row.life){
      announce(label(team)+' flag returned to base');
    }else if(inside(row,f.bases[enemy],f)){
      f[enemy]++;
      const captures=f.captures??=Object.create(null);
      captures[row.id]=(captures[row.id]??0)+1;
      announce(row.name+' scored for '+label(enemy)+' ('+f[enemy]+'/'+f.goal+')');
    }else continue;
    if(row)row.flagLife=undefined;
    delete base.carrier;
  }
  if(message){
    a.feed=message;
    a.until=now+4500;
  }
  // Resolve both bases before declaring a winner, including simultaneous runs.
  if(f.red>=f.goal || f.blue>=f.goal)return f.red===f.blue?'draw':f.red>f.blue?'red':'blue';
}
