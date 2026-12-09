import * as THREE from 'three';
import type { BaseJetModelId } from '../types';

export interface NozzleSpec {
  x: number;
  y: number;
  z: number;
  radius: number;
}

const NOZZLE_MAP: Record<BaseJetModelId, NozzleSpec[]> = {
  f22: [
    { x: -0.68, y: 0.22, z: 5.95, radius: 0.36 },
    { x: 0.68, y: 0.22, z: 5.95, radius: 0.36 }
  ],
  su30: [
    { x: -0.96, y: -0.53, z: 7.45, radius: 0.39 },
    { x: 0.96, y: -0.53, z: 7.45, radius: 0.39 }
  ],
  su57: [
    { x: -1.22, y: -0.21, z: 7.95, radius: 0.41 },
    { x: 1.22, y: -0.21, z: 7.95, radius: 0.41 }
  ],
  b2: [
    { x: -1.84, y: 0.53, z: 5.45, radius: 0.34 },
    { x: 1.84, y: 0.53, z: 5.45, radius: 0.34 }
  ]
};

export class AfterburnerRig {
  private group = new THREE.Group();
  private plumeMat: THREE.ShaderMaterial;
  private coreMat: THREE.ShaderMaterial;
  private nozzleRings: THREE.Mesh[] = [];
  private ringMat: THREE.MeshBasicMaterial;
  private plumes: THREE.Mesh[] = [];
  private cores: THREE.Mesh[] = [];

  constructor(parent: THREE.Group, modelId: BaseJetModelId, flameColorHex: number) {
    const nozzles = NOZZLE_MAP[modelId];
    const baseColor = new THREE.Color(flameColorHex);

    this.plumeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.6 },
        uColor: { value: baseColor }
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;

        void main() {
          // vUv.y: 1.0 at nozzle exit, 0.0 at tail tip
          float along = 1.0 - vUv.y;
          float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.35);

          // Mach shock diamonds along exhaust
          float shock = 0.55 + 0.45 * sin(along * 26.0 - uTime * 38.0);
          float fade = pow(1.0 - along, 1.55) * smoothstep(0.0, 0.08, along);
          float flicker = 0.9 + 0.1 * sin(uTime * 57.0 + along * 9.0);

          vec3 hotCore = mix(uColor, vec3(1.0, 0.96, 0.85), pow(1.0 - along, 2.4) * 0.85);
          float alpha = fresnel * fade * shock * flicker * uIntensity;

          gl_FragColor = vec4(hotCore * (1.2 + uIntensity * 0.6), clamp(alpha, 0.0, 0.92));
        }
      `
    });

    this.coreMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.6 },
        uColor: { value: baseColor }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float along = 1.0 - vUv.y;
          float diamonds = smoothstep(0.15, 0.95, sin(along * 30.0 - uTime * 42.0));
          float fade = pow(1.0 - along, 1.9);
          vec3 col = mix(uColor, vec3(1.0), 0.72);
          float alpha = fade * (0.4 + 0.6 * diamonds) * uIntensity;
          gl_FragColor = vec4(col * 1.4, clamp(alpha, 0.0, 0.95));
        }
      `
    });

    const ringMat = new THREE.MeshBasicMaterial({
      color: baseColor.clone().lerp(new THREE.Color(0xffffff), 0.55),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.ringMat = ringMat;

    for (const n of nozzles) {
      // Glowing inner turbine ring sitting flush inside the nozzle
      const ring = new THREE.Mesh(new THREE.CircleGeometry(n.radius * 0.88, 16), ringMat);
      ring.position.set(n.x, n.y, n.z);
      this.group.add(ring);
      this.nozzleRings.push(ring);

      // Outer feathered plasma plume (open-ended tapered cylinder)
      const outerGeo = new THREE.CylinderGeometry(n.radius * 0.96, n.radius * 0.14, 1.0, 14, 8, true);
      outerGeo.translate(0, -0.5, 0);
      outerGeo.rotateX(-Math.PI / 2);
      const outer = new THREE.Mesh(outerGeo, this.plumeMat);
      outer.position.set(n.x, n.y, n.z);
      this.group.add(outer);
      this.plumes.push(outer);

      // Inner Mach shock-diamond core
      const innerGeo = new THREE.CylinderGeometry(n.radius * 0.52, n.radius * 0.06, 1.0, 10, 6, true);
      innerGeo.translate(0, -0.5, 0);
      innerGeo.rotateX(-Math.PI / 2);
      const inner = new THREE.Mesh(innerGeo, this.coreMat);
      inner.position.set(n.x, n.y, n.z);
      this.group.add(inner);
      this.cores.push(inner);
    }

    parent.add(this.group);
    this.update(0, 0.45, false);
  }

  public setFlameColor(hex: number): void {
    const col = new THREE.Color(hex);
    this.plumeMat.uniforms.uColor.value.copy(col);
    this.coreMat.uniforms.uColor.value.copy(col);
    this.ringMat.color.copy(col).lerp(new THREE.Color(0xffffff), 0.55);
  }

  public update(time: number, throttleNorm: number, afterburner: boolean, overdrive = false): void {
    this.plumeMat.uniforms.uTime.value = time;
    this.coreMat.uniforms.uTime.value = time;

    const intensity = afterburner
      ? (overdrive ? 1.35 : 1.12)
      : THREE.MathUtils.clamp(0.28 + throttleNorm * 0.45, 0.25, 0.78);
    this.plumeMat.uniforms.uIntensity.value = intensity;
    this.coreMat.uniforms.uIntensity.value = intensity;

    const len = afterburner
      ? (overdrive ? 7.6 : 6.2) + Math.sin(time * 52) * 0.42
      : 1.7 + throttleNorm * 1.4;
    const radScale = afterburner ? (overdrive ? 1.24 : 1.12) : 0.78;

    for (const p of this.plumes) {
      p.scale.set(radScale, radScale, len);
    }
    for (const c of this.cores) {
      c.scale.set(radScale, radScale, len * 0.88);
    }
  }
}
