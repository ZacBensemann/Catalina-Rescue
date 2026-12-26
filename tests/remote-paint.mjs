import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,Scene} from 'three';
import {paintRemote,disposeRemotePaint} from '../src/game/RemotePaint.ts';
import {ArenaCatalina} from '../src/graphics/ArenaCatalina.ts';
import {LandPlane} from '../src/entities/LandPlane.ts';
import {fighterLOD,fighterDetail} from '../src/game/FighterLOD.ts';

function count(geometry,hex){
  const colors=geometry.attributes.color,c=new Color();
  let n=0;
  for(let i=0;i<colors.count;i++)if(c.fromBufferAttribute(colors,i).getHex()===hex)n++;
  return n;
}

test('Paint follows the Catalina between team and distance swaps without recolouring recognition bands',()=>{
  const peer=new ArenaCatalina(),stock=new ArenaCatalina();
  const hull=peer.root.children[0],prop=peer.root.children[1].geometry;
  for(const [team,band,distance] of [['red',0xf44236,0],['blue',0x259cff,0],['blue',0x259cff,800]]){
    for(const plane of [peer,stock])plane.update(.02,.85,team,distance**2);
    const source=stock.root.children[0].geometry;
    paintRemote(peer.root,'rescue');
    const skin=hull.geometry;
    assert.notEqual(skin,source);
    assert.ok(count(skin,0xf45c18)>20);
    assert.equal(count(source,0xf45c18),0);
    assert.ok(count(skin,band)>0);
    assert.equal(count(skin,band),count(source,band));
    assert.equal(peer.root.children[1].geometry,prop);
    for(let frame=0;frame<50;frame++)paintRemote(peer.root,'rescue');
    assert.equal(hull.geometry,skin);
  }
  paintRemote(peer.root,'unknown');
  assert.equal(hull.geometry,stock.root.children[0].geometry);
});

test('All fighter coats share painted panels and LOD geometry until the last pilot leaves',t=>{
  const ctx=new Proxy({},{get:()=>()=>ctx});
  const original=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document;});
  for(const kind of ['corsair','zero','mustang','spitfire']){
    const template=new LandPlane(new Scene(),kind,false).root;
    const a=fighterLOD(template),b=fighterLOD(template);
    const proxy=a.children[0].levels[1].object,originalProxy=proxy.geometry;
    function panels(root){
      const result=[];
      fighterDetail(root).traverse(m=>{if(m.material?.userData.airframePanel)result.push(m.material);});
      return result;
    }
    const stock=panels(a);
    assert.equal(new Set(stock).size,2);
    paintRemote(a,'lagoon');
    const painted=panels(a),far=proxy.geometry;
    assert.ok(count(far,0x075b62)>10);
    assert.notEqual(far,originalProxy);
    assert.notEqual(painted[0].map,stock[0].map);
    assert.equal(new Set(painted).size,2);
    paintRemote(b,'lagoon');
    for(let frame=0;frame<60;frame++)paintRemote(a,'lagoon');
    assert.equal(proxy.geometry,far);
    assert.equal(b.children[0].levels[1].object.geometry,far);
    for(const root of [a,b])panels(root).forEach((material,i)=>assert.equal(material,painted[i]));
    let disposed=0;
    for(const asset of [far,...new Set(painted),...new Set(painted.map(m=>m.map))])
      asset.addEventListener('dispose',()=>disposed++);
    paintRemote(a,'night');
    assert.ok(count(proxy.geometry,0x132348)>10);
    assert.equal(disposed,0);
    disposeRemotePaint(b);
    disposeRemotePaint(b);
    assert.equal(disposed,5);
    paintRemote(a);
    assert.equal(proxy.geometry,originalProxy);
    panels(a).forEach((material,i)=>assert.equal(material,stock[i]));
  }
});
