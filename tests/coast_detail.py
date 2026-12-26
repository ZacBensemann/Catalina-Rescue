"""Compare one frozen Pacific grove before and after the real GLB arrives."""
from base64 import b64decode
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from flight_menu import choose_sortie
from volcano_flow import local_game


shots = Path('screenshots')
shots.mkdir(exist_ok=True)
expect.set_options(timeout=45000)


setup = """() => {
  const {camera,world,renderer,scene}=engine;
  engine.setPaused(true);
  const trees=world.group.getObjectByName('coast-trunk');
  if(!trees?.count)throw Error('Missing instanced fallback palm grove');
  const matrix=trees.matrix.clone();
  trees.getMatrixAt(0,matrix);
  matrix.premultiply(trees.matrixWorld);
  const base=camera.position.clone().setFromMatrixPosition(matrix);
  const top=base.clone().set(0,8.92,0).applyMatrix4(matrix);
  const island=world.islands[0];
  const outward=base.clone().set(base.x-island.x,0,base.z-island.z).normalize();
  const shore=outward.clone().set(-outward.z,0,outward.x);
  const height=top.y-base.y;
  camera.position.copy(base).addScaledVector(outward,height*1.3).addScaledVector(shore,height*1.25);
  camera.position.y=base.y+height*.64;
  camera.fov=53;
  camera.up.set(0,1,0);
  camera.lookAt(base.clone().lerp(top,.59).addScaledVector(shore,-height*.43));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  world.update(engine.simTime,0,false,camera.position,undefined,false,engine.weatherSystem.getState());
  window.refreshCoast=()=>{
    world.updateCoast(camera.position);
    const trunk=world.group.getObjectByName('near-trunk');
    return !!(trunk?.visible && trunk.count>0);
  };
  const canvas=renderer.domElement;
  const copy=document.createElement('canvas');
  copy.width=canvas.width;
  copy.height=canvas.height;
  const ctx=copy.getContext('2d',{willReadFrequently:true});
  let reference;
  window.captureCoast=()=>{
    const detailed=refreshCoast();
    renderer.setRenderTarget(null);
    renderer.render(scene,camera);
    ctx.drawImage(canvas,0,0);
    const pixels=ctx.getImageData(0,0,copy.width,copy.height).data;
    reference??=pixels;
    let changed=0,green=0;
    for(let i=0;i<pixels.length;i+=4){
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
      if(g>r+5 && g>b+10)green++;
      if(Math.abs(r-reference[i])+Math.abs(g-reference[i+1])+Math.abs(b-reference[i+2])>24)changed++;
    }
    const meshes={};
    world.group.traverse(mesh=>{
      if(/^(coast|near)-/.test(mesh.name))meshes[mesh.name]=mesh.visible?mesh.count:0;
    });
    const {calls,triangles}=renderer.info.render;
    return {detailed,meshes,calls,triangles,changed,green,time:engine.simTime,
      error:renderer.getContext().getError(),image:copy.toDataURL('image/png').split(',')[1]};
  };
  return {trunks:trees.count,base:base.toArray(),camera:camera.position.toArray(),detailed:refreshCoast()};
}"""


def capture(page, name):
    frame=page.evaluate('captureCoast()')
    image=b64decode(frame.pop('image'))
    (shots/f'coast-detail-{name}.png').write_bytes(image)
    print(name,frame,flush=True)
    assert frame['error']==0 and frame['green']>500 and len(image)>50000,frame
    return frame


def check(page,url):
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:400]) if 'Shader Error' in m.text else None)
    page.add_init_script('''{
      const original=window.fetch.bind(window);
      const gate=new Promise(resolve=>window.releaseCoast=resolve);
      window.fetch=async(input,options)=>{
        if(/coast.*[.]glb/.test(input.url||input)){
          window.pendingCoast=true;
          await gate;
        }
        return original(input,options);
      };
    }''')
    page.goto(url,wait_until='domcontentloaded',timeout=120000)
    page.click('#flight-settings-open')
    panel=page.locator('#flight-settings')
    for key,value in (('preset','high'),('resolution','full'),('detail','1'),
                      ('weather','golden_clear'),('timeRate','0')):
        panel.locator(f'[name={key}]').select_option(value)
    panel.locator('[name=minutes]').fill('920')
    panel.locator('[name=windSpeed]').press('Home')
    panel.locator('button[type=submit]').click()
    page.evaluate("""async()=>{
      const {GameEngine}=await import('/src/game/GameEngine.ts');
      const launch=GameEngine.prototype.startMission;
      GameEngine.prototype.startMission=function(...args){
        window.engine=this;
        return launch.apply(this,args);
      };
    }""")
    choose_sortie(page,'free')
    page.select_option('#pacific-map','lagoon')
    page.select_option('#pacific-plane','catalina')
    page.click('#btn-run')
    expect(page.locator('#hud-mission-pill')).to_contain_text('FREE FLIGHT')
    page.wait_for_function('engine.simTime>.4')
    info=page.evaluate(setup)
    print('Grove',info,flush=True)
    assert not info['detailed'],info
    fallback=capture(page,'baseline')
    assert not fallback['detailed']
    page.wait_for_function('window.pendingCoast')
    page.evaluate('releaseCoast()')
    page.wait_for_function('refreshCoast()',timeout=45000)
    near=capture(page,'near')
    assert near['detailed'] and near['changed']>1000,near
    assert near['time']==fallback['time'],'Simulation advanced during comparison'
    for kind in ('trunk','frond','rock'):
        before=fallback['meshes']['coast-'+kind]
        distant=near['meshes']['coast-'+kind]
        close=near['meshes']['near-'+kind]
        assert distant+close==before,(kind,before,distant,close)
        if kind!='rock':
            assert close>0,kind
    assert not errors,errors


with local_game() as url, sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge',args=['--mute-audio','--enable-unsafe-swiftshader'])
    try:
        page=browser.new_page(viewport=dict(width=1600,height=900))
        check(page,url)
    finally:
        browser.close()
