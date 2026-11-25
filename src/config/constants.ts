export type QualityLevel = 'high' | 'low';
export type TeamId = 'white' | 'black';
export type ControlMode = 'manual' | 'spectate';
export type BattleMode = 'turf' | 'maze';
export type StageId = 'small' | 'bridge' | 'islands' | 'large' | 'maze';
export type SimSpeed = 1 | 2 | 4;
export type ShotPatternId = 'standard' | 'spread' | 'burst' | 'sniper' | 'lob';

export interface StagePreset {
  readonly id: StageId;
  readonly label: string;
  readonly shortLabel: string;
  readonly width: number;
  readonly height: number;
  readonly durationSec: number;
  readonly mode: BattleMode;
  readonly desc: string;
}

export const STAGE_IDS: readonly StageId[] = [
  'small',
  'bridge',
  'islands',
  'large',
  'maze',
];

export const STAGE_PRESETS: Record<StageId, StagePreset> = {
  small: {
    id: 'small',
    label: '小 16x16 (60s)',
    shortLabel: '小(60s)',
    width: 16,
    height: 16,
    durationSec: 60,
    mode: 'turf',
    desc: '標準対称アリーナ',
  },
  bridge: {
    id: 'bridge',
    label: '橋 18x18 (75s)',
    shortLabel: '橋(75s)',
    width: 18,
    height: 18,
    durationSec: 75,
    mode: 'turf',
    desc: '中央橋＋左右迂回スロープ',
  },
  islands: {
    id: 'islands',
    label: '4島 20x20 (75s)',
    shortLabel: '4島(75s)',
    width: 20,
    height: 20,
    durationSec: 75,
    mode: 'turf',
    desc: '4高台島を結ぶ裏取り重視アリーナ',
  },
  large: {
    id: 'large',
    label: '大 24x24 (90s)',
    shortLabel: '大(90s)',
    width: 24,
    height: 24,
    durationSec: 90,
    mode: 'turf',
    desc: '大規模対称アリーナ',
  },
  maze: {
    id: 'maze',
    label: '迷路 20x20 (90s)',
    shortLabel: '迷路(90s)',
    width: 20,
    height: 20,
    durationSec: 90,
    mode: 'maze',
    desc: '中央ゴール到達を競う迷路レース',
  },
} as const;

export const DEFAULT_STAGE_ID: StageId = 'large';

export interface ShotPatternConfig {
  readonly id: ShotPatternId;
  readonly label: string;
  readonly desc: string;
  readonly pellets: number;
  readonly spreadAngle: number;
  readonly burstCount: number;
  readonly burstIntervalSec: number;
  readonly cooldownMul: number;
  readonly speedMul: number;
  readonly rangeMul: number;
  readonly damageMul: number;
  readonly splashMul: number;
  readonly inkCostMul: number;
  readonly arcHeight: number;
  readonly radius: number;
}

export const SHOT_PATTERN_IDS: readonly ShotPatternId[] = [
  'standard',
  'spread',
  'burst',
  'sniper',
  'lob',
];

export const SHOT_PATTERNS: Record<ShotPatternId, ShotPatternConfig> = {
  standard: {
    id: 'standard',
    label: 'スタンダード連射',
    desc: '扱いやすい標準連射。塗り・交戦ともにバランス良好',
    pellets: 1,
    spreadAngle: 0,
    burstCount: 1,
    burstIntervalSec: 0,
    cooldownMul: 1.0,
    speedMul: 1.0,
    rangeMul: 1.0,
    damageMul: 1.0,
    splashMul: 1.0,
    inkCostMul: 1.0,
    arcHeight: 0,
    radius: 0.16,
  },
  spread: {
    id: 'spread',
    label: '3方向ワイド拡散',
    desc: '近中距離を3発同時拡散。面塗りと近接制圧に強い',
    pellets: 3,
    spreadAngle: 0.34,
    burstCount: 1,
    burstIntervalSec: 0,
    cooldownMul: 1.35,
    speedMul: 0.92,
    rangeMul: 0.78,
    damageMul: 0.58,
    splashMul: 0.88,
    inkCostMul: 1.45,
    arcHeight: 0,
    radius: 0.14,
  },
  burst: {
    id: 'burst',
    label: '3点バースト連弾',
    desc: '高速3連射で一直線に塗りつつ瞬間火力を発揮',
    pellets: 1,
    spreadAngle: 0.04,
    burstCount: 3,
    burstIntervalSec: 0.055,
    cooldownMul: 1.65,
    speedMul: 1.12,
    rangeMul: 1.05,
    damageMul: 0.55,
    splashMul: 0.82,
    inkCostMul: 1.35,
    arcHeight: 0,
    radius: 0.13,
  },
  sniper: {
    id: 'sniper',
    label: 'ロング高速狙撃',
    desc: '超長射程の高速直線弾。一撃火力と長距離ライン塗りに特化',
    pellets: 1,
    spreadAngle: 0,
    burstCount: 1,
    burstIntervalSec: 0,
    cooldownMul: 2.3,
    speedMul: 1.75,
    rangeMul: 1.65,
    damageMul: 2.1,
    splashMul: 0.95,
    inkCostMul: 2.0,
    arcHeight: 0,
    radius: 0.15,
  },
  lob: {
    id: 'lob',
    label: 'ボム曲射スプラッシュ',
    desc: '遮蔽壁を越える高放物線弾。着弾時の特大範囲塗りが強力',
    pellets: 1,
    spreadAngle: 0,
    burstCount: 1,
    burstIntervalSec: 0,
    cooldownMul: 2.1,
    speedMul: 0.82,
    rangeMul: 1.12,
    damageMul: 1.45,
    splashMul: 1.85,
    inkCostMul: 1.85,
    arcHeight: 2.4,
    radius: 0.23,
  },
} as const;

