import * as THREE from 'three';
import type { Livery } from '../game/Livery';
import {
  AircraftStats,
  CameraMode,
  CockpitRadarBlip,
  FlightTelemetry,
  LoadoutConfig,
  PilotInput,
} from '../types';
import {
  CockpitInstrumentsCanvas,
  createCatalinaPBRMaps,
  createCockpitFramePBRMaps,
  createPropBlurTexture,
  createRoundelTexture,
  createWingSkin,
  createFinSkin,
  createSoftParticleTexture,
} from '../graphics/CatalinaTextures';

interface ParticleEntry {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  gravity: number;
  baseOpacity: number;
}

export class CatalinaAircraft {
  public readonly root = new THREE.Group();
  public readonly exteriorGroup = new THREE.Group();
  public readonly fuselageOnlyGroup = new THREE.Group();
  public readonly cockpitGroup = new THREE.Group();

  public position = new THREE.Vector3(0, 36, 130);
  public velocity = new THREE.Vector3(0, 0, -44);
  public yaw = 0;   // radians, 0 = North (-Z)
  public pitch = 0; // radians, positive = nose up
  public roll = 0;  // radians, positive = bank right
  public speed = 44;
  public verticalSpeed = 0;
  public aoaDeg = 0;
  public isStalling = false;
  public throttle = 0.68;
  public hull: number;
  public maxHull: number;
  public engineHeat = 0;
  public isOnWater = false;

  private pitchRateState = 0;
  private rollRateState = 0;
  private yawRateState = 0;

  // Animated exterior surfaces & engines
  private propLeft!: THREE.Group;
  private propRight!: THREE.Group;
  leftEngineDamage = 0;
  rightEngineDamage = 0;
  private exhaustMats: THREE.MeshStandardMaterial[] = [];
  private leftAileron!: THREE.Group;
  private rightAileron!: THREE.Group;
  private leftFlap!: THREE.Group;
  private rightFlap!: THREE.Group;
  private elevatorPivot!: THREE.Group;
  private rudderPivot!: THREE.Group;

  // Animated FPV cockpit controls
  private fpvYokeColumn!: THREE.Group;
  private fpvYokeWheel!: THREE.Group;
  private fpvThrottleLevers: THREE.Group[] = [];
  private fpvPropLevers: THREE.Group[] = [];
  private fpvFlapLever!: THREE.Group;
  private cockpitInstruments = new CockpitInstrumentsCanvas();
  private instrumentUpdateTimer = 0;

  // Winch & particles (water spray + high-G wingtip vortices)
  private winchLine!: THREE.Line;
  private sprayTex: THREE.CanvasTexture;
  private vortexTex: THREE.CanvasTexture;
  private particles: ParticleEntry[] = [];
  private sprayTimer = 0;
  private vortexTimer = 0;
  private scene: THREE.Scene;
  private eulerTmp = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(scene: THREE.Scene, loadout: LoadoutConfig, stats: AircraftStats, livery?: Livery) {
    this.scene = scene;
    this.maxHull = stats.maxHull;
    this.hull = stats.maxHull;
    this.sprayTex = createSoftParticleTexture('rgba(240,252,255,0.92)', 'rgba(182,235,248,0.46)');
    this.vortexTex = createSoftParticleTexture('rgba(248,252,255,0.58)', 'rgba(220,238,248,0.22)');

    this.buildHeroExterior(loadout, livery?.id === 'stock' ? undefined : livery);
    this.buildDetailedFpvCockpit();
    this.buildWinchBeam(scene);

    this.exteriorGroup.add(this.fuselageOnlyGroup);
    this.root.add(this.exteriorGroup);
    this.root.add(this.cockpitGroup);
    this.cockpitGroup.visible = false;

    // Real-time self-shadowing across wings, struts, fuselage & cockpit
    this.exteriorGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.syncTransform();
    scene.add(this.root);
  }

  /** Revolve the longitudinal profiles about the local fore/aft axis. */
  private shell(profile: [number,number][], segments = 28): THREE.LatheGeometry {
    const geometry = new THREE.LatheGeometry(profile.map(([z,r]) => new THREE.Vector2(r,z)), segments);
    geometry.rotateX(Math.PI / 2);
    return geometry;
  }

