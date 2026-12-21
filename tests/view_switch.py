"""Use hosted.py --only view_switch or run standalone after building.

VIEW_SWITCH_COLD=1 or --cold runs two cycles on fresh Catalina and Corsair
browser launches, without pixel copies or readback. Cold here means the first
flight in a new browser process. OS and driver caches can still be warm.
VIEW_SWITCH_MOBILE=1 or --mobile runs the same two cycles with touch taps,
915x360 CSS pixels at 3.5 DPR and the game's default mobile graphics. The
browser still uses the host CPU and GPU. Use --warmup SECONDS to settle first.
frameMs measures the first post-render animation callback. gpuReadyMs is an
upper bound from a nonblocking WebGL fence, including browser scheduling.
nextRafAfterFenceMs measures the next animation callback after observing
GPU completion. This is a presentation opportunity, not display scanout.
Set VIEW_PROFILE=1 with --cold to diagnose synchronous WebGL calls over 3 ms
and browser long frames. These CPU timings overlap, and profiling adds cost.
"""
import argparse
import json
import os
import re
import socket
import statistics
import subprocess

from flight_menu import choose_sortie
from playwright.sync_api import sync_playwright


parser = argparse.ArgumentParser()
parser.add_argument('--cold', action='store_true', default=os.getenv('VIEW_SWITCH_COLD') == '1')
parser.add_argument('--mobile', action='store_true', default=os.getenv('VIEW_SWITCH_MOBILE') == '1',
                    help='Emulate a coarse touch screen and time camera taps with mobile defaults')
parser.add_argument('--aircraft', choices=['catalina', 'corsair', 'spitfire', 'zero', 'mustang', 'mitchell'])
parser.add_argument('--cycles', type=int)
parser.add_argument('--warmup', type=float)
parser.add_argument('--input', choices=['key', 'button'])
args = parser.parse_args()
if args.mobile and args.input:
    parser.error('--mobile uses the touch camera button. Omit --input.')
args.input = 'tap' if args.mobile else args.input or 'key'
args.cold = args.cold or args.mobile
profile = os.getenv('VIEW_PROFILE') == '1'
if args.cycles is None:
    args.cycles = 2 if args.cold else 3
if args.warmup is None:
    args.warmup = 0 if args.cold else 5.5
if args.cycles < 2 or not 0 <= args.warmup < float('inf'):
    parser.error('Use at least two cycles and a nonnegative warmup.')

# Three can link an unseen program during setup but query its status on the
# first draw much later. Follow those handles from page creation, including
# when the program is attached before the first camera measurement.
track_shaders = r"""(() => {
    const proto=WebGL2RenderingContext.prototype;
    const sources=new WeakMap(), attached=new WeakMap(), links=new WeakMap();
    const source=proto.shaderSource, attach=proto.attachShader, link=proto.linkProgram;
    let shaders=0, programs=0;
    proto.shaderSource=function(shader,text) {
        const result=source.apply(this,arguments);
        if(this.canvas.id==='game-canvas' && typeof text==='string'){
            sources.set(shader,{header:text.slice(0,4096),length:text.length});
            shaders++;
        }
        return result;
    };
    proto.attachShader=function(program,shader) {
        const result=attach.apply(this,arguments);
        if(this.canvas.id==='game-canvas'){
            if(!attached.has(program)) attached.set(program,new Set());
            attached.get(program).add(shader);
        }
        return result;
    };
    proto.linkProgram=function(program) {
        const result=link.apply(this,arguments);
        if(this.canvas.id==='game-canvas')links.set(program,++programs);
        return result;
    };
    window.shaderTrace={
        counts:()=>({shaders,programs}),
        describe(handle) {
            const inputs = attached.has(handle) ? [...attached.get(handle)] : [handle];
            const parts = inputs.map(s=>sources.get(s)).filter(Boolean);
            if(!parts.length)return;
            // Parse only slow calls, not every compilation. Both stages
            // matter: instancing is vertex-only and opacity fragment-only.
            const header=parts.map(p=>p.header).join('\n');
            const type=/#define SHADER_TYPE[ \t]+([^\r\n]+)/.exec(header)?.[1]?.trim();
            const name=/#define SHADER_NAME[ \t]+([^\r\n]+)/.exec(header)?.[1]?.trim();
            const flags=new Set();
            for(const match of header.matchAll(/^#define (?:USE_([A-Z0-9_]+)|(DOUBLE_SIDED|FLIP_SIDED|OPAQUE|TONE_MAPPING|FOG_EXP2|SHADOWMAP_TYPE_\w+))\b/gm))
                flags.add(match[1] || match[2]);
            return {program:links.get(handle),type:(type || 'GLSL').slice(0,48),
                name:name?.slice(0,48),flags:[...flags].sort().join('|').slice(0,180),
                lengths:parts.map(p=>p.length)};
        }
    };
})()"""

