export type QualityLevel = 'high' | 'low';
export type TeamId = 'white' | 'black';
export type ControlMode = 'manual' | 'spectate';
export type StageId = 'small' | 'large';
export type SimSpeed = 1 | 2 | 4;

export interface StagePreset {
  readonly id: StageId;
  readonly label: string;
  readonly width: number;
  readonly height: number;
  readonly durationSec: number;
}

export const STAGE_PRESETS: Record<StageId, StagePreset> = {
  small: {
    id: 'small',
    label: '小 16x16 (60s)',
    width: 16,
    height: 16,
    durationSec: 60,
  },
  large: {
    id: 'large',
    label: '大 24x24 (90s)',
    width: 24,
    height: 24,
    durationSec: 90,
  },
} as const;

export const DEFAULT_STAGE_ID: StageId = 'large';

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
export const SAVE_VERSION = 4;
