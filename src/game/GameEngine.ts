import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  AIRCRAFT_SPECS,
  DIFFICULTIES,
  FLAME_COLORS,
  LIVERY_TINTS,
  type CameraMode,
  type ContractState,
  type DifficultyId,
  type EnemyEntity,
  type EnemyKind,
  type FlamePreset,
  type Flare,
  type FloatingDamage,
  type GameMode,
  type HitIndicator,
  type HomingMissile,
  type KillBreakdown,
  type KillFeedItem,
  type LiveryPreset,
  type PlayableJetId,
  type Projectile,
  type SecondaryWeaponId,
  type Torpedo,
  type WaveDefinition,
  type WeaponLoadout,
  type WeatherMode,
  type WingmanOrder
} from '../types';
import { applyLiveryTint, createAircraftAnimRig, ModelLibrary, type AircraftAnimRig } from '../assets/ModelLoader';
import {
  createCruiserMesh,
  createEscortDestroyerMesh,
  createIslandMesh,
  createJdamMesh,
  createRocketMesh,
  createSamBatteryMesh,
  createSupplyPodMesh,
  createTorpedoMesh,
  createWakeMesh
} from '../assets/OrdnanceBuilder';
import { OceanSkyEnvironment } from '../world/Environment';
import { ParticleSystem } from '../fx/ParticleSystem';
import { AfterburnerRig } from '../fx/AfterburnerRig';
import { CockpitRig, SonicVaporCone } from '../fx/CockpitRig';
import { SoundEngine } from '../audio/SoundEngine';
import { HudRenderer } from '../ui/HudRenderer';
import { loadSaveData, writeSaveData, type PlayerSaveData } from '../progression/SaveData';

interface RocketBolt {
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  life: number;
  trailTimer: number;
}

interface HeavyBomb {
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  targetPos: THREE.Vector3 | null;
  damage: number;
  blastRadius: number;
  life: number;
}

interface BeamFlash {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface WingmanEntity {
  mesh: THREE.Group;
  flameRig: AfterburnerRig;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  speed: number;
  fireCooldown: number;
  missileCooldown: number;
  trailTimer: number;
}

export interface GameUICallbacks {
  onLoadProgress: (pct: number, text: string) => void;
  onReady: (save: PlayerSaveData) => void;
  onSaveChanged: (save: PlayerSaveData) => void;
  onHudUpdate: (state: {
    hp: number;
    maxHp: number;
    carrierHp: number;
    carrierMaxHp: number;
    loadout: WeaponLoadout;
    activeWeapon: SecondaryWeaponId;
    flares: number;
    maxFlares: number;
    score: number;
    sessionCredits: number;
    totalCredits: number;
    combo: number;
    wave: number;
    waveTitle: string;
    enemiesRemaining: number;
    cameraMode: CameraMode;
    difficulty: DifficultyId;
    muted: boolean;
    musicEnabled: boolean;
    voiceRadio: boolean;
    invertPitch: boolean;
    mouseSteer: boolean;
    sensitivity: number;
    gearDeployed: boolean;
    weather: WeatherMode;
    wingmanOrder: WingmanOrder;
    wingmanThought: string;
    afterburnerLocked: boolean;
    ecmActive: boolean;
    ecmCooldown: number;
    overdriveTimer: number;
    practiceMode: boolean;
    cobraReady: boolean;
    quickStartVisible: boolean;
    bannerMsg: string | null;
  }) => void;
  onGameOver: (summary: {
    reason: string;
    score: number;
    creditsEarned: number;
    totalCredits: number;
    wave: number;
    difficulty: DifficultyId;
    kills: KillBreakdown;
    survivalSec: number;
    leaderboard: PlayerSaveData['leaderboard'];
    newMedals: string[];
  }) => void;
  onPauseChanged: (paused: boolean) => void;
}

const WAVES: WaveDefinition[] = [
  { wave: 1, title: 'COASTAL INTERCEPT', su30Count: 3, su57Count: 0, b2Count: 0, subCount: 1 },
  { wave: 2, title: 'STEALTH RAID', su30Count: 3, su57Count: 2, b2Count: 1, subCount: 1 },
  { wave: 3, title: 'APEX ASSAULT', su30Count: 2, su57Count: 3, b2Count: 2, subCount: 2 }
];

const WEAPON_ORDER: SecondaryWeaponId[] = ['hasta', 'salvo', 'rockets', 'jdam', 'railgun'];
const CAMERA_ORDER: CameraMode[] = [
  'chase_close',
  'chase_wide',
  'cockpit',
  'cinematic',
  'top_down',
  'nose',
  'rear',
  'target_cam'
];

export class GameEngine {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private models = new ModelLibrary();
  private env: OceanSkyEnvironment;
  private particles: ParticleSystem;
  private sound = new SoundEngine();
  private hud: HudRenderer;
  private callbacks: GameUICallbacks;

  public save: PlayerSaveData = loadSaveData();

  private mode: GameMode = 'hangar';
  private selectedJet: PlayableJetId = this.save.selectedJet;
  private cameraMode: CameraMode = 'chase_close';
  private cameraZoom = 1.0;
  private hangarDragging = false;
  private hangarDragLastX = 0;
  private hangarDragLastY = 0;
  private hangarPitch = 0.24;

  // Carrier
  private carrierGroup = new THREE.Group();
  private carrierMixer: THREE.AnimationMixer | null = null;
  private carrierPos = new THREE.Vector3(0, 0, 0);
  private carrierHp = 1200;
  private readonly carrierMaxHp = 1200;
  private ciwsCooldown = 0;
  private carrierWakeTimer = 0;
  private trapCooldown = 0;
  private rearmRingMesh: THREE.Mesh | null = null;
  private deckLightMats: THREE.MeshBasicMaterial[] = [];
  private escorts: { mesh: THREE.Group; offsetX: number; offsetZ: number; cooldown: number }[] = [];
  private islands: { mesh: THREE.Group; x: number; z: number }[] = [];

  // Player
  private playerRoot = new THREE.Group();
  private playerModel: THREE.Group | null = null;
  private playerRig: AircraftAnimRig | null = null;
  private playerFlameRig: AfterburnerRig | null = null;
  private hangarFlameRig: AfterburnerRig | null = null;
  private cockpitRig = new CockpitRig();
  private sonicCone: SonicVaporCone;
  private enemyFlameRigs = new Map<number, AfterburnerRig>();
  private gearDeployed = false;
  private wasAfterburner = false;
  private playerDmgSmokeTimer = 0;

  private playerPos = new THREE.Vector3(0, 26, 40);
  private playerQuat = new THREE.Quaternion();
  private smoothYawRate = 0;
  private smoothPitchRate = 0;
  private smoothRollRate = 0;
  private camUpSmooth = new THREE.Vector3(0, 1, 0);
  private playerSpeed = 115;
  private playerHp = 130;
  private playerFlares = 8;
  private catapultTimer = 0;
  private contrailTimer = 0;

  // Allied Wingman (VIPER-2)
  private wingman: WingmanEntity | null = null;
  private wingmanOrder: WingmanOrder = 'attack';
  private wingmanThought = 'SCANNING AIRSPACE';
  private wingmanThinkTimer = 0;
  private lastLowHpVoice = -99;
  private lastIncomingVoice = -99;

  // Effective upgraded + difficulty-scaled player stats
  private effAfterburner = 265;
  private effMinSpeed = 50;
  private effCruiseSpeed = 112;
  private effTurnRate = 1.35;
  private effPitchSpeed = 1.15;
  private effMaxHp = 130;

  // Weapons
  private activeWeapon: SecondaryWeaponId = 'hasta';
  private loadout: WeaponLoadout = {
    hasta: 8,
    maxHasta: 8,
    salvoAmmo: 4,
    maxSalvo: 4,
    rockets: 48,
    maxRockets: 48,
    jdam: 6,
    maxJdam: 6,
    railCharge: 100
  };
  private wpnBayCloseTimer = 0;

  // Hangar preview
  private hangarPreviewGroup = new THREE.Group();
  private hangarAngle = 0.72;

  // Combat state
  private enemies: EnemyEntity[] = [];
  private nextEnemyId = 1;
  private projectiles: Projectile[] = [];
  private missiles: HomingMissile[] = [];
  private rockets: RocketBolt[] = [];
  private bombs: HeavyBomb[] = [];
  private torpedoes: Torpedo[] = [];
  private nextTorpedoId = 1;
  private beams: BeamFlash[] = [];
  private flares: Flare[] = [];
  private hitIndicators: HitIndicator[] = [];
  private floatingHits: FloatingDamage[] = [];
  private killFeed: KillFeedItem[] = [];
  private supplyPods: { mesh: THREE.Group; pos: THREE.Vector3; life: number }[] = [];
  private contract: ContractState | null = null;
  private sessionMedals: string[] = [];

  private afterburnerLocked = false;
  private ecmTimer = 0;
  private ecmCooldown = 0;
  private overdriveTimer = 0;
  private practiceMode = false;

  private lockedTargetId: number | null = null;
  private multiLockIds: number[] = [];
  private lockProgress = 0;
  private cannonCooldown = 0;
  private secondaryCooldown = 0;
  private flareCooldown = 0;
  private hitMarkerTimer = 0;
  private screenShake = 0;
  private slowMoTimer = 0;
  private cobraTimer = 0;
  private cobraCooldown = 0;
  private cobraPostTimer = 0;
  private gLoad = 0;
  private sonicFlash = 0;
  private quickStartTimer = 0;
  private rearming = false;
  private gpPrevButtons = new Map<number, boolean>();

  // Progression
  private wave = 1;
  private waveTitle = WAVES[0].title;
  private waveTransitionTimer = 0;
  private score = 0;
  private sessionCredits = 0;
  private combo = 1;
  private comboTimer = 0;
  private survivalSec = 0;
  private kills: KillBreakdown = { fighters: 0, bombers: 0, submarines: 0 };
  private bannerMsg: string | null = null;
  private bannerTimer = 0;

  // Input
  private keys = new Set<string>();
  private mouseDownLeft = false;
  private mouseNormX = 0;
  private mouseNormY = 0;
  private lastMouseMoveTime = 0;

  // Camera smoothing
  private camPosSmooth = new THREE.Vector3(0, 35, 75);
  private camLookSmooth = new THREE.Vector3(0, 26, 0);

  private clock = new THREE.Clock();
  private elapsed = 0;
  private animFrameId = 0;
  private uiSyncTimer = 0;

  private bulletGeo = new THREE.CylinderGeometry(0.14, 0.14, 14.0, 6);
  private flareGeo = new THREE.SphereGeometry(0.65, 6, 6);

  constructor(canvas: HTMLCanvasElement, hudCanvas: HTMLCanvasElement, radarCanvas: HTMLCanvasElement, callbacks: GameUICallbacks) {
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.4, 10000);
    this.camera.add(this.cockpitRig.group);
    this.scene.add(this.camera);

    // Subtle Bloom Post-Processing so afterburners, railgun, flares, and beacons glow cinematically
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.38,
      0.32,
      0.88
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.env = new OceanSkyEnvironment(this.scene);
    this.env.setWeather(this.save.weather);
    this.particles = new ParticleSystem(this.scene);
    this.hud = new HudRenderer(hudCanvas, radarCanvas);
    this.sonicCone = new SonicVaporCone(this.playerRoot);

    this.bulletGeo.rotateX(Math.PI / 2);

    this.scene.add(this.carrierGroup);
    this.scene.add(this.playerRoot);
    this.scene.add(this.hangarPreviewGroup);

    this.bindEvents();
  }

  public async init(): Promise<void> {
    await this.models.loadAll(this.callbacks.onLoadProgress);
    this.setupCarrier();
    if (!this.save.unlockedJets.includes(this.selectedJet)) {
      this.selectedJet = 'f22';
      this.save.selectedJet = 'f22';
    }
    this.setupHangarPreview(this.selectedJet);
    this.callbacks.onReady(this.save);
    this.clock.start();
    this.loop();
  }

