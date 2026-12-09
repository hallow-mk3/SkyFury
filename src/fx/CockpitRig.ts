import * as THREE from 'three';

export interface CockpitTelemetry {
  speedKts: number;
  altitudeFt: number;
  throttle: number;
  afterburner: boolean;
  hpFrac: number;
  pitchDeg: number;
  rollDeg: number;
  weaponLabel: string;
  lockReady: boolean;
}

/**
 * First-person 3D canopy frame, tinted canopy glass, twin live MFD displays,
 * and holographic HUD combiner glass with collimated gun-funnel & pitch ladder.
 */
export class CockpitRig {
  public group = new THREE.Group();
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
      color: 0x0f151e,
      roughness: 0.65,
      metalness: 0.55
    });

    // Lower dash / glare-shield below HUD sightline
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.42, 1.15), frameMat);
    dash.position.set(0, -0.78, -1.02);
    dash.rotation.x = 0.16;
    this.group.add(dash);

    // Side cockpit coamings
    for (const sx of [-1.14, 1.14]) {
      const sidePanel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 1.8), frameMat);
      sidePanel.position.set(sx, -0.58, -0.5);
      sidePanel.rotation.z = sx < 0 ? -0.18 : 0.18;
      this.group.add(sidePanel);
    }

    // Angled canopy bow struts
    const strutGeo = new THREE.BoxGeometry(0.06, 1.68, 0.065);
    const leftStrut = new THREE.Mesh(strutGeo, frameMat);
    leftStrut.position.set(-1.12, 0.14, -0.82);
    leftStrut.rotation.set(-0.22, 0, -0.27);
    this.group.add(leftStrut);

    const rightStrut = new THREE.Mesh(strutGeo, frameMat);
    rightStrut.position.set(1.12, 0.14, -0.82);
    rightStrut.rotation.set(-0.22, 0, 0.27);
    this.group.add(rightStrut);

    // Curved upper canopy arch bow
    const topArch = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.055, 0.08), frameMat);
    topArch.position.set(0, 0.88, -0.68);
    this.group.add(topArch);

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

    // Left live MFD (Attitude & Propulsion)
    this.leftCanvas = document.createElement('canvas');
    this.leftCanvas.width = 256;
    this.leftCanvas.height = 192;
    this.leftCtx = this.leftCanvas.getContext('2d')!;
    this.leftTex = new THREE.CanvasTexture(this.leftCanvas);
    const leftMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.30),
      new THREE.MeshBasicMaterial({ map: this.leftTex, transparent: true, opacity: 0.94 })
    );
    leftMesh.position.set(-0.46, -0.60, -0.54);
    leftMesh.rotation.set(-0.34, 0.12, 0);
    this.group.add(leftMesh);

    // Right live MFD (Weapon Systems & RWR Status)
    this.rightCanvas = document.createElement('canvas');
    this.rightCanvas.width = 256;
    this.rightCanvas.height = 192;
    this.rightCtx = this.rightCanvas.getContext('2d')!;
    this.rightTex = new THREE.CanvasTexture(this.rightCanvas);
    const rightMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.30),
      new THREE.MeshBasicMaterial({ map: this.rightTex, transparent: true, opacity: 0.94 })
    );
    rightMesh.position.set(0.46, -0.60, -0.54);
    rightMesh.rotation.set(-0.34, -0.12, 0);
    this.group.add(rightMesh);

    // Center Holographic HUD Combiner Frame + Collimated 3D Gun-Funnel Glass
    const combinerBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.22), frameMat);
    combinerBase.position.set(0, -0.51, -0.82);
    this.group.add(combinerBase);

    this.hudGlassCanvas = document.createElement('canvas');
    this.hudGlassCanvas.width = 256;
    this.hudGlassCanvas.height = 256;
    this.hudGlassCtx = this.hudGlassCanvas.getContext('2d')!;
    this.hudGlassTex = new THREE.CanvasTexture(this.hudGlassCanvas);

    const hudGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.56),
      new THREE.MeshBasicMaterial({
        map: this.hudGlassTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      })
    );
    hudGlass.position.set(0, -0.14, -0.94);
    hudGlass.rotation.x = -0.18;
    this.group.add(hudGlass);

    this.group.visible = false;
  }

  public update(visible: boolean, warningActive: boolean, time: number, tel?: CockpitTelemetry): void {
    this.group.visible = visible;
    if (!visible) return;
    if (time - this.lastDraw < 0.04 && this.lastDraw >= 0) return;
    this.lastDraw = time;

    const pitch = tel?.pitchDeg ?? 0;
    const roll = tel?.rollDeg ?? 0;
    const throttle = tel?.throttle ?? 0.5;
    const ab = tel?.afterburner ?? false;
    const hp = tel?.hpFrac ?? 1;
    const wpn = tel?.weaponLabel ?? 'HASTA';
    const lock = tel?.lockReady ?? false;

    // 1. Left MFD: Artificial Horizon + Throttle Bar
    const lc = this.leftCtx;
    lc.fillStyle = '#04121b';
    lc.fillRect(0, 0, 256, 192);
    lc.strokeStyle = '#1d4ed8';
    lc.lineWidth = 3;
    lc.strokeRect(4, 4, 248, 184);

    lc.save();
    lc.beginPath();
    lc.rect(18, 28, 152, 136);
    lc.clip();
    lc.translate(94, 96);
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

    // Fixed MFD aircraft symbol
    lc.strokeStyle = '#4ef2a1';
    lc.lineWidth = 2;
    lc.beginPath();
    lc.moveTo(74, 96);
    lc.lineTo(88, 96);
    lc.lineTo(94, 102);
    lc.lineTo(100, 96);
    lc.lineTo(114, 96);
    lc.stroke();

    // Throttle gauge
    lc.fillStyle = '#0b2232';
    lc.fillRect(190, 32, 36, 128);
    const barH = Math.round(throttle * 124);
    lc.fillStyle = ab ? '#f59e0b' : '#22d3ee';
    lc.fillRect(193, 158 - barH, 30, barH);
    lc.fillStyle = '#94a3b8';
    lc.font = 'bold 14px monospace';
    lc.fillText('THR', 194, 24);
    lc.fillStyle = '#38bdf8';
    lc.fillText(`ADI // ${Math.round(tel?.speedKts ?? 0)}KT`, 18, 22);
    this.leftTex.needsUpdate = true;

    // 2. Right MFD: Systems / RWR / Weapon Ready
    const rc = this.rightCtx;
    const blinkAlert = warningActive && Math.floor(time * 8) % 2 === 0;
    rc.fillStyle = blinkAlert ? '#2b090e' : '#041412';
    rc.fillRect(0, 0, 256, 192);
    rc.strokeStyle = blinkAlert ? '#ef4444' : '#10b981';
    rc.lineWidth = 3;
    rc.strokeRect(4, 4, 248, 184);

    // Mini MFD RWR ring
    rc.strokeStyle = 'rgba(78, 242, 161, 0.45)';
    rc.lineWidth = 1.5;
    rc.beginPath();
    rc.arc(128, 98, 52, 0, Math.PI * 2);
    rc.stroke();
    rc.beginPath();
    rc.arc(128, 98, 26, 0, Math.PI * 2);
    rc.stroke();
    const sw = (time * 3.0) % (Math.PI * 2);
    rc.strokeStyle = '#4ef2a1';
    rc.beginPath();
    rc.moveTo(128, 98);
    rc.lineTo(128 + Math.cos(sw) * 52, 98 + Math.sin(sw) * 52);
    rc.stroke();

    rc.fillStyle = blinkAlert ? '#fca5a5' : '#4ef2a1';
    rc.font = 'bold 15px monospace';
    rc.fillText(blinkAlert ? 'RWR: MISSILE!' : `SYS: ${wpn}`, 16, 26);
    rc.fillStyle = hp > 0.35 ? '#4ef2a1' : '#ef4444';
    rc.fillText(`HULL ${Math.round(hp * 100)}%`, 16, 174);
    rc.fillStyle = lock ? '#ef4444' : '#94a3b8';
    rc.fillText(lock ? 'LOCKED' : 'SCAN', 166, 174);
    this.rightTex.needsUpdate = true;

    // 3. Holographic Combiner Glass (3D Gun Funnel + Collimated Reticle)
    const hc = this.hudGlassCtx;
    hc.clearRect(0, 0, 256, 256);
    hc.strokeStyle = 'rgba(78, 242, 161, 0.72)';
    hc.lineWidth = 2;
    // Outer combiner border glow
    hc.strokeRect(6, 6, 244, 244);

    // 20mm Vulcan holographic ballistic gun funnel
    hc.beginPath();
    hc.moveTo(64, 232);
    hc.quadraticCurveTo(102, 146, 118, 128);
    hc.moveTo(192, 232);
    hc.quadraticCurveTo(154, 146, 138, 128);
    hc.stroke();

    // Funnel range ticks
    for (const [ry, hw] of [[150, 14], [180, 28], [212, 46]]) {
      hc.beginPath();
      hc.moveTo(128 - hw, ry);
      hc.lineTo(128 - hw + 10, ry);
      hc.moveTo(128 + hw - 10, ry);
      hc.lineTo(128 + hw, ry);
      hc.stroke();
    }

    // Center gun cross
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
