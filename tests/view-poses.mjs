import assert from 'node:assert/strict';
import test from 'node:test';
import {PerspectiveCamera, Quaternion, Vector3} from 'three';
import {CameraRig} from '../src/graphics/CameraRig.ts';

function station(mode, fps, side) {
  const rig = new CameraRig();
  const camera = new PerspectiveCamera(60, 16 / 9);
  const ctx = {
    position: new Vector3(30, 200, -45),
    quaternion: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .45),
    speed: 45, gForce: 1, blisterSide: side,
  };
  rig.setMode(mode);
  return {
    rig, camera, ctx,
    step(look, frames = 1) {
      ctx.freeLookX = ctx.aimX = look;
      ctx.freeLookY = ctx.aimY = -.6 * look;
      for (let i = 0; i < frames; i++) rig.update(camera, 1 / fps, ctx);
    },
  };
}

for (const [mode, side] of [['fpv', 1], ['blister_gunner', 1], ['blister_gunner', -1]]) {
  const name = mode === 'fpv' ? 'Pilot' : side === 1 ? 'Starboard gunner' : 'Port gunner';
  for (const transition of ['re-entry', 'reset']) {
    test(`${name} snaps to current input on ${transition} and smooths subsequent motion`, () => {
      for (const fps of [30, 60, 120]) for (const look of [0, .8]) {
        // Advance all clocks together so the blister's engine vibration cancels.
        const returning = station(mode, fps, side);
        const settled = station(mode, fps, side);
        const fresh = station('locked', fps, side);
        // Returning to level flight must also drop the previous bank's head tilt.
        returning.ctx.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), .7));
        returning.step(-.8, fps * 3);
        if (transition === 're-entry') returning.rig.setMode('chase');
        returning.step(-.8);
        returning.ctx.quaternion.copy(settled.ctx.quaternion);
        if (transition === 'reset') returning.rig.reset();
        else returning.rig.setMode(mode);
        fresh.step(0, fps * 3 + 1);
        fresh.rig.setMode(mode);
        settled.step(look, fps * 3 + 2);
        for (const view of [fresh, returning]) {
          view.step(look);
          const label = `${fps} Hz, input ${look}, ${view === fresh ? 'fresh' : transition}`;
          assert.ok(view.camera.quaternion.angleTo(settled.camera.quaternion) < 1e-5, label);
          assert.ok(view.camera.position.distanceTo(settled.camera.position) < 1e-5, label);
        }

        // The next input should move toward its target without jumping all the way.
        const target = station(mode, fps, side);
        target.step(-.8, fps * 3 + 3);
        settled.step(look);
        returning.rig.setMode(mode); // Repeating a mode must not restart the snap.
        returning.step(-.8);
        const from = settled.camera.quaternion, to = target.camera.quaternion;
        const current = returning.camera.quaternion;
        assert.ok(from.angleTo(current) > .001);
        assert.ok(current.angleTo(to) > .001 && current.angleTo(to) < from.angleTo(to));
      }
    });
  }
}

for (const mode of ['chase','locked','fpv','blister_gunner','winch_cam']) {
  test(mode+' tracks manoeuvres under an instant rear peek and releases on the same frame',()=>{
    const active=station(mode,60,1), normal=station(mode,60,1);
    const pilot=['chase','locked','fpv'].includes(mode);
    for(let i=0;i<65;i++){
      const held=i>=3 && i<63;
      active.ctx.peekBehind=held;
      active.ctx.quaternion.setFromAxisAngle(new Vector3(1,0,0),i*Math.PI/60);
      normal.ctx.quaternion.copy(active.ctx.quaternion);
      active.step(Math.sin(i*.05));normal.step(Math.sin(i*.05));
      assert.equal(active.rig.getMode(),mode);
      if(held && pilot){
        const aft=new Vector3(0,0,1).applyQuaternion(active.ctx.quaternion);
        assert.ok(active.camera.getWorldDirection(new Vector3()).dot(aft)>.99999);
        assert.ok(active.camera.position.clone().sub(active.ctx.position).dot(aft)>10);
      }else{
        assert.ok(active.camera.position.distanceTo(normal.camera.position)<1e-8);
        assert.ok(active.camera.quaternion.angleTo(normal.camera.quaternion)<1e-6);
        assert.equal(active.camera.fov,normal.camera.fov);
      }
    }
  });
}
