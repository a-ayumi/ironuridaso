import { z } from 'zod';
import {
  BATTLE_CONFIG,
  PROGRESSION_CONFIG,
  SAVE_VERSION,
  STAGE_PRESETS,
} from '../config/constants';
import { getUsedParamPoints, LEAGUES } from './progression';

export const QualitySchema = z.enum(['high', 'low']);
export const TeamSchema = z.enum(['white', 'black']);
export const ControlModeSchema = z.enum(['manual', 'spectate']);
export const BattleModeSchema = z.enum(['turf', 'maze']);
export const StageIdSchema = z.enum([
  'small',
  'bridge',
  'islands',
  'large',
  'maze',
]);
export const ShotPatternSchema = z.enum([
  'standard',
  'spread',
  'burst',
  'sniper',
  'lob',
]);
export const SimSpeedSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(4),
]);
export const SceneSaveStateSchema = z.enum([
  'title',
  'playing',
  'paused',
  'gameover',
]);
export const PaintOwnerSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
]);

export const PromptConditionSchema = z.enum([
  'endgame_20s',
  'hp_low_40',
  'ink_low_35',
  'enemy_near_4',
  'losing_turf',
  'center_enemy',
  'ally_fighting',
]);

export const PromptActionSchema = z.enum([
  'paint_unpainted',
  'retreat_swim',
  'ambush_swim',
  'take_center',
  'focus_enemy',
  'cover_ally',
  'split_flank',
]);

export const PromptRuleSchema = z.object({
  when: PromptConditionSchema,
  action: PromptActionSchema,
  enabled: z.boolean(),
});

const paramField = z
  .number()
  .int()
  .min(PROGRESSION_CONFIG.minParamLevel)
  .max(PROGRESSION_CONFIG.maxParamLevel);

export const MemberBuildSchema = z.object({
  id: z.enum(['w1', 'w2']),
  name: z.string().min(1).max(24),
  shotPattern: ShotPatternSchema,
  pointsCap: z.number().int().min(0).max(PROGRESSION_CONFIG.maxPointsCap),
  params: z.object({
    paint: paramField,
    aim: paramField,
    mobility: paramField,
    ink: paramField,
    tactics: paramField,
    teamwork: paramField,
  }),
  promptSlots: z
    .number()
    .int()
    .min(PROGRESSION_CONFIG.initialPromptSlots)
    .max(PROGRESSION_CONFIG.maxPromptSlots),
  prompts: z.array(PromptRuleSchema).length(PROGRESSION_CONFIG.maxPromptSlots),
});

export const CareerStateSchema = z.object({
  credits: z.number().int().min(0).max(100_000_000),
  leagueIndex: z
    .number()
    .int()
    .min(0)
    .max(LEAGUES.length - 1),
  leagueWins: z.number().int().min(0).max(100),
  totalMatches: z.number().int().min(0).max(1_000_000),
  totalWins: z.number().int().min(0).max(1_000_000),
  currentWinStreak: z.number().int().min(0).max(1_000_000),
  bestWinStreak: z.number().int().min(0).max(1_000_000),
  bestContractMult: z.number().finite().min(1).max(10),
  arenaMatches: z.number().int().min(0).max(1_000_000),
  arenaWins: z.number().int().min(0).max(1_000_000),
  arenaStreak: z.number().int().min(0).max(1_000_000),
  arenaBestStreak: z.number().int().min(0).max(1_000_000),
  lastSavedAtMs: z.number().finite().min(0),
  members: z.tuple([MemberBuildSchema, MemberBuildSchema]),
});

export const SavedUnitSchema = z.object({
  id: z.string().min(1).max(16),
  team: TeamSchema,
  x: z.number().finite().min(0),
  z: z.number().finite().min(0),
  yaw: z.number().finite(),
  hp: z.number().finite().min(0).max(BATTLE_CONFIG.maxHp),
  ink: z.number().finite().min(0).max(BATTLE_CONFIG.maxInk),
  swimming: z.boolean(),
  alive: z.boolean(),
  respawnTimer: z
    .number()
    .finite()
    .min(0)
    .max(BATTLE_CONFIG.respawnSec + 1),
  kills: z.number().int().min(0).max(100_000),
  deaths: z.number().int().min(0).max(100_000),
  paintedTiles: z.number().int().min(0).max(1_000_000),
});

