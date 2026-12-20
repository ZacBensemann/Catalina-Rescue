import assert from 'node:assert/strict';
import test from 'node:test';
import {DoubleSide, Group, MeshPhysicalMaterial, Raycaster, Vector3} from 'three';
import {addCatalinaCanopy} from '../src/graphics/CatalinaCanopy.ts';

function fixture(t, turret='fifty_cal') {
  const hull = new Group();
  const glass = new MeshPhysicalMaterial({transparent:true, opacity:.48});
  addCatalinaCanopy(hull, glass, turret);
  hull.updateMatrixWorld(true);
  const meshes = [];
  hull.traverse(obj => { if (obj.isMesh) meshes.push(obj); });
  t.after(() => {
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  });
  const cast = (origin, direction) =>
    new Raycaster(new Vector3(...origin), new Vector3(...direction)).intersectObjects(meshes, false);
  return {meshes, glass, cast};
}

function near(actual, expected) {
  assert.ok(Math.abs(actual-expected)<1e-5, `${actual} expected ${expected}`);
}

test('Catalina exterior uses one opaque batch and one single-pass glass batch', t => {
  const {meshes, glass} = fixture(t);
  assert.equal(meshes.length, 2);
  assert.equal(meshes.filter(m => m.material === glass).length, 1);
  let triangles = 0;
  for (const {geometry:g, material} of meshes) {
    assert.ok(!Array.isArray(material));
    assert.equal(g.groups.length, 0);
    assert.equal(material.transparent, material === glass);
    if (material === glass) assert.ok(material.side !== DoubleSide || material.forceSinglePass);
    const count = g.attributes.position.count;
    for (const attr of Object.values(g.attributes)) {
      assert.equal(attr.count, count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    if (g.index) assert.ok(g.index.array.every(i => i < count));
    triangles += (g.index?.count ?? count) / 3;
  }
  assert.ok(triangles <= 5000, `${triangles} canopy and turret triangles`);
});

test('port and starboard glazing enclose the crew above the solid hull', t => {
  const {glass, cast} = fixture(t);
  for (const sign of [-1,1]) {
    // Rays at ear level and from above must first hit the exterior of the
    // curved panes, then the near pilot, not the opposite pilot or the deck.
    const [window, ear] = cast([sign*2,1.94,-4.81], [-sign,0,0]);
    assert.equal(window.object.material, glass);
    assert.ok(window.point.x*sign > .8);
    assert.notEqual(ear.object.material, glass);
    assert.ok(ear.point.x*sign > .4 && ear.point.x*sign < .65);
    const [roof, head] = cast([sign*.39,3,-4.81], [0,-1,0]);
    assert.equal(roof.object.material, glass);
    assert.notEqual(head.object.material, glass);
    assert.ok(roof.point.y > head.point.y && head.point.y > 2);
    const [dome, cradle] = cast([sign*.28,2,-8.67], [0,-1,0]);
    assert.equal(dome.object.material, glass);
    assert.notEqual(cradle.object.material, glass);
    assert.ok(dome.point.y > 1.5 && dome.point.y > cradle.point.y);
  }
});

for (const [turret,length,radius] of [['fifty_cal',1.75,.065], ['autocannon',2.55,.065], ['flak',1.95,.13]]) {
  test(`Catalina ${turret} keeps both muzzle positions and barrel diameters`, t => {
    const {cast,glass} = fixture(t, turret);
    for (const x of [-.15,.15]) {
      const [tip] = cast([x,.64,-13], [0,0,1]);
      assert.notEqual(tip.object.material, glass);
      near(tip.point.z, -9.85-length/2);
      // Probe between the breech and the muzzle collars on both axes.
      for (const sign of [-1,1]) {
        near(cast([x,.64+sign,-10.26], [0,-sign,0])[0].point.y, .64+sign*radius);
        near(cast([x+sign*.15,.64,-10.26], [-sign,0,0])[0].point.x, x+sign*radius);
      }
    }
    assert.equal(cast([0,.64,-10.26], [0,1,0]).length, 0, 'gap between barrels');
  });
}
