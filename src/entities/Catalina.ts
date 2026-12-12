import * as THREE from 'three';
import { AircraftStats, CameraMode, LoadoutConfig, PilotInput } from '../types';
import {
  CockpitInstrumentsCanvas,
  createCatalinaPBRMaps,
  createRoundelTexture,
  createSoftParticleTexture,
} from '../graphics/ProceduralTextures';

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

  private propLeft!: THREE.Group;
  private propRight!: THREE.Group;
  private fpvYoke!: THREE.Group;
  private fpvThrottleLeft!: THREE.Mesh;
  private fpvThrottleRight!: THREE.Mesh;
  private cockpitInstruments = new CockpitInstrumentsCanvas();
  private instrumentUpdateTimer = 0;
  private winchLine!: THREE.Line;
  private sprayTex: THREE.CanvasTexture;
  private sprayParticles: Array<{ sprite: THREE.Sprite; vel: THREE.Vector3; life: number; maxLife: number }> = [];
  private sprayTimer = 0;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene, loadout: LoadoutConfig, stats: AircraftStats) {
    this.scene = scene;
    this.maxHull = stats.maxHull;
    this.hull = stats.maxHull;
    this.sprayTex = createSoftParticleTexture('rgba(235,250,255,0.92)', 'rgba(180,232,245,0.45)');

    this.buildHeroExterior(loadout);
    this.buildDetailedFpvCockpit();
    this.buildWinchBeam(scene);

    this.exteriorGroup.add(this.fuselageOnlyGroup);
    this.root.add(this.exteriorGroup);
    this.root.add(this.cockpitGroup);
    this.cockpitGroup.visible = false;

    // Enable real-time self-shadowing across wings, struts, fuselage & cockpit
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

    const accentColor =
      loadout.airframe === 'gunship' ? 0xb53c2e : loadout.airframe === 'scout' ? 0xf2b705 : 0xf48c25;

    const hullMat = new THREE.MeshStandardMaterial({
      map: pbr.map,
      bumpMap: pbr.bumpMap,
      bumpScale: 0.08,
      roughnessMap: pbr.roughnessMap,
      roughness: 0.85,
      metalness: 0.56,
    });
    const bellyMat = new THREE.MeshStandardMaterial({
      color: 0xd9e1e6,
      bumpMap: pbr.bumpMap,
      bumpScale: 0.04,
      roughness: 0.44,
      metalness: 0.28,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      roughness: 0.38,
      metalness: 0.25,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9cd8ee,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 0.95,
      transparent: true,
      opacity: 0.52,
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x20262b,
      roughness: 0.42,
      metalness: 0.78,
    });
    const exhaustMat = new THREE.MeshStandardMaterial({
      color: 0x3b2a22,
      emissive: 0xff6b22,
      emissiveIntensity: 0.55,
      roughness: 0.6,
    });

    // 1. Sculpted Lathe Flying-Boat Fuselage (curved nose -> wide hull -> sleek tailboom)
    const hullProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.01, -9.8),  // nose tip
      new THREE.Vector2(0.85, -9.2),  // nose gun dome
      new THREE.Vector2(1.38, -7.2),  // bow turret
      new THREE.Vector2(1.62, -4.4),  // cockpit hull
      new THREE.Vector2(1.66, -0.8),  // mid flying-boat hull
      new THREE.Vector2(1.48, 2.8),   // waist blister bay
      new THREE.Vector2(1.02, 6.2),   // aft taper
      new THREE.Vector2(0.42, 9.2),   // tail cone
      new THREE.Vector2(0.05, 9.8),
    ];
    const fuselageGeo = new THREE.LatheGeometry(hullProfile, 16);
    fuselageGeo.rotateX(Math.PI / 2);
    fuselageGeo.scale(0.92, 0.84, 1);
    const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
    fuselage.position.set(0, 0.25, 0);
    this.fuselageOnlyGroup.add(fuselage);

    // 2. Sculpted V-Chine Boat Hull Keel (iconic PBY flying-boat bottom!)
    const keelShape = new THREE.Shape();
    keelShape.moveTo(-1.45, 0);
    keelShape.lineTo(0, -1.05);
    keelShape.lineTo(1.45, 0);
    keelShape.lineTo(1.32, 0.45);
    keelShape.lineTo(-1.32, 0.45);
    keelShape.closePath();
    const keelGeo = new THREE.ExtrudeGeometry(keelShape, {
      depth: 11.4,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.14,
      bevelThickness: 0.35,
    });
    keelGeo.translate(0, -0.58, -7.4);
    const keel = new THREE.Mesh(keelGeo, bellyMat);
    this.fuselageOnlyGroup.add(keel);

    // 3. Framed Greenhouse Cockpit Canopy
    const canopyGeo = new THREE.CylinderGeometry(0.95, 1.32, 3.2, 8, 1, false, -Math.PI * 0.5, Math.PI);
    canopyGeo.rotateZ(Math.PI / 2);
    canopyGeo.rotateY(Math.PI / 2);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.scale.set(1.0, 0.82, 1.0);
    canopy.position.set(0, 1.25, -4.65);
    this.fuselageOnlyGroup.add(canopy);

    // Nose turret glass dome
    const noseDome = new THREE.Mesh(new THREE.SphereGeometry(0.82, 12, 10), glassMat);
    noseDome.position.set(0, 0.55, -8.8);
    this.fuselageOnlyGroup.add(noseDome);

    // 4. Streamlined Central Parasol Pylon
    const pylonShape = new THREE.Shape();
    pylonShape.moveTo(-0.75, 0);
    pylonShape.lineTo(-0.55, 2.3);
    pylonShape.lineTo(0.55, 2.3);
    pylonShape.lineTo(0.75, 0);
    pylonShape.closePath();
    const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, { depth: 3.4, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.25 });
    pylonGeo.translate(0, 1.0, -2.7);
    const pylon = new THREE.Mesh(pylonGeo, hullMat);
    this.exteriorGroup.add(pylon);

    // 5. True Airfoil-Profiled Parasol Wing (ExtrudeGeometry!)
    const airfoil = new THREE.Shape();
    airfoil.moveTo(-2.0, 0);
    airfoil.quadraticCurveTo(-1.3, 0.42, 0.2, 0.28);
    airfoil.quadraticCurveTo(1.2, 0.14, 2.0, -0.02);
    airfoil.quadraticCurveTo(0.3, -0.14, -2.0, 0);
    const wingGeo = new THREE.ExtrudeGeometry(airfoil, {
      depth: 25.8,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.08,
      bevelThickness: 0.35,
    });
    wingGeo.rotateY(Math.PI / 2);
    wingGeo.translate(-12.9, 3.32, -1.1);
    const wing = new THREE.Mesh(wingGeo, hullMat);
    this.exteriorGroup.add(wing);

    // US Navy Star-and-Bar Roundels on top of wings & fuselage sides!
    const roundelMat = new THREE.MeshBasicMaterial({ map: roundelTex, transparent: true });
    for (const side of [-1, 1]) {
      const wingRoundel = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), roundelMat);
      wingRoundel.rotation.x = -Math.PI / 2;
      wingRoundel.position.set(side * 8.6, 3.68, -1.1);
      this.exteriorGroup.add(wingRoundel);

      const sideRoundel = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), roundelMat);
      sideRoundel.rotation.y = side * (Math.PI / 2);
      sideRoundel.position.set(side * 1.48, 0.45, 0.1);
      this.exteriorGroup.add(sideRoundel);

      // High-visibility rescue wingtip bands
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.44, 3.85), accentMat);
      band.position.set(side * 11.4, 3.35, -1.1);
      this.exteriorGroup.add(band);

      // Wingtip floats + streamlined struts
      const pontoonGeo = new THREE.CapsuleGeometry(0.42, 2.8, 6, 10);
      pontoonGeo.rotateX(Math.PI / 2);
      const pontoon = new THREE.Mesh(pontoonGeo, bellyMat);
      pontoon.position.set(side * 12.2, 1.15, -1.1);
      this.exteriorGroup.add(pontoon);

      const floatStrut = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.1, 0.45), darkMetal);
      floatStrut.position.set(side * 12.2, 2.25, -1.1);
      this.exteriorGroup.add(floatStrut);

      // Diagonal wing support struts
      for (const zOff of [-2.1, -0.1]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.2, 6), darkMetal);
        strut.position.set(side * 3.4, 1.85, zOff);
        strut.rotation.z = side * 0.92;
        this.exteriorGroup.add(strut);
      }

      // Navigation wingtip lights (Port Red / Starboard Green — glows with bloom!)
      const navLight = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 8),
        new THREE.MeshBasicMaterial({ color: side === -1 ? 0xff3b30 : 0x38f2a6 })
      );
      navLight.position.set(side * 13.15, 3.38, -2.5);
      this.exteriorGroup.add(navLight);
    }

    // 6. Twin Radial Engines with Cowling Flaps, Exhaust Glow & Spinning 3-Blade Props
    this.propLeft = this.buildRadialEngine(-3.9, 3.22, -3.15, darkMetal, accentMat, exhaustMat);
    this.propRight = this.buildRadialEngine(3.9, 3.22, -3.15, darkMetal, accentMat, exhaustMat);
    this.exteriorGroup.add(this.propLeft);
    this.exteriorGroup.add(this.propRight);

    // 7. Swept Cruciform Tail Fin & Horizontal Stabilizer
    const vTailShape = new THREE.Shape();
    vTailShape.moveTo(0, 0);
    vTailShape.lineTo(2.4, 0);
    vTailShape.lineTo(3.2, 4.9);
    vTailShape.lineTo(1.2, 5.1);
    vTailShape.lineTo(-0.4, 1.5);
    vTailShape.closePath();
    const vTailGeo = new THREE.ExtrudeGeometry(vTailShape, { depth: 0.34, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06 });
    vTailGeo.rotateY(Math.PI / 2);
    vTailGeo.translate(-0.17, 0.7, 9.2);
    const vTail = new THREE.Mesh(vTailGeo, hullMat);
    this.exteriorGroup.add(vTail);

    const hTail = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.28, 2.2), hullMat);
    hTail.position.set(0, 3.35, 7.7);
    this.exteriorGroup.add(hTail);

    // 8. Iconic PBY Waist Blister Turret Bubbles + Visible Machine Guns
    for (const side of [-1, 1]) {
      const blister = new THREE.Mesh(new THREE.SphereGeometry(1.12, 14, 10), glassMat);
      blister.scale.set(0.72, 0.88, 1.48);
      blister.position.set(side * 1.42, 0.45, 2.7);
      this.exteriorGroup.add(blister);

      const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.8, 6), darkMetal);
      gunBarrel.rotation.z = side * (Math.PI / 2 - 0.15);
      gunBarrel.position.set(side * 2.2, 0.5, 2.7);
      this.exteriorGroup.add(gunBarrel);
    }

    // Nose turret twin barrel matching loadout
    const barrelLen = loadout.turret === 'flak' ? 1.9 : loadout.turret === 'autocannon' ? 2.5 : 1.7;
    const barrelRad = loadout.turret === 'flak' ? 0.14 : 0.07;
    for (const s of [-0.16, 0.16]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(barrelRad, barrelRad, barrelLen, 6), darkMetal);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(s, 0.65, -9.85);
      this.exteriorGroup.add(barrel);
    }
  }

  private buildRadialEngine(
    x: number,
    y: number,
    z: number,
    darkMat: THREE.Material,
    accentMat: THREE.Material,
    exhaustMat: THREE.Material
  ): THREE.Group {
    const engineGroup = new THREE.Group();
    engineGroup.position.set(x, y, z);

    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.94, 2.8, 14), darkMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.z = 0.9;
    engineGroup.add(nacelle);

    const cowling = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.82, 0.55, 14), accentMat);
    cowling.rotation.x = Math.PI / 2;
    cowling.position.z = -0.45;
    engineGroup.add(cowling);

    // Subtle warm exhaust stack glow on nacelle side
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.9, 6), exhaustMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(Math.sign(x) * 0.72, -0.25, 0.6);
    engineGroup.add(exhaust);

    const spinnerGroup = new THREE.Group();
    spinnerGroup.position.z = -0.82;

    const hub = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 10), darkMat);
    hub.rotation.x = -Math.PI / 2;
    spinnerGroup.add(hub);

    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x161a1d, roughness: 0.4, metalness: 0.6 });
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xf7c948 });
    for (let i = 0; i < 3; i++) {
      const bladeHolder = new THREE.Group();
      bladeHolder.rotation.z = (i * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.17, 2.7, 0.045), bladeMat);
      bladeHolder.add(blade);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.24, 0.05), tipMat);
      tip.position.y = 1.24;
      bladeHolder.add(tip);
      spinnerGroup.add(bladeHolder);
    }

    // Soft spinning prop blur disc
    const blurDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.42, 24),
      new THREE.MeshBasicMaterial({ color: 0xe6eff5, transparent: true, opacity: 0.18, side: THREE.DoubleSide })
    );
    spinnerGroup.add(blurDisc);

    engineGroup.add(spinnerGroup);
    engineGroup.userData.spinner = spinnerGroup;
    return engineGroup;
  }

  private buildDetailedFpvCockpit(): void {
    // Olive-drab WWII riveted cockpit interior matched to Reference Image 3!
    const oliveFrame = new THREE.MeshStandardMaterial({ color: 0x3b4437, roughness: 0.55, metalness: 0.48 });
    const dashMat = new THREE.MeshStandardMaterial({ color: 0x161b1a, roughness: 0.72, metalness: 0.3 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc29848, roughness: 0.3, metalness: 0.82 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x292420, roughness: 0.82 });

    // Sealed lower side coamings & floor (zero ocean gaps at corners!)
    for (const s of [-1, 1]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.05, 2.4), oliveFrame);
      sideWall.position.set(s * 1.24, 1.15, -4.75);
      this.cockpitGroup.add(sideWall);

      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 2.3), oliveFrame);
      sill.position.set(s * 1.14, 1.62, -4.75);
      this.cockpitGroup.add(sill);
    }
    const floorDeck = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 2.6), dashMat);
    floorDeck.position.set(0, 0.68, -4.95);
    this.cockpitGroup.add(floorDeck);

    // Curved WWII dashboard console + matte black padded glareshield
    const dashBody = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.62, 0.68), dashMat);
    dashBody.position.set(0, 1.24, -5.52);
    this.cockpitGroup.add(dashBody);

    const glareShield = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.07, 0.78), leatherMat);
    glareShield.position.set(0, 1.56, -5.45);
    this.cockpitGroup.add(glareShield);

    // Center-mounted magnetic compass housing on top of glareshield (like Image 3!)
    const compassBox = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.14), dashMat);
    compassBox.position.set(0, 1.65, -5.32);
    this.cockpitGroup.add(compassBox);

    // Live 10-dial + Green Sweeping Marine Radar CRT instrument panel!
    const instMat = new THREE.MeshBasicMaterial({ map: this.cockpitInstruments.texture });
    const instPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.06, 0.51), instMat);
    instPlane.position.set(0, 1.29, -5.16);
    instPlane.rotation.x = -0.1;
    this.cockpitGroup.add(instPlane);

    // Iconic Arched Olive-Drab Greenhouse Canopy Frame (Image 3!)
    const archGeo = new THREE.TorusGeometry(1.18, 0.048, 8, 24, Math.PI);
    const arch = new THREE.Mesh(archGeo, oliveFrame);
    arch.position.set(0, 1.58, -5.18);
    this.cockpitGroup.add(arch);

    // Center & side angled windshield mullions
    const mullions: Array<[number, number, number, number, number, number]> = [
      [0, 2.15, -5.34, 0.24, 0, 0],
      [-0.78, 1.98, -5.22, 0.18, 0, -0.32],
      [0.78, 1.98, -5.22, 0.18, 0, 0.32],
    ];
    for (const [x, y, z, rx, ry, rz] of mullions) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.055, 1.05, 0.065), oliveFrame);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      this.cockpitGroup.add(m);
    }

    // Horizontal upper-glass cross-bar cleanly spanning the outer arch above the center sightline
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.045, 0.055), oliveFrame);
    crossBar.position.set(0, 2.32, -5.26);
    this.cockpitGroup.add(crossBar);

    // Sculpted WWII Control Wheel / Yoke positioned on left pilot side (like Image 3!)
    this.fpvYoke = new THREE.Group();
    this.fpvYoke.position.set(-0.28, 0.96, -4.82);

    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.046, 0.46, 10), dashMat);
    this.fpvYoke.add(col);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.028, 10, 22, Math.PI * 1.45), leatherMat);
    wheel.position.y = 0.26;
    wheel.rotation.z = Math.PI * 0.78;
    this.fpvYoke.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12), brassMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.y = 0.26;
    this.fpvYoke.add(hub);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.042, 0.032), dashMat);
    spoke.position.y = 0.26;
    this.fpvYoke.add(spoke);
    this.cockpitGroup.add(this.fpvYoke);

    // Center-console Multi-Lever Metal Throttle Quadrant (like Image 3!)
    const quadrantBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.34), oliveFrame);
    quadrantBase.position.set(0.24, 0.98, -4.92);
    this.cockpitGroup.add(quadrantBase);

    const leverMat = new THREE.MeshStandardMaterial({ color: 0xb83528, roughness: 0.3, metalness: 0.38 });
    this.fpvThrottleLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), leverMat);
    this.fpvThrottleLeft.position.set(0.18, 1.14, -4.92);
    this.cockpitGroup.add(this.fpvThrottleLeft);

    this.fpvThrottleRight = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), leverMat);
    this.fpvThrottleRight.position.set(0.28, 1.14, -4.92);
    this.cockpitGroup.add(this.fpvThrottleRight);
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
    // Hide exterior fuselage shell in FPV so it NEVER clips through the dials/yoke, while keeping wings & spinning props visible!
    this.fuselageOnlyGroup.visible = mode === 'chase';
    this.exteriorGroup.visible = true;
  }

  public getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 0, -1).applyQuaternion(this.root.quaternion).normalize();
  }

  public getRightVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(1, 0, 0).applyQuaternion(this.root.quaternion).normalize();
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

  public update(
    dt: number,
    input: PilotInput,
    stats: AircraftStats,
    waveHeightAtShip: number,
    islandHeightAtShip: number,
    windVector: THREE.Vector3
  ): void {
    // 1. Throttle control
    if (input.useAbsoluteThrottle) {
      this.throttle = Math.max(0.08, Math.min(1, input.throttle));
    } else {
      this.throttle = Math.max(0.08, Math.min(1, this.throttle + input.throttleDelta * dt * 0.65));
    }

    // 2. Aerodynamic Control Authority (scales realistically with airspeed!)
    const airspeedAuthority = THREE.MathUtils.clamp(this.speed / 28, 0.38, 1.15);

    // Smooth rotational inertia (feels weighty like a real twin-engine flying boat, yet crisp!)
    const targetRollRate = input.roll * stats.turnRate * 1.65 * airspeedAuthority;
    this.rollRateState = THREE.MathUtils.lerp(this.rollRateState, targetRollRate, Math.min(1, dt * 6.5));
    this.roll = THREE.MathUtils.clamp(this.roll + this.rollRateState * dt, -1.08, 1.08);
    // Gentle dihedral stability self-righting when controls neutral
    if (Math.abs(input.roll) < 0.05) {
      this.roll = THREE.MathUtils.lerp(this.roll, 0, Math.min(1, dt * 1.15));
    }

    const targetPitchRate = input.pitch * stats.pitchRate * 1.25 * airspeedAuthority;
    this.pitchRateState = THREE.MathUtils.lerp(this.pitchRateState, targetPitchRate, Math.min(1, dt * 6.2));
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.pitchRateState * dt, -0.68, 0.72);
    if (Math.abs(input.pitch) < 0.05) {
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0, Math.min(1, dt * 0.75));
    }

    // Coordinated banked turn: horizontal component of wing lift turns the aircraft physically!
    const gravity = 9.81;
    const bankTurnRate = -(gravity * Math.tan(THREE.MathUtils.clamp(this.roll, -0.95, 0.95))) / Math.max(24, this.speed);
    const rudderRate = -input.yaw * stats.turnRate * 0.72;
    this.yawRateState = THREE.MathUtils.lerp(this.yawRateState, bankTurnRate * 2.1 + rudderRate, Math.min(1, dt * 5.0));
    this.yaw += this.yawRateState * dt;

    // 3. Real Energy Management: Thrust vs Parasitic + Induced Drag + Gravity Climb/Dive!
    const maxThrustAccel = 22.0 * (stats.maxSpeed / 68);
    const thrustAccel = this.throttle * maxThrustAccel;
    const bankInducedDrag = Math.sin(this.roll) * Math.sin(this.roll) * 4.8;
    const parasiticDrag = (this.speed * this.speed) / (stats.maxSpeed * stats.maxSpeed) * (maxThrustAccel * 0.94);
    const gravityAlongPath = -Math.sin(this.pitch) * gravity * 1.35;

    const accel = thrustAccel - parasiticDrag - bankInducedDrag + gravityAlongPath;
    this.speed = THREE.MathUtils.clamp(this.speed + accel * dt, 10, stats.maxSpeed * 1.28);

    // 4. Lift & Stall Model (needs ~24 m/s / ~47 KT to sustain level flight!)
    const stallSpeed = 23.5;
    this.isStalling = !this.isOnWater && this.speed < stallSpeed;
    let stallSink = 0;
    if (this.isStalling) {
      const stallFactor = (stallSpeed - this.speed) / stallSpeed;
      stallSink = stallFactor * 16;
      // Realistic gentle nose-drop to help pilot recover airspeed!
      this.pitch = THREE.MathUtils.lerp(this.pitch, -0.22, Math.min(1, dt * 1.8));
    }

    // Engine heat when pushing > 88% throttle
    if (this.throttle > 0.88) {
      this.engineHeat = Math.min(1, this.engineHeat + dt * 0.13);
    } else {
      this.engineHeat = Math.max(0, this.engineHeat - dt * 0.22);
    }

    this.syncTransform();
    const forward = this.getForwardVector();

    // Velocity combines airspeed vector + gentle Pacific trade wind + stall sink
    this.velocity.copy(forward).multiplyScalar(this.speed);
    this.velocity.x += windVector.x * 0.35;
    this.velocity.z += windVector.z * 0.35;
    this.velocity.y -= stallSink;
    this.verticalSpeed = this.velocity.y;

    this.position.addScaledVector(this.velocity, dt);

    // Soft sector boundary turnback
    const distFromCenter = Math.hypot(this.position.x, this.position.z + 250);
    if (distFromCenter > 1350) {
      const pullAngle = Math.atan2(-this.position.x, -(this.position.z + 250));
      const diff = Math.atan2(Math.sin(pullAngle - this.yaw), Math.cos(pullAngle - this.yaw));
      this.yaw += diff * dt * 1.3;
    }

    // 5. Flying-Boat Hydrodynamics (Buoyancy, Hydroplaning "on the step", Splashdown!)
    const waterLineY = waveHeightAtShip + 2.15;
    if (this.position.y <= waterLineY) {
      // Check hard splashdown impact if descending steeply
      if (!this.isOnWater && this.verticalSpeed < -14) {
        this.hull = Math.max(1, this.hull - Math.min(25, Math.abs(this.verticalSpeed + 14) * 1.8));
      }
      this.position.y = waterLineY;
      this.isOnWater = true;

      // Hull buoyancy levels wings & pitches slightly nose-up on the step
      this.roll = THREE.MathUtils.lerp(this.roll, 0, Math.min(1, dt * 6));
      if (this.pitch < 0.04) {
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0.05, Math.min(1, dt * 7));
      }
      // Water hull drag (drops off once hydroplaning above 24 m/s so you can take off cleanly!)
      const waterDrag = this.speed > 24 ? 3.2 : 6.5;
      this.speed = Math.max(8, this.speed - waterDrag * dt);
    } else {
      this.isOnWater = this.position.y < waveHeightAtShip + 5.8;
    }

    // Altitude ceiling & island terrain clearance
    if (this.position.y > 290) {
      this.position.y = 290;
      if (this.pitch > 0) this.pitch *= 0.88;
    }
    if (islandHeightAtShip > 0 && this.position.y < islandHeightAtShip + 7.5) {
      this.position.y = islandHeightAtShip + 7.5;
      this.pitch = Math.max(this.pitch, 0.22);
      this.hull = Math.max(1, this.hull - dt * 18);
    }

    this.syncTransform();

    // Spin twin propellers smoothly
    const propSpin = (20 + this.throttle * 38) * dt;
    (this.propLeft.userData.spinner as THREE.Group).rotation.z += propSpin;
    (this.propRight.userData.spinner as THREE.Group).rotation.z -= propSpin;

    // Animate FPV cockpit yoke, throttle levers, and live analog instrument dials!
    this.fpvYoke.rotation.z = -this.roll * 0.85;
    this.fpvYoke.position.z = -4.86 + this.pitch * 0.18;
    const thrAngle = -0.55 + this.throttle * 1.1;
    this.fpvThrottleLeft.rotation.x = thrAngle;
    this.fpvThrottleRight.rotation.x = thrAngle;

    this.instrumentUpdateTimer += dt;
    if (this.cockpitGroup.visible && this.instrumentUpdateTimer > 0.05) {
      this.instrumentUpdateTimer = 0;
      const headingDeg = (((-this.yaw * 180) / Math.PI) % 360 + 360) % 360;
      this.cockpitInstruments.update(
        this.speed * 1.94,
        Math.max(0, this.position.y - waterLineY),
        this.pitch,
        this.roll,
        headingDeg,
        this.throttle
      );
    }

    this.updateWaterSpray(dt, waveHeightAtShip);
  }

  private updateWaterSpray(dt: number, waveHeight: number): void {
    if (this.isOnWater) {
      this.sprayTimer += dt;
      if (this.sprayTimer > 0.032) {
        this.sprayTimer = 0;
        const right = this.getRightVector();
        const fwd = this.getForwardVector();
        for (const side of [-1, 1]) {
          const mat = new THREE.SpriteMaterial({
            map: this.sprayTex,
            transparent: true,
            opacity: 0.78,
            depthWrite: false,
          });
          const sp = new THREE.Sprite(mat);
          sp.position
            .copy(this.position)
            .addScaledVector(right, side * 2.4)
            .addScaledVector(fwd, -2.5);
          sp.position.y = waveHeight + 1.1;
          sp.scale.set(2.4, 2.4, 1);
          this.scene.add(sp);

          this.sprayParticles.push({
            sprite: sp,
            vel: new THREE.Vector3(
              right.x * side * (6 + this.speed * 0.14) + (Math.random() - 0.5) * 3,
              4.2 + Math.random() * 4.5,
              right.z * side * (6 + this.speed * 0.14)
            ),
            life: 0.72,
            maxLife: 0.72,
          });
        }
      }
    }

    for (let i = this.sprayParticles.length - 1; i >= 0; i--) {
      const p = this.sprayParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.sprite);
        (p.sprite.material as THREE.SpriteMaterial).dispose();
        this.sprayParticles.splice(i, 1);
      } else {
        p.sprite.position.addScaledVector(p.vel, dt);
        p.vel.y -= 11 * dt;
        const t = 1 - p.life / p.maxLife;
        const s = 2.4 + t * 5.8;
        p.sprite.scale.set(s, s, 1);
        (p.sprite.material as THREE.SpriteMaterial).opacity = (p.life / p.maxLife) * 0.72;
      }
    }
  }

  private syncTransform(): void {
    this.root.position.copy(this.position);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.set(this.pitch, this.yaw, -this.roll);
  }
}
