import * as THREE from 'three';
import {CatalinaAircraft} from '../entities/Catalina.ts';
import {LandPlane} from '../entities/LandPlane.ts';
import {Mitchell} from '../entities/Mitchell.ts';
import type {Livery} from '../game/Livery';
import {wingKit} from '../game/WingKits.ts';
import {computeAircraftStats, type FlightTelemetry, type MissionConfig} from '../types.ts';

const parked:FlightTelemetry = {
  airspeedMs:0, airspeedKnots:0, verticalSpeedMs:0, altitudeMeters:0,
  aoaDeg:0, sideslipDeg:0, gForce:1, bankDeg:0, pitchDeg:0, headingDeg:0,
  flaps:0, trimPitch:0, isStalling:false, stallMargin:1, isOnWater:false,
  isPlaning:false, isInverted:false, aileronDeflection:0, elevatorDeflection:0,
  rudderDeflection:0,
};
const level = new THREE.Quaternion();
const stopped = new THREE.Vector3();
const catalinaHeight = 2.85;

// The flying-boat model stores its wheels flush in the hull. Use the original
// tyres and hubs on extended legs for the hangar, leaving the dark wells open.
function parkCatalina(plane:CatalinaAircraft) {
  const hull = plane.fuselageOnlyGroup;
  const gear = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({color:0x849196,metalness:.72,roughness:.43});
  const strut = new THREE.CylinderGeometry(1,1,1,12);
  const up = new THREE.Vector3(0,1,0);
  function brace(a:THREE.Vector3,b:THREE.Vector3,radius:number) {
    const rod = new THREE.Mesh(strut,steel);
    rod.position.lerpVectors(a,b,.5);
    rod.scale.set(radius,a.distanceTo(b),radius);
    rod.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize());
    gear.add(rod);
  }
  for (const well of hull.children) {
    if (!(well instanceof THREE.Group)) continue;
    const tire = well.children.find(o=>o instanceof THREE.Mesh &&
      o.geometry instanceof THREE.TorusGeometry && o.geometry.parameters.radius===.56);
    const hub = well.children.find(o=>o instanceof THREE.Mesh &&
      o.geometry instanceof THREE.CylinderGeometry && o.geometry.parameters.radiusTop===.32);
    if (!(tire instanceof THREE.Mesh) || !(hub instanceof THREE.Mesh)) continue;
    const side = Math.sign(well.position.x);
    const axle = new THREE.Vector3(side*2.56,.75-catalinaHeight,.32);
    gear.add(tire,hub);
    tire.position.copy(axle);
    hub.position.copy(axle);
    hub.scale.y = 1.65;
    const joint = axle.clone().addScaledVector(new THREE.Vector3(side,0,0),-.21);
    brace(new THREE.Vector3(side*1.53,.34,-.75),joint,.094);
    brace(new THREE.Vector3(side*1.32,-.3,1.18),joint,.066);
    brace(joint,axle,.11);
    if (side<0) {
      const nose = new THREE.Vector3(0,.405-catalinaHeight,-6.4);
      const wheel = tire.clone(), cap = hub.clone();
      wheel.position.copy(nose);
      cap.position.copy(nose);
      wheel.scale.setScalar(.54);
      cap.scale.set(.54,1.36,.54);
      gear.add(wheel,cap);
      for (const sign of [-1,1]) {
        brace(new THREE.Vector3(sign*.24,-1.18,-6.16),
          new THREE.Vector3(sign*.14,nose.y,nose.z),.055);
      }
    }
  }
  gear.traverse(obj=>{if(obj instanceof THREE.Mesh) obj.castShadow=obj.receiveShadow=true;});
  hull.add(gear);
  // The Catalina's stopped-prop branch also turns off the exhaust glow.
  plane.leftEngineDamage=plane.rightEngineDamage=100;
}

