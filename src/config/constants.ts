export type QualityLevel = 'high' | 'low';

export const WORLD_CONFIG = {
  gridWidth: 12,
  gridHeight: 12,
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

export const SIM_CONFIG = {
  defaultSeed: 42,
  actorSpeed: 2.4,
  initialItemCount: 6,
  maxItemCount: 6,
  itemRespawnSec: 6,
  stuckLimitSec: 3,
  maxClimb: 1,
  maxDrop: 2,
  collectRadius: 0.45,
  waypointRadius: 0.25,
  energyDrainPerSec: 1.5,
  restDurationSec: 2.0,
} as const;

export const PALETTE = {
  skyBg: 0x182433,
  grass: 0x6ca35c,
  grassAlt: 0x619652,
  path: 0xc8b18a,
  stone: 0x89929e,
  water: 0x4b8fb5,
  waterBed: 0x355c74,
  treeTrunk: 0x6d4c3d,
  treeLeaf: 0x4b8749,
  treeLeafTop: 0x5da159,
  rock: 0x767f8c,
  actorBody: 0xf4e8d1,
  actorAccent: 0xe89643,
  actorEye: 0x222a35,
  orb: 0xffd166,
  hemiSky: 0xdbeeff,
  hemiGround: 0x453b31,
  sunLight: 0xfff3db,
} as const;

export const SAVE_KEY = 'ws_anti_gs_save_v1';
export const SAVE_VERSION = 1;
