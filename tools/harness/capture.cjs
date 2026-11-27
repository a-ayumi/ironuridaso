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
    if (mode === 'roster') {
      g.openManager('roster');
      g.fastForward(12);
    } else if (mode === 'league') {
      g.openManager('league');
      g.fastForward(12);
    } else if (mode === 'arena') {
      g.openManager('arena');
      g.fastForward(12);
    } else if (mode === 'manual') {
      g.setQuickDockOpen(false);
      g.fastForward(1.5);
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
    !rawBaseName || rawBaseName === 'baseline' ? 'stage-g' : rawBaseName;

  fs.mkdirSync(outDir, { recursive: true });
  const srv = await startStaticServer(distDir);
  const browser = await launchSwiftShaderBrowser();

  try {
    const shots = [
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        action: 'roster',
        width: 390,
        height: 844,
        outFile: path.join(outDir, `${prefix}-roster-mobile.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        action: 'league',
        width: 390,
        height: 844,
        outFile: path.join(outDir, `${prefix}-league-mobile.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        action: 'arena',
        width: 390,
        height: 844,
        outFile: path.join(outDir, `${prefix}-arena-mobile.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=manual&stage=maze',
        action: 'manual',
        width: 390,
        height: 844,
        outFile: path.join(outDir, `${prefix}-manual-mobile.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        action: 'roster',
        width: 1280,
        height: 800,
        outFile: path.join(outDir, `${prefix}-roster-pc.png`),
      },
      {
        query: '?seed=42&autostart=1&mode=spectate&stage=large',
        action: 'arena',
        width: 1280,
        height: 800,
        outFile: path.join(outDir, `${prefix}-arena-pc.png`),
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
