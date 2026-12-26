import { Euler, Quaternion, Vector3 } from 'three';

interface Surface {
  hasTender?:boolean;
  tenderPosition: Vector3;
  getIslandCollisionHeight(x: number, z: number): number;
  elevatedWater?:(x:number,z:number)=>number;
  getWaveHeight(x: number, z: number, time: number, sea: number): number;
}

interface Traffic {
  position: Vector3;
  velocity?: Vector3;
  kind: string;
  yaw?: number;
  pitch?: number;
  bank?: number;
  hp?: number;
}

// Airframe points in local coordinates. Sample both wing edges and the keel
// along its length so narrow structures cannot pass through a hollow centre.
const probes = [
  ...Array.from({length: 21}, (_, i) => new Vector3((i - 10) * 1.32, 3.15, -1)),
  ...[-12, -9, -6, -3, 0, 3, 6, 9, 12].flatMap(x =>
    [new Vector3(x, 3.3, -2.35), new Vector3(x, 3.3, 0.25)]),
  ...Array.from({length: 9}, (_, i) => new Vector3(0, -1.65, -i)),
  ...Array.from({length: 9}, (_, i) => new Vector3(0, 0, i + 1)),
  new Vector3(0, 1, -8), new Vector3(0, 3, 9), new Vector3(0, 5, 9),
  ...[-5, -3.5, -2, 0, 2, 3.5, 5].map(x => new Vector3(x, 2, 8)),
];

const spitfireProbes=[
  ...Array.from({length:21},(_,i)=>new Vector3((i-10)*.555,-.23+Math.abs(i-10)*.047,-.45)),
  ...Array.from({length:10},(_,i)=>new Vector3(0,-.55,i-4)),
  new Vector3(0,1.25,4),new Vector3(-1.7,0,4),new Vector3(1.7,0,4),
];

// Sample the bent spar from the fuselage down to the wheel wells, then
// back up to each outer tip. Also used by the Tasman scenery sweep.
export function gullHeight(x:number){
  const d=Math.abs(x);
  return d<=2.04 ? -.18-.45*d/2.04 : -.63+.89*(d-2.04)/4.21;
}
const corsairProbes=[
  ...Array.from({length:25},(_,i)=>{
    const x=(i-12)*6.25/12;
    return new Vector3(x,gullHeight(x),-.55+.35*Math.abs(x)/6.25);
  }),
  ...Array.from({length:12},(_,i)=>new Vector3(0,-.52,-4.25+i*.92)),
  new Vector3(0,1.65,5),new Vector3(-2.1,.15,5),new Vector3(2.1,.15,5),
];

// Share the Zero's rising spar and swept tips with the airport obstacle sweep.
export const zeroProbes = [
  ...Array.from({ length: 25 }, (_, i) => {
    const x = (i - 12) / 2;
    const span = Math.abs(x) / 6;
    return new Vector3(x, -.23 + .47 * span, -.45 + .27 * span);
  }),
  ...Array.from({ length: 11 }, (_, i) => new Vector3(0, -.5, -3.9 + i * .92)),
  new Vector3(0, 1.45, 4.8), new Vector3(-2, .15, 4.5), new Vector3(2, .15, 4.5),
];

// Include the low radiator scoop below the Mustang's centreline.
export const mustangProbes = [
  ...Array.from({ length: 25 }, (_, i) => {
    const x = (i - 12) * 5.65 / 12;
    return new Vector3(x, -.23 + .085 * Math.abs(x), -.5);
  }),
  ...Array.from({ length: 12 }, (_, i) => new Vector3(0, -.44, -4.35 + i * 9.83 / 11)),
  new Vector3(0, -.96, 1.2), new Vector3(0, 1.65, 4.9),
  new Vector3(-2, .18, 4.6), new Vector3(2, .18, 4.6),
];

// Broad shoulder wing, two propeller discs and the twin vertical fins.
export const mitchellProbes = [
  ...Array.from({length:29},(_,i)=>{
    const span=(i-14)/14;
    return new Vector3(10.3*span,.2+.3*Math.abs(span),-.5+.9*Math.abs(span));
  }),
  ...Array.from({length:19},(_,i)=>new Vector3(0,-1.04,-8.35+i*16.45/18)),
  new Vector3(0,2.1,-1.3),
  ...Array.from({length:9},(_,i)=>new Vector3((i-4)*.85,.75,7.2)),
  ...[-1,1].flatMap(side=>[
    ...Array.from({length:12},(_,i)=>{
      const a=i*Math.PI/6;
      return new Vector3(side*3.45+1.8*Math.cos(a),.14+1.8*Math.sin(a),-4);
    }),
    ...Array.from({length:6},(_,i)=>new Vector3(side*3.45,-.6,i-3.6)),
    ...[-.3,.45,1.2,1.95,2.7].map(y=>new Vector3(side*3.4,y,7.2)),
  ]),
];

