import { BufferGeometry, Float32BufferAttribute } from 'three';

// One coconut frond in metres. The untouched stalk seats inside the crown.
export function frond() {
  const positions = [], colors = [], indices = [];
  const spans = 18;
  function vertex(x, t, drop, r, g, b) {
    const arch = Math.sin(Math.PI * t);
    positions.push(x + .085 * arch * t, 1.2 * arch - 1.65 * t ** 1.9 - drop, 6.2 * t);
    colors.push(r, g, b);
    return positions.length / 3 - 1;
  }
  for (let i = 0; i <= spans; i++) {
    const t = i / spans;
    const radius = .061 - .054 * t;
    for (const side of [-1, 1]) {
      vertex(side * radius, t, 0, .135 + .15 * t, .216 + .13 * t, .025 + .022 * t);
    }
    const a = i * 2;
    if (i) indices.push(a - 2, a, a - 1, a - 1, a, a + 1);
  }

  // Fold each leaflet down in two stages. The swept, pointed tips open
  // narrow slots of sky between adjacent blades while roots meet the rib.
  for (let i = 1; i < spans; i++) {
    const t = (i + .5) / spans;
    const fullness = Math.sin(Math.PI * t) ** .72;
    for (const side of [-1, 1]) {
      const ripple = Math.sin(i * 8.2 + side * 1.7);
      const width = fullness * (.89 + .09 * ripple);
      const sweep = Math.min(fullness * (.087 + .007 * side), .7 * (1 - t));
      const green = .13 + .136 * t + .023 * ripple;
      const root = 2 * i + (side === 1 ? 1 : 0);
      const middle = t + sweep * .55;
      const shoulder = (offset) => vertex(side * width * .62, middle + offset / spans,
        width * (.13 + .06 * offset), green * (.41 + .23 * t), green, green * .129);
      const near = shoulder(-.38), far = shoulder(i === spans - 1 ? .24 : .38);
      const tip = vertex(side * width, t + sweep, width * (.43 + .071 * ripple),
        green * (.52 + .4 * t), green * 1.13, green * .175);
      if (side === 1) indices.push(root, root + 2, near, near, root + 2, far, near, far, tip);
      else indices.push(root, near, root + 2, near, far, root + 2, near, tip, far);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
