import { Color, Float32BufferAttribute, IcosahedronGeometry, Vector3 } from 'three';

// The island scatter rotates each stone on two axes, so sculpt all sides.
export function rock() {
  const geometry = new IcosahedronGeometry(1, 3);
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  const point = new Vector3();
  const basalt = new Color(0x42484c);
  const rind = new Color(0x786d5e);
  const seam = new Color(0x9b917f);
  const color = new Color();
  // Fracture planes cut a broad slanted crown and a broken shoulder.
  const cuts = [
    [0.24, 1, -0.16, 0.73], [-0.08, -1, 0.13, 0.84],
    [1, 0.19, 0.22, 0.86], [-1, 0.27, -0.08, 0.91],
    [-0.2, -0.04, 1, 0.8], [0.13, -0.27, -1, 0.83],
    [-0.65, 0.9, 0.57, 0.72], [0.72, 0.46, -1, 0.75],
  ].map(([x, y, z, d]) => new Vector3(x, y, z).normalize().divideScalar(d));

  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).normalize();
    let extent = 1;
    for (const cut of cuts) extent = Math.max(extent, point.dot(cut));
    const { x, y, z } = point;
    const grain = Math.sin(14*x - 9*z) * Math.cos(11*y + 7*z);
    const layer = y + 0.31*x - 0.17*z + 0.04*Math.sin(7*z);
    const groove = Math.exp(-90 * (layer + 0.18) ** 2);
    const chip = Math.exp(-14 * ((x - 0.68) ** 2 + (z - 0.7) ** 2));
    point.multiplyScalar(1 / extent + 0.032*grain - 0.083*groove - 0.14*chip);
    positions.setXYZ(i, point.x, point.y, point.z);

    // Oxidised patches over blue charcoal, pale mineral streaks and dark recesses.
    const weathering = 0.5 + 0.5*Math.sin(4*z + 2*x + grain)*Math.cos(5*y - x);
    color.copy(basalt).lerp(rind, 0.45 * weathering ** 2)
      .lerp(seam, 0.26 * Math.exp(-110 * (layer - 0.35) ** 2))
      .multiplyScalar((1 + 0.16*grain) * (1 - 0.46*groove) * (1 - 0.3*chip));
    color.toArray(colors, i * 3);
  }

  geometry.deleteAttribute('uv');
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
