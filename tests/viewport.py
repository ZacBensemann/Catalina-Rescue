"""Reproduce mobile browser chrome resizing independently of the layout viewport."""
from pathlib import Path
from flight_menu import choose_sortie
from playwright.sync_api import sync_playwright
Path('screenshots').mkdir(exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(channel='msedge',args=['--enable-unsafe-swiftshader'])
    t=b.new_page(viewport={'width':816,'height':415},is_mobile=True,has_touch=True)
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)))
    t.add_init_script("""const vv=window.visualViewport;
    window.bars=(height,top=0)=>{
      Object.defineProperties(vv,{height:{configurable:true,value:height},offsetTop:{configurable:true,value:top}});
      vv.dispatchEvent(new Event('resize'));
    };""")
    t.goto('http://localhost:4173/')
    choose_sortie(t, 'free', touch=True)
    t.tap('#btn-run')
    t.wait_for_selector('#touch-stick',state='visible')
    def check(name,width,height,top=0,scale=1):
        t.evaluate('([h,y,s])=>{document.documentElement.style.setProperty("--flight-scale",s);bars(h,y)}',[height,top,scale])
        t.wait_for_function('h=>document.querySelector("#game-canvas").getBoundingClientRect().height===h',arg=height,timeout=8000)
        t.wait_for_timeout(350)
        t.screenshot(path='screenshots/'+name+'.jpg',clip={'x':0,'y':top,'width':width,'height':height})
        boxes=t.evaluate("""()=>Object.fromEntries(['#hud-root','#touch-stick','#touch-power','#touch-flaps','.hud-actions','.hud-bottom-left','.flight-map','#run-guide'].map(k=>{
          const r=document.querySelector(k).getBoundingClientRect();return [k,[r.left,r.top,r.right,r.bottom]]
        }))""")
        for k,(l,u,r,d) in boxes.items():
            assert l>=-1 and u>=top-1 and d<=top+height+1 and r<=width+1,(name,k,boxes)
        assert abs(boxes['#hud-root'][3]-top-height)<2,boxes
        assert boxes['.flight-map'][3]<boxes['#touch-stick'][1],boxes
        print(name,boxes['#touch-power'],boxes['#touch-stick'])
    check('bars-open',816,329)
    check('bars-closed',816,415)
    check('bars-offset',816,320,12,.85)
    t.set_viewport_size({'width':412,'height':892})
    check('bars-portrait',412,750)
    check('bars-portrait-expanded',412,892)
    t.set_viewport_size({'width':740,'height':360})
    t.evaluate("document.documentElement.dataset.mapSide='left'")
    check('bars-short',740,287,0,1.15)
    assert t.locator('.flight-map').bounding_box()['y']+t.locator('.flight-map').bounding_box()['height'] < t.locator('#touch-flaps').bounding_box()['y']
    assert not errors,errors
    b.close()
