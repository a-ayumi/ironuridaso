import { describe, expect, it } from 'vitest';
import { SoundEngine } from '../src/audio/soundEngine';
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
  adjustMemberParam,
  applyParamPreset,
  buildLeagueEnemyProfiles,
  buyPointsCap,
  buyPromptSlot,
  calcIdleCredits,
  createInitialCareer,
  getUsedParamPoints,
  LEAGUES,
  PARAM_KEYS,
  resetMemberParams,
  setMemberShotPattern,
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
      const allyPattern = pattern === 'standard' ? 'sniper' : 'standard';
      expect(world.setShotPattern('w2', allyPattern)).toBe(true);
      world.resetMatch(42, 'small');
      world.setControlMode('manual');
      world.start();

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
    normalWorld.applyCareerMutation((c) => {
      c.members[0].pointsCap = 24;
      c.members[1].pointsCap = 24;
      for (const m of c.members) {
        m.params = {
          paint: 4,
          aim: 4,
          mobility: 6,
          ink: 4,
          tactics: 4,
          teamwork: 2,
        };
      }
    });
    normalWorld.resetMatch(42, 'maze');
    normalWorld.setControlMode('spectate');
    normalWorld.start();
    for (let i = 0; i < 90 * 30; i++) {
      normalWorld.update(1 / 30);
      if (normalWorld.getMetrics().sceneState === 'gameover') break;
    }

    const fastWorld = new GameWorld(42, 'low', 'maze');
    fastWorld.applyCareerMutation((c) => {
      c.members[0].pointsCap = 24;
      c.members[1].pointsCap = 24;
      for (const m of c.members) {
        m.params = {
          paint: 4,
          aim: 4,
          mobility: 6,
          ink: 4,
          tactics: 4,
          teamwork: 2,
        };
      }
    });
    fastWorld.resetMatch(42, 'maze');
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

