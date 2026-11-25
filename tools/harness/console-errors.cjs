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
      viewport: { width: 640, height: 480 },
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
      { stage: 'large', mode: 'spectate', quality: 'high', cam: 'overview' },
      { stage: 'large', mode: 'manual', quality: 'high', cam: 'tps' },
      { stage: 'large', mode: 'manual', quality: 'low', cam: 'tps' },
      { stage: 'small', mode: 'manual', quality: 'low', cam: 'tps' },
      { stage: 'small', mode: 'spectate', quality: 'low', cam: 'overview' },
      { stage: 'small', mode: 'spectate', quality: 'high', cam: 'overview' },
      { stage: 'large', mode: 'spectate', quality: 'high', cam: 'overview' },
    ];

    for (const c of combos) {
      const snap = await page.evaluate(({ stage, mode, quality }) => {
        const g = window.__game;
        g.setStage(stage);
        g.setControlMode(mode);
        g.setQuality(quality);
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
        '[verify:errors] コンソール・WebGL エラー 0 件を確認しました (small/large, manual/spectate, high/low 全切替 + カメラ切替一致)',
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
