import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaTimePlan, dispatchBrief, milfordBrief} from '../src/ui/DispatchBrief.ts';
import {MAX_ROOM_PLAYERS} from '../src/net/MultiplayerProtocol.ts';
import {arenaEvent, tickArena} from '../server/arena.mjs';
import {createControl} from '../server/control.mjs';
import {roundClock} from '../server/round-clock.mjs';

const fight=(rule,limit='0',minutes='0',contact='off')=>
  dispatchBrief('dogfight',rule,'0',contact,limit,minutes)[1];

test('Milford wind and queue advice stays on departure starts',()=>{
  for(const touch of [false,true])for(const start of ['cold','runway']){
    const [,orders]=milfordBrief(start,touch,true);
    assert.match(orders,/Wingmen.*gap.*Runway 29.*0 kt.*320°.*50% flaps.*full power/);
    if(start==='cold')assert.match(orders,touch?/Tap Start engine.*Release brake/:/engine.*parking brake/);
    else assert.match(orders,touch?/Tap NAV/:/cycles destinations/);
    assert.doesNotMatch(milfordBrief(start,touch)[1],/Wait for a gap/);
  }
  for(const start of ['air','bay','peaks','falls']){
    assert.doesNotMatch(milfordBrief(start,false,true)[1],/320°|Runway 29|full power/);
  }
});

test('Changing sorties restores the right objectives and launch labels',()=>{
  const [heading,rescue]=dispatchBrief('run');
  assert.equal(heading,'Orange Smoke');
  assert.equal(dispatchBrief('circuit')[0],'Lagoon Circuit');
  assert.equal(dispatchBrief('tasman')[0],'Tasman Bay');
  assert.match(rescue,/48 m.*75 kt/);
  assert.match(dispatchBrief('circuit')[1],/gold.*82 kt/);
  assert.match(dispatchBrief('tasman')[1],/Motueka.*parking brake/);
  const [patrol,practice]=dispatchBrief('free','coop','3');
  assert.equal(patrol,'Naval patrol');
  assert.match(practice,/320 m.*touch Fire.*tap Bomb/);
  const [title,orders,action]=dispatchBrief('free','coop','breakwater');
  assert.equal(title,'Operation Breakwater');
  assert.match(orders,/45 seconds.*two patrols.*350 points/);
  assert.equal(action,'Launch Breakwater');
  assert.doesNotMatch(dispatchBrief('free')[1],/gunboats|radar/);
  assert.equal(dispatchBrief('free')[0],'Open Pacific');
});

test('Breakwater explains the strike pursuit and recon choice at both entry heights',()=>{
  for(const touch of [true,false])for(const low of [true,false]){
    const briefing=(naval)=>dispatchBrief('free','coop',naval,'off','0','0',touch,false,false,low)[1];
    const orders=briefing('breakwater');
    assert.match(orders,/45 seconds.*strike or scout two patrols/);
    assert.match(orders,/On strike, up to 6 fighters launch in pairs/);
    assert.match(orders,/Bomb the radar to stop reinforcements.*350 points/);
    assert.match(orders,/Overfly the tender at 60–450 m to escape/);
    if(low)assert.match(orders,touch?/Tap Torpedo.*TORP/:/Select torpedoes.*release/);
    assert.doesNotMatch(briefing('3'),/reinforcements|tender|strike/);
  }
});

test('Coastal Strike keeps one shore installation and either-order objectives at both heights',()=>{
  for(const low of [true,false]){
    const [title,orders,action]=dispatchBrief('free','coop','coastal','off','0','0',false,false,false,low);
    assert.equal(title,'Coastal Strike');
    assert.match(orders,low?/Torpedo.*bombs/:/B-25.*High/);
    assert.match(orders,/any one gunboat.*radar-guided shore battery in either order/);
    assert.match(orders,/No fighters.*Overfly the tender at 60–450 m/);
    assert.doesNotMatch(orders,/reinforcements|45 seconds|scout/);
    assert.equal(action,'Launch Coastal Strike');
  }
});

test('Quick Play explains the round and vote in one sentence',()=>{
  for(const offline of [false,true]){
    const [,orders,action]=dispatchBrief('dogfight','quick','0','off','0','0',false,offline,true);
    assert.match(orders,/^[^.]*five-minute rounds[^.]*vote[^.]*\.$/);
    assert.equal(orders.includes('beta'),!offline);
    assert.equal(action,'Start Quick Play');
  }
});

test('Launch headings follow the selected rule and only team battles use the zone setting',()=>{
  for(const [rule,title] of Object.entries({
    quick:'Quick Play', solo:'Solo dogfight', coop:'Co-op', duel:'Duel', series:'First to 3',
  })){
    assert.equal(dispatchBrief('dogfight',rule,'0','off','rotating')[0],title);
  }
  for(const offline of [true,false]){
    for(const [rule,limit,title] of [
      ['teams','rotating','Island Hop'], ['teams','control','Hold the Sky'],
      ['teams','10','Team battle'], ['arena','control','Free-for-all'],
    ]){
      const [heading,,action]=dispatchBrief('dogfight',rule,'0','off',limit,'0',false,offline);
      assert.equal(heading,title);
      assert.equal(action,offline?'Start battle':'Fly dogfight');
    }
  }
});

