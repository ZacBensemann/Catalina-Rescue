import test from 'node:test';
import assert from 'node:assert/strict';
import {Color, SRGBColorSpace, Vector3} from 'three';
import {propellerBlades, propellerTexture} from '../src/graphics/Propeller.ts';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} ≠ ${b}`);

test('trainer, fighter and twin props use one lightweight batch with balanced, exact-radius tips',()=>{
  for(const [radius,count] of [[.946,2],[1.45,3],[1.52,4],[1.62,3],[1.81,3]]){
    const mesh=propellerBlades(radius,count);
    assert.equal(mesh.index,null);
    assert.equal(mesh.groups.length,0);
    const {position,normal,color,uv}=mesh.attributes;
    assert.ok(position.count/3<=count*72);
    for(const attr of [normal,color,uv]){
      assert.equal(attr.count,position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    const tips=new Set();
    const p=new Vector3(),sum=new Vector3();
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i);
      sum.add(p);
      const r=Math.hypot(p.x,p.y);
      assert.ok(r<=radius+1e-6);
      if(Math.abs(r-radius)<1e-6)tips.add([p.x,p.y].join());
      near(new Vector3().fromBufferAttribute(normal,i).length(),1);
    }
    assert.equal(tips.size,count);
    assert.ok(Math.hypot(sum.x,sum.y)<1e-5);
    mesh.dispose();
  }
});

test('blade pitch washes out toward the tapered tip, with no yellow bleeding into the shaft',()=>{
  const mesh=propellerBlades(1,3);
  const {position,color}=mesh.attributes;
  const stations=new Map();
  const yellow=new Color(0xffbe35);
  const isTip=i=>new Color().fromBufferAttribute(color,i).getHex()===yellow.getHex();
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    if(i%3===0){
      assert.equal(isTip(i),isTip(i+1));
      assert.equal(isTip(i),isTip(i+2));
    }
    if(y<=0)continue; // The first blade points along +Y.
    if(y>.9251)assert.ok(isTip(i));
    if(y<.9249)assert.ok(!isTip(i));
    if(!stations.has(y))stations.set(y,[]);
    stations.get(y).push({x,z});
  }
  const sections=[...stations].sort(([a],[b])=>a-b).slice(0,-1).map(([,points])=>{
    // Measure the true chord, including the rounded root at high pitch.
    let dx=0,dz=0;
    for(const a of points)for(const b of points){
      const x=b.x-a.x,z=b.z-a.z;
      if(x>0 && x*x+z*z>dx*dx+dz*dz){dx=x;dz=z;}
    }
    return {width:Math.hypot(dx,dz),pitch:Math.atan2(dz,dx)};
  });
  assert.ok(sections.length>=4);
  for(let i=1;i<sections.length;i++)assert.ok(sections[i].pitch<sections[i-1].pitch);
  assert.ok(sections.at(-1).pitch>0);
  assert.ok(Math.max(...sections.map(s=>s.width))>sections.at(-1).width*2);
  mesh.dispose();
});

test('running discs feather both edges and share only the image between renderer lifetimes',t=>{
  const stops=[];
  let paints=0;
  const ctx={
    createRadialGradient:()=>({addColorStop:(at,color)=>stops.push([at,color])}),
    fillRect:()=>paints++,
  };
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const flight=propellerTexture(),hangar=propellerTexture();
  assert.notEqual(flight,hangar);
  assert.equal(flight.image,hangar.image);
  assert.equal(flight.colorSpace,SRGBColorSpace);
  assert.equal(paints,1);
  assert.match(stops[0][1],/,0\)$/);
  assert.match(stops.at(-1)[1],/,0\)$/);
  assert.ok(stops.some(([r,colour])=>r>.92&&r<1&&/^rgba\(2\d\d,1\d\d,\d\d,\./.test(colour)));
  let released=false;
  flight.addEventListener('dispose',()=>released=true);
  hangar.dispose();
  assert.ok(!released);
  flight.dispose();
  assert.ok(released);
});
