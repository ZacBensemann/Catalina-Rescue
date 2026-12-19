"""Run python tests/damage_gallery.py [--all] to compare clean and scarred airframes."""
import argparse
from base64 import b64decode
import os
from pathlib import Path
import re
import subprocess

from playwright.sync_api import sync_playwright


preview = """async () => {
  const [T,{CatalinaAircraft},{LandPlane},{Mitchell},{computeAircraftStats},{wingKit},{BattleScars}]
    = await Promise.all([
      import('/gallery-three.js'), import('/src/entities/Catalina.ts'),
      import('/src/entities/LandPlane.ts'), import('/src/entities/Mitchell.ts'),
      import('/src/types.ts'), import('/src/game/WingKits.ts'), import('/src/graphics/BattleScars.ts')
    ]);
  const renderer = new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  renderer.setSize(1280,720);
  document.body.appendChild(renderer.domElement);
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d',{willReadFrequently:true});

  window.capture = model => {
    const scene = new T.Scene(), sun = new T.DirectionalLight(0xfff1d9,2.4);
    sun.position.set(-4,8,3);
    scene.background = new T.Color(0x365b6d);
    scene.add(new T.HemisphereLight(0xe1f4ff,0x7996a1,1.8),sun);
    const kit = wingKit();
    const plane = model === 'catalina' ? new CatalinaAircraft(scene,kit,computeAircraftStats(kit))
      : model === 'mitchell' ? new Mitchell(scene,true) : new LandPlane(scene,model,true);
    const parent = plane.exteriorGroup ?? plane.root;
    parent.updateWorldMatrix(true,true);
    const box = new T.Box3();
    parent.traverseVisible(obj => {
      if (!obj.isMesh) return;
      const source = obj.isInstancedMesh ? obj : obj.geometry;
      if (!source.boundingBox) source.computeBoundingBox();
      box.union(source.boundingBox.clone().applyMatrix4(obj.matrixWorld));
    });
    if (box.isEmpty()) throw Error('Missing exterior for ' + model);
    const center = box.getCenter(new T.Vector3());
    function cameraFor(direction) {
      const camera = new T.PerspectiveCamera(36,16/9,.1,500);
      camera.position.copy(center);
      camera.lookAt(center.clone().sub(direction));
      camera.updateMatrixWorld();
      // Fit all eight corners before attaching damage, preserving identical framing for repairs.
      let distance = 0;
      for (const x of [box.min.x,box.max.x]) for (const y of [box.min.y,box.max.y])
        for (const z of [box.min.z,box.max.z]) {
          const p = new T.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse);
          const extent = Math.max(Math.abs(p.x)/camera.aspect,Math.abs(p.y));
          distance = Math.max(distance,p.z + 1.07 * extent / Math.tan(Math.PI/10));
        }
      camera.position.addScaledVector(direction.normalize(),distance);
      return camera;
    }
    const views = {chase:cameraFor(new T.Vector3(0,.32,1)),
                   overhead:cameraFor(new T.Vector3(-.5,1,.62))};
    function frame(camera) {
      renderer.render(scene,camera);
      ctx.drawImage(renderer.domElement,0,0);
      return {pixels:ctx.getImageData(0,0,canvas.width,canvas.height).data,
              calls:renderer.info.render.calls};
    }
    function changed(a,b) {
      let n = 0;
      for (let i=0;i<a.length;i+=4)
        if (a[i]!==b[i] || a[i+1]!==b[i+1] || a[i+2]!==b[i+2]) n++;
      return n;
    }
    const baseline = {}, images = {}, stats = {};
    for (const [name,camera] of Object.entries(views)) {
      baseline[name] = frame(camera);
      images[name+'-clean'] = canvas.toDataURL().split(',')[1];
    }
    const scars = new BattleScars(parent,model);
    const mesh = parent.getObjectByName('battle-scars');
    if (!mesh?.isInstancedMesh) throw Error('Missing scar batch on ' + model);
    function verifyClean() {
      scars.update(0,0,0);
      if (mesh.visible || mesh.count) throw Error('Clean scar batch still active on ' + model);
      for (const [name,camera] of Object.entries(views)) {
        const clean = frame(camera), old = baseline[name];
        const diff = changed(clean.pixels,old.pixels);
        if (diff || clean.calls !== old.calls)
          throw Error(model+' '+name+' clean changed '+diff+' pixels, '+(clean.calls-old.calls)+' extra draws');
      }
    }
    verifyClean();
    scars.update(55,15,65);
    if (!mesh.visible || !mesh.count) throw Error('Empty scar batch on ' + model);
    for (const [name,camera] of Object.entries(views)) {
      const damaged = frame(camera), old = baseline[name];
      images[name+'-damaged'] = canvas.toDataURL().split(',')[1];
      stats[name] = {changedPixels:changed(damaged.pixels,old.pixels),
                     extraDraws:damaged.calls-old.calls, instances:mesh.count};
    }
    verifyClean();
    const resources = new Set();
    scene.traverse(obj => {
      if (obj.geometry) resources.add(obj.geometry);
      for (const mat of [obj.material].flat()) if (mat) {
        resources.add(mat);
        for (const item of Object.values(mat)) if (item?.isTexture) resources.add(item);
      }
      if (obj.isInstancedMesh) resources.add(obj);
    });
    resources.forEach(item => item.dispose());
    return {images,stats};
  };
  return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--all', action='store_true', help='Include the five remaining aircraft')
    models = ['catalina', 'corsair']
    if parser.parse_args().all:
        models += ['cessna', 'spitfire', 'zero', 'mustang', 'mitchell']
    label = os.getenv('GALLERY_LABEL', 'gallery')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', label):
        raise ValueError('Invalid GALLERY_LABEL')
    root = Path(__file__).resolve().parents[1]
    shots = root / 'screenshots'
    shots.mkdir(exist_ok=True)
    server = subprocess.Popen(['node', '--input-type=module', '-e', """
      import {resolve} from 'node:path';
      import {createServer,normalizePath} from 'vite';
      const entry = normalizePath(resolve('gallery-three.js'));
      const server = await createServer({logLevel:'silent',server:{host:'127.0.0.1',port:0,hmr:false},
        plugins:[{name:'gallery-three',resolveId(id){if(id==='/gallery-three.js')return entry},
          load(id){if(id===entry)return "export * from 'three'"}}]});
      await server.listen();
      console.log(server.resolvedUrls.local[0]);
    """], cwd=root, stdout=subprocess.PIPE, text=True)
    try:
        url = server.stdout.readline().strip()
        assert url.startswith('http://127.0.0.1:'), url
        with sync_playwright() as driver:
            browser = driver.chromium.launch(channel='msedge', args=[
                '--mute-audio', '--enable-gpu', '--use-angle=d3d11'])
            page = browser.new_page(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
            errors = []
            page.on('pageerror', lambda err: errors.append(str(err)))
            page.on('console', lambda msg: errors.append(msg.text[:400]) if msg.type == 'error' else None)
            page.route(url, lambda route: route.fulfill(content_type='text/html',
                       body='<body style="margin:0"><link rel="icon" href="data:,"></body>'))
            page.goto(url)
            renderer = page.evaluate(preview)
            print(renderer)
            assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
            for model in models:
                result = page.evaluate('model => window.capture(model)', model)
                for name, data in result['images'].items():
                    (shots / f'{label}-{model}-{name}.png').write_bytes(b64decode(data))
                print(model, result['stats'], 'clean and repaired frames identical', flush=True)
                for view, stats in result['stats'].items():
                    assert stats['changedPixels'] > 20 and stats['extraDraws'] == 1, (model, view, stats)
                assert not errors, errors
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__ == '__main__':
    main()
