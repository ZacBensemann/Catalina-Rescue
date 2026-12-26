"""Inspect the actual arena fighter templates, shared panel textures and LOD geometry."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright
from volcano_flow import local_game

def visuals(route):
    response=route.fetch()
    assert response.ok
    src=response.text()
    module=re.search(r'from "([^"]+/three\.js[^"]*)"',src)
    assert module,src[:900]
    route.fulfill(response=response,body=src+'\nexport * as Three from "'+module[1]+'"; export {fighterTemplate,fighterLOD,paintRemote,disposeRemotePaint};')

with local_game() as url, sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader','--mute-audio'])
    try:
        page=browser.new_page(viewport=dict(width=1200,height=790))
        page.route('**/src/game/Arena.ts*',visuals)
        from base64 import b64decode
        page.expose_function('capture',lambda distance,data: (Path('screenshots')/f'team-bands-{distance}.jpg').write_bytes(b64decode(data.split(',')[1])))
        page.route('**/paint-fixture',lambda route:route.fulfill(content_type='text/html',body='<body></body>'))
        page.goto(url+'/paint-fixture')
        print(page.evaluate("""async ()=>{
          const {Three:T,fighterTemplate,fighterLOD,paintRemote,disposeRemotePaint}=await import('/src/game/Arena.ts');
          const scene=new T.Scene(),camera=new T.OrthographicCamera(-21,21,14,-14,.1,2000);
          const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
          renderer.setSize(1200,790);
          document.body.style.margin='0';
          document.body.replaceChildren(renderer.domElement);
          scene.background=new T.Color(0x1a3548);
          scene.add(new T.HemisphereLight(0xffffff,0xbcdcec,2.0));
          const sun=new T.DirectionalLight(0xfff1cc,2);
          sun.position.set(-7,18,-4);scene.add(sun);
          const planes=[];
          for(const [i,kind] of ['mustang','corsair','spitfire','zero'].entries()){
            const template=fighterTemplate(scene,kind);
            for(const [j,team] of ['red','blue'].entries()){
              const root=fighterLOD(template);
              root.position.set(-15.75+i*10.5,0,-6.3+j*12.6);
              root.rotation.y=-.4;
              root.scale.setScalar(.76);
              scene.add(root);
              planes.push({root,team});
            }
          }
          camera.position.set(0,120,24);camera.lookAt(0,0,0);
          const draw=()=>{renderer.render(scene,camera);return renderer.info.render.calls};
          const counts=[];
          for(const range of [120,900]){
            camera.position.set(0,range,range*.2);
            const base=draw(),original=renderer.domElement.toDataURL();
            for(const plane of planes)paintRemote(plane.root,'lagoon',plane.team);
            if(draw()!==base || original===renderer.domElement.toDataURL())throw Error('Missing paint or added calls');
            counts.push(base);
            await window.capture(range,renderer.domElement.toDataURL('image/jpeg',.95));
            for(const plane of planes)disposeRemotePaint(plane.root);
            draw();
            if(original!==renderer.domElement.toDataURL())throw Error('Paint did not restore');
          }
          return counts;
        }"""))
    finally:
        browser.close()
