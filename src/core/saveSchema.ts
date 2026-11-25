import { z } from 'zod';
import {
  BATTLE_CONFIG,
  SAVE_VERSION,
  STAGE_PRESETS,
} from '../config/constants';

export const QualitySchema = z.enum(['high', 'low']);
export const TeamSchema = z.enum(['white', 'black']);
export const ControlModeSchema = z.enum(['manual', 'spectate']);
export const StageIdSchema = z.enum(['small', 'large']);
export const SimSpeedSchema = z.union([z.literal(1), z.literal(2)]);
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
    seed: z.number().int().min(0).max(0xffffffff),
    rngState: z.number().int().min(0).max(0xffffffff),
    elapsedSec: z.number().finite().min(0),
    quality: QualitySchema,
    controlMode: ControlModeSchema,
    simSpeed: SimSpeedSchema,
    scene: SceneSaveStateSchema,
    matchCount: z.number().int().min(0).max(1_000_000),
    wins: z.number().int().min(0).max(1_000_000),
    researchPts: z.number().int().min(0).max(10_000_000),
    totalKOs: z.number().int().min(0).max(1_000_000),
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
  });

export type SaveData = z.infer<typeof SaveDataSchema>;

export type ParseSaveResult =
  | { ok: true; data: SaveData }
  | { ok: false; error: string };

/**
 * 読み込んだセーブデータを信用せず、ステージごとの型と値域を Zod で厳格検証する。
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
