import assert from 'node:assert/strict';
import test from 'node:test';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {flyBot} from '../server/bots.mjs';
import {advanceFlags,createFlags} from '../server/flags.mjs';

function pilot(slot,team='red'){
  return {id:'pilot-'+slot,slot,team,map:'lagoon',bot:true,life:slot+1,
    model:'catalina',hp:100,at:0,shield:0,next:0,skill:'veteran'};
}
const roster=(...pilots)=>new Map(pilots.map(p=>[p.id,p]));
function fly(bot,rows,flags,now,command){
  bot.at=now;
  return flyBot(bot,rows,.05,now,undefined,true,command,false,flags);
}

test('Unopposed pilots physically cross both gates and complete three runs within the round',()=>{
  for(const [map,team,skill,model] of [
    ['lagoon','red','veteran','corsair'],['reach','blue','ace','zero'],
    ['fjord','red','cadet','catalina'],['rift','blue','cadet','mustang'],
  ]){
    const bot={...pilot(0,team),map,model,skill};
    const flags=createFlags(map),rows=roster(bot);
    const away=flags.bases[team==='red'?'blue':'red'];
    let winner,steals=0;
    for(let t=0;t<300000 && !winner;t+=50){
      const last=bot.pose?.slice(0,3);
      fly(bot,rows,flags,t);
      const [x,y,z]=bot.pose;
      if(last)assert.ok(Math.hypot(x-last[0],y-last[1],z-last[2])<5,'normal airspeed');
      const carrying=!!away.carrier;
      winner=advanceFlags({rows,flags},t,750);
      if(!carrying && away.carrier){
        assert.ok(Math.hypot(x-away.x,z-away.z)<=flags.radius && y<=flags.ceiling);
        steals++;
      }
    }
    assert.equal(winner,team,map);
    assert.equal(steals,3);
  }
});

test('A runner already inside the enemy base exits and re-enters for a returned flag',()=>{
  const bot=pilot(0),rows=roster(bot),flags=createFlags('lagoon');
  const away=flags.bases.blue;
  fly(bot,rows,flags,0);
  bot.pose.splice(0,3,away.x,550,away.z);
  bot.flagEntry=bot.life;
  let outside=false;
  for(let t=50;t<30000 && !away.carrier;t+=50){
    fly(bot,rows,flags,t);
    advanceFlags({rows,flags},t,750);
    if(!bot.flagEntry)outside=true;
  }
  assert.ok(outside);
  assert.equal(away.carrier,bot.id);
});

test('A guard defends home, pursues the thief, then obeys the squad leader',()=>{
  const runner=pilot(0),guard=pilot(1),bait=pilot(2,'blue'),thief=pilot(3,'blue');
  const rows=roster(runner,guard,bait,thief),flags=createFlags('lagoon');
  const home=flags.bases.red;
  bait.pose=[0,550,-650,0,0,0,1,0,0,-70];
  thief.pose=[home.x,550,home.z,0,0,0,1,0,0,-70];
  fly(guard,rows,flags,0);
  assert.equal(guard.flight.focus,thief.id);
  thief.pose[2]=-1800;
  fly(guard,rows,flags,50);
  assert.equal(guard.flight.focus,undefined);
  home.carrier=thief.id;
  fly(guard,rows,flags,100);
  assert.equal(guard.flight.focus,thief.id);
  fly(guard,rows,flags,150,{order:'attack',target:bait.id,pilot:runner});
  assert.equal(guard.flight.focus,bait.id);
  fly(guard,rows,flags,800);
  assert.equal(guard.flight.focus,undefined,'no tracking stale carriers');
});

test('A runner switches to covering a human flag carrier against a tail attacker',()=>{
  const runner=pilot(0),human={...pilot(1),bot:false},foe=pilot(2,'blue');
  const flags=createFlags('lagoon'),rows=roster(runner,human,foe);
  human.pose=[600,550,60,0,0,0,1,0,0,-72];
  foe.pose=[600,550,360,0,0,0,1,0,0,-72];
  fly(runner,rows,flags,0);
  assert.equal(runner.flight.focus,undefined);
  flags.bases.blue.carrier=human.id;
  fly(runner,rows,flags,50);
  assert.equal(runner.flight.focus,foe.id);
  fly(runner,rows,flags,100,{order:'regroup',pilot:human});
  assert.equal(runner.flight.focus,undefined);
});

test('Both flights steal and score in a live referee simulation with collisions enabled',()=>{
  const host={id:'host',name:'Host',sendRawText(){}};
  const room={hostId:host.id,players:new Map([[host.id,host]])};
  arenaEvent(room,host,'arenaOpen',{map:'lagoon',teams:true,flags:true,
    allies:3,enemies:3,collisions:true},1000);
  const a=room.arena,f=a.flags;
  let simultaneous=false;
  for(let t=1050;t<=301000 && !a.winner;t+=50){
    tickArena(room,t);
    if(f.bases.red.carrier && f.bases.blue.carrier)simultaneous=true;
  }
  assert.ok(simultaneous);
  assert.ok(f.red>0 && f.blue>0);
  assert.equal(f[a.winner],f.goal);
});
