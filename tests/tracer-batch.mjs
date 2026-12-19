import assert from 'node:assert/strict';
import test from 'node:test';
import {AdditiveBlending, DynamicDrawUsage, Group, Matrix4, Scene, ShaderLib, Vector3} from 'three';
import {TracerBatch} from '../src/graphics/TracerBatch.ts';
import {arenaWeapons} from '../server/weapons.mjs';

function shot(x, options = {}) {
  return {position: new Vector3(x, 300, -50), velocity: new Vector3(24, 3, -203),
    fromPlayer: true, splashRadius: 0, ...options};
}

function inspect(mesh, index, round, width, length, tint) {
  const expected = new Group();
  expected.position.copy(round.position);
  expected.lookAt(round.position.clone().add(round.velocity));
  expected.scale.set(width, width, length);
  expected.updateMatrix();
  const transform = new Matrix4();
  mesh.getMatrixAt(index, transform);
  transform.elements.forEach((v, i) => assert.ok(Math.abs(v - expected.matrix.elements[i]) < 1e-5));
  const colour = mesh.geometry.getAttribute('color');
  assert.ok(colour.isInstancedBufferAttribute && colour.itemSize === 4);
  assert.deepEqual(colour.array.slice(4*index, 4*index+4), Float32Array.from(tint));
}

test('gunner, flak, enemy and replay rounds preserve shot poses and linear HDR colours', () => {
  const scene = new Scene(), batch = new TracerBatch(scene);
  batch.sync([]);
  assert.equal(scene.children.length, 0);
  const rounds = [
    shot(10), shot(20, {splashRadius: 20, velocity: new Vector3(0, 172, 0)}),
    shot(30, {fromPlayer: false}), shot(40, {damage: 0, rival: true, shooter: 'wingman'}),
    shot(50, {fromPlayer: false, damage: 0}),
  ];
  batch.sync(rounds);
  assert.equal(scene.children.length, 2);
  const [core, aura] = scene.children;
  assert.ok(core.material.depthWrite && !core.material.transparent);
  assert.ok(aura.material.transparent && !aura.material.depthWrite);
  assert.equal(aura.material.blending, AdditiveBlending);
  for (const mesh of [core, aura]) {
    assert.ok(mesh.isInstancedMesh && mesh.material.vertexColors && mesh.material.depthTest);
    assert.equal(mesh.instanceMatrix.usage, DynamicDrawUsage);
    assert.equal(mesh.count, rounds.length);
    assert.equal(mesh.geometry.index.count, 36);
    assert.deepEqual(mesh.instanceMatrix.updateRanges, [{start: 0, count: 16 * rounds.length}]);
    assert.deepEqual(mesh.geometry.attributes.color.updateRanges, [{start: 0, count: 4 * rounds.length}]);
  }
  for (const i of [0, 3]) {
    inspect(core, i, rounds[i], .16, 9.2, [3.2, 2.85, 1.55, 1]);
    inspect(aura, i, rounds[i], .42, 11.4, [2.4, 1.55, .35, .55]);
  }
  inspect(core, 1, rounds[1], .16, 9.2, [3.2, 1.7, .55, 1]);
  inspect(aura, 1, rounds[1], .42, 11.4, [2.6, .85, .18, .62]);
  for (const i of [2, 4]) {
    inspect(core, i, rounds[i], .18, 7.2, [3, 1.15, .55, 1]);
    inspect(aura, i, rounds[i], .44, 9, [2.5, .35, .22, .52]);
  }
});

