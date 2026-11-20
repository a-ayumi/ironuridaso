'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('./lib/server.cjs');

async function captureViewport(browser, port, outFile, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = attachErrorCollector(page);
  await page.goto(`http://127.0.0.1:${port}/?seed=42&autostart=1`);
  await page.waitForFunction(() => Boolean(window.__game), null, {
    timeout: 30000,
  });

  await page.evaluate(() => {
    window.__game.fastForward(5);
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
  });

  await page.screenshot({ path: outFile });
  await page.close();
  return errors;
}

async function main() {
  const distDir = process.argv[2] || '.tmp/verify-dist';
  const outDir = process.argv[3] || '.tmp/captures';
  const baseName = process.argv[4] || 'baseline';

  fs.mkdirSync(outDir, { recursive: true });
  const srv = await startStaticServer(distDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const pcPath = path.join(outDir, `${baseName}-pc.png`);
    const mobilePath = path.join(outDir, `${baseName}-mobile.png`);

    const pcErrors = await captureViewport(
      browser,
      srv.port,
      pcPath,
      1280,
      800,
    );
    const mobileErrors = await captureViewport(
      browser,
      srv.port,
      mobilePath,
      390,
      844,
    );

    const allErrors = [...pcErrors, ...mobileErrors];
    if (allErrors.length > 0) {
      console.error('[verify:capture] 撮影中にエラーを検出しました:');
      for (const e of allErrors) console.error('  -', e);
      process.exitCode = 1;
    } else {
      console.log(`[verify:capture] 保存完了: ${pcPath}, ${mobilePath}`);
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
