"""Render dispatch backgrounds from game geometry against a local Vite dev server."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os

out=Path('src/assets/maps')
out.mkdir(exist_ok=True,parents=True)
# Eye, look-at and solar hour for each location.
views={
    'lagoon': [[-50,195,265],[-100,50,-380],16.8],
    'spires': [[40,125,485],[180,106,0],8.1],
    'coral': [[125,410,975],[115,0,65],12.5],
    'reach': [[-115,580,170],[80,260,-1080],17.6],
    'tasman': [[650,295,800],[-450,115,-1100],14]
}
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
    for name,view in views.items():
        page=browser.new_page(viewport={'width':1600,'height':900})
        page.route('**/map-preview',lambda route:route.fulfill(content_type='text/html',body='<body style="margin:0"></body>'))
        page.goto(os.environ.get('GAME_URL','http://127.0.0.1:5173')+'/map-preview')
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
          const nz=name==='tasman';
          const world=new PacificWorld(scene,nz,nz?'lagoon':name);
          if(nz){await loadTerrain();new Tasman(scene);}
          world.setHour(hour);
          const weather=new WeatherSystem('golden_clear');
          world.update(2,1/60,false,camera.position,undefined,false,weather.update(1/60,2,camera.position));
          renderer.render(scene,camera);
        }""",[name,view])
        page.screenshot(path=str(out/(name+'.jpg')),quality=85)
        print(name)
        page.close()
    browser.close()