export const SaveDataSchema = z
  .object({
    version: z.literal(SAVE_VERSION),
    stageId: StageIdSchema,
    battleMode: BattleModeSchema.optional(),
    soundEnabled: z.boolean().optional(),
    seed: z.number().int().min(0).max(0xffffffff),
    rngState: z.number().int().min(0).max(0xffffffff),
    elapsedSec: z.number().finite().min(0),
    quality: QualitySchema,
    controlMode: ControlModeSchema,
    simSpeed: SimSpeedSchema,
    scene: SceneSaveStateSchema,
    matchCount: z.number().int().min(0).max(1_000_000),
    wins: z.number().int().min(0).max(1_000_000),
    totalKOs: z.number().int().min(0).max(1_000_000),
    career: CareerStateSchema,
    units: z.array(SavedUnitSchema).length(4),
    paint: z.array(PaintOwnerSchema),
  })
  .superRefine((data, ctx) => {
    const preset = STAGE_PRESETS[data.stageId];
    const maxElapsed = preset.durationSec + 10;
    if (data.elapsedSec > maxElapsed) {
      ctx.addIssue({
        code: 'custom',
        path: ['elapsedSec'],
        message: `elapsedSec must be <= ${maxElapsed} for stage ${data.stageId}`,
      });
    }

    const expectedPaintLen = preset.width * preset.height;
    if (data.paint.length !== expectedPaintLen) {
      ctx.addIssue({
        code: 'custom',
        path: ['paint'],
        message: `paint length must be ${expectedPaintLen} for stage ${data.stageId}`,
      });
    }

    const maxX = preset.width - 1;
    const maxZ = preset.height - 1;
    for (let i = 0; i < data.units.length; i++) {
      const unit = data.units[i];
      if (!unit) continue;
      if (unit.x > maxX) {
        ctx.addIssue({
          code: 'custom',
          path: ['units', i, 'x'],
          message: `unit.x must be <= ${maxX} for stage ${data.stageId}`,
        });
      }
      if (unit.z > maxZ) {
        ctx.addIssue({
          code: 'custom',
          path: ['units', i, 'z'],
          message: `unit.z must be <= ${maxZ} for stage ${data.stageId}`,
        });
      }
    }

    const [m0, m1] = data.career.members;
    if (m0.id !== 'w1' || m1.id !== 'w2') {
      ctx.addIssue({
        code: 'custom',
        path: ['career', 'members'],
        message: 'career members must be ordered [w1, w2]',
      });
    }
    if (data.career.totalWins > data.career.totalMatches) {
      ctx.addIssue({
        code: 'custom',
        path: ['career', 'totalWins'],
        message: 'totalWins must be <= totalMatches',
      });
    }
    if (data.career.arenaWins > data.career.arenaMatches) {
      ctx.addIssue({
        code: 'custom',
        path: ['career', 'arenaWins'],
        message: 'arenaWins must be <= arenaMatches',
      });
    }

    for (let i = 0; i < data.career.members.length; i++) {
      const member = data.career.members[i];
      if (!member) continue;
      const used = getUsedParamPoints(member);
      if (used > member.pointsCap) {
        ctx.addIssue({
          code: 'custom',
          path: ['career', 'members', i, 'params'],
          message: `used params (${used}) exceed pointsCap (${member.pointsCap})`,
        });
      }
    }
  });

export type SaveData = z.infer<typeof SaveDataSchema>;

export type ParseSaveResult =
  | { ok: true; data: SaveData }
  | { ok: false; error: string };

/**
 * 読み込んだセーブデータを信用せず、ステージ・ショット・六角形ポイント上限を Zod v6 で厳格検証する。
 */
export function parseSaveData(raw: unknown): ParseSaveResult {
  const result = SaveDataSchema.safeParse(raw);
  if (!result.success) {
    return {
      ok: false,
      error: result.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    };
  }
  return { ok: true, data: result.data };
}
