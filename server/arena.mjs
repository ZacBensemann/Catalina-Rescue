// One clock and one damage authority per arena. Clients integrate their
// own aircraft. The relay owns lives, projectile travel and scoring.
import {randomUUID} from 'node:crypto';
const pilot=(room,p)=>p.id===room.hostId || (p.seat==='wingman' && p.ready);
const finite=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<1e5);
function multicast(room,kind,data,except){
  const wire=JSON.stringify({t:'evt',kind,data});
  for(const p of room.players.values())if(p.id!==except && pilot(room,p))
    p.sendRawText(wire,{droppable:kind==='arenaState'});
}

export function arenaEvent(room,client,kind,data,now=Date.now()){
  if(typeof kind!=='string'||!kind.startsWith('arena'))return false;
  if(kind==='arenaOpen' || kind==='arenaStop'){
    if(room.hostId!==client.id)return true;
    if(kind==='arenaStop'){
      if(room.arena)multicast(room,'arenaClosed',{id:room.arena.id});
      room.arena=null;
    }else if(['lagoon','coral','reach','spires'].includes(data?.map) &&
      [...room.players.values()].every(p=>p===client || (p.ready&&p.seat!=='none')) &&
      [...room.players.values()].some(p=>p.seat==='wingman')){
      const teams=data.teams===true?{red:0,blue:0}:undefined;
      room.arena={id:randomUUID(),map:data.map,teams,rows:new Map(),returns:new Map(),bullets:[],time:now,feed:'',serial:0};
      tickArena(room,now);
    }else client.sendJson({t:'error',code:'NOT_READY',message:'Arena requires a ready wingman.'});
    return true;
  }
  const a=room.arena,r=a?.rows.get(client.id);
  if(!a || !r || !pilot(room,client) || data?.id!==a.id || data.life!==r.life || !r.hp)return true;
  if(kind==='arenaPose' && finite(data.pose,10) && now-r.at>=25){
    r.pose=data.pose;r.at=now;
  }
  if(kind==='arenaCrash')down(a,r,null,now);
  if(kind==='arenaShot' && r.pose && now-r.at<600 && now>=r.next && finite(data.shot,6)){
    const [x,y,z,u,v,w]=data.shot;
    if(Math.hypot(x-r.pose[0],y-r.pose[1],z-r.pose[2])>65 || Math.abs(Math.hypot(u,v,w)-1)>.01)return true;
    r.next=now+65;
    a.bullets.push({x,y,z,u,v,w,owner:r.id,start:now,at:now});
    multicast(room,'arenaTracer',{id:a.id,shot:data.shot},r.id);
  }
  return true;
}

function down(a,r,killer,now){
  r.hp=0;r.deaths++;r.back=now+5000;
  if(killer){
    killer.kills++;
    if(a.teams)a.teams[killer.team]++;
  }
  a.feed=killer?killer.name+' downed '+r.name:r.name+' crashed';
  a.until=now+4500;
}

export function tickArena(room,now=Date.now()){
  const a=room.arena;
  if(!a)return;
  for(const [id,row] of a.rows){
    const p=room.players.get(id);
    if(p && pilot(room,p) && (p.scoreId??id)===row.scoreId)continue;
    // Release the slot but don't let a seat change repair the hull, renew
    // protection, skip a respawn delay or erase the pilot's record.
    const {kills,deaths,back,hp,shield,next,team}=row;
    a.returns.set(row.scoreId,{kills,deaths,back,hp,shield,next,team});
    if(a.returns.size>80)a.returns.delete(a.returns.keys().next().value); // 64 tickets + 16 seated
    a.rows.delete(id);
  }
  for(const p of room.players.values()){
    if(!pilot(room,p))continue;
    let r=a.rows.get(p.id);
    if(!r){
      let slot=0;
      while([...a.rows.values()].some(other=>other.slot===slot))slot++;
      const scoreId=p.scoreId??p.id;
      const saved=a.returns.get(scoreId);
      a.returns.delete(scoreId);
      r={id:p.id,scoreId,slot,kills:0,deaths:0,next:0,life:0,hp:0,at:0,pose:null,...saved};
      if(r.hp)r.life=++a.serial;
      a.rows.set(p.id,r);
    }
    r.name=p.name;
    if(!r.hp && !(r.back>now)){
      r.life=++a.serial;r.hp=100;r.pose=null;r.at=0;r.back=0;r.shield=now+2000;
    }
  }
  if(a.teams){
    // Count returning pilots first, even if they joined after new arrivals.
    let balance=0;
    for(const r of a.rows.values())balance+=r.team==='red'?1:r.team==='blue'?-1:0;
    for(const r of a.rows.values())if(!r.team){
      r.team=balance<=0?'red':'blue';
      balance+=r.team==='red'?1:-1;
    }
  }
  a.bullets=a.bullets.filter(b=>{
    const shooter=a.rows.get(b.owner);
    if(now-b.start>3600 || !shooter)return false;
    const length=(now-b.at)*.25;
    b.at=now;
    for(const r of a.rows.values()){
      if(!r.hp || !r.pose || r.id===b.owner || r.shield>now || now-r.at>750)continue;
      if(a.teams && r.team===shooter.team)continue;
      const x=r.pose[0]-b.x,y=r.pose[1]-b.y,z=r.pose[2]-b.z;
      const t=Math.min(length,Math.max(0,x*b.u+y*b.v+z*b.w));
      if((x-t*b.u)**2+(y-t*b.v)**2+(z-t*b.w)**2>110.25)continue;
      r.hp-=14;
      if(r.hp<=0)down(a,r,shooter,now);
      return false;
    }
    b.x+=b.u*length;b.y+=b.v*length;b.z+=b.w*length;
    return true;
  });
  const rows=Array.from(a.rows.values(),r=>({
    id:r.id,slot:r.slot,team:r.team,life:r.life,hp:r.hp,kills:r.kills,deaths:r.deaths,
    pose:now-r.at<1000?r.pose:null,seconds:Math.max(0,Math.ceil((r.back-now)/1000))
  }));
  multicast(room,'arenaState',{id:a.id,map:a.map,teams:a.teams,rows,feed:now<a.until?a.feed:''});
}
