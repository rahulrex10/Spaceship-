export type ScreenName =
  | 'loading'
  | 'title'
  | 'missions'
  | 'brief'
  | 'shop'
  | 'settings'
  | 'help'
  | 'cutscene'
  | 'playing'
  | 'paused'
  | 'dead'
  | 'results';

export type RankLetter = 'S' | 'A' | 'B' | 'C';

export type UpgradeKey = 'dmg' | 'hp' | 'jet' | 'heavy' | 'speed' | 'magnet';

export interface GameSettings {
  volume: number;
  music: number;
  sens: number;
  invert: boolean;
  shake: boolean;
  shadows: boolean;
  ps2: boolean;
  scan: boolean;
  bloom: boolean;
  grade: boolean;
}

export interface SaveData {
  unlocked: number;
  credits: number;
  upgrades: Record<UpgradeKey, number>;
  ranks: Record<string, RankLetter>;
  best: Record<string, number>;
  settings: GameSettings;
  started: boolean;
}

export interface MissionResultData {
  missionIndex: number;
  isLastMission: boolean;
  title: string;
  rank: RankLetter;
  rankBonus: number;
  timeSec: number;
  kills: number;
  score: number;
  accuracy: number;
  damageTaken: number;
  deaths: number;
  creditsEarned: number;
}

export interface LoadProgress {
  percent: number;
  text: string;
}

export interface MissionPhaseDef {
  type: 'wave' | 'reach' | 'defend' | 'rescue' | 'boss';
  text: string;
  groups?: Array<[string, number]>;
  pos?: [number, number];
  marker?: string;
  targetName?: string;
  hp?: number;
  points?: Array<[number, number]>;
  kind?: string;
  name?: string;
  surge?: boolean;
  skyshackle?: boolean;
}

export interface MissionDef {
  title: string;
  district: number;
  reward: number;
  brief: string;
  intro?: Array<[string, string]>;
  outro?: Array<[string, string]>;
  incursion?: boolean;
  phases: MissionPhaseDef[];
}

export interface DistrictDef {
  name: string;
  sub: string;
  sky: number;
}

export interface UpgradeDef {
  name: string;
  desc: string;
  max: number;
  base: number;
  growth: number;
}

export interface EngineCallbacks {
  onScreenChange: (screen: ScreenName) => void;
  onSaveChange: (save: SaveData) => void;
  onMissionChange: (index: number) => void;
  onLoadProgress: (progress: LoadProgress) => void;
  onResult: (result: MissionResultData) => void;
  onSettingsReturnChange: (ret: 'title' | 'pause' | null) => void;
  onCutsceneReturnResults: (isReturning: boolean) => void;
}

export interface GameEngineHandle {
  openBrief: (idx: number) => void;
  continueCampaign: () => void;
  openMissionSelect: () => void;
  openShop: () => void;
  openSettings: (from: 'title' | 'pause') => void;
  closeSettings: () => void;
  openHelp: () => void;
  backToTitle: (reloadWorld?: boolean) => void;
  startMission: (idx: number, skipCutscene?: boolean) => void;
  resumeGame: () => void;
  restartMission: () => void;
  respawnAtCheckpoint: () => void;
  abandonMission: () => void;
  nextMission: () => void;
  replayMission: () => void;
  buyUpgrade: (key: UpgradeKey) => void;
  updateSetting: <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => void;
  eraseSave: () => void;
  advanceCutscene: () => void;
  skipCutscene: () => void;
  openPause: () => void;
  destroy: () => void;
}
