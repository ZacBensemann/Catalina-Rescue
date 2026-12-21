"""Run after npm run build. Use real Edge ANGLE hardware when available."""
import os,socket,subprocess,argparse,json
from time import monotonic
from playwright.sync_api import sync_playwright
from flight_menu import choose_sortie

parser=argparse.ArgumentParser()
parser.add_argument('--width',type=int,default=1920)
parser.add_argument('--height',type=int,default=1080)
parser.add_argument('--seconds',type=int,default=12)
parser.add_argument('--warmup',type=float,default=5.5)
parser.add_argument('--preset',choices=['high','balanced','mobile'],default='high')
parser.add_argument('--aircraft',choices=['catalina','corsair','spitfire','zero','mustang','mitchell'],default='catalina')
parser.add_argument('--mode',default='free')
parser.add_argument('--breakwater',action='store_true')
parser.add_argument('--storm',action='store_true')
parser.add_argument('--crew',action='store_true')
parser.add_argument('--listener',default='server/hosted.mjs')
args=parser.parse_args()
if min(args.width,args.height,args.seconds)<=0 or not 0<=args.warmup<float('inf'):
    parser.error('Use positive dimensions and duration and a nonnegative warmup.')

with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port=str(sock.getsockname()[1])
url='http://127.0.0.1:'+port
server=subprocess.Popen(['node',args.listener],env=dict(os.environ,PORT=port,PUBLIC_ORIGIN=url),stdout=subprocess.PIPE,text=True)
try:
    assert url in server.stdout.readline()
    with sync_playwright() as driver:
        browser=driver.chromium.launch(channel='msedge',args=['--enable-gpu','--use-angle=d3d11'])
        page=browser.new_page(viewport=dict(width=args.width,height=args.height))
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(url)
        page.evaluate("cfg=>localStorage.setItem('mayday.flightSettings.v1',JSON.stringify({graphics:{preset:cfg.preset},conditions:{hour:16,timeRate:0,windSpeed:0,windFrom:0,weather:cfg.storm?'tropical_squall':'golden_clear'}}))",vars(args))
        page.reload()
        page.wait_for_selector('#btn-run')
        renderer=page.evaluate("""()=>{
            const gl=document.querySelector('#game-canvas').getContext('webgl2');
            const ext=gl?.getExtension('WEBGL_debug_renderer_info');
            return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'Unavailable';
        }""")
        print('Renderer:',renderer)
        # Measure the idle browser callback cadence. Headless vsync may differ
        # from physical panel refresh, so missed callbacks are estimates.
        interval=page.evaluate("""()=>new Promise(resolve=>{
            const times=[];
            function idle(now){
                times.push(now);
                if(times.length<61)return requestAnimationFrame(idle);
                const gaps=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
                resolve((gaps[29]+gaps[30])/2);
            }
            requestAnimationFrame(idle);
        })""")
        assert interval>0, 'No idle browser cadence'
        frames=[]
        if args.mode=='teams' and not args.crew:
            page.click('#crew-link-open')
            page.click('#link-host')
            page.wait_for_selector('#link-room-code')
            page.click('#link-back')
        if args.crew:
            page.click('#crew-link-open')
            page.click('#link-host')
            page.wait_for_selector('#link-room-code')
            code=page.locator('#link-room-code').inner_text()
            station=browser.new_page(viewport=dict(width=844,height=390))
            station.on('pageerror',lambda e:errors.append(str(e)))
            def displayed(frame):
                if isinstance(frame,str) and 'stationDisplayed' in frame and json.loads(frame).get('kind')=='stationDisplayed':
                    frames.append(monotonic())
            station.on('websocket',lambda ws:ws.on('framesent',displayed))
            station.goto(url+'/?crew=1&code='+code)
            station.click('[data-station=gunner]')
            page.wait_for_function("!document.querySelector('#link-names').textContent.includes('Waiting')")
            page.bring_to_front()
            page.click('#link-back')
        choose_sortie(page, 'dogfight' if args.mode=='teams' else args.mode)
        if args.mode in ('free','dogfight'):
            page.select_option('#pacific-plane',args.aircraft)
        if args.breakwater:
            assert args.mode=='free'
            page.select_option('#naval-count','breakwater')
        if args.mode=='teams':
            page.select_option('#fight-rules','teams')
            page.select_option('#bot-allies','7')
            page.select_option('#bot-enemies','8')
        if args.mode=='dogfight':
            page.select_option('#fighter-count','6')
            page.select_option('#escort-count','3')
        print('Launch:',page.evaluate("""()=>{
          const teams=document.querySelector('#fight-rules').value==='teams';
          const count=field=>document.querySelector('#escort-options').hidden ? 0 : +document.querySelector(field).value;
          return {
            aircraft:document.querySelector('#nz-options').hidden ?
                document.querySelector('#pacific-plane').value : document.querySelector('#nz-plane').value,
            fighters:count(teams?'#bot-enemies':'#fighter-count'),
            escorts:count(teams?'#bot-allies':'#escort-count'),
            viewport:[innerWidth,innerHeight], dpr:devicePixelRatio
          };
        }"""))
        page.click('#btn-run')
        if args.mode=='teams':
            page.wait_for_function("document.querySelectorAll('#arena-scores tbody tr[data-bot]').length===15")
        page.wait_for_selector('#hud-fps')
        print(vars(args))
        page.wait_for_timeout(args.warmup*1000)
        frames.clear()
        begin=monotonic()
        report=page.evaluate("""([seconds,interval])=>new Promise(resolve=>{
            const canvas=document.querySelector('#game-canvas');
            const samples=[],sizes={};
            let last,start,hidden=document.hidden;
            function visibility(){hidden ||= document.hidden;}
            document.addEventListener('visibilitychange',visibility);
            function frame(now){
                if(last===undefined)start=now;
                else {
                    samples.push(now-last);
                    const size=canvas.width+'x'+canvas.height;
                    sizes[size]=(sizes[size]||0)+1;
                }
                last=now;
                if(now-start<seconds*1000)return requestAnimationFrame(frame);
                document.removeEventListener('visibilitychange',visibility);
                samples.sort((a,b)=>a-b);
                const round=x=>Math.round(100*x)/100;
                const pct=x=>round(samples[Math.ceil(samples.length*x)-1]);
                resolve({
                    fps:round(1000*samples.length/(now-start)), seconds:round((now-start)/1000),
                    frames:samples.length, idleRafHz:round(1000/interval),
                    estimatedMissedRaf:samples.reduce((n,dt)=>n+Math.max(0,Math.round(dt/interval)-1),0),
                    medianMs:pct(.5),p95Ms:pct(.95),p99Ms:pct(.99),maxMs:pct(1),
                    framesBySize:sizes,hidden,ended:!document.querySelector('#hud-end-modal').classList.contains('hidden')
                });
            }
            requestAnimationFrame(frame);
        })""",[args.seconds,interval])
        report['softwareRenderer']=None if renderer=='Unavailable' else any(
            name in renderer.lower() for name in ('swiftshader','llvmpipe','softpipe','basic render driver','warp'))
        if args.crew:
            ticks=[begin,*frames,monotonic()]
            report.update(crewFrames=len(frames),crewFps=round(len(frames)/report['seconds'],2),
                          maxCrewGapMs=round(1000*max(b-a for a,b in zip(ticks,ticks[1:]))))
        print(report)
        assert not errors,errors
        assert not report['hidden'],'Backgrounded during measurement'
        assert not report['ended'],'Sortie ended before sample finished'
        assert not args.crew or frames,'Camera inactive'
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
