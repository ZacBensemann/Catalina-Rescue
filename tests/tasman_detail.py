"""Repeatable Tasman airframe and cabin captures. Pass --baseline before editing."""
from base64 import b64decode
from pathlib import Path
import sys

from playwright.sync_api import sync_playwright
from volcano_flow import local_game


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
suffix = '-baseline' if '--baseline' in sys.argv else ''
preview = """async () => {
  const [T,{LandPlane},{PacificWorld},{Tasman,loadTerrain},{WeatherSystem}] = await Promise.all([
    import('/node_modules/three/build/three.module.js'),import('/src/entities/LandPlane.ts'),
    import('/src/world/PacificWorld.ts'),import('/src/world/Tasman.ts'),
    import('/src/physics/WeatherSystem.ts')
  ]);
  await loadTerrain();
  const renderer = new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(1920,1080);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  document.body.append(renderer.domElement);
  const scene = new T.Scene(), world = new PacificWorld(scene,true,'lagoon');
  const terrain = new Tasman(scene,true), weather = new WeatherSystem('golden_clear');
  const pos = new T.Vector3(950,540,-1350);
  world.setHour(16);
  const sky = weather.update(1/60,2,pos);
  terrain.update(false,sky.windX,sky.windZ,2,pos);
  const camera = new T.PerspectiveCamera(35,16/9,.025,50000);
  let plane;
  window.frame = (model,view) => {
    if(view==='exterior'){
      if(plane)scene.remove(plane.root);
      plane = new LandPlane(scene,model,true);
    }
    const cabin = view!=='exterior' && view!=='profile';
    const trainer = model==='cessna';
    const q = new T.Quaternion().setFromEuler(new T.Euler(.03,-.13,cabin?-.04:-.16,'YXZ'));
    plane.sync(pos,q,1/30,.78,true,cabin,false,trainer?53:111,pos.y,trainer?1:0);
    world.update(2,1/60,false,pos,q,false,sky,model);
    const local = v=>v.clone().applyQuaternion(q).add(pos);
    camera.up.set(0,1,0);
    if(!cabin){
      const profile = view==='profile';
      camera.position.copy(local(profile?new T.Vector3(-13,2.25,-1.9):new T.Vector3(-9.6,4.4,-10.6)));
      camera.fov=profile?28:32;
      camera.lookAt(local(new T.Vector3(0,.1,trainer?.55:0)));
    }else{
      camera.position.copy(local(plane.eye));
      camera.up.applyQuaternion(q);
      const side=view==='side';
      camera.fov=side?73:62;
      const dir=side ? new T.Vector3(trainer?.91:-.9,-.56,-.46) :
        new T.Vector3(trainer?.14:0,-.36,-1);
      camera.lookAt(local(plane.eye.clone().add(dir)));
    }
    camera.updateProjectionMatrix();
    // Remove background submissions from both counters at the same viewpoint.
    plane.root.visible=false;
    renderer.render(scene,camera);
    const {calls,triangles}=renderer.info.render;
    plane.root.visible=true;
    renderer.render(scene,camera);
    return {calls:renderer.info.render.calls-calls,triangles:renderer.info.render.triangles-triangles,
      jpeg:renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1]};
  };
}"""


with local_game() as url, sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader','--mute-audio'])
    try:
        page = browser.new_page(viewport={'width':1920,'height':1080})
        errors = []
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text[:400]) if 'Shader Error' in m.text else None)
        page.route('**/tasman-detail',lambda route:route.fulfill(content_type='text/html',body='<body></body>'))
        page.goto(url+'/tasman-detail')
        page.evaluate(preview)
        for model in ('spitfire','cessna'):
            for view in ('exterior','profile','instruments','side'):
                frame = page.evaluate('args=>window.frame(...args)',[model,view])
                image = b64decode(frame.pop('jpeg'))
                assert frame['calls']>0 and frame['triangles']>0 and len(image)>20000, frame
                name = f'tasman-detail-{model}-{view}{suffix}.jpg'
                (shots/name).write_bytes(image)
                print(name,frame,flush=True)
        assert not errors,errors
    finally:
        browser.close()
