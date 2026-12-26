import {flagLaunch} from './flag-launch.mjs';
import {teamCarrierSites} from './carrier-sites.mjs';
import {arenaWeapons} from './weapons.mjs';
import {rescueGround} from './rescue-ground.mjs';

const {speed:shotSpeed,lifeSeconds:shotLife}=arenaWeapons.fifty_cal;

// Server-side arena pilots. Distances in metres, dt in seconds, timers in ms.
// Match all sixteen client starts (JoinPosition.ts).
export const wanakaArenaCenter=Object.freeze({x:-18500,z:-6300});
const sectors=[0,8,4,12,2,10,6,14,1,9,5,13,3,11,7,15];
const skills={
  // Beginners lead by three quarters. Allow a shot before the long, shallow
  // turning pass closes, while retaining their slow reaction and short bursts.
  cadet:  {reserve:62,turn:.29,lead:.75,error:.038,range:470,delay:800,interval:210,burst:4,pause:1100,commit:1450,pass:7000},
  veteran:{reserve:64,turn:.39,lead:.91,error:.023,range:570,delay:460,interval:130,burst:6,pause:650,commit:1000,pass:9000},
  ace:    {reserve:67,turn:.48,lead:1,  error:.012,range:720,delay:250,interval:90, burst:9,pause:440,commit:400,pass:11500}
};
const clamp=(x,low,high)=>Math.min(high,Math.max(low,x));
const {sin,cos,atan2,hypot}=Math;

// Keep all pilots on the shared spawn ring at 72 m/s. Once clear the
// faster fighters carry more energy through a pass, but need more room
// to reverse. Reserve is the additional speed margin before climbing.
const catalina={cruise:77,reserve:0,turn:1,pitch:.34,deflection:0};
const aircraft={
  catalina,
  zero:    {cruise:82,reserve:0,turn:1.16,pitch:.41,deflection:.04},
  spitfire:{cruise:87,reserve:2,turn:1.10,pitch:.40,deflection:.10},
  corsair: {cruise:91,reserve:5,turn:.96, pitch:.36,deflection:.13},
  mustang: {cruise:96,reserve:6,turn:1.01,pitch:.38,deflection:.16},
};

// Test reach from the actual muzzle after moving, independently of the
// skill-adjusted steering lead. Allow a tail hit just short of the centre.
function reachable(p,target){
  const q=target.pose,margin=!target.model || target.model==='catalina'?10.5:5;
  const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2],u=q[7],v=q[8],w=q[9];
  // Minimize |offset + velocity*t|² - (shotSpeed*t + margin)².
  // Only a faster aircraft can cross the expanding sphere and leave it
  // again before expiry. In that case also consider the interior minimum.
  const a=u*u+v*v+w*w-shotSpeed**2;
  const b=x*u+y*v+z*w-shotSpeed*margin;
  const c=x*x+y*y+z*z-margin**2;
  const t=a>0?clamp(-b/a,0,shotLife):shotLife;
  return c<=0 || (a*t+2*b)*t+c<=0;
}

// Friendly fire is disabled, but a pilot should still wait when a wingman
// crosses the burst. Check closest approach during the shot's flight.
function wingmanCrossing(bot,rows,now,range,dx,dy,dz){
  if(!bot.team)return false;
  const p=bot.pose;
  for(const ally of rows.values()){
    const q=ally.pose;
    if(ally===bot || ally.team!==bot.team || !ally.hp || !q || now-ally.at>750)continue;
    const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2];
    const u=shotSpeed*dx-q[7],v=shotSpeed*dy-q[8],w=shotSpeed*dz-q[9];
    const t=clamp((x*u+y*v+z*w)/(u*u+v*v+w*w+1),0,range/shotSpeed);
    if((x-t*u)**2+(y-t*v)**2+(z-t*w)**2<17*17)return true;
  }
  return false;
}


// Lower cost wins. Use only visible motion and damage to infer a tail chase.
function onTail(q,p){
  const x=p[0]-q[0],y=p[1]-q[1],z=p[2]-q[2];
  const d2=x*x+y*y+z*z;
  if(d2>570**2 || d2<1)return false;
  const pursuit=q[7]*x+q[8]*y+q[9]*z;
  const escape=p[7]*x+p[8]*y+p[9]*z;
  // Attacker inside a 25 degree cone, ally flying away within 60 degrees.
  return pursuit>0 && escape>0 &&
    pursuit*pursuit>.8214*d2*(q[7]**2+q[8]**2+q[9]**2) &&
    escape*escape>.25*d2*(p[7]**2+p[8]**2+p[9]**2);
}

