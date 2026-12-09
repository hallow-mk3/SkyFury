import * as THREE from 'three';

const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2b3440, metalness: 0.65, roughness: 0.35 });
const bandMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.4, roughness: 0.4 });
const finMat = new THREE.MeshStandardMaterial({ color: 0x1e252e, metalness: 0.7, roughness: 0.4 });
const rocketBodyMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.55, roughness: 0.35 });
const rocketFlameMat = new THREE.MeshBasicMaterial({ color: 0xff8c24 });

const jdamBodyGeo = new THREE.CylinderGeometry(0.42, 0.38, 3.4, 10);
jdamBodyGeo.rotateX(Math.PI / 2);
const jdamNoseGeo = new THREE.SphereGeometry(0.42, 10, 8);
const jdamBandGeo = new THREE.CylinderGeometry(0.435, 0.435, 0.35, 10);
jdamBandGeo.rotateX(Math.PI / 2);
const jdamFinGeo = new THREE.BoxGeometry(1.5, 0.06, 0.85);

const rktBodyGeo = new THREE.CylinderGeometry(0.18, 0.18, 2.4, 8);
rktBodyGeo.rotateX(Math.PI / 2);
const rktConeGeo = new THREE.ConeGeometry(0.18, 0.55, 8);
rktConeGeo.rotateX(-Math.PI / 2);
const rktFinGeo = new THREE.BoxGeometry(0.62, 0.04, 0.42);
const rktFlameGeo = new THREE.ConeGeometry(0.16, 0.9, 6);
rktFlameGeo.rotateX(Math.PI / 2);

const torpBodyGeo = new THREE.CylinderGeometry(0.65, 0.6, 6.2, 10);
torpBodyGeo.rotateX(Math.PI / 2);
const torpNoseGeo = new THREE.SphereGeometry(0.65, 10, 8);

export function createJdamMesh(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(jdamBodyGeo, bodyMat));

  const nose = new THREE.Mesh(jdamNoseGeo, bodyMat);
  nose.position.z = -1.7;
  g.add(nose);

  const band = new THREE.Mesh(jdamBandGeo, bandMat);
  band.position.z = -0.9;
  g.add(band);

  // Swept strake & tail cruciform fins
  const finH = new THREE.Mesh(jdamFinGeo, finMat);
  finH.position.z = 1.25;
  g.add(finH);

  const finV = new THREE.Mesh(jdamFinGeo, finMat);
  finV.rotation.z = Math.PI / 2;
  finV.position.z = 1.25;
  g.add(finV);

  return g;
}

export function createRocketMesh(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(rktBodyGeo, rocketBodyMat));

  const cone = new THREE.Mesh(rktConeGeo, bandMat);
  cone.position.z = -1.45;
  g.add(cone);

  const finH = new THREE.Mesh(rktFinGeo, finMat);
  finH.position.z = 0.95;
  g.add(finH);

  const finV = new THREE.Mesh(rktFinGeo, finMat);
  finV.rotation.z = Math.PI / 2;
  finV.position.z = 0.95;
  g.add(finV);

  const flame = new THREE.Mesh(rktFlameGeo, rocketFlameMat);
  flame.position.z = 1.6;
  g.add(flame);

  return g;
}

export function createTorpedoMesh(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(torpBodyGeo, finMat));

  const nose = new THREE.Mesh(torpNoseGeo, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  nose.position.z = -3.1;
  g.add(nose);

  return g;
}

const hullMat = new THREE.MeshStandardMaterial({ color: 0x4b5763, metalness: 0.45, roughness: 0.55 });
const deckMat = new THREE.MeshStandardMaterial({ color: 0x2a333d, metalness: 0.35, roughness: 0.7 });
const superMat = new THREE.MeshStandardMaterial({ color: 0x5c6977, metalness: 0.4, roughness: 0.5 });

export function createEscortDestroyerMesh(): THREE.Group {
  const g = new THREE.Group();

  // Main hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(14, 7.5, 96), hullMat);
  hull.position.y = 2.0;
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  // Tapered bow
  const bow = new THREE.Mesh(new THREE.ConeGeometry(9.8, 26, 4), hullMat);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1.0, 1.0, 0.52);
  bow.position.set(0, 2.2, -57);
  g.add(bow);

  // Dark flight deck & foredeck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(13, 0.5, 92), deckMat);
  deck.position.set(0, 5.8, 0);
  g.add(deck);

  // Bridge superstructure
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(9.5, 8.5, 28), superMat);
  bridge.position.set(0, 10.0, -10);
  bridge.castShadow = true;
  g.add(bridge);

  // Radar mast
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.4, 12, 6), superMat);
  mast.position.set(0, 19.5, -12);
  g.add(mast);

  // Aft funnel & CIWS turret
  const funnel = new THREE.Mesh(new THREE.BoxGeometry(6, 5.5, 10), deckMat);
  funnel.position.set(0, 8.5, 16);
  g.add(funnel);

  const turret = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.5, 4), superMat);
  turret.position.set(0, 7.2, -34);
  g.add(turret);

  return g;
}

const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.92, metalness: 0.08, flatShading: true });
const mossMat = new THREE.MeshStandardMaterial({ color: 0x2d4a36, roughness: 0.9, metalness: 0.04, flatShading: true });
const sandMat = new THREE.MeshStandardMaterial({ color: 0x8b7e66, roughness: 0.95, metalness: 0.0 });
const foamRingMat = new THREE.MeshBasicMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.32, side: THREE.DoubleSide });

