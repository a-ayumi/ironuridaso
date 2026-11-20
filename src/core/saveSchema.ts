import { z } from 'zod';
import { SAVE_VERSION, WORLD_CONFIG } from '../config/constants';

export const QualitySchema = z.enum(['high', 'low']);
export const SceneSaveStateSchema = z.enum([
  'title',
  'playing',
  'paused',
  'gameover',
]);
export const ActorSaveStateSchema = z.enum([
  'idle',
  'forage',
  'roam',
  'rest',
  'stuck',
  'recover',
]);

export const SaveDataSchema = z.object({
  version: z.literal(SAVE_VERSION),
  seed: z.number().int().min(0).max(0xffffffff),
  rngState: z.number().int().min(0).max(0xffffffff),
  elapsedSec: z.number().finite().min(0).max(1_000_000),
  quality: QualitySchema,
  scene: SceneSaveStateSchema,
  collected: z.number().int().min(0).max(1_000_000),
  stuckRecoveries: z.number().int().min(0).max(1_000_000),
  actor: z.object({
    x: z
      .number()
      .finite()
      .min(0)
      .max(WORLD_CONFIG.gridWidth - 1),
    z: z
      .number()
      .finite()
      .min(0)
      .max(WORLD_CONFIG.gridHeight - 1),
    state: ActorSaveStateSchema,
    energy: z.number().finite().min(0).max(100),
    restTimer: z.number().finite().min(0).max(60),
  }),
  items: z
    .array(
      z.object({
        id: z.number().int().min(1),
        x: z
          .number()
          .int()
          .min(0)
          .max(WORLD_CONFIG.gridWidth - 1),
        z: z
          .number()
          .int()
          .min(0)
          .max(WORLD_CONFIG.gridHeight - 1),
      }),
    )
    .max(50),
  nextItemId: z.number().int().min(1),
  respawnTimer: z.number().finite().min(0).max(60),
});

export type SaveData = z.infer<typeof SaveDataSchema>;

export type ParseSaveResult =
  | { ok: true; data: SaveData }
  | { ok: false; error: string };

/**
 * 読み込んだセーブデータを信用せず、型と値域を Zod で厳格検証する。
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
