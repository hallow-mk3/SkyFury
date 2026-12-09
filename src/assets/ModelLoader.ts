import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { ModelId } from '../types';

export function applyLiveryTint(group: THREE.Group, tintHex?: number): void {
  if (tintHex === undefined) return;
  const tint = new THREE.Color(tintHex);
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) => {
          const cloned = m.clone();
          if ('color' in cloned && (cloned as THREE.MeshStandardMaterial).color) {
            (cloned as THREE.MeshStandardMaterial).color.lerp(tint, 0.72);
          }
          return cloned;
        });
      } else if (mesh.material) {
        const cloned = mesh.material.clone();
        if ('color' in cloned && (cloned as THREE.MeshStandardMaterial).color) {
          (cloned as THREE.MeshStandardMaterial).color.lerp(tint, 0.72);
        }
        mesh.material = cloned;
      }
    }
  });
}

export interface AircraftAnimRig {
  mixer: THREE.AnimationMixer | null;
  gearAction: THREE.AnimationAction | null;
  gearClipDuration: number;
  weaponAction: THREE.AnimationAction | null;
  gearNode: THREE.Object3D | null;
}

export function createAircraftAnimRig(
  id: ModelId,
  group: THREE.Group,
  animations: THREE.AnimationClip[],
  startRetracted: boolean
): AircraftAnimRig {
  const rig: AircraftAnimRig = {
    mixer: null,
    gearAction: null,
    gearClipDuration: 1,
    weaponAction: null,
    gearNode: null
  };

  if (id === 'su57') {
    const bone9 = group.getObjectByName('bone9') ?? null;
    rig.gearNode = bone9;
    if (bone9) bone9.visible = !startRetracted;
    return rig;
  }

  if (animations.length === 0) return rig;

  const mixer = new THREE.AnimationMixer(group);
  rig.mixer = mixer;

  const gearClip = animations.find((a) => {
    const n = a.name.toLowerCase();
    return n.includes('lndg') || n.includes('landing') || n === 'b2';
  });

  if (gearClip) {
    const act = mixer.clipAction(gearClip);
    act.setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true;
    act.play();
    act.paused = true;
    act.time = startRetracted ? gearClip.duration : 0;
    mixer.update(0);
    rig.gearAction = act;
    rig.gearClipDuration = gearClip.duration;
  }

  const wpnClip = animations.find((a) => {
    const n = a.name.toLowerCase();
    return n.includes('wpn') || n.includes('bomb');
  });
  if (wpnClip) {
    const act = mixer.clipAction(wpnClip);
    act.setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true;
    rig.weaponAction = act;
  }

  return rig;
}

export interface LoadedTemplate {

  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  size: THREE.Vector3;
}

interface ModelTransformConfig {
  url: string;
  type: 'gltf' | 'fbx';
  targetLength: number;
  // Local rotation applied to raw mesh so nose points along -Z (Three.js forward)
  rotY: number;
  rotX?: number;
  rotZ?: number;
  // Waterline offset factor (0 = centered, -0.35 = sit partially in water)
  waterlineOffsetY?: number;
}

const MODEL_CONFIGS: Record<ModelId, ModelTransformConfig> = {
  f22: {
    url: './models/f22_raptor.gltf',
    type: 'gltf',
    targetLength: 16,
    rotY: 0
  },
  su30: {
    url: './models/su30.gltf',
    type: 'gltf',
    targetLength: 17,
    rotY: 0
  },
  su57: {
    url: './models/su57.gltf',
    type: 'gltf',
    targetLength: 17,
    rotY: 0
  },
  b2: {
    url: './models/b2_spirit.gltf',
    type: 'gltf',
    targetLength: 30,
    rotY: 0
  },
  nimitz: {
    url: './models/uss_nimitz.gltf',
    type: 'gltf',
    targetLength: 260,
    rotY: 0,
    waterlineOffsetY: 14
  },
  submarine: {
    url: './models/submarine.glb',
    type: 'gltf',
    targetLength: 76,
    rotY: 0,
    waterlineOffsetY: 3.5
  },
  missile: {
    url: './models/hasta_missile.fbx',
    type: 'fbx',
    targetLength: 4.5,
    rotY: 0
  }
};

export class ModelLibrary {
  private templates = new Map<ModelId, LoadedTemplate>();
  public flameTexture: THREE.Texture | null = null;
  private gltfLoader = new GLTFLoader();
  private fbxLoader = new FBXLoader();
  private texLoader = new THREE.TextureLoader();

