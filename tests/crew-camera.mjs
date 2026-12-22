import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { Object3D, Scene, Vector4 } from 'three';

// Match Vite's TS imports and transform the client's parameter properties.
const hooks = registerHooks({
  resolve(name, ctx, next) {
    return next(name.startsWith('.') && !name.endsWith('.ts') && !name.endsWith('.mjs') ? name+'.ts' : name, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith('/MultiplayerClient.ts')) return next(url, ctx);
    return {format:'module', shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'), {mode:'transform'})};
  }
});
const {CrewCamera} = await import('../src/graphics/CrewCamera.ts');
const {multiplayer:net} = await import('../src/net/MultiplayerClient.ts');
hooks.deregister();

test('mixed crew quality alternates fairly without resizing a canvas every frame', t => {
  let now = 100, renders = 0, encodes = 0, unavailable = false;
  t.mock.method(performance, 'now', () => now);
  const frames = [];
  net._playerId = 'lead';
  net._room = {hostId:'lead', players:[], seats:{gunner:'gun', ops:'ops'}};
  net.congested = () => false;
  net.sendGameEvent = (kind, data, to) => {
    assert.equal(kind, 'stationFrame');
    frames.push({to, ...data});
    return true;
  };

  const counts = {canvases:0, widths:0, heights:0, contexts:0};
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      counts.canvases++;
      let width, height;
      return {
        get width() { return width; },
        set width(n) { counts.widths++; width = n; },
        get height() { return height; },
        set height(n) { counts.heights++; height = n; },
        getContext(type) {
          assert.equal(type, '2d');
          counts.contexts++;
          if (unavailable) return null;
          return {canvas:this, drawImage(source, ...rect) {
            assert.deepEqual(rect, [0,source.height-height,width,height,0,0,width,height]);
          }};
        },
        toBlob(callback, type) {
          encodes++;
          assert.equal(type, 'image/jpeg');
          callback({size:1234, resolution:width+'x'+height});
        }
      };
    }
  };
  globalThis.FileReader = class {
    readAsDataURL(blob) { this.result = blob.resolution; this.onloadend(); }
  };
  const camera = new CrewCamera();
  const plane = new Object3D(), scene = new Scene();
  const original = new Vector4(4, 8, 640, 360);
  const viewport = original.clone();
  const renderer = {
    domElement:{width:1280, height:720},
    shadowMap:{autoUpdate:true},
    getPixelRatio:() => 2,
    getViewport:v => v.copy(viewport),
    setViewport:(x,y,w,h) => x.isVector4 ? viewport.copy(x) : viewport.set(x,y,w,h),
    getRenderTarget:() => null,
    setRenderTarget() {},
    render() {
      renders++;
      assert.equal(plane.visible, false);
      assert.equal(this.shadowMap.autoUpdate, false);
    }
  };
  function capture() {
    now += 40;
    camera.capture(renderer, scene, plane.position, plane.quaternion, plane);
    assert.deepEqual(viewport, original);
    assert.equal(plane.visible, true);
    assert.equal(renderer.shadowMap.autoUpdate, true);
    const batch = frames.splice(0);
    for (const {to, stamp} of batch) {
      assert.equal(stamp, now);
      net.emit('gameEvent', {kind:'stationDisplayed', from:to, data:{stamp}});
    }
    return batch.map(({to,image}) => [to,image]);
  }
  function request(from, saver) {
    net.emit('gameEvent', {kind:'stationView', from, data:{view:'nose', feedback:true, saver}});
  }
  assert.deepEqual(capture(), []);
  assert.equal(counts.canvases, 0);
  for (let i = 0; i < 100; i++) {
    if (i % 50 === 0) {
      request('gun', false);
      request('ops', true);
    }
    assert.deepEqual(capture(), [i%2 ? ['ops','320x180'] : ['gun','512x288']]);
  }
  assert.equal(renders, 100);
  assert.deepEqual(counts, {canvases:2, widths:2, heights:2, contexts:2});

  // At equal quality both seats should share a single render and encoding.
  request('ops', false);
  now += 40;
  assert.deepEqual(capture(), [['gun','512x288'], ['ops','512x288']]);
  assert.equal(renders, 101);
  assert.equal(encodes, 101);
  assert.equal(counts.contexts, 2);

  net.emit('roomClosed', 'left');
  assert.deepEqual(capture(), []);
  request('ops', true);
  unavailable = true;
  assert.deepEqual(capture(), []);
  assert.equal(renders, 101);
  unavailable = false;
  now += 40;
  assert.deepEqual(capture(), [['ops','320x180']]);
  assert.equal(renders, 102);
});
