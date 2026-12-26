import {isArenaLivery,packArenaRows} from './arena-codec.mjs';
// One clock and one damage authority per arena. Clients integrate their
// own aircraft. The relay owns lives, projectile travel and scoring.
import {firstRound,castVote,advancePlaylist} from './playlist.mjs';
import {teamCarrierSites} from './carrier-sites.mjs';
import {issueOrder,activeOrder,orderSnapshot} from './orders.mjs';
import {flyBot} from './bots.mjs';
import {advanceControl,createControl,reinforcement} from './control.mjs';
import {advanceFlags,createFlags} from './flags.mjs';
import {ignite,advanceFire} from './fire.mjs';
import {advanceFlood} from './flood.mjs';
import {startRescue,rescueInput,advanceRescue,rescueSnapshot,checkPickup,releasePickup} from './rescue.mjs';
import {rescueGround,rescueWaterLevel} from './rescue-ground.mjs';
import {contactPairs} from './contacts.mjs';
import {roundClock} from './round-clock.mjs';
import {arenaWeapon,isArenaModelId,isArenaWeaponId} from './weapons.mjs';
const capacity=16;
const livePoseMs=750;
const poseIntervalMs=25;
const roundDeadline=a=>a.started+a.settings.minutes*60000;
const arenaMaps=['lagoon','coral','reach','spires','fjord','rift'];
export const isArenaMap=value=>arenaMaps.includes(value);

// Node and secure browser origins provide randomUUID. Plain HTTP on a LAN
// still provides getRandomValues, so a local match can use the same ID format.
function matchId(){
  if(globalThis.crypto.randomUUID)return globalThis.crypto.randomUUID();
  const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;
  bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
const botCount=n=>Number.isInteger(n)?Math.max(0,Math.min(capacity-1,n)):0;
const skillOf=value=>['cadet','veteran','ace'].includes(value)?value:'veteran';
// Quantize only the wire copy. Aiming and collision checks use the full pose.
function packPose(value,index){
  const scale=index>=3 && index<=6 ? 100000 : 100;
  return Math.round(value*scale)/scale;
}

function botModels(input){
  // Snapshot host preferences once so later menu edits cannot alter a rematch.
  const models=[];
  if(Array.isArray(input))for(const id of input){
    if(isArenaModelId(id))models.push(id);
    if(models.length===capacity-1)break;
  }
  return models.length?models:['catalina'];
}

function botRoster({map,tasmanArena,queenstown,wanaka,enemies,allies,enemySkill,allySkill,enemyModels,allyModels},teams){
  const bots=[];
  // Interleave the two flights so a full room still gets opponents first.
  function add(team,skill,model){
    const number=bots.length+1;
    bots.push({id:'bot-'+number,bot:true,name:'AI '+String(number).padStart(2,'0'),
      skill,team,map,tasmanArena,queenstown,wanaka,model,weapon:'fifty_cal',kills:0,assists:0,deaths:0,gunHits:0,next:0,hp:0,life:0,at:0,pose:null});
  }
  for(let i=0;i<Math.max(enemies,allies) && bots.length<capacity-1;i++){
    if(i<enemies)add(teams?'blue':undefined,enemySkill,enemyModels[i%enemyModels.length]);
    if(i<allies && bots.length<capacity-1)add('red',allySkill,allyModels[i%allyModels.length]);
  }
  return bots;
}

const pilot=(room,p)=>p.id===room.hostId || (p.seat==='wingman' && p.ready);
const finite=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isFinite(x)&&Math.abs(x)<1e5);
// Build once per negotiated format. In particular, never share encoded frame
// buffers between compact and legacy recipients of the same snapshot.
function frame(kind,data,reliable){
  const wire=JSON.stringify({t:'evt',kind,data});
  const options={
    droppable:!reliable && (kind==='arenaState' || kind==='arenaTracer'),
    queueLimit:kind==='arenaTracer'?512:Math.min(12288,2*wire.length),
    shared:{},
  };
  return {wire,options};
}

function multicast(room,kind,data,except,reliable=false){
  const large=kind==='arenaState' && data.rows.length>=8;
  // v1 decoders reject a whole snapshot on unfamiliar compact fields.
  // Plain rows tolerate additions, so use them only while extensions exist.
  const extended=large && data.rows.some(r=>r.livery || r.rescue || r.rescues);
  let plain,compact;
  for(const p of room.players.values()){
    if(p.id===except || !pilot(room,p))continue;
    let packet;
    if(large && (p.arenaCodec===2 || (p.arenaCodec===1 && !extended))){
      compact??=frame(kind,{...data,rows:undefined,packedRows:packArenaRows(data.rows)},reliable);
      packet=compact;
    }else{
      plain??=frame(kind,data,reliable);
      packet=plain;
    }
    p.sendRawText(packet.wire,packet.options);
  }
}

export function updateArenaLoadout(client,kit){
  if(!isArenaModelId(kit?.model) || !isArenaWeaponId(kit.weapon))return false;
  const {model,weapon}=kit;
  if(client.arenaLoadout?.model===model && client.arenaLoadout.weapon===weapon)return false;
  client.arenaLoadout={model,weapon};
  return true;
}