# Keep all wrappers outside normal timing runs. Use only the game's WebGL
# context and never force a GPU query, readback or extra synchronization.
install_profile = r"""() => {
    const gl = document.querySelector('#game-canvas').getContext('webgl2');
    const round = n => Math.round(n*100)/100;
    const status = new Map(['LINK_STATUS','COMPILE_STATUS','VALIDATE_STATUS',
        'ACTIVE_UNIFORMS','ACTIVE_ATTRIBUTES'].map(key => [gl[key],key]));
    let inputAt, events, initial;
    const methods = [
        'createShader','shaderSource','compileShader','createProgram','attachShader','linkProgram',
        'getShaderParameter','getProgramParameter','getShaderInfoLog','getProgramInfoLog',
        'validateProgram','getActiveUniform','getActiveAttrib','getUniformLocation','getAttribLocation',
        'useProgram','createBuffer','bufferData','bufferSubData','getBufferSubData','createVertexArray',
        'createTexture','texImage2D','texSubImage2D','texStorage2D','generateMipmap','copyTexSubImage2D',
        'createFramebuffer','checkFramebufferStatus','renderbufferStorage','renderbufferStorageMultisample',
        'blitFramebuffer','readPixels','getParameter','clear','drawArrays','drawElements',
        'drawArraysInstanced','drawElementsInstanced','fenceSync','clientWaitSync','flush','finish'
    ];
    for (const method of methods) {
        const original = gl[method];
        if (!original) continue;
        gl[method] = function() {
            if (!events) return original.apply(this,arguments);
            const begin = performance.now();
            const result = original.apply(this,arguments);
            const duration = performance.now()-begin;
            if (duration>3) {
                const item = {method,atMs:round(begin-inputAt),ms:round(duration)};
                const shader=window.shaderTrace.describe(arguments[0]);
                if (shader) item.shader=shader;
                if (method==='getShaderParameter' || method==='getProgramParameter')
                    item.query=status.get(arguments[1]) ?? arguments[1];
                if (method==='bufferData' || method==='bufferSubData') {
                    const data=arguments[method==='bufferData'?1:2];
                    item.sourceBytes=data?.byteLength ?? data;
                }
                events.push(item);
            }
            return result;
        };
    }
    const types = PerformanceObserver.supportedEntryTypes.filter(type =>
        type==='longtask' || type==='long-animation-frame');
    function collect(entries) {
        if (!events) return;
        for (const e of entries) {
            if (e.startTime+e.duration<=inputAt || e.duration<=3) continue;
            const item = {method:e.entryType,atMs:round(e.startTime-inputAt),ms:round(e.duration)};
            if (e.entryType==='long-animation-frame') {
                item.blockingMs=round(e.blockingDuration);
                item.scripts=e.scripts.filter(s=>s.duration>3).map(s=>({
                    source:s.sourceFunctionName || s.invoker,ms:round(s.duration),
                    layoutMs:round(s.forcedStyleAndLayoutDuration)
                }));
            }
            events.push(item);
        }
    }
    const observer = new PerformanceObserver(list=>collect(list.getEntries()));
    if (types.length) observer.observe({entryTypes:types});
    window.viewTrace = {
        start(time) { inputAt=time; events=[]; initial=window.shaderTrace.counts(); },
        finish() {
            collect(observer.takeRecords());
            const trace=events.sort((a,b)=>a.atMs-b.atMs);
            events=null;
            const counts=window.shaderTrace.counts();
            return {slowEvents:trace,shaderCount:counts.shaders-initial.shaders,
                    links:counts.programs-initial.programs,totalLinks:counts.programs};
        }
    };
    return types;
}"""

