import test from 'node:test';
import assert from 'node:assert/strict';
import {targetCost,flyBot} from '../server/bots.mjs';

test('Team pilots choose the attacker over a closer uncommitted enemy when covering a damaged wingman',()=>{
  function focus(skill){
    const {pilot,rows,add}=scenario();
    pilot.slot=0;
    pilot.skill=skill;
    pilot.life=1;
    add('closer',90,'blue').pose[9]=72;
    flyBot(pilot,rows,0,1000);
    return pilot.flight.focus;
  }
  assert.equal(focus('cadet'),'closer');
  assert.equal(focus('ace'),'enemy');
});

function scenario(){
  const rows=new Map();
  function add(id,z,team='red',hp=100){
    const r={id,team,hp,pose:[0,550,z,0,0,0,1,0,0,-72],at:1000};
    rows.set(id,r);
    return r;
  }
  const pilot=add('pilot',500),enemy=add('enemy',0,'blue'),ally=add('ally',-250,'red',30);
  const score=(skill='ace')=>targetCost({...pilot,skill},enemy,rows,100,1000);
  return {pilot,enemy,ally,add,score,rows};
}

test('Aces and Veterans divert to cover damaged teammates, Cadets stay on course',()=>{
  const {pilot,ally,score}=scenario();
  assert.ok(score('ace')<score('veteran') && score('veteran')<80);
  assert.equal(score('cadet'),100);
  const urgent=score();
  ally.hp=58;
  assert.ok(score()>urgent && score()<100);
  pilot.team=undefined;
  assert.equal(score(),100);
});

test('Cover checks altitude, range, direction, health, recent poses and spawn shields',()=>{
  for(const change of [
    ({ally})=>ally.pose[1]+=650, ({pilot})=>pilot.pose[2]=1200,
    ({enemy})=>enemy.pose[9]=72, ({ally})=>ally.pose[9]=72,
    ({ally})=>ally.hp=100, ({ally})=>ally.hp=0, ({ally})=>ally.at=0,
    ({ally})=>ally.pose=null, ({ally})=>ally.shield=1100, ({enemy})=>enemy.shield=1100,
    ({ally})=>ally.team='blue'
  ]){
    const state=scenario();
    change(state);
    assert.equal(state.score(),100,String(change));
  }
});

test('Two active allied bots on a target deter a third, independently of human intent',()=>{
  const {add,ally,score}=scenario();
  ally.hp=100;
  const first=add('first',230),second=add('second',260);
  for(const r of [first,second])r.flight={focus:'enemy'};
  first.bot=true;
  assert.equal(score(),100);
  second.bot=true;
  assert.ok(score()>score('veteran') && score('veteran')>100);
  assert.equal(score('cadet'),100);
  second.flight.breakUntil=1500;
  assert.equal(score(),100);
  second.flight.breakUntil=0;
  second.hp=0;
  assert.equal(score(),100);
});