export function createIslandMesh(seed: number, scale = 1.0): THREE.Group {
  const g = new THREE.Group();

  // Surf foam shoreline halo
  const foam = new THREE.Mesh(new THREE.RingGeometry(52, 68, 22), foamRingMat);
  foam.rotation.x = -Math.PI / 2;
  foam.position.y = 0.8;
  g.add(foam);

  // Coastal sand shelf
  const shelf = new THREE.Mesh(new THREE.CylinderGeometry(38, 56, 7, 11), sandMat);
  shelf.position.y = 1.5;
  shelf.receiveShadow = true;
  g.add(shelf);

  // Main plateau + volcanic sea-stack spire
  const plateau = new THREE.Mesh(new THREE.CylinderGeometry(28, 40, 14, 9), mossMat);
  plateau.position.y = 9;
  plateau.castShadow = true;
  plateau.receiveShadow = true;
  g.add(plateau);

  const spires = 2 + (seed % 3);
  for (let i = 0; i < spires; i++) {
    const rad = 11 + ((seed + i * 3) % 7);
    const h = 24 + ((seed * 5 + i * 11) % 34);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 7), i === 0 ? rockMat : mossMat);
    const ang = (i / spires) * Math.PI * 2 + seed;
    spire.position.set(Math.cos(ang) * (i === 0 ? 6 : 16), 14 + h * 0.42, Math.sin(ang) * (i === 0 ? 6 : 16));
    spire.castShadow = true;
    spire.receiveShadow = true;
    g.add(spire);
  }

  g.scale.setScalar(scale);
  return g;
}

export function createSamBatteryMesh(): THREE.Group {
  const g = new THREE.Group();
  const bunkerMat = new THREE.MeshStandardMaterial({ color: 0x3f464e, metalness: 0.5, roughness: 0.6 });
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x5d6b52, metalness: 0.4, roughness: 0.5 });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 9.2, 4.5, 8), bunkerMat);
  base.castShadow = true;
  g.add(base);

  const radarDish = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3.2, 0.8), superMat);
  radarDish.position.set(0, 5.2, -1.8);
  g.add(radarDish);

  for (const sx of [-2.4, 2.4]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 6.2, 8), tubeMat);
    tube.rotation.x = Math.PI * 0.3;
    tube.position.set(sx, 4.4, 1.5);
    g.add(tube);
  }

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  beacon.position.set(0, 7.6, -1.8);
  g.add(beacon);

  return g;
}

export function createWakeMesh(width: number, length: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, length, 1, 1);
  geo.rotateX(-Math.PI / 2);

  // Procedural feathered V-wake texture
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, 'rgba(225, 245, 255, 0.58)');
  grad.addColorStop(0.45, 'rgba(200, 235, 255, 0.28)');
  grad.addColorStop(1.0, 'rgba(180, 225, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(48, 0);
  ctx.lineTo(80, 0);
  ctx.lineTo(124, 256);
  ctx.lineTo(4, 256);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.9, length * 0.55);
  return mesh;
}

export function createCruiserMesh(): THREE.Group {
  const g = new THREE.Group();

  // Armored guided-missile cruiser hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(20, 9.5, 138), hullMat);
  hull.position.y = 2.5;
  hull.castShadow = true;
  hull.receiveShadow = true;
  g.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(14, 34, 4), hullMat);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1.0, 1.0, 0.55);
  bow.position.set(0, 2.8, -82);
  g.add(bow);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(18.5, 0.7, 132), deckMat);
  deck.position.set(0, 7.4, 0);
  g.add(deck);

  // Command citadel + phased-array mast
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(13, 12, 34), superMat);
  bridge.position.set(0, 13.5, -14);
  bridge.castShadow = true;
  g.add(bridge);

  const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.6, 15, 6), superMat);
  radarMast.position.set(0, 25, -16);
  g.add(radarMast);

  const glowMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 8), glowMat);
  beacon.position.set(0, 33, -16);
  g.add(beacon);

  // Forward & Aft naval gun turrets + VLS missile cells
  for (const tz of [-46, 44]) {
    const turret = new THREE.Mesh(new THREE.BoxGeometry(6, 3.8, 7), superMat);
    turret.position.set(0, 9.5, tz);
    g.add(turret);
  }
  const vls = new THREE.Mesh(new THREE.BoxGeometry(9, 1.8, 16), deckMat);
  vls.position.set(0, 8.2, 16);
  g.add(vls);

  return g;
}

export function createTankerRingMesh(): THREE.Group {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(
    new THREE.TorusGeometry(42, 1.1, 10, 48),
    new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending })
  );
  g.add(outer);
  const inner = new THREE.Mesh(
    new THREE.TorusGeometry(30, 0.65, 8, 40),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending })
  );
  g.add(inner);
  return g;
}

export function createSupplyPodMesh(): THREE.Group {
  const g = new THREE.Group();
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(5.5, 5.5, 5.5),
    new THREE.MeshStandardMaterial({ color: 0x10b981, metalness: 0.35, roughness: 0.45 })
  );
  g.add(crate);

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(4.2, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending })
  );
  g.add(core);

  const chute = new THREE.Mesh(
    new THREE.SphereGeometry(9.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, side: THREE.DoubleSide, roughness: 0.85 })
  );
  chute.position.y = 14;
  g.add(chute);

  return g;
}