# Register after launch so this callback samples the end of game frames.
# Include the frame straddling input in the post-switch gaps. Recording
# performance.now() captures synchronous work that the rAF timestamp omits.
observe = """({cold,mobile}) => {
    const label = document.querySelector('#btn-hud-cam');
    const canvas = document.querySelector('#game-canvas');
    const gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    // Sample the 3D canvas without the HUD. Copy once per switch, after the
    // fence, and defer pixel readback until the frame-gap window has closed.
    function thumbnail() {
        const thumb = document.createElement('canvas');
        thumb.width = 48;
        thumb.height = 27;
        const ctx = thumb.getContext('2d');
        ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
        return () => ctx.getImageData(0, 0, thumb.width, thumb.height).data;
    }
    let previous;
    function checkFence(sample, fence) {
        const status = gl.clientWaitSync(fence, 0, 0);
        if (status === gl.TIMEOUT_EXPIRED) {
            setTimeout(() => checkFence(sample, fence), 4);
            return;
        }
        sample.readyAt = performance.now();
        gl.deleteSync(fence);
        if (status === gl.WAIT_FAILED) sample.failed = true;
    }
    const frames = [];
    window.samples = [];
    let worstGap = 0;
    let current;
    function frame() {
        const now = performance.now();
        if (current || samples.length) worstGap = Math.max(worstGap,now-frames.at(-1));
        frames.push(now);
        if (!cold && frames.length === 1) previous = thumbnail();
        if (frames.length === (cold ? 2 : 22)) window.baselineReady = true;
        if (current && current.labelAt && !current.frameAt) {
            current.cockpit = document.querySelector('#hud-root').classList.contains('fpv-mode');
            current.frameAt = now;
            current.size = [canvas.width, canvas.height];
            const sample = current;
            const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            gl.flush();
            setTimeout(() => checkFence(sample, fence), 0);
            if (!cold) current.image = thumbnail();
        }
        if (current?.readyAt && !current.nextRaf) current.nextRaf = now;
        if (current && current.readyAt && now >= current.frameAt + 650) {
            const i = current.index;
            const gaps = times => times.slice(1).map((t,j) => t-times[j]);
            let pixelDelta;
            if (!cold) {
                const before = previous(), after = current.image();
                let delta = 0;
                for (let j=0; j<before.length; j++) delta += Math.abs(after[j]-before[j]);
                previous = current.image;
                pixelDelta = delta / before.length;
            }
            samples.push({
                ...(window.viewTrace ? window.viewTrace.finish() : {}),
                from:current.from, to:current.to,
                cockpit:current.cockpit,
                dispatchMs:current.dispatchAt-current.inputAt,
                launchToInputMs:current.inputAt-window.launchAt,
                framesBeforeInput:i,
                worstGapSoFarMs:worstGap,
                labelMs:current.labelAt-current.inputAt,
                frameMs:current.frameAt-current.inputAt,
                gpuReadyMs:current.failed ? null : current.readyAt-current.inputAt,
                nextRafAfterFenceMs:current.nextRaf-current.inputAt,
                pixelDelta,
                size:current.size,
                before:gaps(frames.slice(Math.max(0,i-21), i)),
                after:gaps(frames.slice(i-1))
            });
            current = null;
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    function start(event) {
        const dispatchAt = performance.now();
        current = {from:label.textContent, dispatchAt, index:frames.length,
                   inputAt:cold ? event.timeStamp : dispatchAt};
        window.viewTrace?.start(current.inputAt);
    }
    if (mobile) {
        // The camera changes on contact. A compatibility click on release
        // must never restart the timer or mask a duplicate transition.
        label.addEventListener('pointerdown', e => { if(e.pointerType==='touch') start(e); }, true);
    } else {
        window.addEventListener('keydown', e => { if(e.code === 'KeyV' && !e.repeat) start(e); }, true);
        label.addEventListener('click', start, true);
    }
    new MutationObserver(() => {
        if(current && !current.labelAt && label.textContent !== current.from) {
            current.labelAt = performance.now();
            current.to = label.textContent;
        }
    }).observe(label, {childList:true, characterData:true, subtree:true});
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'Unavailable';
}"""

server = None
url = os.getenv('GAME_URL', '').rstrip('/')
if url:
    if not re.fullmatch(r'http://127\.0\.0\.1:[0-9]+', url):
        parser.error('Use an isolated local hosted server.')
else:
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = str(sock.getsockname()[1])
    url = 'http://127.0.0.1:' + port
    server = subprocess.Popen(['node', 'server/hosted.mjs'], env=dict(os.environ, PORT=port, PUBLIC_ORIGIN=url),
                              stdout=subprocess.PIPE, text=True)


