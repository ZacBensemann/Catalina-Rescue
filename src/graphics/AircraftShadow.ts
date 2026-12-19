import * as THREE from 'three';

// Local metres from model origin to wing tip (+X) and rudder (+Z).
const catalina = [13.48, 10.07] as const;
const dimensions = new Map<string, readonly [number, number]>([
  ['catalina', catalina],
  ['cessna', [5.5, 5.32]],
  ['spitfire', [5.62, 5.32]],
  ['corsair', [6.25, 5.89]],
  ['zero', [6, 5.32]],
  ['mustang', [5.65, 5.42]],
  ['mitchell', [10.32, 8.06]],
]);

export class AircraftShadow {
  // Row-major inverse: dot(xy, offsetXZ) is wing span, dot(zw, offsetXZ) is aft.
  readonly transform = new THREE.Vector4(0, 0, 0, 0);
  private readonly wing = new THREE.Vector3();
  private readonly tail = new THREE.Vector3();

  update(model: string, orientation: THREE.Quaternion, light: THREE.Vector3): number {
    const wing = this.wing.set(1, 0, 0).applyQuaternion(orientation);
    const tail = this.tail.set(0, 0, 1).applyQuaternion(orientation);
    // Project both axes along the same capped light slope as the ocean shader.
    const height = Math.max(light.y, .28 * light.length());
    const x = height ? light.x / height : 0;
    const z = height ? light.z / height : 0;
    const a = wing.x - x * wing.y, b = tail.x - x * tail.y;
    const c = wing.z - z * wing.y, d = tail.z - z * tail.y;
    const det = a * d - b * c;
    // Area divided by the longer axis gives the projected thickness. Fade
    // before inversion becomes unstable, including on entry into inverted flight.
    const thickness = Math.abs(det) / Math.sqrt(Math.max(a*a + c*c, b*b + d*d));
    if (!(thickness > .035)) {
      this.transform.set(0, 0, 0, 0);
      return 0;
    }
    const size = dimensions.get(model) ?? catalina;
    const sx = 1 / (det * size[0]), sz = 1 / (det * size[1]);
    this.transform.set(d * sx, -b * sx, -c * sz, a * sz);
    return THREE.MathUtils.smoothstep(thickness, .035, .18);
  }
}
