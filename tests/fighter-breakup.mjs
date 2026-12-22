import assert from 'node:assert/strict';
import test from 'node:test';
import {Box3, Group, Scene, Vector3} from 'three';
import {fracturedFighter} from '../src/game/FighterLOD.ts';
import {ArenaWrecks} from '../src/game/ArenaWrecks.ts';

const spans = {spitfire:11.24, zero:12, mustang:11.3, corsair:12.5};

function opaquePart(group) {
  assert.ok(group instanceof Group);
  const meshes = [];
  group.traverseVisible(obj=>{ if (obj.isMesh) meshes.push(obj); });
  assert.equal(meshes.length,1);
  const [{geometry,material}] = meshes;
  assert.equal(material.transparent,false);
  const vertices = geometry.attributes.position.count;
  assert.ok(vertices > 0);
  for (const key of ['position','normal','color']) {
    const attr = geometry.attributes[key];
    assert.equal(attr.count,vertices);
    assert.ok(attr.array.every(Number.isFinite));
  }
  if (geometry.index) assert.ok(geometry.index.array.every(i=>i<vertices));
  return geometry;
}

for (const [kind,span] of Object.entries(spans)) {
  test(kind+' loses the selected section in two opaque draws',()=>{
    for (const section of [-1,1,2]) {
      const scene = new Scene();
      const plane = fracturedFighter(kind,section);
      const {root,debris} = plane;
      scene.add(root,debris);
      plane.update(1/60,.3);
      const body = opaquePart(root), piece = opaquePart(debris);
      const airframe = new Box3().setFromObject(root,true);
      const panel = new Box3().setFromObject(debris,true);
      const whole = airframe.clone().union(panel);
      assert.ok(Math.abs(whole.max.x-whole.min.x-span)<.01);
      if (section===2) {
        assert.ok(panel.min.z>0 && panel.max.z>airframe.max.z);
        assert.ok(Math.abs(panel.min.z-airframe.max.z)<.001);
        assert.ok(debris.position.z>0);
      } else {
        const edge = section===1 ? 'max' : 'min';
        assert.ok(panel.min.x*section>0 && panel.max.x*section>0);
        assert.ok(section*(panel[edge].x-airframe[edge].x)>1);
        assert.ok(section*debris.position.x>0);
      }
      const released = [];
      const paint = root.children[0].material;
      for (const g of [body,piece,paint]) g.addEventListener('dispose',()=>released.push(g));
      plane.disposeFracture();
      assert.equal(scene.children.length,0);
      assert.equal(released.length,3);
      assert.ok(released.includes(body) && released.includes(piece) && released.includes(paint));
    }
  });
}

test('Remote fighter wrecks tumble apart, smoke, splash once per piece and retire',()=>{
  const world = {getIslandCollisionHeight:()=>-1,getWaveHeight:()=>0};
  for (const [kind,span] of Object.entries(spans)) {
    const scene = new Scene(), wrecks = new ArenaWrecks(scene);
    let smoke=0, impacts=0, splashes=0;
    const fx = {
      spawnSoftSmoke(p){
        const at = p.clone().sub(root.position).applyQuaternion(root.quaternion.clone().invert());
        assert.ok(Math.abs(at.x-1.5)<.001);
        smoke++;
      }, spawnFireFlash(){},
      spawnExplosion(){impacts++;}, spawnWaterSplash(){splashes++;},
    };
    // A low pass lets the slower detached wing hit before the wreck expires.
    wrecks.add(0,[0,30,0,0,0,0,1,0,0,-72],[0,42,0],kind);
    const [root,debris] = scene.children;
    const size = new Box3().setFromObject(scene,true).getSize(new Vector3());
    assert.ok(Math.abs(size.x-span)<.01);
    const offset = debris.position.clone().sub(root.position);
    assert.ok(offset.x>0);
    for (let frame=0;frame<300;frame++) {
      wrecks.update(1/60,world,fx,frame/60,0);
      if (frame===30) {
        assert.ok(debris.position.clone().sub(root.position).distanceTo(offset)>1);
        assert.ok(root.quaternion.angleTo(debris.quaternion)>.1);
      }
    }
    assert.ok(smoke>0 && smoke<=33);
    assert.equal(impacts,1);
    assert.equal(splashes,2);
    assert.equal(scene.children.length,0);
  }
});
