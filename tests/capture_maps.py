"""python tests/capture_maps.py fjord rift regenerates only the two highland backgrounds.
Omit names to render every map. Set GAME_URL to reuse a running Vite dev server.
"""
import argparse
from contextlib import contextmanager
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
import subprocess

root=Path(__file__).resolve().parents[1]
out=root/'src/assets/maps'
out.mkdir(exist_ok=True,parents=True)
# Eye, look-at and solar hour for each location.
views={
    'lagoon': [[-50,195,265],[-100,50,-380],16.8],
    'spires': [[40,125,485],[180,106,0],8.1],
    'coral': [[125,410,975],[115,0,65],12.5],
    'reach': [[-115,580,170],[80,260,-1080],17.6],
    'fjord': [[-1580,880,-2570],[-3600,650,-4650],15.2],
    'rift': [[2690,920,-1550],[4540,560,-3210],9.4],
    'tasman': [[650,295,800],[-450,115,-1100],14],
    'wanaka': [[-18480,570,-6280],[-12780,-350,-16500],15.5],
    'milford': [[-5140,338,-7050],[-3970,207,-6240],14]
}
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('maps',nargs='*')
selected=parser.parse_args().maps or list(views)
if set(selected)-views.keys():
    parser.error('Choose from '+', '.join(views))


@contextmanager
def vite():
    if os.getenv('GAME_URL'):
        yield os.environ['GAME_URL'].rstrip('/')
        return
    server=subprocess.Popen(['node','--input-type=module','-e',"""
      import {createServer} from 'vite';
      const server=await createServer({logLevel:'silent',server:{host:'127.0.0.1',port:0,hmr:false}});
      await server.listen();
      console.log(server.resolvedUrls.local[0]);
    """],cwd=root,stdout=subprocess.PIPE,text=True)
    try:
        url=server.stdout.readline().strip().rstrip('/')
        assert url.startswith('http://127.0.0.1:'),url
        yield url
    finally:
        server.terminate()
        server.wait(timeout=10)


with vite() as url, sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--enable-gpu','--use-angle=d3d11','--enable-unsafe-swiftshader'])
    for name in selected:
        view=views[name]
        page=browser.new_page(viewport={'width':1600,'height':900})
        errors=[]
        page.on('pageerror',lambda exc:errors.append(str(exc)))
        page.on('console',lambda msg:errors.append(msg.text[:400]) if 'Shader Error' in msg.text else None)
        page.route('**/map-preview',lambda route:route.fulfill(content_type='text/html',body='<body style="margin:0"></body>'))
        page.goto(url+'/map-preview')
        page.evaluate("""async ([name,[eye,target,hour]])=>{
          const T=await import('/node_modules/three/build/three.module.js');
          const {PacificWorld}=await import('/src/world/PacificWorld.ts');
          const {WeatherSystem}=await import('/src/physics/WeatherSystem.ts');
          const {Tasman,loadTerrain}=await import('/src/world/Tasman.ts');
          const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
          renderer.setSize(1600,900);
          renderer.toneMapping=T.ACESFilmicToneMapping;
          renderer.toneMappingExposure=1.02;
          document.body.appendChild(renderer.domElement);
          const scene=new T.Scene(), camera=new T.PerspectiveCamera(56,16/9,.22,50000);
          camera.position.set(...eye);
          camera.lookAt(...target);
          const nz=name==='tasman'||name==='wanaka'||name==='milford';
          const lakes=name==='wanaka'?await import('/src/world/Wanaka.ts'):undefined;
          const sound=name==='milford'?await import('/src/world/Milford.ts'):undefined;
          if(lakes)await lakes.loadWanaka();
          if(sound)await sound.loadMilford();
          const world=new PacificWorld(scene,nz,nz?'lagoon':name,lakes?.wanakaShore??sound?.milfordShore,sound?.milfordRelief);
          if(sound)new sound.Milford(scene,true,world.sunDirection).update(false,0,0,2,camera.position);
          else if(lakes)new lakes.Wanaka(scene,true).update(false,0,0,2,camera.position);
          else if(nz){await loadTerrain();new Tasman(scene);}
          world.setHour(hour);
          const weather=new WeatherSystem('golden_clear');
          world.update(2,1/60,false,camera.position,undefined,false,weather.update(1/60,2,camera.position));
          renderer.render(scene,camera);
        }""",[name,view])
        image=page.screenshot(type='jpeg',quality=85)
        assert not errors,errors
        assert len(image)>10000, (name,'blank or incomplete render')
        (out/(name+'.jpg')).write_bytes(image)
        print(name,len(image),'bytes',flush=True)
        page.close()
    browser.close()
