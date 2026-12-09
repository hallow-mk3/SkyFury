import * as THREE from 'three';

export interface CockpitTelemetry {
  speedKts: number;
  altitudeFt: number;
  throttle: number;
  afterburner: boolean;
  afterburnerLocked: boolean;
  hpFrac: number;
  pitchDeg: number;
  rollDeg: number;
  gForce: number;
  ecmActive: boolean;
  incomingCount: number;
  weaponLabel: string;
  lockReady: boolean;
}

/**
 * First-person 3D fighter cockpit with detailed side consoles, animated throttle lever,
 * brow-mounted Missile/ECM/Lock indicator lamps, live G-force MFD, and holographic 3D gun funnel.
 */
export class CockpitRig {
  public group = new THREE.Group();
  private throttleStick: THREE.Group;
  private missileWarnMat: THREE.MeshBasicMaterial;
  private lockLampMat: THREE.MeshBasicMaterial;
  private ecmLampMat: THREE.MeshBasicMaterial;
  private abLampMat: THREE.MeshBasicMaterial;

  private leftCanvas: HTMLCanvasElement;
  private leftCtx: CanvasRenderingContext2D;
  private leftTex: THREE.CanvasTexture;

  private rightCanvas: HTMLCanvasElement;
  private rightCtx: CanvasRenderingContext2D;
  private rightTex: THREE.CanvasTexture;

  private hudGlassCanvas: HTMLCanvasElement;
  private hudGlassCtx: CanvasRenderingContext2D;
  private hudGlassTex: THREE.CanvasTexture;

  private lastDraw = -1;