  private setupCarrier(): void {
    this.carrierGroup.clear();
    const { group, animations } = this.models.instantiate('nimitz');
    this.carrierGroup.add(group);
    if (animations.length > 0) {
      this.carrierMixer = new THREE.AnimationMixer(group);
      for (const clip of animations) {
        this.carrierMixer.clipAction(clip).play();
      }
    }
    this.carrierPos.set(0, 0, 0);
    this.carrierGroup.position.copy(this.carrierPos);

    // Night/Storm Flight Deck Centerline & Edge Approach Lights + Holographic Trap/Rearm Beacon Ring
    this.deckLightMats = [];
    const deckLightGeo = new THREE.BoxGeometry(0.9, 0.35, 1.8);
    for (let z = -98; z <= 98; z += 14) {
      const centerMat = new THREE.MeshBasicMaterial({ color: z > 60 ? 0xf59e0b : 0x38bdf8 });
      this.deckLightMats.push(centerMat);
      const centerLamp = new THREE.Mesh(deckLightGeo, centerMat);
      centerLamp.position.set(0, 20.6, z);
      this.carrierGroup.add(centerLamp);

      for (const sx of [-13.5, 13.5]) {
        const sideMat = new THREE.MeshBasicMaterial({ color: z > 55 ? 0xef4444 : 0x4ef2a1 });
        this.deckLightMats.push(sideMat);
        const sideLamp = new THREE.Mesh(deckLightGeo, sideMat);
        sideLamp.position.set(sx, 20.6, z);
        this.carrierGroup.add(sideLamp);
      }
    }

    const ringGeo = new THREE.TorusGeometry(32, 0.65, 8, 48);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending
    });
    this.rearmRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.rearmRingMesh.position.set(0, 26, 20);
    this.carrierGroup.add(this.rearmRingMesh);

    // Carrier white V-wake foam ribbon
    this.carrierGroup.add(createWakeMesh(48, 280));

    // Strike Group Escort Destroyers flanking the USS Nimitz
    for (const esc of this.escorts) this.scene.remove(esc.mesh);
    this.escorts = [];
    for (const [ox, oz] of [[-240, -90], [240, -90]]) {
      const escMesh = createEscortDestroyerMesh();
      escMesh.add(createWakeMesh(22, 165));
      escMesh.position.set(ox, 0, oz);
      this.scene.add(escMesh);
      this.escorts.push({ mesh: escMesh, offsetX: ox, offsetZ: oz, cooldown: Math.random() });
    }

    // Volcanic Archipelago Sea-Stack Islands framing the combat sector
    for (const isl of this.islands) this.scene.remove(isl.mesh);
    this.islands = [];
    const islandSpecs: [number, number, number][] = [
      [-1050, -780, 2.2],
      [1120, -640, 2.5],
      [-1380, 620, 2.0],
      [1350, 740, 2.4],
      [-420, -1650, 2.8],
      [540, -1720, 2.1]
    ];
    islandSpecs.forEach(([ix, iz, sc], idx) => {
      const mesh = createIslandMesh(idx + 1, sc);
      mesh.position.set(ix, -0.8, iz);
      this.scene.add(mesh);
      this.islands.push({ mesh, x: ix, z: iz });
    });

    this.sound.setMusicEnabled(this.save.musicEnabled);
    this.sound.setVoiceEnabled(this.save.voiceRadio);
  }

  public setWeather(mode: WeatherMode): void {
    this.save.weather = mode;
    this.env.setWeather(mode);
    writeSaveData(this.save);
    this.callbacks.onSaveChanged(this.save);
    this.emitHudState();
  }

  public cycleWeather(): void {
    const order: WeatherMode[] = ['storm', 'sunset', 'noon', 'night'];
    const labels: Record<WeatherMode, string> = {
      storm: 'DUSK STORM',
      sunset: 'DAWN / SUNSET',
      noon: 'HIGH NOON',
      night: 'NIGHT CARRIER OPS'
    };
    const idx = order.indexOf(this.save.weather);
    const next = order[(idx + 1) % order.length];
    this.setWeather(next);
    this.showBanner(`ATMOSPHERE // ${labels[next]}`, 1.8);
  }

  public setDifficulty(diff: DifficultyId): void {
    this.save.difficulty = diff;
    writeSaveData(this.save);
    this.callbacks.onSaveChanged(this.save);
  }

  public setSensitivity(val: number): void {
    this.save.sensitivity = THREE.MathUtils.clamp(val, 0.35, 1.8);
    writeSaveData(this.save);
    this.callbacks.onSaveChanged(this.save);
    this.emitHudState();
  }

  public toggleMusic(): boolean {
    this.save.musicEnabled = !this.save.musicEnabled;
    this.sound.setMusicEnabled(this.save.musicEnabled);
    writeSaveData(this.save);
    this.emitHudState();
    return this.save.musicEnabled;
  }

  public toggleVoiceRadio(): boolean {
    this.save.voiceRadio = !this.save.voiceRadio;
    this.sound.setVoiceEnabled(this.save.voiceRadio);
    writeSaveData(this.save);
    this.emitHudState();
    return this.save.voiceRadio;
  }

  public setLivery(preset: LiveryPreset): void {
    this.save.livery = preset;
    writeSaveData(this.save);
    if (this.mode === 'hangar') this.setupHangarPreview(this.selectedJet);
    this.callbacks.onSaveChanged(this.save);
  }

  public setFlamePreset(preset: FlamePreset): void {
    this.save.flamePreset = preset;
    writeSaveData(this.save);
    if (this.mode === 'hangar') this.setupHangarPreview(this.selectedJet);
    this.callbacks.onSaveChanged(this.save);
  }

  public toggleAfterburnerLock(): void {
    if (this.mode !== 'playing') return;
    this.afterburnerLocked = !this.afterburnerLocked;
    if (this.afterburnerLocked) {
      this.sonicCone.trigger();
      this.sonicFlash = 1.0;
      this.sound.playAfterburnerEngage();
      this.showBanner('AFTERBURNER MODE: ENGAGED [U]', 1.6);
    } else {
      this.showBanner('AFTERBURNER MODE: CRUISE', 1.2);
    }
    this.emitHudState();
  }

  public triggerEcmStealth(): void {
    if (this.mode !== 'playing' || this.ecmTimer > 0 || this.ecmCooldown > 0) return;
    this.ecmTimer = 4.8;
    this.ecmCooldown = 14.0;
    this.sound.playRadioChirp();
    for (const m of this.missiles) {
      if (!m.fromPlayer && !m.targetCarrier && !m.flaredOff) {
        m.flaredOff = true;
      }
    }
    this.showBanner('ECM STEALTH JAMMER // RADAR SCRAMBLED', 2.0, true);
    this.sound.speakRadio('ECM popped, enemy radars are cooked!');
  }

  public unlockOrSelectJet(jetId: PlayableJetId): boolean {
    const spec = AIRCRAFT_SPECS[jetId];
    if (this.save.unlockedJets.includes(jetId)) {
      this.selectedJet = jetId;
      this.save.selectedJet = jetId;
      writeSaveData(this.save);
      if (this.mode === 'hangar') this.setupHangarPreview(jetId);
      this.callbacks.onSaveChanged(this.save);
      return true;
    }

    if (this.save.credits >= spec.unlockCost) {
      this.save.credits -= spec.unlockCost;
      this.save.unlockedJets.push(jetId);
      this.selectedJet = jetId;
      this.save.selectedJet = jetId;
      writeSaveData(this.save);
      if (this.mode === 'hangar') this.setupHangarPreview(jetId);
      this.callbacks.onSaveChanged(this.save);
      return true;
    }
    return false;
  }

  public previewJet(jetId: PlayableJetId): void {
    if (this.save.unlockedJets.includes(jetId)) {
      this.selectedJet = jetId;
      this.save.selectedJet = jetId;
      writeSaveData(this.save);
    }
    if (this.mode === 'hangar') {
      this.setupHangarPreview(jetId);
    }
  }

  public buyUpgrade(key: keyof PlayerSaveData['upgrades']): boolean {
    const lvl = this.save.upgrades[key];
    if (lvl >= 3) return false;
    const cost = (lvl + 1) * 450;
    if (this.save.credits < cost) return false;

    this.save.credits -= cost;
    this.save.upgrades[key] = lvl + 1;
    writeSaveData(this.save);
    this.callbacks.onSaveChanged(this.save);
    return true;
  }

  public selectWeapon(wpn: SecondaryWeaponId): void {
    this.activeWeapon = wpn;
    const labels: Record<SecondaryWeaponId, string> = {
      hasta: 'HASTA AAM',
      salvo: '4X MULTI-LOCK SALVO',
      rockets: 'HYDRA 8X ROCKET POD',
      jdam: 'JDAM STRIKE BOMB',
      railgun: 'TWIN RAILGUN BEAM'
    };
    this.showBanner(`ORDNANCE: ${labels[wpn]}`, 1.2);
    this.emitHudState();
  }

  private setupHangarPreview(jetId: PlayableJetId): void {
    this.hangarPreviewGroup.clear();
    const spec = AIRCRAFT_SPECS[jetId];
    const { group, animations } = this.models.instantiate(spec.modelId);
    const liveryHex = LIVERY_TINTS[this.save.livery] ?? spec.liveryTint;
    const flameHex = FLAME_COLORS[this.save.flamePreset] ?? spec.flameColor;
    applyLiveryTint(group, liveryHex);
    createAircraftAnimRig(spec.modelId, group, animations, true);
    this.hangarFlameRig = new AfterburnerRig(group, spec.modelId, flameHex);
    this.hangarPreviewGroup.add(group);
    this.hangarPreviewGroup.position.set(0, 40, 14);
    this.hangarPreviewGroup.rotation.set(0.05, 0.25, -0.14);
    this.hangarPreviewGroup.visible = true;
    this.playerRoot.visible = false;
  }

  public startMission(jetId?: PlayableJetId, practice = false): void {
    this.practiceMode = practice;
    if (jetId && this.save.unlockedJets.includes(jetId)) {
      this.selectedJet = jetId;
      this.save.selectedJet = jetId;
    }
    if (!practice) this.save.sorties++;
    writeSaveData(this.save);
    this.sound.init();
    this.clearCombatObjects();

    const spec = AIRCRAFT_SPECS[this.selectedJet];
    const upg = this.save.upgrades;
    const diff = DIFFICULTIES[this.save.difficulty];

    const spdMult = (1 + upg.engine * 0.12) * diff.playerSpeedMult;
    const agiMult = 1 + upg.agility * 0.12;

    this.effCruiseSpeed = spec.cruiseSpeed * spdMult;
    this.effAfterburner = spec.afterburnerSpeed * spdMult;
    this.effMinSpeed = spec.minSpeed;
    this.effTurnRate = (1.35 + spec.stats.agility * 0.0065) * agiMult;
    this.effPitchSpeed = (1.25 + spec.stats.agility * 0.006) * agiMult;
    this.effMaxHp = Math.round((spec.maxHp + upg.armor * 30) * diff.playerHpMult);

    this.hangarPreviewGroup.visible = false;
    this.playerRoot.visible = true;

    this.playerRoot.clear();
    const { group, animations } = this.models.instantiate(spec.modelId);
    const liveryHex = LIVERY_TINTS[this.save.livery] ?? spec.liveryTint;
    const flameHex = FLAME_COLORS[this.save.flamePreset] ?? spec.flameColor;
    applyLiveryTint(group, liveryHex);
    this.playerModel = group;
    this.playerModel.visible = this.cameraMode !== 'cockpit' && this.cameraMode !== 'nose';
    this.playerRoot.add(group);
    this.playerFlameRig = new AfterburnerRig(this.playerRoot, spec.modelId, flameHex);
    this.sonicCone = new SonicVaporCone(this.playerRoot);

    this.playerRig = createAircraftAnimRig(spec.modelId, group, animations, false);
    this.gearDeployed = true;

    this.carrierPos.set(0, 0, 0);
    this.carrierGroup.position.copy(this.carrierPos);
    this.carrierHp = this.carrierMaxHp;

    this.playerPos.set(0, 22, 48);
    this.smoothYawRate = 0;
    this.smoothPitchRate = 0;
    this.smoothRollRate = 0;
    this.camUpSmooth.set(0, 1, 0);
    this.playerQuat.identity();
    this.playerSpeed = 90;
    this.playerHp = this.effMaxHp;
    this.playerFlares = spec.maxFlares + upg.ordnance * 2;
    this.catapultTimer = 1.45;
    this.slowMoTimer = 0;
    this.cobraTimer = 0;
    this.cobraCooldown = 0;
    this.cobraPostTimer = 0;
    this.gLoad = 0;
    this.sonicFlash = 0;
    this.quickStartTimer = 10.5;
    this.wingmanOrder = 'attack';
    this.wingmanThought = 'FORMING ON LEAD';
    this.afterburnerLocked = false;
    this.ecmTimer = 0;
    this.ecmCooldown = 0;
    this.overdriveTimer = 0;
    this.sessionMedals = [];
    this.wasAfterburner = false;
    this.trapCooldown = 0;

    // Spawn Allied Wingman VIPER-2
    this.spawnWingman();

    const extraMsl = upg.ordnance * 4;
    const extraSalvo = upg.ordnance * 2;
    this.activeWeapon = 'hasta';
    this.loadout = {
      hasta: spec.maxMissiles + extraMsl,
      maxHasta: spec.maxMissiles + extraMsl,
      salvoAmmo: spec.maxSalvo + extraSalvo,
      maxSalvo: spec.maxSalvo + extraSalvo,
      rockets: 48 + upg.ordnance * 16,
      maxRockets: 48 + upg.ordnance * 16,
      jdam: spec.maxJdam + extraSalvo,
      maxJdam: spec.maxJdam + extraSalvo,
      railCharge: 100
    };

    this.wave = 1;
    this.score = 0;
    this.sessionCredits = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.survivalSec = 0;
    this.kills = { fighters: 0, bombers: 0, submarines: 0 };
    this.lockedTargetId = null;
    this.multiLockIds = [];
    this.lockProgress = 0;

    this.camPosSmooth.set(8, 28, 66);
    this.camLookSmooth.copy(this.playerPos);

    this.mode = 'playing';
    if (practice) {
      this.showBanner('FREE-FLIGHT TRAINING // AEROBATICS & CARRIER TRAPS', 3.4, true);
      this.sound.speakRadio('Clear skies bro, practice loops and Cobra flips all day.');
    } else {
      this.spawnWave(1);
      this.showBanner(`WAVE 1 // ${diff.label} // VIPER-2 ESCORTING`, 3.2, true);
      this.sound.speakRadio('Aight bet, Viper-2 wheels up. Radar contacts ahead Lead!');
    }
    this.emitHudState();
  }

  private spawnWingman(): void {
    if (this.wingman) {
      this.scene.remove(this.wingman.mesh);
    }
    const { group, animations } = this.models.instantiate('f22');
    applyLiveryTint(group, 0x264653);
    createAircraftAnimRig('f22', group, animations, true);
    const flameRig = new AfterburnerRig(group, 'f22', 0x38bdf8);
    const pos = new THREE.Vector3(-42, 42, 60);
    const quat = new THREE.Quaternion();
    group.position.copy(pos);
    this.scene.add(group);
    this.wingman = {
      mesh: group,
      flameRig,
      position: pos,
      quaternion: quat,
      speed: 120,
      fireCooldown: 1.0,
      missileCooldown: 8.0,
      trailTimer: 0
    };
  }

  private setGearState(deployed: boolean): void {
    if (this.gearDeployed === deployed || !this.playerRig) return;
    this.gearDeployed = deployed;

    if (this.playerRig.gearNode) {
      this.playerRig.gearNode.visible = deployed;
    } else if (this.playerRig.gearAction) {
      const act = this.playerRig.gearAction;
      act.paused = false;
      act.timeScale = deployed ? -1.4 : 1.4;
      act.play();
    }
    this.emitHudState();
  }

  private triggerWeaponBay(): void {
    if (!this.playerRig?.weaponAction) return;
    const act = this.playerRig.weaponAction;
    act.reset();
    act.paused = false;
    act.timeScale = 1;
    act.play();
    this.wpnBayCloseTimer = 0.9;
  }

  public returnToHangar(): void {
    this.clearCombatObjects();
    this.cockpitRig.update(false, false, 0);
    this.mode = 'hangar';
    this.sound.updateEngine(false, 0, false);
    this.setupHangarPreview(this.selectedJet);
    this.callbacks.onSaveChanged(this.save);
  }

  public togglePause(): void {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.sound.updateEngine(false, 0, false);
      this.callbacks.onPauseChanged(true);
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this.callbacks.onPauseChanged(false);
    }
  }

  public toggleMute(): boolean {
    const next = !this.sound.muted;
    this.sound.setMuted(next);
    this.emitHudState();
    return next;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    if (this.playerModel) {
      this.playerModel.visible = mode !== 'cockpit' && mode !== 'nose';
    }
    const labels: Record<CameraMode, string> = {
      chase_close: 'CAM: CLOSE CHASE',
      chase_wide: 'CAM: WIDE TACTICAL',
      cockpit: 'CAM: 3D COCKPIT',
      cinematic: 'CAM: WINGMAN',
      top_down: 'CAM: OVERHEAD TACTICAL',
      nose: 'CAM: NOSE GUN-CAM',
      rear: 'CAM: TAIL LOOKBACK',
      target_cam: 'CAM: TARGET LOCK FOCUS'
    };
    this.showBanner(labels[mode], 1.4);
    this.emitHudState();
  }

  public toggleCamera(): void {
    const idx = CAMERA_ORDER.indexOf(this.cameraMode);
    this.setCameraMode(CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length]);
  }

  public toggleInvertPitch(): void {
    this.save.invertPitch = !this.save.invertPitch;
    writeSaveData(this.save);
    this.showBanner(this.save.invertPitch ? 'PITCH: INVERTED' : 'PITCH: STANDARD', 1.6);
    this.emitHudState();
  }

  public toggleMouseSteer(): void {
    this.save.mouseSteer = !this.save.mouseSteer;
    writeSaveData(this.save);
    this.showBanner(this.save.mouseSteer ? 'MOUSE AIM: ON' : 'MOUSE AIM: OFF', 1.6);
    this.emitHudState();
  }

  private clearCombatObjects(): void {
    for (const e of this.enemies) this.scene.remove(e.mesh);
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    for (const m of this.missiles) this.scene.remove(m.mesh);
    for (const r of this.rockets) this.scene.remove(r.mesh);
    for (const b of this.bombs) this.scene.remove(b.mesh);
    for (const t of this.torpedoes) this.scene.remove(t.mesh);
    for (const bm of this.beams) {
      this.scene.remove(bm.mesh);
      (bm.mesh.material as THREE.Material).dispose();
      bm.mesh.geometry.dispose();
    }
    for (const f of this.flares) this.scene.remove(f.mesh);
    for (const pod of this.supplyPods) this.scene.remove(pod.mesh);
    if (this.wingman) {
      this.scene.remove(this.wingman.mesh);
      this.wingman = null;
    }
    this.enemies = [];
    this.enemyFlameRigs.clear();
    this.projectiles = [];
    this.missiles = [];
    this.rockets = [];
    this.bombs = [];
    this.torpedoes = [];
    this.beams = [];
    this.flares = [];
    this.supplyPods = [];
    this.hitIndicators = [];
    this.floatingHits = [];
    this.killFeed = [];
    this.contract = null;
    this.particles.clear();
  }

  private showBanner(msg: string, duration = 2.4, radioChirp = false): void {
    this.bannerMsg = msg;
    this.bannerTimer = duration;
    if (radioChirp) this.sound.playRadioChirp();
  }

  private spawnWave(waveNum: number): void {
    const diff = DIFFICULTIES[this.save.difficulty];
    const extra = diff.extraSpawnCount;
    const isBossWave = waveNum % 3 === 0;

    const def: WaveDefinition =
      waveNum <= WAVES.length
        ? {
            wave: waveNum,
            title: WAVES[waveNum - 1].title,
            su30Count: WAVES[waveNum - 1].su30Count + extra,
            su57Count: WAVES[waveNum - 1].su57Count + (waveNum > 1 || diff.id === 'cranked11' ? extra : 0),
            b2Count: WAVES[waveNum - 1].b2Count + (diff.id === 'cranked11' ? 1 : 0),
            subCount: WAVES[waveNum - 1].subCount
          }
        : {
            wave: waveNum,
            title: isBossWave ? `ACE BOSS WAVE ${waveNum}` : `ARMADA WAVE ${waveNum}`,
            su30Count: 2 + Math.min(4, Math.floor(waveNum / 2)) + extra,
            su57Count: 2 + Math.min(5, waveNum - 2) + extra,
            b2Count: 1 + Math.floor((waveNum - 1) / 2),
            subCount: 1 + Math.floor(waveNum / 2)
          };

    this.waveTitle = def.title;

    const spawnFighter = (kind: 'su30' | 'su57', idx: number, isBoss = false) => {
      const ang = -Math.PI * 0.5 + (idx - 1.5) * 0.52 + (Math.random() - 0.5) * 0.25;
      const dist = 520 + Math.random() * 380;
      const alt = 135 + Math.random() * 110;
      const pos = new THREE.Vector3(
        this.carrierPos.x + Math.cos(ang) * dist,
        alt,
        this.carrierPos.z + Math.sin(ang) * dist
      );
      this.createEnemy(kind, pos, isBoss);
    };

    for (let i = 0; i < def.su30Count; i++) spawnFighter('su30', i);
    for (let i = 0; i < def.su57Count; i++) spawnFighter('su57', i + def.su30Count);
    if (isBossWave) {
      spawnFighter('su57', 2, true);
    }

    for (let i = 0; i < def.b2Count; i++) {
      const ang = -Math.PI * 0.5 + (i - (def.b2Count - 1) * 0.5) * 0.45;
      const dist = 1000 + i * 200;
      const pos = new THREE.Vector3(
        this.carrierPos.x + Math.cos(ang) * dist,
        240 + i * 22,
        this.carrierPos.z + Math.sin(ang) * dist
      );
      this.createEnemy('b2', pos);
    }

    for (let i = 0; i < def.subCount; i++) {
      const ang = -Math.PI * 0.5 + (i - 0.5) * 0.8 + 0.3;
      const dist = 580 + Math.random() * 300;
      const pos = new THREE.Vector3(
        this.carrierPos.x + Math.cos(ang) * dist,
        0,
        this.carrierPos.z + Math.sin(ang) * dist
      );
      this.createEnemy('submarine', pos);
    }

    // Coastal SAM Radar Batteries stationed on archipelago islands (Wave 2+)
    if ((waveNum >= 2 || diff.id === 'cranked11') && this.islands.length > 0) {
      const samCount = Math.min(3, Math.floor(waveNum / 2) + (diff.id === 'cranked11' ? 1 : 0));
      for (let i = 0; i < samCount; i++) {
        const isl = this.islands[(waveNum + i) % this.islands.length];
        this.createEnemy('sam_site', new THREE.Vector3(isl.x, 26, isl.z));
      }
    }

    // Armored Guided-Missile Cruiser Flagship every 2 waves
    if (waveNum % 2 === 0 || diff.id === 'cranked11') {
      const side = waveNum % 4 === 0 ? -1 : 1;
      this.createEnemy('cruiser', new THREE.Vector3(this.carrierPos.x + side * 620, 0, this.carrierPos.z - 880));
      this.sound.playBossSiren();
      this.sound.speakRadio('Yo big boy Cruiser spotted — drop JDAMs on that deck!', true);
    }
    if (isBossWave) {
      this.sound.playBossSiren();
      this.sound.speakRadio('No way, Apex Boss just pulled up — hit their glowing turbines!', true);
    }

    this.assignWaveContract(waveNum);
  }

  private createEnemy(kind: EnemyKind, pos: THREE.Vector3, isBoss = false): void {
    const diff = DIFFICULTIES[this.save.difficulty];
    const isSam = kind === 'sam_site';
    const isCruiser = kind === 'cruiser';
    const { group, animations } = isSam
      ? { group: createSamBatteryMesh(), animations: [] }
      : isCruiser
        ? { group: createCruiserMesh(), animations: [] }
        : this.models.instantiate(kind);
    if (isBoss) {
      applyLiveryTint(group, 0x8f1d2c);
      group.scale.setScalar(1.22);

      // Glowing twin engine/reactor critical weakpoints (2.2x hit damage)
      const wpGeo = new THREE.SphereGeometry(1.15, 10, 10);
      const wpMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      for (const wx of [-3.4, 3.4]) {
        const core = new THREE.Mesh(wpGeo, wpMat);
        core.position.set(wx, 0.35, 4.3);
        group.add(core);
      }
    }
    group.position.copy(pos);
    this.scene.add(group);

    const rig = isSam || isCruiser
      ? { mixer: null, gearAction: null, weaponAction: null, gearClipDuration: 0 }
      : createAircraftAnimRig(kind, group, animations, true);

    const id = this.nextEnemyId++;
    if (kind !== 'submarine' && !isSam && !isCruiser) {
      const flameRig = new AfterburnerRig(group, kind, isBoss ? 0xfbbf24 : kind === 'su57' ? 0xf43f5e : 0xff7b29);
      this.enemyFlameRigs.set(id, flameRig);
    }
    if (kind === 'submarine') {
      group.add(createWakeMesh(14, 110));
    } else if (isCruiser) {
      group.add(createWakeMesh(28, 195));
    }

    const configs: Record<EnemyKind, { label: string; hp: number; speed: number; radius: number; score: number; credits: number; naval: boolean }> = {
      su30: { label: 'SU-30', hp: 70, speed: 82, radius: 14, score: 250, credits: 160, naval: false },
      su57: { label: 'SU-57', hp: 90, speed: 102, radius: 14, score: 400, credits: 260, naval: false },
      b2: { label: 'B-2 SPIRIT', hp: 175, speed: 70, radius: 24, score: 650, credits: 420, naval: false },
      submarine: { label: 'TYPE XXI SUB', hp: 140, speed: 14, radius: 28, score: 500, credits: 340, naval: true },
      sam_site: { label: 'SAM BATTERY', hp: 130, speed: 0, radius: 20, score: 450, credits: 320, naval: false },
      cruiser: { label: 'MISSILE CRUISER', hp: 310, speed: 12, radius: 38, score: 950, credits: 650, naval: true }
    };
    const cfg = configs[kind];

    const quat = new THREE.Quaternion();
    const lookMatrix = new THREE.Matrix4().lookAt(pos, this.carrierPos.clone().setY(pos.y), new THREE.Vector3(0, 1, 0));
    quat.setFromRotationMatrix(lookMatrix);
    group.quaternion.copy(quat);

    const bossMult = isBoss ? 3.2 : 1.0;
    const scaledHp = Math.round(cfg.hp * diff.enemyHpMult * bossMult);
    const scaledSpd = cfg.naval ? cfg.speed : cfg.speed * diff.enemySpeedMult * (isBoss ? 1.15 : 1.0);

    this.enemies.push({
      id,
      kind,
      label: isBoss ? `${cfg.label} APEX` : cfg.label,
      mesh: group,
      mixer: rig.mixer ?? undefined,
      position: pos,
      quaternion: quat,
      velocity: new THREE.Vector3(0, 0, -scaledSpd).applyQuaternion(quat),
      speed: scaledSpd,
      hp: scaledHp,
      maxHp: scaledHp,
      radius: cfg.radius * (isBoss ? 1.2 : 1),
      scoreValue: Math.round(cfg.score * diff.rewardMult * (isBoss ? 3.5 : 1)),
      creditValue: Math.round(cfg.credits * diff.rewardMult * (isBoss ? 3.5 : 1)),
      aiTimer: Math.random() * 5,
      fireCooldown: (2.5 + Math.random() * 3) / diff.enemyFireRateMult,
      missileCooldown: (7 + Math.random() * 6) / diff.enemyFireRateMult,
      patrolAngle: Math.random() * Math.PI * 2,
      targetAlt: pos.y,
      isNaval: cfg.naval,
      isBoss,
      bossFlareCooldown: isBoss ? 4 : undefined,
      subDiveTimer: cfg.naval ? 6 + Math.random() * 10 : undefined,
      isSubmerged: false,
      trailTimer: 0
    });
  }

  private loop = (): void => {
    this.animFrameId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(this.clock.getDelta(), 0.05);
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
    }
    const timeScale = this.slowMoTimer > 0 ? 0.28 : 1.0;
    const dt = rawDt * timeScale;
    this.elapsed += dt;

    if (this.mode === 'hangar') {
      this.updateHangar(rawDt);
    } else if (this.mode === 'playing') {
      this.updateGameplay(dt);
    }

    this.composer.render();
  };

  private updateHangar(dt: number): void {
    this.cockpitRig.update(false, false, this.elapsed);
    if (!this.hangarDragging) {
      this.hangarAngle += dt * 0.28;
    }
    if (this.carrierMixer) this.carrierMixer.update(dt);
    if (this.hangarFlameRig) {
      this.hangarFlameRig.update(this.elapsed, 0.72, true);
    }

    this.updateCarrierBuoyancy(dt);

    const focus = new THREE.Vector3(0, 40, 14);
    const dist = 18.5;
    const horizDist = Math.cos(this.hangarPitch) * dist;
    this.camera.position.set(
      focus.x + Math.sin(this.hangarAngle) * horizDist,
      focus.y + Math.sin(this.hangarPitch) * dist + 1.0,
      focus.z + Math.cos(this.hangarAngle) * horizDist
    );
    this.camera.lookAt(focus);
    this.hangarPreviewGroup.position.y = 40 + Math.sin(this.elapsed * 1.6) * 0.45;

    this.env.update(this.elapsed, focus, dt);
  }

  private updateCarrierBuoyancy(dt: number): void {
    const pose = this.env.sampleHullBuoyancy(
      this.carrierPos.x,
      this.carrierPos.z,
      0,
      -1,
      95,
      20,
      this.elapsed
    );
    const damp = 1 - Math.exp(-dt * 2.5);
    this.carrierPos.y = THREE.MathUtils.lerp(this.carrierPos.y, pose.y * 0.75, damp);
    this.carrierGroup.position.copy(this.carrierPos);
    this.carrierGroup.rotation.x = THREE.MathUtils.lerp(this.carrierGroup.rotation.x, pose.pitch * 0.65, damp);
    this.carrierGroup.rotation.z = THREE.MathUtils.lerp(this.carrierGroup.rotation.z, -pose.roll * 0.55, damp);

    for (const esc of this.escorts) {
      const ex = this.carrierPos.x + esc.offsetX;
      const ez = this.carrierPos.z + esc.offsetZ;
      const ePose = this.env.sampleHullBuoyancy(ex, ez, 0, -1, 48, 7, this.elapsed);
      esc.mesh.position.set(ex, THREE.MathUtils.lerp(esc.mesh.position.y, ePose.y - 0.8, damp), ez);
      esc.mesh.rotation.x = THREE.MathUtils.lerp(esc.mesh.rotation.x, ePose.pitch * 0.85, damp);
      esc.mesh.rotation.z = THREE.MathUtils.lerp(esc.mesh.rotation.z, -ePose.roll * 0.8, damp);
    }
  }

  private updateGameplay(dt: number): void {
    const diff = DIFFICULTIES[this.save.difficulty];
    this.survivalSec += dt;
    if (this.carrierMixer) this.carrierMixer.update(dt);
    if (this.playerRig?.mixer) this.playerRig.mixer.update(dt);
    if (this.trapCooldown > 0) this.trapCooldown -= dt;

    if (this.wpnBayCloseTimer > 0) {
      this.wpnBayCloseTimer -= dt;
      if (this.wpnBayCloseTimer <= 0 && this.playerRig?.weaponAction) {
        if (!this.gearDeployed && this.playerRig.gearAction) {
          this.playerRig.gearAction.paused = true;
          this.playerRig.gearAction.time = this.playerRig.gearClipDuration;
          this.playerRig.mixer?.update(0);
        }
      }
    }

    this.carrierPos.z -= 7.5 * dt;
    this.updateCarrierBuoyancy(dt);
    this.carrierWakeTimer += dt;
    if (this.carrierWakeTimer > 0.14) {
      this.carrierWakeTimer = 0;
      const stern = this.carrierPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 18, 1.2, 130));
      this.particles.spawnSmokeTrail(stern, 0xdbeafe, 4.5);
    }

    this.updateCarrierCIWS(dt);

    const hasBoss = this.enemies.some((e) => e.isBoss);
    const musicIntensity = diff.id === 'cranked11' ? 1.5 : hasBoss ? 1.3 : this.enemies.length > 0 ? 0.9 : 0.4;
    this.sound.updateMusic(true, musicIntensity);

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerMsg = null;
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer -= dt;
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 2.8);
    if (this.sonicFlash > 0) this.sonicFlash = Math.max(0, this.sonicFlash - dt * 2.1);
    if (this.quickStartTimer > 0) this.quickStartTimer = Math.max(0, this.quickStartTimer - dt);
    if (this.cobraPostTimer > 0) this.cobraPostTimer = Math.max(0, this.cobraPostTimer - dt);
    if (this.ecmTimer > 0) this.ecmTimer = Math.max(0, this.ecmTimer - dt);
    if (this.ecmCooldown > 0) this.ecmCooldown = Math.max(0, this.ecmCooldown - dt);
    if (this.overdriveTimer > 0) this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);

    // Descending Parachute Supply Pods
    for (let i = this.supplyPods.length - 1; i >= 0; i--) {
      const pod = this.supplyPods[i];
      pod.life -= dt;
      pod.pos.y = Math.max(this.env.sampleWaveHeight(pod.pos.x, pod.pos.z, this.elapsed) + 4, pod.pos.y - 11 * dt);
      pod.mesh.position.copy(pod.pos);
      pod.mesh.rotation.y += dt * 1.4;
      if (Math.random() < 0.35) {
        this.particles.spawnSmokeTrail(pod.pos, 0x34d399, 1.4);
      }
      if (pod.pos.distanceTo(this.playerPos) < 42) {
        this.rearmAllOrdnance(55);
        this.overdriveTimer = 10.0;
        this.sound.playRadioChirp();
        this.showBanner('SUPPLY POD CAPTURED // +55 HP & 10S WEAPON OVERDRIVE!', 2.6, true);
        this.sound.speakRadio('Clutch grab Lead, weapons overcharged!');
        this.scene.remove(pod.mesh);
        this.supplyPods.splice(i, 1);
      } else if (pod.life <= 0) {
        this.scene.remove(pod.mesh);
        this.supplyPods.splice(i, 1);
      }
    }

    for (let i = this.hitIndicators.length - 1; i >= 0; i--) {
      this.hitIndicators[i].life -= dt;
      if (this.hitIndicators[i].life <= 0) this.hitIndicators.splice(i, 1);
    }
    for (let i = this.floatingHits.length - 1; i >= 0; i--) {
      this.floatingHits[i].life -= dt;
      if (this.floatingHits[i].life <= 0) this.floatingHits.splice(i, 1);
    }
    for (let i = this.killFeed.length - 1; i >= 0; i--) {
      this.killFeed[i].life -= dt;
      if (this.killFeed[i].life <= 0) this.killFeed.splice(i, 1);
    }

    const railChargeRate = diff.id === 'cranked11' ? 58 : 32;
    if (this.loadout.railCharge < 100) {
      this.loadout.railCharge = Math.min(100, this.loadout.railCharge + dt * railChargeRate);
    }

    this.updatePlayerFlight(dt);
    this.updatePlayerWeapons(dt);
    this.updateTargetLock(dt);
    this.updateWingman(dt);
    this.updateEnemies(dt);
    this.updateTorpedoes(dt);
    this.updateProjectiles(dt);
    this.updateMissiles(dt);
    this.updateRockets(dt);
    this.updateBombs(dt);
    this.updateBeams(dt);
    this.updateFlares(dt);
    this.particles.update(dt);
    this.updateCamera(dt);
    const thunder = this.env.update(this.elapsed, this.playerPos, dt);
    if (thunder) {
      this.sound.playExplosion(0.28);
    }

    if (this.rearmRingMesh) {
      const pulse = 0.85 + 0.15 * Math.sin(this.elapsed * 3.5);
      this.rearmRingMesh.scale.setScalar(pulse);
      (this.rearmRingMesh.material as THREE.MeshBasicMaterial).opacity =
        this.rearming ? 0.85 : this.save.weather === 'night' || this.save.weather === 'storm' ? 0.55 : 0.35;
    }

    const activeIncoming = this.missiles.some((m) => !m.fromPlayer && !m.flaredOff && !m.targetCarrier);
    if (!this.practiceMode && this.enemies.length === 0) {
      this.waveTransitionTimer += dt;
      if (this.waveTransitionTimer === dt) {
        const waveBonus = Math.round(500 * this.wave * diff.rewardMult);
        this.awardCredits(waveBonus);
        this.showBanner(`WAVE ${this.wave} CLEARED // +${waveBonus} CR`, 3.0, true);
        this.sound.speakRadio(`Clean sweep, no cap. Wave ${this.wave} cleared.`);
        this.rearmAllOrdnance(45);
      }
      if (this.waveTransitionTimer > 3.2) {
        this.waveTransitionTimer = 0;
        this.wave++;
        this.spawnWave(this.wave);
        const bossAlert = this.wave % 3 === 0 ? ' — ACE BOSS DETECTED!' : '';
        this.showBanner(`WAVE ${this.wave} // ${this.waveTitle}${bossAlert}`, 3.2, true);
      }
    }

    if (activeIncoming && this.elapsed - this.lastIncomingVoice > 26) {
      this.lastIncomingVoice = this.elapsed;
      this.sound.speakRadio('Yo watch out, Fox-2 on your six — pop flares!');
    }
    if (this.playerHp < this.effMaxHp * 0.3 && this.elapsed - this.lastLowHpVoice > 32) {
      this.lastLowHpVoice = this.elapsed;
      this.sound.speakRadio('Bro you are one-shot! Fly low over Nimitz to rearm!');
    }

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);
    const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1)));
    const rollDeg = THREE.MathUtils.radToDeg(Math.atan2(rightVec.y, Math.hypot(rightVec.x, rightVec.z)));
    const headingDeg = ((THREE.MathUtils.radToDeg(Math.atan2(fwd.x, -fwd.z)) % 360) + 360) % 360;

    const afterburner =
      this.afterburnerLocked || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.catapultTimer > 0;
    const throttleFrac = THREE.MathUtils.clamp(
      (this.playerSpeed - this.effMinSpeed) / (this.effAfterburner - this.effMinSpeed),
      0,
      1
    );
    const incomingCount = this.missiles.filter((m) => !m.fromPlayer && !m.flaredOff && !m.targetCarrier).length;
    this.cockpitRig.update(this.cameraMode === 'cockpit', activeIncoming, this.elapsed, {
      speedKts: this.playerSpeed * 3.4,
      altitudeFt: Math.max(0, this.playerPos.y * 12),
      throttle: throttleFrac,
      afterburner,
      afterburnerLocked: this.afterburnerLocked,
      hpFrac: this.playerHp / this.effMaxHp,
      pitchDeg,
      rollDeg,
      gForce: Math.max(1.0, 1.0 + this.gLoad * 6.5),
      ecmActive: this.ecmTimer > 0,
      incomingCount,
      weaponLabel: this.activeWeapon.toUpperCase(),
      lockReady: this.lockProgress >= 1
    });

    this.hud.render(
      {
        playerPos: this.playerPos,
        playerQuat: this.playerQuat,
        speed: this.playerSpeed,
        maxSpeed: this.effAfterburner,
        afterburner,
        afterburnerLocked: this.afterburnerLocked,
        altitude: this.playerPos.y,
        pitchDeg,
        rollDeg,
        headingDeg,
        hp: this.playerHp,
        maxHp: this.effMaxHp,
        carrierPos: this.carrierPos,
        carrierHp: this.carrierHp,
        carrierMaxHp: this.carrierMaxHp,
        supplyPodPositions: this.supplyPods.map((p) => p.pos),
        enemies: this.enemies,
        torpedoes: this.torpedoes,
        wingmanPos: this.wingman ? this.wingman.position : null,
        wingmanThought: this.wingmanThought,
        ecmActive: this.ecmTimer > 0,
        overdriveActive: this.overdriveTimer > 0,
        lockedTargetId: this.lockedTargetId,
        multiLockIds: this.multiLockIds,
        lockProgress: this.lockProgress,
        activeWeapon: this.activeWeapon,
        incomingMissiles: this.missiles,
        hitIndicators: this.hitIndicators,
        floatingHits: this.floatingHits,
        killFeed: this.killFeed,
        contract: this.contract,
        gLoad: this.gLoad,
        sonicFlash: this.sonicFlash,
        rearming: this.rearming,
        camera: this.camera,
        mouseNormX: this.mouseNormX,
        mouseNormY: this.mouseNormY,
        mouseSteerActive: this.save.mouseSteer && performance.now() - this.lastMouseMoveTime < 2200,
        hitMarkerTimer: this.hitMarkerTimer
      },
      this.elapsed
    );

    this.uiSyncTimer += dt;
    if (this.uiSyncTimer > 0.08) {
      this.uiSyncTimer = 0;
      this.emitHudState();
    }
  }

  private updateCarrierCIWS(dt: number): void {
    this.ciwsCooldown -= dt;
    if (this.ciwsCooldown > 0) return;

    const threatMissileIdx = this.missiles.findIndex(
      (m) => !m.fromPlayer && m.targetCarrier && m.position.distanceTo(this.carrierPos) < 620
    );
    if (threatMissileIdx >= 0) {
      this.ciwsCooldown = 0.18;
      const m = this.missiles[threatMissileIdx];
      const turretPos = this.carrierPos.clone().add(new THREE.Vector3(14, 24, -10));
      const dir = m.position.clone().sub(turretPos).normalize();
      const mat = new THREE.MeshBasicMaterial({ color: 0x5bc0eb });
      const tracer = new THREE.Mesh(this.bulletGeo, mat);
      tracer.position.copy(turretPos);
      tracer.lookAt(m.position);
      this.scene.add(tracer);
      this.projectiles.push({
        mesh: tracer,
        position: turretPos,
        velocity: dir.multiplyScalar(640),
        fromPlayer: true,
        damage: 0,
        life: 0.7
      });

      if (Math.random() < 0.34) {
        this.particles.spawnExplosion(m.position, 0.7);
        this.scene.remove(m.mesh);
        this.missiles.splice(threatMissileIdx, 1);
      }
    }
    // Strike Group Escort Destroyers also fire AA flak at close threats
    for (const esc of this.escorts) {
      esc.cooldown -= dt;
      if (esc.cooldown > 0) continue;
      const nearThreat = this.enemies.find((e) => !e.isNaval && e.position.distanceTo(esc.mesh.position) < 750);
      if (nearThreat) {
        esc.cooldown = 0.65;
        const start = esc.mesh.position.clone().add(new THREE.Vector3(0, 12, -32));
        const dir = nearThreat.position.clone().sub(start).normalize();
        const mat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
        const tracer = new THREE.Mesh(this.bulletGeo, mat);
        tracer.position.copy(start);
        tracer.lookAt(nearThreat.position);
        this.scene.add(tracer);
        this.projectiles.push({
          mesh: tracer,
          position: start,
          velocity: dir.multiplyScalar(540),
          fromPlayer: true,
          damage: 4,
          life: 1.4
        });
      }
    }
  }

  private awardCredits(amount: number): void {
    this.sessionCredits += amount;
    this.save.credits += amount;
    writeSaveData(this.save);
  }

  private rearmAllOrdnance(hpBonus: number): void {
    const spec = AIRCRAFT_SPECS[this.selectedJet];
    const upg = this.save.upgrades;
    this.loadout.hasta = this.loadout.maxHasta;
    this.loadout.salvoAmmo = this.loadout.maxSalvo;
    this.loadout.rockets = this.loadout.maxRockets;
    this.loadout.jdam = this.loadout.maxJdam;
    this.loadout.railCharge = 100;
    this.playerFlares = spec.maxFlares + upg.ordnance * 2;
    this.playerHp = Math.min(this.effMaxHp, this.playerHp + hpBonus);
  }

  private updatePlayerFlight(dt: number): void {
    const sens = this.save.sensitivity;
    const pitchSign = this.save.invertPitch ? -1 : 1;

    // Singularity-free 3D quaternion flight model:
    // - W/S (or Mouse Y) pitches smoothly around local wing axis (full 360-deg loops with zero gimbal lock!).
    // - A/D (or Mouse X) turns cleanly and banks into turns.
    // - Q/E performs barrel rolls + sideways strafe slip.
    // - Smart stabilizer gently levels wings upright when upright, AND stabilizes cleanly upside-down when inverted
    //   (zero +-PI branch cuts, zero vibration, zero aggressive flipping!).
    let turnInput = 0;
    let pitchInput = 0;
    let manualRollInput = 0;
    let mouseUsed = false;

    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) turnInput += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) turnInput -= 1;
    if (this.keys.has('KeyQ')) manualRollInput += 1;
    if (this.keys.has('KeyE')) manualRollInput -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) pitchInput += 1 * pitchSign;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) pitchInput -= 1 * pitchSign;

    // Optional plug-and-play Xbox/PS Gamepad analog sticks
    const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
    if (gp) {
      const dead = 0.14;
      const gx = Math.abs(gp.axes[0] ?? 0) > dead ? -(gp.axes[0] ?? 0) : 0;
      const gy = Math.abs(gp.axes[1] ?? 0) > dead ? -(gp.axes[1] ?? 0) : 0;
      const gRoll = Math.abs(gp.axes[2] ?? 0) > dead ? -(gp.axes[2] ?? 0) : 0;
      if (gx !== 0) turnInput += gx;
      if (gy !== 0) pitchInput += gy * pitchSign;
      if (gRoll !== 0) manualRollInput += gRoll;
    }

    const keyboardActive = turnInput !== 0 || pitchInput !== 0 || manualRollInput !== 0;

    if (
      !keyboardActive &&
      this.save.mouseSteer &&
      this.catapultTimer <= 0 &&
      performance.now() - this.lastMouseMoveTime < 1600
    ) {
      mouseUsed = true;
      const dead = 0.085;
      const mx = Math.abs(this.mouseNormX) > dead ? Math.sign(this.mouseNormX) * (Math.abs(this.mouseNormX) - dead) / (1 - dead) : 0;
      const my = Math.abs(this.mouseNormY) > dead ? Math.sign(this.mouseNormY) * (Math.abs(this.mouseNormY) - dead) / (1 - dead) : 0;

      turnInput = -Math.sign(mx) * Math.pow(Math.abs(mx), 1.1) * sens;
      pitchInput = -Math.sign(my) * Math.pow(Math.abs(my), 1.1) * sens * pitchSign;
    }

    const activeControl = keyboardActive || (mouseUsed && (Math.abs(turnInput) > 0.015 || Math.abs(pitchInput) > 0.015));

    let afterburner =
      this.afterburnerLocked ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      Boolean(gp?.buttons[6]?.pressed);
    const airbrake = this.keys.has('ControlLeft') || this.keys.has('KeyC');

    if (afterburner && !this.wasAfterburner && this.catapultTimer <= 0) {
      this.sonicCone.trigger();
      this.sonicFlash = 1.0;
      this.sound.playAfterburnerEngage();
      this.sound.playSonicBoom();
    }
    this.wasAfterburner = afterburner;
    this.sonicCone.update(dt);

    if (this.catapultTimer > 0) {
      this.catapultTimer -= dt;
      afterburner = true;
      this.playerSpeed = THREE.MathUtils.lerp(this.playerSpeed, this.effAfterburner * 0.78, dt * 3.5);
      turnInput = 0;
      manualRollInput = 0;
      pitchInput = this.catapultTimer < 0.65 ? 0.52 : 0;
      if (this.catapultTimer <= 0 && this.gearDeployed) {
        this.setGearState(false);
      }
    } else {
      const targetSpd = afterburner ? this.effAfterburner : airbrake ? this.effMinSpeed : this.effCruiseSpeed;
      this.playerSpeed = THREE.MathUtils.lerp(this.playerSpeed, targetSpd, dt * (afterburner ? 2.0 : 1.5));
    }

    const fwdBefore = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const upBefore = new THREE.Vector3(0, 1, 0).applyQuaternion(this.playerQuat);
    const rightBefore = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);

    if (this.cobraCooldown > 0) this.cobraCooldown = Math.max(0, this.cobraCooldown - dt);

    // Cobra / Immelmann 180-deg Quick-Flip Maneuver (0.48s half-loop pitch + 0.24s snap roll upright)
    if (this.cobraTimer > 0) {
      const prevTimer = this.cobraTimer;
      this.cobraTimer = Math.max(0, this.cobraTimer - dt);
      const totalDur = 0.72;
      const pitchDur = 0.48;
      const tStart = totalDur - prevTimer;
      const tEnd = totalDur - this.cobraTimer;

      // Exact half-loop pitch integral during [0, 0.48s]
      if (tStart < pitchDur) {
        const a0 = Math.max(0, tStart) / pitchDur;
        const a1 = Math.min(pitchDur, tEnd) / pitchDur;
        const stepPitch = ((a1 - Math.sin(2 * Math.PI * a1) / (2 * Math.PI)) - (a0 - Math.sin(2 * Math.PI * a0) / (2 * Math.PI))) * Math.PI;
        const qCobraPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), stepPitch);
        this.playerQuat.multiply(qCobraPitch).normalize();
      }
      // Exact 180-deg upright snap roll during [0.48s, 0.72s]
      if (tEnd > pitchDur) {
        const rollDur = totalDur - pitchDur;
        const b0 = Math.max(0, tStart - pitchDur) / rollDur;
        const b1 = Math.min(rollDur, tEnd - pitchDur) / rollDur;
        const stepRoll = (b1 - b0) * Math.PI;
        const qCobraRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), stepRoll);
        this.playerQuat.multiply(qCobraRoll).normalize();
      }
      this.smoothYawRate = 0;
      this.smoothPitchRate = 0;
      this.smoothRollRate = 0;
      this.gLoad = THREE.MathUtils.lerp(this.gLoad, 1.0, dt * 8);
    } else {
      const desiredYawRate = THREE.MathUtils.clamp(turnInput, -1.2, 1.2) * this.effTurnRate;
      let desiredPitchRate = THREE.MathUtils.clamp(pitchInput, -1.2, 1.2) * this.effPitchSpeed * 1.35;

      // Soft pitch cushion near vertical only during upright mouse steering (keyboard W/S loops 360 deg freely)
      if (mouseUsed && upBefore.y > 0.25) {
        if (fwdBefore.y > 0.90 && desiredPitchRate > 0) {
          desiredPitchRate *= THREE.MathUtils.smoothstep(0.97, 0.90, fwdBefore.y);
        } else if (fwdBefore.y < -0.90 && desiredPitchRate < 0) {
          desiredPitchRate *= THREE.MathUtils.smoothstep(-0.97, -0.90, fwdBefore.y);
        }
      }

      const damp = 1 - Math.exp(-dt * 11.0);
      const stopDamp = 1 - Math.exp(-dt * 20.0);
      this.smoothYawRate = THREE.MathUtils.lerp(this.smoothYawRate, desiredYawRate, Math.abs(desiredYawRate) < 0.01 ? stopDamp : damp);
      this.smoothPitchRate = THREE.MathUtils.lerp(this.smoothPitchRate, desiredPitchRate, Math.abs(desiredPitchRate) < 0.01 ? stopDamp : damp);
      if (Math.abs(desiredYawRate) < 0.01 && Math.abs(this.smoothYawRate) < 0.015) this.smoothYawRate = 0;
      if (Math.abs(desiredPitchRate) < 0.01 && Math.abs(this.smoothPitchRate) < 0.015) this.smoothPitchRate = 0;

      // Wing-level stabilizer: locks straight-path wings level when controlled without turning & keeps inverted steady
      const levelHoriz = Math.hypot(rightBefore.y, upBefore.y);
      const horizWeight = THREE.MathUtils.smoothstep(levelHoriz, 0.25, 0.55);
      let desiredRollRate = 0;

      if (manualRollInput !== 0) {
        desiredRollRate = manualRollInput * 2.8;
      } else if (horizWeight > 0) {
        if (upBefore.y > 0.22) {
          const uprightFade = THREE.MathUtils.smoothstep(upBefore.y, 0.22, 0.65);
          const bankAngle = Math.atan2(rightBefore.y, upBefore.y);
          const targetBank = Math.abs(turnInput) < 0.04 ? 0 : THREE.MathUtils.clamp(this.smoothYawRate * 0.48, -0.68, 0.68);
          desiredRollRate = THREE.MathUtils.clamp((targetBank - bankAngle) * 5.8, -3.2, 3.2) * uprightFade * horizWeight;
        } else if (upBefore.y < -0.22) {
          // Inverted wings-level stabilizer: keeps upside-down flight rock-steady along straight vector!
          const invertedFade = THREE.MathUtils.smoothstep(-upBefore.y, 0.22, 0.65);
          const invBankAngle = Math.atan2(-rightBefore.y, -upBefore.y);
          const targetInvBank = Math.abs(turnInput) < 0.04 ? 0 : THREE.MathUtils.clamp(this.smoothYawRate * 0.42, -0.58, 0.58);
          desiredRollRate = THREE.MathUtils.clamp((targetInvBank - invBankAngle) * 5.0, -2.8, 2.8) * invertedFade * horizWeight;
        }
      }
      this.smoothRollRate = THREE.MathUtils.lerp(this.smoothRollRate, desiredRollRate, Math.abs(desiredRollRate) < 0.02 ? stopDamp : damp);

      // Yaw around smoothly blended up axis (world +Y when upright, world -Y when inverted, local up through knife-edge/vertical)
      const worldUpBlend =
        THREE.MathUtils.smoothstep(Math.abs(upBefore.y), 0.25, 0.70) *
        THREE.MathUtils.smoothstep(levelHoriz, 0.30, 0.65);
      const signedWorldUp = new THREE.Vector3(0, upBefore.y >= 0 ? 1 : -1, 0);
      const yawAxis = upBefore.clone().lerp(signedWorldUp, worldUpBlend).normalize();

      const qYaw = new THREE.Quaternion().setFromAxisAngle(yawAxis, this.smoothYawRate * dt);
      const qLocalPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.smoothPitchRate * dt);
      const qLocalRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.smoothRollRate * dt);
      this.playerQuat.premultiply(qYaw).multiply(qLocalPitch).multiply(qLocalRoll).normalize();
      const rawG = (Math.abs(this.smoothPitchRate) * 0.45 + Math.abs(this.smoothYawRate) * 0.25) * (this.playerSpeed / Math.max(80, this.effCruiseSpeed));
      this.gLoad = THREE.MathUtils.lerp(this.gLoad, rawG, dt * 6);
    }

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const rightNow = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);
    this.playerPos.addScaledVector(forward, this.playerSpeed * dt);
    if (manualRollInput !== 0 && this.catapultTimer <= 0) {
      // Crisp sideways lateral slip when pressing Q (left) or E (right)
      this.playerPos.addScaledVector(rightNow, -manualRollInput * 58 * dt);
    }

    // Wingtip contrails
    this.contrailTimer += dt;
    if ((afterburner || Math.abs(rightNow.y) > 0.28 || Math.abs(this.smoothRollRate) > 0.35 || Math.abs(this.smoothPitchRate) > 0.6) && this.contrailTimer > 0.04 && this.catapultTimer <= 0) {
      this.contrailTimer = 0;
      for (const side of [-5.2, 5.2]) {
        const tip = this.playerPos.clone().addScaledVector(rightNow, side).addScaledVector(forward, -2.5);
        this.particles.spawnSmokeTrail(tip, 0xe8f4ff, 0.52);
      }
    }

    // Player damaged hull smoke
    if (this.playerHp < this.effMaxHp * 0.35) {
      this.playerDmgSmokeTimer += dt;
      if (this.playerDmgSmokeTimer > 0.07) {
        this.playerDmgSmokeTimer = 0;
        this.particles.spawnSmokeTrail(this.playerPos.clone().addScaledVector(forward, -4), 0x333942, 1.0);
      }
    }

    const horizDist = Math.hypot(this.playerPos.x - this.carrierPos.x, this.playerPos.z - this.carrierPos.z);
    if (horizDist > 4000) {
      const toCenter = this.carrierPos.clone().sub(this.playerPos).setY(0);
      const horizFwd = new THREE.Vector3(forward.x, 0, forward.z);
      if (toCenter.lengthSq() > 0.01 && horizFwd.lengthSq() > 0.01) {
        toCenter.normalize();
        horizFwd.normalize();
        const turnAngle = Math.atan2(
          horizFwd.z * toCenter.x - horizFwd.x * toCenter.z,
          THREE.MathUtils.clamp(horizFwd.dot(toCenter), -1, 1)
        );
        const qReturn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turnAngle * Math.min(1, dt * 1.4));
        this.playerQuat.premultiply(qReturn).normalize();
      }
      this.showBanner('RETURNING TO COMBAT ZONE', 1.2);
    }

    if (this.playerPos.y > 1100) this.playerPos.y = 1100;
    if (this.catapultTimer > 0.65) {
      this.playerPos.y = Math.max(this.playerPos.y, 22 + this.carrierPos.y);
    }

    const waveH = this.env.sampleWaveHeight(this.playerPos.x, this.playerPos.z, this.elapsed);
    const altAboveWave = this.playerPos.y - waveH;

    // Auto-GCAS: when uncontrolled & dangerously close to the ocean while descending, smoothly pull up & level upright!
    if (!activeControl && this.catapultTimer <= 0 && this.cobraTimer <= 0 && ((altAboveWave < 56 && forward.y < 0.08) || altAboveWave < 28)) {
      const hLen = Math.hypot(forward.x, forward.z);
      const safeDir = new THREE.Vector3(hLen > 0.05 ? forward.x : 0, 0, hLen > 0.05 ? forward.z : -1).normalize();
      safeDir.y = 0.28;
      safeDir.normalize();
      const targetPt = this.playerPos.clone().add(safeDir);
      const lookMat = new THREE.Matrix4().lookAt(this.playerPos, targetPt, new THREE.Vector3(0, 1, 0));
      const safeQ = new THREE.Quaternion().setFromRotationMatrix(lookMat);
      this.playerQuat.rotateTowards(safeQ, dt * 3.6);
      this.smoothYawRate = 0;
      this.smoothPitchRate = 0;
      this.smoothRollRate = 0;
      this.showBanner('AUTO-GCAS // PULLING UP & STABILIZING', 0.85);
    }

    if (this.playerPos.y < waveH + 22 && this.catapultTimer <= 0) {
      if (Math.random() < 0.65) {
        this.particles.spawnSprayWake(new THREE.Vector3(this.playerPos.x, waveH + 1.0, this.playerPos.z), forward);
      }
      if (this.playerPos.y < waveH + 14 && Math.random() < 0.35) {
        this.particles.spawnSplash(new THREE.Vector3(this.playerPos.x, waveH, this.playerPos.z), 0.55);
      }
    }
    if (this.playerPos.y < waveH + 6.5) {
      this.playerPos.y = waveH + 6.5;
      if (forward.y < -0.18) {
        this.particles.spawnSplash(new THREE.Vector3(this.playerPos.x, waveH, this.playerPos.z), 1.1);
        this.damagePlayer(6);
        const liftTarget = new THREE.Vector3(forward.x, 0.25, forward.z).normalize();
        const qLift = new THREE.Quaternion().setFromUnitVectors(forward, liftTarget);
        this.playerQuat.premultiply(qLift).normalize();
      }
    }

    // Carrier Trap Landing (deck touch-and-go bonus!) or low flyover rearm
    const distCarrier = Math.hypot(this.playerPos.x - this.carrierPos.x, this.playerPos.z - this.carrierPos.z);
    const deckY = 21 + this.carrierPos.y;
    if (distCarrier < 115 && this.playerPos.y <= deckY + 8 && this.catapultTimer <= 0 && this.trapCooldown <= 0) {
      this.trapCooldown = 8.0;
      this.rearmAllOrdnance(this.effMaxHp);
      this.awardCredits(250);
      this.catapultTimer = 1.25;
      this.setGearState(true);
      this.unlockMedal('TRAP ACE');
      this.showBanner('CARRIER TRAP LANDING // +250 CR & FULL REARM', 2.6, true);
    } else if (distCarrier < 200 && this.playerPos.y < 100 && this.catapultTimer <= 0) {
      this.rearming = true;
      this.rearmAllOrdnance(20 * dt);
    } else {
      this.rearming = false;
    }

    this.playerRoot.position.copy(this.playerPos);
    this.playerRoot.quaternion.copy(this.playerQuat);

    const throttleNorm = THREE.MathUtils.clamp(
      (this.playerSpeed - this.effMinSpeed) / (this.effAfterburner - this.effMinSpeed),
      0,
      1.0
    );
    this.sound.updateEngine(true, throttleNorm, afterburner);
    if (this.playerFlameRig) {
      this.playerFlameRig.update(this.elapsed, throttleNorm, afterburner, this.overdriveTimer > 0 || this.afterburnerLocked);
    }
  }

  public cycleWingmanOrder(): void {
    const order: WingmanOrder[] = ['attack', 'cover', 'carrier'];
    const next = order[(order.indexOf(this.wingmanOrder) + 1) % order.length];
    this.wingmanOrder = next;
    const msg: Record<WingmanOrder, string> = {
      attack: 'VIPER-2: WILCO — ENGAGING PRIORITY HOSTILES!',
      cover: 'VIPER-2: BREAKING TO COVER YOUR SIX!',
      carrier: 'VIPER-2: ESCORTING CVN-68 NIMITZ!'
    };
    const voice: Record<WingmanOrder, string> = {
      attack: 'Say less, locking in on main threats.',
      cover: 'Gotchu bro, sliding onto your six.',
      carrier: 'Bet, camping the Nimitz deck for us.'
    };
    this.showBanner(msg[next], 2.0, true);
    this.sound.speakRadio(voice[next], true);
    this.emitHudState();
  }

  private updateWingman(dt: number): void {
    if (!this.wingman) return;
    const w = this.wingman;
    w.fireCooldown -= dt;
    w.missileCooldown -= dt;
    w.trailTimer += dt;
    this.wingmanThinkTimer -= dt;
    w.flameRig.update(this.elapsed + 3.1, 0.82, this.enemies.length > 0);

    // Autonomous contextual reasoning: decides threat priority & reports thoughts
    const banditChasingPlayer = this.enemies.find(
      (e) => (e.kind === 'su30' || e.kind === 'su57') && e.position.distanceTo(this.playerPos) < 420
    );
    const bomberThreat = this.enemies.find((e) => (e.kind === 'b2' || e.kind === 'cruiser') && e.position.distanceTo(this.carrierPos) < 1200);
    const boss = this.enemies.find((e) => e.isBoss);

    let target: EnemyEntity | null = null;
    if (this.wingmanOrder === 'cover') {
      target = banditChasingPlayer ?? [...this.enemies].sort((a, b) => a.position.distanceTo(this.playerPos) - b.position.distanceTo(this.playerPos))[0] ?? null;
      this.wingmanThought = target ? `GOT YOUR SIX (${target.label})` : 'WATCHING YOUR TAIL';
    } else if (this.wingmanOrder === 'carrier') {
      target = bomberThreat ?? [...this.enemies].sort((a, b) => a.position.distanceTo(this.carrierPos) - b.position.distanceTo(this.carrierPos))[0] ?? null;
      this.wingmanThought = target ? `CAMPING NIMITZ (${target.label})` : 'DECK PATROL';
    } else {
      if (banditChasingPlayer && this.wingmanThinkTimer <= 0) {
        this.wingmanThinkTimer = 18;
        this.sound.speakRadio('Bro someone is riding your six — breaking to clear them!');
      }
      target =
        this.enemies.find((e) => e.id === this.lockedTargetId) ??
        banditChasingPlayer ??
        boss ??
        bomberThreat ??
        this.enemies[0] ??
        null;
      this.wingmanThought = target ? `LOCKED ON ${target.label}` : this.practiceMode ? 'CHILLIN FORMATION' : 'SKY CLEAR NO CAP';
    }

    const patrolPos =
      this.wingmanOrder === 'carrier'
        ? this.carrierPos.clone().add(new THREE.Vector3(Math.cos(this.elapsed * 0.4) * 240, 110, Math.sin(this.elapsed * 0.4) * 240))
        : this.playerPos.clone().add(new THREE.Vector3(-45, 14, 38));

    const goalPos = target
      ? target.position.clone().add(new THREE.Vector3(Math.cos(this.elapsed) * 140, 42, Math.sin(this.elapsed) * 140))
      : patrolPos;

    const desiredDir = goalPos.sub(w.position).normalize();
    const targetQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), desiredDir);
    w.quaternion.slerp(targetQ, dt * 1.4);

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(w.quaternion);
    w.position.addScaledVector(fwd, w.speed * dt);
    if (w.position.y < 36) w.position.y = 36;
    w.mesh.position.copy(w.position);
    w.mesh.quaternion.copy(w.quaternion);

    if (w.trailTimer > 0.08) {
      w.trailTimer = 0;
      this.particles.spawnSmokeTrail(w.position.clone().addScaledVector(fwd, -10), 0xbae6fd, 0.7);
    }

    if (target) {
      const toT = target.position.clone().sub(w.position);
      const dist = toT.length();
      if (dist < 620 && fwd.angleTo(toT.normalize()) < 0.35 && w.fireCooldown <= 0) {
        w.fireCooldown = 0.55;
        const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const b = new THREE.Mesh(this.bulletGeo, mat);
        const start = w.position.clone().addScaledVector(fwd, 8);
        b.position.copy(start);
        b.lookAt(target.position);
        this.scene.add(b);
        this.projectiles.push({
          mesh: b,
          position: start,
          velocity: target.position.clone().sub(start).normalize().multiplyScalar(520),
          fromPlayer: true,
          damage: 6,
          life: 2.0
        });
      }
      if (dist < 1100 && w.missileCooldown <= 0) {
        w.missileCooldown = 14;
        const { group } = this.models.instantiate('missile');
        group.position.copy(w.position);
        group.quaternion.copy(w.quaternion);
        this.scene.add(group);
        this.missiles.push({
          mesh: group,
          position: w.position.clone(),
          quaternion: w.quaternion.clone(),
          speed: 240,
          fromPlayer: true,
          targetEnemyId: target.id,
          damage: 45,
          life: 7.0,
          turnRate: 3.1,
          trailTimer: 0,
          flaredOff: false
        });
        this.showBanner('VIPER-2: FOX 2, ENGAGING BANDIT!', 1.8, true);
      }
    }
  }

  private updatePlayerWeapons(dt: number): void {
    const spec = AIRCRAFT_SPECS[this.selectedJet];
    const ovMult = this.overdriveTimer > 0 ? 0.55 : 1.0;
    const cdMult = DIFFICULTIES[this.save.difficulty].playerCooldownMult * ovMult;
    if (this.cannonCooldown > 0) this.cannonCooldown -= dt;
    if (this.secondaryCooldown > 0) this.secondaryCooldown -= dt;
    if (this.flareCooldown > 0) this.flareCooldown -= dt;

    const gp = navigator.getGamepads ? navigator.getGamepads()[0] : null;
    const gpOnce = (btnIdx: number): boolean => {
      const pressed = Boolean(gp?.buttons[btnIdx]?.pressed);
      const was = this.gpPrevButtons.get(btnIdx) ?? false;
      this.gpPrevButtons.set(btnIdx, pressed);
      return pressed && !was;
    };

    const cannonHeld = this.keys.has('Space') || this.mouseDownLeft || Boolean(gp?.buttons[7]?.pressed) || Boolean(gp?.buttons[0]?.pressed);
    if (cannonHeld && this.cannonCooldown <= 0) {
      this.cannonCooldown = cdMult / spec.cannonRate;
      this.firePlayerCannon(spec.cannonDamage);
    }

    if ((this.keys.has('KeyF') || gpOnce(2)) && this.secondaryCooldown <= 0) {
      this.fireActiveSecondary();
    }

    if (this.keys.has('KeyR') && this.secondaryCooldown <= 0) {
      this.fireSalvo();
    }

    if (this.keys.has('KeyB') && this.secondaryCooldown <= 0) {
      this.fireJdam();
    }

    if ((this.keys.has('KeyX') || this.keys.has('KeyG') || gpOnce(5)) && this.flareCooldown <= 0) {
      this.deployFlares();
    }

    if (gpOnce(3)) this.triggerCobraFlip();
    if (gpOnce(4)) {
      const next = WEAPON_ORDER[(WEAPON_ORDER.indexOf(this.activeWeapon) + 1) % WEAPON_ORDER.length];
      this.selectWeapon(next);
    }
  }

  private fireActiveSecondary(): void {
    if (this.secondaryCooldown > 0) return;
    switch (this.activeWeapon) {
      case 'hasta':
        this.fireHastaSingle();
        break;
      case 'salvo':
        this.fireSalvo();
        break;
      case 'rockets':
        this.fireRocketPod();
        break;
      case 'jdam':
        this.fireJdam();
        break;
      case 'railgun':
        this.fireRailgun();
        break;
    }
  }

  private firePlayerCannon(damage: number): void {
    this.sound.playCannon();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);

    let fireDir = fwd.clone();
    if (this.lockedTargetId !== null) {
      const target = this.enemies.find((e) => e.id === this.lockedTargetId);
      if (target) {
        const dist = target.position.distanceTo(this.playerPos);
        const leadPos = target.position.clone().addScaledVector(target.velocity, Math.min(1.4, dist / 560));
        const toLead = leadPos.sub(this.playerPos).normalize();
        if (fwd.angleTo(toLead) < 0.11) {
          fireDir = toLead;
        }
      }
    }

    for (const side of [-1.8, 1.8]) {
      const pos = this.playerPos.clone().addScaledVector(fwd, 7).addScaledVector(right, side);
      const mat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
      const mesh = new THREE.Mesh(this.bulletGeo, mat);
      mesh.position.copy(pos);
      mesh.lookAt(pos.clone().add(fireDir));
      this.scene.add(mesh);

      const vel = fireDir.clone().multiplyScalar(560 + this.playerSpeed * 0.5);
      this.projectiles.push({ mesh, position: pos, velocity: vel, fromPlayer: true, damage, life: 2.2 });
    }
  }

  private spawnPlayerMissile(targetId: number | null, lateralOffset: number, verticalOffset = -1.2): void {
    const spec = AIRCRAFT_SPECS[this.selectedJet];
    const { group } = this.models.instantiate('missile');
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.playerQuat);

    const startPos = this.playerPos
      .clone()
      .addScaledVector(fwd, 4)
      .addScaledVector(right, lateralOffset)
      .addScaledVector(up, verticalOffset);
    group.position.copy(startPos);
    group.quaternion.copy(this.playerQuat);
    this.scene.add(group);

    this.missiles.push({
      mesh: group,
      position: startPos,
      quaternion: this.playerQuat.clone(),
      speed: Math.max(this.playerSpeed + 125, 260),
      fromPlayer: true,
      targetEnemyId: targetId,
      damage: spec.missileDamage,
      life: 7.5,
      turnRate: 3.6,
      trailTimer: 0,
      flaredOff: false
    });
  }

  private fireHastaSingle(): void {
    if (this.loadout.hasta <= 0 || this.secondaryCooldown > 0) return;
    const cdMult = DIFFICULTIES[this.save.difficulty].playerCooldownMult;
    this.loadout.hasta--;
    this.secondaryCooldown = 0.4 * cdMult;
    this.sound.playMissileLaunch();
    this.triggerWeaponBay();
    this.screenShake = Math.max(this.screenShake, 0.2);
    const side = this.loadout.hasta % 2 === 0 ? -2.2 : 2.2;
    this.spawnPlayerMissile(this.lockProgress >= 0.35 ? this.lockedTargetId : null, side);
  }

  private fireSalvo(): void {
    if (this.loadout.salvoAmmo <= 0 || this.secondaryCooldown > 0) return;
    const cdMult = DIFFICULTIES[this.save.difficulty].playerCooldownMult;
    this.loadout.salvoAmmo--;
    this.secondaryCooldown = 0.9 * cdMult;
    this.sound.playMissileLaunch();
    this.triggerWeaponBay();
    this.screenShake = Math.max(this.screenShake, 0.34);

    const targets = this.multiLockIds.length > 0 ? this.multiLockIds : [this.lockedTargetId];
    const offsets = [-3.6, -1.6, 1.6, 3.6];
    for (let i = 0; i < 4; i++) {
      const tid = targets[i % targets.length] ?? null;
      this.spawnPlayerMissile(tid, offsets[i], -1.4 - (i % 2) * 0.4);
    }
    this.showBanner('4X SALVO LAUNCHED', 1.2);
  }

  private fireRocketPod(): void {
    if (this.loadout.rockets <= 0 || this.secondaryCooldown > 0) return;
    const cdMult = DIFFICULTIES[this.save.difficulty].playerCooldownMult;
    const count = Math.min(8, this.loadout.rockets);
    this.loadout.rockets -= count;
    this.secondaryCooldown = 0.6 * cdMult;
    this.sound.playRocket();
    this.screenShake = Math.max(this.screenShake, 0.24);

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.playerQuat);

    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -3.2 : 3.2;
      const pos = this.playerPos
        .clone()
        .addScaledVector(fwd, 5 + (i % 4) * 1.5)
        .addScaledVector(right, side + (Math.random() - 0.5) * 0.8)
        .addScaledVector(up, -0.8 + (Math.random() - 0.5) * 0.6);

      const mesh = createRocketMesh();
      mesh.position.copy(pos);
      mesh.quaternion.copy(this.playerQuat);
      this.scene.add(mesh);

      const dir = fwd
        .clone()
        .addScaledVector(right, (Math.random() - 0.5) * 0.04)
        .addScaledVector(up, (Math.random() - 0.5) * 0.04)
        .normalize();

      this.rockets.push({
        mesh,
        position: pos,
        velocity: dir.multiplyScalar(this.playerSpeed + 340),
        damage: 34,
        life: 3.4,
        trailTimer: 0
      });
    }
  }

  private fireJdam(): void {
    if (this.loadout.jdam <= 0 || this.secondaryCooldown > 0) return;
    const cdMult = DIFFICULTIES[this.save.difficulty].playerCooldownMult;
    this.loadout.jdam--;
    this.secondaryCooldown = 0.8 * cdMult;
    this.sound.playBombDrop();
    this.triggerWeaponBay();
    this.screenShake = Math.max(this.screenShake, 0.24);

    const bombGroup = createJdamMesh();
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const pos = this.playerPos.clone().add(new THREE.Vector3(0, -2.2, 0));
    bombGroup.position.copy(pos);
    bombGroup.quaternion.copy(this.playerQuat);
    this.scene.add(bombGroup);

    let targetPos: THREE.Vector3 | null = null;
    if (this.lockedTargetId !== null) {
      const t = this.enemies.find((e) => e.id === this.lockedTargetId);
      if (t) targetPos = t.position.clone();
    } else {
      const sub = this.enemies.find((e) => e.isNaval);
      if (sub && sub.position.distanceTo(this.playerPos) < 1800) {
        targetPos = sub.position.clone();
      }
    }

    this.bombs.push({
      mesh: bombGroup,
      position: pos,
      velocity: fwd.multiplyScalar(this.playerSpeed * 0.95).add(new THREE.Vector3(0, -18, 0)),
      targetPos,
      damage: 215,
      blastRadius: 125,
      life: 10
    });
    this.showBanner('JDAM STRIKE RELEASED', 1.2);
  }

  private fireRailgun(): void {
    if (this.loadout.railCharge < 100 || this.secondaryCooldown > 0) return;
    const cdMult = DIFFICULTIES[this.save.difficulty].playerCooldownMult;
    this.loadout.railCharge = 0;
    this.secondaryCooldown = 0.45 * cdMult;
    this.sound.playRailgun();
    this.screenShake = Math.max(this.screenShake, 0.38);

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);

    let fireDir = fwd.clone();
    if (this.lockedTargetId !== null) {
      const t = this.enemies.find((e) => e.id === this.lockedTargetId);
      if (t) {
        const toT = t.position.clone().sub(this.playerPos).normalize();
        if (fwd.angleTo(toT) < 0.24) {
          fireDir = toT;
        }
      }
    }

    const maxRange = 2200;
    for (const side of [-2.4, 2.4]) {
      const start = this.playerPos.clone().addScaledVector(fwd, 5).addScaledVector(right, side);
      let hitDist = maxRange;

      for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
        const e = this.enemies[ei];
        const toE = e.position.clone().sub(start);
        const proj = toE.dot(fireDir);
        if (proj > 0 && proj < hitDist) {
          const perp = toE.clone().addScaledVector(fireDir, -proj).length();
          if (perp < e.radius + 12) {
            hitDist = proj;
            const hitPoint = start.clone().addScaledVector(fireDir, proj);
            let finalDmg = 78;
            let isCrit = false;
            if (e.isBoss && this.isBossWeakpointHit(e, hitPoint)) {
              finalDmg = Math.round(78 * 2.2);
              isCrit = true;
              this.showBanner('RAILGUN WEAKPOINT CRIT // 2.2X DMG!', 1.2);
            }
            this.particles.spawnExplosion(hitPoint, 0.85);
            this.hitMarkerTimer = 0.25;
            this.sound.playHit();
            this.damageEnemy(ei, finalDmg, 'railgun', isCrit);
          }
        }
      }

      const end = start.clone().addScaledVector(fireDir, hitDist);
      const beamGeo = new THREE.CylinderGeometry(0.48, 0.48, hitDist, 6);
      beamGeo.rotateX(Math.PI / 2);
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0x5bc0eb,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending
      });
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamMesh.position.copy(start).lerp(end, 0.5);
      beamMesh.lookAt(end);
      this.scene.add(beamMesh);
      this.beams.push({ mesh: beamMesh, life: 0.26, maxLife: 0.26 });
    }
  }

  private deployFlares(): void {
    const cdMult = DIFFICULTIES[this.save.difficulty].playerCooldownMult;
    if (this.playerFlares <= 0 || this.flareCooldown > 0) return;
    this.playerFlares--;
    this.flareCooldown = 0.7 * cdMult;
    this.sound.playFlare();

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);

    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
      const mesh = new THREE.Mesh(this.flareGeo, mat);
      const pos = this.playerPos.clone().addScaledVector(fwd, -7);
      mesh.position.copy(pos);
      this.scene.add(mesh);

      const side = i % 2 === 0 ? -1 : 1;
      const vel = fwd
        .clone()
        .multiplyScalar(20)
        .addScaledVector(right, side * (22 + Math.random() * 14))
        .add(new THREE.Vector3(0, -12 - Math.random() * 8, 0));
      this.flares.push({ mesh, position: pos, velocity: vel, life: 2.0 });
    }

    let deflected = 0;
    for (const m of this.missiles) {
      if (!m.fromPlayer && !m.targetCarrier && !m.flaredOff && m.position.distanceTo(this.playerPos) < 650) {
        m.flaredOff = true;
        deflected++;
      }
    }
    if (deflected > 0) {
      this.showBanner('MISSILE EVADED', 1.4);
    }
  }

  private updateTargetLock(dt: number): void {
    if (this.enemies.length === 0) {
      this.lockedTargetId = null;
      this.multiLockIds = [];
      this.lockProgress = 0;
      return;
    }

    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    let bestId: number | null = null;
    let bestScore = Infinity;
    const candidates: { id: number; score: number }[] = [];

    for (const e of this.enemies) {
      const toEnemy = e.position.clone().sub(this.playerPos);
      const dist = toEnemy.length();
      if (dist > 3000) continue;
      const angle = fwd.angleTo(toEnemy.normalize());
      if (angle < 0.85) {
        const s = angle * 1400 + dist * 0.25;
        candidates.push({ id: e.id, score: s });
        if (s < bestScore) {
          bestScore = s;
          bestId = e.id;
        }
      }
    }

    candidates.sort((a, b) => a.score - b.score);
    this.multiLockIds = candidates.slice(0, 4).map((c) => c.id);

    if (bestId !== null) {
      if (bestId !== this.lockedTargetId) {
        this.lockedTargetId = bestId;
        this.lockProgress = 0.25;
      } else {
        const target = this.enemies.find((e) => e.id === bestId);
        if (target) {
          const ang = fwd.angleTo(target.position.clone().sub(this.playerPos).normalize());
          if (ang < 0.45) {
            this.lockProgress = Math.min(1, this.lockProgress + dt * 1.65);
          } else {
            this.lockProgress = Math.max(0.15, this.lockProgress - dt * 0.4);
          }
        }
      }
    } else if (!this.enemies.some((e) => e.id === this.lockedTargetId)) {
      this.lockedTargetId = this.enemies[0]?.id ?? null;
      this.lockProgress = 0;
    } else {
      this.lockProgress = Math.max(0, this.lockProgress - dt * 0.7);
    }

    this.sound.updateLockTone(this.lockProgress >= 1, this.lockProgress > 0.2 && this.lockProgress < 1);
  }

  private cycleTarget(): void {
    if (this.enemies.length === 0) return;
    const idx = this.enemies.findIndex((e) => e.id === this.lockedTargetId);
    const next = this.enemies[(idx + 1) % this.enemies.length];
    this.lockedTargetId = next.id;
    this.lockProgress = 0.25;
  }

  private updateEnemies(dt: number): void {
    const diff = DIFFICULTIES[this.save.difficulty];
    let incomingAlert = false;
    for (const m of this.missiles) {
      if (!m.fromPlayer && !m.flaredOff && !m.targetCarrier) incomingAlert = true;
    }
    this.sound.updateMissileWarning(incomingAlert);

    for (const e of this.enemies) {
      e.aiTimer += dt;
      e.fireCooldown -= dt;
      e.missileCooldown -= dt;
      e.trailTimer += dt;
      if (e.mixer) e.mixer.update(dt);

      // Damaged enemy smoke trail
      if (!e.isNaval && e.hp < e.maxHp * 0.42 && e.trailTimer > 0.05) {
        this.particles.spawnSmokeTrail(e.position, 0x2a2f38, 1.35);
      }

      // Boss Countermeasure Flares against incoming player missiles
      if (e.isBoss && e.bossFlareCooldown !== undefined) {
        e.bossFlareCooldown -= dt;
        if (e.bossFlareCooldown <= 0) {
          const threat = this.missiles.find(
            (m) => m.fromPlayer && !m.flaredOff && m.targetEnemyId === e.id && m.position.distanceTo(e.position) < 250
          );
          if (threat) {
            e.bossFlareCooldown = 9.0;
            threat.flaredOff = true;
            this.particles.spawnHitSpark(e.position);
            this.showBanner(`${e.label} DEPLOYED FLARES — USE GUNS / RAILGUN!`, 2.0, true);
          }
        }
      }

      const flame = this.enemyFlameRigs.get(e.id);
      if (flame) {
        flame.update(this.elapsed + e.id, 0.85, Boolean(e.isBoss) || diff.id === 'hard' || diff.id === 'cranked11');
      }

      if (e.kind === 'cruiser') {
        // Armored Guided-Missile Cruiser circling outer carrier perimeter
        e.patrolAngle += dt * 0.024;
        const targetPt = new THREE.Vector3(
          this.carrierPos.x + Math.cos(e.patrolAngle) * 860,
          0,
          this.carrierPos.z + Math.sin(e.patrolAngle) * 860
        );
        const desiredDir = targetPt.sub(e.position).normalize();
        const targetQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), desiredDir);
        e.quaternion.slerp(targetQ, dt * 0.6);
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(e.quaternion);
        e.velocity.copy(fwd).multiplyScalar(e.speed);
        e.position.addScaledVector(e.velocity, dt);
        const buoy = this.env.sampleHullBuoyancy(e.position.x, e.position.z, fwd.x, fwd.z, 65, 10, this.elapsed);
        e.position.y = THREE.MathUtils.lerp(e.position.y, buoy.y - 1.2, 1 - Math.exp(-dt * 4));
        const rockQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(buoy.pitch * 0.7, 0, -buoy.roll * 0.7, 'YXZ'));
        e.mesh.position.copy(e.position);
        e.mesh.quaternion.copy(e.quaternion).multiply(rockQ);

        if (e.fireCooldown <= 0 && e.position.distanceTo(this.playerPos) < 1200) {
          e.fireCooldown = 1.15 / diff.enemyFireRateMult;
          this.fireEnemyCannon(e);
        }
        if (e.missileCooldown <= 0) {
          e.missileCooldown = 13 / diff.enemyFireRateMult;
          this.fireEnemyMissile(e, Math.random() < 0.55);
        }
        continue;
      } else if (e.kind === 'sam_site') {
        // Stationary island SAM radar turret firing surface-to-air missiles & AA tracers
        const toPlayer = this.playerPos.clone().sub(e.position);
        const dist = toPlayer.length();
        e.mesh.rotation.y += dt * 0.9;
        if (dist < 1300 && e.fireCooldown <= 0) {
          e.fireCooldown = 1.6 / diff.enemyFireRateMult;
          this.fireEnemyCannon(e);
        }
        if (dist < 1850 && e.missileCooldown <= 0) {
          e.missileCooldown = 15 / diff.enemyFireRateMult;
          this.fireEnemyMissile(e, false);
        }
        continue;
      } else if (e.kind === 'submarine') {
        e.patrolAngle += dt * 0.035;
        const targetPt = new THREE.Vector3(
          this.carrierPos.x + Math.cos(e.patrolAngle) * 620,
          e.position.y,
          this.carrierPos.z + Math.sin(e.patrolAngle) * 620
        );
        const desiredDir = targetPt.sub(e.position).normalize();
        const targetQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), desiredDir);
        e.quaternion.slerp(targetQ, dt * 0.8);
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(e.quaternion);
        e.velocity.copy(fwd).multiplyScalar(e.speed);
        e.position.addScaledVector(e.velocity, dt);

        // Periscope dive cycle
        if (e.subDiveTimer !== undefined) {
          e.subDiveTimer -= dt;
          if (e.subDiveTimer <= 0) {
            e.isSubmerged = !e.isSubmerged;
            e.subDiveTimer = e.isSubmerged ? 6.5 : 14.0;
            if (e.isSubmerged) {
              this.launchTorpedo(e);
            }
          }
        }

        const buoy = this.env.sampleHullBuoyancy(e.position.x, e.position.z, fwd.x, fwd.z, 26, 6, this.elapsed);
        const targetSubY = buoy.y - (e.isSubmerged ? 5.2 : 0.5);
        const damp = 1 - Math.exp(-dt * 3.8);
        e.position.y = THREE.MathUtils.lerp(e.position.y, targetSubY, damp);

        const rockQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(buoy.pitch * 0.9, 0, -buoy.roll * 0.9, 'YXZ'));
        e.mesh.position.copy(e.position);
        e.mesh.quaternion.copy(e.quaternion).multiply(rockQ);

        if (e.trailTimer > 0.16) {
          e.trailTimer = 0;
          this.particles.spawnSmokeTrail(e.position.clone().addScaledVector(fwd, -32).setY(buoy.y + 0.8), 0xdbeafe, 2.2);
        }

        if (!e.isSubmerged && e.missileCooldown <= 0) {
          e.missileCooldown = (14 + Math.random() * 6) / diff.enemyFireRateMult;
          this.fireEnemyMissile(e, true);
        }
        continue;
      } else if (e.kind === 'b2') {
        const targetPt = this.carrierPos.clone().add(new THREE.Vector3(Math.sin(e.aiTimer * 0.2) * 140, 240, 0));
        const toCarrier = targetPt.sub(e.position);
        const dist = toCarrier.length();
        const desiredDir = toCarrier.normalize();
        const targetQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), desiredDir);
        e.quaternion.slerp(targetQ, dt * 0.65);

        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(e.quaternion);
        e.velocity.copy(fwd).multiplyScalar(e.speed);
        e.position.addScaledVector(e.velocity, dt);

        if (e.trailTimer > 0.08) {
          e.trailTimer = 0;
          this.particles.spawnSmokeTrail(e.position.clone().addScaledVector(fwd, -14), 0xfed7aa, 1.3);
        }

        if (dist < 820 && !e.bombBayOpened && e.mixer) {
          e.bombBayOpened = true;
          const rootClips = this.models.instantiate('b2').animations;
          const bayClip = rootClips.find((c) => c.name.toLowerCase().includes('bomb'));
          if (bayClip) {
            const act = e.mixer.clipAction(bayClip);
            act.setLoop(THREE.LoopOnce, 1);
            act.clampWhenFinished = true;
            act.play();
          }
        }
        if (dist < 950 && e.missileCooldown <= 0) {
          e.missileCooldown = 11 / diff.enemyFireRateMult;
          this.fireEnemyMissile(e, true);
        }
      } else {
        const toPlayer = this.playerPos.clone().sub(e.position);
        const dist = toPlayer.length();
        const weave = new THREE.Vector3(Math.sin(e.aiTimer * 1.4 + e.id) * 80, Math.cos(e.aiTimer * 1.1) * 40, 0);
        const aimPt =
          dist < 240
            ? this.playerPos.clone().add(new THREE.Vector3(Math.cos(e.aiTimer) * 340, 120, Math.sin(e.aiTimer) * 340))
            : this.playerPos.clone().add(weave);

        const desiredDir = aimPt.sub(e.position).normalize();
        const targetQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), desiredDir);
        const turnAgility = (e.kind === 'su57' ? 1.3 : 1.0) * diff.enemySpeedMult * (e.isBoss ? 1.2 : 1.0);
        e.quaternion.slerp(targetQ, dt * turnAgility);

        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(e.quaternion);
        e.velocity.copy(fwd).multiplyScalar(e.speed);
        e.position.addScaledVector(e.velocity, dt);
        if (e.position.y < 32) e.position.y = 32;

        if (e.trailTimer > 0.065) {
          e.trailTimer = 0;
          this.particles.spawnSmokeTrail(e.position.clone().addScaledVector(fwd, -10), 0xfecaca, 0.9);
        }

        const angToPlayer = fwd.angleTo(toPlayer.normalize());
        const ecmPenalty = this.ecmTimer > 0 ? 0.35 : 1.0;
        if (dist < 760 * ecmPenalty && angToPlayer < 0.28 && e.fireCooldown <= 0) {
          e.fireCooldown = (e.kind === 'su57' ? 0.42 : 0.58) / diff.enemyFireRateMult;
          this.fireEnemyCannon(e);
        }
        if (dist < 1200 && dist > 380 && angToPlayer < 0.45 && e.missileCooldown <= 0 && this.ecmTimer <= 0) {
          e.missileCooldown = (e.kind === 'su57' ? 14 : 18) / diff.enemyFireRateMult;
          this.fireEnemyMissile(e, false);
        }
      }

      e.mesh.position.copy(e.position);
      e.mesh.quaternion.copy(e.quaternion);
    }
  }

  private launchTorpedo(sub: EnemyEntity): void {
    const mesh = createTorpedoMesh();
    const pos = sub.position.clone().setY(0);
    const dir = this.carrierPos.clone().sub(pos).setY(0).normalize();
    mesh.position.copy(pos);
    mesh.lookAt(pos.clone().add(dir));
    this.scene.add(mesh);

    this.torpedoes.push({
      id: this.nextTorpedoId++,
      mesh,
      position: pos,
      velocity: dir.multiplyScalar(42),
      hp: 25,
      life: 24,
      wakeTimer: 0
    });
    this.showBanner('TORPEDO IN THE WATER — INTERCEPT BEFORE IT HITS NIMITZ!', 2.4, true);
  }

  private updateTorpedoes(dt: number): void {
    for (let i = this.torpedoes.length - 1; i >= 0; i--) {
      const t = this.torpedoes[i];
      t.life -= dt;
      t.position.addScaledVector(t.velocity, dt);
      const waveY = this.env.sampleWaveHeight(t.position.x, t.position.z, this.elapsed);
      t.position.y = waveY - 0.2;
      t.mesh.position.copy(t.position);

      t.wakeTimer += dt;
      if (t.wakeTimer > 0.05) {
        t.wakeTimer = 0;
        this.particles.spawnSmokeTrail(t.position.clone().setY(waveY + 0.5), 0xffffff, 1.5);
      }

      const distCarrier = Math.hypot(t.position.x - this.carrierPos.x, t.position.z - this.carrierPos.z);
      if (distCarrier < 55) {
        this.particles.spawnSplash(t.position, 3.0);
        this.particles.spawnExplosion(t.position, 2.2);
        this.damageCarrier(110);
        this.scene.remove(t.mesh);
        this.torpedoes.splice(i, 1);
        continue;
      }

      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        this.torpedoes.splice(i, 1);
      }
    }
  }

  private fireEnemyCannon(e: EnemyEntity): void {
    const diff = DIFFICULTIES[this.save.difficulty];
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(e.quaternion);
    const pos = e.position.clone().addScaledVector(fwd, 10);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff5e57 });
    const mesh = new THREE.Mesh(this.bulletGeo, mat);
    mesh.position.copy(pos);
    mesh.quaternion.copy(e.quaternion);
    this.scene.add(mesh);

    const dir = this.playerPos.clone().sub(pos).normalize();
    dir.x += (Math.random() - 0.5) * 0.06;
    dir.y += (Math.random() - 0.5) * 0.06;
    dir.z += (Math.random() - 0.5) * 0.06;
    dir.normalize();

    this.projectiles.push({
      mesh,
      position: pos,
      velocity: dir.multiplyScalar(390),
      fromPlayer: false,
      damage: 5.5 * diff.enemyDamageMult,
      life: 2.5
    });
  }

  private fireEnemyMissile(e: EnemyEntity, targetCarrier: boolean): void {
    const diff = DIFFICULTIES[this.save.difficulty];
    const { group } = this.models.instantiate('missile');
    const pos = e.position.clone().add(new THREE.Vector3(0, e.isNaval ? 10 : -2, 0));
    const targetPos = targetCarrier ? this.carrierPos : this.playerPos;
    const dir = targetPos.clone().sub(pos).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);

    group.position.copy(pos);
    group.quaternion.copy(quat);
    this.scene.add(group);

    this.missiles.push({
      mesh: group,
      position: pos,
      quaternion: quat,
      speed: (targetCarrier ? 128 : 180) * diff.enemyMissileSpeedMult,
      fromPlayer: false,
      targetEnemyId: null,
      targetCarrier,
      damage: (targetCarrier ? 80 : 22) * diff.enemyDamageMult,
      life: 9.5,
      turnRate: targetCarrier ? 1.4 : 1.65,
      trailTimer: 0,
      flaredOff: false
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      let remove = p.life <= 0;
      const waveY = this.env.sampleWaveHeight(p.position.x, p.position.z, this.elapsed);

      if (!remove && p.position.y <= waveY) {
        this.particles.spawnSplash(p.position, 0.5);
        remove = true;
      }

      if (!remove && p.fromPlayer && p.damage > 0) {
        for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
          const e = this.enemies[ei];
          if (p.position.distanceTo(e.position) < e.radius + 3.5) {
            this.particles.spawnHitSpark(p.position);
            this.hitMarkerTimer = 0.14;
            this.sound.playHit();
            let finalDmg = p.damage;
            let isCrit = false;
            if (e.isBoss && this.isBossWeakpointHit(e, p.position)) {
              finalDmg = Math.round(p.damage * 2.2);
              isCrit = true;
              this.showBanner('WEAKPOINT CRIT // 2.2X DMG', 0.9);
            }
            this.damageEnemy(ei, finalDmg, 'cannon', isCrit);
            remove = true;
            break;
          }
        }
        // Can also shoot torpedoes in the water!
        if (!remove) {
          for (let ti = this.torpedoes.length - 1; ti >= 0; ti--) {
            const t = this.torpedoes[ti];
            if (p.position.distanceTo(t.position) < 12) {
              this.destroyTorpedo(ti);
              remove = true;
              break;
            }
          }
        }
      } else if (!remove && !p.fromPlayer) {
        if (p.position.distanceTo(this.playerPos) < 9.5) {
          this.damagePlayer(p.damage, p.position.clone().sub(p.velocity));
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  private destroyTorpedo(idx: number): void {
    const t = this.torpedoes[idx];
    this.particles.spawnSplash(t.position, 2.0);
    this.sound.playExplosion(0.5);
    this.awardCredits(120);
    this.save.torpedoesIntercepted++;
    writeSaveData(this.save);
    this.showBanner('TORPEDO INTERCEPTED // +120 CR', 1.6);
    this.scene.remove(t.mesh);
    this.torpedoes.splice(idx, 1);
  }

  private updateMissiles(dt: number): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;

      if (!m.flaredOff) {
        let targetPos: THREE.Vector3 | null = null;
        if (m.fromPlayer && m.targetEnemyId !== null) {
          const t = this.enemies.find((e) => e.id === m.targetEnemyId);
          if (t) targetPos = t.position;
        } else if (!m.fromPlayer) {
          targetPos = m.targetCarrier ? this.carrierPos.clone().setY(10) : this.playerPos;
        }

        if (targetPos) {
          const desired = targetPos.clone().sub(m.position).normalize();
          const targetQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), desired);
          m.quaternion.rotateTowards(targetQ, m.turnRate * dt);
        }
      }

      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(m.quaternion);
      m.position.addScaledVector(fwd, m.speed * dt);
      m.mesh.position.copy(m.position);
      m.mesh.quaternion.copy(m.quaternion);

      m.trailTimer += dt;
      if (m.trailTimer >= 0.03) {
        m.trailTimer = 0;
        this.particles.spawnSmokeTrail(m.position, m.fromPlayer ? 0xe2e8f0 : 0xfca5a5, 0.95);
      }

      const waveY = this.env.sampleWaveHeight(m.position.x, m.position.z, this.elapsed);
      let detonate = m.life <= 0 || m.position.y < waveY;

      if (!detonate && m.fromPlayer) {
        for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
          const e = this.enemies[ei];
          if (m.position.distanceTo(e.position) < e.radius + 7.5) {
            this.hitMarkerTimer = 0.25;
            this.damageEnemy(ei, m.damage, 'missile');
            detonate = true;
            break;
          }
        }
      } else if (!detonate && !m.fromPlayer) {
        if (m.targetCarrier && m.position.distanceTo(this.carrierPos.clone().setY(10)) < 48) {
          this.damageCarrier(m.damage);
          detonate = true;
        } else if (!m.targetCarrier && !m.flaredOff && m.position.distanceTo(this.playerPos) < 12) {
          this.damagePlayer(m.damage, m.position.clone().sub(fwd.multiplyScalar(80)));
          detonate = true;
        }
      }

      if (detonate) {
        if (m.position.y <= waveY + 1.5) {
          this.particles.spawnSplash(m.position, 1.3);
        } else {
          this.particles.spawnExplosion(m.position, 0.95);
        }
        const dist = m.position.distanceTo(this.playerPos);
        this.sound.playExplosion(Math.max(0.1, 1 - dist / 1800));
        this.scene.remove(m.mesh);
        this.missiles.splice(i, 1);
      }
    }
  }

  private updateRockets(dt: number): void {
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      r.position.addScaledVector(r.velocity, dt);
      r.mesh.position.copy(r.position);

      r.trailTimer += dt;
      if (r.trailTimer >= 0.035) {
        r.trailTimer = 0;
        this.particles.spawnSmokeTrail(r.position, 0xfed7aa, 0.75);
      }

      const waveY = this.env.sampleWaveHeight(r.position.x, r.position.z, this.elapsed);
      let hit = r.life <= 0 || r.position.y <= waveY;
      for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
        const e = this.enemies[ei];
        if (r.position.distanceTo(e.position) < e.radius + 7.5) {
          this.hitMarkerTimer = 0.2;
          this.sound.playHit();
          this.damageEnemy(ei, r.damage);
          hit = true;
          break;
        }
      }

      if (hit) {
        if (r.position.y <= waveY + 1.5) this.particles.spawnSplash(r.position, 0.9);
        else this.particles.spawnExplosion(r.position, 0.65);
        this.scene.remove(r.mesh);
        this.rockets.splice(i, 1);
      }
    }
  }

  private updateBombs(dt: number): void {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.life -= dt;
      b.velocity.y -= 36 * dt;

      if (b.targetPos) {
        const toT = b.targetPos.clone().sub(b.position);
        const horiz = new THREE.Vector3(toT.x, 0, toT.z);
        if (horiz.length() > 15) {
          horiz.normalize();
          b.velocity.x = THREE.MathUtils.lerp(b.velocity.x, horiz.x * 165, dt * 1.8);
          b.velocity.z = THREE.MathUtils.lerp(b.velocity.z, horiz.z * 165, dt * 1.8);
        }
      }

      b.position.addScaledVector(b.velocity, dt);
      b.mesh.position.copy(b.position);
      b.mesh.lookAt(b.position.clone().add(b.velocity));

      const waveY = this.env.sampleWaveHeight(b.position.x, b.position.z, this.elapsed);
      let detonate = b.life <= 0 || b.position.y <= waveY + 0.5;
      if (!detonate) {
        for (const e of this.enemies) {
          if (b.position.distanceTo(e.position) < e.radius + 8) {
            detonate = true;
            break;
          }
        }
      }

      if (detonate) {
        this.particles.spawnExplosion(b.position, 2.8);
        if (b.position.y <= waveY + 4) this.particles.spawnSplash(b.position, 3.2);
        this.sound.playExplosion(0.9);
        this.screenShake = Math.max(this.screenShake, 0.35);

        for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
          const e = this.enemies[ei];
          const d = b.position.distanceTo(e.position);
          if (d < b.blastRadius + e.radius) {
            this.hitMarkerTimer = 0.25;
            this.damageEnemy(ei, b.damage * (1 - d / (b.blastRadius + e.radius + 40)));
          }
        }
        for (let ti = this.torpedoes.length - 1; ti >= 0; ti--) {
          if (b.position.distanceTo(this.torpedoes[ti].position) < b.blastRadius) {
            this.destroyTorpedo(ti);
          }
        }

        this.scene.remove(b.mesh);
        this.bombs.splice(i, 1);
      }
    }
  }

  private updateBeams(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const bm = this.beams[i];
      bm.life -= dt;
      if (bm.life <= 0) {
        this.scene.remove(bm.mesh);
        (bm.mesh.material as THREE.Material).dispose();
        bm.mesh.geometry.dispose();
        this.beams.splice(i, 1);
      } else {
        (bm.mesh.material as THREE.MeshBasicMaterial).opacity = (bm.life / bm.maxLife) * 0.95;
      }
    }
  }

  private updateFlares(dt: number): void {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.life -= dt;
      f.velocity.y -= 16 * dt;
      f.position.addScaledVector(f.velocity, dt);
      f.mesh.position.copy(f.position);
      this.particles.spawnSmokeTrail(f.position, 0xfef08a, 0.6);

      if (f.life <= 0 || f.position.y < 0) {
        this.scene.remove(f.mesh);
        (f.mesh.material as THREE.Material).dispose();
        this.flares.splice(i, 1);
      }
    }
  }

  private isBossWeakpointHit(e: EnemyEntity, hitPos: THREE.Vector3): boolean {
    if (!e.isBoss) return false;
    for (const wx of [-4.2, 4.2]) {
      const wp = new THREE.Vector3(wx, 0.4, 5.2).applyQuaternion(e.quaternion).add(e.position);
      if (hitPos.distanceTo(wp) < 6.8) return true;
    }
    return false;
  }

  public triggerCobraFlip(): void {
    if (this.mode !== 'playing' || this.catapultTimer > 0 || this.cobraTimer > 0 || this.cobraCooldown > 0) return;
    this.cobraTimer = 0.72;
    this.cobraCooldown = 1.4;
    this.cobraPostTimer = 4.5;
    this.sonicFlash = 0.85;
    this.sonicCone.trigger();
    this.sound.playSonicBoom();
    this.showBanner('COBRA // IMMELMANN 180° REVERSAL', 1.5, true);
    this.sound.speakRadio('Okay that Cobra flip was lowkey clean!');
  }

  private assignWaveContract(waveNum: number): void {
    const pool: ContractState[] = [
      { title: 'GUN ACE: 2 CANNON KILLS', kind: 'cannon_kills', progress: 0, target: 2, rewardCr: 450, completed: false },
      { title: 'FOX-2 EXPERT: 4 MISSILE HITS', kind: 'missile_hits', progress: 0, target: 4, rewardCr: 380, completed: false },
      { title: 'COBRA ACE: SCORE HIT AFTER FLIP [K]', kind: 'cobra_hits', progress: 0, target: 2, rewardCr: 520, completed: false },
      { title: 'STRIKE LEAD: SINK SUB OR SAM SITE', kind: 'heavy_kills', progress: 0, target: 1, rewardCr: 550, completed: false }
    ];
    this.contract = structuredClone(pool[(waveNum - 1) % pool.length]);
  }

  private advanceContract(kind: ContractState['kind'], amount = 1): void {
    if (!this.contract || this.contract.completed || this.contract.kind !== kind) return;
    this.contract.progress = Math.min(this.contract.target, this.contract.progress + amount);
    if (this.contract.progress >= this.contract.target) {
      this.contract.completed = true;
      this.awardCredits(this.contract.rewardCr);
      this.unlockMedal('CONTRACT PRO');
      this.killFeed.push({ text: `CONTRACT COMPLETE +${this.contract.rewardCr} CR`, color: '#4ef2a1', life: 4.5 });
      this.showBanner(`CONTRACT COMPLETE // +${this.contract.rewardCr} CR!`, 2.4, true);
    }
  }

  private unlockMedal(title: string): void {
    if (!this.save.medals.includes(title)) {
      this.save.medals.push(title);
      this.sessionMedals.push(title);
      writeSaveData(this.save);
      this.killFeed.push({ text: `MEDAL UNLOCKED: ${title}`, color: '#fde047', life: 5.0 });
    }
  }

  private damageEnemy(idx: number, dmg: number, source: 'cannon' | 'missile' | 'railgun' | 'other' = 'other', isCrit = false): void {
    const e = this.enemies[idx];
    if (!e) return;
    e.hp -= dmg;

    this.floatingHits.push({
      worldPos: e.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 8, 6, 0)),
      text: isCrit ? `CRIT -${Math.round(dmg)}` : `-${Math.round(dmg)}`,
      color: isCrit ? '#38bdf8' : '#fde047',
      life: 0.75,
      maxLife: 0.75
    });

    if (source === 'missile') this.advanceContract('missile_hits', 1);
    if (this.cobraPostTimer > 0) this.advanceContract('cobra_hits', 1);

    if (e.hp <= 0) {
      if (e.isBoss) {
        this.slowMoTimer = 0.65;
        this.screenShake = Math.max(this.screenShake, 0.6);
        this.unlockMedal('BOSS SLAYER');
        this.sound.speakRadio('SHEESH! Boss is cooked, huge W shot Lead!', true);
      } else if (e.kind === 'b2' || e.kind === 'cruiser') {
        const podPos = e.position.clone().setY(Math.max(120, e.position.y + 40));
        const podMesh = createSupplyPodMesh();
        podMesh.position.copy(podPos);
        this.scene.add(podMesh);
        this.supplyPods.push({ mesh: podMesh, pos: podPos, life: 45 });
        this.sound.speakRadio('Supply chute dropped — fly through that green flare for overdrive!');
      } else if (source === 'cannon' && Math.random() < 0.14) {
        this.sound.speakRadio('Cooked him! Easy splash.');
      }
      if (e.isNaval) {
        this.particles.spawnSplash(e.position, 2.8);
        this.particles.spawnExplosion(e.position.clone().add(new THREE.Vector3(0, 6, 0)), 2.2);
        this.kills.submarines++;
        this.unlockMedal('SUB HUNTER');
        this.advanceContract('heavy_kills', 1);
      } else {
        this.particles.spawnExplosion(e.position, e.isBoss ? 3.2 : e.kind === 'b2' ? 2.6 : 1.8);
        if (e.kind === 'b2') this.kills.bombers++;
        else if (e.kind === 'sam_site') {
          this.kills.submarines++;
          this.advanceContract('heavy_kills', 1);
        } else this.kills.fighters++;
      }

      if (source === 'cannon') this.advanceContract('cannon_kills', 1);
      if (this.save.difficulty === 'cranked11') this.unlockMedal('CRANKED WARRIOR');
      this.unlockMedal('FIRST SPLASH');

      const dist = e.position.distanceTo(this.playerPos);
      this.sound.playExplosion(Math.max(0.25, 1.1 - dist / 2000));
      if (dist < 400) this.screenShake = Math.max(this.screenShake, 0.35);

      const pts = e.scoreValue * this.combo;
      const cr = Math.round(e.creditValue * (1 + (this.combo - 1) * 0.2));
      this.score += pts;
      this.save.totalKills++;
      this.awardCredits(cr);
      this.combo = Math.min(8, this.combo + 1);
      this.comboTimer = 8.0;
      this.floatingHits.push({
        worldPos: e.position.clone().add(new THREE.Vector3(0, 12, 0)),
        text: `SPLASH +${cr} CR`,
        color: '#4ef2a1',
        life: 1.25,
        maxLife: 1.25
      });
      this.killFeed.push({ text: `${e.label} SPLASH (+${pts} PTS)`, color: e.isBoss ? '#f43f5e' : '#38bdf8', life: 4.0 });
      this.showBanner(`${e.label} SPLASH // +${pts} PTS / +${cr} CR`, 1.9);

      this.enemyFlameRigs.delete(e.id);
      this.scene.remove(e.mesh);
      this.enemies.splice(idx, 1);
      if (this.lockedTargetId === e.id) {
        this.lockedTargetId = null;
        this.lockProgress = 0;
      }
    }
  }

  private damagePlayer(dmg: number, sourceWorld?: THREE.Vector3): void {
    this.playerHp = Math.max(0, this.playerHp - dmg);
    this.screenShake = Math.max(this.screenShake, 0.45);
    this.sound.playExplosion(0.7);
    if (sourceWorld) {
      this.hitIndicators.push({ sourceWorld, life: 0.65, maxLife: 0.65 });
    }
    if (this.playerHp <= 0) {
      this.triggerGameOver('AIRCRAFT DESTROYED IN ACTION');
    }
  }

  private damageCarrier(dmg: number): void {
    this.carrierHp = Math.max(0, this.carrierHp - dmg);
    this.sound.playCarrierKlaxon();
    this.showBanner('WARNING // USS NIMITZ UNDER ATTACK', 2.2);
    if (this.carrierHp <= 0) {
      this.particles.spawnExplosion(this.carrierPos.clone().setY(18), 5.0);
      this.triggerGameOver('USS NIMITZ SUNK');
    }
  }

  private triggerGameOver(reason: string): void {
    this.mode = 'gameover';
    this.cockpitRig.update(false, false, 0);
    this.sound.updateEngine(false, 0, false);
    if (this.score > this.save.bestScore) {
      this.save.bestScore = this.score;
    }
    this.save.leaderboard.push({
      score: this.score,
      wave: this.wave,
      jet: this.selectedJet,
      difficulty: this.save.difficulty,
      date: new Date().toLocaleDateString()
    });
    this.save.leaderboard.sort((a, b) => b.score - a.score);
    this.save.leaderboard = this.save.leaderboard.slice(0, 5);
    writeSaveData(this.save);
    this.callbacks.onSaveChanged(this.save);

    this.callbacks.onGameOver({
      reason,
      score: this.score,
      creditsEarned: this.sessionCredits,
      totalCredits: this.save.credits,
      wave: this.wave,
      difficulty: this.save.difficulty,
      kills: { ...this.kills },
      survivalSec: Math.round(this.survivalSec),
      leaderboard: [...this.save.leaderboard],
      newMedals: [...this.sessionMedals]
    });
  }

  private updateCamera(dt: number): void {
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.playerQuat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.playerQuat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.playerQuat);

    const speedFrac = THREE.MathUtils.clamp(
      (this.playerSpeed - this.effMinSpeed) / (this.effAfterburner - this.effMinSpeed),
      0,
      1
    );
    const baseFov =
      this.cameraMode === 'cockpit' || this.cameraMode === 'nose'
        ? 74
        : this.cameraMode === 'top_down'
          ? 66
          : this.cameraMode === 'chase_close'
            ? 62
            : 58;
    const targetFov = baseFov + speedFrac * 12;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, dt * 6);
    this.camera.updateProjectionMatrix();

    if (this.cameraMode === 'cockpit') {
      const camPos = this.playerPos.clone().addScaledVector(fwd, 3.2).addScaledVector(up, 1.5);
      this.camera.position.copy(camPos);
      this.camera.quaternion.copy(this.playerQuat);
      return;
    }

    if (this.cameraMode === 'nose') {
      const camPos = this.playerPos.clone().addScaledVector(fwd, 8.2).addScaledVector(up, 0.35);
      this.camera.position.copy(camPos);
      this.camera.quaternion.copy(this.playerQuat);
      return;
    }

    const z = this.cameraZoom;
    const horizFwd = new THREE.Vector3(fwd.x, 0, fwd.z);
    if (horizFwd.lengthSq() > 0.01) horizFwd.normalize();
    else horizFwd.copy(up).negate().setY(0).normalize();

    let desiredPos: THREE.Vector3;
    let desiredLook: THREE.Vector3;

    if (this.cameraMode === 'rear') {
      desiredPos = this.playerPos
        .clone()
        .addScaledVector(fwd, 19 * z)
        .addScaledVector(up, 3.6 * z);
      desiredLook = this.playerPos.clone().addScaledVector(fwd, -16);
    } else if (this.cameraMode === 'top_down') {
      desiredPos = this.playerPos
        .clone()
        .addScaledVector(horizFwd, -20 * z)
        .add(new THREE.Vector3(0, 40 * z, 0));
      desiredLook = this.playerPos.clone().addScaledVector(horizFwd, 26);
    } else if (this.cameraMode === 'target_cam') {
      const target = this.enemies.find((e) => e.id === this.lockedTargetId) ?? this.enemies[0];
      if (target) {
        const toTarget = target.position.clone().sub(this.playerPos).normalize();
        desiredPos = this.playerPos
          .clone()
          .addScaledVector(toTarget, -17 * z)
          .addScaledVector(right, 4.5)
          .addScaledVector(up, 5.2 * z);
        desiredLook = this.playerPos.clone().lerp(target.position, 0.42);
      } else {
        desiredPos = this.playerPos.clone().addScaledVector(fwd, -17.5 * z).addScaledVector(up, 4.2 * z);
        desiredLook = this.playerPos.clone().addScaledVector(fwd, 14);
      }
    } else {
      let backDist = 17.5 * z;
      let upDist = 4.2 * z;
      let rightOffset = 0;
      let lookAhead = 14;

      if (this.cameraMode === 'chase_wide') {
        backDist = 28 * z;
        upDist = 7.4 * z;
        lookAhead = 28;
      } else if (this.cameraMode === 'cinematic') {
        backDist = 15 * z;
        upDist = 3.8 * z;
        rightOffset = 7.8 * z;
        lookAhead = 6;
      }

      desiredPos = this.playerPos
        .clone()
        .addScaledVector(fwd, -backDist)
        .addScaledVector(up, upDist)
        .addScaledVector(right, rightOffset);
      desiredLook = this.playerPos.clone().addScaledVector(fwd, lookAhead).addScaledVector(up, 0.8);
    }

    const waveFloor = this.env.sampleWaveHeight(desiredPos.x, desiredPos.z, this.elapsed) + 3.5;
    desiredPos.y = Math.max(waveFloor, desiredPos.y);

    this.camPosSmooth.lerp(desiredPos, 1 - Math.exp(-dt * 12));
    this.camLookSmooth.lerp(desiredLook, 1 - Math.exp(-dt * 16));

    // Smooth continuous camera Up vector: gently blends toward world +Y when upright, tracks jet seamlessly upside down!
    const worldUp = new THREE.Vector3(0, 1, 0);
    const uprightBlend = this.cameraMode === 'top_down' ? 1 : THREE.MathUtils.smoothstep(up.y, 0.1, 0.85) * 0.55;
    const targetUp = this.cameraMode === 'top_down' ? worldUp : up.clone().lerp(worldUp, uprightBlend).normalize();
    if (this.camUpSmooth.dot(targetUp) < -0.92) {
      this.camUpSmooth.addScaledVector(right, 0.25).normalize();
    }
    this.camUpSmooth.lerp(targetUp, 1 - Math.exp(-dt * 8)).normalize();

    this.camera.position.copy(this.camPosSmooth);
    if (this.screenShake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.screenShake * 1.2;
      this.camera.position.y += (Math.random() - 0.5) * this.screenShake * 1.2;
    }
    this.camera.up.copy(this.camUpSmooth);
    this.camera.lookAt(this.camLookSmooth);
  }

  private emitHudState(): void {
    this.callbacks.onHudUpdate({
      hp: Math.ceil(this.playerHp),
      maxHp: this.effMaxHp,
      carrierHp: Math.ceil(this.carrierHp),
      carrierMaxHp: this.carrierMaxHp,
      loadout: { ...this.loadout },
      activeWeapon: this.activeWeapon,
      flares: this.playerFlares,
      maxFlares: AIRCRAFT_SPECS[this.selectedJet].maxFlares + this.save.upgrades.ordnance * 2,
      score: this.score,
      sessionCredits: this.sessionCredits,
      totalCredits: this.save.credits,
      combo: this.combo,
      wave: this.wave,
      waveTitle: this.waveTitle,
      enemiesRemaining: this.enemies.length,
      cameraMode: this.cameraMode,
      difficulty: this.save.difficulty,
      muted: this.sound.muted,
      musicEnabled: this.save.musicEnabled,
      voiceRadio: this.save.voiceRadio,
      invertPitch: this.save.invertPitch,
      mouseSteer: this.save.mouseSteer,
      sensitivity: this.save.sensitivity,
      gearDeployed: this.gearDeployed,
      weather: this.save.weather,
      wingmanOrder: this.wingmanOrder,
      wingmanThought: this.wingmanThought,
      afterburnerLocked: this.afterburnerLocked,
      ecmActive: this.ecmTimer > 0,
      ecmCooldown: this.ecmCooldown,
      overdriveTimer: this.overdriveTimer,
      practiceMode: this.practiceMode,
      cobraReady: this.cobraCooldown <= 0 && this.cobraTimer <= 0,
      quickStartVisible: this.quickStartTimer > 0,
      bannerMsg: this.bannerMsg
    });
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.bloomPass.setSize(window.innerWidth, window.innerHeight);
      this.hud.resize();
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'Escape') {
        this.togglePause();
        return;
      }
      if (this.mode !== 'playing') return;

      if (e.code === 'Digit1') this.selectWeapon('hasta');
      else if (e.code === 'Digit2') this.selectWeapon('salvo');
      else if (e.code === 'Digit3') this.selectWeapon('rockets');
      else if (e.code === 'Digit4') this.selectWeapon('jdam');
      else if (e.code === 'Digit5') this.selectWeapon('railgun');
      else if (e.code === 'KeyV') this.toggleCamera();
      else if (e.code === 'F1') { e.preventDefault(); this.setCameraMode('chase_close'); }
      else if (e.code === 'F2') { e.preventDefault(); this.setCameraMode('chase_wide'); }
      else if (e.code === 'F3') { e.preventDefault(); this.setCameraMode('cockpit'); }
      else if (e.code === 'F4') { e.preventDefault(); this.setCameraMode('cinematic'); }
      else if (e.code === 'F5') { e.preventDefault(); this.setCameraMode('top_down'); }
      else if (e.code === 'F6') { e.preventDefault(); this.setCameraMode('nose'); }
      else if (e.code === 'F7') { e.preventDefault(); this.setCameraMode('rear'); }
      else if (e.code === 'F8') { e.preventDefault(); this.setCameraMode('target_cam'); }
      else if (e.code === 'BracketLeft') this.cameraZoom = THREE.MathUtils.clamp(this.cameraZoom - 0.1, 0.65, 1.65);
      else if (e.code === 'BracketRight') this.cameraZoom = THREE.MathUtils.clamp(this.cameraZoom + 0.1, 0.65, 1.65);
      else if (e.code === 'KeyM') this.toggleMute();
      else if (e.code === 'KeyN') this.toggleMusic();
      else if (e.code === 'KeyO') this.cycleWeather();
      else if (e.code === 'KeyK') this.triggerCobraFlip();
      else if (e.code === 'KeyZ') this.cycleWingmanOrder();
      else if (e.code === 'KeyU') this.toggleAfterburnerLock();
      else if (e.code === 'KeyJ') this.triggerEcmStealth();
      else if (e.code === 'KeyI') this.toggleInvertPitch();
      else if (e.code === 'KeyT') this.toggleMouseSteer();
      else if (e.code === 'Tab') {
        e.preventDefault();
        this.cycleTarget();
      } else if (e.code === 'KeyL') {
        this.setGearState(!this.gearDeployed);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('wheel', (e) => {
      if (this.mode !== 'playing') return;
      if (e.altKey) {
        this.cameraZoom = THREE.MathUtils.clamp(this.cameraZoom + (e.deltaY > 0 ? 0.08 : -0.08), 0.65, 1.65);
        return;
      }
      const idx = WEAPON_ORDER.indexOf(this.activeWeapon);
      const next = (idx + (e.deltaY > 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
      this.selectWeapon(WEAPON_ORDER[next]);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.mode === 'hangar' && this.hangarDragging) {
        const dx = e.clientX - this.hangarDragLastX;
        const dy = e.clientY - this.hangarDragLastY;
        this.hangarDragLastX = e.clientX;
        this.hangarDragLastY = e.clientY;
        this.hangarAngle -= dx * 0.008;
        this.hangarPitch = THREE.MathUtils.clamp(this.hangarPitch + dy * 0.005, -0.1, 0.85);
        return;
      }
      if (this.mode !== 'playing') return;
      this.mouseNormX = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseNormY = (e.clientY / window.innerHeight) * 2 - 1;
      this.lastMouseMoveTime = performance.now();
    });

    window.addEventListener('mousedown', (e) => {
      if ((e.target as HTMLElement).closest('button, input')) return;
      if (this.mode === 'hangar' && e.button === 0) {
        this.hangarDragging = true;
        this.hangarDragLastX = e.clientX;
        this.hangarDragLastY = e.clientY;
        return;
      }
      if (this.mode !== 'playing') return;
      this.sound.init();
      if (e.button === 0) this.mouseDownLeft = true;
      if (e.button === 2) this.fireActiveSecondary();
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseDownLeft = false;
        this.hangarDragging = false;
      }
    });

    window.addEventListener('contextmenu', (e) => {
      if (this.mode === 'playing') e.preventDefault();
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    this.composer.dispose();
    this.renderer.dispose();
  }
}
