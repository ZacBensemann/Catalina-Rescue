import assert from 'node:assert/strict';
import test from 'node:test';
import {Color,Mesh,Scene} from 'three';
import {LandPlane} from '../src/entities/LandPlane.ts';
import {fighterLOD,fighterDetail} from '../src/game/FighterLOD.ts';
import {paintRemote,disposeRemotePaint} from '../src/game/RemotePaint.ts';

// Record wrapped stripes on the real panel canvases, without rasterizing
// weathering, stencil paths or prop blur in the Node test runner.
test.before(()=>{
  globalThis.document={createElement(){
    const stripes=[];
    const ctx=new Proxy({fillRect(x,y,w,h){
      if(y===0 && h===512)stripes.push([this.fillStyle,x,w]);
    }},{get:(o,k)=>o[k]??(()=>ctx)});
    return {stripes,getContext:()=>ctx};
  }};
});
test.after(()=>delete globalThis.document);

function inspect(root){
  const detail=fighterDetail(root),panels={};
  let draws=0;
  detail.traverse(m=>{
    if(!(m instanceof Mesh))return;
    draws++;
    const label=m.material.userData.airframePanel;
    if(label)panels[label]=m.material.map.image.stripes;
  });
  return {draws,panels};
}

function checkBands(root,hex){
  const {wing,body}=inspect(root).panels;
  assert.deepEqual(wing.find(([color])=>color===hex),[hex,357,170]);
  assert.deepEqual(body.find(([color])=>color===hex),[hex,759,70]);
  const blue=hex==='#259cff';
  assert.equal(wing.some(([color,x,w])=>color==='#fff3d5' && x===436 && w===12),blue);
}

for(const kind of ['spitfire','corsair','mustang','zero']){
  test(kind+' stock AI and painted pilots keep their team at both detail levels',()=>{
    const plane=new LandPlane(new Scene(),kind,false);
    const root=fighterLOD(plane.root),peer=fighterLOD(plane.root);
    const proxy=root.children[0].levels[1].object;
    const stock=proxy.geometry,{draws}=inspect(root);
    for(const [team,hex] of [['red',0xf44236],['blue',0x259cff]]){
      for(const livery of [undefined,'lagoon']){
        paintRemote(root,livery,team);
        checkBands(root,'#'+hex.toString(16));
        assert.equal(inspect(root).draws,draws);
        assert.ok(proxy.isMesh && !Array.isArray(proxy.material) && proxy.children.length===0);
        const geo=proxy.geometry;
        const {position,color}=geo.attributes;
        const sample=new Color(),sections=new Set();
        let personal=0;
        for(let i=0;i<color.count;i++){
          const tint=sample.fromBufferAttribute(color,i).getHex();
          if(tint===0x075b62)personal++;
          if(tint!==hex)continue;
          const x=position.getX(i);
          sections.add(x<-1?'port':x>1?'starboard':'fin');
        }
        assert.deepEqual(sections,new Set(['port','starboard','fin']));
        assert.equal(personal>0,!!livery);
        paintRemote(peer,livery,team);
        assert.equal(peer.children[0].levels[1].object.geometry,geo);
        paintRemote(peer,livery);
        assert.notEqual(peer.children[0].levels[1].object.geometry,geo);
        paintRemote(root,livery,team);
        assert.equal(proxy.geometry,geo);
      }
    }
    disposeRemotePaint(peer);
    paintRemote(root);
    assert.equal(proxy.geometry,stock);
    assert.deepEqual(inspect(root),inspect(plane.root));
    // Co-op uses the unbaked LandPlane group and no LOD parent.
    paintRemote(plane.root,'night','red');
    checkBands(plane.root,'#f44236');
    disposeRemotePaint(plane.root);
    assert.deepEqual(inspect(root),inspect(plane.root));
  });
}
