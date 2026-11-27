'use strict';

const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('./lib/server.cjs');

async function waitFrames(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      }),
  );
}

async function main() {
  const distDir = process.argv[2] || '.tmp/verify-dist';
  const srv = await startStaticServer(distDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    const errors = attachErrorCollector(page);
    const failures = [];

    await page.goto(
      `http://127.0.0.1:${srv.port}/?seed=42&autostart=1&mode=spectate&stage=large`,
    );
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });
    await waitFrames(page);

    const combos = [
      {
        stage: 'large',
        mode: 'spectate',
        quality: 'high',
        speed: 1,
        cam: 'overview',
      },
      { stage: 'large', mode: 'manual', quality: 'high', speed: 2, cam: 'tps' },
      { stage: 'large', mode: 'manual', quality: 'low', speed: 4, cam: 'tps' },
      {
        stage: 'small',
        mode: 'spectate',
        quality: 'low',
        speed: 2,
        cam: 'overview',
      },
      {
        stage: 'bridge',
        mode: 'spectate',
        quality: 'high',
        speed: 1,
        cam: 'overview',
      },
      {
        stage: 'islands',
        mode: 'manual',
        quality: 'high',
        speed: 1,
        cam: 'tps',
      },
      {
        stage: 'maze',
        mode: 'manual',
        quality: 'high',
        speed: 1,
        cam: 'tps',
      },
      {
        stage: 'maze',
        mode: 'spectate',
        quality: 'low',
        speed: 2,
        cam: 'overview',
      },
    ];

    for (const c of combos) {
      const snap = await page.evaluate(({ stage, mode, quality, speed }) => {
        const g = window.__game;
        g.setStage(stage);
        g.setControlMode(mode);
        g.setQuality(quality);
        g.setSimSpeed(speed);
        g.setSoundEnabled(true);
        g.setShotPattern('w1', 'spread');
        g.setShotPattern('w2', 'lob');
        g.setQuickDockOpen(mode === 'spectate');
        g.start();
        g.step(1 / 30);
        return {
          state: g.state(),
          cameraMode: g.getCameraMode(),
        };
      }, c);
      await waitFrames(page);

      if (snap.state.stageId !== c.stage) {
        failures.push(
          `stage 切替不一致: expected=${c.stage}, actual=${snap.state.stageId}`,
        );
      }
      if (snap.cameraMode !== c.cam) {
        failures.push(
          `cameraMode 不一致 (${c.stage}/${c.mode}): expected=${c.cam}, actual=${snap.cameraMode}`,
        );
      }
    }

    // 管理パネル 3 タブ開閉 + AI賭場カード + 10 試合ベンチマーク
    for (const tab of ['league', 'arena', 'roster']) {
      await page.evaluate((t) => {
        window.__game.openManager(t);
      }, tab);
      await waitFrames(page);
    }

    const arenaCheck = await page.evaluate(() => window.__game.getArenaCard(1));
    if (!arenaCheck?.cardId) {
      failures.push('AI賭場カード生成に失敗しました');
    }

    const bench = await page.evaluate(() => window.__game.benchmark(10));
    await waitFrames(page);
    if (bench?.matches !== 10) {
      failures.push(
        `10 試合ベンチマーク結果が不正です: ${JSON.stringify(bench)}`,
      );
    }

    await page.evaluate(() => {
      window.__game.closeManager();
    });
    await waitFrames(page);

    if (errors.length > 0) {
      failures.push(
        `ブラウザ/WebGLエラー ${errors.length} 件: ${errors.join('; ')}`,
      );
    }

    if (failures.length > 0) {
      console.error('[verify:errors] 検証失敗:');
      for (const f of failures) console.error('  -', f);
      process.exitCode = 1;
    } else {
      console.log(
        `[verify:errors] コンソール・WebGL エラー 0 件を確認しました (全切替 + 管理パネル3タブ + 10試合ベンチマーク winRate=${(bench.winRate * 100).toFixed(0)}%)`,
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
