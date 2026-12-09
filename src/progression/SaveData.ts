import type { DifficultyId, FlamePreset, LeaderboardEntry, LiveryPreset, PlayableJetId, UpgradeLevels, WeatherMode } from '../types';

export interface PlayerSaveData {
  credits: number;
  unlockedJets: PlayableJetId[];
  selectedJet: PlayableJetId;
  upgrades: UpgradeLevels;
  sensitivity: number;
  invertPitch: boolean;
  mouseSteer: boolean;
  musicEnabled: boolean;
  voiceRadio: boolean;
  livery: LiveryPreset;
  flamePreset: FlamePreset;
  weather: WeatherMode;
  difficulty: DifficultyId;
  bestScore: number;
  totalKills: number;
  sorties: number;
  torpedoesIntercepted: number;
  medals: string[];
  leaderboard: LeaderboardEntry[];
}

const STORAGE_KEY = 'skyfall_carrier_strike_save_v1';

const DEFAULT_SAVE: PlayerSaveData = {
  credits: 600,
  unlockedJets: ['f22', 'su30'],
  selectedJet: 'f22',
  upgrades: {
    engine: 0,
    agility: 0,
    armor: 0,
    ordnance: 0
  },
  sensitivity: 1.0,
  invertPitch: false,
  mouseSteer: true,
  musicEnabled: true,
  voiceRadio: true,
  livery: 'default',
  flamePreset: 'default',
  weather: 'storm',
  difficulty: 'easy',
  bestScore: 0,
  totalKills: 0,
  sorties: 0,
  torpedoesIntercepted: 0,
  medals: [],
  leaderboard: []
};

export interface RankInfo {
  title: string;
  nextKills: number | null;
}

const RANKS: { minKills: number; title: string }[] = [
  { minKills: 0, title: 'CADET' },
  { minKills: 8, title: 'ENSIGN' },
  { minKills: 22, title: 'LIEUTENANT' },
  { minKills: 45, title: 'COMMANDER' },
  { minKills: 85, title: 'WING ACE' },
  { minKills: 150, title: 'APEX LEGEND' }
];

export function getPilotRank(totalKills: number): RankInfo {
  let current = RANKS[0];
  let nextKills: number | null = RANKS[1].minKills;
  for (let i = 0; i < RANKS.length; i++) {
    if (totalKills >= RANKS[i].minKills) {
      current = RANKS[i];
      nextKills = i + 1 < RANKS.length ? RANKS[i + 1].minKills : null;
    }
  }
  return { title: current.title, nextKills };
}

export function loadSaveData(): PlayerSaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw) as Partial<PlayerSaveData>;
    return {
      credits: typeof parsed.credits === 'number' ? parsed.credits : DEFAULT_SAVE.credits,
      unlockedJets: Array.isArray(parsed.unlockedJets) && parsed.unlockedJets.length > 0 ? parsed.unlockedJets : [...DEFAULT_SAVE.unlockedJets],
      selectedJet: parsed.selectedJet ?? DEFAULT_SAVE.selectedJet,
      upgrades: {
        engine: parsed.upgrades?.engine ?? 0,
        agility: parsed.upgrades?.agility ?? 0,
        armor: parsed.upgrades?.armor ?? 0,
        ordnance: parsed.upgrades?.ordnance ?? 0
      },
      sensitivity: typeof parsed.sensitivity === 'number' ? parsed.sensitivity : DEFAULT_SAVE.sensitivity,
      invertPitch: typeof parsed.invertPitch === 'boolean' ? parsed.invertPitch : DEFAULT_SAVE.invertPitch,
      mouseSteer: typeof parsed.mouseSteer === 'boolean' ? parsed.mouseSteer : DEFAULT_SAVE.mouseSteer,
      musicEnabled: typeof parsed.musicEnabled === 'boolean' ? parsed.musicEnabled : DEFAULT_SAVE.musicEnabled,
      voiceRadio: typeof parsed.voiceRadio === 'boolean' ? parsed.voiceRadio : DEFAULT_SAVE.voiceRadio,
      livery: parsed.livery ?? DEFAULT_SAVE.livery,
      flamePreset: parsed.flamePreset ?? DEFAULT_SAVE.flamePreset,
      weather: parsed.weather ?? DEFAULT_SAVE.weather,
      difficulty: parsed.difficulty ?? DEFAULT_SAVE.difficulty,
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      totalKills: typeof parsed.totalKills === 'number' ? parsed.totalKills : 0,
      sorties: typeof parsed.sorties === 'number' ? parsed.sorties : 0,
      torpedoesIntercepted: typeof parsed.torpedoesIntercepted === 'number' ? parsed.torpedoesIntercepted : 0,
      medals: Array.isArray(parsed.medals) ? parsed.medals : [],
      leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard.slice(0, 5) : []
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function writeSaveData(data: PlayerSaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}
