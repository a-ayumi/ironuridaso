'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('./lib/server.cjs');

async function captureShot(browser, port, spec) {
  const page = await browser.newPage({
    viewport: { width: spec.width, height: spec.height },
  });
  const errors = attachErrorCollector(page);
  await page.goto(`http://127.0.0.1:${port}/${spec.query}`);
  await page.waitForFunction(() => Boolean(window.__game), null, {
    timeout: 30000,
  });

  const info = await page.evaluate((ffSecs) => {
    window.__game.fastForward(ffSecs);
    return new Promise((resolve) => {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          resolve({
            cameraMode: window.__game.getCameraMode(),
            state: window.__game.state(),
          });
        }),
      );
    });
  }, spec.ffSecs);

  if (info.cameraMode !== spec.expectedCamera) {
    errors.push(
      `cameraMode 不一致 (${spec.outFile}): expected=${spec.expectedCamera}, actual=${info.cameraMode}`,
    );
  }

  await page.screenshot({ path: spec.outFile });
  await page.close();
  return errors;
}

async function main() {
  const distDir = process.argv[2] || '.tmp/verify-dist';
  const outDir = process.argv[3] || '.tmp/captures';
  const rawBaseName = process.argv[4];
  const prefix =
    !rawBaseName || rawBaseName === 'baseline' ? 'stage-b2' : rawBaseName;

  fs.mkdirSync(outDir, { recursive: true });
  const srv = await startStaticServer(distDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const shots = [
      {
        query: '?seed=42&autostart=1&mode=manual&stage=large',
        ffSecs: 15,
        width: 1280,
        height: 800,
        expectedCamera: 'tps',
        outFile: path.join(outDir, `${prefix}-tps-pc.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=manual&stage=large',
        ffSecs: 15,
        width: 390,
        height: 844,
        expectedCamera: 'tps',
        outFile: path.join(outDir, `${prefix}-tps-mobile.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        ffSecs: 30,
        width: 1280,
        height: 800,
        expectedCamera: 'overview',
        outFile: path.join(outDir, `${prefix}-overview-pc.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        ffSecs: 30,
        width: 390,
        height: 844,
        expectedCamera: 'overview',
        outFile: path.join(outDir, `${prefix}-overview-mobile.png`),
      },
    ];

    const allErrors = [];
    for (const s of shots) {
      const errs = await captureShot(browser, srv.port, s);
      allErrors.push(...errs);
    }

    if (allErrors.length > 0) {
      console.error('[verify:capture] 撮影中にエラーを検出しました:');
      for (const e of allErrors) console.error('  -', e);
      process.exitCode = 1;
    } else {
      console.log(
        `[verify:capture] 保存完了: ${shots.map((s) => s.outFile).join(', ')}`,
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
