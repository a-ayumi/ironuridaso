'use strict';

const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('./lib/server.cjs');

const CHECK_CASES = [
  { stage: 'small', seed: 42, durationSec: 60, grid: 16, mode: 'turf' },
  { stage: 'bridge', seed: 42, durationSec: 75, grid: 18, mode: 'turf' },
  { stage: 'islands', seed: 42, durationSec: 75, grid: 20, mode: 'turf' },
  { stage: 'large', seed: 42, durationSec: 90, grid: 24, mode: 'turf' },
  { stage: 'maze', seed: 42, durationSec: 90, grid: 20, mode: 'maze' },
];

async function main() {
  const distDir = process.argv[2] || '.tmp/verify-dist';
  const srv = await startStaticServer(distDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const page = await browser.newPage({
      viewport: { width: 640, height: 480 },
    });
    const errors = attachErrorCollector(page);

    await page.goto(
      `http://127.0.0.1:${srv.port}/?seed=42&autostart=1&mode=spectate&stage=small`,
    );
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });

    const failures = [];

    for (const item of CHECK_CASES) {
      const metrics = await page.evaluate(({ stage, seed, durationSec }) => {
        const g = window.__game;
        g.setRenderEnabled(false);
        g.setStage(stage);
        g.seed(seed);
        g.setControlMode('spectate');
        g.start();
        g.fastForward(durationSec + 1);
        return g.state();
      }, item);

      console.log(
        `[verify:smoke] stage=${metrics.stageId}(${metrics.gridWidth}x${metrics.gridHeight}/${metrics.matchDurationSec}s) seed=${metrics.seed} scene=${metrics.sceneState} elapsed=${metrics.elapsedSec}s white=${(metrics.whiteRatio * 100).toFixed(1)}% black=${(metrics.blackRatio * 100).toFixed(1)}% winner=${metrics.matchResult ? metrics.matchResult.winner : 'null'} KOs=${metrics.totalKOs} reach=${metrics.reachableRatio} flatCut=${metrics.flatCutCount}`,
      );

      const tag = `[${item.stage}/seed=${item.seed}]`;
      if (metrics.stageId !== item.stage) {
        failures.push(`${tag} stageId 不一致: ${metrics.stageId}`);
      }
      if (metrics.gridWidth !== item.grid || metrics.gridHeight !== item.grid) {
        failures.push(
          `${tag} グリッドサイズ不一致: ${metrics.gridWidth}x${metrics.gridHeight}`,
        );
      }
      if (metrics.matchDurationSec !== item.durationSec) {
        failures.push(
          `${tag} 試合時間不一致: ${metrics.matchDurationSec} !== ${item.durationSec}`,
        );
      }
      if (metrics.flatCutCount !== 0) {
        failures.push(
          `${tag} flatCutCount が 0 ではありません: ${metrics.flatCutCount}`,
        );
      }
      if (metrics.reachableRatio !== 1) {
        failures.push(
          `${tag} 到達率が 100% ではありません: ${metrics.reachableRatio}`,
        );
      }
      if (metrics.sceneState !== 'gameover') {
        failures.push(
          `${tag} sceneState が gameover ではありません: ${metrics.sceneState}`,
        );
      }
      if (metrics.matchResult === null) {
        failures.push(`${tag} matchResult が null です`);
      }
      if (item.mode === 'turf') {
        if (metrics.whiteRatio <= 0.15) {
          failures.push(
            `${tag} whiteRatio が 0.15 以下です: ${metrics.whiteRatio}`,
          );
        }
        if (metrics.blackRatio <= 0.15) {
          failures.push(
            `${tag} blackRatio が 0.15 以下です: ${metrics.blackRatio}`,
          );
        }
      } else {
        if (
          metrics.matchResult &&
          metrics.matchResult.clearReason !== 'maze_goal' &&
          metrics.matchResult.clearReason !== 'maze_distance'
        ) {
          failures.push(
            `${tag} 迷路レースの clearReason が不正です: ${metrics.matchResult.clearReason}`,
          );
        }
      }
    }

    // Stage C: ブラウザ内 benchmark(10) と quickMatch(2) によるキャリア報酬増加検証
    const stageCCheck = await page.evaluate(() => {
      const g = window.__game;
      g.setRenderEnabled(false);
      const before = g.career();
      const bench = g.benchmark(10);
      const quick = g.quickMatch(2);
      const after = g.career();
      return { before, bench, quick, after };
    });

    console.log(
      `[verify:smoke] benchmark(10): league=${stageCCheck.bench.leagueName} wins=${stageCCheck.bench.wins}/${stageCCheck.bench.matches} winRate=${(stageCCheck.bench.winRate * 100).toFixed(0)}% avgWhite=${(stageCCheck.bench.avgWhiteRatio * 100).toFixed(1)}% avgBlack=${(stageCCheck.bench.avgBlackRatio * 100).toFixed(1)}%`,
    );
    console.log(
      `[verify:smoke] quickMatch(2): wins=${stageCCheck.quick.wins}/${stageCCheck.quick.matches} +CR=${stageCCheck.quick.totalCreditsEarned} +PT=${stageCCheck.quick.totalResearchEarned} credits=${stageCCheck.before.credits}->${stageCCheck.after.credits} researchPts=${stageCCheck.before.researchPts}->${stageCCheck.after.researchPts}`,
    );

    if (stageCCheck.bench.matches !== 10) {
      failures.push(
        `benchmark(10) の試合数が 10 ではありません: ${stageCCheck.bench.matches}`,
      );
    }
    if (
      stageCCheck.bench.avgWhiteRatio <= 0 ||
      stageCCheck.bench.avgBlackRatio <= 0
    ) {
      failures.push('benchmark(10) の平均塗り率が 0 以下です');
    }
    if (stageCCheck.quick.matches !== 2) {
      failures.push(
        `quickMatch(2) の試合数が 2 ではありません: ${stageCCheck.quick.matches}`,
      );
    }
    if (stageCCheck.after.credits <= stageCCheck.before.credits) {
      failures.push(
        `quickMatch(2) 後に credits が増加していません (${stageCCheck.before.credits} -> ${stageCCheck.after.credits})`,
      );
    }
    if (stageCCheck.after.researchPts <= stageCCheck.before.researchPts) {
      failures.push(
        `quickMatch(2) 後に researchPts が増加していません (${stageCCheck.before.researchPts} -> ${stageCCheck.after.researchPts})`,
      );
    }
    if (
      stageCCheck.after.totalMatches !==
      stageCCheck.before.totalMatches + 2
    ) {
      failures.push(
        `quickMatch(2) 後の totalMatches 増分が +2 ではありません (${stageCCheck.before.totalMatches} -> ${stageCCheck.after.totalMatches})`,
      );
    }

    if (errors.length > 0) {
      failures.push(`ブラウザエラー検出: ${errors.join('; ')}`);
    }

    if (failures.length > 0) {
      console.error('[verify:smoke] 検証失敗:');
      for (const f of failures) console.error('  -', f);
      process.exitCode = 1;
    } else {
      console.log(
        '[verify:smoke] 成功: 全5ステージ(迷路レース含む)完走・到達率 100%・benchmark(10)・quickMatch(2) 確認完了',
      );
    }
  } finally {
    await browser.close();
    await srv.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
