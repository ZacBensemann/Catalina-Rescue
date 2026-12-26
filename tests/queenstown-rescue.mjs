import assert from 'node:assert/strict';
import test from 'node:test';
import {AlpineRescue} from '../src/game/AlpineRescue.ts';
import {alpineRoutes} from '../src/game/AlpineRoutes.ts';

const {ridge,raft,final,start}=alpineRoutes[0];
const scout={id:'lead',...ridge,y:ridge.y+100,speed:50,onWater:false};
const crew={id:'wing',...raft,y:2,speed:0,onWater:true};

test('Search needs a continuous pass in the altitude band, then guides the crew along the lake',()=>{
  const game=new AlpineRescue(0);
  const begin=game.view({...scout,...start});
  assert.equal(Math.round(begin.bearing),223);
  assert.equal(Math.round(begin.distance),1280);
  for(const override of [{y:ridge.y+69},{y:ridge.y+461},{x:ridge.x+401},{onWater:true},{speed:NaN}]){
    assert.equal(game.update(1,[scout]).progress,.5);
    assert.equal(game.update(2,[{...scout,...override}]).progress,0);
  }
  game.update(1,[{...scout,y:ridge.y+70,x:ridge.x+400}]);
  const s=game.update(1,[{...scout,y:ridge.y+460}]);
  assert.equal(s.phase,'approach');
  assert.equal(s.scout,scout.id);
  assert.equal(game.view(scout).viaFinal,true);
  assert.equal(game.view(scout).x,final.x);
  assert.equal(game.view({...scout,...final}).x,raft.x);
  assert.equal(game.view(crew).distance,0);
});

test('Crew can divide tasks but cannot combine partial holds or duplicate a rescue',()=>{
  const game=new AlpineRescue(0);
  assert.equal(game.update(1,[scout,scout,crew]).progress,.5);
  assert.equal(game.update(1,[{...scout,id:'second'}]).phase,'search');
  game.update(1,[{...scout,id:'second'}]);
  assert.equal(game.update(1,[crew,crew]).progress,.25);
  const third={...crew,id:'third',speed:3};
  game.update(2,[crew,third]);
  const guest=new AlpineRescue(0);
  assert.equal(guest.sync(JSON.parse(JSON.stringify(game.snapshot()))),true);
  assert.equal(guest.view(third).ownProgress,.5);
  assert.equal(guest.view(third).progress,.75);
  assert.equal(game.update(1,[third]).progress,.75);
  assert.equal(game.update(.1,[]).phase,'approach');
  const end=game.update(4,[third,crew]);
  assert.equal(end.by,crew.id);
  assert.equal(end.scout,'second');
  assert.equal(end.rescued,3);
  assert.deepEqual(game.update(80,[third]),end);
  assert.ok(guest.sync(end));
  assert.deepEqual(guest.snapshot(),end);
});

test('Water, speed and standoff limits, exact deadline and practice scoring',()=>{
  const game=new AlpineRescue(0,true);
  for(const override of [{speed:7},{speed:-1},{x:raft.x+76},{y:70},{onWater:false},{z:Infinity}]){
    assert.equal(game.update(5,[{...crew,...override}]).progress,0);
  }
  game.update(326,[]);
  const last=game.update(4,[{...crew,speed:6.99,x:raft.x+75}]);
  assert.equal(last.phase,'saved');
  assert.equal(last.seconds,0);
  const quick=new AlpineRescue(0,true).update(4,[crew]);
  const rough=new AlpineRescue(0,true).update(4,[{...crew,speed:6,x:raft.x+70}]);
  assert.ok(quick.score>rough.score && rough.score>last.score);
  const late=new AlpineRescue(0,true);
  late.update(356.1,[]);
  assert.equal(late.update(10,[crew]).phase,'lost');
  assert.equal(late.update(10,[crew]).rescued,0);
});

test('Late arrivals accept host progress but refuse invalid, mismatched and older state',()=>{
  const host=new AlpineRescue(0),guest=new AlpineRescue(0);
  const old=host.snapshot();
  host.update(2,[scout]);
  const current=host.update(2,[crew]);
  assert.ok(guest.sync(current));
  current.holds[0][1]=0;
  assert.equal(guest.view(crew).ownProgress,.5);
  for(const invalid of [old,null,42,...[{routeIndex:1},{phase:'landed'},{seconds:NaN},
    {practice:true},{score:-1},{rescued:3},{holds:[['wing',.7]]},{holds:[['wing',.5],['wing',.5]]},
    {by:'fake'},{progress:2}].map(p=>({...host.snapshot(),...p}))]){
    assert.equal(guest.sync(invalid),false);
    assert.deepEqual(guest.snapshot(),host.snapshot());
  }
  const final=host.update(2,[crew]);
  assert.ok(new AlpineRescue(0).sync(final));
});

test('Water approach directs the pilot to the landing path, then flare, taxi and hold',()=>{
  const game=new AlpineRescue(0,true);
  const cue=(pos)=>game.view({...scout,...pos}).hint;
  assert.match(cue(final),/On slope/);
  assert.match(cue({...final,y:270}),/High/);
  assert.match(cue({...final,y:130}),/Low/);
  assert.match(cue({...raft,y:50}),/circle/);
  assert.match(cue({...raft,y:5}),/Settle/);
  assert.match(cue({...crew,speed:10}),/Slow/);
  assert.match(cue(crew),/Hold/);
});
