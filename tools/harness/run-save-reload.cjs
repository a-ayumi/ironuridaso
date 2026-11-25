'use strict';

const {
  startStaticServer,
  launchSwiftShaderBrowser,
  attachErrorCollector,
} = require('./lib/server.cjs');

const SAVE_KEY = 'ironuridaso_save_v1';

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
      `http://127.0.0.1:${srv.port}/?seed=42&autostart=1&mode=spectate&stage=large`,
    );
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });

    const before = await page.evaluate(() => {
      const g = window.__game;
      g.setRenderEnabled(false);
      g.fastForward(20);
      const saved = g.save();
      return { saved, state: g.state() };
    });

    if (!before.saved) {
      throw new Error('セーブ保存が false を返しました');
    }

    // 別ステージ(small)でリロードしてから large のセーブが正しく復元されることも確認
    await page.goto(
      `http://127.0.0.1:${srv.port}/?seed=42&autostart=1&mode=spectate&stage=small`,
    );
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
    if (before.state.stageId !== 'large' || after.state.stageId !== 'large') {
      mismatch.push(
        `stageId 不一致 (before=${before.state.stageId}, after=${after.state.stageId})`,
      );
    }
    if (before.state.seed !== after.state.seed) {
      mismatch.push(
        `seed 不一致 (${before.state.seed} !== ${after.state.seed})`,
      );
    }
    if (
      Math.round(before.state.elapsedSec * 100) !==
      Math.round(after.state.elapsedSec * 100)
    ) {
      mismatch.push(
        `elapsedSec 不一致 (${before.state.elapsedSec} !== ${after.state.elapsedSec})`,
      );
    }
    if (before.state.whiteCount !== after.state.whiteCount) {
      mismatch.push(
        `whiteCount 不一致 (${before.state.whiteCount} !== ${after.state.whiteCount})`,
      );
    }
    if (before.state.blackCount !== after.state.blackCount) {
      mismatch.push(
        `blackCount 不一致 (${before.state.blackCount} !== ${after.state.blackCount})`,
      );
    }
    if (
      Math.abs(before.state.playerUnit.x - after.state.playerUnit.x) > 0.001 ||
      Math.abs(before.state.playerUnit.z - after.state.playerUnit.z) > 0.001
    ) {
      mismatch.push(
        `playerUnit 位置不一致 (${before.state.playerUnit.x},${before.state.playerUnit.z}) !== (${after.state.playerUnit.x},${after.state.playerUnit.z})`,
      );
    }

    // 1. 不正スキーマ (v3 破損データ) 拒否
    await page.evaluate((key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          version: 3,
          stageId: 'large',
          seed: -999,
          broken: true,
        }),
      );
    }, SAVE_KEY);
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });
    const corruptCheck = await page.evaluate(() => window.__game.loadSaved());
    if (corruptCheck.ok) {
      mismatch.push('破損セーブデータ(不正スキーマ v3)が誤って受理されました');
    }

    // 2. 旧バージョン (v2) セーブ拒否
    await page.evaluate((key) => {
      window.localStorage.setItem(
        key,
        JSON.stringify({ version: 2, seed: 42, elapsedSec: 10 }),
      );
    }, SAVE_KEY);
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });
    const legacyCheck = await page.evaluate(() => window.__game.loadSaved());
    if (legacyCheck.ok) {
      mismatch.push('旧バージョン(v2)セーブデータが誤って受理されました');
    }

    // 3. 構文破損 JSON 拒否
    await page.evaluate((key) => {
      window.localStorage.setItem(key, '{invalid-json');
    }, SAVE_KEY);
    await page.reload();
    await page.waitForFunction(() => Boolean(window.__game), null, {
      timeout: 30000,
    });
    const invalidJsonCheck = await page.evaluate(() =>
      window.__game.loadSaved(),
    );
    if (invalidJsonCheck.ok) {
      mismatch.push('構文破損 JSON が誤って受理されました');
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
        `[verify:save] 成功: large(24x24) 保存・復元一致 (stageId=${after.state.stageId}, seed=${after.state.seed}, elapsed=${after.state.elapsedSec}s, white=${after.state.whiteCount}, black=${after.state.blackCount}, player=(${after.state.playerUnit.x.toFixed(2)},${after.state.playerUnit.z.toFixed(2)})) および破損・旧v2 JSON 拒否を確認`,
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