// Track the last second of motion in close pursuit. A hard break or sudden
// slowdown leaves the attacker committed to the old bank at speed. Do
// not let small changes at the network pose rate repeatedly reset the delay.
function committedPass(s,p,target,distance,now,delay){
  if(s.targetLife!==target.life){
    s.targetLife=target.life;
    s.trackAt=s.commitUntil=undefined;
  }
  if(now<s.commitUntil)return true;
  const q=target.pose;
  if(distance>(target.bot?240:320) || !onTail(p,q) || (s.commitUntil!==undefined && now<s.commitUntil+1800)){
    s.trackAt=undefined;
    return false;
  }
  const u=q[7],v=q[8],w=q[9];
  if(s.trackAt!==undefined && now-s.trackAt<=750){
    const speed=hypot(u,v,w),old=hypot(s.trackU,s.trackV,s.trackW);
    // Fifteen degrees from the recent track, or a 7 m/s loss of speed.
    if(old>25 && (speed<old-7 || u*s.trackU+v*s.trackV+w*s.trackW<.965926*speed*old)){
      s.commitUntil=now+delay;
      s.trackAt=undefined;
      return true;
    }
    const mix=(now-s.trackAt)/(1000+now-s.trackAt);
    s.trackU+=(u-s.trackU)*mix;
    s.trackV+=(v-s.trackV)*mix;
    s.trackW+=(w-s.trackW)*mix;
  }else{
    s.trackU=u;s.trackV=v;s.trackW=w;
  }
  s.trackAt=now;
  return false;
}

// Only used during a single synchronous target selection. Rebuild per pilot:
// an earlier wingman may have changed target or position in this very tick.
const focuses=[],wounded=[];
// Reuse the backing storage across pilots. Only the occupied prefix is
// read, and references to player rows are released after each selection.
let focusCount=0,woundedCount=0;
function releaseWounded(){
  while(woundedCount)wounded[--woundedCount]=undefined;
}
function gatherAllies(bot,rows,now){
  focusCount=0;
  for(const ally of rows.values()){
    if(ally.team!==bot.team || ally.id===bot.id || !ally.hp ||
       !ally.pose || now-ally.at>750)continue;
    if(ally.bot && ally.flight && !(ally.flight.breakUntil>now))focuses[focusCount++]=ally.flight.focus;
    if(bot.team && !(ally.shield>now) && ally.hp<=70)wounded[woundedCount++]=ally;
  }
}

function pressure(id){
  let committed=0;
  for(let i=0;i<focusCount;i++){
    if(focuses[i]===id && ++committed===4)return 3;
  }
  return Math.max(0,committed-1);
}

function teamCost(row,baseCost,ace,d2){
  let cover=1;
  if(d2<=(ace?950:750)**2){
    for(let i=0;i<woundedCount;i++){
      const ally=wounded[i];
      if(!onTail(row.pose,ally.pose))continue;
      // Choose the most urgent rescue. Multiple allies do not stack bonuses.
      if(ally.hp<=42){cover=ace ? .34 : .52;break;}
      cover=ace ? .58 : .74;
    }
  }
  // Allow pairs to attack together, but steer a third pilot toward open targets.
  const crowd=pressure(row.id);
  return baseCost*cover*(1+crowd*(ace ? 3.5 : 3));
}

export function targetCost(bot,row,rows,baseCost,now){
  if(!bot.team || (bot.skill!=='veteran' && bot.skill!=='ace') ||
     row.team===bot.team || row.shield>now)return baseCost;
  gatherAllies(bot,rows,now);
  const p=bot.pose,q=row.pose;
  const cost=teamCost(row,baseCost,bot.skill==='ace',(q[0]-p[0])**2+(q[1]-p[1])**2+(q[2]-p[2])**2);
  releaseWounded();
  return cost;
}

// The 1486 m western ranges demand an earlier climb than the open bay.
// Every corrected Tasman sample fits under these slopes + 11 m. Allow
// 15 m across a cell diagonal, then room for wings and a dive pull-out.
// No raster fetch or terrain sampling in the bot loop.
const tasmanFloor=(x,z)=>Math.min(1660,170+Math.max(-.13*x,.03*x,.08*Math.abs(z)));