function openArena(room,client,settings,now,hostLoadout){
  if(!settings.enemies && ![...room.players.values()].some(p=>(!settings.quickPlay || p.id!==room.hostId) && p.seat==='wingman' && p.ready)){
    if(settings.quickPlay)settings={...settings,enemies:1,enemyModels:['catalina']};
    else {
      client.sendJson({t:'error',code:'NOT_READY',message:'Add a ready wingman or enemy AI.'});
      return;
    }
  }
  // Commit the host's latest selection only once the round is accepted.
  // Keep it out of shared settings so it never overrides a wingman's kit.
  if(hostLoadout && !room.local && room.players.get(room.hostId)===client)
    updateArenaLoadout(client,hostLoadout);
  const teams=settings.teams?{red:0,blue:0}:undefined;
  room.arena={id:matchId(),started:now,settings,map:settings.map,tasmanArena:settings.tasmanArena,
    queenstown:settings.queenstown,wanaka:settings.wanaka,teams,killLimit:settings.killLimit,
    carriers:settings.carrierStart?teamCarrierSites(settings.map,!!settings.flags):undefined,
    flags:settings.flags?createFlags(settings.map):undefined,
    zone:settings.control?createControl(settings.map,settings.rotating):undefined,wrecks:[],wreckDue:Infinity,
    bots:botRoster(settings,teams),rows:new Map(),returns:new Map(),liverySent:new WeakSet(),
    bullets:[],time:now,feed:'',serial:0};
  tickArena(room,now);
}

export function arenaEvent(room,client,kind,data,now=Date.now()){
  if(typeof kind!=='string'||!kind.startsWith('arena'))return false;
  // The room owns this deadline. A new round cannot extend the hosted trial.
  if(kind!=='arenaStop' && Number.isFinite(room.betaEndsAt) && now>=room.betaEndsAt){
    if(room.hostId===client.id && (kind==='arenaOpen' || kind==='arenaRematch')){
      client.sendJson({t:'error',code:'NOT_READY',message:'Hosted play has ended. Start an offline battle to keep flying.'});
    }
    return true;
  }
  if(kind==='arenaOpen' || kind==='arenaStop' || kind==='arenaRematch'){
    if(room.hostId!==client.id)return true;
    if(room.arena?.settings.quickPlay && kind!=='arenaStop')return true;
    if(kind==='arenaStop'){
      if(room.arena)multicast(room,'arenaClosed',{id:room.arena.id});
      room.arena=null;
    }else if(kind==='arenaRematch'){
      // Reuse only the original rules, even if the host changed mid-flight.
      const a=room.arena;
      if(a?.winner && data?.id===a.id)openArena(room,client,a.settings,now);
    }else if(isArenaMap(data?.map) &&
      [...room.players.values()].every(p=>p===client || (p.ready&&p.seat!=='none'))){
      // Lagoon is the compatible wire map. NZ regions use their own terrain,
      // so never inherit Pacific objectives or deck sites from hidden controls.
      const tasmanArena=data.map==='lagoon' && data.tasmanArena===true;
      if(data.wanaka===true && (!tasmanArena || data.queenstown || data.alpineFlight || data.alpineRescue))return true;
      const quickPlay=!tasmanArena && data.quickPlay===true;
      const teams=data.teams===true;
      const flags=!tasmanArena && teams && data.flags===true && !quickPlay;
      const carrierStart=!tasmanArena && teams && data.carrierStart===true;
      const control=!tasmanArena && teams && !flags && data.control===true;
      const rotating=control && data.rotating===true;
      // Legacy free-for-all clients submitted hidden team form values.
      const limits=teams || data.ffaLimits===true;
      const killLimit=limits && !flags && !control && [1,3,5,10,15,20,30,50].includes(data.killLimit)?data.killLimit:0;
      const minutes=flags?5:limits && [1,3,5,7,10,15].includes(data.minutes)?data.minutes:0;
      const settings={map:data.map,teams,carrierStart,killLimit,minutes,control,rotating,flags,collisions:data.collisions===true,
        manualRespawn:flags || data.manualRespawn===true,ffaLimits:data.ffaLimits===true,
        model:room.local===true?(isArenaModelId(data.model)?data.model:'catalina'):carrierStart?'corsair':'catalina',
        weapon:room.local===true && isArenaWeaponId(data.weapon)?data.weapon:'fifty_cal',
        enemies:botCount(data.enemies),allies:teams?botCount(data.allies):0,
        enemyModels:botModels(data.enemyModels),allyModels:teams || quickPlay?botModels(data.allyModels):[],
        enemySkill:skillOf(data.enemySkill),allySkill:skillOf(data.allySkill)};
      if(tasmanArena)settings.tasmanArena=true;
      if(tasmanArena && data.queenstown===true)settings.queenstown=true;
      if(data.wanaka===true)settings.wanaka=true;
      openArena(room,client,quickPlay
        ?firstRound(settings,data.allies===undefined?undefined:botCount(data.allies))
        :settings,now,data.hostLoadout);
    }else client.sendJson({t:'error',code:'NOT_READY',message:'Ready all crew and add a wingman or enemy AI.'});
    return true;
  }
  const a=room.arena,r=a?.rows.get(client.id);
  if(kind==='arenaVote'){
    if(a?.winner && !a.betaEnded && r && !r.bot && pilot(room,client) && room.players.get(client.id)===client &&
       data?.id===a.id)castVote(a,client.id,data.choice,now);
    return true;
  }
  if(!a || a.winner || !r || !pilot(room,client) || data?.id!==a.id || data.life!==r.life)return true;
  // A packet can land after full time but before the last referee tick.
  if(a.flags && now>roundDeadline(a))return true;
  if(kind==='arenaLivery'){
    // One cosmetic choice per connection per round. A returning pilot keeps
    // their paint until the new connection supplies a valid replacement.
    if(!r.bot && room.players.get(client.id)===client && (client.scoreId??client.id)===r.scoreId &&
       !a.liverySent.has(client) && isArenaLivery(data.livery) && Object.keys(data).length===3){
      a.liverySent.add(client);
      r.livery=data.livery==='stock'?undefined:data.livery;
    }
    return true;
  }
  if(kind==='arenaSignal' || kind==='arenaSteer'){
    if(!r.bot && room.players.get(client.id)===client &&
       (a.settings.manualRespawn || now<r.back || r.rescue?.signal))rescueInput(r,kind,data,now);
    return true;
  }
  if(kind==='arenaKit' || kind==='arenaRespawn'){
    // A draft is never consent to launch. Accept a single, complete kit for
    // this life after the replay, then apply it atomically at the next tick.
    if(r.bot || r.hp || r.launch || !r.deaths ||
       !isArenaModelId(data.model) || !isArenaWeaponId(data.weapon))return true;
    if(kind==='arenaRespawn'){
      if(!a.settings.manualRespawn || now<r.back)return true;
      r.launch=true;
    }else if(!a.settings.manualRespawn && now>=r.back && !r.rescue?.signal)return true;
    r.nextModel=data.model;
    r.nextWeapon=data.weapon;
    return true;
  }
  if(!r.hp)return true;
  if(kind==='arenaOrder'){
    issueOrder(a,r,data.order,now);
    return true;
  }
  if(kind==='arenaPose' && finite(data.pose,10)){
    if(now>=r.poseDue)applyPose(a,r,data,now,now);
    else if(room.local!==true){
      // A delayed network burst may contain several flight samples. Keep
      // just the latest valid one for this life, without another timer.
      r.pendingPose={pose:data.pose,at:now,moored:data.moored===true,
        throttle:Number.isFinite(data.throttle)?data.throttle:undefined,
        onWater:typeof data.onWater==='boolean'?data.onWater:undefined};
    }
    return true;
  }
  if(kind==='arenaCrash')down(a,r,null,now);
  if(kind==='arenaBail' && !r.bot && r.hp<100 && now>=r.shield &&
    r.pose && now-r.at<600 && r.pose[1]>=100+lakeLevel(a,r.pose)){
    r.bailed=true;
    startRescue(r,now,terrainMap(a));
    down(a,r,scorer(a,r.lastHitBy),now);
  }
  if(kind==='arenaShot')shoot(room,r,data.shot,now);
  return true;
}

