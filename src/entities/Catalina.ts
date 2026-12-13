import * as THREE from 'three';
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

  constructor(scene: THREE.Scene, loadout: LoadoutConfig, stats: AircraftStats) {
    this.scene = scene;
    this.maxHull = stats.maxHull;
    this.hull = stats.maxHull;
    this.sprayTex = createSoftParticleTexture('rgba(240,252,255,0.92)', 'rgba(182,235,248,0.46)');
    this.vortexTex = createSoftParticleTexture('rgba(248,252,255,0.58)', 'rgba(220,238,248,0.22)');

    this.buildHeroExterior(loadout);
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
    this.cockpitGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    this.syncTransform();
    scene.add(this.root);
  }

  private buildHeroExterior(loadout: LoadoutConfig): void {
    const pbr = createCatalinaPBRMaps(loadout.airframe);
    const roundelTex = createRoundelTexture();
    const propBlurTex = createPropBlurTexture();

    const accentColor =
      loadout.airframe === 'gunship' ? 0xb53c2e : loadout.airframe === 'scout' ? 0xf2b705 : 0xe8a838;

    const hullMat = new THREE.MeshStandardMaterial({
      map: pbr.map,
      bumpMap: pbr.bumpMap,
      bumpScale: 0.09,
      roughnessMap: pbr.roughnessMap,
      roughness: 0.86,
      metalness: 0.54,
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
    const airfoil = new THREE.Shape();
    airfoil.moveTo(-2.1, 0);
    airfoil.quadraticCurveTo(-1.35, 0.46, 0.15, 0.30);
    airfoil.quadraticCurveTo(1.15, 0.16, 1.55, 0.04); // leaves trailing edge space for hinged flaps/ailerons
    airfoil.lineTo(1.55, -0.06);
    airfoil.quadraticCurveTo(0.25, -0.14, -2.1, 0);

    const centerWingGeo = new THREE.ExtrudeGeometry(airfoil, {
      depth: 13.6,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.06,
      bevelThickness: 0.12,
    });
    centerWingGeo.rotateY(Math.PI / 2);
    centerWingGeo.translate(-6.8, 3.34, -1.1);
    const centerWing = new THREE.Mesh(centerWingGeo, hullMat);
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
        posAttr.setZ(i, posAttr.getZ(i) * chordScale);
        posAttr.setY(i, posAttr.getY(i) * thickScale);
      }
      outerWingGeo.computeVertexNormals();
      const outerWing = new THREE.Mesh(outerWingGeo, hullMat);
      outerWing.position.set(side === 1 ? 6.75 : -13.15, 3.34, -1.1);
      this.exteriorGroup.add(outerWing);
    }

    // Hinged Trailing-Edge Flaps (inboard, deflect downward with telemetry.flaps)
    const flapGeo = new THREE.BoxGeometry(3.8, 0.14, 0.72);
    flapGeo.translate(0, 0, 0.36); // hinge at leading edge of flap

    this.leftFlap = new THREE.Group();
    this.leftFlap.position.set(-4.3, 3.32, 0.46);
    this.leftFlap.add(new THREE.Mesh(flapGeo, hullMat));
    this.exteriorGroup.add(this.leftFlap);

    this.rightFlap = new THREE.Group();
    this.rightFlap.position.set(4.3, 3.32, 0.46);
    this.rightFlap.add(new THREE.Mesh(flapGeo, hullMat));
    this.exteriorGroup.add(this.rightFlap);

    // Hinged Outer Ailerons (deflect oppositely with telemetry.aileronDeflection)
    const aileronGeo = new THREE.BoxGeometry(5.2, 0.13, 0.62);
    aileronGeo.translate(0, 0, 0.31);

    this.leftAileron = new THREE.Group();
    this.leftAileron.position.set(-9.8, 3.32, 0.38);
    this.leftAileron.add(new THREE.Mesh(aileronGeo, hullMat));
    this.exteriorGroup.add(this.leftAileron);

    this.rightAileron = new THREE.Group();
    this.rightAileron.position.set(9.8, 3.32, 0.38);
    this.rightAileron.add(new THREE.Mesh(aileronGeo, hullMat));
    this.exteriorGroup.add(this.rightAileron);

    // Dedicated dark carbon exhaust soot fanning across top of wing behind BOTH engines!
    const sootTex = createSoftParticleTexture('rgba(16,14,12,0.72)', 'rgba(26,22,18,0.28)');
    const sootMat = new THREE.MeshBasicMaterial({
      map: sootTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    for (const side of [-1, 1]) {
      const sootDecal = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.4), sootMat);
      sootDecal.rotation.x = -Math.PI / 2;
      sootDecal.position.set(side * 3.9, 3.79, -0.55);
      this.exteriorGroup.add(sootDecal);
    }

    // US Navy Star-and-Bar Roundels, Wingtip Floats, Bracing Struts & Nav Lights
    const roundelMat = new THREE.MeshBasicMaterial({
      map: roundelTex,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    for (const side of [-1, 1]) {
      const wingRoundel = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 3.3), roundelMat);
      wingRoundel.rotation.x = -Math.PI / 2;
      wingRoundel.position.set(side * 9.2, 3.74, -1.1);
      this.exteriorGroup.add(wingRoundel);

      const sideRoundel = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 2.15), roundelMat);
      sideRoundel.rotation.y = side * (Math.PI / 2);
      sideRoundel.position.set(side * 1.49, 0.44, 0.55);
      this.fuselageOnlyGroup.add(sideRoundel);

      // Streamlined retractable-style wingtip float pods (matching gameplay & concept!)
      const pontoonGeo = new THREE.CapsuleGeometry(0.36, 2.75, 8, 12);
      pontoonGeo.rotateX(Math.PI / 2);
      const pontoon = new THREE.Mesh(pontoonGeo, bellyMat);
      pontoon.position.set(side * 13.15, 3.16, -1.1);
      this.exteriorGroup.add(pontoon);

      // High-visibility wingtip band
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.34, 3.15), accentMat);
      band.position.set(side * 12.1, 3.35, -1.1);
      this.exteriorGroup.add(band);

      // Twin diagonal wing support struts (iconic PBY V-struts)
      for (const zOff of [-2.15, -0.05]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 5.4, 8), darkMetal);
        strut.position.set(side * 3.45, 1.88, zOff);
        strut.rotation.z = side * 0.90;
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
    const vTail = new THREE.Mesh(vTailGeo, hullMat);
    this.exteriorGroup.add(vTail);

    // Hinged Rudder at trailing edge of vertical fin
    this.rudderPivot = new THREE.Group();
    this.rudderPivot.position.set(0, 3.15, 8.85);
    const rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.55, 1.15), hullMat);
    rudderMesh.position.set(0, 0, 0.58);
    this.rudderPivot.add(rudderMesh);
    this.exteriorGroup.add(this.rudderPivot);

    // Horizontal Stabilizer (mounted high on vertical tail — cruciform!)
    const hTail = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.28, 1.55), hullMat);
    hTail.position.set(0, 3.38, 7.55);
    this.exteriorGroup.add(hTail);

    // Hinged Elevator at trailing edge of horizontal stabilizer
    this.elevatorPivot = new THREE.Group();
    this.elevatorPivot.position.set(0, 3.38, 8.32);
    const elevatorMesh = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.16, 0.78), hullMat);
    elevatorMesh.position.set(0, 0, 0.39);
    this.elevatorPivot.add(elevatorMesh);
    this.exteriorGroup.add(this.elevatorPivot);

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

    // Streamlined nacelle body blended into wing
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.96, 2.9, 18), hullMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.z = 0.95;
    engineGroup.add(nacelle);

    // Sculpted NACA cowling lip + painted yellow/tan band (like Image 1!)
    const cowlingBand = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.88, 0.42, 18), accentMat);
    cowlingBand.rotation.x = Math.PI / 2;
    cowlingBand.position.z = -0.35;
    engineGroup.add(cowlingBand);

    const cowlingLip = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.10, 10, 22), darkMat);
    cowlingLip.position.z = -0.58;
    engineGroup.add(cowlingLip);

    // Cooling louver gills around rear of cowling
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const gill = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.28), darkMat);
      gill.position.set(Math.cos(a) * 0.91, Math.sin(a) * 0.91, -0.05);
      gill.rotation.z = a;
      engineGroup.add(gill);
    }

    // Visible 9-cylinder Pratt & Whitney R-1830 radial star-bank inside cowling front!
    const crankcase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.45, 12), darkMat);
    crankcase.rotation.x = Math.PI / 2;
    crankcase.position.z = -0.45;
    engineGroup.add(crankcase);

    const cylMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.52, metalness: 0.78 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.56, 8), cylMat);
      cyl.position.set(Math.cos(a) * 0.52, Math.sin(a) * 0.52, -0.42);
      cyl.rotation.z = a - Math.PI / 2;
      engineGroup.add(cyl);
    }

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

    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x15191c, roughness: 0.38, metalness: 0.68 });
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xf7c948 });
    for (let i = 0; i < 3; i++) {
      const bladeHolder = new THREE.Group();
      bladeHolder.rotation.z = (i * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.72, 0.042), bladeMat);
      blade.rotation.y = 0.22; // realistic blade pitch twist
      bladeHolder.add(blade);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.24, 0.046), tipMat);
      tip.position.y = 1.24;
      tip.rotation.y = 0.22;
      bladeHolder.add(tip);
      spinnerGroup.add(bladeHolder);
    }

    // Layered radial motion-blur disc with yellow tip ring!
    const blurMat = new THREE.MeshBasicMaterial({
      map: propBlurTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      opacity: 0.88,
    });
    const blurDisc = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 3.0), blurMat);
    blurDisc.position.z = -0.02;
    spinnerGroup.add(blurDisc);

    engineGroup.add(spinnerGroup);
    engineGroup.userData.spinner = spinnerGroup;
    return engineGroup;
  }

  private buildDetailedFpvCockpit(): void {
    // Authentic WWII Olive-Drab riveted canopy interior matched directly to 1_mayday_pacific_fpv.jpg!
    const framePBR = createCockpitFramePBRMaps();
    const oliveFrame = new THREE.MeshStandardMaterial({
      map: framePBR.map,
      bumpMap: framePBR.bumpMap,
      bumpScale: 0.045,
      roughnessMap: framePBR.roughnessMap,
      roughness: 0.78,
      metalness: 0.42,
    });
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0x141918,
      roughness: 0.74,
      metalness: 0.32,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc29848,
      roughness: 0.32,
      metalness: 0.84,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x5c6460,
      roughness: 0.36,
      metalness: 0.86,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: 0x201d1a,
      roughness: 0.86,
      metalness: 0.08,
    });
    const rivetMat = new THREE.MeshStandardMaterial({
      color: 0x7c866e,
      roughness: 0.38,
      metalness: 0.72,
    });

    // 1. Sealed lower side coamings, window sills & cockpit floor (zero ocean gaps!)
    for (const s of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 2.55), oliveFrame);
      sideWall.position.set(s * 1.24, 1.05, -4.65);
      this.cockpitGroup.add(sideWall);

      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.085, 2.45), oliveFrame);
      sill.position.set(s * 1.14, 1.56, -4.65);
      this.cockpitGroup.add(sill);

      // Raised 3D rivets along side window sills (signature Image-3 close-up detail!)
      for (let rz = -5.35; rz <= -3.95; rz += 0.14) {
        const riv = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), rivetMat);
        riv.position.set(s * 1.07, 1.605, rz);
        this.cockpitGroup.add(riv);
      }
    }

    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.14, 2.7), dashMat);
    floorDeck.position.set(0, 0.58, -4.85);
    this.cockpitGroup.add(floorDeck);

    // Subtle bow nose deck visible right outside the lower windshield center (like Image 3!)
    const outerBowCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.68, 1.8, 14, 1, false, -Math.PI * 0.5, Math.PI),
      oliveFrame
    );
    outerBowCap.rotation.z = Math.PI / 2;
    outerBowCap.rotation.y = Math.PI / 2;
    outerBowCap.position.set(0, 1.26, -6.25);
    this.cockpitGroup.add(outerBowCap);

    // 2. Curved Matte-Black WWII Dashboard + Padded Glareshield + Whiskey Compass
    const dashBody = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.72, 0.66), dashMat);
    dashBody.position.set(0, 1.24, -5.50);
    this.cockpitGroup.add(dashBody);

    const glareFlat = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.055, 0.64), leatherMat);
    glareFlat.position.set(0, 1.60, -5.46);
    this.cockpitGroup.add(glareFlat);

    // Mounted Whiskey Magnetic Compass Housing on top of glareshield (like Image 3!)
    const compassGroup = new THREE.Group();
    compassGroup.position.set(0.01, 1.675, -5.28);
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
    this.cockpitGroup.add(compassGroup);

    // 3. 1024x512 Live 12-Dial + Real-Blip Green Marine Radar CRT Instrument Panel!
    // Framed directly for eye (-0.08, 1.72, -4.18) -> 100% sharp & unobstructed!
    const instMat = new THREE.MeshBasicMaterial({ map: this.cockpitInstruments.texture });
    const instPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 0.56), instMat);
    instPlane.position.set(-0.02, 1.32, -5.16);
    instPlane.rotation.x = -0.09;
    this.cockpitGroup.add(instPlane);

    // 4. Iconic Curved Olive-Drab Riveted Arched Greenhouse Canopy (Image 3!)
    const mainArch = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.056, 10, 28, Math.PI), oliveFrame);
    mainArch.position.set(0, 1.24, -5.14);
    this.cockpitGroup.add(mainArch);

    // Raised 3D rivet beads along the main canopy arch
    for (let i = 2; i <= 22; i++) {
      const a = (i / 24) * Math.PI;
      const riv = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), rivetMat);
      riv.position.set(Math.cos(a) * 1.13, 1.24 + Math.sin(a) * 1.13, -5.09);
      this.cockpitGroup.add(riv);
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
    }

    // Horizontal upper-windshield eyebrow crossbar (fitted cleanly between the A-pillars!)
    const eyebrowBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.045, 0.055), oliveFrame);
    eyebrowBar.position.set(0, 2.04, -5.20);
    this.cockpitGroup.add(eyebrowBar);

    for (let rx = -0.72; rx <= 0.72; rx += 0.16) {
      const riv = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), rivetMat);
      riv.position.set(rx, 2.04, -5.165);
      this.cockpitGroup.add(riv);
    }

    // 5. Animated WWII Open-Top / U-Shaped Pilot Control Yoke (Lower-Left, like Image 3!)
    this.fpvYokeColumn = new THREE.Group();
    this.fpvYokeColumn.position.set(-0.34, 1.36, -4.86);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.48, 10), dashMat);
    col.position.y = -0.24;
    this.fpvYokeColumn.add(col);

    this.fpvYokeWheel = new THREE.Group();
    // Sculpted U-shaped WWII yoke rim (open at top so gauges stay 100% readable!)
    const wheelArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.165, 0.024, 10, 22, Math.PI * 1.38),
      leatherMat
    );
    wheelArc.rotation.z = Math.PI * 0.81;
    this.fpvYokeWheel.add(wheelArc);

    // Gripped horn tips on left & right of U-yoke
    for (const s of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.14, 10), leatherMat);
      grip.position.set(s * 0.16, 0.045, 0);
      grip.rotation.z = -s * 0.14;
      this.fpvYokeWheel.add(grip);
    }

    const spokeBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.034, 0.026), steelMat);
    this.fpvYokeWheel.add(spokeBar);

    const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.042, 14), brassMat);
    hubCap.rotation.x = Math.PI / 2;
    this.fpvYokeWheel.add(hubCap);

    this.fpvYokeColumn.add(this.fpvYokeWheel);
    this.cockpitGroup.add(this.fpvYokeColumn);

    // 6. Center-Console Multi-Lever Metal Throttle / Prop / Mixture Quadrant (clear of the radar CRT!)
    const quadrantGroup = new THREE.Group();
    quadrantGroup.position.set(0.05, 1.03, -4.84);

    const qBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.28), dashMat);
    quadrantGroup.add(qBase);

    // Serrated metallic quadrant arc side plates
    for (const sx of [-0.12, -0.04, 0.04, 0.12]) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.014, 16, 1, false, 0, Math.PI), steelMat);
      plate.rotation.z = Math.PI / 2;
      plate.position.set(sx, 0.09, 0);
      quadrantGroup.add(plate);
    }

    const knobConfigs: Array<{ x: number; color: number; isThrottle: boolean; isProp: boolean }> = [
      { x: -0.095, color: 0x1b1f22, isThrottle: true, isProp: false },
      { x: -0.055, color: 0x1b1f22, isThrottle: true, isProp: false },
      { x: -0.005, color: 0x265b9e, isThrottle: false, isProp: true },
      { x: 0.035, color: 0x265b9e, isThrottle: false, isProp: true },
      { x: 0.080, color: 0xb83428, isThrottle: false, isProp: false },
      { x: 0.112, color: 0xb83428, isThrottle: false, isProp: false },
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

    this.cockpitGroup.add(quadrantGroup);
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
    const propSpin = (22 + throttle * 44) * dt;
    (this.propLeft.userData.spinner as THREE.Group).rotation.z += propSpin;
    (this.propRight.userData.spinner as THREE.Group).rotation.z -= propSpin;

    const glow = 0.22 + throttle * 0.42 + engineHeat * 0.65;
    for (const em of this.exhaustMats) {
      em.emissiveIntensity = glow;
    }

    // 2. Deflect exterior aerodynamic control surfaces live from FlightTelemetry!
    const aileronRad = THREE.MathUtils.clamp(telemetry.aileronDeflection, -1, 1) * 0.42;
    this.leftAileron.rotation.x = -aileronRad;
    this.rightAileron.rotation.x = aileronRad;

    const flapRad = THREE.MathUtils.clamp(telemetry.flaps, 0, 1) * 0.68;
    this.leftFlap.rotation.x = flapRad;
    this.rightFlap.rotation.x = flapRad;

    const elevRad = THREE.MathUtils.clamp(telemetry.elevatorDeflection, -1, 1) * 0.44;
    this.elevatorPivot.rotation.x = -elevRad;

    const rudRad = THREE.MathUtils.clamp(telemetry.rudderDeflection, -1, 1) * 0.46;
    this.rudderPivot.rotation.y = -rudRad;

    // 3. Animate FPV cockpit yoke & multi-lever throttle/prop quadrant
    this.fpvYokeWheel.rotation.z = -THREE.MathUtils.clamp(telemetry.aileronDeflection, -1, 1) * 0.78;
    this.fpvYokeColumn.position.z = -4.86 + THREE.MathUtils.clamp(telemetry.elevatorDeflection, -1, 1) * 0.11;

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
