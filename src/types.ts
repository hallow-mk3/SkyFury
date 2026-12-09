import * as THREE from 'three';

export type BaseJetModelId = 'f22' | 'su57' | 'su30' | 'b2';
export type PlayableJetId = 'f22' | 'su30' | 'su57' | 'b2_spirit' | 'f22_darkstar' | 'su57_ace';
export type ModelId = BaseJetModelId | 'nimitz' | 'submarine' | 'missile';

export type GameMode = 'hangar' | 'playing' | 'paused' | 'gameover';
export type CameraMode =
  | 'chase_close'
  | 'chase_wide'
  | 'cockpit'
  | 'cinematic'
  | 'top_down'
  | 'nose'
  | 'rear'
  | 'target_cam';
export type SecondaryWeaponId = 'hasta' | 'salvo' | 'rockets' | 'jdam' | 'railgun';
export type WeatherMode = 'sunset' | 'noon' | 'night' | 'storm';
export type DifficultyId = 'easy' | 'mid' | 'hard' | 'cranked11';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  tagline: string;
  enemySpeedMult: number;
  enemyHpMult: number;
  enemyDamageMult: number;
  enemyMissileSpeedMult: number;
  enemyFireRateMult: number;
  playerHpMult: number;
  playerSpeedMult: number;
  playerCooldownMult: number;
  extraSpawnCount: number;
  rewardMult: number;
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'EASY',
    tagline: 'Forgiving arcade flight & light resistance',
    enemySpeedMult: 0.72,
    enemyHpMult: 0.8,
    enemyDamageMult: 0.45,
    enemyMissileSpeedMult: 0.6,
    enemyFireRateMult: 0.55,
    playerHpMult: 1.35,
    playerSpeedMult: 1.0,
    playerCooldownMult: 1.0,
    extraSpawnCount: 0,
    rewardMult: 1.0
  },
  mid: {
    id: 'mid',
    label: 'MID',
    tagline: 'Balanced carrier defense & dogfights',
    enemySpeedMult: 0.92,
    enemyHpMult: 1.0,
    enemyDamageMult: 0.85,
    enemyMissileSpeedMult: 0.88,
    enemyFireRateMult: 0.9,
    playerHpMult: 1.05,
    playerSpeedMult: 1.0,
    playerCooldownMult: 1.0,
    extraSpawnCount: 0,
    rewardMult: 1.25
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    tagline: 'Aggressive ace squadrons & rapid missiles',
    enemySpeedMult: 1.18,
    enemyHpMult: 1.25,
    enemyDamageMult: 1.25,
    enemyMissileSpeedMult: 1.22,
    enemyFireRateMult: 1.35,
    playerHpMult: 1.0,
    playerSpeedMult: 1.06,
    playerCooldownMult: 0.9,
    extraSpawnCount: 1,
    rewardMult: 1.65
  },
  cranked11: {
    id: 'cranked11',
    label: 'CRANKED 11',
    tagline: 'OVERDRIVE: Hyper-speed swarm, 2x fire rate & 2.5x rewards',
    enemySpeedMult: 1.42,
    enemyHpMult: 1.35,
    enemyDamageMult: 1.5,
    enemyMissileSpeedMult: 1.45,
    enemyFireRateMult: 1.75,
    playerHpMult: 1.25,
    playerSpeedMult: 1.28,
    playerCooldownMult: 0.52,
    extraSpawnCount: 2,
    rewardMult: 2.5
  }
};

export interface WeaponLoadout {
  hasta: number;
  maxHasta: number;
  salvoAmmo: number;
  maxSalvo: number;
  rockets: number;
  maxRockets: number;
  jdam: number;
  maxJdam: number;
  railCharge: number; // 0..100
}

export interface UpgradeLevels {
  engine: number;   // 0..3
  agility: number;  // 0..3
  armor: number;    // 0..3
  ordnance: number; // 0..3
}

export interface AircraftSpec {
  id: PlayableJetId;
  modelId: BaseJetModelId;
  name: string;
  designation: string;
  role: string;
  description: string;
  unlockCost: number; // 0 = unlocked by default
  liveryTint?: number;
  flameColor: number;
  maxSpeed: number;
  cruiseSpeed: number;
  minSpeed: number;
  afterburnerSpeed: number;
  pitchRate: number;
  rollRate: number;
  yawRate: number;
  maxHp: number;
  maxMissiles: number;
  maxSalvo: number;
  maxJdam: number;
  maxFlares: number;
  cannonRate: number;
  cannonDamage: number;
  missileDamage: number;
  stats: {
    speed: number;
    agility: number;
    armor: number;
    firepower: number;
  };
}