export const WORLD_CONFIG = {
  gridWidth: 16,
  gridHeight: 16,
  tileSize: 1,
  fixedDt: 1 / 30,
  maxSubstepsPerFrame: 6,
  fpsCapHigh: 60,
  fpsCapLow: 30,
  idleFpsCap: 15,
  idleThresholdSec: 15,
  dprHigh: 2,
  dprLow: 1,
} as const;

export const BATTLE_CONFIG = {
  defaultSeed: 42,
  matchDurationSec: 60,
  respawnSec: 3,
  maxHp: 100,
  maxInk: 100,
  moveSpeedNormal: 2.5,
  moveSpeedSwim: 4.2,
  moveSpeedEnemyInk: 1.2,
  inkCostPerShot: 7,
  inkRegenStanding: 8,
  inkRegenSwim: 38,
  fireCooldownSec: 0.2,
  shotSpeed: 10.5,
  shotRange: 6.2,
  shotDamage: 26,
  splashRadius: 1.1,
  maxClimb: 1,
  maxDrop: 2,
  mazeGoalRadius: 1.15,
} as const;

/**
 * 育成・細分化知性・ギア・リーグ・放置収益の定数一元管理。
 */
export const PROGRESSION_CONFIG = {
  minStatLevel: 1,
  maxStatLevel: 10,
  minIntelLevel: 0,
  maxIntelLevel: 10,
  minGearLevel: 1,
  maxGearLevel: 10,
  initialStatCap: 10,
  maxStatCap: 40,
  statCapStep: 2,
  initialIqCap: 16,
  maxIqCap: 80,
  iqCapStep: 4,
  initialPromptSlots: 1,
  maxPromptSlots: 3,
  leagueWinsToPromote: 4,
  maxIdleSeconds: 28_800,
  lossRewardRate: 0.35,
  baseStatCapCostCr: 90,
  statCapCostScaleCr: 55,
  baseIqCapCostPt: 25,
  iqCapCostScalePt: 18,
  promptSlotCostsPt: [0, 35, 80] as readonly number[],
  baseGearCostCr: 80,
  gearCostScaleCr: 65,
  initialCredits: 120,
  initialResearchPts: 25,
} as const;

/**
 * navGraph 互換用の段差・デフォルトシード参照定数。
 */
export const SIM_CONFIG = {
  defaultSeed: BATTLE_CONFIG.defaultSeed,
  maxClimb: BATTLE_CONFIG.maxClimb,
  maxDrop: BATTLE_CONFIG.maxDrop,
} as const;

/**
 * 白黒モノクロ MOC（豆腐プロトタイプ風）配色パレット。
 */
export const PALETTE = {
  skyBg: 0x16181c,
  floorNeutralA: 0x7a7e85,
  floorNeutralB: 0x70747b,
  floorHigh: 0x8a8e96,
  wallBlock: 0x3b3f47,
  teamWhiteUnit: 0xf6f7f9,
  teamWhiteInk: 0xe8ebef,
  teamWhiteAccent: 0xcbd0d8,
  teamWhiteNose: 0x1e2127,
  teamBlackUnit: 0x1b1e23,
  teamBlackInk: 0x252930,
  teamBlackAccent: 0x4f5560,
  teamBlackNose: 0xf2f4f7,
  hemiSky: 0xffffff,
  hemiGround: 0x3a3d42,
  sunLight: 0xffffff,
} as const;

export const SAVE_KEY = 'ironuridaso_save_v1';
export const SAVE_VERSION = 5;