export function tenderHeight(x: number, z: number) {
  if (Math.abs(x) < 1 && Math.abs(z + 16) < 1) return 46.8;
  if (Math.abs(x) < 5.5 && Math.abs(z + 16) < 7) return 25.5;
  if (Math.abs(x) < 7.5 && Math.abs(z + 14) < 13) return 19.5;
  if (x*x + (z-8)**2 < 9) return 24.5;
  if (Math.abs(x) < 11.1 && Math.abs(z) < 46) return 9.8;
  if (Math.abs(x) < 12 && Math.abs(z) < 48) return 8.95;
  if (Math.abs(x) < 11.5 && Math.abs(z) < 49) return 2.1;
  if (z <= -48 && z > -76 + Math.abs(x)*2.36) return 5.2 + (z+76)*0.153;
  return -Infinity;
}

function hitsTraffic(p: Vector3, kind: string) {
  const x = Math.abs(p.x), y = p.y, z = p.z;
  if (kind === 'fighter') {
    // Main body, broad low-mounted wing, horizontal stabilizer and fin.
    return (x < 1.25 && Math.abs(y) < 1.35 && Math.abs(z) < 5.2)
      || (x < 6.9 && Math.abs(y + 0.12) < 0.72 && Math.abs(z + 1.1) < 1.65)
      || (x < 2.6 && Math.abs(y) < 0.8 && Math.abs(z - 4) < 1)
      || (x < 0.7 && y > 0 && y < 2.6 && Math.abs(z - 4) < 1.35);
  }
  return (x < 3.6 && y < 3.3 && Math.abs(z) < 12.6)
    || (x < 3.5 && y < 3.1 && z < -12 && z > -19.5 + x*2.2)
    || (x < 2.5 && y < 6.9 && Math.abs(z - 2) < 3.4)
    || (x < 0.8 && y < 12.1 && Math.abs(z - 2.8) < 0.8);
}

export class AirframeContacts {
  private point = new Vector3();
  private previous = new Vector3();
  private orientation = new Quaternion();
  private rotation = new Quaternion();
  private local = new Vector3();
  private angles = new Euler();
  private lastTime = 0;
  private nearby: { unit: Traffic; inverse: Quaternion }[] = [];

  begin(position: Vector3, orientation: Quaternion) {
    this.previous.copy(position);
    this.orientation.copy(orientation);
  }

  check(position: Vector3, orientation: Quaternion, world: Surface, time: number, sea: number,
        traffic: readonly Traffic[],fighter:boolean|'corsair'|'zero'|'mustang'|'mitchell'=false) {
    const travel = this.previous.distanceTo(position) + 14*this.orientation.angleTo(orientation);
    // The engine advances traffic after checking contacts. Predict its movement
    // during this same frame, accounting for closing speed in the sample spacing.
    const dt = Math.min(0.05, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    let count = 0;
    let maxTravel = 0;
    for (const unit of traffic) {
      if (unit.hp !== undefined && unit.hp <= 0) continue;
      const drift = dt * (unit.velocity?.length() ?? 0);
      if (this.previous.distanceToSquared(unit.position) > (36 + travel + drift)**2) continue;
      const candidate = this.nearby[count] ??= { unit, inverse: new Quaternion() };
      candidate.unit = unit;
      candidate.inverse.setFromEuler(this.angles.set(unit.pitch ?? 0, unit.yaw ?? 0, unit.bank ?? 0, 'YXZ')).invert();
      count++;
      maxTravel = Math.max(maxTravel, drift);
    }
    this.nearby.length = count;
    const steps = Math.max(1, Math.ceil((travel + maxTravel) / 0.9));
    const points = fighter === 'mitchell' ? mitchellProbes : fighter === 'mustang' ? mustangProbes : fighter === 'zero' ? zeroProbes : fighter === 'corsair' ? corsairProbes : fighter ? spitfireProbes : probes;
    for (let i = 0; i <= steps; i++) {
      const fraction = i / steps;
      const sampleTime = time - dt * (1 - fraction);
      this.rotation.slerpQuaternions(this.orientation, orientation, fraction);
      for (const probe of points) {
        const p = this.point.copy(probe).applyQuaternion(this.rotation)
          .addScaledVector(this.previous, 1-fraction).addScaledVector(position, fraction);
        const land = world.getIslandCollisionHeight(p.x, p.z);
        if (land > 0 && p.y <= land) return 'Terrain strike';
        const x = p.x - world.tenderPosition.x, z = p.z - world.tenderPosition.z;
        if (world.hasTender!==false && Math.abs(x) < 12 && (p.y < tenderHeight(x, z)
          || (Math.abs(x) < 1 && Math.abs(z-38) < 10.5 && Math.abs(p.y-16-(z-38)*0.4) < 1)
          || (Math.abs(p.y-46) < 1 && x*x + (z+16)**2 < 18.1))) return 'Tender collision';
        if ((probe.y >= 2 || Boolean(fighter)) && p.y < (world.elevatedWater ? 73 : 8) &&
            p.y < world.getWaveHeight(p.x, p.z, sampleTime, sea) - 0.25) {
          return 'Wing or tail submerged';
        }
        for (const { unit, inverse } of this.nearby) {
          this.local.copy(p).sub(unit.position);
          if (unit.velocity) this.local.addScaledVector(unit.velocity, -dt * fraction);
          if (hitsTraffic(this.local.applyQuaternion(inverse), unit.kind)) return 'Aircraft or vessel collision';
        }
      }
    }
    return '';
  }
}
