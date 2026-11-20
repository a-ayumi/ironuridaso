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

    const before = await page.evaluate(() => {
      const g = window.__game;
      g.setRenderEnabled(false);
      g.fastForward(30);
      const saved = g.save();
      return { saved, state: g.state() };
    });

    if (!before.saved) {
      throw new Error('セーブ保存が false を返しました');
    }

    await page.reload();
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });

    const after = await page.evaluate(() => {
      const g = window.__game;
      g.setRenderEnabled(false);
      const loadRes = g.loadSaved();
      return { loadRes, state: g.state() };
    });

    if (!after.loadRes.ok) {
      throw new Error(`セーブ復元に失敗: ${after.loadRes.error}`);
    }

    const mismatch = [];
    if (before.state.seed !== after.state.seed) {
      mismatch.push(
        `seed 不一致 (${before.state.seed} !== ${after.state.seed})`,
      );
    }
    if (before.state.collected !== after.state.collected) {
      mismatch.push(
        `collected 不一致 (${before.state.collected} !== ${after.state.collected})`,
      );
    }
    if (
      Math.round(before.state.elapsedSec * 10) !==
      Math.round(after.state.elapsedSec * 10)
    ) {
      mismatch.push(
        `elapsedSec 不一致 (${before.state.elapsedSec} !== ${after.state.elapsedSec})`,
      );
    }
    if (
      Math.abs(before.state.actorPos.x - after.state.actorPos.x) > 0.001 ||
      Math.abs(before.state.actorPos.z - after.state.actorPos.z) > 0.001
    ) {
      mismatch.push('actorPos 不一致');
    }

    // 破損・改ざんセーブデータに対する安全フォールバックを検証
    await page.evaluate(() => {
      window.localStorage.setItem(
        'ws_anti_gs_save_v1',
        JSON.stringify({ version: 1, seed: -999, broken: true }),
      );
    });
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });
    const corruptCheck = await page.evaluate(() => window.__game.loadSaved());
    if (corruptCheck.ok) {
      mismatch.push('破損セーブデータが誤って受理されました');
    }

    if (errors.length > 0) {
      mismatch.push(`ブラウザエラー検出: ${errors.join('; ')}`);
    }

    if (mismatch.length > 0) {
      console.error('[verify:save] 検証失敗:');
      for (const m of mismatch) console.error('  -', m);
      process.exitCode = 1;
    } else {
      console.log(
        `[verify:save] 成功: 保存・復元一致 (collected=${after.state.collected}, elapsed=${after.state.elapsedSec}s) および破損データ拒否を確認`,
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