def measure(aircraft):
    with sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11'])
        options = dict(viewport=dict(width=915, height=360), is_mobile=True, has_touch=True,
                       device_scale_factor=3.5) if args.mobile else dict(viewport=dict(width=1920, height=1080))
        page = browser.new_page(**options)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        if profile:
            page.add_init_script(track_shaders)
        if not args.mobile:
            page.add_init_script("""localStorage.setItem('mayday.flightSettings.v1',JSON.stringify({
                graphics:{preset:'high'},conditions:{hour:16,timeRate:0,windSpeed:0,windFrom:0,weather:'golden_clear'}
            }))""")
        page.goto(url)
        if args.mobile:
            screen = page.evaluate("""() => ({
                viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,
                coarse:matchMedia('(pointer: coarse)').matches,touches:navigator.maxTouchPoints
            })""")
            assert screen['coarse'] and screen['touches'] > 0, screen
            assert screen['viewport'] == [915,360] and screen['dpr'] == 3.5, screen
            print('Touch emulation on host hardware', screen, flush=True)
        press = page.tap if args.mobile else page.click
        choose_sortie(page, 'free', touch=args.mobile)
        page.select_option('#pacific-plane', aircraft)
        page.evaluate("""document.querySelector('#btn-run').addEventListener('click',
            e => window.launchAt=e.timeStamp, {capture:true,once:true})""")
        press('#btn-run')
        page.wait_for_selector('#touch-stick' if args.mobile else '#hud-fps')
        if profile:
            print('WebGL CPU calls >3 ms and browser entries', page.evaluate(install_profile), flush=True)
        renderer = page.evaluate(observe, dict(cold=args.cold, mobile=args.mobile))
        print(aircraft, args.input, renderer, 'cold' if args.cold else 'standard', flush=True)
        software = any(s in renderer.lower() for s in ('swiftshader','llvmpipe','softpipe','warp','basic render'))
        if software or renderer == 'Unavailable':
            print('Software or unknown renderer. Treat timings as diagnostic only.')
        if args.cold:
            assert not software and 'D3D11' in renderer, renderer
        if args.warmup:
            page.wait_for_timeout(args.warmup * 1000)
        page.wait_for_function('window.baselineReady')
        if not args.mobile:
            page.mouse.move(960, 540)
        modes = ['CHASE', 'FPV', 'LOCKED']
        if aircraft == 'catalina':
            modes[2:2] = ['BLISTER', 'WINCH']
        first = page.locator('#btn-hud-cam').text_content().split()[0]
        start = modes.index(first)
        assert first == 'CHASE', first
        timings = {mode: [] for mode in modes}
        rows = []
        for i in range(len(modes) * args.cycles):
            if args.input == 'key':
                page.keyboard.press('v')
            else:
                press('#btn-hud-cam')
            page.wait_for_function('n => samples.length > n', arg=i, timeout=60000)
            row = page.evaluate('samples.at(-1)')
            assert row['from'].split()[0] == modes[(start+i) % len(modes)], row
            assert row['to'].split()[0] == modes[(start+i+1) % len(modes)], row
            if args.mobile:
                assert page.locator('#btn-hud-cam').text_content() == row['to'] == modes[(start+i+1) % len(modes)], row
            assert row['gpuReadyMs'] is not None and row['gpuReadyMs'] >= row['frameMs'], row
            assert row['nextRafAfterFenceMs'] >= row['gpuReadyMs'], row
            assert row['cockpit'] == (row['to'].split()[0] == 'FPV'), row
            if not args.cold:
                assert row['pixelDelta'] > 0, ('Unchanged canvas across camera modes', row)
            assert not errors, errors
            assert not page.evaluate("document.hidden || !document.querySelector('#hud-end-modal').classList.contains('hidden')")
            for key in ('before', 'after'):
                gaps = row.pop(key)
                row[key + 'MedianMs'] = round(statistics.median(gaps), 1)
                row[key + 'MaxMs'] = round(max(gaps), 1)
            for key in ('dispatchMs', 'launchToInputMs', 'labelMs', 'frameMs', 'gpuReadyMs',
                        'nextRafAfterFenceMs', 'pixelDelta'):
                if row.get(key) is not None:
                    row[key] = round(row[key], 1)
            timings[row['to'].split()[0]].append(row['gpuReadyMs'])
            row['cycle'] = i//len(modes)+1
            rows.append(row)
            print(json.dumps(row), flush=True)
        for mode, samples in timings.items():
            print(json.dumps(dict(mode=mode, firstGpuReadyMs=samples[0],
                                  repeatMedianGpuReadyMs=round(statistics.median(samples[1:]), 1),
                                  maxGpuReadyMs=max(samples))), flush=True)
        worst = max(rows, key=lambda row: row['afterMaxMs'])
        if profile:
            summary = {}
            for row in rows:
                for event in row['slowEvents']:
                    item = summary.setdefault(event['method'], dict(count=0, maxMs=0))
                    item['count'] += 1
                    if event['ms'] > item['maxMs']:
                        item.update(maxMs=event['ms'], to=row['to'], cycle=row['cycle'])
            print(json.dumps(dict(aircraft=aircraft, slowEventSummary=summary)), flush=True)
        print(json.dumps(dict(aircraft=aircraft, cycles=args.cycles,
                              firstCockpitGpuReadyMs=rows[0]['gpuReadyMs'],
                              firstCockpitNextRafAfterFenceMs=rows[0]['nextRafAfterFenceMs'],
                              worstFrameAcrossCyclesMs=round(rows[-1]['worstGapSoFarMs'],1),
                              worstSwitchFrameMs=worst['afterMaxMs'], worstTo=worst['to'],
                              worstCycle=worst['cycle'])), flush=True)
        browser.close()


try:
    if server:
        assert url in server.stdout.readline()
    models = ['catalina', 'corsair'] if args.cold else ['catalina']
    for model in ([args.aircraft] if args.aircraft else models):
        measure(model)
finally:
    if server:
        server.terminate()
        server.wait(timeout=10)
