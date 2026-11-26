import { describe, expect, it } from 'vitest';
import {
  PROGRESSION_CONFIG,
  SHOT_PATTERN_IDS,
  STAGE_IDS,
  STAGE_PRESETS,
  type StageId,
} from '../src/config/constants';
import {
  createArenaByStage,
  getArenaCell,
  getPaintStats,
  paintCircle,
} from '../src/core/arenaMap';
import { findPath } from '../src/core/navGraph';
import { createRng } from '../src/core/prng';
import {
  type AgentProfile,
  adjustMemberIntel,
  adjustMemberStat,
  applyIntelPreset,
  buildLeagueEnemyProfiles,
  buyIqCap,
  buyPromptSlot,
  buyStatCap,
  calcIdleCredits,
  createInitialCareer,
  getUsedIqPoints,
  getUsedStatPoints,
  LEAGUES,
  resetMemberIntel,
  resetMemberStats,
  setMemberShotPattern,
  upgradeGear,
} from '../src/core/progression';
import { parseSaveData } from '../src/core/saveSchema';
import { GAME_SCENE_DEFINITION, StateGraph } from '../src/core/stateMachine';
import { GameWorld, runHeadToHeadBenchmark } from '../src/core/world';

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

describe('全 5 ステージ（small / bridge / islands / large / maze）到達率と点対称性', () => {
  for (const stageId of STAGE_IDS) {
    it(`${stageId} ステージが点対称であり flatCutCount === 0 かつ reachableRatio === 1 を満たす`, () => {
      const preset = STAGE_PRESETS[stageId];
      const arena = createArenaByStage(stageId);
      expect(arena.width).toBe(preset.width);
      expect(arena.height).toBe(preset.height);
      expect(arena.battleMode).toBe(preset.mode);
      expect(arena.reachability.flatCutCount).toBe(0);
      expect(arena.reachability.reachableRatio).toBe(1);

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

      if (stageId === 'maze') {
        expect(arena.goalPoint).not.toBeNull();
        if (arena.goalPoint) {
          for (const sp of [...arena.spawns.white, ...arena.spawns.black]) {
            const path = findPath(arena.navGrid, sp, arena.goalPoint);
            expect(path.length).toBeGreaterThan(0);
          }
        }
      } else {
        expect(arena.goalPoint).toBeNull();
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

describe('5 種ショットパターンと FxEvent リングバッファ検証', () => {
  it('全 5 パターン（standard / spread / burst / sniper / lob）が仕様通り発射・着弾・放物線動作する', () => {
    for (const pattern of SHOT_PATTERN_IDS) {
      const world = new GameWorld(42, 'high', 'small');
      expect(world.setShotPattern('w1', pattern)).toBe(true);
      // 味方 W-2 の弾と混同しないよう別パターンへ設定
      const allyPattern = pattern === 'standard' ? 'sniper' : 'standard';
      expect(world.setShotPattern('w2', allyPattern)).toBe(true);
      world.resetMatch(42, 'small');
      world.setControlMode('manual');
      world.start();

      // W-1 の正面方向へ発射
      world.setPlayerInput({
        moveX: 0,
        moveZ: 0,
        aimX: 8,
        aimZ: 8,
        fire: true,
        swim: false,
      });
      world.update(1 / 30);

      const whiteProjsStep1 = world
        .getProjectiles()
        .filter((p) => p.team === 'white' && p.pattern === pattern);
      if (pattern === 'spread') {
        expect(whiteProjsStep1.length).toBe(3);
      } else {
        expect(whiteProjsStep1.length).toBe(1);
      }

      // 飛翔中の最大高度と FxEvent を確認
      let maxY = 0;
      let totalBurstShots = whiteProjsStep1.length;
      const seenIds = new Set(whiteProjsStep1.map((p) => p.id));
      world.setPlayerInput({
        moveX: 0,
        moveZ: 0,
        aimX: 8,
        aimZ: 8,
        fire: false,
        swim: false,
      });
      for (let i = 0; i < 40; i++) {
        world.update(1 / 30);
        for (const p of world.getProjectiles()) {
          if (p.team === 'white' && p.pattern === pattern) {
            maxY = Math.max(maxY, p.y);
            if (!seenIds.has(p.id)) {
              seenIds.add(p.id);
              totalBurstShots += 1;
            }
          }
        }
      }

      if (pattern === 'burst') {
        expect(totalBurstShots).toBe(3);
      }
      if (pattern === 'lob') {
        expect(maxY).toBeGreaterThan(2.5);
      }

      const fx = world.getRecentFxEvents(0);
      expect(fx.some((e) => e.kind === 'shot' && e.pattern === pattern)).toBe(
        true,
      );
      expect(fx.some((e) => e.kind === 'splash')).toBe(true);
    }

    // 早送り大量ステップでも FxEvent リング上限（120件）を超えない
    const ringWorld = new GameWorld(42, 'low', 'small');
    ringWorld.setControlMode('spectate');
    ringWorld.start();
    ringWorld.fastForward(60);
    expect(ringWorld.getRecentFxEvents(0).length).toBeLessThanOrEqual(120);
  });
});

describe('迷路レース（maze）の AI 完走と早送り完全一致', () => {
  it('AI 観戦で迷路ゴールに到達して決着し、通常歩幅（1/30s）と早送り（0.5s）が完全一致する', () => {
    const normalWorld = new GameWorld(42, 'low', 'maze');
    normalWorld.setControlMode('spectate');
    normalWorld.start();
    for (let i = 0; i < 90 * 30; i++) {
      normalWorld.update(1 / 30);
      if (normalWorld.getMetrics().sceneState === 'gameover') break;
    }

    const fastWorld = new GameWorld(42, 'low', 'maze');
    fastWorld.setControlMode('spectate');
    fastWorld.start();
    for (let i = 0; i < 90 * 2; i++) {
      fastWorld.update(0.5);
      if (fastWorld.getMetrics().sceneState === 'gameover') break;
    }

    const mNormal = normalWorld.getMetrics();
    const mFast = fastWorld.getMetrics();
    expect(mNormal.battleMode).toBe('maze');
    expect(mNormal.sceneState).toBe('gameover');
    expect(mNormal.matchResult?.clearReason).toBe('maze_goal');
    expect(mNormal.mazeWinnerName).not.toBeNull();

    expect(mFast.sceneState).toBe('gameover');
    expect(mFast.stepCount).toBe(mNormal.stepCount);
    expect(mFast.elapsedSec).toBe(mNormal.elapsedSec);
    expect(mFast.matchResult).toEqual(mNormal.matchResult);
    expect(fastWorld.getUnits()).toEqual(normalWorld.getUnits());
  }, 15_000);
});

describe('自由再配分・上限ガード・リーグ昇格・放置収益・SaveSchema v5', () => {
  it('能力と8知性の +/- / リセット / プリセット / ショット変更が上限を守って動作する', () => {
    const career = createInitialCareer(1_000_000);
    const m = career.members[0];

    expect(setMemberShotPattern(career, 'w1', 'sniper')).toBe(true);
    expect(m.shotPattern).toBe('sniper');

    expect(resetMemberStats(career, 'w1')).toBe(true);
    expect(getUsedStatPoints(m)).toBe(4);
    expect(adjustMemberStat(career, 'w1', 'paintPower', -1)).toBe(false);

    while (adjustMemberStat(career, 'w1', 'paintPower', 1)) {
      // 上限まで割り振り
    }
    expect(getUsedStatPoints(m)).toBe(m.statPointsCap);
    expect(adjustMemberStat(career, 'w1', 'mobility', 1)).toBe(false);

    expect(resetMemberIntel(career, 'w1')).toBe(true);
    expect(getUsedIqPoints(m)).toBe(0);
    expect(adjustMemberIntel(career, 'w1', 'clusterScan', -1)).toBe(false);

    for (const preset of ['balanced', 'turf', 'ambush', 'center'] as const) {
      expect(applyIntelPreset(career, 'w1', preset)).toBe(true);
      expect(getUsedIqPoints(m)).toBeLessThanOrEqual(m.iqPointsCap);
      expect(getUsedIqPoints(m)).toBe(m.iqPointsCap);
    }

    career.credits = 1000;
    career.researchPts = 200;
    expect(buyStatCap(career, 'w1')).toBe(true);
    expect(buyIqCap(career, 'w1')).toBe(true);
    expect(buyPromptSlot(career, 'w1')).toBe(true);
    expect(upgradeGear(career, 'w1', 'mouse')).toBe(true);
    expect(m.promptSlots).toBe(2);
    expect(m.gear.mouse).toBe(2);
  });

  it('放置収益は負差分で 0、24時間経過時は上限 8 時間へクランプされる', () => {
    const baseMs = 10_000_000;
    const career = createInitialCareer(baseMs);
    const league0 = LEAGUES[0];
    expect(league0).toBeDefined();
    if (!league0) return;

    const negative = calcIdleCredits(career, baseMs - 60_000);
    expect(negative.credits).toBe(0);
    expect(negative.elapsedSec).toBe(0);

    const oneHour = calcIdleCredits(career, baseMs + 3600 * 1000);
    expect(oneHour.elapsedSec).toBe(3600);
    expect(oneHour.credits).toBe(60 * league0.idleCrPerMin);

    const oneDay = calcIdleCredits(career, baseMs + 24 * 3600 * 1000);
    expect(oneDay.elapsedSec).toBe(PROGRESSION_CONFIG.maxIdleSeconds);
    expect(oneDay.credits).toBe(
      Math.floor(
        (PROGRESSION_CONFIG.maxIdleSeconds / 60) * league0.idleCrPerMin,
      ),
    );
  });

  it('D リーグで 4 勝すると C リーグへ自動昇格し、報酬が付与される', () => {
    const world = new GameWorld(42, 'low', 'small');
    world.applyCareerMutation((c) => {
      c.credits = 5000;
      c.researchPts = 500;
      for (const m of c.members) {
        m.statPointsCap = 24;
        m.stats = { paintPower: 6, mobility: 6, inkEfficiency: 6, combat: 6 };
        m.iqPointsCap = 48;
        m.intel = {
          clusterScan: 7,
          highGroundFocus: 6,
          flankStealth: 6,
          inkDiscipline: 7,
          aimLead: 7,
          retreatSense: 6,
          teamSpread: 5,
          endgameRush: 4,
        };
      }
    });

    const beforeCredits = world.getCareer().credits;
    const summary = world.simulateQuickMatches(6);
    expect(summary.matches).toBe(6);
    expect(summary.wins).toBeGreaterThanOrEqual(4);
    expect(summary.promotedCount).toBeGreaterThanOrEqual(1);
    expect(world.getCareer().leagueIndex).toBeGreaterThanOrEqual(1);
    expect(world.getCareer().credits).toBeGreaterThan(beforeCredits);
  }, 15_000);

  it('SaveDataSchema v5 の正常復元と改ざんデータ（旧v4・不正ショット・上限超過）拒否', () => {
    for (const stageId of ['small', 'bridge', 'maze'] as const) {
      const world = new GameWorld(42, 'high', stageId);
      world.setControlMode('spectate');
      world.setShotPattern('w1', 'lob');
      world.adjustIntel('w1', 'clusterScan', 2);
      world.start();
      world.fastForward(10);

      const save = world.toSaveData(12_345_678);
      expect(save.version).toBe(5);
      expect(parseSaveData(save).ok).toBe(true);

      const restored = new GameWorld(999, 'low', 'large');
      expect(restored.loadSaveData(save).ok).toBe(true);
      const mOrig = world.getMetrics();
      const mRestored = restored.getMetrics();
      expect(mRestored.stageId).toBe(stageId);
      expect(mRestored.whiteCount).toBe(mOrig.whiteCount);
      expect(mRestored.blackCount).toBe(mOrig.blackCount);
      expect(restored.getCareer().members[0].shotPattern).toBe('lob');
    }

    const baseWorld = new GameWorld(42, 'high', 'small');
    baseWorld.setControlMode('spectate');
    baseWorld.start();
    baseWorld.fastForward(10);
    const validSave = baseWorld.toSaveData(12_345_678);

    // 旧バージョン v4 拒否
    expect(parseSaveData({ ...validSave, version: 4 }).ok).toBe(false);
    // stageId と paint 配列長の不整合拒否
    expect(parseSaveData({ ...validSave, stageId: 'large' }).ok).toBe(false);
    // 不正なショットパターン拒否
    const hackedPattern = structuredClone(validSave);
    (hackedPattern.career.members[0] as { shotPattern: string }).shotPattern =
      'laser_cheat';
    expect(parseSaveData(hackedPattern).ok).toBe(false);
    // 能力・IQ 上限超過拒否
    const hackedStatSave = structuredClone(validSave);
    hackedStatSave.career.members[0].stats = {
      paintPower: 10,
      mobility: 10,
      inkEfficiency: 10,
      combat: 10,
    };
    expect(parseSaveData(hackedStatSave).ok).toBe(false);
  });
});

describe('AI 知性・プロンプト勝率差テスト（基礎能力・ギア完全同一）', () => {
  it('高 IQ（48pt＋3枠プロンプト）が低 IQ（0pt・プロンプトなし）に 12 試合で勝率 65% 以上で勝ち越す', () => {
    const sameStats = {
      paintPower: 4,
      mobility: 4,
      inkEfficiency: 4,
      combat: 4,
    };
    const sameGear = { mouse: 3, keyboard: 3, headset: 3, monitor: 3 };

    const highIqPrompts = [
      {
        when: 'hp_low_40' as const,
        action: 'retreat_swim' as const,
        enabled: true,
      },
      {
        when: 'endgame_20s' as const,
        action: 'paint_unpainted' as const,
        enabled: true,
      },
      {
        when: 'center_enemy' as const,
        action: 'take_center' as const,
        enabled: true,
      },
    ];
    const highIntel = {
      clusterScan: 7,
      highGroundFocus: 6,
      flankStealth: 6,
      inkDiscipline: 7,
      aimLead: 7,
      retreatSense: 6,
      teamSpread: 4,
      endgameRush: 5,
    };
    const lowIntel = {
      clusterScan: 0,
      highGroundFocus: 0,
      flankStealth: 0,
      inkDiscipline: 0,
      aimLead: 0,
      retreatSense: 0,
      teamSpread: 0,
      endgameRush: 0,
    };

    const highTeam: readonly [AgentProfile, AgentProfile] = [
      {
        id: 'w1',
        name: 'W-1',
        team: 'white',
        shotPattern: 'standard',
        stats: { ...sameStats },
        intel: { ...highIntel },
        gear: { ...sameGear },
        prompts: highIqPrompts,
      },
      {
        id: 'w2',
        name: 'W-2',
        team: 'white',
        shotPattern: 'standard',
        stats: { ...sameStats },
        intel: { ...highIntel },
        gear: { ...sameGear },
        prompts: highIqPrompts,
      },
    ];

    const lowTeam: readonly [AgentProfile, AgentProfile] = [
      {
        id: 'b1',
        name: 'B-1',
        team: 'black',
        shotPattern: 'standard',
        stats: { ...sameStats },
        intel: { ...lowIntel },
        gear: { ...sameGear },
        prompts: [],
      },
      {
        id: 'b2',
        name: 'B-2',
        team: 'black',
        shotPattern: 'standard',
        stats: { ...sameStats },
        intel: { ...lowIntel },
        gear: { ...sameGear },
        prompts: [],
      },
    ];

    const report = runHeadToHeadBenchmark(
      highTeam,
      lowTeam,
      'small',
      12,
      0,
      501,
    );
    expect(report.matches).toBe(12);
    expect(report.winRate).toBeGreaterThanOrEqual(0.65);
    expect(report.avgWhiteRatio).toBeGreaterThan(report.avgBlackRatio);
  }, 20_000);
});

describe('D〜S リーグ敵強度単調増加と難易度カーブ検証', () => {
  it('各リーグ敵の合計能力・合計IQ・有効プロンプト数が D→S で段階的に上昇する', () => {
    const statSums: number[] = [];
    const iqSums: number[] = [];
    const promptCounts: number[] = [];

    for (let i = 0; i < LEAGUES.length; i++) {
      const [enemy] = buildLeagueEnemyProfiles(i);
      const s = enemy.stats;
      const q = enemy.intel;
      statSums.push(s.paintPower + s.mobility + s.inkEfficiency + s.combat);
      iqSums.push(
        q.clusterScan +
          q.highGroundFocus +
          q.flankStealth +
          q.inkDiscipline +
          q.aimLead +
          q.retreatSense +
          q.teamSpread +
          q.endgameRush,
      );
      promptCounts.push(enemy.prompts.filter((p) => p.enabled).length);
    }

    for (let i = 1; i < LEAGUES.length; i++) {
      expect(statSums[i]).toBeGreaterThan(statSums[i - 1] ?? 0);
      expect(iqSums[i]).toBeGreaterThan(iqSums[i - 1] ?? 0);
      expect(promptCounts[i]).toBeGreaterThanOrEqual(promptCounts[i - 1] ?? 0);
    }
    expect(promptCounts[LEAGUES.length - 1]).toBeGreaterThan(
      promptCounts[0] ?? 0,
    );
  });

  it('初期キャリアは D で 40〜75% の手応えとなり、S は初期で歯が立たず育成チームで勝ち越せる', () => {
    const worldD = new GameWorld(42, 'low', 'small');
    const benchD = worldD.runBenchmark(10);
    expect(benchD.winRate).toBeGreaterThanOrEqual(0.4);
    expect(benchD.winRate).toBeLessThanOrEqual(0.75);

    const worldS = new GameWorld(42, 'low', 'large');
    worldS.applyCareerMutation((c) => {
      c.leagueIndex = 4;
    });
    const benchInitS = worldS.runBenchmark(10);
    expect(benchInitS.winRate).toBeLessThanOrEqual(0.1);
    expect(benchD.winRate).toBeGreaterThan(benchInitS.winRate);

    worldS.applyCareerMutation((c) => {
      c.members[0].shotPattern = 'sniper';
      c.members[1].shotPattern = 'lob';
      for (const m of c.members) {
        m.statPointsCap = 40;
        m.stats = {
          paintPower: 10,
          mobility: 10,
          inkEfficiency: 10,
          combat: 10,
        };
        m.gear = { mouse: 10, keyboard: 10, headset: 10, monitor: 10 };
        m.iqPointsCap = 80;
        m.intel = {
          clusterScan: 10,
          highGroundFocus: 10,
          flankStealth: 10,
          inkDiscipline: 10,
          aimLead: 10,
          retreatSense: 10,
          teamSpread: 10,
          endgameRush: 10,
        };
        m.promptSlots = 3;
        m.prompts = [
          { when: 'hp_low_40', action: 'retreat_swim', enabled: true },
          { when: 'endgame_20s', action: 'paint_unpainted', enabled: true },
          { when: 'center_enemy', action: 'take_center', enabled: true },
        ];
      }
    });
    const benchTrainedS = worldS.runBenchmark(10);
    expect(benchTrainedS.winRate).toBeGreaterThanOrEqual(0.6);
  }, 45_000);
});

describe('GameWorld 陣取りステージの決定論・早送り整合性・バランス検証', () => {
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

  it('試合中にショット・能力・知性を変更すると稼働中ユニットへ即座に反映される', () => {
    const world = new GameWorld(42, 'low', 'small');
    world.setControlMode('spectate');
    world.start();
    world.fastForward(2);

    const changedShot = world.setShotPattern('w1', 'spread');
    expect(changedShot).toBe(true);
    const changedStat = world.adjustStat('w1', 'mobility', 2);
    expect(changedStat).toBe(true);
    const changedIntel = world.applyPreset('w2', 'ambush');
    expect(changedIntel).toBe(true);

    world.fastForward(4);
    const recentFx = world.getRecentFxEvents(0);
    const w1Shots = recentFx.filter(
      (e) => e.kind === 'shot' && e.team === 'white',
    );
    expect(w1Shots.some((e) => e.pattern === 'spread')).toBe(true);
  });

  it('迷路レースは迂回コース（最短歩数20+）で到達率100%かつ 6 秒以上の駆け引きで決着する', () => {
    const world = new GameWorld(42, 'low', 'maze');
    const arena = world.getArena();
    expect(arena.reachability.flatCutCount).toBe(0);
    expect(arena.reachability.reachableRatio).toBe(1);
    const spawn = arena.spawns.white[0];
    expect(spawn).toBeDefined();
    if (spawn && arena.goalDistanceMap) {
      const startSteps =
        arena.goalDistanceMap[spawn.z * arena.width + spawn.x] ?? -1;
      expect(startSteps).toBeGreaterThanOrEqual(20);
    }

    world.setControlMode('spectate');
    world.start();
    world.fastForward(STAGE_PRESETS.maze.durationSec);
    const metrics = world.getMetrics();
    expect(metrics.sceneState).toBe('gameover');
    expect(metrics.elapsedSec).toBeGreaterThanOrEqual(6);
    expect(['maze_goal', 'maze_distance']).toContain(
      metrics.matchResult?.clearReason,
    );
  });

  it('全5種ショットパターン（standard/spread/burst/sniper/lob）それぞれで正常完走しバランスが機能する', () => {
    const patterns = ['standard', 'spread', 'burst', 'sniper', 'lob'] as const;
    for (const pattern of patterns) {
      const world = new GameWorld(42, 'low', 'small');
      world.setShotPattern('w1', pattern);
      world.setShotPattern('w2', pattern);
      world.setControlMode('spectate');
      world.start();
      world.fastForward(STAGE_PRESETS.small.durationSec);

      const m = world.getMetrics();
      expect(m.sceneState).toBe('gameover');
      expect(m.whiteRatio).toBeGreaterThan(0.2);
      expect(m.blackRatio).toBeGreaterThan(0.15);
    }
  });
});