function applyPose(a,r,data,at,now){
  // A new packet arriving just before a tick cannot bridge a stale flag run.
  if(a.flags && at-r.at>livePoseMs)r.flagLife=undefined;
  // Freshness uses receipt time. Only actual applications reset the cap.
  r.pendingPose=undefined;
  r.poseDue=now+poseIntervalMs;
  const p=data.pose;
  if(r.hp<100){
    const relativeY=p[1]-lakeLevel(a,p);
    const resting=r.model==='catalina' && data.moored===true && data.onWater!==false && relativeY>=-3 && relativeY<=7 &&
      Math.abs(p[8])<=4 && Math.hypot(p[7],p[9])<=8;
    if(!resting)r.repairStart=undefined;
    else if(r.repairStart===undefined || at-r.at>500)r.repairStart=at;
  }
  r.throttle=Number.isFinite(data.throttle)?Math.max(0,Math.min(1,data.throttle)):1;
  r.onWater=typeof data.onWater==='boolean'?data.onWater:undefined;
  const previous=r.at;
  r.pose=p;r.at=at;
  if(a.activePickup)checkPickup(a,r,previous,at);
  // Receipt of this life's first pose acknowledges the chosen launch lane.
  r.reinforce=undefined;
  // Launch clearance is latched for the rest of this life, even on a low pass.
  if(r.onDeck){
    const site=a.carriers[r.team];
    if(!Number.isFinite(r.shield))r.shield=at+10000;
    if(p[1]>60 || Math.abs(p[0]-site.x)>50 || Math.abs(p[2]-site.z)>215){
      r.onDeck=false;
      r.shield=Math.min(r.shield,at);
    }
  }
}

function interruptRepair(r){
  // A queued mooring report cannot restart repairs after a shot or hit.
  if(r.pendingPose)r.pendingPose.moored=false;
  r.repairStart=undefined;
  r.repairedUntil=undefined;
}

// Only accepted poses advance work. Resolve this after bullets so damage on
// the final tick interrupts the repair before it can restore the aircraft.
function updateRepair(r,now){
  if(r.repairStart===undefined)return;
  if(now-r.at>500){
    interruptRepair(r);
    return;
  }
  if(r.at-r.repairStart<8000)return;
  r.hp=100;
  r.hits=r.lastHitBy=r.surfaces=r.engines=r.fire=r.repairStart=undefined;
  r.leak=r.flood=undefined;
  r.repairedUntil=now+2000;
}

function repairStatus(r,now){
  if(r.repairedUntil>now)return 0;
  if(r.repairStart!==undefined)return Math.ceil((8000-(r.at-r.repairStart))/1000);
}

function shoot(room,r,shot,now){
  if(((room.arena.zone || r.deck) && now<r.shield) || !r.pose || now-r.at>=600 || now<r.next || !finite(shot,6))return;
  const [x,y,z,u,v,w]=shot;
  if(Math.hypot(x-r.pose[0],y-r.pose[1],z-r.pose[2])>65 || Math.abs(Math.hypot(u,v,w)-1)>.01)return;
  const weapon=arenaWeapon(r.weapon,room.local===true && room.localBoost===true && !r.bot);
  // Retain the original Twin .50 network tolerance. Slower guns allow
  // half a referee tick of arrival jitter.
  r.next=now+weapon.intervalMs-(weapon.id==='fifty_cal'?35:25);
  interruptRepair(r);
  const a=room.arena;
  a.bullets.push({x,y,z,u,v,w,owner:r.id,start:now,at:now,weapon});
  // Only the visual copy rounds the origin and unit direction.
  multicast(room,'arenaTracer',{id:a.id,shot:shot.map(packPose)},r.id);
}

