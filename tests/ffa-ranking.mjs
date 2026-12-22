import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {Scene} from 'three';


// As in final-fighter, import the actual browser class with Vite-style paths.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  },
});
const {Arena}=await import('../src/game/Arena.ts');
hooks.deregister();

test('Limited free-for-all ranks kills above points without suppressing assists',t=>{
  const rows=[
    {id:'a',slot:0,kills:1,assists:6,deaths:0,name:'Able'},
    {id:'b',slot:1,kills:2,assists:0,deaths:2,name:'Baker'},
  ];
  const arena=new Arena(new Scene(),{rows},{playerId:'a',dispose(){}});
  t.after(()=>arena.dispose());
  assert.equal(arena.hud.leader,'Able');
  for(const limit of [{killLimit:2},{clock:{seconds:0,overtime:false}}]){
    arena.state={rows,...limit,winner:'ffa',winnerId:'b'};
    const hud=arena.hud;
    assert.equal(hud.leader,'Baker');
    assert.equal(hud.winnerName,'Baker');
    assert.equal(hud.best,2);
    assert.equal(hud.ranks[1].points,2500);
    assert.equal(hud.ranks[1].assists,6);
    assert.equal(arena.hud.ranks,hud.ranks);
  }
  arena.state={rows,teams:{red:1,blue:2},killLimit:3};
  assert.equal(arena.hud.leader,'Able');
});

test('Flag Run promotes a pilot after a capture even when combat stats stay unchanged',t=>{
  const rows=[
    {id:'a',slot:0,kills:5,deaths:0,name:'Able',team:'red'},
    {id:'b',slot:1,kills:0,deaths:1,name:'Baker',team:'blue'},
  ];
  const arena=new Arena(new Scene(),{rows,teams:{red:5,blue:0}},{playerId:'a',dispose(){}});
  t.after(()=>arena.dispose());
  assert.equal(arena.hud.ranks[0].captures,undefined);
  arena.state.flags={};
  assert.equal(arena.hud.ranks[0].captures,0);
  arena.state.flags.captures={b:1};
  const ranks=arena.hud.ranks;
  assert.equal(ranks[0].id,'b');
  assert.equal(ranks[0].captures,1);
  assert.equal(arena.hud.ranks,ranks);
});
