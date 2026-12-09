import * as THREE from 'three';
import type { WeatherMode } from '../types';

interface BuoyItem {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  beaconMat: THREE.MeshBasicMaterial;
}

export interface BuoyancyPose {
  y: number;
  pitch: number;
  roll: number;
}

// Broad rolling ocean swells (smooth on all distances, zero jagged vertex popping)
const GERSTNER_WAVES: [number, number, number, number][] = [
  [0.86, 0.51, 0.14, 290.0],
  [0.42, -0.91, 0.11, 185.0],
  [-0.76, 0.65, 0.08, 125.0]
];

export class OceanSkyEnvironment {
  public group = new THREE.Group();
  public sunDirection = new THREE.Vector3(0.45, 0.28, -0.85).normalize();
  public sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private oceanMat: THREE.ShaderMaterial;
  private oceanMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private clouds: THREE.Group;
  private cloudMat: THREE.MeshStandardMaterial;
  private cloudUnderMat: THREE.MeshStandardMaterial;
  private cloudClusters: { group: THREE.Group; offsetX: number; offsetZ: number; baseY: number; driftX: number; driftZ: number }[] = [];
  private sunGlare: THREE.Sprite;
  private sunGlareMat: THREE.SpriteMaterial;
  private lightningTimer = 7.5;
  private lightningFlash = 0;
  private baseSunIntensity = 2.15;
  private baseHemiIntensity = 1.25;
  private baseSkyTop = new THREE.Color(0x13273b);
  private baseSkyMid = new THREE.Color(0x3b5b75);
  private scene: THREE.Scene;
  private waveAmp = 1.15;
  private currentWeather: WeatherMode = 'storm';

  private buoys: BuoyItem[] = [];
  private rainGroup = new THREE.Group();
  private rainMesh: THREE.InstancedMesh;
  private rainDrops: { x: number; y: number; z: number; speed: number; len: number }[] = [];
  private dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    scene.fog = new THREE.FogExp2(0x5d7a92, 0.00021);

