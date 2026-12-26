"""Inspect the cloud field at measured map locations on the actual Pacific world.
Uses a private local Vite server and Edge. No hooks ship in the game."""
from pathlib import Path

from playwright.sync_api import sync_playwright
from volcano_flow import local_game


def check(page,url):
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('console', lambda m: errors.append(m.text) if 'Shader Error' in m.text or 'VALIDATE_STATUS false' in m.text else None)
    page.route(url+'/nature-weather-test',lambda r:r.fulfill(content_type='text/html',body='<body style="margin:0"></body>'))
    page.goto(url+'/nature-weather-test')
    page.evaluate("""async ()=>{
      const T=await import('/node_modules/three/build/three.module.js');
      const {PacificWorld}=await import('/src/world/PacificWorld.ts');
      const {NatureWeather}=await import('/src/graphics/NatureWeather.ts');
      const {WeatherSystem}=await import('/src/physics/WeatherSystem.ts');
      const {PostFX}=await import('/src/graphics/PostFX.ts');
      const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.02;
      renderer.setSize(innerWidth,innerHeight);
      document.body.appendChild(renderer.domElement);
      const scene=new T.Scene(),world=new PacificWorld(scene);
      const camera=new T.PerspectiveCamera(64,innerWidth/innerHeight,.22,50000);
      const post=new PostFX(renderer,scene,camera);
      renderer.info.autoReset=false;
      const seed=42;
      let layer;
      window.show=([mode,x,y,z,t,down,direct])=>{
        layer?.dispose();
        layer=new NatureWeather(scene,{hurricane:mode==='storm',seed});
        const w=new WeatherSystem(mode==='calm'?'golden_clear':'tropical_squall');
        camera.position.set(x,y,z);
        camera.lookAt(0,down?0:y*.86,-600);
        camera.updateMatrixWorld();
        const local=layer.update(t,camera.position,w.getState(),new T.Vector3(),camera);
        world.update(t,.016,false,camera.position,undefined,false,local);
        renderer.info.reset();
        post.setEnabled(!direct);
        post.render();
        return {mist:layer.field.immersion,rain:local.rainIntensity,bolt:layer.bolt.visible,
          calls:renderer.info.render.calls,geometry:renderer.info.memory.geometries,textures:renderer.info.memory.textures};
      };
    }""")
    shots=Path('screenshots')
    shots.mkdir(exist_ok=True)
    for name,view in [
            ('day',['calm',0,266,1600,10]),
            ('squall',['squall',0,350,1800,11]),
            ('hurricane',['storm',-95,375,1690,0]),
            ('bolt',['storm',0,365,1600,6.37]),
            ('eye',['storm',0,340,20,7]),
            ('wall',['storm',0,365,570,12]),
            ('top',['storm',0,3200,550,10,True]),
            ('low-wall',['storm',0,365,570,12,False,True]),
            ('low-squall',['squall',0,350,1800,11,False,True]),
            ('low-day',['calm',0,266,1600,10,False,True])]:
        sample=page.evaluate('view=>show(view)',view)
        print(name,sample,flush=True)
        page.screenshot(path=shots/('cloud-'+name+'.jpg'))
        if name=='wall':
            assert sample['mist']>.75
        if name=='bolt':
            assert sample['bolt']
        if name=='eye':
            assert sample['rain']==sample['mist']==0
        assert not errors,errors


if __name__=='__main__':
    with local_game() as url,sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
        try:
            check(browser.new_page(viewport=dict(width=1280,height=720)),url)
        finally:
            browser.close()