  public async loadAll(onProgress?: (pct: number, label: string) => void): Promise<void> {
    const entries = Object.entries(MODEL_CONFIGS) as [ModelId, ModelTransformConfig][];
    let done = 0;

    try {
      this.flameTexture = await this.texLoader.loadAsync('./models/JetFlame_Color.png');
      this.flameTexture.colorSpace = THREE.SRGBColorSpace;
    } catch {
      this.flameTexture = null;
    }

    for (const [id, cfg] of entries) {
      if (onProgress) {
        onProgress(Math.round((done / entries.length) * 100), `Loading ${id.toUpperCase()}...`);
      }

      try {
        if (cfg.type === 'gltf') {
          const gltf: GLTF = await this.gltfLoader.loadAsync(cfg.url);
          const normalized = this.normalizeModel(gltf.scene, cfg);
          this.templates.set(id, {
            scene: normalized.group,
            animations: gltf.animations || [],
            size: normalized.size
          });
        } else {
          const fbx = await this.fbxLoader.loadAsync(cfg.url);
          const preBox = new THREE.Box3().setFromObject(fbx);
          const preSize = new THREE.Vector3();
          preBox.getSize(preSize);
          // Align longest axis of missile along Z
          if (preSize.x > preSize.z && preSize.x >= preSize.y) {
            cfg.rotY = Math.PI / 2;
          } else if (preSize.y > preSize.z && preSize.y > preSize.x) {
            cfg.rotX = Math.PI / 2;
          }
          const normalized = this.normalizeModel(fbx, cfg);
          const flameMat = new THREE.MeshBasicMaterial({
            color: 0xffb703,
            map: this.flameTexture ?? undefined,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide
          });
          const flameGeo = new THREE.ConeGeometry(0.28, 2.2, 8, 1, true);
          flameGeo.rotateX(Math.PI / 2);
          const flame = new THREE.Mesh(flameGeo, flameMat);
          flame.position.set(0, 0, cfg.targetLength * 0.5 + 0.9);
          normalized.group.add(flame);

          this.templates.set(id, {
            scene: normalized.group,
            animations: fbx.animations || [],
            size: normalized.size
          });
        }
      } catch (err) {
        console.warn(`Failed loading model ${id}, creating fallback mesh`, err);
        const fallback = this.createFallback(id, cfg.targetLength);
        this.templates.set(id, {
          scene: fallback,
          animations: [],
          size: new THREE.Vector3(cfg.targetLength * 0.5, cfg.targetLength * 0.2, cfg.targetLength)
        });
      }

      done++;
    }

    if (onProgress) {
      onProgress(100, 'Ready for catapult launch');
    }
  }

  private normalizeModel(raw: THREE.Object3D, cfg: ModelTransformConfig): { group: THREE.Group; size: THREE.Vector3 } {
    raw.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && 'side' in m) {
            m.needsUpdate = true;
          }
        }
      }
    });

    // Wrap raw model in an orientation pivot so we can measure its rotated bounding box
    const orientGroup = new THREE.Group();
    orientGroup.add(raw);
    orientGroup.rotation.set(cfg.rotX ?? 0, cfg.rotY, cfg.rotZ ?? 0);
    orientGroup.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(orientGroup);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = cfg.targetLength / maxDim;

    const scaledRoot = new THREE.Group();
    orientGroup.scale.setScalar(scale);
    orientGroup.position.set(-center.x * scale, -center.y * scale + (cfg.waterlineOffsetY ?? 0), -center.z * scale);
    scaledRoot.add(orientGroup);
    scaledRoot.updateMatrixWorld(true);

    const finalBox = new THREE.Box3().setFromObject(scaledRoot);
    const finalSize = new THREE.Vector3();
    finalBox.getSize(finalSize);

    return { group: scaledRoot, size: finalSize };
  }

  private createFallback(id: ModelId, len: number): THREE.Group {
    const g = new THREE.Group();
    if (id === 'missile') {
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.16, len, 8),
        new THREE.MeshStandardMaterial({ color: 0xd8dee9, metalness: 0.6, roughness: 0.3 })
      );
      body.rotation.x = Math.PI / 2;
      g.add(body);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.14, 0.7, 8),
        new THREE.MeshStandardMaterial({ color: 0xbf616a, metalness: 0.4, roughness: 0.4 })
      );
      cone.rotation.x = -Math.PI / 2;
      cone.position.z = -len * 0.5 - 0.35;
      g.add(cone);
    } else {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(len * 0.6, len * 0.18, len),
        new THREE.MeshStandardMaterial({ color: 0x5c6b7a, metalness: 0.5, roughness: 0.5 })
      );
      g.add(body);
    }
    return g;
  }

  public instantiate(id: ModelId): { group: THREE.Group; animations: THREE.AnimationClip[]; size: THREE.Vector3 } {
    const tpl = this.templates.get(id);
    if (!tpl) {
      throw new Error(`Model ${id} not loaded`);
    }
    const cloned = SkeletonUtils.clone(tpl.scene) as THREE.Group;
    return {
      group: cloned,
      animations: tpl.animations,
      size: tpl.size.clone()
    };
  }
}