    this.hemiLight = new THREE.HemisphereLight(0x9cb8cf, 0x092434, 1.25);
    this.group.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe7c4, 2.35);
    this.sunLight.position.copy(this.sunDirection).multiplyScalar(1200);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 100;
    this.sunLight.shadow.camera.far = 2600;
    const d = 320;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: this.sunDirection.clone() },
        uTopColor: { value: new THREE.Color(0x13273b) },
        uMidColor: { value: new THREE.Color(0x3b5b75) },
        uHorizonColor: { value: new THREE.Color(0x708ca3) },
        uSunColor: { value: new THREE.Color(0xffc978) }
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, pow(h, 0.48));
          col = mix(col, uTopColor, smoothstep(0.18, 0.85, h));

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 16.0) * 0.38;
          col += vec3(1.0, 0.95, 0.84) * smoothstep(0.9988, 0.9997, sunDot) * 1.4;
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(7800, 28, 18), this.skyMat);
    this.group.add(skyMesh);

    // Non-linear radial-dense ocean mesh: ultra-fine triangles near camera/carrier, seamless to 9km horizon
    const segs = 160;
    const oceanGeo = new THREE.PlaneGeometry(2, 2, segs, segs);
    oceanGeo.rotateX(-Math.PI / 2);
    const posAttr = oceanGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const ux = posAttr.getX(i); // -1 .. 1
      const uz = posAttr.getZ(i); // -1 .. 1
      const wx = Math.sign(ux) * Math.pow(Math.abs(ux), 2.15) * 9000;
      const wz = Math.sign(uz) * Math.pow(Math.abs(uz), 2.15) * 9000;
      posAttr.setXYZ(i, wx, 0, wz);
    }
    oceanGeo.computeVertexNormals();

    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uWaveAmp: { value: this.waveAmp },
        uSunDir: { value: this.sunDirection.clone() },
        uDeepColor: { value: new THREE.Color(0x051c2e) },
        uShallowColor: { value: new THREE.Color(0x0d3d57) },
        uSssColor: { value: new THREE.Color(0x1f8f94) },
        uSkyColor: { value: new THREE.Color(0x6c889e) },
        uSunSpecColor: { value: new THREE.Color(0xffc97a) },
        uFogDensity: { value: 0.0002 }
      },
      vertexShader: `
        uniform float uTime;
        uniform float uWaveAmp;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vWaveH;

        vec3 gerstnerWave(vec4 wave, vec3 p, float atten, inout vec3 tangent, inout vec3 binormal) {
          float steepness = wave.z * uWaveAmp * atten;
          float wavelength = wave.w;
          float k = 6.2831853 / wavelength;
          float c = sqrt(9.8 / k) * 1.15;
          vec2 d = normalize(wave.xy);
          float f = k * (dot(d, p.xz) - c * uTime);
          float a = steepness / k;

          tangent += vec3(
            -d.x * d.x * (steepness * sin(f)),
            d.x * (steepness * cos(f)),
            -d.x * d.y * (steepness * sin(f))
          );
          binormal += vec3(
            -d.x * d.y * (steepness * sin(f)),
            d.y * (steepness * cos(f)),
            -d.y * d.y * (steepness * sin(f))
          );
          return vec3(d.x * (a * cos(f)), a * sin(f), d.y * (a * cos(f)));
        }

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float camDist = length(wp.xz - cameraPosition.xz);
          // Smoothly attenuate vertex displacement far away so horizon triangles stay flat & alias-free
          float atten = 1.0 - smoothstep(1400.0, 3800.0, camDist);

          vec3 tangent = vec3(1.0, 0.0, 0.0);
          vec3 binormal = vec3(0.0, 0.0, 1.0);
          vec3 offset = vec3(0.0);

          offset += gerstnerWave(vec4(0.86, 0.51, 0.14, 290.0), wp.xyz, atten, tangent, binormal);
          offset += gerstnerWave(vec4(0.42, -0.91, 0.11, 185.0), wp.xyz, atten, tangent, binormal);
          offset += gerstnerWave(vec4(-0.76, 0.65, 0.08, 125.0), wp.xyz, atten, tangent, binormal);

          wp.xyz += offset;
          vWaveH = offset.y;
          vNormalW = normalize(cross(binormal, tangent));
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSssColor;
        uniform vec3 uSkyColor;
        uniform vec3 uSunSpecColor;
        uniform float uFogDensity;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vWaveH;

        // Multi-octave rotational sea wave height/gradient (eliminates grid patterns & looks sharp from any altitude)
        vec2 waveOctave(vec2 p, vec2 dir, float freq, float speed) {
          float phase = dot(p, dir) * freq + uTime * speed;
          float s = sin(phase);
          float c = cos(phase);
          // Asymmetric sharp crest wave shape
          float w = exp(s * 0.85 - 0.85);
          float dw = w * 0.85 * c * freq;
          return vec2(w, dw);
        }

        void main() {
          vec2 p = vWorldPos.xz;
          float dist = length(cameraPosition - vWorldPos);
          // Fade out high-frequency normal detail smoothly with distance to prevent shimmer
          float detailFade = 1.0 - smoothstep(400.0, 4200.0, dist);

          vec2 grad = vec2(0.0);
          float foamAccum = 0.0;

          // 6 rotated directional wave octaves (from 42m swells down to 2.8m ripples)
          vec2 dirs[6];
          dirs[0] = normalize(vec2(0.82, 0.57));
          dirs[1] = normalize(vec2(-0.54, 0.84));
          dirs[2] = normalize(vec2(0.31, -0.95));
          dirs[3] = normalize(vec2(-0.91, -0.41));
          dirs[4] = normalize(vec2(0.68, -0.73));
          dirs[5] = normalize(vec2(-0.22, 0.97));

          float freqs[6];
          freqs[0] = 0.14;
          freqs[1] = 0.24;
          freqs[2] = 0.43;
          freqs[3] = 0.78;
          freqs[4] = 1.45;
          freqs[5] = 2.4;

          float amps[6];
          amps[0] = 0.95;
          amps[1] = 0.65;
          amps[2] = 0.42;
          amps[3] = 0.24 * detailFade;
          amps[4] = 0.12 * detailFade;
          amps[5] = 0.06 * detailFade;

          float speeds[6];
          speeds[0] = 1.4;
          speeds[1] = 1.9;
          speeds[2] = -2.3;
          speeds[3] = 2.9;
          speeds[4] = -3.4;
          speeds[5] = 4.1;

          for (int i = 0; i < 6; i++) {
            vec2 o = waveOctave(p, dirs[i], freqs[i], speeds[i]);
            grad += dirs[i] * (o.y * amps[i]);
            foamAccum += o.x * amps[i];
          }

          vec3 N = normalize(vNormalW + vec3(-grad.x * 0.48, 0.0, -grad.y * 0.48));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          // Fresnel sky reflection
          float NdotV = max(dot(N, V), 0.0);
          float fresnel = 0.03 + 0.94 * pow(1.0 - NdotV, 4.2);

          // Rich depth + subsurface crest scattering
          vec3 waterBody = mix(uDeepColor, uShallowColor, clamp(vWaveH * 0.15 + foamAccum * 0.28, 0.0, 1.0));
          float crestMask = smoothstep(0.6, 4.2, vWaveH + foamAccum * 0.7);
          float backlit = pow(max(dot(V, -L + N * 0.55), 0.0), 2.2);
          waterBody += uSssColor * crestMask * (0.28 + backlit * 0.75);

          vec3 col = mix(waterBody, uSkyColor * 0.92, clamp(fresnel, 0.0, 0.88));

          // Crisp directional sun glints across micro-waves
          vec3 H = normalize(L + V);
          float specTight = pow(max(dot(N, H), 0.0), 260.0);
          float specBroad = pow(max(dot(N, H), 0.0), 24.0);
          col += uSunSpecColor * specTight * 2.1;
          col += uSunSpecColor * specBroad * 0.12;

          // Natural whitecap foam on combined wave peaks
          float whitecap = smoothstep(2.05, 3.1, foamAccum + vWaveH * 0.22) * (0.35 + 0.65 * detailFade);
          col = mix(col, vec3(0.84, 0.91, 0.96), clamp(whitecap * 0.75, 0.0, 0.85));

          // Atmospheric horizon haze
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uSkyColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    this.oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.oceanMesh.receiveShadow = true;
    this.group.add(this.oceanMesh);

    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0x677c8f,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    });
    this.cloudUnderMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d5e,
      roughness: 0.98,
      metalness: 0.0,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    this.clouds = this.createClouds();
    this.group.add(this.clouds);

    this.sunGlareMat = new THREE.SpriteMaterial({
      map: this.createSunGlareTexture(),
      color: 0xffd28a,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false
    });
    this.sunGlare = new THREE.Sprite(this.sunGlareMat);
    this.sunGlare.scale.set(2200, 2200, 1);
    this.group.add(this.sunGlare);

    this.createNavigationBuoys();
    this.rainMesh = this.createRainSystem();
    this.group.add(this.rainGroup);

    scene.add(this.group);
    this.setWeather('storm');
  }

  private createNavigationBuoys(): void {
    const positions: [number, number][] = [
      [-155, -180],
      [175, -340],
      [-210, 190]
    ];
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc93b2b, roughness: 0.45, metalness: 0.3 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a222c, roughness: 0.7, metalness: 0.5 });

    for (const [bx, bz] of positions) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 2.4, 10), darkMat);
      g.add(base);

      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 7.5, 4), redMat);
      tower.position.y = 4.6;
      g.add(tower);

      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.4, 1.7), beaconMat);
      lamp.position.y = 7.8;
      g.add(lamp);

      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.8, 6), darkMat);
      spire.position.y = 10.2;
      g.add(spire);

      g.position.set(bx, 0, bz);
      this.group.add(g);
      this.buoys.push({ group: g, baseX: bx, baseZ: bz, beaconMat });
    }
  }

  private createRainSystem(): THREE.InstancedMesh {
    const count = 220;
    const geo = new THREE.ConeGeometry(0.07, 1.5, 4);
    geo.rotateX(Math.PI);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x455a6e,
      transparent: true,
      opacity: 0.42
    });
    const inst = new THREE.InstancedMesh(geo, mat, count);
    inst.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 140,
        y: Math.random() * 80,
        z: (Math.random() - 0.5) * 140,
        speed: 95 + Math.random() * 45,
        len: 0.9 + Math.random() * 0.8
      });
    }
    this.rainGroup.add(inst);
    return inst;
  }

  public sampleWaveHeight(x: number, z: number, time: number): number {
    let y = 0;
    for (const [dx, dz, steep, wl] of GERSTNER_WAVES) {
      const len = Math.hypot(dx, dz);
      const nx = dx / len;
      const nz = dz / len;
      const k = (Math.PI * 2) / wl;
      const c = Math.sqrt(9.8 / k) * 1.15;
      const f = k * (nx * x + nz * z - c * time);
      const a = (steep * this.waveAmp) / k;
      y += a * Math.sin(f);
    }
    return y;
  }

  public sampleHullBuoyancy(
    x: number,
    z: number,
    fwdX: number,
    fwdZ: number,
    halfLen: number,
    halfBeam: number,
    time: number
  ): BuoyancyPose {
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const hBow = this.sampleWaveHeight(x + fwdX * halfLen, z + fwdZ * halfLen, time);
    const hStern = this.sampleWaveHeight(x - fwdX * halfLen, z - fwdZ * halfLen, time);
    const hPort = this.sampleWaveHeight(x - rightX * halfBeam, z - rightZ * halfBeam, time);
    const hStbd = this.sampleWaveHeight(x + rightX * halfBeam, z + rightZ * halfBeam, time);

    const y = (hBow + hStern + hPort + hStbd) * 0.25;
    const pitch = Math.atan2(hBow - hStern, halfLen * 2);
    const roll = Math.atan2(hPort - hStbd, halfBeam * 2);
    return { y, pitch, roll };
  }

  public setWeather(mode: WeatherMode): void {
    this.currentWeather = mode;
    this.rainGroup.visible = mode === 'storm';

    if (mode === 'storm') {
      this.sunDirection.set(0.45, 0.28, -0.85).normalize();
      this.sunLight.color.setHex(0xffe1ba);
      this.sunLight.intensity = 2.15;
      this.hemiLight.color.setHex(0x9ab4cb);
      this.hemiLight.groundColor.setHex(0x092434);
      this.hemiLight.intensity = 1.25;

      this.skyMat.uniforms.uTopColor.value.setHex(0x13273b);
      this.skyMat.uniforms.uMidColor.value.setHex(0x3b5b75);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0x6e8aa1);
      this.skyMat.uniforms.uSunColor.value.setHex(0xffc773);

      this.oceanMat.uniforms.uDeepColor.value.setHex(0x051c2e);
      this.oceanMat.uniforms.uShallowColor.value.setHex(0x0d3e59);
      this.oceanMat.uniforms.uSssColor.value.setHex(0x1f8e94);
      this.oceanMat.uniforms.uSkyColor.value.setHex(0x6c889e);
      this.oceanMat.uniforms.uSunSpecColor.value.setHex(0xffc97a);
      this.oceanMat.uniforms.uFogDensity.value = 0.0002;
      this.cloudMat.color.setHex(0x62778a);
      this.cloudUnderMat.color.setHex(0x2d3c4a);
      this.sunGlareMat.color.setHex(0xffcb80);
      this.sunGlareMat.opacity = 0.28;
      this.sunGlare.scale.set(1700, 1700, 1);
      this.waveAmp = 1.15;
      (this.scene.fog as THREE.FogExp2).color.setHex(0x6c889e);
      (this.scene.fog as THREE.FogExp2).density = 0.0002;
    } else if (mode === 'sunset') {
      this.sunDirection.set(0.55, 0.24, -0.78).normalize();
      this.sunLight.color.setHex(0xffd9a0);
      this.sunLight.intensity = 2.6;
      this.hemiLight.color.setHex(0xcbe2ff);
      this.hemiLight.groundColor.setHex(0x0c2433);
      this.hemiLight.intensity = 1.15;

      this.skyMat.uniforms.uTopColor.value.setHex(0x0c2444);
      this.skyMat.uniforms.uMidColor.value.setHex(0x3a6e9c);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0xe5b88f);
      this.skyMat.uniforms.uSunColor.value.setHex(0xffc773);

      this.oceanMat.uniforms.uDeepColor.value.setHex(0x051f33);
      this.oceanMat.uniforms.uShallowColor.value.setHex(0x0f4461);
      this.oceanMat.uniforms.uSssColor.value.setHex(0x1e8f8a);
      this.oceanMat.uniforms.uSkyColor.value.setHex(0xd6ae89);
      this.oceanMat.uniforms.uSunSpecColor.value.setHex(0xffd28a);
      this.oceanMat.uniforms.uFogDensity.value = 0.00018;
      this.cloudMat.color.setHex(0xffe4cc);
      this.cloudUnderMat.color.setHex(0x7c6070);
      this.sunGlareMat.color.setHex(0xffb454);
      this.sunGlareMat.opacity = 0.78;
      this.sunGlare.scale.set(2700, 2700, 1);
      this.waveAmp = 0.9;
      (this.scene.fog as THREE.FogExp2).color.setHex(0xd6ae89);
      (this.scene.fog as THREE.FogExp2).density = 0.00018;
    } else if (mode === 'noon') {
      this.sunDirection.set(0.35, 0.78, -0.52).normalize();
      this.sunLight.color.setHex(0xffffff);
      this.sunLight.intensity = 2.7;
      this.hemiLight.color.setHex(0xd8f0ff);
      this.hemiLight.groundColor.setHex(0x12425e);
      this.hemiLight.intensity = 1.3;

      this.skyMat.uniforms.uTopColor.value.setHex(0x0b4c8c);
      this.skyMat.uniforms.uMidColor.value.setHex(0x4ba3e3);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0xbde2f7);
      this.skyMat.uniforms.uSunColor.value.setHex(0xfff5d6);

      this.oceanMat.uniforms.uDeepColor.value.setHex(0x042b47);
      this.oceanMat.uniforms.uShallowColor.value.setHex(0x11628a);
      this.oceanMat.uniforms.uSssColor.value.setHex(0x20a49e);
      this.oceanMat.uniforms.uSkyColor.value.setHex(0xb2d9f2);
      this.oceanMat.uniforms.uSunSpecColor.value.setHex(0xfff6db);
      this.oceanMat.uniforms.uFogDensity.value = 0.00017;
      this.cloudMat.color.setHex(0xffffff);
      this.cloudUnderMat.color.setHex(0x9fb8cf);
      this.sunGlareMat.color.setHex(0xfff5d6);
      this.sunGlareMat.opacity = 0.62;
      this.sunGlare.scale.set(2200, 2200, 1);
      this.waveAmp = 0.75;
      (this.scene.fog as THREE.FogExp2).color.setHex(0xb2d9f2);
      (this.scene.fog as THREE.FogExp2).density = 0.00017;
    } else {
      this.sunDirection.set(-0.4, 0.45, -0.78).normalize();
      this.sunLight.color.setHex(0x9fc4ff);
      this.sunLight.intensity = 1.35;
      this.hemiLight.color.setHex(0x4b74a8);
      this.hemiLight.groundColor.setHex(0x07121e);
      this.hemiLight.intensity = 0.95;

      this.skyMat.uniforms.uTopColor.value.setHex(0x020612);
      this.skyMat.uniforms.uMidColor.value.setHex(0x0a1a33);
      this.skyMat.uniforms.uHorizonColor.value.setHex(0x1b3759);
      this.skyMat.uniforms.uSunColor.value.setHex(0xcbe0ff);

      this.oceanMat.uniforms.uDeepColor.value.setHex(0x020d1a);
      this.oceanMat.uniforms.uShallowColor.value.setHex(0x09243b);
      this.oceanMat.uniforms.uSssColor.value.setHex(0x135469);
      this.oceanMat.uniforms.uSkyColor.value.setHex(0x182f4d);
      this.oceanMat.uniforms.uSunSpecColor.value.setHex(0x9ecbff);
      this.oceanMat.uniforms.uFogDensity.value = 0.00022;
      this.cloudMat.color.setHex(0x3a5575);
      this.cloudUnderMat.color.setHex(0x18273b);
      this.sunGlareMat.color.setHex(0xa8ccff);
      this.sunGlareMat.opacity = 0.36;
      this.sunGlare.scale.set(1400, 1400, 1);
      this.waveAmp = 0.9;
      (this.scene.fog as THREE.FogExp2).color.setHex(0x182f4d);
      (this.scene.fog as THREE.FogExp2).density = 0.00022;
    }

    this.baseSunIntensity = this.sunLight.intensity;
    this.baseHemiIntensity = this.hemiLight.intensity;
    this.baseSkyTop.copy(this.skyMat.uniforms.uTopColor.value);
    this.baseSkyMid.copy(this.skyMat.uniforms.uMidColor.value);

    this.skyMat.uniforms.uSunDir.value.copy(this.sunDirection);
    this.oceanMat.uniforms.uSunDir.value.copy(this.sunDirection);
    this.oceanMat.uniforms.uWaveAmp.value = this.waveAmp;
  }

  private createSunGlareTexture(): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const cx = size / 2;
    const grad = ctx.createRadialGradient(cx, cx, 2, cx, cx, cx);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.14, 'rgba(255, 240, 200, 0.72)');
    grad.addColorStop(0.36, 'rgba(255, 195, 110, 0.22)');
    grad.addColorStop(0.7, 'rgba(255, 170, 90, 0.04)');
    grad.addColorStop(1.0, 'rgba(255, 150, 70, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle horizontal anamorphic lens flare streak
    const streak = ctx.createLinearGradient(0, cx, size, cx);
    streak.addColorStop(0, 'rgba(255,255,255,0)');
    streak.addColorStop(0.5, 'rgba(255,245,220,0.35)');
    streak.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = streak;
    ctx.fillRect(0, cx - 3, size, 6);

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  private createClouds(): THREE.Group {
    const cloudGroup = new THREE.Group();
    const puffGeo = new THREE.IcosahedronGeometry(1, 2);
    this.cloudClusters = [];
    const span = 6800;

    // 3 volumetric altitude decks (low cumulus, mid billowing banks, high cirrus)
    for (let i = 0; i < 72; i++) {
      const cluster = new THREE.Group();
      const offsetX = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * span;
      const offsetZ = ((Math.sin(i * 78.233) * 19341.123) % 1) * span;
      const layer = i % 3;
      const baseY = layer === 0 ? 220 + (i % 5) * 24 : layer === 1 ? 410 + (i % 6) * 28 : 660 + (i % 4) * 42;

      cluster.position.set(offsetX, baseY, offsetZ);
      const puffs = 5 + (i % 4);
      for (let p = 0; p < puffs; p++) {
        const isLowerBelly = p % 2 === 1 && layer < 2;
        const mesh = new THREE.Mesh(puffGeo, isLowerBelly ? this.cloudUnderMat : this.cloudMat);
        const scaleMult = layer === 2 ? 1.45 : 1.0;
        const sx = (42 + ((i + p * 3) % 5) * 16) * scaleMult;
        const sy = (layer === 2 ? 11 : 19 + ((i * p) % 3) * 8);
        const sz = (38 + ((i + p * 2) % 4) * 15) * scaleMult;
        mesh.scale.set(sx, sy, sz);
        mesh.position.set(
          (p - puffs * 0.5) * 32,
          isLowerBelly ? -7 - (p % 3) * 3 : 4 + (p % 3) * 5,
          Math.sin(p * 2.1 + i) * 24
        );
        cluster.add(mesh);
      }
      cloudGroup.add(cluster);
      this.cloudClusters.push({
        group: cluster,
        offsetX,
        offsetZ,
        baseY,
        driftX: (layer + 1) * 3.5,
        driftZ: (layer % 2 === 0 ? 1 : -0.6) * 2.5
      });
    }
    return cloudGroup;
  }

  public getWeather(): WeatherMode {
    return this.currentWeather;
  }

  public update(time: number, focusPos: THREE.Vector3, dt = 0.016): boolean {
    this.oceanMat.uniforms.uTime.value = time;
    // Keep dense radial ocean center smoothly tracking focusPos!
    this.oceanMesh.position.set(focusPos.x, 0, focusPos.z);
    this.sunLight.position.copy(focusPos).addScaledVector(this.sunDirection, 1200);
    this.sunLight.target.position.copy(focusPos);
    this.sunGlare.position.copy(focusPos).addScaledVector(this.sunDirection, 4400);

    // Wrap volumetric cloud banks smoothly around active aircraft/focusPos
    const halfSpan = 3400;
    const span = halfSpan * 2;
    for (const c of this.cloudClusters) {
      c.offsetX += c.driftX * dt;
      c.offsetZ += c.driftZ * dt;
      const wx = focusPos.x + ((((c.offsetX - focusPos.x + halfSpan) % span) + span) % span - halfSpan);
      const wz = focusPos.z + ((((c.offsetZ - focusPos.z + halfSpan) % span) + span) % span - halfSpan);
      c.group.position.set(wx, c.baseY, wz);
    }

    let triggeredLightning = false;
    if (this.currentWeather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 5.5 + Math.random() * 8.5;
        this.lightningFlash = 1.0;
        triggeredLightning = true;
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.2);
        const pulse = this.lightningFlash > 0.72 || (this.lightningFlash > 0.35 && this.lightningFlash < 0.52) ? this.lightningFlash : this.lightningFlash * 0.3;
        this.sunLight.intensity = this.baseSunIntensity + pulse * 3.8;
        this.hemiLight.intensity = this.baseHemiIntensity + pulse * 2.2;
        this.skyMat.uniforms.uTopColor.value.copy(this.baseSkyTop).lerp(new THREE.Color(0xcbdfff), pulse * 0.48);
        this.skyMat.uniforms.uMidColor.value.copy(this.baseSkyMid).lerp(new THREE.Color(0xdcebff), pulse * 0.58);
      } else {
        this.sunLight.intensity = this.baseSunIntensity;
        this.hemiLight.intensity = this.baseHemiIntensity;
        this.skyMat.uniforms.uTopColor.value.copy(this.baseSkyTop);
        this.skyMat.uniforms.uMidColor.value.copy(this.baseSkyMid);
      }
    } else {
      this.lightningFlash = 0;
    }

    for (const b of this.buoys) {
      const pose = this.sampleHullBuoyancy(b.baseX, b.baseZ, 0, -1, 3.5, 3.5, time);
      b.group.position.set(b.baseX, pose.y - 0.6, b.baseZ);
      b.group.rotation.set(pose.pitch * 0.85, 0, -pose.roll * 0.85);
      const pulse = 0.7 + 0.3 * Math.sin(time * 4.5 + b.baseX);
      b.beaconMat.color.setHex(pulse > 0.75 ? 0xffbb44 : 0xff7722);
    }

    if (this.currentWeather === 'storm') {
      for (let i = 0; i < this.rainDrops.length; i++) {
        const r = this.rainDrops[i];
        r.y -= r.speed * dt;
        if (r.y < -30) r.y = 55;
        this.dummy.position.set(focusPos.x + r.x, focusPos.y + r.y, focusPos.z + r.z);
        this.dummy.rotation.set(0, 0, 0.08);
        this.dummy.scale.set(1, r.len, 1);
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
    return triggeredLightning;
  }
}
