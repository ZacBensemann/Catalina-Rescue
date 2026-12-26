import {rescueGround,rescueWaterLevel} from './rescue-ground.mjs';

function dryLand(map,x,z){
  return rescueGround(map,x,z)>rescueWaterLevel(map,x,z);
}

// Preserve the wreck pose for replays. A flooded hull leaves its pilot
// directly on the water, with no inherited momentum or canopy descent.
export function startRescue(r,now,map){
  if(r.bot || r.rescue || !r.pose)return;
  let [x,y,z,,,,,vx,,vz]=r.pose;
  if(r.sunk){
    // advanceFlood already validated fresh water contact, including for
    // legacy clients. Reject a reported waterline inside mapped terrain.
    if(r.model!=='catalina' || r.onWater===false || dryLand(map,x,z))return;
    x=Math.round(x*10)/10;
    z=Math.round(z*10)/10;
    if(dryLand(map,x,z))return;
    // Float clear of the sinking wing. Prefer the bow so that the wreck
    // remains visible behind the survivor. Never move a raft across a beach.
    const course=Math.atan2(vx,-vz);
    for(const offset of [0,Math.PI/2,-Math.PI/2,Math.PI]){
      const dx=Math.sin(course+offset),dz=-Math.cos(course+offset);
      let clear=true;
      for(let i=1;i<=24;i++){
        if(dryLand(map,x+i*dx,z+i*dz)){clear=false;break;}
      }
      if(!clear)continue;
      const px=Math.round((x+24*dx)*10)/10,pz=Math.round((z+24*dz)*10)/10;
      if(dryLand(map,px,pz))continue;
      x=px;z=pz;
      break;
    }
    y=vx=vz=0;
  }
  const heading=vx||vz?Math.atan2(vx,-vz):0;
  const speed=Math.min(95,Math.hypot(vx,vz));
  r.rescue={x,y,z,map,heading,speed,at:now,until:now+120000,
    // A long freefall precedes the final canopy descent at high altitude.
    fast:Math.max(0,y-160),rate:Math.max(24,(y-160)/70),
    turn:0,turnUntil:now,signal:0,progress:0};
}

function move(s,now){
  // Bound integration steps across reconnects to catch intervening ridges.
  while(!s.onLand && s.y>0 && now>s.at){
    integrate(s,Math.min(now,s.at+250));
    const ground=rescueGround(s.map,s.x,s.z);
    const water=rescueWaterLevel(s.map,s.x,s.z);
    if(water>0 && s.y<=water){
      // Zero is the raft state on the wire. The renderer samples the lake
      // surface at this location, while airborne poses stay in world metres.
      s.y=0;
      s.x=Math.round(s.x*10)/10;
      s.z=Math.round(s.z*10)/10;
    }else if(ground>0 && s.y<=ground){
      s.onLand=true;
      s.y=ground;
      s.signal=0;
    }
  }
}

function integrate(s,now){
  // A held input expires even if a release packet never arrives. Integrate
  // only to touchdown so a stalled tick cannot push a raft across the bay.
  const dt=(now-s.at)/1000;
  const fast=Math.min(s.fast/s.rate,dt);
  const slow=Math.min((s.y-s.fast)/8,dt-fast);
  const time=fast+slow;
  const steer=Math.min(time,Math.max(0,(s.turnUntil-s.at)/1000));
  const change=steer*s.turn*1.45;
  const forward=s.heading+change/2;
  const glide=s.heading+change;
  const opening=(s.speed-6)*(1-Math.exp(-2*time))/2;
  s.x+=2.3*time+(6*steer+opening)*Math.sin(forward)+6*(time-steer)*Math.sin(glide);
  s.z-=1.1*time+(6*steer+opening)*Math.cos(forward)+6*(time-steer)*Math.cos(glide);
  s.speed=6+(s.speed-6)*Math.exp(-2*time);
  s.heading=glide;
  s.y=Math.max(0,s.y-s.rate*fast-8*slow);
  s.fast=Math.min(s.y,Math.max(0,s.fast-s.rate*fast));
  if(s.y<.001){
    s.y=0;
    // The advertised pickup circle must match the referee's at its edge.
    s.x=Math.round(s.x*10)/10;
    s.z=Math.round(s.z*10)/10;
  }
  s.at=now;
}

export function releasePickup(s){
  s.by=s.life=s.start=s.last=undefined;
  s.progress=0;
}

export function rescueInput(r,kind,data,now){
  const s=r.rescue;
  if(!s || !(r.bailed || r.sunk) || r.hp || r.launch || s.savedBy || s.onLand || now>=s.until)return;
  if(kind==='arenaSignal'){
    s.signal=s.signal?0:Math.ceil((s.until-now)/1000);
    releasePickup(s);
  }else if(s.y>0 && Number.isFinite(data.turn) && Math.abs(data.turn)<=1){
    move(s,now);
    s.turn=data.turn;
    s.turnUntil=now+500;
  }
}

function near(s,row,now){
  const p=row.pose;
  const level=p?rescueWaterLevel(s.map,p[0],p[2]):0;
  return row.hp>0 && !row.bot && row.model==='catalina' && row.onWater===true &&
    p && now>=row.shield && now>=row.at && now-row.at<=500 &&
    p[1]>=level-3 && p[1]<=level+7 && Math.abs(p[8])<=4 && p[7]**2+p[9]**2<=12**2 &&
    (p[0]-s.x)**2+(p[2]-s.z)**2<=60**2+1e-8 && level===rescueWaterLevel(s.map,s.x,s.z) && !dryLand(s.map,p[0],p[2]);
}

// A fresh packet may conceal an intervening break in contact between ticks.
export function checkPickup(a,r,previous,now){
  for(const row of a.rows.values()){
    const s=row.rescue;
    if(s?.by===r.id && (now-previous>500 || !near(s,r,now)))releasePickup(s);
  }
}

export function advanceRescue(a,r,now){
  const s=r.rescue;
  if(s.savedBy)return;
  move(s,now);
  if(!s.signal)return;
  s.signal=Math.ceil((s.until-now)/1000);
  if(s.y>0)return;
  // Preserve the current crew's hold when a second aircraft taxis closer.
  let pilot=s.by && a.rows.get(s.by);
  if(!pilot || pilot.life!==s.life || !near(s,pilot,now) || now-s.last>500){
    if(s.by)releasePickup(s);
    for(const other of a.rows.values()){
      if(other.team!==r.team || !near(s,other,now))continue;
      pilot=other;
      s.by=other.id;
      s.life=other.life;
      s.start=now;
      break;
    }
    if(!s.by)return;
  }
  s.last=now;
  s.progress=Math.min(1,(now-s.start)/3000);
  if(s.progress<1)return;
  s.savedBy=pilot.id;
  s.signal=0;
  s.by=undefined;
  pilot.rescues=(pilot.rescues??0)+1;
  r.back=now;
  a.feed=pilot.name+' rescued '+r.name;
  a.until=now+4500;
}

export function rescueSnapshot(s){
  return {x:Math.round(s.x*10)/10,y:s.y>0?Math.ceil(s.y*10)/10:0,z:Math.round(s.z*10)/10,
    signal:s.signal,progress:Math.floor(s.progress*1000)/1000,by:s.by,savedBy:s.savedBy,onLand:s.onLand};
}
