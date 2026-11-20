'use strict';

const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('./lib/server.cjs');

async function main() {
  const distDir = process.argv[2] || '.tmp/verify-dist';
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

    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );

    // 品質 Low / High 切替時にもシェーダーや WebGL エラーが出ないことを検査
    await page.evaluate(() => {
      window.__game.setQuality('low');
    });
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );

    await page.evaluate(() => {
      window.__game.setQuality('high');
    });
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        }),
    );

    if (errors.length > 0) {
      console.error('[verify:errors] エラーを検出しました:');
      for (const e of errors) console.error('  -', e);
      process.exitCode = 1;
    } else {
      console.log(
        '[verify:errors] コンソール・WebGL エラー 0 件を確認しました',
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
