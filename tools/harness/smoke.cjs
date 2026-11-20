'use strict';

const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('./lib/server.cjs');

async function main() {
  const distDir = process.argv[2] || '.tmp/verify-dist';
  const secs = Number(process.argv[3] || 120);
  const srv = await startStaticServer(distDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const page = await browser.newPage({
      viewport: { width: 640, height: 480 },
    });
    const errors = attachErrorCollector(page);

    await page.goto(`http://127.0.0.1:${srv.port}/?seed=42&autostart=1`);
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });

    const metrics = await page.evaluate((targetSecs) => {
      const g = window.__game;
      g.setRenderEnabled(false);
      g.fastForward(targetSecs);
      return g.state();
    }, secs);

    console.log('[verify:smoke] metrics:', JSON.stringify(metrics));

    const failures = [];
    if (errors.length > 0) {
      failures.push(`ブラウザエラー ${errors.length} 件: ${errors.join('; ')}`);
    }
    if (metrics.flatCutCount !== 0) {
      failures.push(
        `到達不能な平地セル(flatCutCount)が 0 ではありません: ${metrics.flatCutCount}`,
      );
    }
    if (metrics.reachableRatio !== 1) {
      failures.push(`到達率が 100% ではありません: ${metrics.reachableRatio}`);
    }
    if (metrics.collected <= 0) {
      failures.push(`アイテム収集数が 0 です: ${metrics.collected}`);
    }
    if (metrics.elapsedSec < secs - 0.1) {
      failures.push(
        `経過時間が不足しています: ${metrics.elapsedSec} < ${secs}`,
      );
    }

    if (failures.length > 0) {
      console.error('[verify:smoke] 検証失敗:');
      for (const f of failures) console.error('  -', f);
      process.exitCode = 1;
    } else {
      console.log(
        `[verify:smoke] 成功: ${secs}秒早送りで収集=${metrics.collected}, 到達率=${metrics.reachableRatio * 100}%, flatCut=${metrics.flatCutCount}`,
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