export const AIRCRAFT_SPECS: Record<PlayableJetId, AircraftSpec> = {
  f22: {
    id: 'f22',
    modelId: 'f22',
    name: 'F-22 RAPTOR',
    designation: 'AIR SUPERIORITY',
    role: '5th-Gen Stealth Fighter',
    description: 'Balanced fifth-gen stealth fighter with crisp handling, supercruise speed, and twin internal missile bays.',
    unlockCost: 0,
    flameColor: 0xff9f43,
    maxSpeed: 195,
    cruiseSpeed: 112,
    minSpeed: 50,
    afterburnerSpeed: 265,
    pitchRate: 1.55,
    rollRate: 2.35,
    yawRate: 0.9,
    maxHp: 130,
    maxMissiles: 8,
    maxSalvo: 4,
    maxJdam: 6,
    maxFlares: 8,
    cannonRate: 16,
    cannonDamage: 9,
    missileDamage: 68,
    stats: { speed: 84, agility: 86, armor: 76, firepower: 82 }
  },
  su30: {
    id: 'su30',
    modelId: 'su30',
    name: 'SU-30 FLANKER',
    designation: 'HEAVY STRIKE',
    role: 'Multirole Strike Fighter',
    description: 'Reinforced airframe with expanded 12-missile rack and high-caliber cannons for carrier defense.',
    unlockCost: 0,
    flameColor: 0xff7b29,
    maxSpeed: 185,
    cruiseSpeed: 108,
    minSpeed: 48,
    afterburnerSpeed: 248,
    pitchRate: 1.45,
    rollRate: 2.15,
    yawRate: 0.85,
    maxHp: 165,
    maxMissiles: 12,
    maxSalvo: 5,
    maxJdam: 8,
    maxFlares: 10,
    cannonRate: 14,
    cannonDamage: 11,
    missileDamage: 74,
    stats: { speed: 78, agility: 76, armor: 90, firepower: 90 }
  },
  su57: {
    id: 'su57',
    modelId: 'su57',
    name: 'SU-57 FELON',
    designation: 'INTERCEPTOR',
    role: 'Super-Maneuverable Stealth',
    description: 'Extreme velocity and razor-sharp dogfight turn rate. Built to outmaneuver any bandit.',
    unlockCost: 900,
    flameColor: 0x38bdf8,
    maxSpeed: 220,
    cruiseSpeed: 124,
    minSpeed: 48,
    afterburnerSpeed: 295,
    pitchRate: 1.85,
    rollRate: 2.75,
    yawRate: 1.05,
    maxHp: 125,
    maxMissiles: 10,
    maxSalvo: 5,
    maxJdam: 6,
    maxFlares: 10,
    cannonRate: 19,
    cannonDamage: 8.5,
    missileDamage: 68,
    stats: { speed: 94, agility: 96, armor: 72, firepower: 86 }
  },
  b2_spirit: {
    id: 'b2_spirit',
    modelId: 'b2',
    name: 'B-2 SPIRIT',
    designation: 'HEAVY BOMBER',
    role: 'Flying-Wing Stealth Bomber',
    description: 'Massive 20-JDAM bomb bay, heavy 280 HP stealth airframe, and devastating carpet-strike firepower.',
    unlockCost: 1600,
    flameColor: 0xa855f7,
    maxSpeed: 165,
    cruiseSpeed: 98,
    minSpeed: 45,
    afterburnerSpeed: 215,
    pitchRate: 1.15,
    rollRate: 1.55,
    yawRate: 0.75,
    maxHp: 280,
    maxMissiles: 10,
    maxSalvo: 6,
    maxJdam: 20,
    maxFlares: 14,
    cannonRate: 12,
    cannonDamage: 14,
    missileDamage: 85,
    stats: { speed: 70, agility: 62, armor: 100, firepower: 98 }
  },
  f22_darkstar: {
    id: 'f22_darkstar',
    modelId: 'f22',
    name: 'F-22X DARKSTAR',
    designation: 'OP PROTOTYPE',
    role: 'Obsidian Mach-3 Stealth Ace',
    description: 'Experimental black-ops Raptor with cyan plasma thrusters, hyper-turn vectoring, and 16-missile salvo rack.',
    unlockCost: 2400,
    liveryTint: 0x223044,
    flameColor: 0x22d3ee,
    maxSpeed: 255,
    cruiseSpeed: 142,
    minSpeed: 48,
    afterburnerSpeed: 345,
    pitchRate: 2.05,
    rollRate: 2.9,
    yawRate: 1.15,
    maxHp: 210,
    maxMissiles: 16,
    maxSalvo: 8,
    maxJdam: 12,
    maxFlares: 14,
    cannonRate: 22,
    cannonDamage: 12,
    missileDamage: 92,
    stats: { speed: 100, agility: 98, armor: 92, firepower: 98 }
  },
  su57_ace: {
    id: 'su57_ace',
    modelId: 'su57',
    name: 'SU-57M TERMINATOR',
    designation: 'APEX AGGRESSOR',
    role: 'Crimson Ace Squadron Flagship',
    description: 'Apex twin-engine air dominance flagship. Unmatched firepower, rapid railgun, and extreme combat survivability.',
    unlockCost: 3200,
    liveryTint: 0x6b1d2f,
    flameColor: 0xf43f5e,
    maxSpeed: 245,
    cruiseSpeed: 138,
    minSpeed: 46,
    afterburnerSpeed: 330,
    pitchRate: 2.1,
    rollRate: 3.0,
    yawRate: 1.2,
    maxHp: 240,
    maxMissiles: 18,
    maxSalvo: 10,
    maxJdam: 12,
    maxFlares: 16,
    cannonRate: 24,
    cannonDamage: 13,
    missileDamage: 95,
    stats: { speed: 98, agility: 100, armor: 96, firepower: 100 }
  }
};