function freeSlot(rows){
  let mask=0;
  for(const r of rows.values())mask|=1<<r.slot;
  let slot=0;
  while(mask & (1<<slot))slot++;
  return slot;
}

// A pilot's score survives a socket change, and displaced bots keep theirs
// in the roster even while no slot is available.
function scorer(a,id){
  if(id===undefined)return;
  return a.returns.get(id) ?? a.bots.find(b=>b.id===id) ??
    [...a.rows.values()].find(p=>p.scoreId===id);
}

// Keep only the starting pose. Each browser reconstructs the fall against its
// terrain. Resend sparse snapshots so a dropped state cannot lose a wreck.
function wreckSnapshot(a,now){
  const list=a.wrecks;
  while(list.length && now-list[0].at>=90000){
    list.shift();
    a.wreckDue=now;
  }
  if(now<a.wreckDue)return;
  a.wreckDue=list.length?now+1000:Infinity;
  return list.map(w=>[w.life,(now-w.at)/1000,w.section,w.falling,...w.pose,...(w.fighter?[1]:[])]);
}

function down(a,r,killer,now){
  r.pendingPose=undefined;
  interruptRepair(r);
  // Freeze the credited shooter's public row for this death. A disconnected
  // pilot may only have a score record, never expose its private scoreId.
  r.killerId=killer?.id;
  r.shotDown=!r.sunk && (killer || r.collision)?true:undefined;
  if(r.pose){
    // Match SurfaceDamage.fracture and ArenaWrecks' fallback for hull hits.
    const [left,right,tail]=r.surfaces??[0,0,0];
    const section=tail && tail>=Math.max(left,right)?2:
      left && left>=right?-1:right?1:r.slot%2?1:-1;
    if(a.wrecks.length>=6)a.wrecks.shift();
    const falling=r.sunk?2:r.shotDown||r.bailed?1:0;
    a.wrecks.push({at:now,life:r.life,section,falling,pose:r.pose.map(packPose),
      fighter:!!r.model && r.model!=='catalina'});
    a.wreckDue=now;
  }
  r.hp=0;r.deaths++;r.back=now+(a.settings.manualRespawn && !r.bot?3000:5000);
  if(killer){
    killer.kills++;
    if(a.teams){
      for(const [id,at] of r.hits??[]){
        if(now-at>10000 || id===(killer.scoreId??killer.id))continue;
        const helper=scorer(a,id);
        if(helper?.team===killer.team)helper.assists++;
      }
      a.teams[killer.team]++;
      if(a.killLimit && a.teams[killer.team]>=a.killLimit)a.winner=killer.team;
    }
  }
  r.hits=r.lastHitBy=r.fire=undefined;
  a.feed=r.sunk || r.bailed?r.name+(r.sunk?' sank':' bailed out')+(killer?' · Kill for '+killer.name:'')
    :killer?killer.name+' downed '+r.name:r.name+' crashed';
  a.until=now+4500;
}

function finishTrial(a){
  a.betaEnded=true;
  a.bullets.length=0;
  if(a.clock)a.clock={seconds:0,overtime:false};
  if(a.teams){
    const score=a.flags??a.zone??a.teams;
    a.winner=score.red===score.blue?'draw':score.red>score.blue?'red':'blue';
    return;
  }
  // Only legacy trial rooms without FFA rules used assist points at cutoff.
  let best=-1,winner;
  for(const r of a.rows.values()){
    const points=a.settings.ffaLimits?r.kills:r.kills*1000+r.assists*250;
    if(points>best){
      best=points;
      winner=r;
    }else if(points===best)winner=undefined;
  }
  a.winner=winner?'ffa':'draw';
  a.winnerId=winner?.id;
  a.winnerName=winner?.name;
}

// A disconnect or seat change can land between the cutoff and the next
// simulation tick. Score the pilots still flying at the cutoff first.
export function settleArenaDeadline(room,now=Date.now()){
  const a=room.arena;
  if(!a)return;
  // Settle a timed round before removing a leading pilot. Once overtime
  // starts, the ordinary arena clock continues to resolve the next score.
  if((a.clock?.seconds>0 && !a.winner && now>=roundDeadline(a)) ||
      (Number.isFinite(room.betaEndsAt) && now>=room.betaEndsAt &&
       a.finalBroadcast?.betaSeconds!==0))tickArena(room,now);
}

// A pilot can leave and reclaim the controls before the next 20 Hz roster
// check. Invalidate the run now so the usual flag return and feed still fire.
export function beforeSeatChange(room,client){
  settleArenaDeadline(room);
  const a=room.arena;
  if(!a?.flags || a.winner || !pilot(room,client))return;
  const row=a.rows.get(client.id);
  if(row)row.flagLife=undefined;
}