const alpineGround=(map,x,z)=>Math.max(0,rescueGround(map,x,z));
// Estimate the height needed now to clear the rising ground ahead at a
// sustainable climb. Reserve space to pull out of a diving pursuit first.
function alpinePath(map,x,z,dx,dz,gradient){
  let required=0;
  for(let d=160;d<=2400;d+=d<960?160:240){
    required=Math.max(required,alpineGround(map,x+dx*d,z+dz*d)+175-gradient*d);
  }
  return required;
}

// Short-range clearance on both wings covers abrupt changes of heading.
// If climbing alone won't clear the ridge, bank towards the lower pass.
// Sample at 5 Hz per pilot, keeping the flight controls smooth every tick.
function alpineScan(map,s,p,loss,now){
  if(now<s.nextScan)return;
  s.nextScan=now+200;
  const x=p[0],z=p[2],dx=-sin(s.yaw),dz=-cos(s.yaw);
  const gradient=Math.max(0,.255-.4*loss);
  const ahead=alpinePath(map,x,z,dx,dz,gradient);
  let floor=Math.max(230,alpineGround(map,x,z)+195,ahead);
  for(let d=240;d<=480;d+=240){
    for(let side=-1;side<=1;side+=2){
      const h=alpineGround(map,x+d*(dx+side*dz),z+d*(dz-side*dx));
      floor=Math.max(floor,h+170-1.414*d*gradient);
    }
  }
  s.alpineFloor=floor;
  if(ahead>p[1] && !(now<s.bankUntil)){
    const left=alpinePath(map,x,z,.6*dx+.8*dz,.6*dz-.8*dx,gradient);
    const right=alpinePath(map,x,z,.6*dx-.8*dz,.6*dz+.8*dx,gradient);
    if(Math.min(left,right)<ahead-45 || ahead>p[1]+120){
      s.alpineTurn=left<right?1:-1;
      s.bankUntil=now+1800;
    }
  }
}

function spawn(bot,flags){
  const lane=bot.reinforce;
  const start=lane?{x:lane[0],y:lane[1],z:lane[2],yaw:lane[3]}:flags && flagLaunch(flags.bases,bot.team,bot.slot);
  bot.reinforce=undefined;
  const yaw=start?.yaw??sectors[bot.slot]*Math.PI/8;
  const center=bot.wanaka?wanakaArenaCenter:undefined;
  bot.pose=[start?.x??(center?.x??0)+460*sin(yaw),start?.y??550,start?.z??(center?.z??0)+460*cos(yaw),0,sin(yaw/2),0,cos(yaw/2),-72*sin(yaw),0,-72*cos(yaw)];
  if(bot.queenstown || bot.wanaka)bot.pose[1]=Math.max(bot.pose[1],alpineGround(bot.wanaka?'wanaka':'queenstown',bot.pose[0],bot.pose[2])+380);
  else if(bot.tasmanArena && start)bot.pose[1]=Math.max(start.y,tasmanFloor(start.x,start.z));
  bot.flight={life:bot.life,yaw,pitch:0,roll:0,speed:72,focus:null,shots:0,fireAt:0,breakUntil:0};
}

// Healthy bots maintain a 395 m floor. A powerless glide can cross a deck,
// so look ahead along the nose and break away from the ship and launch lane.
function clearDeck(site,p,dx,dz){
  const x=site.x-p[0],z=site.z+(site.reverse?100:-100)-p[2];
  const along=x*dx+z*dz,side=x*dz-z*dx;
  if(along<=0 || along>850 || Math.abs(side)>300)return 0;
  return side<0 ? 1 : -1;
}

// Split the active flight, not the spawn slots (which alternate teams).
// The first surviving pilot always runs, including in a one-bot match.
function flagOrder(bot,rows,flags,now){
  const home=flags.bases[bot.team],away=flags.bases[bot.team==='red'?'blue':'red'];
  if(away.carrier===bot.id)return {order:'run',base:home};
  let ahead=0;
  for(const ally of rows.values()){
    if(ally.bot && ally.team===bot.team && ally.hp && ally.slot<bot.slot)ahead++;
  }
  if(ahead%3===1){
    const thief=rows.get(home.carrier);
    if(thief?.hp && thief.pose && now-thief.at<=750)return {order:'attack',target:thief.id};
    return {order:'defend'};
  }
  const pilot=rows.get(away.carrier);
  if(pilot?.hp && pilot.pose && now-pilot.at<=750)return {order:'cover',pilot};
  return {order:'run',base:away};
}

