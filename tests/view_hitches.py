"""Run python tests/view_hitches.py alone on a local build with Edge D3D11.

Group adjacent frames with any timing >=25ms per Catalina switch in two passes.
One slow callback can also delay the following browser interval. Entries in
a cluster are correlated timing observations, not independent missed frames.
Browser intervals use rAF timestamps. Game time spans the synchronous callback
that rendered the game canvas, including any driver stalls. Neither measures
display scanout. Use view_switch.py --cold for the separate GPU fence test.
"""
import json
import statistics

from flight_menu import choose_sortie
from playwright.sync_api import sync_playwright

from crash_gallery import hosted


# Identify the game's callbacks by a WebGL clear. Other rAFs (menu polling,
# Playwright, etc.) are excluded. No fences, readbacks or broad draw tracing.
probe = """(() => {
    const raf = window.requestAnimationFrame.bind(window);
    const proto = WebGL2RenderingContext.prototype, clear = proto.clear;
    let drew = false, button, pending;
    const frames = [], samples = [];
    proto.clear = function(mask) {
        if (button && this.canvas.id === 'game-canvas') drew = true;
        return clear.call(this, mask);
    };
    window.requestAnimationFrame = fn => raf(function(ts) {
        if (!button) return fn.call(this, ts);
        drew = false;
        const start = performance.now();
        fn.call(this, ts);
        const end = performance.now();
        if (!drew) return;
        const mode = button.textContent.split(' ')[0];
        frames.push({ts,start,end,mode});
        if (!pending) return;
        if (mode !== pending.from && !pending.to) {
            pending.to = mode;
            pending.rendered = end;
        }
        if (pending.to && end >= pending.rendered + 700) {
            pending.frames = frames.slice(pending.index-1);
            samples.push(pending);
            pending = undefined;
        }
    });
    window.addEventListener('keydown', e => {
        if (button && e.code === 'KeyV' && !e.repeat) {
            pending = {input:e.timeStamp,dispatch:performance.now(),index:frames.length,
                       from:button.textContent.split(' ')[0]};
        }
    }, true);
    window.hitches = {frames,samples,arm() {
        button = document.querySelector('#btn-hud-cam');
        const gl = document.querySelector('#game-canvas').getContext('webgl2');
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
    }};
})()"""


def summarize(sample, cycle):
    # Index 0 is the last rendered frame before input. Include the interval
    # straddling the input, then every interval through the settling window.
    frames = sample['frames']
    rows = []
    clusters = []
    for index, (a, b) in enumerate(zip(frames, frames[1:]), 1):
        browser = b['ts'] - a['ts']
        game = b['end'] - b['start']
        gap = b['end'] - a['end']
        rows.append((browser, game, gap))
        if max(browser, game, gap) >= 25:
            if not clusters or clusters[-1][-1]['frame'] != index-1:
                clusters.append([])
            clusters[-1].append(dict(frame=index, atMs=round(b['end']-sample['input'], 1),
                                     browserMs=round(browser, 1), gameMs=round(game, 1),
                                     endGapMs=round(gap, 1)))
    return dict(cycle=cycle, source=sample['from'], target=sample['to'], frames=len(rows),
                dispatchMs=round(sample['dispatch']-sample['input'], 1),
                firstRenderMs=round(sample['rendered']-sample['input'], 1),
                medianBrowserMs=round(statistics.median(r[0] for r in rows), 1),
                maxBrowserMs=round(max(r[0] for r in rows), 1),
                maxGameMs=round(max(r[1] for r in rows), 1),
                maxEndGapMs=round(max(r[2] for r in rows), 1), clusters=clusters)


def benchmark(page, url):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script(probe)
    page.add_init_script("""localStorage.setItem('mayday.flightSettings.v1',JSON.stringify({
        graphics:{preset:'high'},conditions:{hour:16,timeRate:0,windSpeed:0,windFrom:0,weather:'golden_clear'}
    }))""")
    page.goto(url)
    choose_sortie(page, 'free')
    page.select_option('#pacific-plane', 'catalina')
    page.click('#btn-run')
    page.wait_for_selector('#hud-fps')
    page.mouse.move(960, 540)
    renderer = page.evaluate('hitches.arm()')
    print(renderer, flush=True)
    assert 'D3D11' in renderer or 'Direct3D11' in renderer, renderer
    assert not any(s in renderer.lower() for s in ('swiftshader','warp','basic render')), renderer
    page.wait_for_function('hitches.frames.length >= 2')
    modes = ['CHASE', 'FPV', 'BLISTER', 'WINCH', 'LOCKED']
    for i in range(2*len(modes)):
        page.keyboard.press('v')
        page.wait_for_function('n => hitches.samples.length > n', arg=i, polling=50)
        sample = page.evaluate('hitches.samples.at(-1)')
        assert not errors, errors
        assert not page.evaluate("document.hidden || !document.querySelector('#hud-end-modal').classList.contains('hidden')")
        assert sample['from'] == modes[i % len(modes)] and sample['to'] == modes[(i+1) % len(modes)], sample
        print(json.dumps(summarize(sample, i//len(modes)+1)), flush=True)


if __name__ == '__main__':
    with hosted() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11', '--mute-audio'])
        try:
            benchmark(browser.new_page(viewport=dict(width=1920, height=1080)), url)
        finally:
            browser.close()
