import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {BattleScars} from '../src/graphics/BattleScars.ts';
import {scarMounts} from '../src/graphics/ScarMounts.ts';

test('A single local decal batch follows each damaged surface on all seven aircraft', () => {
  for (const model of ['catalina','cessna','spitfire','zero','mustang','corsair','mitchell']) {
    const root = new T.Group();
    root.position.set(50,100,-30);
    root.rotation.set(.24,-.51,.18);
    const scars = new BattleScars(root,model);
    assert.equal(root.children.length,1);
    const mesh = root.children[0];
    assert.ok(mesh.isInstancedMesh && mesh.material.transparent);
    assert.ok(mesh.material.depthTest && !mesh.material.depthWrite && !mesh.castShadow);
    assert.equal(mesh.visible,false);
    assert.equal(mesh.count,0);
    for (const [part,damage] of [['left',[100,0,0]],['right',[0,100,0]],['tail',[0,0,100]],['all',[100,100,100]]]) {
      scars.update(...damage);
      root.updateMatrixWorld(true);
      const mounts = scarMounts(model).filter(m=>part==='all'||m.part===part);
      assert.ok(mesh.visible);
      assert.equal(mesh.count,mounts.length);
      assert.ok(mesh.matrixWorld.equals(root.matrixWorld));
      for (const [i,mount] of mounts.entries()) {
        const matrix = new T.Matrix4();
        mesh.getMatrixAt(i,matrix);
        const pos = new T.Vector3().setFromMatrixPosition(matrix);
        const normal = new T.Vector3(0,0,1).transformDirection(matrix);
        assert.ok(pos.distanceTo(new T.Vector3(...mount.position)) < 1e-5);
        assert.ok(normal.distanceTo(new T.Vector3(...mount.normal)) < 1e-5);
        assert.ok(new T.Vector3(0,1,0).transformDirection(matrix).z < -.95);
        assert.ok(Math.abs(new T.Vector3().setFromMatrixColumn(matrix,0).length()-mount.radius)<1e-5);
        assert.ok(mesh.boundingSphere.containsPoint(pos));
      }
    }
    const hits = [];
    mesh.raycast(new T.Raycaster(),hits);
    assert.deepEqual(hits,[]);
    scars.dispose();
  }
});

test('Damage adds stable marks, repair removes only affected marks, respawn clears all', () => {
  const root = new T.Group();
  const scars = new BattleScars(root,'catalina');
  const mesh = root.children[0], tiles = mesh.geometry.attributes.scarTile;
  const shader = {vertexShader:T.ShaderLib.basic.vertexShader};
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/vMapUv = \(vMapUv \+ scarTile\) \* 0\.5/);
  scars.update(NaN,-1,0);
  assert.ok(!mesh.visible);
  scars.update(14,0,0);
  assert.equal(mesh.count,1);
  const first = mesh.instanceMatrix.array.slice(0,16);
  const version = mesh.instanceMatrix.version, uvVersion = tiles.version;
  assert.equal(tiles.getY(0),0);
  for (let frame=0;frame<1000;frame++) scars.update(16,0,0);
  assert.equal(mesh.instanceMatrix.version,version);
  assert.equal(tiles.version,uvVersion);
  scars.update(45,0,0);
  assert.equal(mesh.count,2);
  assert.equal(tiles.getY(1),1);
  assert.deepEqual(mesh.instanceMatrix.array.slice(0,16),first);
  scars.update(100,100,100);
  assert.equal(mesh.count,8);
  const cells = new Set(Array.from({length:mesh.count},(_,i)=>tiles.getX(i)+2*tiles.getY(i)));
  assert.deepEqual(cells,new Set([0,1,2,3]));
  scars.update(0,16,0);
  assert.equal(mesh.count,1);
  assert.ok(mesh.instanceMatrix.array[12]>0);
  scars.update(0,0,0);
  assert.equal(mesh.visible,false);
  assert.equal(mesh.count,0);
  scars.update(14,0,0);
  assert.deepEqual(mesh.instanceMatrix.array.slice(0,16),first);
  let disposed = 0;
  for (const resource of [mesh,mesh.geometry,mesh.material,mesh.material.map]) {
    resource.addEventListener('dispose',()=>disposed++);
  }
  scars.dispose();
  assert.equal(disposed,4);
  assert.equal(root.children.length,0);
});
