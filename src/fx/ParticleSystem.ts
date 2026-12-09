import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  gravity: number;
  additive?: boolean;
}

export class ParticleSystem {
  private group = new THREE.Group();
  private particles: Particle[] = [];
  private sphereGeo = new THREE.IcosahedronGeometry(1, 1);
  private ringGeo = new THREE.TorusGeometry(1, 0.085, 8, 28);

  constructor(scene: THREE.Scene) {
    this.ringGeo.rotateX(Math.PI / 2);
    scene.add(this.group);
  }

  public spawnShockRing(pos: THREE.Vector3, maxScale = 22, color = 0xffe4b5, duration = 0.45): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(1.2);
    this.group.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3(),
      life: duration,
      maxLife: duration,
      startScale: 1.2,
      endScale: maxScale,
      gravity: 0,
      additive: true
    });
  }

  public spawnExplosion(pos: THREE.Vector3, scale = 1): void {
    // Expanding additive shockwave ring
    this.spawnShockRing(pos, 18 * scale, 0xffd28a, 0.48);

    // Superheated plasma flash core
    this.addParticle(pos, new THREE.Vector3(), 0xffffff, 0.28, 3.8 * scale, 16 * scale, 0, true);
    this.addParticle(pos, new THREE.Vector3(), 0xffb703, 0.42, 3.0 * scale, 19 * scale, 0, true);

    // Swirling fireballs
    for (let i = 0; i < 14; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 38 * scale,
        (Math.random() - 0.15) * 34 * scale,
        (Math.random() - 0.5) * 38 * scale
      );
      const color = i % 3 === 0 ? 0xff4500 : i % 2 === 0 ? 0xff7b29 : 0xffbe0b;
      this.addParticle(pos, vel, color, 0.5 + Math.random() * 0.45, 2.2 * scale, 10 * scale, -6, true);
    }

    // Glowing flying embers / debris sparks
    for (let i = 0; i < 12; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 95 * scale,
        (Math.random() - 0.1) * 70 * scale,
        (Math.random() - 0.5) * 95 * scale
      );
      this.addParticle(pos, vel, 0xffe066, 0.65 + Math.random() * 0.4, 0.9 * scale, 0.12, -26, true);
    }

    // Dark billowing smoke column
    for (let i = 0; i < 14; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 24 * scale,
        (8 + Math.random() * 22) * scale,
        (Math.random() - 0.5) * 24 * scale
      );
      this.addParticle(pos, vel, 0x262c35, 1.45 + Math.random() * 0.85, 3.5 * scale, 16 * scale, 2.5, false);
    }
  }

  public spawnSplash(pos: THREE.Vector3, scale = 1): void {
    this.spawnShockRing(new THREE.Vector3(pos.x, pos.y + 0.6, pos.z), 14 * scale, 0xcbeafe, 0.55);
    for (let i = 0; i < 12; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 26 * scale,
        (18 + Math.random() * 26) * scale,
        (Math.random() - 0.5) * 26 * scale
      );
      this.addParticle(new THREE.Vector3(pos.x, pos.y + 0.5, pos.z), vel, 0xe0f2fe, 0.9 + Math.random() * 0.4, 1.8 * scale, 6.5 * scale, -30, false);
    }
  }

  public spawnSprayWake(pos: THREE.Vector3, fwd: THREE.Vector3): void {
    for (const side of [-1, 1]) {
      const vel = new THREE.Vector3(
        -fwd.x * 16 + side * (8 + Math.random() * 10),
        7 + Math.random() * 8,
        -fwd.z * 16 + side * (8 + Math.random() * 10)
      );
      this.addParticle(pos, vel, 0xe0f7ff, 0.55, 1.6, 5.2, -16, false);
    }
  }

  public spawnSmokeTrail(pos: THREE.Vector3, color = 0xdde5ed, size = 1.1): void {
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 2.8,
      (Math.random() - 0.5) * 2.8,
      (Math.random() - 0.5) * 2.8
    );
    this.addParticle(pos, vel, color, 0.72, size, size * 4.0, 0.6, false);
  }

  public spawnHitSpark(pos: THREE.Vector3, color = 0xffd166): void {
    for (let i = 0; i < 6; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 55,
        (Math.random() - 0.5) * 55,
        (Math.random() - 0.5) * 55
      );
      this.addParticle(pos, vel, color, 0.28, 1.15, 0.1, -14, true);
    }
  }

  private addParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: number,
    maxLife: number,
    startScale: number,
    endScale: number,
    gravity: number,
    additive = false
  ): void {
    if (this.particles.length > 480) {
      const oldest = this.particles.shift();
      if (oldest) {
        this.group.remove(oldest.mesh);
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.sphereGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(startScale);
    this.group.add(mesh);
    this.particles.push({
      mesh,
      vel,
      life: maxLife,
      maxLife,
      startScale,
      endScale,
      gravity,
      additive
    });
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.vel.y += p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const s = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.mesh.scale.setScalar(s);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.92);
    }
  }

  public clear(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
  }
}
