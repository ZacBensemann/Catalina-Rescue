"""Render three Catalina wreck variants in isolation from the game loop."""
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
output = root / 'screenshots/air-wreck-preview.jpg'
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
        page = browser.new_page(viewport={'width':1536,'height':560})
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.on('console', lambda msg: errors.append(msg.text) if msg.type=='error' else None)
        page.route(url, lambda route: route.fulfill(content_type='text/html',
                   body='<body style="margin:0"><link rel="icon" href="data:,"></body>'))
        page.goto(url)
        print(page.evaluate("""async () => {
          const T=await import('/node_modules/three/build/three.module.js');
          const {createCatalinaWreck}=await import('/src/entities/CatalinaWreck.ts');
          const scene=new T.Scene(), camera=new T.OrthographicCamera(-48,48,17.5,-17.5,.1,250);
          camera.position.set(0,65,-55);
          camera.lookAt(0,1,0);
          const sections=[-1,1,2];
          const wrecks=sections.map((section,i)=>{
            const mesh=createCatalinaWreck(section);
            if(!mesh.isMesh || !mesh.material.isMeshStandardMaterial)throw Error('Invalid mesh '+section);
            const g=mesh.geometry;
            for(const name of ['position','normal','color']){
              const attr=g.getAttribute(name);
              if(!attr?.count || !attr.array.every(Number.isFinite))throw Error('Invalid '+name+' '+section);
            }
            g.computeBoundingBox();
            const size=g.boundingBox.getSize(new T.Vector3());
            if(size.x<8 || size.z<5 || g.boundingBox.max.y<=0)throw Error('Invalid dimensions '+section);
            mesh.position.x=(1-i)*31;
            mesh.rotation.y=-.28;
            scene.add(mesh);
            return mesh;
          });
          for(const key of ['geometry','material']){
            if(new Set(wrecks.map(m=>m[key])).size!==3)throw Error('Shared disposable '+key);
          }
          const sun=new T.DirectionalLight(0xffe4bc,2.6);
          sun.position.set(15,18,-9);
          const sea=new T.Mesh(new T.PlaneGeometry(500,500),new T.MeshBasicMaterial({color:0x146380}));
          sea.rotation.x=-Math.PI/2;
          sea.position.y=-.1;
          scene.add(sea,new T.HemisphereLight(0xe1f4ff,0x7996a1,1.8),sun);
          const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
          renderer.setSize(1536,560);
          document.body.appendChild(renderer.domElement);
          renderer.render(scene,camera);
          const {calls,triangles}=renderer.info.render;
          if(calls!==4 || triangles<=2)throw Error('Expected three wreck draws plus sea');
          return {calls,triangles,wreckTriangles:triangles-2};
        }"""))
        page.screenshot(path=str(output), quality=94)
        assert not errors, errors
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
