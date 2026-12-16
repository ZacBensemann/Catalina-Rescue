import * as THREE from 'three';

export const start = new THREE.Vector3(-10, 76, 145);
const route = [
  [-10,76,-92], [-28,84,-340], [-138,98,-540], [-360,95,-642],
  [-589,90,-591], [-753,80,-395], [-755,69,-140], [-593,66,47],
  [-361,74,111], [-139,85,48],
].map(([x,y,z]) => new THREE.Vector3(x,y,z));
const radius = 54;

// A crossing counts only in the direction of travel. Evaluate the intersection
// with the gate plane so a frame that skips over the hoop still registers.
export class LagoonCircuit {
  readonly group = new THREE.Group();
  readonly gates = route.map((center,i) => ({
    center,
    normal: (route[i+1] ?? center).clone().sub(route[i-1] ?? start).normalize(),
  }));
  index = 0;
  private previous = start.clone();
  private offset = new THREE.Vector3();
  private active = new THREE.MeshBasicMaterial({color:0xffb236, toneMapped:false});
  private preview = new THREE.MeshBasicMaterial({color:0xb2fff4, transparent:true, opacity:0.62, depthWrite:false});
  private flags = new THREE.MeshBasicMaterial({color:0xfff9d8});
  private hoops: THREE.Group[] = [];

  constructor() {
    const ring = new THREE.TorusGeometry(radius, 0.78, 6, 96);
    const stripe = new THREE.TorusGeometry(radius, 1, 6, 5, Math.PI / 20);
    for (const {center,normal} of this.gates) {
      const hoop = new THREE.Group();
      hoop.position.copy(center);
      hoop.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),normal);
      hoop.add(new THREE.Mesh(ring,this.active));
      for (let j=0;j<8;j++) {
        const band = new THREE.Mesh(stripe,this.flags);
        band.rotation.z = j*Math.PI/4 - Math.PI/40;
        hoop.add(band);
      }
      this.hoops.push(hoop);
      this.group.add(hoop);
    }
    this.refresh();
  }

  private refresh() {
    this.hoops.forEach((hoop,i) => {
      hoop.visible = i === this.index || i === this.index+1;
      (hoop.children[0] as THREE.Mesh).material = i === this.index ? this.active : this.preview;
    });
  }

  advance(position: THREE.Vector3): number {
    const gate = this.gates[this.index];
    if (!gate) return 0;
    const {center,normal} = gate;
    const before = this.offset.subVectors(this.previous,center).dot(normal);
    const after = this.offset.subVectors(position,center).dot(normal);
    let points = 0;
    if (before < 0 && after >= 0) {
      const miss = this.offset.lerpVectors(this.previous,position,-before/(after-before)).distanceTo(center);
      if (miss <= radius) {
        points = 100 + Math.round(100*(1-miss/radius));
        this.index++;
        this.refresh();
      }
    }
    this.previous.copy(position);
    return points;
  }

  guidance(position: THREE.Vector3) {
    const gate = this.gates[this.index];
    if (!gate) return undefined;
    const delta = this.offset.subVectors(gate.center,position);
    return {
      number:this.index+1, total:this.gates.length, x:gate.center.x, z:gate.center.z,
      distance:delta.length(), bearing:THREE.MathUtils.radToDeg(Math.atan2(delta.x,-delta.z)),
      height:delta.y, missed:delta.dot(gate.normal)<0,
    };
  }
}