  constructor() {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x0e141c,
      roughness: 0.62,
      metalness: 0.58
    });
    const consoleMat = new THREE.MeshStandardMaterial({
      color: 0x161f2c,
      roughness: 0.72,
      metalness: 0.45
    });

    // Sculpted glare-shield & instrument cowling
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.44, 1.22), frameMat);
    dash.position.set(0, -0.78, -1.04);
    dash.rotation.x = 0.16;
    this.group.add(dash);

    // Detailed left & right angled switch consoles with glowing avionics buttons
    for (const sx of [-1.05, 1.05]) {
      const sidePanel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.46, 1.95), consoleMat);
      sidePanel.position.set(sx, -0.62, -0.45);
      sidePanel.rotation.z = sx < 0 ? -0.22 : 0.22;
      this.group.add(sidePanel);

      for (let b = 0; b < 5; b++) {
        const led = new THREE.Mesh(
          new THREE.BoxGeometry(0.05, 0.015, 0.05),
          new THREE.MeshBasicMaterial({ color: b % 2 === 0 ? 0x38bdf8 : 0x4ef2a1 })
        );
        led.position.set(sx * 0.92, -0.41, -0.15 - b * 0.19);
        this.group.add(led);
      }
    }

    // Animated Left HOTAS Throttle Quadrant + Grip
    this.throttleStick = new THREE.Group();
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.06), frameMat);
    stalk.position.y = 0.08;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.1), consoleMat);
    grip.position.y = 0.16;
    const gripBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.145, 0.02, 0.04),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    gripBand.position.set(0, 0.18, -0.02);
    this.throttleStick.add(stalk, grip, gripBand);
    this.throttleStick.position.set(-0.92, -0.48, -0.48);
    this.group.add(this.throttleStick);

    // Angled canopy bow struts & overhead arch
    const strutGeo = new THREE.BoxGeometry(0.058, 1.7, 0.065);
    const leftStrut = new THREE.Mesh(strutGeo, frameMat);
    leftStrut.position.set(-1.12, 0.14, -0.82);
    leftStrut.rotation.set(-0.22, 0, -0.27);
    this.group.add(leftStrut);

    const rightStrut = new THREE.Mesh(strutGeo, frameMat);
    rightStrut.position.set(1.12, 0.14, -0.82);
    rightStrut.rotation.set(-0.22, 0, 0.27);
    this.group.add(rightStrut);

    const topArch = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.06, 0.09), frameMat);
    topArch.position.set(0, 0.88, -0.68);
    this.group.add(topArch);

    // Upper Canopy Brow Indicator Pod: MISSILE WARN | A/B MODE | ECM STEALTH | FOX-2 LOCK
    const indicatorPod = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.075, 0.1), frameMat);
    indicatorPod.position.set(0, 0.79, -0.70);
    this.group.add(indicatorPod);

    this.missileWarnMat = new THREE.MeshBasicMaterial({ color: 0x3b1212 });
    this.abLampMat = new THREE.MeshBasicMaterial({ color: 0x2b200d });
    this.ecmLampMat = new THREE.MeshBasicMaterial({ color: 0x221638 });
    this.lockLampMat = new THREE.MeshBasicMaterial({ color: 0x0d2b1d });

    const lamps: [number, THREE.MeshBasicMaterial][] = [
      [-0.3, this.missileWarnMat],
      [-0.1, this.abLampMat],
      [0.1, this.ecmLampMat],
      [0.3, this.lockLampMat]
    ];
    for (const [lx, mat] of lamps) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.032, 0.03), mat);
      m.position.set(lx, 0.79, -0.64);
      this.group.add(m);
    }

    // Subtle tinted cockpit canopy glass windshield shell
    const canopyMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.055,
      side: THREE.BackSide,
      depthWrite: false
    });
    const canopyShell = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.32, 2.3, 18, 1, true, -Math.PI * 0.68, Math.PI * 1.36),
      canopyMat
    );
    canopyShell.rotation.x = Math.PI / 2 - 0.15;
    canopyShell.position.set(0, 0.02, -0.55);
    this.group.add(canopyShell);

    // Left live MFD (Artificial Horizon + G-Force Meter + Throttle)
    this.leftCanvas = document.createElement('canvas');
    this.leftCanvas.width = 256;
    this.leftCanvas.height = 192;
    this.leftCtx = this.leftCanvas.getContext('2d')!;
    this.leftTex = new THREE.CanvasTexture(this.leftCanvas);
    const leftMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 0.32),
      new THREE.MeshBasicMaterial({ map: this.leftTex, transparent: true, opacity: 0.96 })
    );
    leftMesh.position.set(-0.46, -0.59, -0.54);
    leftMesh.rotation.set(-0.34, 0.12, 0);
    this.group.add(leftMesh);

    // Right live MFD (Missile RWR Status + Hull + Weapon)
    this.rightCanvas = document.createElement('canvas');
    this.rightCanvas.width = 256;
    this.rightCanvas.height = 192;
    this.rightCtx = this.rightCanvas.getContext('2d')!;
    this.rightTex = new THREE.CanvasTexture(this.rightCanvas);
    const rightMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 0.32),
      new THREE.MeshBasicMaterial({ map: this.rightTex, transparent: true, opacity: 0.96 })
    );
    rightMesh.position.set(0.46, -0.59, -0.54);
    rightMesh.rotation.set(-0.34, -0.12, 0);
    this.group.add(rightMesh);

    // Center Holographic HUD Combiner Frame + Collimated 3D Gun-Funnel Glass
    const combinerBase = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 0.22), frameMat);
    combinerBase.position.set(0, -0.51, -0.82);
    this.group.add(combinerBase);

    this.hudGlassCanvas = document.createElement('canvas');
    this.hudGlassCanvas.width = 256;
    this.hudGlassCanvas.height = 256;
    this.hudGlassCtx = this.hudGlassCanvas.getContext('2d')!;
    this.hudGlassTex = new THREE.CanvasTexture(this.hudGlassCanvas);

    const hudGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.64, 0.58),
      new THREE.MeshBasicMaterial({
        map: this.hudGlassTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    hudGlass.position.set(0, -0.13, -0.94);
    hudGlass.rotation.x = -0.18;
    this.group.add(hudGlass);

    this.group.visible = false;
  }

  public update(visible: boolean, warningActive: boolean, time: number, tel?: CockpitTelemetry): void {
    this.group.visible = visible;
    if (!visible) return;

    const throttle = tel?.throttle ?? 0.5;
    const ab = tel?.afterburner ?? false;
    const abLocked = tel?.afterburnerLocked ?? false;
    const ecm = tel?.ecmActive ?? false;
    const lock = tel?.lockReady ?? false;
    const gForce = tel?.gForce ?? 1.0;

    // Physical HOTAS throttle quadrant forward slide
    this.throttleStick.position.z = -0.44 - throttle * 0.16;
    this.throttleStick.rotation.x = -throttle * 0.24;

    const blinkAlert = warningActive && Math.floor(time * 9) % 2 === 0;
    this.missileWarnMat.color.setHex(blinkAlert ? 0xff2a3a : warningActive ? 0x7f1d1d : 0x2c0e0e);
    this.abLampMat.color.setHex(ab ? (abLocked ? 0x38bdf8 : 0xf59e0b) : 0x2b200d);
    this.ecmLampMat.color.setHex(ecm ? 0xc084fc : 0x221638);
    this.lockLampMat.color.setHex(lock ? 0x4ef2a1 : 0x0d2b1d);

    if (time - this.lastDraw < 0.04 && this.lastDraw >= 0) return;
    this.lastDraw = time;

    const pitch = tel?.pitchDeg ?? 0;
    const roll = tel?.rollDeg ?? 0;
    const hp = tel?.hpFrac ?? 1;
    const wpn = tel?.weaponLabel ?? 'HASTA';
    const inc = tel?.incomingCount ?? 0;

    // 1. Left MFD: Artificial Horizon + G-Force Indicator Stack + Throttle Bar
    const lc = this.leftCtx;
    lc.fillStyle = '#04121b';
    lc.fillRect(0, 0, 256, 192);
    lc.strokeStyle = '#1d4ed8';
    lc.lineWidth = 3;
    lc.strokeRect(4, 4, 248, 184);

    lc.save();
    lc.beginPath();
    lc.rect(14, 28, 134, 134);
    lc.clip();
    lc.translate(81, 95);
    lc.rotate(-THREE.MathUtils.degToRad(roll));
    const py = pitch * 1.4;
    lc.fillStyle = '#0b3b5c';
    lc.fillRect(-140, -140 + py, 280, 140);
    lc.fillStyle = '#3b2412';
    lc.fillRect(-140, py, 280, 140);
    lc.strokeStyle = '#38bdf8';
    lc.lineWidth = 2;
    lc.beginPath();
    lc.moveTo(-120, py);
    lc.lineTo(120, py);
    lc.stroke();
    lc.restore();

    lc.strokeStyle = '#4ef2a1';
    lc.lineWidth = 2;
    lc.beginPath();
    lc.moveTo(61, 95);
    lc.lineTo(75, 95);
    lc.lineTo(81, 101);
    lc.lineTo(87, 95);
    lc.lineTo(101, 95);
    lc.stroke();

    // Dedicated G-Force vertical bar gauge (1.0G .. 9.5G)
    const gFrac = THREE.MathUtils.clamp((gForce - 0.5) / 8.5, 0.08, 1);
    lc.fillStyle = '#0b2232';
    lc.fillRect(158, 32, 28, 128);
    const gBarH = Math.round(gFrac * 124);
    lc.fillStyle = gForce > 7.0 ? '#ef4444' : gForce > 4.2 ? '#f59e0b' : '#4ef2a1';
    lc.fillRect(161, 158 - gBarH, 22, gBarH);
    lc.fillStyle = '#fde047';
    lc.font = 'bold 12px monospace';
    lc.fillText(`${gForce.toFixed(1)}G`, 154, 24);

    // Throttle gauge
    lc.fillStyle = '#0b2232';
    lc.fillRect(200, 32, 34, 128);
    const barH = Math.round(throttle * 124);
    lc.fillStyle = ab ? '#f59e0b' : '#22d3ee';
    lc.fillRect(203, 158 - barH, 28, barH);
    lc.fillStyle = ab ? '#f59e0b' : '#94a3b8';
    lc.fillText(ab ? 'A/B' : 'THR', 202, 24);
    lc.fillStyle = '#38bdf8';
    lc.fillText(`ADI ${Math.round(tel?.speedKts ?? 0)}KT`, 14, 22);
    this.leftTex.needsUpdate = true;

    // 2. Right MFD: Missile Threat / RWR / ECM / Weapon
    const rc = this.rightCtx;
    rc.fillStyle = blinkAlert ? '#2b090e' : ecm ? '#170c29' : '#041412';
    rc.fillRect(0, 0, 256, 192);
    rc.strokeStyle = blinkAlert ? '#ef4444' : ecm ? '#c084fc' : '#10b981';
    rc.lineWidth = 3;
    rc.strokeRect(4, 4, 248, 184);

    rc.strokeStyle = 'rgba(78, 242, 161, 0.45)';
    rc.lineWidth = 1.5;
    rc.beginPath();
    rc.arc(128, 98, 52, 0, Math.PI * 2);
    rc.stroke();
    rc.beginPath();
    rc.arc(128, 98, 26, 0, Math.PI * 2);
    rc.stroke();
    const sw = (time * 3.0) % (Math.PI * 2);
    rc.strokeStyle = ecm ? '#c084fc' : '#4ef2a1';
    rc.beginPath();
    rc.moveTo(128, 98);
    rc.lineTo(128 + Math.cos(sw) * 52, 98 + Math.sin(sw) * 52);
    rc.stroke();

    rc.fillStyle = blinkAlert ? '#fca5a5' : ecm ? '#d8b4fe' : '#4ef2a1';
    rc.font = 'bold 14px monospace';
    rc.fillText(blinkAlert ? `MSL INBOUND (${inc})!` : ecm ? 'ECM CLOAK ON' : `SYS: ${wpn}`, 16, 26);
    rc.fillStyle = hp > 0.35 ? '#4ef2a1' : '#ef4444';
    rc.fillText(`HULL ${Math.round(hp * 100)}%`, 16, 174);
    rc.fillStyle = lock ? '#ef4444' : '#94a3b8';
    rc.fillText(lock ? 'FOX-2 RDY' : 'SCANNING', 150, 174);
    this.rightTex.needsUpdate = true;

    // 3. Holographic Combiner Glass (3D Gun Funnel + G-Load + A/B Status)
    const hc = this.hudGlassCtx;
    hc.clearRect(0, 0, 256, 256);
    hc.strokeStyle = ecm ? 'rgba(192, 132, 252, 0.78)' : 'rgba(78, 242, 161, 0.74)';
    hc.lineWidth = 2;
    hc.strokeRect(6, 6, 244, 244);

    // 20mm Vulcan ballistic gun funnel
    hc.beginPath();
    hc.moveTo(64, 232);
    hc.quadraticCurveTo(102, 146, 118, 128);
    hc.moveTo(192, 232);
    hc.quadraticCurveTo(154, 146, 138, 128);
    hc.stroke();

    for (const [ry, hw] of [[150, 14], [180, 28], [212, 46]]) {
      hc.beginPath();
      hc.moveTo(128 - hw, ry);
      hc.lineTo(128 - hw + 10, ry);
      hc.moveTo(128 + hw - 10, ry);
      hc.lineTo(128 + hw, ry);
      hc.stroke();
    }

    hc.fillStyle = gForce > 6.5 ? '#fde047' : '#4ef2a1';
    hc.font = 'bold 14px monospace';
    hc.fillText(`${gForce.toFixed(1)}G`, 14, 28);
    if (ab) {
      hc.fillStyle = '#f59e0b';
      hc.fillText(abLocked ? 'A/B LOCK' : 'AFTERBURNER', 142, 28);
    }
    if (warningActive) {
      hc.fillStyle = '#ef4444';
      hc.fillText('MSL WARN!', 84, 52);
    }

    hc.strokeStyle = lock ? '#ff5c5c' : '#4ef2a1';
    hc.beginPath();
    hc.arc(128, 116, 12, 0, Math.PI * 2);
    hc.stroke();
    this.hudGlassTex.needsUpdate = true;
  }
}

/**
 * Translucent Mach vapor shock cone that flashes around the fuselage when breaking into Afterburner.
 */
export class SonicVaporCone {
  public mesh: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;
  private timer = 0;

  constructor(parent: THREE.Group) {
    const geo = new THREE.ConeGeometry(4.2, 6.5, 24, 1, true);
    geo.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xeaf6ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(0, 0.2, 1.4);
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  public trigger(): void {
    this.timer = 0.75;
    this.mesh.visible = true;
  }

  public update(dt: number): void {
    if (this.timer <= 0) {
      this.mesh.visible = false;
      return;
    }
    this.timer -= dt;
    const t = Math.max(0, this.timer / 0.75);
    this.mat.opacity = Math.sin(t * Math.PI) * 0.42;
    const s = 0.85 + (1 - t) * 0.45;
    this.mesh.scale.set(s, s, 1.0);
  }
}