export function tickArena(room,now=Date.now()){
  const a=room.arena;
  if(!a)return;
  const wallTime=now;
  let rosterChanged=false;
  const betaSeconds=Number.isFinite(room.betaEndsAt)?Math.max(0,Math.ceil((room.betaEndsAt-now)/1000)):undefined;
  // The relay might wake up late. Integrate only through the last legal instant.
  if(betaSeconds===0)now=room.betaEndsAt;
  if(a.flags)now=Math.min(now,roundDeadline(a));
  let activeBots=a.bots.length;
  if(activeBots){
    let seats=capacity;
    for(const p of room.players.values())if(pilot(room,p))seats--;
    activeBots=Math.min(activeBots,seats);
    // Vacate slots before assigning new pilots. Keep each bot's score in its
    // roster entry and start a fresh aircraft when its slot becomes available.
    for(let i=activeBots;i<a.bots.length;i++){
      const bot=a.bots[i];
      if(a.rows.delete(bot.id) && !a.winner)bot.hp=0;
    }
  }
  for(const [id,row] of a.rows){
    if(row.bot)continue;
    const p=room.players.get(id);
    if(p && pilot(room,p) && (p.scoreId??id)===row.scoreId)continue;
    // Release the slot but don't let a seat change repair the hull, renew
    // protection, skip a respawn delay or erase the pilot's record.
    const {kills,assists,deaths,gunHits,back,hp,shield,next,team}=row;
    const record={kills,assists,deaths,gunHits,back,hp,shield,next,team,surfaces:row.surfaces,engines:row.engines,
      rescues:row.rescues,rescue:row.rescue,livery:row.livery,
      model:row.model,weapon:row.weapon,nextModel:row.nextModel,nextWeapon:row.nextWeapon,
      leak:row.leak,flood:row.flood,
      name:row.name,scoreId:row.scoreId,lastHitBy:row.lastHitBy,hits:row.hits,fire:row.fire};
    if(row.rescue && !row.rescue.savedBy && !a.winner){
      releasePickup(row.rescue);
      row.rescue.turnUntil=0;
    }
    // The final result and capture tally use public connection ids. Carry
    // the credit with the private score record, never the flag itself.
    if(a.winner==='ffa' && a.winnerId===id)record.won=true;
    if(a.flags?.captures?.[id]){
      record.captures=a.flags.captures[id];
      delete a.flags.captures[id];
    }
    // Retain the dead life and its draft, but never carry an unconsumed
    // launch request to a replacement socket.
    if(a.settings.manualRespawn && !row.hp)record.life=row.life;
    if(a.winner || row.shotDown || row.bailed || row.collision || row.sunk)Object.assign(record,{life:row.life,pose:row.pose,at:row.at,
      bailed:row.bailed,shotDown:row.shotDown,killerId:row.killerId,collision:row.collision,sunk:row.sunk});
    // Returning pilots resume airborne, never inherit launch protection.
    if(row.onDeck)record.shield=Math.min(row.shield,now);
    a.returns.set(row.scoreId,record);
    if(a.returns.size>80)a.returns.delete(a.returns.keys().next().value); // 64 tickets + 16 seated
    a.rows.delete(id);
    rosterChanged=true;
  }
  for(const p of room.players.values()){
    if(!pilot(room,p))continue;
    let r=a.rows.get(p.id);
    if(!r){
      rosterChanged=true;
      if(a.wrecks.length)a.wreckDue=now;
      const slot=freeSlot(a.rows);
      const scoreId=p.scoreId??p.id;
      const saved=a.returns.get(scoreId);
      a.returns.delete(scoreId);
      if(saved?.won)a.winnerId=p.id;
      else if(a.winnerId===p.id)a.winnerId=undefined;
      if(saved?.captures)a.flags.captures[p.id]=saved.captures;
      // A pilot's lobby selection applies only on first entry. Offline
      // launches use the round settings and returns keep their saved kit.
      const kit=room.local===true || saved ? undefined : p.arenaLoadout;
      const launch=kit && isArenaModelId(kit.model) && isArenaWeaponId(kit.weapon)?kit:a.settings;
      r={id:p.id,scoreId,slot,kills:0,assists:0,deaths:0,gunHits:0,next:0,life:0,hp:0,at:0,pose:null,poseDue:0,
        // A voted aircraft applies to every pilot in subsequent rounds.
        model:a.settings.quickPlay?.round>1?a.settings.model:launch.model,weapon:launch.weapon,...saved};
      if(r.hp && !a.winner){
        r.life=++a.serial;
        if(a.zone)r.awaitingLane=true;
      }
      a.rows.set(p.id,r);
    }
    r.name=p.name;
  }
  if(a.teams){
    // Joining order can predate a host transfer. Seed only the first tick
    // so a Blue pilot promoted during battle keeps their original team.
    if(a.serial===0)a.rows.get(room.hostId).team='red';
    // Count returning pilots first, even if they joined after new arrivals.
    let balance=0;
    for(const r of a.rows.values())if(!r.bot)balance+=r.team==='red'?1:r.team==='blue'?-1:0;
    for(const r of a.rows.values())if(!r.team){
      r.team=balance<=0?'red':'blue';
      balance+=r.team==='red'?1:-1;
    }
  }
  for(let i=0;i<activeBots;i++){
    const bot=a.bots[i];
    if(a.rows.has(bot.id))continue;
    bot.slot=freeSlot(a.rows);
    a.rows.set(bot.id,bot);
  }
  // Keep the roster and room authority live while the final flight is frozen.
  if(!a.winner){
    simulate(room,a,activeBots,now);
    a.clock=roundClock(a,now);
    if(!a.winner && betaSeconds===0)finishTrial(a);
  }
  if(a.settings.quickPlay){
    if(!a.winner && a.clock?.overtime){
      a.winner='draw';
      a.clock={seconds:0,overtime:false};
      a.bullets.length=0;
    }
    if(a.winner && !a.betaEnded && betaSeconds!==0){
      const next=advancePlaylist(a,now);
      if(next){
        openArena(room,room.players.get(room.hostId),next,now);
        return;
      }
    }else if(betaSeconds===0)delete a.settings.quickPlay.vote;
  }
  // Send the result immediately even on a congested connection. A slow
  // refresh still covers pilots loading the scene after the final shot.
  let reliable=false;
  if(a.winner){
    // Standings are frozen, but carrier ids must still match the live roster.
    if(a.flags && rosterChanged){
      for(const base of Object.values(a.flags.bases)){
        if(base.carrier && !a.rows.has(base.carrier))delete base.carrier;
      }
    }
    const last=a.finalBroadcast;
    reliable=!last || rosterChanged || last.host!==room.hostId || (betaSeconds===0 && last.betaSeconds!==0);
    if(!reliable && wallTime-last.at<500 && last.betaSeconds===betaSeconds)return;
    a.finalBroadcast={at:wallTime,host:room.hostId,betaSeconds};
  }
  const rows=Array.from(a.rows.values(),r=>({
    repair:a.winner?undefined:repairStatus(r,now),
    deck:r.deck,deckProtected:r.deck && r.hp>0 && now<r.shield || undefined,
    id:r.id,slot:r.slot,team:r.team,life:r.life,hp:r.hp,kills:r.kills,deaths:r.deaths,
    // Human hit markers need a zero baseline. Bot counters can stay sparse
    // until they score, with no delta history needed after a dropped packet.
    assists:r.bot && r.assists===0 ? undefined : r.assists,
    gunHits:r.bot && r.gunHits===0 ? undefined : r.gunHits,
    model:r.model,weapon:r.weapon,livery:r.livery,nextModel:r.nextModel,nextWeapon:r.nextWeapon,
    bot:r.bot,name:r.bot?r.name:undefined,skill:r.skill,surfaces:r.surfaces,engines:r.engines,fire:r.fire,shotDown:r.shotDown,
    killerId:r.killerId,
    graze:r.hp && r.grazeUntil>now?r.graze:undefined,
    leak:r.leak,flood:r.flood,sunk:r.sunk,
    rescue:r.rescue && rescueSnapshot(r.rescue),rescues:r.rescues,
    collision:r.collision,bailed:r.bailed,pose:(r.bailed || r.sunk || (r.hp?a.time-r.at<=livePoseMs:a.time-r.at<1000)) && r.pose?r.pose.map(packPose):null,
    seconds:a.winner?0:Math.max(!a.settings.manualRespawn && r.rescue?.signal || 0,Math.ceil((r.back-now)/1000))
  }));
  // Keep transient lanes outside the negotiated row codec. Older clients
  // reject entire snapshots containing unfamiliar optional row fields.
  let zone=a.zone;
  if(zone)for(const r of a.rows.values())if(r.hp && !r.bot && r.reinforce){
    if(zone===a.zone)zone={...zone,lanes:{}};
    zone.lanes[r.slot]=r.reinforce;
  }
  multicast(room,'arenaState',{id:a.id,map:a.map,tasmanArena:a.tasmanArena,queenstown:a.queenstown,wanaka:a.wanaka,quickPlay:a.settings.quickPlay,teams:a.teams,manualRespawn:a.settings.manualRespawn || undefined,carrierStart:a.settings.carrierStart || undefined,orders:orderSnapshot(a,now),killLimit:a.killLimit,clock:a.clock,
    betaSeconds,betaEnded:a.betaEnded,winnerId:a.winnerId,winnerName:a.winnerName,
    collisions:a.settings.collisions,zone,flags:a.flags,wrecks:wreckSnapshot(a,now),winner:a.winner,rows,feed:a.time<a.until?a.feed:''},undefined,reliable);
}

