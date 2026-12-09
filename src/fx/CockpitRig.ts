import * as THREE from 'three';

/**
 * First-person 3D canopy frame, glare-shield, and twin MFD displays attached around cockpit camera.
 */
export class CockpitRig {
  public group = new THREE.Group();
  private mfdMats: THREE.MeshBasicMaterial[] = [];

  constructor() {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x111720,
      roughness: 0.75,
      metalness: 0.45
    });

    // Lower dash / glare-shield below HUD sightline
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.42, 1.1), frameMat);
    dash.position.set(0, -0.78, -1.05);
    dash.rotation.x = 0.16;
    this.group.add(dash);

    // Angled left & right canopy struts
    const strutGeo = new THREE.BoxGeometry(0.065, 1.65, 0.07);
    const leftStrut = new THREE.Mesh(strutGeo, frameMat);
    leftStrut.position.set(-1.12, 0.15, -0.82);
    leftStrut.rotation.set(-0.22, 0, -0.26);
    this.group.add(leftStrut);

    const rightStrut = new THREE.Mesh(strutGeo, frameMat);
    rightStrut.position.set(1.12, 0.15, -0.82);
    rightStrut.rotation.set(-0.22, 0, 0.26);
    this.group.add(rightStrut);

    // Upper canopy arch bar
    const topArch = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.06, 0.08), frameMat);
    topArch.position.set(0, 0.88, -0.68);
    this.group.add(topArch);

    // Twin glowing MFD glass panels on lower console
    const mfdGeo = new THREE.PlaneGeometry(0.38, 0.24);
    for (const sx of [-0.48, 0.48]) {
      const m = new THREE.MeshBasicMaterial({
        color: sx < 0 ? 0x1e6091 : 0x185c4b,
        transparent: true,
        opacity: 0.85
      });
      this.mfdMats.push(m);
      const screen = new THREE.Mesh(mfdGeo, m);
      screen.position.set(sx, -0.62, -0.52);
      screen.rotation.x = -0.35;
      this.group.add(screen);
    }

    this.group.visible = false;
  }

  public update(visible: boolean, warningActive: boolean, time: number): void {
    this.group.visible = visible;
    if (!visible) return;
    if (warningActive && Math.floor(time * 8) % 2 === 0) {
      this.mfdMats[1].color.setHex(0xef4444);
    } else {
      this.mfdMats[0].color.setHex(0x2874a6);
      this.mfdMats[1].color.setHex(0x1f7a5c);
    }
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
