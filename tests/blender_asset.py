"""Run a Blender export smoke test, or preview one self-contained GLB in Edge."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile

from playwright.sync_api import sync_playwright
from queenstown import graphics_error
from volcano_flow import local_game, shots


def inspect(model, folder, required):
    data = model.read_bytes()
    if data[:4] != b'glTF' or int.from_bytes(data[8:12], 'little') != len(data):
        raise ValueError('Expected a complete binary glTF file')
    doc = json.loads(data[20:20 + int.from_bytes(data[12:16], 'little')])
    for item in doc.get('buffers', []) + doc.get('images', []):
        if 'uri' in item and not item['uri'].startswith('data:'):
            raise ValueError('Pack external buffers and images into the GLB')

    with local_game() as url, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='msedge', args=['--enable-gpu', '--use-angle=d3d11'])
        page = browser.new_page(viewport={'width': 900, 'height': 720})
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.on('console', lambda msg: errors.append(msg.text[:500]) if graphics_error.search(msg.text) else None)
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(url + '/') else route.abort())
        page.route(url + '/preview.html', lambda route: route.fulfill(
            content_type='text/html', body='<!doctype html><style>body{margin:0}</style><canvas></canvas>'))
        page.route(url + '/preview.glb', lambda route: route.fulfill(content_type='model/gltf-binary', body=data))
        page.goto(url + '/preview.html')
        report = page.evaluate("""async required => {
            const {preview} = await import('/tests/blender_preview.js')
            return preview(required)
        }""", required)
        page.locator('canvas').screenshot(path=folder / 'preview.png')
        browser.close()
    if errors:
        raise RuntimeError(errors)
    report.update(bytes=len(data), source=model.name)
    (folder / 'report.json').write_text(json.dumps(report, indent=2), encoding='utf8')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('asset', nargs='?', type=Path, help='Without a path, export the Blender skill beacon')
    parser.add_argument('--require', action='append', default=[], help='Required runtime node name, repeatable')
    args = parser.parse_args()
    parent = shots / 'blender'
    parent.mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix='check-', dir=parent))
    print('Review folder', folder, flush=True)
    model = args.asset
    if model is None:
        scripts = Path.home() / '.codex/skills/blender-web-games/scripts'
        model = folder / 'beacon.glb'
        subprocess.run([sys.executable, scripts / 'run_blender.py', scripts / 'beacon.py', model], check=True)
        args.require.append('Beacon')
    report = inspect(model, folder, args.require)
    if args.asset is None:
        if (abs(report['min'][1]) > .001 or abs(report['max'][1] - 5.14) > .001
                or len(report['colors']) != 4 or report['triangles'] != 1200):
            raise RuntimeError(f'Unexpected beacon dimensions, materials or geometry: {report}')
    print({k: report[k] for k in ('source', 'bytes', 'min', 'max', 'triangles', 'draws')})


if __name__ == '__main__':
    main()