/** Separate showroom copies only. Local -Z is forward and the floor is Y=0. */
export class HangarModel {
  readonly model:NonNullable<MissionConfig['model']>;
  readonly root:THREE.Group;
  readonly eye:THREE.Vector3;
  readonly center = new THREE.Vector3();
  readonly subjectRadius:number;
  private readonly plane:CatalinaAircraft|LandPlane|Mitchell;
  private readonly position:THREE.Vector3;
  private cockpit?:boolean;
  private readonly preview:'parked'|'air'|'taxi';

  constructor(scene:THREE.Scene,model:NonNullable<MissionConfig['model']>,paint:Livery|undefined,
              previous?:HangarModel, preview:'parked'|'air'|'taxi'='parked') {
    this.preview=preview;
    this.model=model;
    // Constructors can also add auxiliary objects (e.g. the winch cable).
    // Gather those under our root so swapping aircraft cannot leak them.
    const staging = new THREE.Scene();
    if (model==='catalina') {
      const loadout = wingKit();
      const plane = new CatalinaAircraft(staging,loadout,computeAircraftStats(loadout),paint);
      if(preview==='parked')parkCatalina(plane);
      this.plane=plane;
      this.position=new THREE.Vector3(0,catalinaHeight,0);
      this.eye=new THREE.Vector3(-.255,1.78,-4.045).add(this.position);
    } else {
      this.plane=model==='mitchell' ? new Mitchell(staging,true,paint) : new LandPlane(staging,model,true,paint);
      this.position=new THREE.Vector3(0,model==='mitchell'?2.35:1.5,0);
      this.eye=this.plane.eye.clone().add(this.position);
    }
    this.root=this.plane.root;
    scene.add(this.root);
    while (staging.children.length) this.root.add(staging.children[0]);
    this.setCockpit(false);

    // Paint changes the skin, never the silhouette. Keep the original framing
    // and skip rescanning every position buffer while previewing liveries.
    if (previous?.model===model) {
      this.center.copy(previous.center);
      this.subjectRadius=previous.subjectRadius;
      return;
    }

    // Bound the parked exterior without counting the hidden cockpit, rotors
    // or light targets. A box diagonal would leave too much air at the tips.
    const bounds = new THREE.Box3(), part = new THREE.Box3();
    this.root.traverseVisible(obj=>{
      if (!(obj instanceof THREE.Mesh)) return;
      const source = obj instanceof THREE.InstancedMesh ? obj : obj.geometry;
      if (!source.boundingBox) source.computeBoundingBox();
      bounds.union(part.copy(source.boundingBox).applyMatrix4(obj.matrixWorld));
    });
    bounds.getCenter(this.center);
    const extent=bounds.getSize(new THREE.Vector3());
    this.subjectRadius=Math.max(extent.x,extent.z)*.52;
  }

  setCockpit(enabled:boolean) {
    if (this.cockpit===enabled) return;
    this.cockpit=enabled;
    if (this.plane instanceof CatalinaAircraft) {
      this.plane.setCameraMode(enabled?'fpv':'chase');
      this.plane.syncFromFlight(this.position,level,stopped,this.preview==='air' ? .68 : 0,0,parked,.1,0);
    } else {
      const air=this.preview==='air';
      this.plane.sync(this.position,level,.1,air ? .68 : 0,this.preview!=='parked',enabled,false,air?85:0,0,air?0:1,parked);
    }
    this.root.updateMatrixWorld(true);
  }

  dispose() {
    this.root.removeFromParent();
    const resources = new Set<{dispose():void}>();
    this.root.traverse(obj=>{
      if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.Light) resources.add(obj);
      if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points)) return;
      resources.add(obj.geometry);
      for (const mat of Array.isArray(obj.material)?obj.material:[obj.material]) {
        if (resources.has(mat)) continue;
        resources.add(mat);
        for (const value of Object.values(mat)) if (value instanceof THREE.Texture) resources.add(value);
      }
    });
    resources.forEach(resource=>resource.dispose());
    this.root.clear();
  }
}