// Catalina boxes in aircraft space, matching Duel.ts. Indices 0..2 are
// the wire order for SurfaceDamage. Index 3 absorbs fuselage shots.
const sections=[
  [-13.9,1,-4,-3.2,5.5,1.6],
  [3.2,1,-4,13.9,5.5,1.6],
  [-5.2,1.1,6,5.2,6,9.6],
  [-3.2,-5,-9.5,3.2,4.3,9.5],
  // Catalina radial cowls at ±3.9, 3.24, -3.15, inside the broad wing boxes.
  [-4.81,2.33,-3.83,-2.99,4.15,-2.03],
  [2.99,2.33,-3.83,4.81,4.15,-2.03]
];
function fighterBoxes(span){
  return [
    [-span,-1.1,-2.1,-1.2,1.1,1.1],
    [1.2,-1.1,-2.1,span,1.1,1.1],
    [-2.3,-.75,2.2,2.3,1.85,5],
    [-1.2,-1.4,-4.5,1.2,1.4,2.2],
  ];
}
const fighterSections={
  spitfire:fighterBoxes(5.62),zero:fighterBoxes(6),corsair:fighterBoxes(6.25),mustang:fighterBoxes(5.65)
};
const origin=new Float64Array(3),direction=new Float64Array(3);
// Apply the inverse orientation without allocating a matrix per contact.
function local(out,x,y,z,i,j,k,w,scale){
  const a=(j*z-k*y)*scale,b=(k*x-i*z)*scale,c=(i*y-j*x)*scale;
  out[0]=x-w*a+j*c-k*b;
  out[1]=y-w*b+k*a-i*c;
  out[2]=z-w*c+i*b-j*a;
}
function sectionHit(p,b,length,x,y,z,distanceSq,model){
  const boxes=fighterSections[model]??sections;
  const i=p[3],j=p[4],k=p[5],w=p[6],norm=i*i+j*j+k*k+w*w;
  const scale=norm>1e-10?2/norm:0;
  local(origin,-x,-y,-z,i,j,k,w,scale);
  local(direction,b.u,b.v,b.w,i,j,k,w,scale);
  let first=Infinity,part=-1;
  // Resolve the engines before their own overlapping wing volumes.
  for(let s=0;s<boxes.length;s++){
    const n=(s+4)%boxes.length;
    if(part>=4 && n===part-4)continue;
    const box=boxes[n];
    let near=0,far=first;
    for(let axis=0;axis<3;axis++){
      const d=direction[axis],o=origin[axis];
      if(Math.abs(d)<1e-9){
        if(o<box[axis] || o>box[axis+3]){far=-1;break;}
        continue;
      }
      const lo=(box[axis]-o)/d,hi=(box[axis+3]-o)/d;
      near=Math.max(near,Math.min(lo,hi));
      far=Math.min(far,Math.max(lo,hi));
      if(near>far)break;
    }
    if(near<=far && near<first){first=near;part=n;}
  }
  // Keep the original forgiving hull radius, but don't let its leading
  // edge consume a wing or tail hit one tick before the bullet arrives.
  if(part>=0 && part!==3)return first<=length?part:-1;
  return first<=length || distanceSq<=(boxes===sections?110.25:20.25)?3:-1;
}