test('both tracer layers taper along velocity with outward faces and a shared bright shoulder', () => {
  const scene = new Scene(), batch = new TracerBatch(scene);
  const round = shot(10);
  batch.sync([round]);
  const [core, aura] = scene.children;
  assert.notEqual(core.material.customProgramCacheKey(), aura.material.customProgramCacheKey());
  const shoulders = [];
  for (const mesh of [core, aura]) {
    const {index, attributes: {position}} = mesh.geometry;
    const pose = new Matrix4();
    mesh.getMatrixAt(0, pose);
    const vertices = Array.from({length:position.count}, (_,i) => new Vector3().fromBufferAttribute(position,i));
    const [tail,nose,...ring] = vertices;
    assert.deepEqual(tail.toArray(), [0,0,-.5]);
    assert.deepEqual(nose.toArray(), [0,0,.5]);
    const world = p => p.clone().applyMatrix4(pose);
    assert.ok(world(nose).sub(world(tail)).normalize().dot(round.velocity.clone().normalize()) > .99999);
    assert.equal(ring.length,6);
    assert.ok(ring.every(p => p.z > .2 && p.z < .4 && Math.abs(Math.hypot(p.x,p.y)-.5) < 1e-6));
    shoulders.push(world(ring[0]).sub(round.position).dot(round.velocity.clone().normalize()));
    for (let i=0; i<index.count; i+=3) {
      const [a,b,c] = [0,1,2].map(j => vertices[index.getX(i+j)]);
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      assert.ok(normal.dot(a)>0, 'no inward or degenerate triangles');
    }
    const shader = {...ShaderLib.basic};
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /#include <fog_fragment>/);
    if (mesh === core) assert.match(shader.vertexShader, /vColor\.rgb \*=/);
    else {
      assert.match(shader.vertexShader, /vAcross =/);
      assert.match(shader.fragmentShader, /diffuseColor\.a \*= falloff/);
    }
  }
  assert.ok(Math.abs(shoulders[0]-shoulders[1]) < .05);
});

test('16 pilots at full cadence fit, visual overflow retains recent rounds without changing simulation', () => {
  const scene = new Scene(), batch = new TracerBatch(scene);
  const peak = 16 * Math.max(...Object.values(arenaWeapons).map(w => Math.ceil(1000*w.lifeSeconds/w.intervalMs)));
  const rounds = Array.from({length: peak}, (_, i) => shot(i));
  batch.sync(rounds);
  const [core, aura] = scene.children;
  assert.equal(core.count, peak);
  assert.equal(aura.count, peak);
  const capacity = core.instanceMatrix.count;
  const burst = Object.freeze(Array.from({length: capacity+24}, (_, i) => {
    const p = shot(i);
    Object.freeze(p.position);
    Object.freeze(p.velocity);
    return Object.freeze(p);
  }));
  batch.sync(burst);
  assert.equal(scene.children.length, 2);
  assert.equal(core.count, capacity);
  assert.equal(aura.count, capacity);
  inspect(core, 0, burst[24], .16, 9.2, [3.2, 2.85, 1.55, 1]);
  inspect(aura, capacity-1, burst.at(-1), .42, 11.4, [2.4, 1.55, .35, .55]);
});

test('hit removal, rejoin and replay cleanup leave no stale draws or resource leaks', () => {
  const scene = new Scene(), batch = new TracerBatch(scene);
  const survivor = shot(42, {fromPlayer: false});
  batch.sync([shot(1), survivor]);
  const [core, aura] = scene.children;
  survivor.position.addScaledVector(survivor.velocity, .05);
  batch.sync([survivor]);
  assert.equal(core.count, 1);
  inspect(aura, 0, survivor, .44, 9, [2.5, .35, .22, .52]);
  batch.clear();
  assert.ok(!core.visible && !aura.visible && !core.count && !aura.count);
  batch.sync([shot(5400)]);
  assert.equal(scene.children[0], core);
  assert.ok(core.visible && aura.visible && !core.frustumCulled && !aura.frustumCulled);
  batch.sync([]);
  assert.ok(!core.visible && !aura.visible);
  let disposed = 0;
  for (const mesh of [core, aura]) {
    for (const resource of [mesh, mesh.geometry, mesh.material]) {
      resource.addEventListener('dispose', () => disposed++);
    }
  }
  batch.dispose();
  batch.dispose();
  assert.equal(disposed, 6);
  assert.equal(scene.children.length, 0);
});

test('preparing tracer materials does not draw shots or duplicate layers',()=>{
  const scene=new Scene(), batch=new TracerBatch(scene);
  batch.prepare();
  batch.prepare();
  assert.equal(scene.children.length,2);
  assert.ok(scene.children.every(layer=>!layer.visible && layer.count===0));
  batch.sync([{position:new Vector3(4,1,6),velocity:new Vector3(120,0,0),fromPlayer:true,splashRadius:0}]);
  assert.equal(scene.children.length,2);
  assert.ok(scene.children.every(layer=>layer.visible && layer.count===1));
});
