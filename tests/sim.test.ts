import { describe, expect, it } from 'vitest';
import { WORLD_CONFIG } from '../src/config/constants';
import {
  analyzeReachability,
  createDemoGrid,
  findPath,
} from '../src/core/navGraph';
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

    const mermaid = graph.toMermaid();
    expect(mermaid).toContain('stateDiagram-v2');
    expect(mermaid).toContain('title --> playing: START');
  });
});

describe('NavGrid 地形到達性と A* 探索', () => {
  it('平らなのに行けない升目（flatCut）が 0 であり、全歩行可能セルへ到達できる', () => {
    const grid = createDemoGrid(
      WORLD_CONFIG.gridWidth,
      WORLD_CONFIG.gridHeight,
    );
    const report = analyzeReachability(grid, grid.spawn);
    expect(report.flatCutCount).toBe(0);
    expect(report.reachableRatio).toBe(1);
    expect(report.totalWalkable).toBeGreaterThan(80);
  });

  it('A* 探索が池を避けて段差上のセル（高さ2）へ経路を見つける', () => {
    const grid = createDemoGrid(
      WORLD_CONFIG.gridWidth,
      WORLD_CONFIG.gridHeight,
    );
    const path = findPath(grid, grid.spawn, { x: 2, z: 2 });
    expect(path.length).toBeGreaterThan(0);
    const last = path[path.length - 1];
    expect(last).toEqual({ x: 2, z: 2 });

    const waterPath = findPath(grid, grid.spawn, { x: 9, z: 2 });
    expect(waterPath).toEqual([]);
  });
});

describe('SaveDataSchema 検証', () => {
  it('正常なセーブデータを受理し、範囲外の改ざんデータを拒否する', () => {
    const world = new GameWorld(42, 'high');
    world.start();
    world.fastForward(20);
    const save = world.toSaveData();
    expect(parseSaveData(save).ok).toBe(true);

    const invalidNeg = { ...save, actor: { ...save.actor, x: -1 } };
    expect(parseSaveData(invalidNeg).ok).toBe(false);

    const invalidVer = { ...save, version: 999 };
    expect(parseSaveData(invalidVer).ok).toBe(false);

    const invalidNaN = { ...save, elapsedSec: Number.NaN };
    expect(parseSaveData(invalidNaN).ok).toBe(false);
  });
});

describe('GameWorld 早送りシミュレーション整合性', () => {
  it('通常歩幅（1/30秒）連続実行と大きな歩幅（0.5秒）早送りの結果が完全一致する', () => {
    const normalWorld = new GameWorld(42, 'high');
    normalWorld.start();
    for (let i = 0; i < 60 * 30; i++) {
      normalWorld.update(1 / 30);
    }

    const fastWorld = new GameWorld(42, 'high');
    fastWorld.start();
    for (let i = 0; i < 60 * 2; i++) {
      fastWorld.update(0.5);
    }

    const mNormal = normalWorld.getMetrics();
    const mFast = fastWorld.getMetrics();
    expect(mFast.stepCount).toBe(mNormal.stepCount);
    expect(mFast.elapsedSec).toBe(mNormal.elapsedSec);
    expect(mFast.collected).toBe(mNormal.collected);
    expect(mFast.actorPos).toEqual(mNormal.actorPos);
    expect(mFast.itemCount).toBe(mNormal.itemCount);
  });

  it('120秒の自動運用で継続的にアイテム収集でき、座標や状態が破綻しない', () => {
    const world = new GameWorld(77, 'low');
    world.start();
    world.fastForward(120);
    const metrics = world.getMetrics();
    expect(metrics.collected).toBeGreaterThanOrEqual(5);
    expect(Number.isFinite(metrics.actorPos.x)).toBe(true);
    expect(Number.isFinite(metrics.actorPos.z)).toBe(true);
    expect(metrics.flatCutCount).toBe(0);
  });
});