function collisionLoss(a,r,part,now){
  r.collision=true;
  if(part<3){
    // Resolve ties with a previously destroyed surface in favour of impact.
    r.surfaces??=[0,0,0];
    for(let i=0;i<3;i++)r.surfaces[i]=i===part?100:Math.min(99,r.surfaces[i]);
  }
  down(a,r,null,now);
}

function wingGraze(a,r,part,now){
  if(r.hp<=25)return collisionLoss(a,r,part,now);
  interruptRepair(r);
  r.hp-=25;
  r.surfaces??=[0,0,0];
  r.surfaces[part]=Math.min(100,r.surfaces[part]+45);
  r.graze=part+1;
  r.grazeUntil=now+2000;
}

// The deck belongs to the first fighter spawning on this side. No timeout
// frees an occupied rail. Later spawns launch in the air until the pilot
// climbs clear, dies or leaves the active roster.
function assignDeck(a,r){
  r.deck=r.onDeck=undefined;
  if(r.model==='catalina')return;
  for(const other of a.rows.values())if(other.team===r.team && other.onDeck && other.hp)return;
  r.deck=r.onDeck=true;
  r.shield=Infinity; // The timer begins with the first pose, after scene loading.
}

function terrainMap(a){
  return a.wanaka?'wanaka':a.queenstown?'queenstown':a.tasmanArena?'tasman':a.map;
}

function lakeLevel(a,p){
  return a.wanaka && p ? rescueWaterLevel('wanaka',p[0],p[2]) : 0;
}