test('Non-team modes ignore stale team settings and only arenas use collision rules',()=>{
  for(const [mode,hint] of [['coop',/escorts/],['series',/three rounds/],['duel',/First aircraft lost/],['arena',/Wingman/]]){
    const orders=fight(mode,'control','5','on');
    assert.match(orders,hint);
    assert.doesNotMatch(orders,/overtime|zone|Red/);
    assert.equal(orders.includes('collisions'),mode==='arena');
  }
  assert.match(fight('arena'),new RegExp('Respawn after 3 seconds.*'+MAX_ROOM_PLAYERS+' seats'));
  assert.match(fight('teams','1'),/1 kill wins.*No time limit/);
  assert.match(fight('teams','20','3','on'),/20 kills.*3 minutes.*collisions.*No kill credit/);
  assert.match(fight('teams'),/No kill limit.*No time limit/);
  assert.doesNotMatch(fight('teams'),/collisions|overtime/);
});

test('Island Hop rotates sectors while retaining the Hold the Sky victory rules',()=>{
  const orders=fight('teams','rotating','3','on');
  assert.match(orders,/^Island Hop.*three sectors.*30 seconds.*60 seconds total/);
  assert.match(orders,/Bots count.*Contested.*3 minutes.*control time.*overtime.*collisions/);
  assert.doesNotMatch(orders,/rotating kills|kill limit/);
  assert.match(fight('teams','rotating'),/No time limit/);
  for(const mode of ['coop','arena','duel','series']){
    assert.doesNotMatch(fight(mode,'rotating'),/Island Hop|sectors|control time/);
  }
  assert.doesNotMatch(fight('teams','control'),/Island Hop|sectors/);
});

test('Hosted arena briefs name the beta cutoff without changing the requested rules',()=>{
  for(const minutes of ['0','1','15']){
    for(const rule of ['teams','arena']){
      const text=dispatchBrief('dogfight',rule,'0','off','rotating',minutes,false,false,true)[1];
      assert.match(text,/beta clock.*Respawn after 3 seconds.*Change aircraft and guns/);
      assert.doesNotMatch(text,/No time limit/);
      const timed=rule==='teams' && minutes!=='0';
      assert.equal(text.includes('overtime'),timed);
      const plan=arenaTimePlan(rule==='teams',minutes,42);
      assert.match(plan,/beta ends/);
      assert.equal(plan.includes('overtime'),timed);
      assert.equal(arenaTimePlan(rule==='teams',minutes,0),'Beta ended');
      const offline=dispatchBrief('dogfight',rule,'0','off','rotating',minutes,false,true,true)[1];
      assert.doesNotMatch(offline,/beta/);
    }
  }
  assert.equal(arenaTimePlan(true,'0'),'No time limit');
  assert.equal(arenaTimePlan(true,'1'),'1 minute + overtime');
  assert.equal(arenaTimePlan(false,'15'),'');
  for(const mode of ['coop','duel','series','solo']){
    assert.doesNotMatch(dispatchBrief('dogfight',mode,'0','off','0','0',false,false,true)[1],/beta/);
  }
});

test('Relay balances human arrivals independently of bots and preserves sides after host transfer',()=>{
  const room={hostId:'host',players:new Map()};
  function join(id){
    const p={id,name:id,scoreId:id,seat:id==='host'?'pilot':'wingman',ready:true,sendRawText(){}};
    room.players.set(id,p);
    return p;
  }
  const host=join('host');
  arenaEvent(room,host,'arenaOpen',{map:'coral',teams:true,enemies:5},1000);
  join('wing');
  join('third');
  tickArena(room,1100);
  const side=id=>room.arena.rows.get(id).team;
  assert.deepEqual(['host','wing','third'].map(side),['red','blue','red']);
  room.players.delete('host');
  room.hostId='wing';
  room.players.get('wing').seat='pilot';
  tickArena(room,1200);
  assert.equal(side('wing'),'blue');
  assert.match(fight('teams'),/Host starts Red.*human teams.*Red on ties/);
});

test('Briefed time limits and overtime use control time or kills as the relay does',()=>{
  for(const minutes of [1,3,5,10,15])for(const control of [true,false]){
    const teams={red:0,blue:0};
    const zone=control?createControl('coral'):undefined;
    const match={started:0,teams,zone,settings:{minutes}};
    const text=fight('teams',control?'control':'0',String(minutes));
    assert.ok(text.includes(minutes+' '+(minutes===1?'minute,':'minutes,')));
    assert.match(text,control?/more control time/:/more kills/);
    if(control){
      assert.ok(text.includes(zone.goal+' seconds total'));
      teams.red=7; // Kill lead cannot decide a tied control match.
    }
    assert.match(text,/Next lead wins overtime/);
    match.clock=roundClock(match,minutes*60000);
    assert.equal(match.clock.overtime,true);
    assert.equal(match.winner,undefined);
    (zone??teams).blue++;
    roundClock(match,minutes*60000+100);
    assert.equal(match.winner,'blue');
  }
});

test('Free-for-all briefs the selected kill target or clock without a stale second limit',()=>{
  for(const limit of ['10','15','20','30']){
    const kills=fight('arena',limit,'7');
    assert.ok(kills.includes('First to '+limit+' kills'));
    assert.doesNotMatch(kills,/overtime|minutes|points/);
  }
  for(const minutes of ['5','7','10','15']){
    const time=fight('arena','0',minutes);
    assert.ok(time.includes('At '+minutes+' minutes'));
    assert.match(time,/most kills wins.*overtime/);
    assert.doesNotMatch(time,/First to/);
  }
});
