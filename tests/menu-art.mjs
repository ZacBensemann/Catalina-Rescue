import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchPlate} from '../src/ui/DispatchPlate.ts';
import {sortieIcon} from '../src/ui/SortieIcons.ts';
import {squadronMark} from '../src/ui/SquadronMark.ts';

function paths(svg) {
  assert.match(svg, /^<svg\b[^>]*aria-hidden="true"[^>]*>[\s\S]+<\/svg>$/);
  assert.match(svg, /focusable="false"/);
  assert.doesNotMatch(svg, /undefined|NaN|\$\{/);
  const shapes = Array.from(svg.matchAll(/<path\b[^>]*\sd="([^"]+)"/g), m => m[1]);
  assert.ok(shapes.length);
  for (const shape of shapes) assert.match(shape, /^[Mm][\d\s.,+\-AaCcHhLlMmQqSsTtVvZz]+$/);
  return shapes;
}

test('Each dispatch plate has a distinct airframe outline and matching name', () => {
  const names = ['Catalina', 'Cessna', 'Spitfire', 'Corsair', 'Zero', 'Mustang', 'Mitchell'];
  const outlines = names.map(name => {
    const plate = dispatchPlate(name.toLowerCase());
    assert.ok(plate.includes(`>${name}</strong>`));
    assert.match(plate, /class="dispatch-code">[^<]+<\/span>/);
    return paths(plate.match(/<svg\b[\s\S]*?<\/svg>/)[0])[0];
  });
  assert.equal(new Set(outlines).size, names.length);
});

test('Unknown names use only static fallback artwork', () => {
  for (const name of ['', 'unknown', 'constructor', '__proto__', '<b>unknown model</b>']) {
    assert.equal(dispatchPlate(name), dispatchPlate('catalina'));
    assert.equal(sortieIcon(name), '');
  }
});

test('Sortie and launch icons have distinct glyphs', () => {
  const ids = ['run', 'dogfight', 'free', 'circuit', 'tasman', 'launch'];
  const shapes = ids.map(id => paths(sortieIcon(id)).join(' '));
  assert.equal(new Set(shapes).size, ids.length);
});

test('Squadron badge is a self-contained SVG with a matching aspect ratio', () => {
  paths(squadronMark);
  assert.match(squadronMark, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.doesNotMatch(squadronMark, /\b(?:href|id)=|<image\b/);
  const width = Number(squadronMark.match(/\swidth="(\d+)"/)[1]);
  const height = Number(squadronMark.match(/\sheight="(\d+)"/)[1]);
  const [, w, h] = squadronMark.match(/viewBox="0 0 (\d+) (\d+)"/);
  assert.equal(width / height, w / h);
  assert.equal(width / height, 2.4);
  assert.equal(squadronMark.match(/<g\b/g).length, squadronMark.match(/<\/g>/g).length);
});
