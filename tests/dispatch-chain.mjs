import {after,test} from 'node:test';
import assert from 'node:assert/strict';

const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
const files=new Map();
let blocked=false;
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>files.get(key)??null,
  setItem(key,value){if(blocked)throw Error('Full');files.set(key,value);},
  removeItem(key){if(blocked)throw Error('Blocked');files.delete(key);},
}});
after(()=>{
  if(original)Object.defineProperty(globalThis,'localStorage',original);
  else delete globalThis.localStorage;
});
const {DISPATCH_ROUTES,dispatchPreview,dispatchStart,dispatchRead,dispatchFinish,dispatchReplay,dispatchClear}=
  await import('../src/game/DispatchChain.ts');

test('Every operation branches twice and resolves every sequence in three different flights',()=>{
  assert.deepEqual(DISPATCH_ROUTES.map(r=>r.id),['storm','wildfire','relief']);
  for(const {id,title} of DISPATCH_ROUTES){
    const paths=new Set();
    for(let bits=0;bits<8;bits++){
      let state=dispatchStart('a',id);
      const maps=new Set(),missions=new Set();
      let wins=0;
      for(let i=0;i<3;i++){
        assert.equal(state.step,i+1);
        assert.equal(state.title,title);
        assert.equal(state.complete,false);
        assert.ok(state.next && state.brief && state.token);
        assert.deepEqual(dispatchRead('a'),state);
        maps.add(state.map);
        missions.add(state.next);
        const success=!!(bits&(1<<i));
        wins+=Number(success);
        const next=dispatchFinish('a',state.token,success,i+1);
        assert.deepEqual(next.results[i],{mission:state.next,success,score:i+1});
        assert.deepEqual(dispatchFinish('a',state.token,!success,900),next);
        state=next;
      }
      assert.equal(maps.size,3);
      assert.equal(missions.size,3);
      paths.add([...missions].join('/'));
      assert.equal(state.wins,wins);
      assert.equal(state.score,6);
      assert.equal(state.complete,true);
      assert.equal(state.next,undefined);
      assert.match(state.summary,new RegExp(wins+'/3 successful'));
      assert.deepEqual(dispatchFinish('a',state.token,true,900),state);
    }
    assert.equal(paths.size,4);
  }
});

test('Preview leaves a pilot save alone, and replay invalidates old result events',async()=>{
  const first=dispatchStart('default','relief');
  const second=dispatchFinish('default',first.token,false,350.2);
  const preview=dispatchPreview('default','wildfire');
  assert.equal(preview.token,'');
  assert.deepEqual(dispatchRead('default'),second);
  const fresh=await import('../src/game/DispatchChain.ts?reload');
  assert.deepEqual(fresh.dispatchRead('default'),second);
  const retry=dispatchReplay('default');
  assert.equal(retry.route,first.route);
  assert.notEqual(retry.seed,first.seed);
  assert.equal(retry.results.length,0);
  assert.deepEqual(dispatchFinish('default',first.token,true),retry);
  const other=dispatchStart('b','wildfire');
  for(const field of ['map','next','brief'])assert.equal(other[field],preview[field]);
  assert.deepEqual(dispatchFinish('b',retry.token,false),other);
  dispatchClear('default');
  assert.equal(dispatchRead('default'),undefined);
  assert.equal(dispatchReplay('default'),undefined);
  assert.equal(dispatchFinish('default',retry.token,true),undefined);
  assert.deepEqual(dispatchRead('b'),other);
});

test('Unavailable storage preserves in-tab progress and clear masks stale disk state',()=>{
  const first=dispatchStart('guest');
  blocked=true;
  try{
    const next=dispatchFinish('guest',first.token,true,NaN);
    assert.equal(next.sessionOnly,true);
    assert.equal(next.score,0);
    assert.deepEqual(dispatchRead('guest'),next);
    dispatchClear('guest');
    assert.equal(dispatchRead('guest'),undefined);
  }finally{blocked=false;}
  assert.equal(dispatchStart('guest').sessionOnly,false);
});

test('Corrupt route, run and history never launch a synthetic mission',()=>{
  files.clear();
  dispatchStart('c');
  const [key,raw]=files.entries().next().value;
  const data=JSON.parse(raw);
  for(const patch of [{route:'__proto__'},{run:-1},{outcomes:[[false,-1]]},{outcomes:[[1,5]]},
    {outcomes:Array(4).fill([true,1])}]){
    files.set(key,JSON.stringify({...data,...patch}));
    assert.equal(dispatchRead('c'),undefined);
  }
  files.set(key,'{broken');
  assert.equal(dispatchRead('c'),undefined);
});