export type EnemyKind = 'su30' | 'su57' | 'b2' | 'submarine' | 'sam_site' | 'cruiser';
export type WingmanOrder = 'attack' | 'cover' | 'carrier';
export type LiveryPreset = 'default' | 'slate' | 'arctic' | 'crimson' | 'gold';
export type FlamePreset = 'default' | 'amber' | 'cyan' | 'crimson' | 'emerald';

export const LIVERY_TINTS: Record<LiveryPreset, number | undefined> = {
  default: undefined,
  slate: 0x334155,
  arctic: 0xcbd5e1,
  crimson: 0x991b1b,
  gold: 0xd97706
};

export const FLAME_COLORS: Record<FlamePreset, number | undefined> = {
  default: undefined,
  amber: 0xff9f43,
  cyan: 0x22d3ee,
  crimson: 0xf43f5e,
  emerald: 0x10b981
};

export interface FloatingDamage {
  worldPos: THREE.Vector3;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface KillFeedItem {
  text: string;
  color: string;
  life: number;
}

export interface ContractState {
  title: string;
  kind: 'cannon_kills' | 'missile_hits' | 'heavy_kills' | 'cobra_hits';
  progress: number;
  target: number;
  rewardCr: number;
  completed: boolean;
}

export interface LeaderboardEntry {
  score: number;
  wave: number;
  jet: PlayableJetId;
  difficulty: DifficultyId;
  date: string;
}

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  label: string;
  mesh: THREE.Group;
  mixer?: THREE.AnimationMixer;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  velocity: THREE.Vector3;
  speed: number;
  hp: number;
  maxHp: number;
  radius: number;
  scoreValue: number;
  creditValue: number;
  aiTimer: number;
  fireCooldown: number;
  missileCooldown: number;
  patrolAngle: number;
  targetAlt: number;
  isNaval: boolean;
  isBoss?: boolean;
  bossFlareCooldown?: number;
  subDiveTimer?: number;
  isSubmerged?: boolean;
  bombBayOpened?: boolean;
  trailTimer: number;
}

export interface Torpedo {
  id: number;
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  hp: number;
  life: number;
  wakeTimer: number;
}

export interface HitIndicator {
  sourceWorld: THREE.Vector3;
  life: number;
  maxLife: number;
}

export interface Projectile {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fromPlayer: boolean;
  damage: number;
  life: number;
}

export interface HomingMissile {
  mesh: THREE.Group;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  speed: number;
  fromPlayer: boolean;
  targetEnemyId: number | null;
  targetCarrier?: boolean;
  damage: number;
  life: number;
  turnRate: number;
  trailTimer: number;
  flaredOff: boolean;
}

export interface Flare {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  life: number;
}

export interface WaveDefinition {
  wave: number;
  title: string;
  su30Count: number;
  su57Count: number;
  b2Count: number;
  subCount: number;
}

export interface KillBreakdown {
  fighters: number;
  bombers: number;
  submarines: number;
}
