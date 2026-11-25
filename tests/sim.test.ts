import { describe, expect, it } from 'vitest';
import { STAGE_PRESETS, type StageId } from '../src/config/constants';
import {
  createArenaByStage,
  getArenaCell,
  getPaintStats,
  paintCircle,
} from '../src/core/arenaMap';
import { createRng } from '../src/core/prng';
import { parseSaveData } from '../src/core/saveSchema';
import { GAME_SCENE_DEFINITION, StateGraph } from '../src/core/stateMachine';
import { GameWorld } from '../src/core/world';

describe('PRNG の決定論的再現性', () => {
  it('同一シードと状態復元で完全に同じ乱数列を生成する', () => {
    const a = createRng(12345);
    const b = createRng(12345);
    for (let i = 0; i < 20; i++) {
      expect(a.next()).toBe(b.next());
    }
    const savedState = a.getState();
    const seq1 = [a.int(1, 100), a.next(), a.int(0, 10)];
    b.setState(savedState);
    const seq2 = [b.int(1, 100), b.next(), b.int(0, 10)];
    expect(seq1).toEqual(seq2);
  });
});

describe('StateGraph 遷移と図出力', () => {
  it('許可された遷移のみ受理し、Mermaid stateDiagram-v2 を生成する', () => {
    const graph = new StateGraph(GAME_SCENE_DEFINITION);
    expect(graph.getState()).toBe('boot');
    expect(graph.send('START')).toBe(false);
    expect(graph.send('READY')).toBe(true);
    expect(graph.getState()).toBe('title');
    expect(graph.send('START')).toBe(true);
    expect(graph.getState()).toBe('playing');
    expect(graph.send('FINISH')).toBe(true);
    expect(graph.getState()).toBe('gameover');

    const mermaid = graph.toMermaid();
    expect(mermaid).toContain('stateDiagram-v2');
    expect(mermaid).toContain('title --> playing: START');
    expect(mermaid).toContain('playing --> gameover: FINISH');
  });
});

describe('大小2ステージ（16x16 / 24x24）対称アリーナ到達率と塗り計算', () => {
  const stageIds: readonly StageId[] = ['small', 'large'];

  for (const stageId of stageIds) {
    it(`${stageId} ステージが点対称であり flatCutCount === 0 かつ reachableRatio === 1 を満たす`, () => {
      const preset = STAGE_PRESETS[stageId];
      const arena = createArenaByStage(stageId);
      expect(arena.width).toBe(preset.width);
      expect(arena.height).toBe(preset.height);
      expect(arena.reachability.flatCutCount).toBe(0);
      expect(arena.reachability.reachableRatio).toBe(1);

      // 全セルが高さ・歩行可否・塗装可否で点対称であることを確認
      for (let z = 0; z < arena.height; z++) {
        for (let x = 0; x < arena.width; x++) {
          const a = getArenaCell(arena, x, z);
          const b = getArenaCell(
            arena,
            arena.width - 1 - x,
            arena.height - 1 - z,
          );
          expect(a).toBeDefined();
          expect(b).toBeDefined();
          expect(a?.height).toBe(b?.height);
          expect(a?.walkable).toBe(b?.walkable);
          expect(a?.paintable).toBe(b?.paintable);
        }
      }

      const before = getPaintStats(arena);
      expect(before.whiteCount).toBe(before.blackCount);
      const center = Math.floor(arena.width / 2);
      const painted = paintCircle(arena, center, center, 1.5, 'white');
      expect(painted).toBeGreaterThan(0);
      const after = getPaintStats(arena);
      expect(after.whiteCount).toBe(before.whiteCount + painted);
    });
  }
});