  private buildHeroExterior(loadout: LoadoutConfig, paint?: Livery): void {
    const pbr = createCatalinaPBRMaps(loadout.airframe, paint?.primary);
    const roundelTex = createRoundelTexture();
    const propBlurTex = createPropBlurTexture();

    const accentColor = paint?.accent ??
      (loadout.airframe === 'gunship' ? 0xb53c2e : loadout.airframe === 'scout' ? 0xf2b705 : 0xe8a838);

    const hullMat = new THREE.MeshStandardMaterial({
      map: pbr.map,
      bumpMap: pbr.bumpMap,
      bumpScale: 0.09,
      roughnessMap: pbr.roughnessMap,
      roughness: 0.93,
      metalness: 0.47,
    });
    const bellyMat = new THREE.MeshStandardMaterial({
      color: 0xd9e3e8,
      bumpMap: pbr.bumpMap,
      bumpScale: 0.04,
      roughness: 0.44,
      metalness: 0.24,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: 0.42,
      metalness: 0.28,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xa2dcf2,
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.96,
      transparent: true,
      opacity: 0.48,
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1e2429,
      roughness: 0.4,
      metalness: 0.82,
    });
    const tireRubber = new THREE.MeshStandardMaterial({
      color: 0x16181a,
      roughness: 0.88,
      metalness: 0.08,
    });
    const crewSilhouetteMat = new THREE.MeshStandardMaterial({
      color: 0x3b352a,
      roughness: 0.85,
      metalness: 0.1,
    });

    // =========================================================================
    // 1. SCULPTED HIGH-SEGMENT PBY-5A FLYING-BOAT FUSELAGE (fuselageOnlyGroup)
    // =========================================================================
    const hullProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.01, -9.9),  // nose tip
      new THREE.Vector2(0.76, -9.4),  // nose turret ring
      new THREE.Vector2(1.22, -8.2),  // bow deck
      new THREE.Vector2(1.48, -6.4),  // forward hull
      new THREE.Vector2(1.66, -4.2),  // cockpit hull
      new THREE.Vector2(1.72, -1.2),  // mid flying-boat beam
      new THREE.Vector2(1.60, 1.4),   // behind step
      new THREE.Vector2(1.48, 3.0),   // waist blister bay
      new THREE.Vector2(1.06, 6.2),   // aft taper
      new THREE.Vector2(0.52, 8.8),   // tail cone
      new THREE.Vector2(0.08, 9.85),
    ];
    const fuselageGeo = new THREE.LatheGeometry(hullProfile, 24);
    fuselageGeo.rotateX(Math.PI / 2);
    fuselageGeo.scale(0.92, 0.86, 1);
    const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
    fuselage.position.set(0, 0.26, 0);
    this.fuselageOnlyGroup.add(fuselage);

    // 2. Stepped V-Chine Flying-Boat Keel (forward planing hull + aft stepped keel)
    const keelShape = new THREE.Shape();
    keelShape.moveTo(-1.48, 0.02);
    keelShape.lineTo(0, -1.08);
    keelShape.lineTo(1.48, 0.02);
    keelShape.lineTo(1.36, 0.44);
    keelShape.lineTo(-1.36, 0.44);
    keelShape.closePath();

    const fwdKeelGeo = new THREE.ExtrudeGeometry(keelShape, {
      depth: 8.6,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.14,
      bevelThickness: 0.36,
    });
    fwdKeelGeo.translate(0, -0.56, -7.8);
    const fwdKeel = new THREE.Mesh(fwdKeelGeo, bellyMat);
    this.fuselageOnlyGroup.add(fwdKeel);

    const aftKeelGeo = new THREE.ExtrudeGeometry(keelShape, {
      depth: 4.8,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.1,
      bevelThickness: 0.25,
    });
    aftKeelGeo.scale(0.76, 0.65, 1);
    aftKeelGeo.translate(0, -0.26, 0.85);
    const aftKeel = new THREE.Mesh(aftKeelGeo, bellyMat);
    this.fuselageOnlyGroup.add(aftKeel);

    // 3. ICONIC RETRACTED AMPHIBIOUS MAIN LANDING GEAR WHEELS RECESSED IN FUSELAGE SIDES!
    // Exact signature PBY-5A detail from 1_mayday_pacific_concept.jpg
    for (const side of [-1, 1]) {
      const wheelWell = new THREE.Group();
      wheelWell.position.set(side * 1.46, -0.02, -0.75);

      // Recessed dark wheel well ring
      const wellHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.78, 0.22, 18), darkMetal);
      wellHousing.rotation.z = Math.PI / 2;
      wheelWell.add(wellHousing);

      // Heavy rubber main landing gear tire
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.19, 10, 22), tireRubber);
      tire.rotation.y = Math.PI / 2;
      tire.position.x = side * 0.08;
      wheelWell.add(tire);

      // Alloy hubcap + oleo strut arm
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12), hullMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.x = side * 0.09;
      wheelWell.add(hub);

      const strutArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.82, 0.16), darkMetal);
      strutArm.position.set(side * 0.12, 0.42, 0);
      wheelWell.add(strutArm);

      this.fuselageOnlyGroup.add(wheelWell);
    }

    // 4. Framed Exterior Cockpit Greenhouse + Pilot Silhouettes
    const canopyGeo = new THREE.CylinderGeometry(0.96, 1.34, 3.25, 12, 1, false, -Math.PI * 0.5, Math.PI);
    canopyGeo.rotateZ(Math.PI / 2);
    canopyGeo.rotateY(Math.PI / 2);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.scale.set(1.0, 0.84, 1.0);
    canopy.position.set(0, 1.24, -4.65);
    this.fuselageOnlyGroup.add(canopy);

    // Exterior canopy metal mullions
    for (const zOff of [-6.0, -5.1, -3.9]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 6, 16, Math.PI), hullMat);
      rib.position.set(0, 1.24, zOff);
      rib.scale.set(1.06, 0.88, 1);
      this.fuselageOnlyGroup.add(rib);
    }
    const centerMullion = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, 0.06), hullMat);
    centerMullion.position.set(0, 1.62, -5.85);
    centerMullion.rotation.x = 0.42;
    this.fuselageOnlyGroup.add(centerMullion);

    // Pilot & co-pilot silhouettes inside exterior canopy
    for (const px of [-0.38, 0.38]) {
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), crewSilhouetteMat);
      head.position.set(px, 1.56, -4.65);
      this.fuselageOnlyGroup.add(head);
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.42, 8), crewSilhouetteMat);
      torso.position.set(px, 1.25, -4.65);
      this.fuselageOnlyGroup.add(torso);
    }

    // Framed Nose Turret Dome + Twin Barrels matching loadout
    const noseDome = new THREE.Mesh(new THREE.SphereGeometry(0.84, 16, 12), glassMat);
    noseDome.position.set(0, 0.54, -8.82);
    this.fuselageOnlyGroup.add(noseDome);

    const noseFrameRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.045, 8, 18), hullMat);
    noseFrameRing.position.set(0, 0.54, -8.78);
    this.fuselageOnlyGroup.add(noseFrameRing);

    const barrelLen = loadout.turret === 'flak' ? 1.95 : loadout.turret === 'autocannon' ? 2.55 : 1.75;
    const barrelRad = loadout.turret === 'flak' ? 0.13 : 0.065;
    for (const s of [-0.15, 0.15]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(barrelRad, barrelRad, barrelLen, 8), darkMetal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(s, 0.64, -9.85);
      this.fuselageOnlyGroup.add(barrel);
    }

    // Side cockpit & hull porthole windows
    for (const side of [-1, 1]) {
      const porthole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.46), glassMat);
      porthole.position.set(side * 1.48, 0.68, -2.5);
      this.fuselageOnlyGroup.add(porthole);
    }

    // =========================================================================
    // 5. STREAMLINED PARASOL PYLON & TRUE AIRFOIL TAPERED WING + CONTROL SURFACES
    // =========================================================================
    const pylonShape = new THREE.Shape();
    pylonShape.moveTo(-0.76, 0);
    pylonShape.lineTo(-0.54, 2.35);
    pylonShape.lineTo(0.54, 2.35);
    pylonShape.lineTo(0.76, 0);
    pylonShape.closePath();
    const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, {
      depth: 3.5,
      bevelEnabled: true,
      bevelSize: 0.12,
      bevelThickness: 0.25,
    });
    pylonGeo.translate(0, 1.0, -2.75);
    const pylon = new THREE.Mesh(pylonGeo, hullMat);
    this.exteriorGroup.add(pylon);

    // True Airfoil-Profiled Parasol Wing (center section + slightly tapered outer wings)
    const wingSkin = hullMat.clone();
    wingSkin.map = createWingSkin(pbr.map, roundelTex, accentColor);
    const skinWing = (geo: THREE.BufferGeometry, x: number, z: number) => {
      const { position, uv } = geo.attributes;
      for (let i = 0; i < position.count; i++) {
        uv.setXY(i, 0.5 + (x + position.getX(i)) * 112 / 3072,
          1 - (373 + (z + position.getZ(i)) * 112) / 512);
      }
    };
    const airfoil = new THREE.Shape();
    airfoil.moveTo(2.1, 0);
    airfoil.quadraticCurveTo(1.35, 0.46, -0.15, 0.30);
    airfoil.quadraticCurveTo(-1.15, 0.16, -1.55, 0.04); // leaves trailing edge space for hinged flaps/ailerons
    airfoil.lineTo(-1.55, -0.06);
    airfoil.quadraticCurveTo(-0.25, -0.14, 2.1, 0);

    const centerWingGeo = new THREE.ExtrudeGeometry(airfoil, {
      depth: 13.6,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.06,
      bevelThickness: 0.12,
    });
    centerWingGeo.rotateY(Math.PI / 2);
    centerWingGeo.translate(-6.8, 3.34, -1.1);
    skinWing(centerWingGeo, 0, 0);
    const centerWing = new THREE.Mesh(centerWingGeo, wingSkin);
    this.exteriorGroup.add(centerWing);

    // Tapered outer wing panels (port & starboard)
    for (const side of [-1, 1]) {
      const outerWingGeo = new THREE.ExtrudeGeometry(airfoil, {
        depth: 6.4,
        bevelEnabled: true,
        bevelSegments: 2,
        bevelSize: 0.06,
        bevelThickness: 0.22,
      });
      outerWingGeo.rotateY(Math.PI / 2);
      // Slight spanwise taper
      const posAttr = outerWingGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i); // 0..6.4
        const t = THREE.MathUtils.clamp(vx / 6.4, 0, 1);
        const spanT = side === 1 ? t : 1 - t;
        const chordScale = 1 - spanT * 0.22;
        const thickScale = 1 - spanT * 0.25;
        posAttr.setZ(i, 1.55 + (posAttr.getZ(i) - 1.55) * chordScale);
        posAttr.setY(i, posAttr.getY(i) * thickScale);
      }
      outerWingGeo.computeVertexNormals();
      skinWing(outerWingGeo, side === 1 ? 6.75 : -13.15, -1.1);
      const outerWing = new THREE.Mesh(outerWingGeo, wingSkin);
      outerWing.position.set(side === 1 ? 6.75 : -13.15, 3.34, -1.1);
      this.exteriorGroup.add(outerWing);
    }

    // Hinged Trailing-Edge Flaps (inboard, deflect downward with telemetry.flaps)
    const flapGeo = new THREE.BoxGeometry(3.8, 0.14, 0.72);
    flapGeo.translate(0, 0, 0.36); // hinge at leading edge of flap

    this.leftFlap = new THREE.Group();
    this.leftFlap.position.set(-4.3, 3.32, 0.46);
    const leftFlapGeo = flapGeo.clone();
    skinWing(leftFlapGeo, this.leftFlap.position.x, this.leftFlap.position.z);
    this.leftFlap.add(new THREE.Mesh(leftFlapGeo, wingSkin));
    this.exteriorGroup.add(this.leftFlap);

    this.rightFlap = new THREE.Group();
    this.rightFlap.position.set(4.3, 3.32, 0.46);
    const rightFlapGeo = flapGeo.clone();
    skinWing(rightFlapGeo, this.rightFlap.position.x, this.rightFlap.position.z);
    this.rightFlap.add(new THREE.Mesh(rightFlapGeo, wingSkin));
    this.exteriorGroup.add(this.rightFlap);

    // Hinged Outer Ailerons (deflect oppositely with telemetry.aileronDeflection)
    const aileronGeo = new THREE.BoxGeometry(6.04, 0.13, 0.62);
    aileronGeo.translate(0, 0, 0.31);

    this.leftAileron = new THREE.Group();
    this.leftAileron.position.set(-9.24, 3.32, 0.50);
    const leftAileronGeo = aileronGeo.clone();
    skinWing(leftAileronGeo, this.leftAileron.position.x, this.leftAileron.position.z);
    this.leftAileron.add(new THREE.Mesh(leftAileronGeo, wingSkin));
    this.exteriorGroup.add(this.leftAileron);

    this.rightAileron = new THREE.Group();
    this.rightAileron.position.set(9.24, 3.32, 0.50);
    const rightAileronGeo = aileronGeo.clone();
    skinWing(rightAileronGeo, this.rightAileron.position.x, this.rightAileron.position.z);
    this.rightAileron.add(new THREE.Mesh(rightAileronGeo, wingSkin));
    this.exteriorGroup.add(this.rightAileron);

    // US Navy Star-and-Bar Roundels, Wingtip Floats, Bracing Struts & Nav Lights
    const roundelMat = new THREE.MeshBasicMaterial({
      map: roundelTex,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const pontoonGeo = this.shell([[-2.12,0.015],[-1.96,0.22],[-1.62,0.36],[-1.04,0.4],
      [0.64,0.38],[1.23,0.29],[1.66,0.15],[1.84,0.015]], 16);
    pontoonGeo.scale(1,0.81,1);
    const collarGeo = new THREE.TorusGeometry(0.4,0.022,6,18);
    const collars = new THREE.InstancedMesh(collarGeo,darkMetal,4);
    this.exteriorGroup.add(collars);
    for (const side of [-1, 1]) {
      const sideRoundel = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 2.15), roundelMat);
      sideRoundel.rotation.y = side * (Math.PI / 2);
      sideRoundel.position.set(side * 1.49, 0.44, 0.55);
      this.fuselageOnlyGroup.add(sideRoundel);

      // Streamlined retractable-style wingtip float pods (matching gameplay & concept!)
      for(let j=0;j<2;j++) {
        const transform = new THREE.Matrix4().makeScale(j ? 0.95 : 1, j ? 0.77 : 0.81, 1);
        transform.setPosition(side*13.15,3.16,j ? -0.46 : -2.14);
        collars.setMatrixAt((side+1)+j,transform);
      }
      const pontoon = new THREE.Mesh(pontoonGeo, bellyMat);
      pontoon.position.set(side * 13.15, 3.16, -1.1);
      this.exteriorGroup.add(pontoon);

      // Twin diagonal wing support struts (iconic PBY V-struts)
      for (const zOff of [-2.15, -0.05]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 5.4, 8), darkMetal);
        strut.position.set(side * 3.45, 1.88, zOff);
        strut.rotation.z = -side * 0.96;
        this.exteriorGroup.add(strut);
      }

      // Wingtip navigation lights (Port Red / Starboard Green)
      const navLight = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 8),
        new THREE.MeshBasicMaterial({ color: side === -1 ? 0xff3b30 : 0x38f2a6 })
      );
      navLight.position.set(side * 13.48, 3.36, -2.25);
      this.exteriorGroup.add(navLight);
    }

    // =========================================================================
    // 6. TWIN PRATT & WHITNEY R-1830 RADIAL ENGINES + LAYERED MOTION-BLUR PROPS
    // =========================================================================
    this.propLeft = this.buildRadialEngine(-3.9, 3.24, -3.15, hullMat, darkMetal, accentMat, propBlurTex);
    this.propRight = this.buildRadialEngine(3.9, 3.24, -3.15, hullMat, darkMetal, accentMat, propBlurTex);
    this.exteriorGroup.add(this.propLeft);
    this.exteriorGroup.add(this.propRight);

    // =========================================================================
    // 7. SWEPT CRUCIFORM TAIL WITH ANIMATED RUDDER & ELEVATOR
    // =========================================================================
    const vTailShape = new THREE.Shape();
    vTailShape.moveTo(0, 0);
    vTailShape.lineTo(1.75, 0);
    vTailShape.lineTo(2.15, 4.95);
    vTailShape.lineTo(0.95, 5.15);
    vTailShape.lineTo(-0.45, 1.55);
    vTailShape.closePath();
    const vTailGeo = new THREE.ExtrudeGeometry(vTailShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelSize: 0.06,
      bevelThickness: 0.06,
    });
    vTailGeo.rotateY(Math.PI / 2);
    vTailGeo.translate(-0.17, 0.72, 8.75);
    const finMat = hullMat.clone();
    finMat.map = createFinSkin(pbr.map, accentColor);
    const finUV = (geo: THREE.BufferGeometry,y: number,z: number) => {
      const {position,uv} = geo.attributes;
      for (let i=0;i<position.count;i++) {
        const u = (position.getZ(i)+z-6.35)/4.25;
        uv.setXY(i, position.getX(i)>0 ? 1-u : u, (position.getY(i)+y-0.55)/5.47);
      }
    };
    finUV(vTailGeo,0,0);
    const vTail = new THREE.Mesh(vTailGeo,finMat);
    this.exteriorGroup.add(vTail);

    // Hinged Rudder at trailing edge of vertical fin
    this.rudderPivot = new THREE.Group();
    this.rudderPivot.position.set(0, 3.15, 8.85);
    const rudderProfile = new THREE.Shape();
    rudderProfile.moveTo(0, -2.26);
    rudderProfile.lineTo(-0.65, -2.26);
    rudderProfile.quadraticCurveTo(-1.22, -2.24, -1.22, -1.6);
    rudderProfile.lineTo(-1.22, 1.48);
    rudderProfile.quadraticCurveTo(-1.22, 2.63, 0, 2.63);
    rudderProfile.closePath();
    const rudderGeo = new THREE.ExtrudeGeometry(rudderProfile, {
      depth: 0.12, bevelSize: 0.046, bevelThickness: 0.046,
    });
    rudderGeo.rotateY(Math.PI / 2);
    rudderGeo.translate(-0.06, 0, 0);
    finUV(rudderGeo,3.15,8.85);
    const rudderMesh = new THREE.Mesh(rudderGeo,finMat);
    this.rudderPivot.add(rudderMesh);
    this.exteriorGroup.add(this.rudderPivot);

    // Horizontal Stabilizer (mounted high on vertical tail — cruciform!)
    const tailPlan = new THREE.Shape();
    tailPlan.moveTo(0, 1.05);
    tailPlan.lineTo(3.88, 0.56);
    tailPlan.quadraticCurveTo(4.8, 0.45, 4.8, -0.72);
    tailPlan.lineTo(-4.8, -0.72);
    tailPlan.quadraticCurveTo(-4.8, 0.45, -3.88, 0.56);
    tailPlan.closePath();
    const tailGeo = new THREE.ExtrudeGeometry(tailPlan, {
      depth: 0.12, bevelSize: 0.062, bevelThickness: 0.062,
    });
    tailGeo.rotateX(-Math.PI / 2);
    tailGeo.translate(0, -0.06, 0);
    skinWing(tailGeo, 0, -1.38);
    const hTail = new THREE.Mesh(tailGeo, hullMat);
    hTail.position.set(0, 3.38, 7.55);
    this.exteriorGroup.add(hTail);

    // Hinged Elevator at trailing edge of horizontal stabilizer
    this.elevatorPivot = new THREE.Group();
    this.elevatorPivot.position.set(0, 3.38, 8.32);
    const elevatorMesh = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.16, 0.78), hullMat);
    elevatorMesh.position.set(0, 0, 0.39);
    this.elevatorPivot.add(elevatorMesh);
    this.exteriorGroup.add(this.elevatorPivot);

    // Aerial and fairings along the dorsal spine.
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.065, 1.15, 8), darkMetal);
    mast.position.set(0, 4.1, -1.72);
    this.exteriorGroup.add(mast);
    const rigging = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 4.64, -1.72), new THREE.Vector3(0, 5.64, 7.74),
      new THREE.Vector3(0, 2.05, 1.4), new THREE.Vector3(0, 5.04, 2.07),
    ]), new THREE.LineBasicMaterial({ color: 0x2e3336, transparent: true, opacity: 0.58 }));
    this.exteriorGroup.add(rigging);
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 1.31, 4, 8), accentMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(0, 5.76, 7.61);
    this.exteriorGroup.add(cap);
    const hinges = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.07, 0.35), darkMetal, 6);
    for (let i = 0; i < 6; i++) {
      hinges.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i < 3 ? -1 : 1) * (0.74 + (i % 3) * 1.61), 3.477, 8.33));
    }
    this.exteriorGroup.add(hinges);

    // =========================================================================
    // 8. ICONIC FRAMED WAIST BLISTER GUN BUBBLES + TWIN .50-CAL MGs & GUNNERS
    // =========================================================================
    for (const side of [-1, 1]) {
      const blisterGroup = new THREE.Group();
      blisterGroup.position.set(side * 1.44, 0.46, 2.75);

      const blister = new THREE.Mesh(new THREE.SphereGeometry(1.12, 18, 14), glassMat);
      blister.scale.set(0.72, 0.88, 1.48);
      blisterGroup.add(blister);

      // Curved metallic framing ribs on blister bubble (exact Image 1 & 2 detail!)
      const blisterRing = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.045, 8, 20), hullMat);
      blisterRing.rotation.y = Math.PI / 2;
      blisterRing.scale.set(1.44, 0.86, 1);
      blisterGroup.add(blisterRing);

      const blisterRib = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.032, 6, 16, Math.PI), hullMat);
      blisterRib.rotation.z = side * (-Math.PI / 2);
      blisterGroup.add(blisterRib);

      // Waist gunner silhouette inside blister
      const gunnerHead = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), crewSilhouetteMat);
      gunnerHead.position.set(-side * 0.15, 0.22, -0.18);
      blisterGroup.add(gunnerHead);

      const gunnerTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.52, 8), crewSilhouetteMat);
      gunnerTorso.position.set(-side * 0.15, -0.15, -0.18);
      blisterGroup.add(gunnerTorso);

      // Twin .50-cal MGs with cooling jackets protruding from blister
      for (const gz of [-0.14, 0.14]) {
        const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.72, 8), darkMetal);
        jacket.rotation.z = side * (Math.PI / 2 - 0.14);
        jacket.position.set(side * 0.65, 0.08, gz);
        blisterGroup.add(jacket);

        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.042, 1.65, 8), darkMetal);
        barrel.rotation.z = side * (Math.PI / 2 - 0.14);
        barrel.position.set(side * 1.15, 0.14, gz);
        blisterGroup.add(barrel);
      }

      this.exteriorGroup.add(blisterGroup);
    }
  }

  private buildRadialEngine(
    x: number,
    y: number,
    z: number,
    hullMat: THREE.Material,
    darkMat: THREE.Material,
    accentMat: THREE.Material,
    propBlurTex: THREE.CanvasTexture
  ): THREE.Group {
    const engineGroup = new THREE.Group();
    engineGroup.position.set(x, y, z);

    // Form the rolled seam in the nacelle itself. A separate dark torus
    // intersected the taper and broke into black dots at chase distance.
    const nacelle = new THREE.Mesh(this.shell([
      [-0.51,0.77],[-0.37,0.94],[0.01,0.96],[0.36,0.94],[0.52,0.94],
      [0.58,0.87],[1.12,0.84],[1.19,0.828],[1.24,0.838],[1.31,0.806],
      [1.85,0.71],[2.55,0.53],[3.13,0.28],[3.59,0.05]
    ]),hullMat);
    engineGroup.add(nacelle);

    // Sculpted NACA cowling lip + painted yellow/tan band (like Image 1!)
    const cowlingBand = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.88, 0.42, 28), accentMat);
    cowlingBand.rotation.x = Math.PI / 2;
    cowlingBand.position.z = -0.35;
    engineGroup.add(cowlingBand);

    const metal = new THREE.MeshStandardMaterial({color:0x707d86,roughness:0.52,metalness:0.38});
    const cowlingLip = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.09, 8, 28), metal);
    cowlingLip.position.z = -0.58;
    engineGroup.add(cowlingLip);

    // One instanced batch each for the cooling gills and cylinder bank.
    const gills = new THREE.InstancedMesh(new THREE.BoxGeometry(0.032,0.25,0.43),metal,20);
    const local = new THREE.Object3D();
    for (let i=0; i<20; i++) {
      const a = i * Math.PI / 10;
      local.position.set(Math.cos(a)*0.935,Math.sin(a)*0.935,0.47);
      local.rotation.set(0,0.14,a,'ZXY');
      local.updateMatrix();
      gills.setMatrixAt(i, local.matrix);
    }
    engineGroup.add(gills);
    const crankcase = new THREE.Mesh(this.shell([[-0.74,0.18],[-0.58,0.33],[-0.21,0.36]]),darkMat);
    engineGroup.add(crankcase);

    const cylinders = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12,0.15,0.5,12),metal,14);
    for(let i=0;i<14;i++) {
      const a = i*Math.PI/7;
      local.position.set(Math.cos(a)*0.52, Math.sin(a)*0.52, i%2 ? -0.49 : -0.19);
      local.rotation.set(0,0,a-Math.PI/2);
      local.updateMatrix();
      cylinders.setMatrixAt(i,local.matrix);
    }
    engineGroup.add(cylinders);

    // Oil cooler chin scoop beneath nacelle
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 1.35), darkMat);
    scoop.position.set(0, -0.86, 0.28);
    engineGroup.add(scoop);

    // Exhaust collector ring + glowing exhaust stack
    const exhaustMat = new THREE.MeshStandardMaterial({
      color: 0x3a2920,
      emissive: 0xff6b22,
      emissiveIntensity: 0.45,
      roughness: 0.58,
      metalness: 0.45,
    });
    this.exhaustMats.push(exhaustMat);

    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.95, 8), exhaustMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(Math.sign(x) * 0.76, -0.22, 0.58);
    engineGroup.add(exhaust);

    // Spinning 3-blade propeller + layered motion-blur disc
    const spinnerGroup = new THREE.Group();
    spinnerGroup.position.z = -0.82;

    const hub = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 12), darkMat);
    hub.rotation.x = -Math.PI / 2;
    spinnerGroup.add(hub);

    // The running prop is integrated over the shutter interval in the disc
    // texture. A solid full-span box here produced six strobing blades.
    const bladeRoots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.044,0.078,0.43,8),metal,3);
    // The shutter disc gives way to full blades only at windmilling speed.
    const blades = new THREE.InstancedMesh(new THREE.CylinderGeometry(.074,.13,1.41,8),darkMat,3);
    blades.visible = false;
    for (let i=0;i<3;i++) {
      const a = i * Math.PI*2/3;
      local.position.set(Math.cos(a)*0.29,Math.sin(a)*0.29,0);
      local.rotation.set(0,0,a-Math.PI/2);
      local.updateMatrix();
      bladeRoots.setMatrixAt(i,local.matrix);
      local.position.set(Math.cos(a)*1.15,Math.sin(a)*1.15,0);
      local.scale.set(1,1,.28);
      local.updateMatrix();
      blades.setMatrixAt(i,local.matrix);
      local.scale.setScalar(1);
    }
    spinnerGroup.add(bladeRoots, blades);

    // Layered radial motion-blur disc with yellow tip ring!
    const blurMat = new THREE.MeshBasicMaterial({
      map: propBlurTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      opacity: 0.88,
    });
    const blurDisc = new THREE.Mesh(new THREE.PlaneGeometry(3.78, 3.78), blurMat);
    blurDisc.position.z = -0.02;
    spinnerGroup.add(blurDisc);

    engineGroup.add(spinnerGroup);
    engineGroup.userData.spinner = spinnerGroup;
    engineGroup.userData.blades = blades;
    engineGroup.userData.disc = blurDisc;
    return engineGroup;
  }

  private buildDetailedFpvCockpit(): void {
    // Authentic WWII Olive-Drab riveted canopy interior matched directly to 1_mayday_pacific_fpv.jpg!
    const framePBR = createCockpitFramePBRMaps();
    // Bake the warm cabin fill into the trim. Toggling a point light here
    // changes the shader program of every lit object in the Pacific scene.
    const oliveFrame = new THREE.MeshStandardMaterial({
      map: framePBR.map,
      color: 0xffe2b0,
      emissive: 0x211c14,
      bumpMap: framePBR.bumpMap,
      bumpScale: 0.045,
      roughnessMap: framePBR.roughnessMap,
      roughness: 0.78,
      metalness: 0.42,
    });
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0x37362f,
      emissive: 0x19150e,
      roughness: 0.74,
      metalness: 0.32,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc29848,
      emissive: 0x231807,
      roughness: 0.32,
      metalness: 0.84,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x87817a,
      roughness: 0.36,
      metalness: 0.86,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x43362a,
      roughness: 0.86,
      metalness: 0.08,
    });
    const rivetMat = new THREE.MeshStandardMaterial({
      color: 0xaba18c,
      roughness: 0.38,
      metalness: 0.72,
    });
    const frameRivets: THREE.Matrix4[] = [];
    function addRivet(x:number, y:number, z:number, radius:number) {
      frameRivets.push(new THREE.Matrix4().makeScale(radius,radius,radius).setPosition(x,y,z));
    }

    // 1. Sealed lower side coamings, window sills & cockpit floor (zero ocean gaps!)
    for (const s of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 2.55), oliveFrame);
      sideWall.position.set(s * 1.24, 0.85, -4.65);
      this.cockpitGroup.add(sideWall);

      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.085, 2.45), oliveFrame);
      sill.position.set(s * 1.14, 1.41, -4.65);
      this.cockpitGroup.add(sill);

      // Raised 3D rivets along side window sills (signature Image-3 close-up detail!)
      for (let rz = -5.35; rz <= -3.95; rz += 0.14) {
        addRivet(s * 1.07, 1.455, rz, 0.011);
      }
    }

    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.14, 2.7), dashMat);
    floorDeck.position.set(0, 0.58, -4.85);
    this.cockpitGroup.add(floorDeck);

    // Subtle bow nose deck visible right outside the lower windshield center (like Image 3!)
    const outerBowCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.39, 1.8, 20),
      oliveFrame
    );
    outerBowCap.rotation.x = Math.PI / 2;
    outerBowCap.position.set(0, 1.26, -6.25);
    this.cockpitGroup.add(outerBowCap);

    // 2. Curved Matte-Black WWII Dashboard + Padded Glareshield + Whiskey Compass
    const hoodProfile = new THREE.Shape();
    hoodProfile.moveTo(-1.16, 0.66);
    hoodProfile.lineTo(-1.16, 1.13);
    hoodProfile.bezierCurveTo(-1.1, 1.45, -0.78, 1.60, 0, 1.60);
    hoodProfile.bezierCurveTo(0.78, 1.60, 1.1, 1.45, 1.16, 1.13);
    hoodProfile.lineTo(1.16, 0.66);
    hoodProfile.closePath();
    const dashBody = new THREE.Mesh(new THREE.ExtrudeGeometry(hoodProfile, {
      depth: 0.64, bevelSize: 0.016, bevelThickness: 0.022, bevelSegments: 3,
    }), dashMat);
    dashBody.position.z = -5.83;
    this.cockpitGroup.add(dashBody);
    const hoodArc = new THREE.CatmullRomCurve3(hoodProfile.getPoints(24).slice(1,-2)
      .map(v => new THREE.Vector3(v.x, v.y, -5.12)));
    const piping = new THREE.Mesh(new THREE.TubeGeometry(hoodArc, 50, 0.035, 10, false), leatherMat);
    this.cockpitGroup.add(piping);
    const seam = new THREE.Mesh(new THREE.TubeGeometry(hoodArc, 50, 0.003, 6, false), brassMat);
    seam.position.z = 0.035;
    this.cockpitGroup.add(seam);

    // Mounted Whiskey Magnetic Compass Housing on top of glareshield (like Image 3!)
    const compassGroup = new THREE.Group();
    compassGroup.position.set(0.01, 1.674, -5.07);
    const compassBox = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.105, 0.10), dashMat);
    compassGroup.add(compassBox);
    const compassFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.036, 16),
      new THREE.MeshBasicMaterial({ color: 0x1e2c26 })
    );
    compassFace.position.z = 0.052;
    compassGroup.add(compassFace);
    const compassLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.008, 0.005),
      new THREE.MeshBasicMaterial({ color: 0xffe26a })
    );
    compassLine.position.z = 0.054;
    compassGroup.add(compassLine);
    const compassRing = new THREE.Mesh(new THREE.TorusGeometry(0.041,0.004,8,32), brassMat);
    compassRing.position.z = 0.052;
    compassGroup.add(compassRing);
    this.cockpitGroup.add(compassGroup);

    // 3. 1024x512 Live 12-Dial + Real-Blip Green Marine Radar CRT Instrument Panel!
    // Keep the backlit scale markings and silver toggles distinct from the
    // dark panel, including in the low-resolution cockpit view.
    const instMat = new THREE.MeshBasicMaterial({
      map: this.cockpitInstruments.texture, toneMapped: false,
      color: new THREE.Color(1.15, 1.15, 1.15),
    });
    const instPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.51, 0.59), instMat);
    instPlane.position.set(-0.02, 1.205, -5.108);
    instPlane.rotation.x = -0.09;
    this.cockpitGroup.add(instPlane);

    // The instrument canvas is wider than its source aspect. Map the raised
    // metal bezels and fasteners in the same pixel coordinates as each dial.
    const dialLayout = [
      [106,144,68], [276,148,78], [446,144,68], [106,304,62], [276,308,66],
      [446,304,62], [140,432,46], [276,432,46], [666,206,86], [854,118,62],
      [952,218,54], [834,258,52], [894,392,56],
    ];
    const rims = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.045, 8, 48), steelMat, dialLayout.length);
    const bolts = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0042, 8, 6), rivetMat, dialLayout.length * 4);
    const sx = 1.51 / 1024, sy = 0.59 / 512;
    dialLayout.forEach(([cx, cy, r], i) => {
      const x = (cx - 512) * sx, y = (256 - cy) * sy;
      rims.setMatrixAt(i, new THREE.Matrix4().makeScale((r + 2) * sx, (r + 2) * sy, 0.1).setPosition(x, y, 0.004));
      for (let j = 0; j < 4; j++) {
        const dx = j % 2 ? 1 : -1;
        const dy = j < 2 ? 1 : -1;
        bolts.setMatrixAt(4*i+j, new THREE.Matrix4().makeTranslation(x + dx*r*sx*0.84, y + dy*r*sy*0.84, 0.005));
      }
    });
    instPlane.add(rims, bolts);

    // Reinforcing strips on the mullions and the cockpit roof stringers
    // give the canopy thickness at the edges of the pilot's view.
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.48,0.058,0.085), oliveFrame);
      rail.position.set(side*1.27,2.078,-4.74);
      rail.rotation.y = -side*0.68;
      this.cockpitGroup.add(rail);
      const inset = new THREE.Mesh(new THREE.BoxGeometry(1.48,0.012,0.089), steelMat);
      inset.position.y = -0.019;
      rail.add(inset);
    }

    // 4. Iconic Curved Olive-Drab Riveted Arched Greenhouse Canopy (Image 3!)
    const mainArch = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.056, 10, 28, Math.PI), oliveFrame);
    mainArch.position.set(0, 1.24, -5.14);
    this.cockpitGroup.add(mainArch);

    // Raised 3D rivet beads along the main canopy arch
    for (let i = 2; i <= 22; i++) {
      const a = (i / 24) * Math.PI;
      addRivet(Math.cos(a) * 1.13, 1.24 + Math.sin(a) * 1.13, -5.09, 0.012);
    }

    // Center & angled side windshield mullions (trimmed cleanly inside the outer canopy arch!)
    const mullions: Array<[number, number, number, number, number, number, number]> = [
      [0.01, 1.98, -5.22, 0.14, 0, 0, 0.80],       // center V-windshield post
      [-0.76, 1.88, -5.18, 0.12, 0, -0.34, 0.72],  // left A-pillar
      [0.76, 1.88, -5.18, 0.12, 0, 0.34, 0.72],    // right A-pillar
      [-1.12, 1.84, -4.55, 0, 0, -0.16, 0.68],     // left side frame post
      [1.12, 1.84, -4.55, 0, 0, 0.16, 0.68],       // right side frame post
    ];
    for (const [x, y, z, rx, ry, rz, h] of mullions) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.055, h, 0.064), oliveFrame);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      this.cockpitGroup.add(m);
      const channel = new THREE.Mesh(new THREE.BoxGeometry(0.024,h,0.012), steelMat);
      channel.position.z = 0.033;
      m.add(channel);
      const bolts = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0075,6,6), rivetMat, 7);
      for (let i=0; i<7; i++) bolts.setMatrixAt(i,new THREE.Matrix4().makeTranslation(0,(i-3)*h/7,0.04));
      m.add(bolts);
    }

    // Horizontal upper-windshield eyebrow crossbar (fitted cleanly between the A-pillars!)
    const eyebrowBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.045, 0.055), oliveFrame);
    eyebrowBar.position.set(0, 2.04, -5.20);
    this.cockpitGroup.add(eyebrowBar);

    for (let rx = -0.72; rx <= 0.72; rx += 0.16) {
      addRivet(rx, 2.04, -5.165, 0.011);
    }
    const rivets = new THREE.InstancedMesh(new THREE.SphereGeometry(1,6,6), rivetMat, frameRivets.length);
    frameRivets.forEach((matrix,i) => rivets.setMatrixAt(i,matrix));
    this.cockpitGroup.add(rivets);

    // 5. Animated WWII Open-Top / U-Shaped Pilot Control Yoke (Lower-Left, like Image 3!)
    this.fpvYokeColumn = new THREE.Group();
    // Hinge the column at the deck. Keep the grips to port of the panel
    // so even the forward stop leaves the turn and heading scales readable.
    this.fpvYokeColumn.position.set(-0.81, 0.65, -4.86);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.60, 10), dashMat);
    col.position.y = 0.30;
    this.fpvYokeColumn.add(col);

    this.fpvYokeWheel = new THREE.Group();
    this.fpvYokeWheel.position.y = 0.60;
    this.fpvYokeWheel.scale.setScalar(.80);
    // Twin posts, diagonal braces, ribbed leather grips and machined hub.
    const spokeGeo = new THREE.CylinderGeometry(0.013,0.018,0.174,12);
    const cuffGeo = new THREE.TorusGeometry(0.022,0.0023,5,16);
    const grips = new THREE.InstancedMesh(cuffGeo, leatherMat, 24);
    this.fpvYokeWheel.add(grips);
    for (const side of [-1,1]) {
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.022,0.167,5,14), leatherMat);
      grip.position.set(side*0.154,0,0.006);
      this.fpvYokeWheel.add(grip);
      for (let i=0;i<12;i++) {
        const matrix = new THREE.Matrix4().makeRotationX(Math.PI/2);
        matrix.setPosition(side*0.154,(i-5.5)*0.012,0.006);
        grips.setMatrixAt(i+(side===1?12:0),matrix);
      }
      for (const sign of [-1,1]) {
        const brace = new THREE.Mesh(spokeGeo,steelMat);
        brace.position.set(side*0.078,sign*0.04,0);
        brace.rotation.z = -side*sign*1.09;
        this.fpvYokeWheel.add(brace);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.024,0.024,0.022,16),steelMat);
        cap.position.set(side*0.154,sign*0.086,0.006);
        this.fpvYokeWheel.add(cap);
      }
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.046,0.051,0.072,24),steelMat);
    hub.rotation.x = Math.PI/2;
    const hubRing = new THREE.Mesh(new THREE.TorusGeometry(0.037,0.004,8,24),brassMat);
    hubRing.position.z = 0.038;
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.017,0.019,0.015,6),rivetMat);
    spindle.rotation.x = Math.PI/2;
    spindle.position.z = 0.039;
    this.fpvYokeWheel.add(hub, hubRing, spindle);

    this.fpvYokeColumn.add(this.fpvYokeWheel);
    this.cockpitGroup.add(this.fpvYokeColumn);

    // 6. Center-Console Multi-Lever Metal Throttle / Prop / Mixture Quadrant (clear of the radar CRT!)
    const quadrantGroup = new THREE.Group();
    // Bring the quadrant aft and down. From the Catalina eye at 1.78 m the
    // full-forward handles now project below both switch banks and the VSI.
    quadrantGroup.position.set(0.015, 0.80, -4.73);

    // Shorten only the pedestal, keeping it seated on the 0.65 m deck.
    const qBase = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.28), dashMat);
    qBase.position.set(.03,-.03,0);
    quadrantGroup.add(qBase);

    // Serrated metallic quadrant arc side plates
    const plates = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(.11,.11,.01,16,1,false,0,Math.PI),steelMat,5);
    const mount = new THREE.Matrix4().makeRotationZ(Math.PI/2);
    [-.127,-.031,.055,.137,.186].forEach((x,i)=>plates.setMatrixAt(i,mount.setPosition(x,.09,0)));
    quadrantGroup.add(plates);

    const knobConfigs: Array<{ x: number; color: number; isThrottle: boolean; isProp: boolean }> = [
      { x: -0.095, color: 0x1b1f22, isThrottle: true, isProp: false },
      { x: -0.055, color: 0x1b1f22, isThrottle: true, isProp: false },
      { x: -0.005, color: 0x41546a, isThrottle: false, isProp: true },
      { x: 0.035, color: 0x41546a, isThrottle: false, isProp: true },
      { x: 0.080, color: 0x87372b, isThrottle: false, isProp: false },
      { x: 0.112, color: 0x87372b, isThrottle: false, isProp: false },
    ];
    for (const cfg of knobConfigs) {
      const leverPivot = new THREE.Group();
      leverPivot.position.set(cfg.x, 0.09, 0);

      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.19, 8), steelMat);
      stalk.position.y = 0.095;
      leverPivot.add(stalk);

      const knobMat = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.35, metalness: 0.28 });
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.032, 10), knobMat);
      knob.rotation.z = Math.PI / 2;
      knob.position.y = 0.195;
      leverPivot.add(knob);

      quadrantGroup.add(leverPivot);
      if (cfg.isThrottle) this.fpvThrottleLevers.push(leverPivot);
      else if (cfg.isProp) this.fpvPropLevers.push(leverPivot);
      else leverPivot.rotation.x = -0.35; // mixture rich forward
    }

    // A flattened amber paddle distinguishes flap travel from the paired
    // round engine controls. Drive it from actual extension, including transit.
    this.fpvFlapLever = new THREE.Group();
    this.fpvFlapLever.position.set(.162,.09,0);
    const flapArm = new THREE.Mesh(new THREE.BoxGeometry(.009,.22,.012),steelMat);
    flapArm.position.y=.11;
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(.047,.028,.058),
      new THREE.MeshStandardMaterial({color:0xffb52d,emissive:0x502200,roughness:.5}));
    paddle.position.y=.22;
    this.fpvFlapLever.add(flapArm,paddle);
    quadrantGroup.add(this.fpvFlapLever);
    this.cockpitGroup.add(quadrantGroup);

    // Thin hardware still receives canopy shadows. Let the supporting panel,
    // grips and window frames cast them without the sub-centimetre relief.
    this.cockpitGroup.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = obj.material !== rivetMat && obj !== rims && obj !== grips;
        obj.receiveShadow = true;
      }
    });
  }

  private buildWinchBeam(scene: THREE.Scene): void {
    const geom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const mat = new THREE.LineBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.95 });
    this.winchLine = new THREE.Line(geom, mat);
    this.winchLine.visible = false;
    scene.add(this.winchLine);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cockpitGroup.visible = mode === 'fpv';
    // Hide exterior fuselage shell in FPV so it NEVER clips through dials/yoke, while parasol wings & props stay visible!
    this.fuselageOnlyGroup.visible = mode === 'chase';
    this.exteriorGroup.visible = true;
  }

  public getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 0, -1).applyQuaternion(this.root.quaternion).normalize();
  }

  public getRightVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(1, 0, 0).applyQuaternion(this.root.quaternion).normalize();
  }

  public getUpVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 1, 0).applyQuaternion(this.root.quaternion).normalize();
  }

  public setWinchTarget(target: THREE.Vector3 | null, colorHex = 0xffe066): void {
    if (!target) {
      this.winchLine.visible = false;
      return;
    }
    this.winchLine.visible = true;
    (this.winchLine.material as THREE.LineBasicMaterial).color.setHex(colorHex);
    const posAttr = this.winchLine.geometry.attributes.position as THREE.BufferAttribute;
    posAttr.setXYZ(0, this.position.x, this.position.y - 1.2, this.position.z);
    posAttr.setXYZ(1, target.x, target.y, target.z);
    posAttr.needsUpdate = true;
  }

  /**
   * Primary AAA sync method driven by 6-DOF quaternion FlightDynamics from GameEngine.ts.
   * Animates propellers, exhaust glow, control surfaces (ailerons, flaps, elevator, rudder),
   * FPV yoke/throttles, 1024x512 live 12-dial + radar CRT, high-G wingtip vortices & water spray!
   */
  public syncFromFlight(
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    vel: THREE.Vector3,
    throttle: number,
    engineHeat: number,
    telemetry: FlightTelemetry,
    dt: number,
    waveHeight: number,
    radarBlips: CockpitRadarBlip[] = []
  ): void {
    this.position.copy(pos);
    this.velocity.copy(vel);
    this.root.position.copy(pos);
    this.root.quaternion.copy(quat);

    this.eulerTmp.setFromQuaternion(quat, 'YXZ');
    this.pitch = this.eulerTmp.x;
    this.yaw = this.eulerTmp.y;
    this.roll = -this.eulerTmp.z;

    this.speed = telemetry.airspeedMs;
    this.verticalSpeed = telemetry.verticalSpeedMs;
    this.aoaDeg = telemetry.aoaDeg;
    this.throttle = throttle;
    this.engineHeat = engineHeat;
    this.isOnWater = telemetry.isOnWater;
    this.isStalling = telemetry.isStalling;

    // 1. Spin twin propellers & modulate exhaust collector glow
    const rpmScale = 22 + throttle * 44;
    const windmill = Math.min(7, this.speed * .08);
    const glow = 0.22 + throttle * 0.42 + engineHeat * 0.65;
    for (let i=0;i<2;i++) {
      const power = 1 - THREE.MathUtils.clamp(i ? this.rightEngineDamage : this.leftEngineDamage,0,100) * .01;
      const prop = (i ? this.propRight : this.propLeft).userData;
      prop.spinner.rotation.z += (i ? -dt : dt) * (windmill + (rpmScale - windmill) * power);
      prop.blades.visible = power === 0;
      prop.disc.visible = power > 0;
      prop.disc.material.opacity = .88 * Math.sqrt(power);
      this.exhaustMats[i].emissiveIntensity = glow * power;
    }

    // 2. Deflect exterior aerodynamic control surfaces live from FlightTelemetry!
    const aileronRad = THREE.MathUtils.clamp(telemetry.aileronDeflection, -1, 1) * 0.42;
    this.leftAileron.rotation.x = aileronRad;
    this.rightAileron.rotation.x = -aileronRad;

    const flapRad = THREE.MathUtils.clamp(telemetry.flaps, 0, 1) * 0.68;
    this.leftFlap.rotation.x = flapRad;
    this.rightFlap.rotation.x = flapRad;

    const elevRad = THREE.MathUtils.clamp(telemetry.elevatorDeflection, -1, 1) * 0.44;
    this.elevatorPivot.rotation.x = -elevRad;

    const rudRad = THREE.MathUtils.clamp(telemetry.rudderDeflection, -1, 1) * 0.46;
    this.rudderPivot.rotation.y = -rudRad;

    // 3. Animate FPV cockpit yoke & multi-lever throttle/prop quadrant
    this.fpvYokeWheel.rotation.z = -THREE.MathUtils.clamp(telemetry.aileronDeflection, -1, 1) * 0.78;
    this.fpvYokeColumn.rotation.x = THREE.MathUtils.clamp(telemetry.elevatorDeflection, -1, 1) * .16;
    this.fpvFlapLever.rotation.x = -.36 + THREE.MathUtils.clamp(telemetry.flaps,0,1) * .64;

    const thrAngle = 0.52 - throttle * 1.05; // forward = high throttle
    for (const lever of this.fpvThrottleLevers) {
      lever.rotation.x = thrAngle;
    }
    for (const lever of this.fpvPropLevers) {
      lever.rotation.x = 0.25 - throttle * 0.65;
    }

    // 4. Refresh 1024x512 live 12-dial + green phosphor Marine Radar CRT
    this.instrumentUpdateTimer += dt;
    if (this.cockpitGroup.visible && this.instrumentUpdateTimer >= 0.045) {
      const elapsed = this.instrumentUpdateTimer;
      this.instrumentUpdateTimer = 0;
      this.cockpitInstruments.update(telemetry, throttle, engineHeat, radarBlips, elapsed);
    }

    // 5. Lush V-wake water spray plumes & high-G wingtip condensation trails
    this.updateEffects(dt, waveHeight, telemetry.gForce, telemetry.isPlaning);
  }

  /**
   * Backwards-compatible fallback update method if called directly without FlightDynamics.
   */
  public update(
    dt: number,
    input: PilotInput,
    stats: AircraftStats,
    waveHeightAtShip: number,
    islandHeightAtShip: number,
    windVector: THREE.Vector3
  ): void {
    if (input.useAbsoluteThrottle) {
      this.throttle = Math.max(0.08, Math.min(1, input.throttle));
    } else {
      this.throttle = Math.max(0.08, Math.min(1, this.throttle + input.throttleDelta * dt * 0.65));
    }

    const airspeedAuthority = THREE.MathUtils.clamp(this.speed / 28, 0.38, 1.15);
    const targetRollRate = input.roll * stats.turnRate * 1.65 * airspeedAuthority;
    this.rollRateState = THREE.MathUtils.lerp(this.rollRateState, targetRollRate, Math.min(1, dt * 6.5));
    this.roll = THREE.MathUtils.clamp(this.roll + this.rollRateState * dt, -1.08, 1.08);
    if (Math.abs(input.roll) < 0.05) {
      this.roll = THREE.MathUtils.lerp(this.roll, 0, Math.min(1, dt * 1.15));
    }

    const targetPitchRate = input.pitch * stats.pitchRate * 1.25 * airspeedAuthority;
    this.pitchRateState = THREE.MathUtils.lerp(this.pitchRateState, targetPitchRate, Math.min(1, dt * 6.2));
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchRateState * dt, -0.68, 0.72);
    if (Math.abs(input.pitch) < 0.05) {
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0, Math.min(1, dt * 0.75));
    }

    const gravity = 9.81;
    const bankTurnRate = -(gravity * Math.tan(THREE.MathUtils.clamp(this.roll, -0.95, 0.95))) / Math.max(24, this.speed);
    const rudderRate = -input.yaw * stats.turnRate * 0.72;
    this.yawRateState = THREE.MathUtils.lerp(this.yawRateState, bankTurnRate * 2.1 + rudderRate, Math.min(1, dt * 5.0));
    this.yaw += this.yawRateState * dt;

    const maxThrustAccel = 22.0 * (stats.maxSpeed / 68);
    const thrustAccel = this.throttle * maxThrustAccel;
    const bankInducedDrag = Math.sin(this.roll) * Math.sin(this.roll) * 4.8;
    const parasiticDrag = ((this.speed * this.speed) / (stats.maxSpeed * stats.maxSpeed)) * (maxThrustAccel * 0.94);
    const gravityAlongPath = -Math.sin(this.pitch) * gravity * 1.35;
    this.speed = THREE.MathUtils.clamp(
      this.speed + (thrustAccel - parasiticDrag - bankInducedDrag + gravityAlongPath) * dt,
      10,
      stats.maxSpeed * 1.28
    );

    const stallSpeed = 23.5;
    this.isStalling = !this.isOnWater && this.speed < stallSpeed;
    const stallSink = this.isStalling ? ((stallSpeed - this.speed) / stallSpeed) * 16 : 0;

    this.engineHeat =
      this.throttle > 0.88
        ? Math.min(1, this.engineHeat + dt * 0.13)
        : Math.max(0, this.engineHeat - dt * 0.22);

    this.syncTransform();
    const forward = this.getForwardVector();
    this.velocity.copy(forward).multiplyScalar(this.speed);
    this.velocity.x += windVector.x * 0.35;
    this.velocity.z += windVector.z * 0.35;
    this.velocity.y -= stallSink;
    this.verticalSpeed = this.velocity.y;
    this.position.addScaledVector(this.velocity, dt);

    const waterLineY = waveHeightAtShip + 2.15;
    if (this.position.y <= waterLineY) {
      this.position.y = waterLineY;
      this.isOnWater = true;
      this.roll = THREE.MathUtils.lerp(this.roll, 0, Math.min(1, dt * 6));
    } else {
      this.isOnWater = this.position.y < waveHeightAtShip + 5.8;
    }
    if (islandHeightAtShip > 0 && this.position.y < islandHeightAtShip + 7.5) {
      this.position.y = islandHeightAtShip + 7.5;
      this.pitch = Math.max(this.pitch, 0.22);
    }

    this.syncTransform();
    const headingDeg = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const gForce = Math.min(4.2, 1 / Math.max(0.25, Math.cos(this.roll)) + Math.abs(this.pitchRateState) * 1.2);
    const telemetry: FlightTelemetry = {
      airspeedMs: this.speed,
      airspeedKnots: this.speed * 1.94384,
      verticalSpeedMs: this.verticalSpeed,
      altitudeMeters: Math.max(0, this.position.y - waterLineY),
      aoaDeg: this.aoaDeg,
      sideslipDeg: -input.yaw * 6,
      gForce,
      bankDeg: THREE.MathUtils.radToDeg(this.roll),
      pitchDeg: THREE.MathUtils.radToDeg(this.pitch),
      headingDeg,
      flaps: input.flaps ?? 0,
      trimPitch: input.trimPitch ?? 0,
      isStalling: this.isStalling,
      stallMargin: THREE.MathUtils.clamp((this.speed - stallSpeed) / 25, 0, 1),
      isOnWater: this.isOnWater,
      isPlaning: this.isOnWater && this.speed > 20,
      isInverted: false,
      aileronDeflection: input.roll,
      elevatorDeflection: input.pitch,
      rudderDeflection: input.yaw,
    };

    this.syncFromFlight(
      this.position,
      this.root.quaternion,
      this.velocity,
      this.throttle,
      this.engineHeat,
      telemetry,
      dt,
      waveHeightAtShip,
      []
    );
  }

  private updateEffects(dt: number, waveHeight: number, gForce: number, isPlaning: boolean): void {
    const right = this.getRightVector();
    const fwd = this.getForwardVector();
    const up = this.getUpVector();

    // 1. Lush Dual V-Wake Water Spray Plumes when skimming/planing on waves
    if (this.isOnWater) {
      this.sprayTimer += dt;
      const interval = isPlaning ? 0.022 : 0.036;
      if (this.sprayTimer >= interval) {
        this.sprayTimer = 0;
        for (const side of [-1, 1]) {
          const mat = new THREE.SpriteMaterial({
            map: this.sprayTex,
            transparent: true,
            opacity: 0.84,
            depthWrite: false,
          });
          const sp = new THREE.Sprite(mat);
          sp.position
            .copy(this.position)
            .addScaledVector(right, side * 2.15)
            .addScaledVector(fwd, -1.8);
          sp.position.y = waveHeight + 0.95;
          const startScale = isPlaning ? 2.8 : 2.1;
          sp.scale.set(startScale, startScale, 1);
          this.scene.add(sp);

          const outward = 6.5 + this.speed * 0.16;
          this.particles.push({
            sprite: sp,
            vel: new THREE.Vector3(
              right.x * side * outward + (Math.random() - 0.5) * 3.2,
              4.6 + Math.random() * 4.8 + (isPlaning ? 2.0 : 0),
              right.z * side * outward + (Math.random() - 0.5) * 3.2
            ),
            life: 0.78,
            maxLife: 0.78,
            startScale,
            endScale: isPlaning ? 9.2 : 6.8,
            gravity: 11.5,
            baseOpacity: 0.76,
          });
        }
      }
    }

    // 2. Wingtip Condensation Trails / Vortex Wisps during high-G banking turns (gForce > 1.7)
    if (!this.isOnWater && gForce > 1.7 && this.speed > 26) {
      this.vortexTimer += dt;
      if (this.vortexTimer >= 0.024) {
        this.vortexTimer = 0;
        const intensity = THREE.MathUtils.clamp((gForce - 1.7) / 1.4, 0.25, 1.0);
        for (const side of [-1, 1]) {
          const mat = new THREE.SpriteMaterial({
            map: this.vortexTex,
            transparent: true,
            opacity: 0.42 * intensity,
            depthWrite: false,
          });
          const sp = new THREE.Sprite(mat);
          sp.position
            .copy(this.position)
            .addScaledVector(right, side * 13.15)
            .addScaledVector(up, 3.34)
            .addScaledVector(fwd, 0.8);
          sp.scale.set(1.2, 1.2, 1);
          this.scene.add(sp);

          this.particles.push({
            sprite: sp,
            vel: new THREE.Vector3(
              (Math.random() - 0.5) * 1.4,
              (Math.random() - 0.5) * 1.2,
              (Math.random() - 0.5) * 1.4
            ),
            life: 0.52,
            maxLife: 0.52,
            startScale: 1.1,
            endScale: 4.4,
            gravity: 0,
            baseOpacity: 0.42 * intensity,
          });
        }
      }
    }

    // Step & clean up active particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.sprite);
        (p.sprite.material as THREE.SpriteMaterial).dispose();
        this.particles.splice(i, 1);
      } else {
        p.sprite.position.addScaledVector(p.vel, dt);
        p.vel.y -= p.gravity * dt;
        const t = 1 - p.life / p.maxLife;
        const s = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
        p.sprite.scale.set(s, s, 1);
        (p.sprite.material as THREE.SpriteMaterial).opacity = (p.life / p.maxLife) * p.baseOpacity;
      }
    }
  }

  private syncTransform(): void {
    this.root.position.copy(this.position);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.set(this.pitch, this.yaw, -this.roll);
  }
}