export function flyBot(bot,rows,dt,now,zone,collisions=false,command,carrierStart=false,flags){
  if(!bot.hp)return;
  if(!bot.pose || bot.flight?.life!==bot.life)spawn(bot,flags);
  const s=bot.flight,p=bot.pose,k=skills[bot.skill]??skills.veteran;
  const plane=aircraft[bot.model]??catalina;
  dt=clamp(dt,0,.15); // Never teleport across the arena after a delayed tick.
  let target,best=Infinity,threat,closest=Infinity;
  let intercept,soonest=Infinity;
  const ace=bot.skill==='ace',teamwork=bot.team && (ace || bot.skill==='veteran');
  if(flags && !command)command=flagOrder(bot,rows,flags,now);
  const mode=command?.order;
  const lead=command?.pilot?.pose;
  const center=bot.wanaka?wanakaArenaCenter:undefined;
  const station=zone??flags?.bases[bot.team]??center;
  const run=command?.base;
  const escort=mode==='cover' || mode==='regroup';
  const stationX=escort?lead[0]:station?.x??0,stationZ=escort?lead[2]:station?.z??0;
  const stationY=escort?lead[1]:550;
  if(mode!=='regroup')gatherAllies(bot,rows,now);
  for(const row of rows.values()){
    const q=row.pose;
    if(row.id===bot.id || !row.hp || !q || now-row.at>750)continue;
    const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2];
    const d2=x*x+y*y+z*z;
    // Look ahead to the closest pass. Dodge allies and protected spawns too.
    const enemy=!bot.team || row.team!==bot.team;
    // A farther pass cannot replace the nearest avoidance threat, but it
    // can still be the earliest lethal crossing.
    const nearer=d2<260*260 && d2<closest;
    const lethalCheck=collisions && enemy && d2<420*420 && now-row.at<=500;
    if(nearer || lethalCheck){
      const u=q[7]-p[7],v=q[8]-p[8],w=q[9]-p[9];
      const eta=-(x*u+y*v+z*w)/(u*u+v*v+w*w+1);
      // Allow time to bank before a lethal crossing. Prioritize the first
      // closing track even when a closer aircraft is already moving away.
      if(lethalCheck && eta>0 && eta<=2.8 && eta<soonest &&
          (x+u*eta)**2+(y+v*eta)**2+(z+w*eta)**2<35*35){
        intercept=row;soonest=eta;
      }
      const t=clamp(eta,0,1.65);
      if(nearer && (x+u*t)**2+(y+v*t)**2+(z+w*t)**2<48*48){
        threat=row;closest=d2;
      }
    }
    if(bot.team && row.team===bot.team)continue;
    if(carrierStart && row.onDeck && row.shield>now)continue;
    // Defend against close passes, but don't chase distant bait off station.
    if(command){
      // Orders never bypass protective manoeuvres, collision checks, or gun safety.
      if(mode==='regroup')continue;
      // Runners may take passing shots but never peel off to chase.
      if(run && (d2>k.range**2 || x*p[7]+y*p[8]+z*p[9]<.97*s.speed*Math.sqrt(d2)))continue;
      if(mode==='attack' && row.id!==command.target)continue;
      if(mode==='defend' && (q[0]-stationX)**2+(q[2]-stationZ)**2>(zone?.radius??950)**2)continue;
      if(mode==='cover' && (q[0]-stationX)**2+(q[1]-stationY)**2+(q[2]-stationZ)**2>900**2)continue;
    }else if(zone && d2>k.range**2 && ((q[0]-zone.x)**2+(q[2]-zone.z)**2>zone.radius**2 ||
      q[1]>zone.ceiling))continue;
    // Prefer a slightly more distant target in front, and finish a pass
    // rather than oscillating between nearby pilots.
    const forward=(x*p[7]+y*p[8]+z*p[9])/(s.speed*Math.sqrt(d2+1));
    const priority=mode==='cover' && onTail(q,lead) ? .04 : 1;
    const base=priority*d2*(2-forward)*(row.id===s.focus ? .65:1)+(row.shield>now?1e12:0);
    // Even the strongest rescue bonus cannot beat this score. Keep ties
    // in roster order, and always evaluate collision threats above.
    const coordinated=teamwork && !(row.shield>now);
    if(base>=0 && base*(coordinated && woundedCount ? (ace ? .34 : .52) : 1)>=best)continue;
    // In free-for-all, other attackers are also fair targets. Prefer
    // an open pass, regardless of whether a person or AI is at the controls.
    const cost=coordinated ? teamCost(row,base,ace,d2) : base*(1+2*pressure(row.id));
    if(cost<best){best=cost;target=row;}
  }
  releaseWounded();
  if(target?.id!==s.focus){
    s.focus=target?.id;
    s.trackAt=s.commitUntil=undefined;
    s.pursuit=now;
    s.breakUntil=0;
    s.fireAt=now+k.delay;
    s.shots=0;
  }
  const phase=now*.001+bot.slot*2.4;
  // After reaching a new island, patrol that centre instead of drifting
  // back to spawn. Other modes keep a circuit around the launch ring.
  let x=(station?.x??0)+520*sin(phase*.14)-p[0],y=550+55*sin(phase*.31)-p[1],
    z=(station?.z??0)+520*cos(phase*.14)-p[2];
  if(escort && !target){
    // Stagger wing stations behind the leader, independent of the view camera.
    const side=(bot.slot%2 ? -1:1)*(90+12*bot.slot);
    const trail=100+18*bot.slot;
    const speed=Math.max(1,hypot(lead[7],lead[9]));
    x=stationX-(lead[7]*trail+lead[9]*side)/speed-p[0];
    z=stationZ+(lead[7]*side-lead[9]*trail)/speed-p[2];
    y=stationY+35+8*bot.slot-p[1];
  }
  let distance=Infinity;
  if(target){
    const q=target.pose;
    x=q[0]-p[0];y=q[1]-p[1];z=q[2]-p[2];
    distance=hypot(x,y,z);
    // Solve |relative position + velocity * t| = projectile speed * t.
    const u=q[7],v=q[8],w=q[9],dot=x*u+y*v+z*w;
    const a=shotSpeed**2-u*u-v*v-w*w;
    // Wider turns favour an earlier crossing shot. Keep the same ballistic
    // intercept and never lead beyond it, including for an ace.
    const fraction=k.lead+(1-k.lead)*plane.deflection;
    const lead=a>0?clamp((dot+Math.sqrt(dot*dot+a*distance*distance))/a,0,shotLife)*fraction:0;
    x+=u*lead;y+=v*lead;z+=w*lead;
  }
  const bearing=run?atan2(p[0]-run.x,p[2]-run.z):atan2(-x,-z);
  let turn=atan2(sin(bearing-s.yaw),cos(bearing-s.yaw));
  let climb=atan2(y,hypot(x,z));
  if(run){
    // Stagger approaches vertically. Weave on the long return leg, then
    // straighten for the home circle. Normal roll and energy limits apply.
    const range=hypot(run.x-p[0],run.z-p[2]);
    climb=atan2(Math.min(flags.ceiling-80,530+65*(bot.slot%6))-p[1],Math.max(180,range));
    // A returned flag requires a fresh entry. Fly through rather than
    // circling inside the base after a teammate was shot down.
    if(run!==station && bot.flagEntry===bot.life)turn=0;
    if(run===station && range>500 && Math.abs(turn)<1)
      turn+=.5*sin(range/90+bot.slot)*Math.min(1,(range-500)/300);
  }
  // Experienced pilots unload sooner in steep pursuits. Wait for a useful
  // speed margin before pitching up again, even if the target changes.
  const left=bot.engines?.[0]??0,right=bot.engines?.[1]??0;
  // During fire suppression, idle the remaining engine and coast into a glide.
  const throttle=bot.throttle??1;
  const loss=1-throttle*(1-(left+right)/200);
  if(s.speed>=72+plane.reserve-20*loss)s.recovering=false;
  else if(s.speed<=57+plane.reserve-14*loss || (target && climb>.23 && s.speed<=k.reserve+plane.reserve-20*loss))s.recovering=true;
  // Equal-speed opponents can get stuck circling together. Extend on a
  // tangent, staggering the break so both pilots do not mirror each other.
  const passTime=target && !target.bot && onTail(p,target.pose) ? k.pass+(bot.slot%5)*750 : 11000+(bot.slot%5)*1100;
  if(target && now-s.pursuit>passTime){
    s.breakUntil=now+3400;
    s.pursuit=s.breakUntil;
  }
  const extending=now<s.breakUntil;
  // Keep prolonged bot-only chases near the fight. A human can still
  // draw a pursuer away from the centre.
  const radius=hypot(p[0]-(center?.x??0),p[2]-(center?.z??0));
  const highland=bot.map==='fjord' || bot.map==='rift';
  // Glendhu Bay is close to the western map edge. Leave enough room to
  // roll out of an outward pursuit before the end of the surveyed terrain.
  if(center && (Math.abs(p[0])>22400 || p[2]<-38400 || p[2]>22400))s.returning=true;
  else if(command && mode!=='defend')s.returning=false;
  else if(zone){
    const range=hypot(p[0]-zone.x,p[2]-zone.z);
    if(range<zone.radius*.6 && p[1]<zone.ceiling)s.returning=false;
    else if(range>zone.radius || p[1]>zone.ceiling)s.returning=true;
  }else if(!target?.bot || radius<1050)s.returning=false;
  else if(radius>1900)s.returning=true;
  // Commit briefly so the first change of heading doesn't cancel the break.
  if(intercept){
    s.evadeUntil=now+850;
    s.evadePitch=bot.slot<intercept.slot ? .28 : -.28;
  }
  const evading=collisions && now<s.evadeUntil;
  // Keep AI duels decisive. Give a player who breaks hard a wider reversal window.
  const delay=target?.bot ? (ace?250:bot.skill==='cadet'?1200:700) : k.commit;
  const committed=target && committedPass(s,p,target,distance,now,delay);
  if(evading){
    turn=-1;
    climb=s.evadePitch;
  }else if(s.returning && !(zone && threat)){
    const home=atan2(p[0]-(zone?.x??center?.x??0),p[2]-(zone?.z??center?.z??0))-s.yaw;
    turn=atan2(sin(home),cos(home));
    climb=(550-p[1])*.005;
  }else if(threat){
    turn=-1; // Both pilots break right on a head-on pass.
    climb=bot.slot<threat.slot ? .28 : -.28;
  }else if(s.recovering || extending){
    turn=0;
    climb=s.recovering ? -.12 : bot.slot%2 ? .18 : -.16;
  }else if(committed){
    // Keep the present bank instead of counter-rolling into a reversal.
    turn=9.81*Math.tan(s.roll)/(2*s.speed);
    climb=s.pitch;
  }
  // A damaged elevator limits pursuit pitch. Keep the terrain recovery
  // override below so bots abandon a dive before clipping a ridge.
  const damage=bot.surfaces;
  if(damage)climb=clamp(climb,-.42,.33)*(1-.005*damage[2]);
  let floor=395;
  if(bot.queenstown || bot.wanaka){
    alpineScan(bot.wanaka?'wanaka':'queenstown',s,p,loss,now);
    floor=s.alpineFloor;
    climb=Math.max(climb,(floor-p[1])*.014);
    if(now<s.bankUntil && !evading)turn=s.alpineTurn;
  }else if(highland || bot.tasmanArena){
    // highlands.mjs caps every cliff at 300 m + 19% beyond 900 m
    // (1650 m absolute). Begin lifting 200 m early, retaining wing and
    // pull-out clearance even in a full dive. No terrain noise per tick.
    floor=bot.tasmanArena ? Math.max(395,tasmanFloor(p[0],p[2])) : Math.min(1780,395+.19*Math.max(0,radius-700));
    climb=Math.max(climb,(floor-p[1])*.014);
    // With one engine out the sustained climb is shallower than the
    // ridges. Turn back toward lower ground before running out of height.
    if(loss>.31 && (bot.tasmanArena?floor>395:radius>700) && p[1]<floor+140){
      const home=atan2(p[0],p[2])-s.yaw;
      turn=atan2(sin(home),cos(home));
    }
  }else if(bot.map==='reach' && radius>600){
    // Storm Reach's generated peaks reach 608 m (540 m nominal).
    climb=Math.max(climb,(680-p[1])*.014);
  }else if(p[1]<395)climb=Math.max(climb,(395-p[1])*.014);
  // Allow a climbing chase outside control modes. Ease down with the target
  // rather than pitching into a dive whenever we catch up to its altitude.
  const ceiling=Math.max(floor,(!zone || escort || mode==='attack') && (target || escort) && !extending && !s.returning
    ? clamp(target?.pose[1]??stationY+160,1390,10000) : 1390);
  if(p[1]>ceiling)climb=Math.min(climb,(ceiling-p[1])*.014);
  const authority=damage?1-.003*(damage[0]+damage[1]):1;
  if(carrierStart && p[1]<300 && !evading && !threat){
    const sites=s.sites??=teamCarrierSites(bot.map,!!flags);
    const dx=-sin(s.yaw),dz=-cos(s.yaw);
    turn=clearDeck(sites.red,p,dx,dz) || clearDeck(sites.blue,p,dx,dz) || turn;
  }
  const turnLimit=k.turn*plane.turn*authority*(1-.65*loss);
  const rate=clamp(turn*2,-turnLimit,turnLimit);
  const rollStep=dt*1.8*authority;
  s.roll+=clamp(Math.atan(rate*s.speed/9.81)-s.roll,-rollStep,rollStep);
  // Residual yaw towards the weak side after rudder compensation.
  s.yaw+=(9.81*Math.tan(s.roll)/s.speed+(left-right)*.00045*throttle)*dt;
  // A single engine can still sustain a shallow climb. With neither
  // running, trade altitude for a steady glide even below the safety floor.
  if(loss)climb=Math.min(climb,.33-.44*loss);
  s.pitch+=clamp(clamp(climb,-.42,.33)-s.pitch,-dt*plane.pitch,dt*plane.pitch);
  // Gravity trades height for airspeed. Full power restores speed gradually,
  // while a close attack reduces throttle to avoid overshooting.
  const cruise=!committed && !s.recovering && !extending && distance<165 ? 58+plane.reserve : plane.cruise;
  const thrust=clamp((cruise-30*loss-s.speed)*.19,-6,4-5*loss);
  s.speed=clamp(s.speed+(thrust-9.81*sin(s.pitch))*dt,56+plane.reserve-16*loss,plane.cruise+2);
  const dx=-sin(s.yaw)*cos(s.pitch),dy=sin(s.pitch),dz=-cos(s.yaw)*cos(s.pitch);
  p[7]=s.speed*dx;p[8]=s.speed*dy;p[9]=s.speed*dz;
  p[0]+=p[7]*dt;p[1]+=p[8]*dt;p[2]+=p[9]*dt;
  // Three.js YXZ quaternion, nose along local -Z.
  const a=sin(s.pitch/2),b=cos(s.pitch/2),c=sin(s.yaw/2),d=cos(s.yaw/2),e=sin(s.roll/2),f=cos(s.roll/2);
  p[3]=a*d*f+b*c*e;p[4]=b*c*f-a*d*e;p[5]=b*d*e-a*c*f;p[6]=b*d*f+a*c*e;

  // A pilot can steer again before the guns have settled on a new lead.
  if(target && !target.bot && (now<s.commitUntil+k.delay || (s.breakUntil>0 && now<s.breakUntil+k.delay)))return;
  if(!target || committed || evading || extending || s.recovering || threat || distance>k.range || now<s.fireAt || now<bot.next || bot.shield>now || target.shield>now)return;
  const aim=hypot(x,y,z);
  if(!aim || (dx*x+dy*y+dz*z)<.996*aim)return;
  if(!reachable(p,target))return;
  // Fine aim within the forward cone compensates for bank response lag.
  const u=.4*dx+.6*x/aim+k.error*sin(phase*4);
  const v=.4*dy+.6*y/aim+k.error*cos(phase*3);
  const w=.4*dz+.6*z/aim+k.error*sin(phase*5);
  const norm=hypot(u,v,w);
  if(wingmanCrossing(bot,rows,now,aim,u/norm,v/norm,w/norm))return;
  s.fireAt=now+k.interval;
  if(++s.shots>=k.burst){s.shots=0;s.fireAt+=k.pause;}
  return [p[0],p[1],p[2],u/norm,v/norm,w/norm];
}
