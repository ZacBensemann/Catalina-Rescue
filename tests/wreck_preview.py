"""Render the naval wreck in isolation from the game loop."""
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
output = root / 'screenshots/wreck-preview.jpg'
output.parent.mkdir(exist_ok=True)
server = subprocess.Popen(['node', '--input-type=module', '-e', """
import {createServer} from 'vite';
const server=await createServer({logLevel:'silent',server:{host:'127.0.0.1',port:0,hmr:false}});
await server.listen();
console.log(server.resolvedUrls.local[0]);
"""], cwd=root, stdout=subprocess.PIPE, text=True)
try:
    url = server.stdout.readline().strip()
    assert url.startswith('http://127.0.0.1:'), url
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='msedge', args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport={'width':1280,'height':800})
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.on('console', lambda msg: errors.append(msg.text) if msg.type=='error' else None)
        page.route(url, lambda route: route.fulfill(content_type='text/html',
                   body='<body style="margin:0"><link rel="icon" href="data:,"></body>'))
        page.goto(url)
        print(page.evaluate("""async () => {
          const T=await import('/node_modules/three/build/three.module.js');
          const {wreckHull}=await import('/src/entities/WreckHull.ts');
          const {wreckSlick}=await import('/src/entities/WreckSlick.ts');
          const {MissionEntities}=await import('/src/entities/MissionEntities.ts');
          const effectsScene=new T.Scene();
          const sim=new MissionEntities(effectsScene,{getWaveHeight:()=>0},{});
          const pos=new T.Vector3(1,2,3);
          for(let i=0;i<400;i++)sim.spawnFireFlash(pos,0xffcc00,3,.1);
          if(sim.effects.length!==360)throw Error('Particle cap');
          const pool=new Set(sim.effects);
          const glow=effectsScene.getObjectByName('combat-glow');
          const smoke=effectsScene.getObjectByName('combat-smoke');
          if(pool.size!==360||!glow.visible||glow.geometry.instanceCount!==360||
             glow.material.blending!==T.AdditiveBlending)throw Error('Flash batch mismatch');
          sim.updateEffects(1);
          if(sim.effects.length||glow.visible||glow.geometry.instanceCount)throw Error('Expired flashes visible');
          sim.spawnSoftSmoke(pos,0x555555,2,8,3,.7);
          const e=sim.effects[0];
          if(!pool.has(e)||e.additive||e.color.getHex()!==0x555555||e.maxLife!==3||
             !smoke.visible||smoke.geometry.instanceCount!==1||e.tex!==smoke.material.map||
             smoke.material.blending!==T.NormalBlending)throw Error('Incorrect pool reset');
          const row=['gunboat-1',0,0,0,1];
          sim.syncWrecks([row,row],11);
          sim.syncWrecks([row],12);
          sim.update(.016,3,pos,pos,'veteran',()=>{},()=>{});
          if(sim.sunkBoats.length!==1 || Math.abs(sim.wrecks[0].hull.position.y+1.8)>.01)throw Error('Late join wreck state');
          const scene=new T.Scene(), camera=new T.PerspectiveCamera(40,1.6,.1,500);
          camera.position.set(30,22,16);
          camera.lookAt(0,1,0);
          const sun=new T.DirectionalLight(0xffe4bc,2.6);
          sun.position.set(15,18,-9);
          const sea=new T.Mesh(new T.PlaneGeometry(500,500),new T.MeshBasicMaterial({color:0x146380}));
          sea.rotation.x=-Math.PI/2;
          sea.position.y=-.1;
          scene.add(sea,new T.HemisphereLight(0xe1f4ff,0x7996a1,1.8),sun,wreckHull(),wreckSlick());
          const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
          renderer.setSize(1280,800);
          document.body.appendChild(renderer.domElement);
          renderer.render(scene,camera);
          return renderer.info.render;
        }"""))
        page.screenshot(path=str(output), quality=94)
        assert not errors, errors
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
