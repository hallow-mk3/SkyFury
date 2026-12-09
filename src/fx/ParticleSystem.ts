import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  gravity: number;
}

export class ParticleSystem {
  private group = new THREE.Group();
  private particles: Particle[] = [];
  private sphereGeo = new THREE.IcosahedronGeometry(1, 1);

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  public spawnExplosion(pos: THREE.Vector3, scale = 1): void {
    // Bright core flash
    this.addParticle(pos, new THREE.Vector3(), 0xfff3b0, 0.35, 3.5 * scale, 18 * scale, 0);
    // Fireballs
    for (let i = 0; i < 12; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 35 * scale,
        (Math.random() - 0.2) * 30 * scale,
        (Math.random() - 0.5) * 35 * scale
      );
      const color = i % 2 === 0 ? 0xff7b29 : 0xffb703;
      this.addParticle(pos, vel, color, 0.55 + Math.random() * 0.4, 2.5 * scale, 10 * scale, -4);
    }
    // Dark smoke puffs
    for (let i = 0; i < 14; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 26 * scale,
        (6 + Math.random() * 18) * scale,
        (Math.random() - 0.5) * 26 * scale
      );
      this.addParticle(pos, vel, 0x2f3640, 1.3 + Math.random() * 0.8, 3.5 * scale, 15 * scale, 2);
    }
  }

  public spawnSplash(pos: THREE.Vector3, scale = 1): void {
    for (let i = 0; i < 10; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 24 * scale,
        (16 + Math.random() * 24) * scale,
        (Math.random() - 0.5) * 24 * scale
      );
      this.addParticle(new THREE.Vector3(pos.x, 0.5, pos.z), vel, 0xd8eefc, 0.9 + Math.random() * 0.4, 1.8 * scale, 6 * scale, -28);
    }
  }

  public spawnSmokeTrail(pos: THREE.Vector3, color = 0xdde5ed, size = 1.1): void {
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 2.5,
      (Math.random() - 0.5) * 2.5,
      (Math.random() - 0.5) * 2.5
    );
    this.addParticle(pos, vel, color, 0.65, size, size * 3.8, 0.5);
  }

  public spawnHitSpark(pos: THREE.Vector3): void {
    for (let i = 0; i < 4; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 45,
        (Math.random() - 0.5) * 45,
        (Math.random() - 0.5) * 45
      );
      this.addParticle(pos, vel, 0xffd166, 0.25, 0.9, 0.1, -12);
    }
  }

  private addParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: number,
    maxLife: number,
    startScale: number,
    endScale: number,
    gravity: number
  ): void {
    if (this.particles.length > 380) {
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
      gravity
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
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - t) * 0.9);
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