function simulate(room,a,activeBots,now){
  const groundMap=terrainMap(a);
  let arrivals=false;
  for(const r of a.rows.values()){
    if(r.pendingPose && now>=r.poseDue){
      const data=r.pendingPose;
      r.pendingPose=undefined;
      if(r.hp && now-data.at<=livePoseMs)applyPose(a,r,data,data.at,now);
    }
    if(r.rescue && !r.rescue.savedBy && now>=r.rescue.until)r.rescue=undefined;
    if(!r.hp && !(r.back>now)){
      if(a.settings.manualRespawn && !r.bot && r.deaths && !r.launch)continue;
      if(!a.settings.manualRespawn && r.rescue?.signal)continue;
      r.rescue=undefined;
      r.launch=undefined;
      r.model=r.nextModel??r.model??'catalina';
      r.weapon=r.nextWeapon??r.weapon??'fifty_cal';
      r.nextModel=r.nextWeapon=undefined;
      r.next=0;
      r.poseDue=0;
      r.life=++a.serial;r.hp=100;r.pose=null;r.at=0;r.back=0;r.shield=now+2000;r.hits=undefined;r.shotDown=r.killerId=undefined;
      r.surfaces=r.engines=r.lastHitBy=r.bailed=r.fire=r.collision=r.graze=r.grazeUntil=undefined;
      r.leak=r.flood=r.sunk=r.onWater=undefined;
      r.throttle=1;
      if(a.zone && now>a.started){
        r.deck=r.onDeck=r.reinforce=undefined;
        r.awaitingLane=true;
      }else if(a.settings.carrierStart && !r.bot)assignDeck(a,r);
    }
    if(r.awaitingLane)arrivals=true;
  }
  const elapsed=Math.max(0,(now-a.time)/1000);
  const dt=Math.min(.1,elapsed);
  a.time=now;
  if(arrivals){
    // Project only this tick to resolve a sector change, new incursion or
    // takeover at launch time. Scoring still runs once after combat below.
    const live=[];
    for(const r of a.rows.values())if(r.hp && r.pose && now>=r.shield && now-r.at<=livePoseMs)live.push(r);
    const zone={...a.zone};
    advanceControl(zone,live,dt,elapsed);
    for(const r of a.rows.values())if(r.awaitingLane){
      r.awaitingLane=undefined;
      const forward=zone.airfield===r.team && (zone.status===r.team || zone.status==='open');
      if(a.settings.carrierStart && !r.bot && !forward && now<r.shield)assignDeck(a,r);
      if(!r.deck)r.reinforce=reinforcement(zone,r,a.rows,a.map);
    }
  }
  const red=a.orders && activeOrder(a,'red',now),blue=a.orders && activeOrder(a,'blue',now);
  for(let i=0;i<activeBots;i++){
    const bot=a.bots[i];
    if(!bot.hp)continue;
    bot.throttle=bot.fire?.age>=5?0:1;
    const shot=flyBot(bot,a.rows,dt,now,a.zone,a.settings.collisions,bot.team==='red'?red:blue,a.settings.carrierStart,a.flags);
    bot.at=now;
    // A powerless glide can hit the hills before reaching sea level.
    // Keep terrain sampling out of the ordinary bot flight loop.
    if(bot.engines?.[0]===100 && bot.engines[1]===100 &&
       bot.pose[1]<=2+(a.tasmanArena?Math.max(0,rescueGround(groundMap,bot.pose[0],bot.pose[2])):0)){
      down(a,bot,scorer(a,bot.lastHitBy),now);
      if(a.winner)break;
      continue;
    }
    if(shot)shoot(room,bot,shot,now);
  }
  // Pose freshness and shields stay fixed throughout a volley. Keep roster
  // order for overlapping targets and recheck HP after each earlier hit.
  const targets=[];
  if(a.bullets.length)for(const r of a.rows.values()){
    if(r.hp && r.pose && !(r.shield>now || now-r.at>livePoseMs))targets.push(r);
  }
  let kept=0;
  rounds: for(let i=0;i<a.bullets.length;i++){
    if(a.winner)break;
    const b=a.bullets[i];
    const shooter=a.rows.get(b.owner);
    const weapon=b.weapon??arenaWeapon('fifty_cal');
    if(now-b.start>weapon.lifeSeconds*1000 || !shooter)continue;
    const travel=(now-b.at)*weapon.speed/1000;
    b.at=now;
    // Stop a low shot at the first NZ slope it meets. A delayed tick
    // can cross several triangles, even if both ends are above ground.
    let length=travel,blocked=false;
    if(a.tasmanArena && Math.min(b.y,b.y+travel*b.v)<(a.queenstown || a.wanaka?2200:1500)){
      const steps=Math.max(1,Math.ceil(travel/6));
      for(let n=0;n<=steps;n++){
        const d=travel*n/steps;
        if(b.y+d*b.v<=Math.max(0,rescueGround(groundMap,b.x+d*b.u,b.z+d*b.w))){
          if(!n)continue rounds;
          length=d;
          blocked=true;
          break;
        }
      }
    }
    // An axis farther than the swept reach plus the original 16 m
    // broad-phase radius cannot intersect this step, even for oblique fire.
    const reachX=16+Math.abs(length*b.u),reachZ=16+Math.abs(length*b.w);
    for(let j=0;j<targets.length;j++){
      const r=targets[j];
      const x=r.pose[0]-b.x;
      if(Math.abs(x)>reachX)continue;
      const z=r.pose[2]-b.z;
      if(Math.abs(z)>reachZ || !r.hp || r.id===b.owner)continue;
      if(a.teams && r.team===shooter.team)continue;
      const y=r.pose[1]-b.y;
      const t=Math.min(length,Math.max(0,x*b.u+y*b.v+z*b.w));
      const distanceSq=(x-t*b.u)**2+(y-t*b.v)**2+(z-t*b.w)**2;
      if(distanceSq>256)continue;
      const part=sectionHit(r.pose,b,length,x,y,z,distanceSq,r.model);
      if(part<0)continue;
      if(part<3){
        r.surfaces??=[0,0,0];
        r.surfaces[part]=Math.min(100,r.surfaces[part]+weapon.damage);
      }else if(part===3 && r.model==='catalina'){
        r.leak=true;
        r.flood??=0;
      }else if(part>=4){
        r.engines??=[0,0];
        const index=part-4;
        if(r.engines[index]<100){
          r.engines[index]+=50;
          if(r.engines[index]===100)ignite(r,index);
        }
      }
      interruptRepair(r);
      shooter.gunHits++;
      r.lastHitBy=shooter.scoreId??shooter.id;
      r.hp-=weapon.damage;
      if(r.hp<=0)down(a,r,shooter,now);
      else if(a.teams){
        r.hits??=new Map();
        r.hits.set(r.lastHitBy,now);
      }
      continue rounds;
    }
    if(blocked)continue;
    b.x+=b.u*length;b.y+=b.v*length;b.z+=b.w*length;
    a.bullets[kept++]=b;
  }
  a.bullets.length=kept;
  // Resolve the earliest pair first. Never award points for deliberate ramming.
  if(!a.winner && a.settings.collisions){
    let touching;
    for(const pair of contactPairs(a.rows.values(),now)){
      const [first,second,p,q]=pair;
      if(!first.hp || !second.hp)continue;
      if(pair.glance){
        // One penalty per brush, even if the wings overlap across several ticks.
        // A deeper contact on a later tick still triggers full breakup.
        const key=Math.min(first.life,second.life)+':'+Math.max(first.life,second.life);
        (touching??=new Set()).add(key);
        if(a.touching?.has(key))continue;
        wingGraze(a,first,p,now);
        wingGraze(a,second,q,now);
        a.feed=first.name+' and '+second.name+' clipped wingtips';
        a.until=now+2000;
        continue;
      }
      collisionLoss(a,first,p,now);
      collisionLoss(a,second,q,now);
      a.feed=first.name+' and '+second.name+' collided';
    }
    a.touching=touching;
  }
  // Finish projectile damage first so a direct kill cannot score again from fire.
  for(const r of a.rows.values()){
    if(a.winner)break;
    if(!r.hp || !r.fire)continue;
    if(advanceFire(r,dt,now))down(a,r,scorer(a,r.lastHitBy),now);
    if(r.bot && !r.fire)r.throttle=1;
  }
  // A lethal fire has already consumed the life. Only survivors can sink.
  for(const r of a.rows.values()){
    if(a.winner)break;
    if(r.hp && r.leak && advanceFlood(r,dt,now,lakeLevel(a,r.pose))){
      r.sunk=true;
      startRescue(r,now,groundMap);
      down(a,r,scorer(a,r.lastHitBy),now);
    }
  }
  if(a.flags)a.winner=advanceFlags(a,now,livePoseMs);
  if(a.zone){
    // Resolve hits first. A downed aircraft or stale pose cannot hold the sky.
    const live=[];
    for(const r of a.rows.values())if(r.hp && r.pose && now>=r.shield && now-r.at<=livePoseMs)live.push(r);
    a.winner=advanceControl(a.zone,live,dt,elapsed);
  }
  if(a.winner)a.bullets.length=0;
  else {
    a.activePickup=false;
    for(const r of a.rows.values()){
      updateRepair(r,now);
      if(r.rescue){
        advanceRescue(a,r,now);
        if(r.rescue.by)a.activePickup=true;
      }
    }
  }
}
