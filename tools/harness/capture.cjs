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

  await page.evaluate((mode) => {
    const g = window.__game;
    if (mode === 'tps') {
      g.fastForward(15);
    } else if (mode === 'prompt') {
      g.openManager('prompt');
      g.benchmark(10);
    } else if (mode === 'league') {
      g.quickMatch(1);
      g.openManager('league');
    }
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
  }, spec.action);

  await page.screenshot({ path: spec.outFile });
  await page.close();
  return errors;
}

async function main() {
  const distDir = process.argv[2] || '.tmp/verify-dist';
  const outDir = process.argv[3] || '.tmp/captures';
  const rawBaseName = process.argv[4];
  const prefix =
    !rawBaseName || rawBaseName === 'baseline' ? 'stage-c' : rawBaseName;

  fs.mkdirSync(outDir, { recursive: true });
  const srv = await startStaticServer(distDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const shots = [
      {
        query: '?seed=42&autostart=1&mode=manual&stage=large',
        action: 'tps',
        width: 1280,
        height: 800,
        outFile: path.join(outDir, `${prefix}-tps-pc.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=manual&stage=large',
        action: 'tps',
        width: 390,
        height: 844,
        outFile: path.join(outDir, `${prefix}-tps-mobile.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        action: 'prompt',
        width: 1280,
        height: 800,
        outFile: path.join(outDir, `${prefix}-prompt-pc.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        action: 'prompt',
        width: 390,
        height: 844,
        outFile: path.join(outDir, `${prefix}-prompt-mobile.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        action: 'league',
        width: 1280,
        height: 800,
        outFile: path.join(outDir, `${prefix}-league-pc.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        action: 'league',
        width: 390,
        height: 844,
        outFile: path.join(outDir, `${prefix}-league-mobile.png`),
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