describe('SaveDataSchema v3 検証とステージ別セーブ復元', () => {
  it('small / large 両ステージの正常セーブを受理・復元し、不整合データを拒否する', () => {
    for (const stageId of ['small', 'large'] as const) {
      const world = new GameWorld(42, 'high', stageId);
      world.setControlMode('spectate');
      world.start();
      world.fastForward(20);

      const save = world.toSaveData();
      expect(save.stageId).toBe(stageId);
      expect(parseSaveData(save).ok).toBe(true);

      const restored = new GameWorld(
        999,
        'low',
        stageId === 'small' ? 'large' : 'small',
      );
      expect(restored.loadSaveData(save).ok).toBe(true);
      const mOrig = world.getMetrics();
      const mRestored = restored.getMetrics();
      expect(mRestored.stageId).toBe(stageId);
      expect(mRestored.gridWidth).toBe(mOrig.gridWidth);
      expect(mRestored.seed).toBe(mOrig.seed);
      expect(mRestored.elapsedSec).toBe(mOrig.elapsedSec);
      expect(mRestored.whiteCount).toBe(mOrig.whiteCount);
      expect(mRestored.blackCount).toBe(mOrig.blackCount);
      expect(mRestored.playerUnit).toEqual(mOrig.playerUnit);
    }

    // 改ざん・不整合データ群の拒否確認
    const smallWorld = new GameWorld(42, 'high', 'small');
    smallWorld.setControlMode('spectate');
    smallWorld.start();
    smallWorld.fastForward(10);
    const smallSave = smallWorld.toSaveData();

    // 旧バージョン拒否
    expect(parseSaveData({ ...smallSave, version: 2 }).ok).toBe(false);
    // NaN 拒否
    expect(parseSaveData({ ...smallSave, elapsedSec: Number.NaN }).ok).toBe(
      false,
    );
    // ステージと paint 配列長の不整合拒否（16x16 配列を large として偽装）
    expect(parseSaveData({ ...smallSave, stageId: 'large' }).ok).toBe(false);
    // 不正な paint 値拒否
    expect(
      parseSaveData({
        ...smallSave,
        paint: [9, ...smallSave.paint.slice(1)],
      }).ok,
    ).toBe(false);
    // small(16x16) に対する上限超え座標拒否
    const firstUnit = smallSave.units[0];
    if (firstUnit) {
      expect(
        parseSaveData({
          ...smallSave,
          units: [{ ...firstUnit, x: 20 }, ...smallSave.units.slice(1)],
        }).ok,
      ).toBe(false);
      expect(
        parseSaveData({
          ...smallSave,
          units: [{ ...firstUnit, x: -1 }, ...smallSave.units.slice(1)],
        }).ok,
      ).toBe(false);
    }
  });
});

describe('GameWorld 大小2ステージの決定論・早送り整合性・バランス検証', () => {
  const stageIds: readonly StageId[] = ['small', 'large'];

  for (const stageId of stageIds) {
    it(`${stageId} ステージで通常歩幅（1/30秒）連続実行と早送り（0.5秒）が完全一致する`, () => {
      const durationSec = STAGE_PRESETS[stageId].durationSec;
      const normalWorld = new GameWorld(42, 'high', stageId);
      normalWorld.setControlMode('spectate');
      normalWorld.start();
      for (let i = 0; i < durationSec * 30; i++) {
        normalWorld.update(1 / 30);
      }

      const fastWorld = new GameWorld(42, 'high', stageId);
      fastWorld.setControlMode('spectate');
      fastWorld.start();
      for (let i = 0; i < durationSec * 2; i++) {
        fastWorld.update(0.5);
      }

      const mNormal = normalWorld.getMetrics();
      const mFast = fastWorld.getMetrics();
      expect(mFast.stageId).toBe(stageId);
      expect(mFast.matchDurationSec).toBe(durationSec);
      expect(mFast.sceneState).toBe('gameover');
      expect(mNormal.sceneState).toBe('gameover');
      expect(mFast.stepCount).toBe(mNormal.stepCount);
      expect(mFast.elapsedSec).toBe(mNormal.elapsedSec);
      expect(mFast.whiteCount).toBe(mNormal.whiteCount);
      expect(mFast.blackCount).toBe(mNormal.blackCount);
      expect(mFast.totalKOs).toBe(mNormal.totalKOs);
      expect(mFast.playerUnit).toEqual(mNormal.playerUnit);
      expect(mFast.matchResult).toEqual(mNormal.matchResult);
      expect(fastWorld.getUnits()).toEqual(normalWorld.getUnits());
    });

    it(`${stageId} ステージで複数シードの AI 観戦フル試合が完走し、両チーム塗り率 15% 超で決着する`, () => {
      const durationSec = STAGE_PRESETS[stageId].durationSec;
      const seeds = [42, 77, 101];
      for (const seed of seeds) {
        const world = new GameWorld(seed, 'low', stageId);
        world.setControlMode('spectate');
        world.start();
        world.fastForward(durationSec);

        const metrics = world.getMetrics();
        expect(metrics.sceneState).toBe('gameover');
        expect(metrics.matchResult).not.toBeNull();
        expect(metrics.flatCutCount).toBe(0);
        expect(metrics.reachableRatio).toBe(1);
        expect(metrics.whiteRatio).toBeGreaterThan(0.15);
        expect(metrics.blackRatio).toBeGreaterThan(0.15);
        expect(Number.isFinite(metrics.playerUnit.x)).toBe(true);
        expect(Number.isFinite(metrics.playerUnit.z)).toBe(true);
        expect(world.getCommentary().length).toBeGreaterThanOrEqual(3);
      }
    });
  }
});
