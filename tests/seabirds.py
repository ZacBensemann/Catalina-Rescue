"""Compare identical island flybys with and without the Pacific seabird batch."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from volcano_flow import local_game


def check(page,url):
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.on('console',lambda m:errors.append(m.text) if 'Shader Error' in m.text or 'VALIDATE_STATUS false' in m.text else None)
    page.route(url+'/bird-test',lambda r:r.fulfill(content_type='text/html',body='<body style="margin:0"></body>'))
    page.goto(url+'/bird-test')
    page.evaluate("""async ()=>{
      const T=await import('/node_modules/three/build/three.module.js');
      const {PacificWorld}=await import('/src/world/PacificWorld.ts');
      const {WeatherSystem}=await import('/src/physics/WeatherSystem.ts');
      const {PostFX}=await import('/src/graphics/PostFX.ts');
      const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
      renderer.toneMapping=T.ACESFilmicToneMapping;
      renderer.toneMappingExposure=1.02;
      renderer.setSize(innerWidth,innerHeight);
      document.body.appendChild(renderer.domElement);
      const scene=new T.Scene(),world=new PacificWorld(scene),birds=world.seabirds;
      const camera=new T.PerspectiveCamera(64,innerWidth/innerHeight,.22,50000);
      const post=new PostFX(renderer,scene,camera),w=new WeatherSystem().getState();
      renderer.info.autoReset=false;
      const pilot=new T.Vector3();
      window.frame=(t,active,detail)=>{
        world.seabirds=active?birds:undefined;
        if(!active)birds.mesh.visible=false;
        pilot.set(6,31,96-42*t);
        camera.position.copy(pilot);
        camera.lookAt(0,26,-151);
        world.update(t,1/60,false,pilot,undefined,false,w);
        if(detail){
          const b=birds.mesh.geometry.attributes.anchor;
          const p=new T.Vector3(b.getX(0),b.getY(0),b.getZ(0));
          camera.position.copy(p).add(new T.Vector3(2.4,1.24,3.1));
          camera.lookAt(p);
        }
        renderer.info.reset();
        post.render();
      };
      window.sample=async active=>{
        const data=[],next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
        let last=await next();
        let visible=0;
        for(let i=0;i<300;i++){
          frame(i/60,active);
          visible+=Number(birds.mesh.visible);
          const now=await next();
          if(i>=30)data.push(now-last);
          last=now;
        }
        data.sort((a,b)=>a-b);
        return {active,visible,fps:(data.length*1000/data.reduce((a,b)=>a+b,0)).toFixed(1),
          p95:data[Math.floor(.95*data.length)].toFixed(2),calls:renderer.info.render.calls,
          triangles:renderer.info.render.triangles};
      };
    }""")
    shots=Path('screenshots')
    shots.mkdir(exist_ok=True)
    for name,t,close in [('channel',3,False),('close',4,True)]:
        page.evaluate('([t,close])=>frame(t,true,close)',[t,close])
        page.screenshot(path=shots/f'seabirds-{name}.jpg')
        assert not errors,errors
    quiet,flock=[page.evaluate('active=>sample(active)',flag) for flag in [False,True]]
    print(quiet,flock,flush=True)
    assert quiet['visible']==0 and flock['visible']==300
    assert flock['calls']==quiet['calls']+1
    assert not errors,errors


if __name__=='__main__':
    with local_game() as url,sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
        try:
            check(browser.new_page(viewport=dict(width=1440,height=900)),url)
        finally:
            browser.close()
