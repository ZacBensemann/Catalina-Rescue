import assert from 'node:assert/strict';
import test from 'node:test';
import {packArenaRows, unpackArenaRows} from '../server/arena-codec.mjs';

const wire = value => JSON.parse(JSON.stringify(value));
const pilot = Object.freeze({
  id:'pilot', slot:0, life:1, hp:100, kills:0, deaths:0, assists:0, gunHits:0,
  model:'catalina', weapon:'fifty_cal', pose:null, seconds:0,
});
const pose = Object.freeze([-4.55,400,67.1,0,0,0,1,30,0,-50]);

test('Arena rows preserve omitted counters, zero baselines, bot metadata and damage',()=>{
  const rows = Object.freeze([pilot, Object.freeze({
    ...pilot, id:'bot-1', slot:1, team:undefined, life:2, pose,
    bot:true, skill:'ace', name:'AI 01', assists:undefined, gunHits:undefined,
    hp:43, repair:0, surfaces:[0,10,20], engines:[0,100], fire:{mask:2,age:7.75,idle:0},
    graze:1, leak:true, flood:0, sunk:false,
  }), Object.freeze({
    ...pilot, id:'wing', slot:2, team:'blue', life:3, hp:0, kills:2, deaths:1,
    assists:1, gunHits:8, model:'zero', weapon:'heavy', deck:true, deckProtected:false,
    nextModel:'mustang', nextWeapon:'autocannon', killerId:'bot-1', shotDown:true,
    collision:true, bailed:true, seconds:3,
  })]);
  const packed = packArenaRows(rows);
  assert.deepEqual(packed.map(row=>row.length),[13,14,14]);
  assert.deepEqual(unpackArenaRows(packed),wire(rows));
  assert.deepEqual(unpackArenaRows(wire(packed)),wire(rows));
});

test('Each roster size decodes independently and costs less than object rows',()=>{
  for (let size=1;size<=16;size++) {
    const rows = Array.from({length:size},(_,slot)=>({
      ...pilot, slot, id:'pilot-'+slot, life:slot+1, team:slot%2?'red':'blue', pose,
    }));
    const packed = JSON.stringify(packArenaRows(rows));
    assert.ok(packed.length < JSON.stringify(rows).length);
    assert.deepEqual(unpackArenaRows(JSON.parse(packed)),rows);
  }
});

test('Malformed rows reject the entire snapshot without allowing field overrides',()=>{
  const [base] = packArenaRows([pilot]);
  for (const invalid of [null, {}, [], Array(17).fill(base), [null], [pilot],
    [base.slice(1)], [[...base, {}, {}]], [base, base.with(0,'other')], [base, base.with(1,1)]]) {
    assert.equal(unpackArenaRows(invalid),null);
  }
  for (const [i,value] of [[0,''],[1,16],[2,'green'],[3,-1],[4,101],[5,0.5],[6,NaN],
    [7,false],[8,'0'],[9,'plane'],[10,'constructor'],[11,[]],[11,pose.with(3,Infinity)],
    [11,Array(10)],[12,-1]]) {
    assert.equal(unpackArenaRows([base.with(i,value)]),null);
  }
  for (const extra of [null, [], {id:'other'}, {kills:50}, {constructor:{}},
    JSON.parse('{"__proto__":{"bot":true}}'), {fire:{mask:3,age:0}},
    {engines:[10]}, {surfaces:[1,-2,3]}, {skill:'elite'}, {deck:1}, {graze:3}]) {
    assert.equal(unpackArenaRows([[...base,extra]]),null);
  }
});
