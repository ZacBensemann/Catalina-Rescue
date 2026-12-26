import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Scene,Vector3} from 'three';
import {arenaRadius,arenaCeiling,outside,tagBoundary,tagReentry,TagBot,TagRound} from '../src/game/TagRound.ts';
import {loadTerrain,Tasman} from '../src/world/Tasman.ts';

test('Air Tag boundary, returning pilots and bots clear the Motueka terrain',async t=>{
  const image=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  const ctx=new Proxy({createImageData:image,getImageData:(x,y,w,h)=>image(w,h)},
    {get:(obj,k)=>obj[k]??(()=>ctx)});
  globalThis.document={baseURI:'https://example.invalid/',createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  t.mock.method(globalThis,'fetch',async()=>new Response(readFileSync(new URL('../public/tasman.bin',import.meta.url))));
  await loadTerrain();
  const world=new Tasman(new Scene());
  const height=(x,z)=>world.height(x,z)??0;
  const line=tagBoundary(height);
  assert.equal(line.length,120*6);
  let raised=0;
  for(let i=0;i<line.length;i+=6){
    const [base,post,a,b,upper,last]=line.slice(i,i+6);
    assert.ok(Math.abs(Math.hypot(base.x,base.z)-arenaRadius)<1e-6);
    assert.equal(base.y,height(base.x,base.z)+4);
    assert.ok(base.y<post.y);
    for(const p of [a,b])assert.ok(p.y>=height(p.x,p.z)+28);
    if(a.y>40)raised++;
    assert.equal(upper.y,arenaCeiling);
    assert.equal(last.y,arenaCeiling);
  }
  assert.ok(raised>0);
  const traffic=[];
  for(let i=0;i<16;i++){
    // Deliberately request the same sector to exercise occupied slots.
    const {pos,heading}=tagReentry(0,height,traffic);
    assert.ok(traffic.every(other=>pos.distanceTo(other)>250));
    assert.ok(!outside(pos));
    assert.ok(pos.y>height(pos.x,pos.z)+99);
    const forward=new Vector3(-Math.sin(heading),0,-Math.cos(heading));
    assert.ok(forward.dot(pos)<-649);
    traffic.push(pos);
  }
  for(const difficulty of ['cadet','veteran','ace']){
    const match=new TagRound();
    const bots=[0,1,2].map(i=>new TagBot(i,difficulty,height));
    const lead={id:'pilot',position:new Vector3(),velocity:new Vector3()};
    const pilots=[...bots,lead];
    for(let i=0;i<5400;i++){
      const t=i/30,a=t*.17;
      lead.position.set(610*Math.sin(a),335,610*Math.cos(a));
      lead.velocity.set(103.7*Math.cos(a),0,-103.7*Math.sin(a));
      for(const bot of bots){
        bot.step(1/30,t,match.frame.it||bots[0].id,pilots);
        const p=bot.position;
        assert.ok(p.y>=height(p.x,p.z)+20);
        assert.ok(!outside(p));
      }
      match.advance(1/30,pilots,height);
    }
    assert.equal(match.frame.time,0);
    assert.ok(match.frame.rows.some(row=>row.tags>0));
  }
});