describe('一本化六角形パラメータ・CR強化・放置収益・SaveSchema v7', () => {
  it('6パラメータ +/-・リセット・4プリセット・上限拡張・2枠目プロンプト解放・救済資金が動作する', () => {
    const career = createInitialCareer(1_000_000);
    const m = career.members[0];

    expect(setMemberShotPattern(career, 'w1', 'sniper')).toBe(true);
    expect(m.shotPattern).toBe('sniper');

    expect(resetMemberParams(career, 'w1')).toBe(true);
    expect(getUsedParamPoints(m)).toBe(0);
    expect(adjustMemberParam(career, 'w1', 'paint', -1)).toBe(false);

    while (adjustMemberParam(career, 'w1', 'paint', 1)) {
      // 上限まで割り振り
    }
    expect(getUsedParamPoints(m)).toBe(m.pointsCap);
    expect(adjustMemberParam(career, 'w1', 'mobility', 1)).toBe(false);

    for (const preset of ['balanced', 'turf', 'rush', 'sniper'] as const) {
      expect(applyParamPreset(career, 'w1', preset)).toBe(true);
      expect(getUsedParamPoints(m)).toBeLessThanOrEqual(m.pointsCap);
      expect(getUsedParamPoints(m)).toBe(m.pointsCap);
    }

    career.credits = 1000;
    const beforeCap = m.pointsCap;
    expect(buyPointsCap(career, 'w1')).toBe(true);
    expect(m.pointsCap).toBe(beforeCap + PROGRESSION_CONFIG.pointsCapStep);
    expect(buyPromptSlot(career, 'w1')).toBe(true);
    expect(m.promptSlots).toBe(2);

    // 破産救済は 30 CR 未満のみ有効
    const world = new GameWorld(42, 'low', 'small');
    expect(world.claimBailoutCredits()).toBe(0);
    world.applyCareerMutation((c) => {
      c.credits = 15;
    });
    expect(world.claimBailoutCredits()).toBe(PROGRESSION_CONFIG.bailoutCredits);
    expect(world.getCareer().credits).toBe(
      15 + PROGRESSION_CONFIG.bailoutCredits,
    );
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

  it('D リーグで 4 勝すると C リーグへ自動昇格し、獲得したCRと勝利数が正しく記録される', () => {
    const world = new GameWorld(42, 'low', 'small');
    world.applyCareerMutation((c) => {
      c.credits = 5000;
      for (const m of c.members) {
        m.pointsCap = 24;
        m.params = {
          paint: 5,
          aim: 4,
          mobility: 4,
          ink: 4,
          tactics: 4,
          teamwork: 3,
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

  it('SaveDataSchema v7 の正常復元と改ざんデータ（旧v6・パラメータ上限超過・賭場勝利数不整合）拒否', () => {
    for (const stageId of ['small', 'bridge', 'maze'] as const) {
      const world = new GameWorld(42, 'high', stageId);
      world.setControlMode('spectate');
      world.setShotPattern('w1', 'lob');
      world.adjustParam('w1', 'paint', 1);
      world.start();
      world.fastForward(10);

      const save = world.toSaveData(12_345_678);
      expect(save.version).toBe(7);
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

    // 旧バージョン v6 拒否
    expect(parseSaveData({ ...validSave, version: 6 }).ok).toBe(false);
    // stageId と paint 配列長の不整合拒否
    expect(parseSaveData({ ...validSave, stageId: 'large' }).ok).toBe(false);
    // 不正なショットパターン拒否
    const hackedPattern = structuredClone(validSave);
    (hackedPattern.career.members[0] as { shotPattern: string }).shotPattern =
      'laser_cheat';
    expect(parseSaveData(hackedPattern).ok).toBe(false);
    // 六角形ポイント上限超過拒否
    const hackedCapSave = structuredClone(validSave);
    hackedCapSave.career.members[0].params = {
      paint: 10,
      aim: 10,
      mobility: 10,
      ink: 10,
      tactics: 10,
      teamwork: 10,
    };
    expect(parseSaveData(hackedCapSave).ok).toBe(false);
    // AI賭場勝利数 > 試合数 拒否
    const hackedArenaSave = structuredClone(validSave);
    hackedArenaSave.career.arenaMatches = 1;
    hackedArenaSave.career.arenaWins = 5;
    expect(parseSaveData(hackedArenaSave).ok).toBe(false);
  });
});

describe('へぼ AI（0〜1pt）vs 熟練 AI（各8pt＋作戦）勝率差検証', () => {
  it('育成後 AI がへぼ初期 AI に 12 試合で勝率 75% 以上で圧勝する', () => {
    const skilledParams = {
      paint: 8,
      aim: 8,
      mobility: 8,
      ink: 8,
      tactics: 8,
      teamwork: 8,
    };
    const clumsyParams = {
      paint: 1,
      aim: 0,
      mobility: 1,
      ink: 0,
      tactics: 1,
      teamwork: 0,
    };

    const skilledPrompts = [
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
    ];

    const highTeam: readonly [AgentProfile, AgentProfile] = [
      {
        id: 'w1',
        name: 'W-1',
        team: 'white',
        shotPattern: 'standard',
        params: { ...skilledParams },
        prompts: skilledPrompts,
      },
      {
        id: 'w2',
        name: 'W-2',
        team: 'white',
        shotPattern: 'standard',
        params: { ...skilledParams },
        prompts: skilledPrompts,
      },
    ];

    const clumsyTeam: readonly [AgentProfile, AgentProfile] = [
      {
        id: 'b1',
        name: 'B-1',
        team: 'black',
        shotPattern: 'standard',
        params: { ...clumsyParams },
        prompts: [],
      },
      {
        id: 'b2',
        name: 'B-2',
        team: 'black',
        shotPattern: 'standard',
        params: { ...clumsyParams },
        prompts: [],
      },
    ];

    const report = runHeadToHeadBenchmark(
      highTeam,
      clumsyTeam,
      'small',
      12,
      501,
    );
    expect(report.matches).toBe(12);
    expect(report.winRate).toBeGreaterThanOrEqual(0.75);
    expect(report.avgWhiteRatio).toBeGreaterThan(report.avgBlackRatio);
  }, 20_000);
});

describe('D〜S リーグ敵強度単調増加と難易度カーブ検証', () => {
  it('各リーグ敵の六角形合計と有効作戦数が D→S で段階的に上昇する', () => {
    const paramSums: number[] = [];
    const promptCounts: number[] = [];

    for (let i = 0; i < LEAGUES.length; i++) {
      const [enemy] = buildLeagueEnemyProfiles(i);
      const sum = PARAM_KEYS.reduce((acc, k) => acc + enemy.params[k], 0);
      paramSums.push(sum);
      promptCounts.push(enemy.prompts.filter((p) => p.enabled).length);
    }

    for (let i = 1; i < LEAGUES.length; i++) {
      expect(paramSums[i]).toBeGreaterThan(paramSums[i - 1] ?? 0);
      expect(promptCounts[i]).toBeGreaterThanOrEqual(promptCounts[i - 1] ?? 0);
    }
    expect(promptCounts[LEAGUES.length - 1]).toBeGreaterThan(
      promptCounts[0] ?? 0,
    );
  });

  it('初期へぼキャリアは D で互角勝負となり、S は初期で歯が立たずフル育成チームで勝ち越せる', () => {
    const worldD = new GameWorld(42, 'low', 'small');
    const benchD = worldD.runBenchmark(10);
    expect(benchD.winRate).toBeGreaterThanOrEqual(0.3);
    expect(benchD.winRate).toBeLessThanOrEqual(0.8);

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
        m.pointsCap = 60;
        m.params = {
          paint: 10,
          aim: 10,
          mobility: 10,
          ink: 10,
          tactics: 10,
          teamwork: 10,
        };
        m.promptSlots = 2;
        m.prompts = [
          { when: 'hp_low_40', action: 'retreat_swim', enabled: true },
          { when: 'center_enemy', action: 'take_center', enabled: true },
        ];
      }
    });
    const benchTrainedS = worldS.runBenchmark(10);
    expect(benchTrainedS.winRate).toBeGreaterThanOrEqual(0.6);
  }, 45_000);
});

describe('AI 観戦オッズ賭場（generateArenaCard / startArenaBetMatch）精算検証', () => {
  it('カード生成でオッズが 1.15〜4.4 に収まり、的中時払戻・不的中時没収が正しく精算される', () => {
    const world = new GameWorld(42, 'low', 'small');
    const card = world.generateArenaCard(1);
    expect(card.whiteOdds).toBeGreaterThanOrEqual(1.15);
    expect(card.whiteOdds).toBeLessThanOrEqual(4.4);
    expect(card.blackOdds).toBeGreaterThanOrEqual(1.15);
    expect(card.blackOdds).toBeLessThanOrEqual(4.4);

    const startCr = world.getCareer().credits;
    const stake = 40;
    const started = world.startArenaBetMatch(card, 'white', stake);
    expect(started).toBe(true);
    expect(world.getCareer().credits).toBe(startCr - stake);

    world.fastForward(STAGE_PRESETS[card.stageId].durationSec);
    const m = world.getMetrics();
    expect(m.sceneState).toBe('gameover');
    expect(m.matchResult?.matchKind).toBe('arena');
    expect(m.matchKind).toBe('free');
    expect(m.activeBet).toBeNull();

    const afterCr = world.getCareer().credits;
    const result = m.matchResult;
    if (result?.betOutcome === 'win') {
      expect(afterCr).toBe(startCr + result.betNetCredits);
      expect(result.rewardCredits).toBeGreaterThan(stake);
    } else if (result?.betOutcome === 'refund') {
      expect(afterCr).toBe(startCr);
    } else {
      expect(afterCr).toBe(startCr - stake);
    }
    expect(world.getCareer().arenaMatches).toBe(1);
  });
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

    it(`${stageId} ステージで複数シードの AI 観戦フル試合が完走し、両チーム塗り率 12% 超で決着する`, () => {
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
        expect(metrics.whiteRatio).toBeGreaterThan(0.12);
        expect(metrics.blackRatio).toBeGreaterThan(0.12);
        expect(Number.isFinite(metrics.playerUnit.x)).toBe(true);
        expect(Number.isFinite(metrics.playerUnit.z)).toBe(true);
        expect(world.getCommentary().length).toBeGreaterThanOrEqual(3);
      }
    });
  }

  it('試合中にショット・六角形パラメータを変更すると稼働中ユニットへ即座に反映される', () => {
    const world = new GameWorld(42, 'low', 'small');
    world.setControlMode('spectate');
    world.start();
    world.fastForward(2);

    expect(world.setShotPattern('w1', 'spread')).toBe(true);
    expect(world.adjustParam('w1', 'mobility', 2)).toBe(true);
    expect(world.applyPreset('w2', 'rush')).toBe(true);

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
      expect(m.whiteRatio).toBeGreaterThan(0.12);
      expect(m.blackRatio).toBeGreaterThan(0.12);
    }
  });
});

describe('SoundEngine 非ブラウザ安全動作とリーグ連戦整合性', () => {
  it('Node 環境でも SoundEngine の全操作が例外を出さず安全に無音処理される', () => {
    const sound = new SoundEngine();
    expect(sound.isEnabled()).toBe(true);
    expect(() => sound.unlock()).not.toThrow();
    expect(() => sound.playUiConfirm()).not.toThrow();
    expect(() => sound.playStepTick(true)).not.toThrow();
    expect(() => sound.playStepTick(false)).not.toThrow();
    expect(() => sound.playUpgradeChime()).not.toThrow();
    expect(() =>
      sound.playEvents([
        {
          id: 1,
          kind: 'shot',
          pattern: 'standard',
          x: 1,
          y: 0,
          z: 1,
          timeSec: 0,
        },
      ]),
    ).not.toThrow();
    sound.setEnabled(false);
    expect(sound.isEnabled()).toBe(false);
    expect(() => sound.playUiConfirm()).not.toThrow();
    expect(() =>
      sound.playEvents([
        {
          id: 2,
          kind: 'empty_shot',
          team: 'white',
          x: 1,
          y: 0.5,
          z: 1,
          timeSec: 0,
        },
      ]),
    ).not.toThrow();
  });

  it('手動モードでインク不足時に発射入力すると empty_shot のみ一定間隔で発行される', () => {
    const world = new GameWorld(42, 'low', 'small');
    world.setControlMode('manual');
    world.start();
    const emptySave = world.toSaveData(1000);
    if (emptySave.units[0]) {
      emptySave.units[0].ink = 0;
    }
    expect(world.loadSaveData(emptySave).ok).toBe(true);

    world.setPlayerInput({
      moveX: 0,
      moveZ: 0,
      aimX: 8,
      aimZ: 8,
      fire: true,
      swim: false,
    });
    world.update(1 / 30);
    const fx = world.getRecentFxEvents(0);
    const playerEmpty = fx.filter((e) => e.kind === 'empty_shot');
    expect(playerEmpty.length).toBe(1);
  });

  it('リーグ戦決着後に startLeagueMatch で連戦しても league 区分と勝利数・CR が積み上がる', () => {
    const world = new GameWorld(42, 'low', 'small');
    world.applyCareerMutation((c) => {
      for (const m of c.members) {
        m.pointsCap = 24;
        m.params = {
          paint: 5,
          aim: 4,
          mobility: 4,
          ink: 4,
          tactics: 4,
          teamwork: 3,
        };
      }
    });

    world.startLeagueMatch('spectate', 101);
    world.fastForward(STAGE_PRESETS.small.durationSec + 2);
    const first = world.getMetrics();
    expect(first.sceneState).toBe('gameover');
    expect(first.matchKind).toBe('league');
    expect(world.getCareer().totalMatches).toBe(1);

    const creditsAfterFirst = first.credits;
    world.startLeagueMatch('spectate', 102);
    expect(world.getMetrics().matchKind).toBe('league');
    world.fastForward(STAGE_PRESETS.small.durationSec + 2);
    const second = world.getMetrics();
    expect(second.sceneState).toBe('gameover');
    expect(second.matchKind).toBe('league');
    expect(world.getCareer().totalMatches).toBe(2);
    expect(second.credits).toBeGreaterThanOrEqual(creditsAfterFirst);
  });
});
