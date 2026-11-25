'use strict';

const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('./lib/server.cjs');

const CHECK_CASES = [
  { stage: 'small', seed: 42, durationSec: 60, grid: 16 },
  { stage: 'large', seed: 42, durationSec: 90, grid: 24 },
  { stage: 'large', seed: 77, durationSec: 90, grid: 24 },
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
    if (errors.length > 0) {
      failures.push(`ブラウザエラー ${errors.length} 件: ${errors.join('; ')}`);
    }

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
        '[verify:smoke] 成功: small(16x16/60s) と large(24x24/90s) の全ケースで完走・到達率 100%・塗り率バランス正常',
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
